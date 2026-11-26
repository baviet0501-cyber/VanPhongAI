import crypto from "node:crypto";
import fs from "node:fs/promises";
import { commitBrainOwnerPass, listBrainLearnCommits, type BrainCommitInfo } from "./brain-git.js";
import { FactDocumentSchema, serializeFactMarkdown } from "./fact-schema.js";
import {
  parseBrandMemoryRef,
  rebuildMemoryIndex,
  recordRevokedMemoryEntry,
  safeBrandPath,
  slugifyMemoryKey,
  type BrandMemoryRef,
  type StoredMemoryProposal
} from "./index.js";

export interface MemoryQueueSnapshot {
  brandSlug: string;
  pendingProposals: StoredMemoryProposal[];
  openQuestions: StoredMemoryProposal[];
  conflicts: StoredMemoryProposal[];
  blocked: StoredMemoryProposal[];
  recentLearnCommits: BrainCommitInfo[];
  openQuestionsMarkdown: string;
}

export async function listMemoryReviewQueue(
  brand: BrandMemoryRef
): Promise<MemoryQueueSnapshot> {
  const ref = parseBrandMemoryRef(brand);
  const proposalsDir = safeBrandPath(ref, "proposals");
  const files = (await fs.readdir(proposalsDir).catch(() => [] as string[]))
    .filter((f) => f.endsWith(".json"))
    .sort();

  const all: StoredMemoryProposal[] = [];
  for (const fileName of files) {
    try {
      const raw = await fs.readFile(safeBrandPath(ref, `proposals/${fileName}`), "utf8");
      all.push(JSON.parse(raw) as StoredMemoryProposal);
    } catch {
      // Ignore unreadable file
    }
  }

  all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  let openQuestionsMarkdown = "";
  try {
    openQuestionsMarkdown = await fs.readFile(
      safeBrandPath(ref, "wiki/_open-questions.md"),
      "utf8"
    );
  } catch {
    openQuestionsMarkdown = "";
  }

  const recentLearnCommits = await listBrainLearnCommits(ref, 10);

  return {
    brandSlug: ref.brandSlug,
    pendingProposals: all.filter(
      (p) => p.status === "PENDING" || p.status === "PENDING_OWNER_REVIEW"
    ),
    openQuestions: all.filter((p) => p.status === "OPEN_QUESTION"),
    conflicts: all.filter((p) => p.status === "CONFLICT"),
    blocked: all.filter((p) => p.status === "BLOCKED"),
    recentLearnCommits,
    openQuestionsMarkdown
  };
}

export interface ResolveMemoryItemResult {
  id: string;
  action: "APPROVE" | "REJECT" | "FORCE_LEARN";
  proposal: StoredMemoryProposal;
  resolutionFilePath: string | null;
}

const NON_OVERRIDABLE_BLOCK_CODES = [
  "SECRET_DETECTED",
  "FORBIDDEN_TARGET_PATH",
  "LEARN_LOCK_PROTECTED",
  "PROMPT_INJECTION_BLOCKED"
];

/**
 * Step 4 — Approve, Force-Learn ("Vẫn học"), or Reject an item in the Memory Review Queue.
 * - REJECT: sets `revoked: true`, appends to `memory/revoked-ledger.json`, commits ONLY touched files under `owner:` prefix.
 * - APPROVE on CONFLICT: creates `ssot/resolutions/<YYYY-MM-DD>-<topic>.md` ONLY AFTER human approval, commits under `owner:`.
 * - APPROVE on OPEN_QUESTION / PENDING / PENDING_OWNER_REVIEW: promotes to verified fact, commits under `owner:`.
 * - FORCE_LEARN ("Vẫn học") on BLOCKED (e.g. RELEARN_BLOCKED): allows human owner to override soft curator blocks, commits under `owner:`.
 */
