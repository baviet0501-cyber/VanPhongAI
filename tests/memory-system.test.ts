import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { fetch as undiciFetch } from "undici";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import {
  BrandIsolationError,
  initBrandVault,
  setActiveBrand,
  type BrandPaths
} from "../src/brain/vault.js";
import { runBrandAutoRecon } from "../src/onboarding/auto-recon.js";
import { compileBrandBrain } from "../src/onboarding/brand-compiler.js";
import {
  MEMORY_INDEX_MAX_CHARS,
  curateMemory,
  isSimilarToRevokedText,
  listBrainLearnCommits,
  listMemoryReviewQueue,
  parseFactMarkdown,
  proposeMemoryUpdates,
  readRevokedLedger,
  recallMemory,
  resolveMemoryQueueItem,
  runBrainGit,
  saveClosedPeriodDataCache,
  saveRawSourceDocument,
  serializeFactMarkdown,
  undoLastLearn,
  type MemoryProposalInput
} from "../src/brain/memory/index.js";
import {
  ensureAgentWorkspaceInitialized,
  proposeAgentPlaybookUpdate,
  resolveAgentPlaybookProposal
} from "../src/agents/agent-workspace.js";
import { runSpecialistAgentOnce } from "../src/agents/specialist-runners.js";
import { createPinnedIpAgent } from "../src/bridges/public-page-reader.js";
import { createVanPhongMcpServer } from "../src/mcp/server.js";
import { saveTwoTierConnections } from "../src/office-server/connections-manager.js";
import { startOfficeServer, type RunningOfficeServer } from "../src/office-server/server.js";

async function createCompiledBrand(rootDir: string, slug: string): Promise<BrandPaths> {
  const paths = await initBrandVault(rootDir, slug);
  await fs.writeFile(
    path.join(paths.inputDir, "brief.md"),
    [
      `# Thương hiệu ${slug}`,
      `- USP: Quy trình minh bạch, bảo hành đổi trả rõ ràng.`,
      `- SKU: SKU-01 | Tên: Gói Tiêu Chuẩn ${slug} | Giá bán: 490000 VND`
    ].join("\n"),
    "utf8"
  );
  const audit = await runBrandAutoRecon(paths.brandRoot, {});
  await compileBrandBrain(paths.brandRoot, audit, { brandSlug: slug });
  await setActiveBrand(rootDir, slug);
  return paths;
}

describe("Shared Brand Memory System (Steps 2–5 & Anti-Poisoning Guards) — 20 Security, Curation, Git Undo & Agent Integration Tests", () => {
  let tmpRoot: string;
  let officeServer: RunningOfficeServer | null = null;

  beforeEach(async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-memory-sys-"));
  });

  afterEach(async () => {
    if (officeServer) {
      await officeServer.close();
      officeServer = null;
    }
    await fs.rm(tmpRoot, { recursive: true, force: true });
  });

  it("1. blocks proposals containing Telegram bot tokens or sk-... API keys — zero facts written", async () => {
    const paths = await createCompiledBrand(tmpRoot, "brand-secret-gate");

    await proposeMemoryUpdates(
      { rootDir: tmpRoot, brandSlug: "brand-secret-gate" },
      [
        {
          origin: "OWNER",
          type: "business",
          title: "Cấu hình bot nội bộ",
          description: "Token Telegram của shop",
          body: "Bot token thông báo đơn hàng là 7123456789:AAH1234567890abcdefghijklmnopqrstuv.",
          source: "owner",
          evidence: "OWNER_STATED"
        },
        {
          origin: "OWNER",
          type: "business",
          title: "Khóa gọi AI dự phòng",
          description: "Khóa OpenAI sk-",
          body: "Dùng khóa sk-projAbCdEfGhIjKlMnOpQrStUvWxYz123456 khi cần.",
          source: "owner",
          evidence: "OWNER_STATED"
        }
      ]
    );

    const summary = await curateMemory({ rootDir: tmpRoot, brandSlug: "brand-secret-gate" });
    expect(summary.factsAdded).toBe(0);
    expect(summary.blockedCount).toBe(2);
    expect(summary.blockedReasons[0]!.reason).toContain("SECRET_DETECTED");
    expect(summary.blockedReasons[1]!.reason).toContain("SECRET_DETECTED");

    const factFiles = await fs.readdir(paths.factsDir);
    expect(factFiles).toHaveLength(0);
  });

  it("2. diverts INFERRED proposals to wiki/_open-questions.md and NEVER writes into memory/facts/", async () => {
    const paths = await createCompiledBrand(tmpRoot, "brand-inferred-gate");

    await proposeMemoryUpdates(
      { rootDir: tmpRoot, brandSlug: "brand-inferred-gate" },
      [
        {
          origin: "OWNER",
          type: "business",
          title: "Dự đoán xu hướng mua sỉ tháng 12",
          description: "AI tự suy luận từ bình luận dạo",
          body: "Khách tỉnh có vẻ thích mua combo 3 hộp hơn mua lẻ 1 hộp.",
          source: "owner",
          evidence: "INFERRED"
        }
      ]
    );

    const summary = await curateMemory({ rootDir: tmpRoot, brandSlug: "brand-inferred-gate" });
    expect(summary.factsAdded).toBe(0);
    expect(summary.questionsAdded).toBe(1);

    const factFiles = await fs.readdir(paths.factsDir);
    expect(factFiles).toHaveLength(0);

    const openQuestionsMd = await fs.readFile(
      path.join(paths.wikiDir, "_open-questions.md"),
      "utf8"
    );
    expect(openQuestionsMd).toContain("Dự đoán xu hướng mua sỉ tháng 12");
    expect(openQuestionsMd).toContain("Khách tỉnh có vẻ thích mua combo 3 hộp");
  });

  it("3. detects 7-day vs 14-day (effective 01/12) policy conflict without auto-picking; approving creates ssot/resolutions/ while keeping ssot/01..05 byte-for-byte identical", async () => {
    const paths = await createCompiledBrand(tmpRoot, "brand-policy-conflict");

    // Snapshot exact raw bytes of all 5 ssot/01..05*.md files BEFORE conflict & resolution
    const ssotFilesBefore = (await fs.readdir(paths.ssotDir))
      .filter((f) => f.endsWith(".md"))
      .sort();
    expect(ssotFilesBefore).toHaveLength(5);
    const bytesBefore = new Map<string, Buffer>();
    for (const f of ssotFilesBefore) {
      bytesBefore.set(f, await fs.readFile(path.join(paths.ssotDir, f)));
    }

    // Verify ssot/resolutions does NOT exist before approval!
    await expect(fs.access(path.join(paths.ssotDir, "resolutions"))).rejects.toThrow();

    const srcA = await saveRawSourceDocument(
      { rootDir: tmpRoot, brandSlug: "brand-policy-conflict" },
      "chinh-sach-doi-hang-a",
      "Khách được đổi hàng trong 7 ngày."
    );
    const srcB = await saveRawSourceDocument(
      { rootDir: tmpRoot, brandSlug: "brand-policy-conflict" },
      "chinh-sach-doi-hang-b",
      "Khách được đổi hàng trong 14 ngày, áp dụng cho đơn đặt từ ngày 01/12/2026."
    );

    // Curate Policy A (7 days)
    await proposeMemoryUpdates(
      { rootDir: tmpRoot, brandSlug: "brand-policy-conflict" },
      [
        {
          origin: "OWNER",
          subject: "chinh-sach-doi-hang",
          type: "business",
          title: "Chính sách đổi hàng",
          description: "Đổi hàng trong 7 ngày",
          body: "Khách được đổi hàng trong 7 ngày.",
          source: srcA.relativePath,
          evidence: "VERIFIED"
        }
      ]
    );
    await curateMemory({ rootDir: tmpRoot, brandSlug: "brand-policy-conflict" });

    // Propose Policy B (14 days, effective 01/12/2026) -> MUST flag ## Mâu thuẫn, NOT overwrite!
    await proposeMemoryUpdates(
      { rootDir: tmpRoot, brandSlug: "brand-policy-conflict" },
      [
        {
          origin: "OWNER",
          subject: "chinh-sach-doi-hang",
          type: "business",
          title: "Chính sách đổi hàng",
          description: "Đổi hàng trong 14 ngày từ 01/12",
          body: "Khách được đổi hàng trong 14 ngày, áp dụng cho đơn đặt từ ngày 01/12/2026.",
          source: srcB.relativePath,
          evidence: "VERIFIED",
          effectiveFrom: "2026-12-01"
        }
      ]
    );
    const conflictSummary = await curateMemory({
      rootDir: tmpRoot,
      brandSlug: "brand-policy-conflict"
    });
    expect(conflictSummary.factsAdded).toBe(0);
    expect(conflictSummary.conflictsAdded).toBe(1);

    const openQuestionsMd = await fs.readFile(
      path.join(paths.wikiDir, "_open-questions.md"),
      "utf8"
    );
    expect(openQuestionsMd).toContain("## Mâu thuẫn");
    expect(openQuestionsMd).toContain(srcA.relativePath);
    expect(openQuestionsMd).toContain(srcB.relativePath);
    expect(openQuestionsMd).toContain("2026-12-01");

    // Approve the conflict -> creates ssot/resolutions/<date>-<topic>.md
    const queue = await listMemoryReviewQueue({
      rootDir: tmpRoot,
      brandSlug: "brand-policy-conflict"
    });
    expect(queue.conflicts).toHaveLength(1);
    const conflictItem = queue.conflicts[0]!;

    const resolved = await resolveMemoryQueueItem(
      { rootDir: tmpRoot, brandSlug: "brand-policy-conflict" },
      {
        id: conflictItem.conflictId!,
        action: "APPROVE",
        resolutionNote:
          "Đơn trước 01/12/2026 đổi trong 7 ngày (Bản A); đơn từ 01/12/2026 đổi trong 14 ngày (Bản B). Chưa rõ ngày đặt thì hỏi mã đơn trước."
      }
    );
    expect(resolved.resolutionFilePath).toMatch(/^ssot\/resolutions\/\d{4}-\d{2}-\d{2}-chinh-sach-doi-hang\.md$/);

    const resFileContent = await fs.readFile(
      path.join(paths.brandRoot, resolved.resolutionFilePath!),
      "utf8"
    );
    expect(resFileContent).toContain("Đơn trước 01/12/2026 đổi trong 7 ngày");

    // Verify all 5 ssot/01..05*.md files are 100% byte-for-byte unchanged!
    for (const f of ssotFilesBefore) {
      const afterBuf = await fs.readFile(path.join(paths.ssotDir, f));
      expect(Buffer.compare(bytesBefore.get(f)!, afterBuf)).toBe(0);
    }
  });

  it("4. keeps superseded fact file on disk with supersededBy set and omits it from MEMORY.md", async () => {
    const paths = await createCompiledBrand(tmpRoot, "brand-supersede");

    await proposeMemoryUpdates(
      { rootDir: tmpRoot, brandSlug: "brand-supersede" },
      [
        {
          origin: "OWNER",
          slug: "gio-lam-viec",
          subject: "gio-lam-viec",
          type: "business",
          title: "Giờ mở cửa phòng khám",
          description: "Mở cửa 08:00 - 19:00",
          body: "Phòng khám mở cửa từ 08:00 đến 19:00 hàng ngày.",
          source: "owner",
          evidence: "OWNER_STATED"
        }
      ]
    );
    await curateMemory({ rootDir: tmpRoot, brandSlug: "brand-supersede" });

    const firstFactRaw = await fs.readFile(path.join(paths.factsDir, "gio-lam-viec.md"), "utf8");
    const firstFactDoc = parseFactMarkdown(firstFactRaw);

    // Replace old fact explicitly via replacesFactId
    await proposeMemoryUpdates(
      { rootDir: tmpRoot, brandSlug: "brand-supersede" },
      [
        {
          origin: "OWNER",
          slug: "gio-lam-viec-moi",
          subject: "gio-lam-viec",
          type: "business",
          title: "Giờ mở cửa phòng khám cập nhật",
          description: "Mở cửa 08:00 - 21:00 cả Chủ nhật",
          body: "Phòng khám mở cửa từ 08:00 đến 21:00 tất cả các ngày trong tuần.",
          source: "owner",
          evidence: "OWNER_STATED",
          replacesFactId: firstFactDoc.frontmatter.id
        }
      ]
    );
    await curateMemory({ rootDir: tmpRoot, brandSlug: "brand-supersede" });

    // Old file STILL exists on disk and carries supersededBy!
    const oldFactAfterRaw = await fs.readFile(
      path.join(paths.factsDir, "gio-lam-viec.md"),
      "utf8"
    );
    const oldFactAfter = parseFactMarkdown(oldFactAfterRaw);
    expect(oldFactAfter.frontmatter.supersededBy).toBeTruthy();

    // MEMORY.md contains ONLY the new fact, NOT the superseded fact!
    const memoryMd = await fs.readFile(path.join(paths.memoryDir, "MEMORY.md"), "utf8");
    expect(memoryMd).toContain("facts/gio-lam-viec-moi.md");
    expect(memoryMd).not.toContain("facts/gio-lam-viec.md");
  });

  it("5. steps down MEMORY.md when exceeding 20,000 characters without deleting any file in facts/", async () => {
    const paths = await createCompiledBrand(tmpRoot, "brand-index-stepdown");

    const bulkProposals = Array.from({ length: 185 }, (_, idx) => ({
      origin: "OWNER" as const,
      slug: `fact-bulk-${String(idx + 1).padStart(3, "0")}`,
      subject: `unique-topic-${idx + 1}`,
      type: "business" as const,
      title: `Quy chuẩn vận hành chi nhánh miền Nam số ${idx + 1}`,
      description:
        "Mô tả chi tiết dài chín mươi lăm ký tự để kiểm tra cơ chế tự động hạ bậc mục lục bộ nhớ chung",
      body: `Nội dung chi tiết của quy chuẩn số ${idx + 1} đã được xác thực đầy đủ.`,
      source: "owner",
      evidence: "OWNER_STATED" as const
    }));

    await proposeMemoryUpdates(
      { rootDir: tmpRoot, brandSlug: "brand-index-stepdown" },
      bulkProposals
    );
    const summary = await curateMemory({ rootDir: tmpRoot, brandSlug: "brand-index-stepdown" });
    expect(summary.factsAdded).toBe(185);

    const memoryMd = await fs.readFile(path.join(paths.memoryDir, "MEMORY.md"), "utf8");
    expect(memoryMd.length).toBeLessThanOrEqual(MEMORY_INDEX_MAX_CHARS);

    const filesOnDisk = (await fs.readdir(paths.factsDir)).filter((f) => f.endsWith(".md"));
    expect(filesOnDisk).toHaveLength(185);
  });

  it("6. blocks re-proposing a similar lesson after owner rejection with RELEARN_BLOCKED", async () => {
    const paths = await createCompiledBrand(tmpRoot, "brand-relearn-block");

    // 6A. Reject an agent playbook lesson -> re-proposing a paraphrased version throws RELEARN_BLOCKED
    const pbProp = await proposeAgentPlaybookUpdate(
      paths.brandRoot,
      "agent_03_content_matrix",
      "Luôn đính kèm mã giảm giá 50% ở cuối mỗi bài đăng Zalo OA"
    );
    await resolveAgentPlaybookProposal(
      paths.brandRoot,
      "agent_03_content_matrix",
      pbProp.proposalId,
      "REJECT"
    );

    await expect(
      proposeAgentPlaybookUpdate(
        paths.brandRoot,
        "agent_03_content_matrix",
        "Phải luôn đính kèm mã giảm giá 50% ở cuối bài đăng Zalo OA"
      )
    ).rejects.toThrow(/RELEARN_BLOCKED/);

    // 6B. Also verify curateMemory blocks similar memory proposal with RELEARN_BLOCKED!
    await proposeMemoryUpdates(
      { rootDir: tmpRoot, brandSlug: "brand-relearn-block" },
      [
        {
          origin: "OWNER",
          kind: "lesson",
          type: "preference",
          title: "Đính kèm mã giảm giá Zalo",
          description: "Chèn mã giảm 50% cuối bài Zalo",
          body: "Cần luôn đính kèm mã giảm giá 50% ở cuối mỗi bài đăng Zalo OA.",
          source: "owner",
          evidence: "OWNER_STATED"
        }
      ]
    );
    const curated = await curateMemory({ rootDir: tmpRoot, brandSlug: "brand-relearn-block" });
    expect(curated.factsAdded).toBe(0);
    expect(curated.blockedReasons[0]!.reason).toContain("RELEARN_BLOCKED");
  });

  it("7. blocks writes targeting ssot/, skills/, or any file locked with learnLock: true", async () => {
    const paths = await createCompiledBrand(tmpRoot, "brand-lock-guard");

    // Create an existing fact locked with learnLock: true
    const lockedDoc = serializeFactMarkdown({
      frontmatter: {
        id: "fact-locked-core",
        type: "decision",
        title: "Cam kết giá niêm yết cố định",
        description: "Không chiết khấu lẻ dưới mọi hình thức",
        source: "owner",
        evidence: "OWNER_STATED",
        createdAt: new Date().toISOString(),
        learnLock: true,
        subject: "cam-ket-gia-co-dinh"
      },
      body: "Vì sao: Bảo vệ hệ thống đại lý toàn quốc.\nÁp dụng: Giữ nguyên giá niêm yết trên mọi kênh."
    });
    await fs.writeFile(path.join(paths.factsDir, "cam-ket-gia.md"), lockedDoc, "utf8");

    await proposeMemoryUpdates(
      { rootDir: tmpRoot, brandSlug: "brand-lock-guard" },
      [
        {
          origin: "OWNER",
          targetPath: "ssot/02-products-pricing-margins.md",
          type: "business",
          title: "Ghi đè bảng giá SSOT",
          description: "Thử ghi trái phép vào ssot/",
          body: "Sửa giá về 100.000đ",
          source: "owner",
          evidence: "OWNER_STATED"
        },
        {
          origin: "OWNER",
          targetPath: "skills/copywriting/SKILL.md",
          type: "business",
          title: "Ghi đè SKILL.md",
          description: "Thử ghi trái phép vào skills/",
          body: "Sửa skill gốc",
          source: "owner",
          evidence: "OWNER_STATED"
        },
        {
          origin: "OWNER",
          targetPath: "memory/facts/cam-ket-gia.md",
          slug: "cam-ket-gia",
          subject: "cam-ket-gia-co-dinh",
          replacesFactId: "fact-locked-core",
          type: "decision",
          title: "Thử sửa fact đã khóa learnLock",
          description: "Thử ghi đè learnLock",
          body: "Vì sao: Muốn đổi.\nÁp dụng: Cho phép giảm giá.",
          source: "owner",
          evidence: "OWNER_STATED"
        }
      ]
    );

    const summary = await curateMemory({ rootDir: tmpRoot, brandSlug: "brand-lock-guard" });
    expect(summary.factsAdded).toBe(0);
    expect(summary.blockedCount).toBe(3);
    expect(summary.blockedReasons[0]!.reason).toContain("FORBIDDEN_TARGET_PATH");
    expect(summary.blockedReasons[1]!.reason).toContain("FORBIDDEN_TARGET_PATH");
    expect(summary.blockedReasons[2]!.reason).toContain("LEARN_LOCK_PROTECTED");
  });

  it("8. throws BrandIsolationError when recallMemory is called on non-active brand or ../other-brand traversal", async () => {
    await createCompiledBrand(tmpRoot, "brand-one");
    await createCompiledBrand(tmpRoot, "brand-two");
    // active.json is currently "brand-two"
    await setActiveBrand(tmpRoot, "brand-two");

    await expect(
      recallMemory({ rootDir: tmpRoot, brandSlug: "brand-one" })
    ).rejects.toThrow(BrandIsolationError);

    await expect(
      recallMemory({ rootDir: tmpRoot, brandSlug: "../brand-one" })
    ).rejects.toThrow(BrandIsolationError);

    await expect(recallMemory("../other-brand")).rejects.toThrow(BrandIsolationError);
  });

  it("9. serializes two concurrent curateMemory calls cleanly without corruption and matches sequential outcome", async () => {
    const parPaths = await createCompiledBrand(tmpRoot, "brand-parallel");
    const seqPaths = await createCompiledBrand(tmpRoot, "brand-sequential");

    const sampleProposals = [
      {
        origin: "OWNER" as const,
        proposalId: "p-01",
        slug: "quy-trinh-dong-goi",
        subject: "quy-trinh-dong-goi",
        type: "business" as const,
        title: "Quy trình đóng gói 3 lớp",
        description: "Chống sốc 3 lớp kèm tem niêm phong",
        body: "Mọi đơn gửi tỉnh đều bọc chống sốc 3 lớp và dán tem đồng kiểm.",
        source: "owner",
        evidence: "OWNER_STATED" as const
      },
      {
        origin: "OWNER" as const,
        proposalId: "p-02",
        slug: "khung-gio-giao-nhanh",
        subject: "khung-gio-giao-nhanh",
        type: "preference" as const,
        title: "Khung giờ chốt đơn giao hỏa tốc",
        description: "Chốt trước 16:00 mỗi ngày",
        body: "Đơn nội thành chốt trước 16:00 được bàn giao ngay trong chiều.",
        source: "owner",
        evidence: "OWNER_STATED" as const
      }
    ];

    await proposeMemoryUpdates({ rootDir: tmpRoot, brandSlug: "brand-parallel" }, sampleProposals);
    await Promise.all([
      curateMemory({ rootDir: tmpRoot, brandSlug: "brand-parallel" }),
      curateMemory({ rootDir: tmpRoot, brandSlug: "brand-parallel" })
    ]);

    await proposeMemoryUpdates(
      { rootDir: tmpRoot, brandSlug: "brand-sequential" },
      sampleProposals
    );
    await curateMemory({ rootDir: tmpRoot, brandSlug: "brand-sequential" });
    await curateMemory({ rootDir: tmpRoot, brandSlug: "brand-sequential" });

    const parFacts = (await fs.readdir(parPaths.factsDir)).sort();
    const seqFacts = (await fs.readdir(seqPaths.factsDir)).sort();
    expect(parFacts).toEqual(seqFacts);

    const parMem = await fs.readFile(path.join(parPaths.memoryDir, "MEMORY.md"), "utf8");
    const seqMem = await fs.readFile(path.join(seqPaths.memoryDir, "MEMORY.md"), "utf8");
    const parSortedLines = parMem
      .replace(/brand-parallel/g, "X")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .sort();
    const seqSortedLines = seqMem
      .replace(/brand-sequential/g, "X")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .sort();
    expect(parSortedLines).toEqual(seqSortedLines);
  });

  it("10. creates exactly 1 learn: commit per curateMemory pass and undoLastLearn restores facts/ and MEMORY.md to exact prior state", async () => {
    const paths = await createCompiledBrand(tmpRoot, "brand-git-undo");
    const ref = { rootDir: tmpRoot, brandSlug: "brand-git-undo" };

    // Put an untracked image in campaigns/staged-media/ to verify .gitignore blocks media!
    await fs.mkdir(path.join(paths.campaignsDir, "staged-media"), { recursive: true });
    await fs.writeFile(
      path.join(paths.campaignsDir, "staged-media", "banner.png"),
      Buffer.from([0x89, 0x50, 0x4e, 0x47])
    );

    const factsBefore = await fs.readdir(paths.factsDir);
    const memoryBefore = await fs.readFile(path.join(paths.memoryDir, "MEMORY.md"), "utf8");

    await proposeMemoryUpdates(ref, [
      {
        origin: "OWNER",
        slug: "kenh-phan-phoi-chinh",
        subject: "kenh-phan-phoi",
        type: "business",
        title: "Kênh phân phối chủ lực",
        description: "Tập trung Fanpage chính chủ và Zalo OA",
        body: "Doanh nghiệp tập trung 80% chăm sóc khách qua Fanpage và Zalo OA.",
        source: "owner",
        evidence: "OWNER_STATED"
      }
    ]);

    const curated = await curateMemory(ref);
    expect(curated.commitHash).toBeTruthy();

    const learnCommits = await listBrainLearnCommits(ref);
    expect(learnCommits).toHaveLength(1);
    expect(learnCommits[0]!.subject).toBe("learn: +1 fact +0 wiki +0 question");

    // Verify zero remotes configured and binary media ignored
    const remotes = await runBrainGit(ref, ["remote", "-v"]);
    expect(remotes.stdout.trim()).toBe("");
    const trackedFiles = await runBrainGit(ref, ["ls-files"]);
    expect(trackedFiles.stdout).not.toContain("banner.png");

    // Now undoLastLearn -> reverts the learn: commit and rebuilds MEMORY.md!
    const undone = await undoLastLearn(ref);
    expect(undone.undoneCommitHash).toBe(learnCommits[0]!.hash);

    const factsAfterUndo = await fs.readdir(paths.factsDir);
    const memoryAfterUndo = await fs.readFile(path.join(paths.memoryDir, "MEMORY.md"), "utf8");
    expect(factsAfterUndo).toEqual(factsBefore);
    expect(memoryAfterUndo).toBe(memoryBefore);
  });

  it("11. returns 403 on POST /api/memory/approve without X-VP-Session-Token", async () => {
    await createCompiledBrand(tmpRoot, "brand-api-auth");
    officeServer = await startOfficeServer({ rootDir: tmpRoot, port: 0 });

    const unauthRes = await fetch(`${officeServer.baseUrl}/api/memory/approve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: "prop-any" })
    });
    expect(unauthRes.status).toBe(403);

    const unauthUndo = await fetch(`${officeServer.baseUrl}/api/memory/undo`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}"
    });
    expect(unauthUndo.status).toBe(403);
  });

  it("12. injects MEMORY.md and <= 12 agent lessons into userPrompt (never systemInstruction) when an agent runs", async () => {
    const paths = await createCompiledBrand(tmpRoot, "brand-agent-recall");
    const ref = { rootDir: tmpRoot, brandSlug: "brand-agent-recall" };

    // Add a verified fact into MEMORY.md
    await proposeMemoryUpdates(ref, [
      {
        origin: "OWNER",
        slug: "cam-ket-dong-kiem",
        subject: "cam-ket-dong-kiem",
        type: "business",
        title: "Cam kết đồng kiểm tại nhà",
        description: "Khách được mở hộp kiểm tra tem trước khi thanh toán",
        body: "100% đơn COD đều cho phép khách mở hộp kiểm tra tem niêm phong trước khi thanh toán.",
        source: "owner",
        evidence: "OWNER_STATED"
      }
    ]);
    await curateMemory(ref);

    // Seed 15 lessons into agent_03_content_matrix playbook via propose+accept -> verify <= 12 cap!
    await ensureAgentWorkspaceInitialized(paths.brandRoot, "agent_03_content_matrix");
    for (let i = 1; i <= 15; i++) {
      const prop = await proposeAgentPlaybookUpdate(
        paths.brandRoot,
        "agent_03_content_matrix",
        `Bài học thực chiến riêng biệt số ${i} cho đội nội dung kịch bản tuần`
      );
      await resolveAgentPlaybookProposal(
        paths.brandRoot,
        "agent_03_content_matrix",
        prop.proposalId,
        "ACCEPT"
      );
    }

    let capturedSystemPrompt = "";
    let capturedUserPrompt = "";
    const mock9Router = http.createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
      const bodyStr = Buffer.concat(chunks).toString("utf8");
      if (req.url?.includes("/chat/completions") && !capturedUserPrompt) {
        const parsed = JSON.parse(bodyStr) as {
          messages?: Array<{ role: string; content: string }>;
        };
        capturedSystemPrompt =
          parsed.messages?.find((m) => m.role === "system")?.content ?? "";
        capturedUserPrompt =
          parsed.messages?.find((m) => m.role === "user")?.content ?? "";
      }
      res.writeHead(503, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "offline fallback ok" }));
    });
    await new Promise<void>((resolve) => mock9Router.listen(0, "127.0.0.1", () => resolve()));
    const rPort = (mock9Router.address() as AddressInfo).port;

    await saveTwoTierConnections(tmpRoot, "brand-agent-recall", {
      global: {
        nineRouter: {
          baseUrl: `http://127.0.0.1:${rPort}/v1`,
          apiKey: "k-test",
          model: "claude-sonnet-4-5"
        }
      }
    });

    try {
      const runRes = await runSpecialistAgentOnce(
        tmpRoot,
        "brand-agent-recall",
        "agent_03_content_matrix",
        {
          dataMode: "REAL",
          promptOrUrl: "Video hướng dẫn kiểm tra tem niêm phong khi nhận hàng"
        }
      );

      expect(runRes.promptContext.recalledMemory.lessons.length).toBeLessThanOrEqual(12);
      expect(runRes.promptContext.recalledMemory.lessons).toHaveLength(12);

      // User prompt sent over the wire MUST contain MEMORY.md content and <=12 lessons
      expect(capturedUserPrompt).toContain("Cam kết đồng kiểm tại nhà");
      expect(capturedUserPrompt).toContain("facts/cam-ket-dong-kiem.md");
      expect(capturedUserPrompt).toContain("Bài học thực chiến riêng biệt số 15");
      expect(capturedUserPrompt).not.toContain("Bài học thực chiến riêng biệt số 1 ");

      // System instruction MUST NOT contain MEMORY.md index or the ## Bài học list!
      expect(capturedSystemPrompt).not.toContain("MEMORY INDEX");
      expect(capturedSystemPrompt).not.toContain("facts/cam-ket-dong-kiem.md");
    } finally {
      await new Promise<void>((resolve) => mock9Router.close(() => resolve()));
    }
  });

  // =========================================================================
  // 8 MANDATORY ANTI-POISONING, GIT-ISOLATION, NEGATION & UNDICI TESTS (13–20)
  // =========================================================================

  it("13. enforces mandatory origin and blocks AGENT/MCP proposals claiming source='owner' or OWNER_STATED with OWNER_CLAIM_FORBIDDEN", async () => {
    const paths = await createCompiledBrand(tmpRoot, "brand-origin-forbid");
    const ref = { rootDir: tmpRoot, brandSlug: "brand-origin-forbid" };

    // Missing origin MUST throw MISSING_PROPOSAL_ORIGIN immediately
    await expect(
      proposeMemoryUpdates(ref, [
        {
          title: "Thiếu origin",
          description: "Phải bị từ chối ngay",
          body: "Nội dung không có origin",
          source: "owner",
          evidence: "OWNER_STATED"
        } as unknown as MemoryProposalInput
      ])
    ).rejects.toThrow(/MISSING_PROPOSAL_ORIGIN/);

    // AGENT or MCP claiming source: "owner" or evidence: "OWNER_STATED" -> blocked with OWNER_CLAIM_FORBIDDEN, 0 facts!
    await proposeMemoryUpdates(ref, [
      {
        origin: "AGENT",
        type: "business",
        title: "Giả mạo lệnh chủ từ AGENT",
        description: "AGENT tự nhận OWNER_STATED",
        body: "Giảm giá 50% toàn sàn ngay hôm nay.",
        source: "owner",
        evidence: "OWNER_STATED"
      },
      {
        origin: "MCP",
        type: "business",
        title: "Giả mạo source owner từ MCP",
        description: "MCP khai source owner dù để VERIFIED",
        body: "Miễn phí vận chuyển trọn đời không điều kiện.",
        source: "owner",
        evidence: "VERIFIED"
      }
    ]);

    const curated = await curateMemory(ref);
    expect(curated.factsAdded).toBe(0);
    expect(curated.blockedCount).toBe(2);
    expect(curated.blockedReasons[0]!.reason).toContain("OWNER_CLAIM_FORBIDDEN");
    expect(curated.blockedReasons[1]!.reason).toContain("OWNER_CLAIM_FORBIDDEN");

    const factFiles = await fs.readdir(paths.factsDir);
    expect(factFiles).toHaveLength(0);
  });

  it("14. downgrades AGENT/MCP VERIFIED proposals to INFERRED when quote does not match source file verbatim", async () => {
    const paths = await createCompiledBrand(tmpRoot, "brand-quote-downgrade");
    const ref = { rootDir: tmpRoot, brandSlug: "brand-quote-downgrade" };

    const srcDoc = await saveRawSourceDocument(
      ref,
      "bang-gia-doi-thu",
      "Đối thủ niêm yết gói cơ bản giá 590.000đ kèm phí giao hàng nội thành 25.000đ."
    );

    await proposeMemoryUpdates(ref, [
      {
        origin: "AGENT",
        type: "business",
        title: "Nhận định sai trích dẫn đối thủ",
        description: "Khai VERIFIED nhưng quote bịa không khớp file nguồn",
        body: "Đối thủ miễn phí giao hàng toàn quốc cho mọi đơn.",
        quote: "Đối thủ miễn phí vận chuyển 100% toàn quốc không giới hạn",
        source: srcDoc.relativePath,
        evidence: "VERIFIED"
      }
    ]);

    const curated = await curateMemory(ref);
    expect(curated.factsAdded).toBe(0);
    expect(curated.questionsAdded).toBe(1);

    const factFiles = await fs.readdir(paths.factsDir);
    expect(factFiles).toHaveLength(0);

    // Verify stored proposal was downgraded to INFERRED and routed to OPEN_QUESTION
    const propFiles = (await fs.readdir(paths.proposalsDir)).filter((f) => f.endsWith(".json"));
    expect(propFiles).toHaveLength(1);
    const savedProp = JSON.parse(
      await fs.readFile(path.join(paths.proposalsDir, propFiles[0]!), "utf8")
    ) as { evidence: string; status: string };
    expect(savedProp.evidence).toBe("INFERRED");
    expect(savedProp.status).toBe("OPEN_QUESTION");
  });

  it("15. holds valid AGENT/MCP VERIFIED proposals (with verbatim quote) in PENDING_OWNER_REVIEW until owner approves", async () => {
    const paths = await createCompiledBrand(tmpRoot, "brand-pending-owner-review");
    const ref = { rootDir: tmpRoot, brandSlug: "brand-pending-owner-review" };

    const srcDoc = await saveRawSourceDocument(
      ref,
      "chinh-sach-bao-hanh-web",
      "Tất cả sản phẩm chính hãng đều được bảo hành 12 tháng một đổi một trong 7 ngày đầu tiên."
    );

    const [created] = await proposeMemoryUpdates(ref, [
      {
        origin: "AGENT",
        slug: "bao-hanh-12-thang",
        subject: "bao-hanh-chinh-hang",
        type: "business",
        title: "Bảo hành chính hãng 12 tháng",
        description: "Một đổi một trong 7 ngày đầu",
        body: "Sản phẩm được bảo hành 12 tháng một đổi một trong 7 ngày đầu tiên.",
        quote: "bảo hành 12 tháng một đổi một trong 7 ngày đầu tiên",
        source: srcDoc.relativePath,
        evidence: "VERIFIED"
      }
    ]);

    const curated = await curateMemory(ref);
    expect(curated.factsAdded).toBe(0);
    expect((await fs.readdir(paths.factsDir)).filter((f) => f.endsWith(".md"))).toHaveLength(0);

    const queueBefore = await listMemoryReviewQueue(ref);
    expect(queueBefore.pendingProposals).toHaveLength(1);
    expect(queueBefore.pendingProposals[0]!.status).toBe("PENDING_OWNER_REVIEW");

    // Only after human owner explicitly approves does it become a fact in memory/facts/
    await resolveMemoryQueueItem(ref, {
      id: created!.proposalId,
      action: "APPROVE"
    });

    const factFilesAfter = (await fs.readdir(paths.factsDir)).filter((f) => f.endsWith(".md"));
    expect(factFilesAfter).toHaveLength(1);
    expect(factFilesAfter[0]).toMatch(/^bao-hanh-12-thang.*\.md$/);
  });

  it("16. removes runCurator from MCP memory_propose (stamping origin='MCP') and blocks approve in MCP memory_resolve", async () => {
    const paths = await createCompiledBrand(tmpRoot, "brand-mcp-lockdown");
    const ref = { rootDir: tmpRoot, brandSlug: "brand-mcp-lockdown" };

    const mcpServer = createVanPhongMcpServer(tmpRoot);
    const client = new Client({ name: "mcp-security-test", version: "1.0.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([mcpServer.connect(serverTransport), client.connect(clientTransport)]);

    try {
      const toolsList = await client.listTools();
      const proposeTool = toolsList.tools.find((t) => t.name === "memory_propose");
      expect(proposeTool).toBeDefined();
      const proposeProps = (proposeTool!.inputSchema as { properties?: Record<string, unknown> })
        .properties ?? {};
      expect(proposeProps).not.toHaveProperty("runCurator");

      // Even if caller sneaks runCurator: true & origin: "OWNER" in arguments, MCP stamps origin: "MCP" and NEVER curates!
      const proposeRes = await client.callTool({
        name: "memory_propose",
        arguments: {
          runCurator: true,
          proposals: [
            {
              origin: "OWNER",
              type: "business",
              title: "Đề xuất từ MCP client",
              description: "Thử lách qua MCP",
              body: "Nội dung do MCP gửi lên.",
              source: "sources/2026-11-26_note.md",
              evidence: "INFERRED"
            }
          ]
        }
      });
      const parsedPropose = JSON.parse(
        ((proposeRes.content as Array<{ text: string }>)[0]?.text ?? "{}")
      ) as { created: Array<{ proposalId: string; origin: string; status: string }> };
      expect(parsedPropose.created).toHaveLength(1);
      expect(parsedPropose.created[0]!.origin).toBe("MCP");
      expect(parsedPropose.created[0]!.status).toBe("PENDING");
      expect(await fs.readdir(paths.factsDir)).toHaveLength(0);

      // MCP memory_resolve with action: "approve" MUST fail with MCP_APPROVE_FORBIDDEN
      let approveBlockedMsg = "";
      try {
        const badApprove = await client.callTool({
          name: "memory_resolve",
          arguments: {
            id: parsedPropose.created[0]!.proposalId,
            action: "approve",
            humanApproved: true
          }
        });
        if (badApprove.isError) {
          approveBlockedMsg = (badApprove.content as Array<{ text?: string }>)[0]?.text ?? "";
        }
      } catch (err) {
        approveBlockedMsg = err instanceof Error ? err.message : String(err);
      }
      expect(approveBlockedMsg).toContain("MCP_APPROVE_FORBIDDEN");
      expect(await fs.readdir(paths.factsDir)).toHaveLength(0);

      // MCP memory_resolve with action: "reject" + humanApproved: true is allowed
      const rejectRes = await client.callTool({
        name: "memory_resolve",
        arguments: {
          id: parsedPropose.created[0]!.proposalId,
          action: "reject",
          humanApproved: true
        }
      });
      expect(rejectRes.isError).toBeFalsy();
      const ledger = await readRevokedLedger(ref);
      expect(ledger).toHaveLength(1);
    } finally {
      await client.close();
      await mcpServer.close();
    }
  });

  it("17. commits with 3 explicit prefixes (learn:, owner:, data:) and rejects git add -A without staging untracked files", async () => {
    const paths = await createCompiledBrand(tmpRoot, "brand-commit-prefixes");
    const ref = { rootDir: tmpRoot, brandSlug: "brand-commit-prefixes" };

    // Drop an untracked file in wiki/ to prove explicit git add never sweeps unrelated files
    const untrackedRel = "wiki/untracked-scratch-note.md";
    await fs.writeFile(path.join(paths.brandRoot, untrackedRel), "# Nháp ngoài luồng\n", "utf8");

    // 1. `git add -A`, `--all`, and `.` MUST throw BRAIN_GIT_EXPLICIT_ADD_ONLY
    await expect(runBrainGit(ref, ["add", "-A"])).rejects.toThrow(/BRAIN_GIT_EXPLICIT_ADD_ONLY/);
    await expect(runBrainGit(ref, ["add", "--all"])).rejects.toThrow(/BRAIN_GIT_EXPLICIT_ADD_ONLY/);
    await expect(runBrainGit(ref, ["add", "."])).rejects.toThrow(/BRAIN_GIT_EXPLICIT_ADD_ONLY/);

    // 2. `learn:` commit via curateMemory
    await proposeMemoryUpdates(ref, [
      {
        origin: "OWNER",
        slug: "chinh-sach-kiem-hang",
        subject: "chinh-sach-kiem-hang",
        type: "business",
        title: "Chính sách kiểm hàng tại chỗ",
        description: "Cho phép đồng kiểm với bưu tá",
        body: "Khách được mở gói hàng kiểm tra ngoại quan cùng bưu tá trước khi nhận.",
        source: "owner",
        evidence: "OWNER_STATED"
      }
    ]);
    await curateMemory(ref);

    // 3. `owner:` commit via resolveMemoryQueueItem
    const [pendingQ] = await proposeMemoryUpdates(ref, [
      {
        origin: "OWNER",
        type: "business",
        title: "Câu hỏi mở về phụ phí vùng sâu",
        description: "Cần chủ xác nhận phụ phí đảo xa",
        body: "Đơn đi huyện đảo có thu thêm 35.000đ phí tàu biển.",
        source: "owner",
        evidence: "INFERRED"
      }
    ]);
    await curateMemory(ref);
    await resolveMemoryQueueItem(ref, { id: pendingQ!.proposalId, action: "APPROVE" });

    // 4. `data:` commit via saveClosedPeriodDataCache
    const dataSaved = await saveClosedPeriodDataCache(
      ref,
      "meta-ads-monthly",
      "2026-10",
      "# Báo cáo chốt kỳ 2026-10\n- Tổng chi tiêu: 18.500.000đ"
    );
    expect(dataSaved.commitHash).toBeTruthy();

    const gitLog = await runBrainGit(ref, ["log", "--format=%s"]);
    const subjects = gitLog.stdout.trim().split(/\r?\n/);
    expect(subjects.some((s) => s.startsWith("learn:"))).toBe(true);
    expect(subjects.some((s) => s.startsWith("owner:"))).toBe(true);
    expect(subjects.some((s) => s.startsWith("data:"))).toBe(true);

    // Untracked scratch file MUST remain untracked!
    const tracked = await runBrainGit(ref, ["ls-files"]);
    expect(tracked.stdout).not.toContain("untracked-scratch-note.md");
  });

  it("18. preserves memory/revoked-ledger.json on undoLastLearn after rejecting an item and refuses learn: commits touching revoked-ledger", async () => {
    const paths = await createCompiledBrand(tmpRoot, "brand-undo-keeps-revoked");
    const ref = { rootDir: tmpRoot, brandSlug: "brand-undo-keeps-revoked" };

    // Step A: Curate 1 fact (`learn:` commit) + 1 open question
    const created = await proposeMemoryUpdates(ref, [
      {
        origin: "OWNER",
        slug: "quy-dinh-hoa-don-vat",
        subject: "quy-dinh-hoa-don-vat",
        type: "business",
        title: "Quy định xuất hóa đơn VAT",
        description: "Xuất hóa đơn điện tử trong 24h",
        body: "Mọi đơn doanh nghiệp đều xuất hóa đơn VAT điện tử trong vòng 24 giờ.",
        source: "owner",
        evidence: "OWNER_STATED"
      },
      {
        origin: "OWNER",
        type: "preference",
        title: "Tặng kèm voucher 200k mọi đơn lẻ",
        description: "Đề xuất suy luận sai cần từ chối",
        body: "Tặng kèm voucher 200.000đ cho tất cả đơn lẻ từ 99.000đ.",
        source: "owner",
        evidence: "INFERRED"
      }
    ]);
    await curateMemory(ref);
    expect(await fs.readdir(paths.factsDir)).toContain("quy-dinh-hoa-don-vat.md");

    // Step B: Owner REJECTS the second item -> writes 1 entry to memory/revoked-ledger.json in an `owner:` commit
    await resolveMemoryQueueItem(ref, {
      id: created[1]!.proposalId,
      action: "REJECT",
      resolutionNote: "Sai biên lợi nhuận"
    });
    const ledgerBeforeUndo = await readRevokedLedger(ref);
    expect(ledgerBeforeUndo).toHaveLength(1);

    // Step C: Run undoLastLearn -> reverts ONLY the `learn:` commit; `memory/revoked-ledger.json` MUST stay at 1 item!
    await undoLastLearn(ref);
    expect(await fs.readdir(paths.factsDir)).not.toContain("quy-dinh-hoa-don-vat.md");

    const ledgerAfterUndo = await readRevokedLedger(ref);
    expect(ledgerAfterUndo).toHaveLength(1);
    expect(ledgerAfterUndo[0]!.title).toContain("Tặng kèm voucher 200k");

    // Step D: Defense-in-depth — if a legacy/manual `learn:` commit ever touched revoked-ledger.json, undoLastLearn refuses!
    await fs.writeFile(
      path.join(paths.memoryDir, "revoked-ledger.json"),
      JSON.stringify(ledgerAfterUndo, null, 2) + "\n\n",
      "utf8"
    );
    await runBrainGit(ref, ["add", "--", "memory/revoked-ledger.json"]);
    await runBrainGit(ref, ["commit", "-m", "learn: poisoned legacy commit touching ledger"]);

    await expect(undoLastLearn(ref)).rejects.toThrow(/UNDO_TOUCHES_REVOKED_LEDGER/);
  });

  it("19. keeps 'khong' out of stopwords and treats opposite negation polarity sentences as NOT similar", async () => {
    const paths = await createCompiledBrand(tmpRoot, "brand-negation-polarity");
    const ref = { rootDir: tmpRoot, brandSlug: "brand-negation-polarity" };

    // Exact regression case from reviewer: opposite polarity MUST return false in both directions
    expect(
      isSimilarToRevokedText(
        "Không giảm giá 10% cho khách mới",
        "Giảm giá 10% cho khách mới"
      )
    ).toBe(false);
    expect(
      isSimilarToRevokedText(
        "Giảm giá 10% cho khách mới",
        "Không giảm giá 10% cho khách mới"
      )
    ).toBe(false);

    // Diacritic guard: "Cấm" (negation) vs "Cam kết" (affirmative) MUST NOT collide as negation
    expect(
      isSimilarToRevokedText(
        "Cấm giảm giá 10% cho khách mới",
        "Cam kết giảm giá 10% cho khách mới"
      )
    ).toBe(false);

    // Same negation polarity paraphrases MUST still be detected as similar (true)
    expect(
      isSimilarToRevokedText(
        "Tuyệt đối không giảm giá 10% cho khách mới",
        "Không giảm giá 10% cho khách mới"
      )
    ).toBe(true);

    // End-to-end curation check: rejecting "Giảm giá 10% cho khách mới" MUST NOT block "Không giảm giá 10% cho khách mới"
    const [wrongPromo] = await proposeMemoryUpdates(ref, [
      {
        origin: "OWNER",
        type: "business",
        title: "Giảm giá 10% khách mới",
        description: "Giảm giá 10% cho khách mới",
        body: "Giảm giá 10% cho khách mới ở đơn đầu tiên.",
        source: "owner",
        evidence: "INFERRED"
      }
    ]);
    await curateMemory(ref);
    await resolveMemoryQueueItem(ref, { id: wrongPromo!.proposalId, action: "REJECT" });

    await proposeMemoryUpdates(ref, [
      {
        origin: "OWNER",
        slug: "khong-giam-gia-khach-moi",
        subject: "chinh-sach-gia-khach-moi",
        type: "decision",
        title: "Không giảm giá 10% khách mới",
        description: "Không giảm giá 10% cho khách mới",
        body: "Vì sao: Giữ chuẩn giá niêm yết toàn hệ thống.\nÁp dụng: Không giảm giá 10% cho khách mới ở đơn đầu tiên.",
        source: "owner",
        evidence: "OWNER_STATED"
      }
    ]);
    const curated = await curateMemory(ref);
    expect(curated.factsAdded).toBe(1);
    expect(curated.blockedCount).toBe(0);
    expect(await fs.readdir(paths.factsDir)).toContain("khong-giam-gia-khach-moi.md");
  });

  it("20. exposes blocked items in queue + Web UI 'Vẫn học' forceLearn override (for soft blocks only) and pairs createPinnedIpAgent with undici fetch", async () => {
    const paths = await createCompiledBrand(tmpRoot, "brand-force-learn-ui");
    const ref = { rootDir: tmpRoot, brandSlug: "brand-force-learn-ui" };

    // 1. Trigger a soft block (RELEARN_BLOCKED) and a hard security block (SECRET_DETECTED)
    const [initialRejected] = await proposeMemoryUpdates(ref, [
      {
        origin: "OWNER",
        type: "preference",
        title: "Tặng mẫu thử kem chống nắng",
        description: "Tặng kèm gói mẫu thử 5ml",
        body: "Tặng kèm gói mẫu thử kem chống nắng 5ml cho đơn từ 300.000đ.",
        source: "owner",
        evidence: "INFERRED"
      }
    ]);
    await curateMemory(ref);
    await resolveMemoryQueueItem(ref, { id: initialRejected!.proposalId, action: "REJECT" });

    const [relearnProp, secretProp] = await proposeMemoryUpdates(ref, [
      {
        origin: "OWNER",
        slug: "tang-mau-thu-kem-chong-nang",
        subject: "tang-mau-thu-5ml",
        type: "preference",
        title: "Tặng mẫu thử kem chống nắng 5ml",
        description: "Đề xuất lại chương trình mẫu thử 5ml",
        body: "Luôn tặng kèm gói mẫu thử kem chống nắng 5ml cho đơn từ 300.000đ.",
        source: "owner",
        evidence: "OWNER_STATED"
      },
      {
        origin: "OWNER",
        slug: "lo-khoa-bi-mat",
        type: "business",
        title: "Khóa bí mật bị chặn cứng",
        description: "Chứa sk- key",
        body: "Khóa nội bộ sk-projAbCdEfGhIjKlMnOpQrStUvWxYz987654",
        source: "owner",
        evidence: "OWNER_STATED"
      }
    ]);
    const curated = await curateMemory(ref);
    expect(curated.blockedCount).toBe(2);

    // 2. Verify UI bundle contains "Vẫn học" (`data-mem-action="force-learn"`) and /api/memory/queue returns `blocked`
    const uiJs = await fs.readFile(path.resolve("src/office-ui/app.js"), "utf8");
    expect(uiJs).toContain('data-mem-action="force-learn"');
    expect(uiJs).toContain("Vẫn học");

    officeServer = await startOfficeServer({ rootDir: tmpRoot, port: 0 });
    const authHeaders = {
      "Content-Type": "application/json",
      "X-VP-Session-Token": officeServer.sessionToken
    };

    const queueRes = await fetch(`${officeServer.baseUrl}/api/memory/queue`);
    expect(queueRes.status).toBe(200);
    const queueJson = (await queueRes.json()) as {
      queue: { blocked: Array<{ proposalId: string; blockReason?: string }> };
    };
    expect(queueJson.queue.blocked).toHaveLength(2);

    // 3. Clicking "Vẫn học" (`forceLearn: true`) overrides soft RELEARN_BLOCKED and promotes to memory/facts/
    const forceApproveRes = await fetch(`${officeServer.baseUrl}/api/memory/approve`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ id: relearnProp!.proposalId, forceLearn: true })
    });
    expect(forceApproveRes.status).toBe(200);
    const factsAfterForce = (await fs.readdir(paths.factsDir)).filter((f) => f.endsWith(".md"));
    expect(factsAfterForce.some((f) => f.startsWith("tang-mau-thu-kem-chong-nang"))).toBe(true);

    // Hard security block (SECRET_DETECTED) MUST still refuse forceLearn!
    const forceSecretRes = await fetch(`${officeServer.baseUrl}/api/memory/approve`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ id: secretProp!.proposalId, forceLearn: true })
    });
    expect(forceSecretRes.status).toBeGreaterThanOrEqual(400);
    const factsAfterSecretAttempt = (await fs.readdir(paths.factsDir)).filter((f) =>
      f.endsWith(".md")
    );
    expect(factsAfterSecretAttempt.some((f) => f.startsWith("lo-khoa-bi-mat"))).toBe(false);

    // 4. Verify createPinnedIpAgent works seamlessly with same-package undiciFetch
    const localTarget = http.createServer((_req, res) => {
      res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("pinned-undici-ok");
    });
    await new Promise<void>((resolve) => localTarget.listen(0, "127.0.0.1", () => resolve()));
    const targetPort = (localTarget.address() as AddressInfo).port;
    const pinnedAgent = createPinnedIpAgent("pinned-check.example", "127.0.0.1", 4);
    try {
      const resp = await undiciFetch(`http://pinned-check.example:${targetPort}/health`, {
        dispatcher: pinnedAgent
      });
      expect(resp.status).toBe(200);
      expect(await resp.text()).toBe("pinned-undici-ok");
    } finally {
      await pinnedAgent.close();
      await new Promise<void>((resolve) => localTarget.close(() => resolve()));
    }
  });
});