export async function resolveMemoryQueueItem(
  brand: BrandMemoryRef,
  input: {
    id: string;
    action: "APPROVE" | "REJECT" | "FORCE_LEARN";
    forceLearn?: boolean;
    resolutionNote?: string;
  }
): Promise<ResolveMemoryItemResult> {
  const ref = parseBrandMemoryRef(brand);
  const targetId = input.id.trim();
  if (!targetId) {
    throw new Error("Thiếu mã mục cần duyệt/bác (id).");
  }

  const proposalsDir = safeBrandPath(ref, "proposals");
  const files = (await fs.readdir(proposalsDir).catch(() => [] as string[])).filter((f) =>
    f.endsWith(".json")
  );

  let matchedFile: string | null = null;
  let matchedProposal: StoredMemoryProposal | null = null;

  for (const fileName of files) {
    const raw = await fs.readFile(safeBrandPath(ref, `proposals/${fileName}`), "utf8");
    const parsed = JSON.parse(raw) as StoredMemoryProposal;
    if (
      parsed.proposalId === targetId ||
      parsed.conflictId === targetId ||
      parsed.questionId === targetId
    ) {
      matchedFile = fileName;
      matchedProposal = parsed;
      break;
    }
  }

  if (!matchedFile || !matchedProposal) {
    throw new Error(`Không tìm thấy mục bộ nhớ chờ duyệt có mã "${targetId}".`);
  }

  const nowIso = new Date().toISOString();
  const propRelPath = `proposals/${matchedFile}`;

  if (input.action === "REJECT") {
    matchedProposal.status = "REJECTED";
    matchedProposal.revoked = true;
    matchedProposal.updatedAt = nowIso;
    await fs.writeFile(
      safeBrandPath(ref, propRelPath),
      JSON.stringify(matchedProposal, null, 2) + "\n",
      "utf8"
    );

    await recordRevokedMemoryEntry(ref, {
      id: targetId,
      kind: matchedProposal.kind,
      title: matchedProposal.title,
      text: `${matchedProposal.title} ${matchedProposal.body}`.trim(),
      reason: input.resolutionNote?.trim() || "Chủ doanh nghiệp bác bỏ trong hàng chờ bộ nhớ."
    });

    await commitBrainOwnerPass(ref, `reject ${targetId}`, [
      propRelPath,
      "memory/revoked-ledger.json"
    ]);
    return {
      id: targetId,
      action: "REJECT",
      proposal: matchedProposal,
      resolutionFilePath: null
    };
  }

  // Check if item was BLOCKED -> requires explicit FORCE_LEARN / forceLearn ("Vẫn học") and must not be a hard security wall
  const isForceLearn = input.action === "FORCE_LEARN" || input.forceLearn === true;
  if (matchedProposal.status === "BLOCKED") {
    if (!isForceLearn) {
      throw new Error(
        `BLOCKED_PROPOSAL_REQUIRES_FORCE_LEARN: Mục "${targetId}" đang bị chặn (${matchedProposal.blockReason ?? "BLOCKED"}). Muốn ghi nhận cần bấm "Vẫn học" (forceLearn: true).`
      );
    }
    const reasonStr = matchedProposal.blockReason ?? "";
    if (NON_OVERRIDABLE_BLOCK_CODES.some((code) => reasonStr.includes(code))) {
      throw new Error(
        `SECURITY_BLOCK_NOT_OVERRIDABLE: Không thể "Vẫn học" cho mục vi phạm hàng rào an ninh cứng (${reasonStr}).`
      );
    }
  }

  if (matchedProposal.status === "CONFLICT") {
    const datePrefix = nowIso.slice(0, 10);
    const topicSlug = slugifyMemoryKey(matchedProposal.subject || matchedProposal.title);
    const resolutionsDirAbs = safeBrandPath(ref, "ssot/resolutions");
    await fs.mkdir(resolutionsDirAbs, { recursive: true });

    let relResPath = `ssot/resolutions/${datePrefix}-${topicSlug}.md`;
    for (let idx = 0; idx < 50; idx++) {
      const candidateRel =
        idx === 0
          ? `ssot/resolutions/${datePrefix}-${topicSlug}.md`
          : `ssot/resolutions/${datePrefix}-${topicSlug}-${idx + 1}.md`;
      try {
        await fs.access(safeBrandPath(ref, candidateRel));
      } catch {
        relResPath = candidateRel;
        break;
      }
    }

    const oldFact = matchedProposal.conflictingFact;
    const ownerConclusion =
      input.resolutionNote?.trim() ||
      `Áp dụng theo mốc hiệu lực từng bản: Bản cũ (${oldFact?.source ?? "bộ nhớ"}) cho giai đoạn trước ${matchedProposal.effectiveFrom ?? "mốc mới"}, và Bản mới (${matchedProposal.source}) áp dụng từ ${matchedProposal.effectiveFrom ?? "ngày duyệt"}. Chưa rõ ngày đơn hàng thì hỏi khách ngày đặt trước khi trả lời.`;

    const resolutionMarkdown = [
      `# PHIẾU CHỐT MÂU THUẪN TRI THỨC — ${matchedProposal.title}`,
      "",
      `1. **Các bản đối chiếu:** \`${oldFact?.source ?? "memory/facts"}\` (Bản 1) vs \`${matchedProposal.source}\` (Bản 2)`,
      `2. **Phạm vi thương hiệu:** \`${ref.brandSlug}\``,
      `3. **Ngày có hiệu lực:**`,
      `   - Bản 1: \`${oldFact?.effectiveFrom ?? "Đang áp dụng (không ghi mốc bắt đầu)"}\``,
      `   - Bản 2: \`${matchedProposal.effectiveFrom ?? "Theo quyết định chốt bên dưới"}\``,
      `4. **Nội dung nguyên văn:**`,
      `   - Bản 1: "${(oldFact?.body ?? "").replace(/\r?\n/g, " ")}"`,
      `   - Bản 2: "${matchedProposal.body.replace(/\r?\n/g, " ")}"`,
      `5. **Người chốt & Thời điểm:** Chủ doanh nghiệp (\`humanApproved: true\`) — \`${nowIso}\``,
      "",
      `## Kết luận áp dụng`,
      ownerConclusion,
      "",
      `## Lịch sử chốt`,
      `- ${datePrefix}, Chủ doanh nghiệp: ${ownerConclusion}`,
      ""
    ].join("\n");

    await fs.writeFile(safeBrandPath(ref, relResPath), resolutionMarkdown, "utf8");

    const decisionId = `fact-res-${Date.now()}-${crypto.randomBytes(2).toString("hex")}`;
    const decisionFileName = `phieu-chot-${topicSlug}-${Date.now().toString(36)}.md`;
    const decisionFactRel = `memory/facts/${decisionFileName}`;
    const decisionDoc = FactDocumentSchema.parse({
      frontmatter: {
        id: decisionId,
        type: "decision",
        title: `Phiếu chốt: ${matchedProposal.title}`.slice(0, 90),
        description: `Đã chốt giai đoạn hiệu lực tại ${relResPath}`.slice(0, 100),
        source: "owner",
        evidence: "OWNER_STATED",
        createdAt: nowIso,
        ...(matchedProposal.effectiveFrom ? { effectiveFrom: matchedProposal.effectiveFrom } : {}),
        subject: `resolution-${topicSlug}`
      },
      body: `Vì sao: Hai nguồn (${oldFact?.source ?? "bản cũ"} và ${matchedProposal.source}) có quy định theo giai đoạn khác nhau.\nÁp dụng: ${ownerConclusion} (Chi tiết tại \`${relResPath}\`).`
    });
    await fs.writeFile(safeBrandPath(ref, decisionFactRel), serializeFactMarkdown(decisionDoc), "utf8");

    matchedProposal.status = "APPROVED";
    matchedProposal.resolutionFilePath = relResPath;
    matchedProposal.appliedFactId = decisionId;
    matchedProposal.appliedFactFile = decisionFileName;
    matchedProposal.updatedAt = nowIso;
    await fs.writeFile(
      safeBrandPath(ref, propRelPath),
      JSON.stringify(matchedProposal, null, 2) + "\n",
      "utf8"
    );

    await rebuildMemoryIndex(ref);
    await commitBrainOwnerPass(ref, `approve-conflict ${targetId}`, [
      propRelPath,
      relResPath,
      decisionFactRel,
      "memory/MEMORY.md"
    ]);
    return {
      id: targetId,
      action: "APPROVE",
      proposal: matchedProposal,
      resolutionFilePath: relResPath
    };
  }

  // Promote OPEN_QUESTION / PENDING / PENDING_OWNER_REVIEW / force-learned BLOCKED -> verified OWNER_STATED fact
  const promotedId = `fact-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
  const promotedFileName = `${slugifyMemoryKey(matchedProposal.slug || matchedProposal.title)}-${Date.now().toString(36)}.md`;
  const promotedFactRel = `memory/facts/${promotedFileName}`;
  const effectiveBody =
    matchedProposal.type === "decision" &&
    (!/Vì sao\s*:/i.test(matchedProposal.body) || !/Áp dụng\s*:/i.test(matchedProposal.body))
      ? `Vì sao: Chủ doanh nghiệp đã xác nhận trực tiếp từ hàng chờ bộ nhớ.\nÁp dụng: ${matchedProposal.body}`
      : matchedProposal.body;

  const promotedDoc = FactDocumentSchema.parse({
    frontmatter: {
      id: promotedId,
      type: matchedProposal.type,
      title: matchedProposal.title,
      description: matchedProposal.description.slice(0, 100),
      source:
        matchedProposal.source === "owner" || matchedProposal.source.startsWith("sources/")
          ? matchedProposal.source
          : "owner",
      evidence: "OWNER_STATED",
      createdAt: nowIso,
      ...(matchedProposal.effectiveFrom ? { effectiveFrom: matchedProposal.effectiveFrom } : {}),
      subject: slugifyMemoryKey(matchedProposal.subject || matchedProposal.title)
    },
    body: effectiveBody
  });

  await fs.writeFile(safeBrandPath(ref, promotedFactRel), serializeFactMarkdown(promotedDoc), "utf8");

  matchedProposal.status = "APPROVED";
  matchedProposal.evidence = "OWNER_STATED";
  matchedProposal.appliedFactId = promotedId;
  matchedProposal.appliedFactFile = promotedFileName;
  matchedProposal.updatedAt = nowIso;
  await fs.writeFile(
    safeBrandPath(ref, propRelPath),
    JSON.stringify(matchedProposal, null, 2) + "\n",
    "utf8"
  );

  await rebuildMemoryIndex(ref);
  await commitBrainOwnerPass(
    ref,
    isForceLearn ? `force-learn ${targetId}` : `approve ${targetId}`,
    [propRelPath, promotedFactRel, "memory/MEMORY.md"]
  );

  return {
    id: targetId,
    action: isForceLearn ? "FORCE_LEARN" : "APPROVE",
    proposal: matchedProposal,
    resolutionFilePath: null
  };
}
