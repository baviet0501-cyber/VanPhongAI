import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { initBrandVault, setActiveBrand } from "../src/brain/vault.js";
import { runBrandAutoRecon } from "../src/onboarding/auto-recon.js";
import { compileBrandBrain } from "../src/onboarding/brand-compiler.js";
import { recordPerformancePriors, ingestAll1ChatFeedback, recordOwnerTasteSample } from "../src/brain/evolution.js";
import { recallMemory } from "../src/brain/memory/index.js";
import { readOwnerInbox } from "../src/autopilot/owner-inbox.js";
import { evaluateIndependentReviewerScore } from "../src/autopilot/draft-queue-and-trust.js";
import { evaluateAutopilotPublishGate } from "../src/autopilot/autopilot-gate.js";
import { runAutopilotCycleOnce } from "../src/autopilot/daemon-runner.js";
import {
  ClaudeCliProvider,
  readClaudeDailyUsage,
  setDefaultClaudeCliRunnerForTests,
  type ClaudeCliRunRequest
} from "../src/llm/claude-cli-provider.js";
import {
  readGlobalConnections,
  saveTwoTierConnections
} from "../src/office-server/connections-manager.js";
import { composeBrandDraftVia9Router } from "../src/office-server/live-web-composer.js";
import { createVanPhongMcpServer } from "../src/mcp/server.js";

const CLEAN_5_HOOKS = [
  {
    variantId: "H1",
    tactic: "OFFICE_AC",
    visualOpen: "Nhân viên văn phòng ngồi dưới điều hòa lạnh tám tiếng",
    ttsOpen: "Ngồi máy lạnh cả ngày làm vùng chữ T bóng dầu còn hai má khô căng?",
    onscreenOpen: "CÂN BẰNG ẨM CHỮ T"
  },
  {
    variantId: "H2",
    tactic: "COST_WASTE",
    visualOpen: "Ba lọ mỹ phẩm dở dang xếp gọn trên kệ gương",
    ttsOpen: "Đổi nhiều bước phức tạp mà làn da nhạy cảm vẫn dễ châm chích?",
    onscreenOpen: "TỐI GIẢN 2 BƯỚC"
  },
  {
    variantId: "H3",
    tactic: "TIMELINE_14D",
    visualOpen: "Lịch để bàn khoanh tròn cột mốc mười bốn ngày",
    ttsOpen: "Nhật ký hai tuần phục hồi độ ẩm dịu nhẹ mỗi buổi tối trước khi ngủ.",
    onscreenOpen: "NHẬT KÝ 14 ĐÊM"
  },
  {
    variantId: "H4",
    tactic: "DAILY_COST",
    visualOpen: "Nhỏ hai giọt tinh chất trong suốt lên đầu ngón tay",
    ttsOpen: "Chi phí mỗi tối gọn nhẹ với lọ ba mươi mililit dùng đều đặn cả tháng.",
    onscreenOpen: "TIẾT KIỆM MỖI NGÀY"
  },
  {
    variantId: "H5",
    tactic: "RETURN_POLICY",
    visualOpen: "Chuyên viên đóng gói hộp sản phẩm kèm phiếu đổi trả minh bạch",
    ttsOpen: "Áp dụng chính sách đổi trả rõ ràng trong bảy ngày theo đúng quy định.",
    onscreenOpen: "ĐỔI TRẢ 7 NGÀY"
  }
];

async function setupCompiledTestBrand(rootDir: string, slug = "derma-claude-t1") {
  const paths = await initBrandVault(rootDir, slug);
  await setActiveBrand(rootDir, slug);
  await fs.writeFile(
    path.join(paths.inputDir, "brief.md"),
    [
      "# Thương hiệu: DermaCalm Lab",
      "- USP: Tối giản chu trình chăm da nhạy cảm, đổi trả minh bạch trong 7 ngày.",
      "- SKU: SRM-B5 | Tên: Serum Phục Hồi B5 30ml | Giá bán: 420000 VND"
    ].join("\n"),
    "utf8"
  );
  const audit = await runBrandAutoRecon(paths.brandRoot, {});
  const compiled = await compileBrandBrain(paths.brandRoot, audit, {
    brandSlug: slug,
    brandNameOverride: "DermaCalm Lab",
    cogsRatio: 0.3,
    codReturnRate: 0.1,
    replenishmentCycleDays: 30
  });
  return { paths, compiled };
}

describe("Claude Code 100% Brain — Floor 1 -> Text Post -> Meta Ads (Mandatory Tests)", () => {
  let tmpRoot: string;

  beforeEach(async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-claude-t1-"));
    setDefaultClaudeCliRunnerForTests(null);
  });

  afterEach(async () => {
    setDefaultClaudeCliRunnerForTests(null);
    await fs.rm(tmpRoot, { recursive: true, force: true });
  });

  // =========================================================================
  // PHẦN 1 — CLAUDE CODE LLM PROVIDER & 70/30 MEMORY RECALL (TESTS 5..8)
  // =========================================================================

  it("5. [Phần 1] defaults llmProvider to CLAUDE_CODE and runs the full chain with ZERO requests to 9Router", async () => {
    const { paths } = await setupCompiledTestBrand(tmpRoot);

    // Default config check
    const defaultGlobal = await readGlobalConnections(tmpRoot);
    expect(defaultGlobal.llmProvider).toBe("CLAUDE_CODE");
    expect(defaultGlobal.maxClaudeCallsPerDay).toBe(60);

    // Trap server on 9Router port: any request increments nineRouterHits!
    let nineRouterHits = 0;
    const trap9Router = http.createServer((_req, res) => {
      nineRouterHits++;
      res.writeHead(500).end("9Router MUST NOT be called in CLAUDE_CODE mode");
    });
    await new Promise<void>((resolve) => trap9Router.listen(0, "127.0.0.1", () => resolve()));
    const trapPort = (trap9Router.address() as AddressInfo).port;

    await saveTwoTierConnections(tmpRoot, "derma-claude-t1", {
      global: {
        llmProvider: "CLAUDE_CODE",
        nineRouter: {
          baseUrl: `http://127.0.0.1:${trapPort}/v1`,
          apiKey: "unused",
          model: "unused"
        }
      }
    });

    const recordedClaudeCalls: ClaudeCliRunRequest[] = [];
    setDefaultClaudeCliRunnerForTests(async (req) => {
      recordedClaudeCalls.push(req);
      if (req.stdinPrompt.includes("[INDEPENDENT_REVIEWER]")) {
        return {
          exitCode: 0,
          stderr: "",
          stdout: JSON.stringify({
            type: "result",
            subtype: "success",
            is_error: false,
            structured_output: {
              score: 9.1,
              factCheckFlags: [],
              critique: "Khớp chuẩn bảng giá 420.000 VND và giọng văn SSOT."
            }
          })
        };
      }
      return {
        exitCode: 0,
        stderr: "",
        stdout: JSON.stringify({
          type: "result",
          subtype: "success",
          is_error: false,
          structured_output: {
            cellId: "MA-H1-A",
            postCaption:
              "Chu trình tối giản 2 bước buổi tối cùng Serum Phục Hồi B5 30ml giá niêm yết 420.000 đồng cho dân văn phòng.",
            firstCommentFaq: "Chính sách đổi trả minh bạch trong 7 ngày theo đúng hồ sơ SSOT.",
            hookVariants: CLEAN_5_HOOKS,
            bodyVisualAction: "Nhỏ 2 giọt tinh chất thoa nhẹ vùng chữ T",
            bodyTtsLine: "Serum Phục Hồi B5 30ml niêm yết 420.000 đồng hỗ trợ cấp ẩm dịu nhẹ.",
            bodyOnscreenText: "GIÁ NIÊM YẾT: 420.000Đ",
            ctaText: "Nhắn tin để nhận hướng dẫn sử dụng theo tình trạng da."
          }
        })
      };
    });

    try {
      const composed = await composeBrandDraftVia9Router(tmpRoot, "derma-claude-t1", {
        directive: "Viết bài giới thiệu chu trình tối giản buổi tối cho dân văn phòng",
        autoPublishIfPassed: false
      });
      expect(composed.draft.gatePassed).toBe(true);
      expect(composed.draft.crossReviewScore).toBeGreaterThanOrEqual(8.0);

      const cycle = await runAutopilotCycleOnce(tmpRoot);
      expect(cycle.workflowExported).toBe(true);
      expect(paths.brandRoot).toBeTruthy();

      expect(recordedClaudeCalls.length).toBeGreaterThanOrEqual(4);
      expect(nineRouterHits).toBe(0);
    } finally {
      await new Promise<void>((resolve) => trap9Router.close(() => resolve()));
    }
  });

  it("6. [Phần 1] passes --tools '', --strict-mcp-config, --json-schema and stdin prompt to claude Reviewer, and fails closed (independentScore=null, not auto-approved) on CLI error", async () => {
    const { paths, compiled } = await setupCompiledTestBrand(tmpRoot, "derma-reviewer-gate");

    let capturedReq: ClaudeCliRunRequest | null = null;
    const okClaudeReviewer = new ClaudeCliProvider({
      rootDir: tmpRoot,
      brandRoot: paths.brandRoot,
      model: "claude-sonnet-4-5",
      runner: async (req) => {
        capturedReq = req;
        return {
          exitCode: 0,
          stderr: "",
          stdout: JSON.stringify({
            score: 8.8,
            factCheckFlags: [],
            critique: "Bài viết tuân thủ đúng bảng giá 420.000đ."
          })
        };
      }
    });

    const candidate = {
      postCaption:
        "Tối giản chu trình buổi tối với Serum Phục Hồi B5 30ml niêm yết 420.000 đồng, đổi trả minh bạch 7 ngày.",
      firstCommentFaq: "1. Không cồn khô. 2. Đổi trả trong 7 ngày.",
      hookVariants: CLEAN_5_HOOKS
    };

    const okRev = await evaluateIndependentReviewerScore(
      compiled.brandContext,
      candidate,
      okClaudeReviewer
    );
    expect(okRev.independentScore).toBe(8.8);
    expect(capturedReq).not.toBeNull();

    // Mandatory CLI flags & stdin transport verification
    expect(capturedReq!.args).toContain("-p");
    expect(capturedReq!.args).toContain("--output-format");
    expect(capturedReq!.args).toContain("json");
    expect(capturedReq!.args).toContain("--json-schema");
    const toolsFlagIdx = capturedReq!.args.indexOf("--tools");
    expect(toolsFlagIdx).toBeGreaterThanOrEqual(0);
    expect(capturedReq!.args[toolsFlagIdx + 1]).toBe("");
    expect(capturedReq!.args).toContain("--strict-mcp-config");
    expect(capturedReq!.args).toContain("--no-session-persistence");
    expect(capturedReq!.args).toContain("--model");
    expect(capturedReq!.args).toContain("claude-sonnet-4-5");
    // Prompt MUST travel via stdin, NEVER stuffed into CLI args!
    expect(capturedReq!.stdinPrompt).toContain("Serum Phục Hồi B5 30ml");
    expect(capturedReq!.args.join(" ")).not.toContain("Serum Phục Hồi B5 30ml");

    // Now simulate Claude CLI error / Max quota exhaustion -> fail closed (independentScore = null -> gate rejects!)
    const failingClaudeReviewer = new ClaudeCliProvider({
      rootDir: tmpRoot,
      brandRoot: paths.brandRoot,
      runner: async () => ({
        exitCode: 1,
        stdout: "",
        stderr: "Error: Claude Max usage limit reached, try again later"
      })
    });

    const failedRev = await evaluateIndependentReviewerScore(
      compiled.brandContext,
      candidate,
      failingClaudeReviewer
    );
    expect(failedRev.independentScore).toBeNull();
    expect(failedRev.factCheckFlags.some((f) => f.includes("CLAUDE_MAX_QUOTA_EXCEEDED"))).toBe(
      true
    );

    const gateVerdict = await evaluateAutopilotPublishGate(paths.brandRoot, {
      draftId: "draft-fail-closed-01",
      cellId: "MA-H1-A",
      content: candidate.postCaption,
      firstCommentFaq: candidate.firstCommentFaq,
      crossReviewScore: failedRev.independentScore
    });
    expect(gateVerdict.autoApproved).toBe(false);
    expect(gateVerdict.receipt).toBeNull();
  });

  it("7. [Phần 1] tracks daily calls in workspace/.claude-usage/<YYYY-MM-DD>.json and rejects + escalates to Owner Inbox when exceeding maxClaudeCallsPerDay", async () => {
    const { paths, compiled } = await setupCompiledTestBrand(tmpRoot, "derma-daily-cap");
    const fixedDate = new Date("2026-11-26T09:30:00.000Z");

    let runnerInvocations = 0;
    const cappedProvider = new ClaudeCliProvider({
      rootDir: tmpRoot,
      brandRoot: paths.brandRoot,
      maxClaudeCallsPerDay: 2,
      nowDateFn: () => fixedDate,
      runner: async () => {
        runnerInvocations++;
        return {
          exitCode: 0,
          stderr: "",
          stdout: JSON.stringify({
            score: 9.0,
            factCheckFlags: [],
            critique: "OK"
          })
        };
      }
    });

    const sampleCandidate = {
      postCaption:
        "Serum Phục Hồi B5 30ml giá niêm yết 420.000 đồng giúp làm dịu vùng chữ T cho da dầu nhạy cảm.",
      firstCommentFaq: "Đổi trả minh bạch trong 7 ngày.",
      hookVariants: CLEAN_5_HOOKS
    };

    // Call 1 & Call 2 succeed
    const r1 = await evaluateIndependentReviewerScore(
      compiled.brandContext,
      sampleCandidate,
      cappedProvider
    );
    const r2 = await evaluateIndependentReviewerScore(
      compiled.brandContext,
      sampleCandidate,
      cappedProvider
    );
    expect(r1.independentScore).toBe(9.0);
    expect(r2.independentScore).toBe(9.0);
    expect(runnerInvocations).toBe(2);

    const usageRecord = await readClaudeDailyUsage(tmpRoot, "2026-11-26", 2);
    expect(usageRecord.count).toBe(2);

    // Call 3 exceeds maxClaudeCallsPerDay=2 -> rejected BEFORE spawning runner + Owner Inbox escalation created!
    const r3 = await evaluateIndependentReviewerScore(
      compiled.brandContext,
      sampleCandidate,
      cappedProvider
    );
    expect(r3.independentScore).toBeNull();
    expect(runnerInvocations).toBe(2);

    const inbox = await readOwnerInbox(paths.brandRoot);
    expect(inbox.escalations.some((e) => e.type === "CLAUDE_QUOTA_LIMIT_REACHED")).toBe(true);
  });

  it("8. [Phần 1] returns winning-priors.json, voc-bank.json, and lessons-and-checks.md in recallMemory and MCP memory_recall", async () => {
    const { paths } = await setupCompiledTestBrand(tmpRoot, "derma-recall-70-30");

    await recordPerformancePriors(
      paths.brandRoot,
      [
        {
          adId: "ad-win-01",
          cellId: "MA-H1-A",
          action: "GRADUATE_TO_SCALING_CBO",
          hookSummary: "Góc ngồi điều hòa 8 tiếng",
          outboundCtr: 0.032,
          cpl: 65_000,
          sampleSize: 6,
          spendVnd: 390_000
        }
      ],
      { dataOrigin: "CSV_IMPORT" }
    );
    await ingestAll1ChatFeedback(paths.brandRoot, {
      source: "ALL1_CHAT",
      newCustomerQuotes: [{ category: "PAIN", quote: "Ngồi máy lạnh da đổ dầu vùng mũi" }],
      unansweredQuestions: [],
      lostDealReasons: []
    });
    await recordOwnerTasteSample(
      paths.brandRoot,
      "content-strategist",
      "Câu dài dòng",
      "Câu ngắn gọn đi thẳng vào giá 420.000đ",
      "concise-opening"
    );

    const directRecall = await recallMemory({ rootDir: tmpRoot, brandSlug: "derma-recall-70-30" });
    expect((directRecall.winningPriors.rules as unknown[]).length).toBeGreaterThanOrEqual(1);
    expect((directRecall.vocBank.entries as unknown[]).length).toBeGreaterThanOrEqual(1);
    expect(directRecall.lessonsAndChecksMarkdown).toContain("concise-opening");

    // Also verify via MCP `memory_recall` tool
    const mcpServer = createVanPhongMcpServer(tmpRoot);
    const client = new Client({ name: "recall-70-30-client", version: "1.0.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([mcpServer.connect(serverTransport), client.connect(clientTransport)]);
    try {
      const mcpRes = await client.callTool({ name: "memory_recall", arguments: {} });
      const payload = JSON.parse(
        ((mcpRes.content as Array<{ text: string }>)[0]?.text ?? "{}")
      ) as {
        winningPriors: { exploitRatio: number; rules: Array<{ verdict: string }> };
        vocBank: { entries: Array<{ quote: string }> };
        lessonsAndChecksMarkdown: string;
      };
      expect(payload.winningPriors.exploitRatio).toBe(0.7);
      expect(payload.winningPriors.rules[0]!.verdict).toBe("WINNER");
      expect(payload.vocBank.entries[0]!.quote).toContain("máy lạnh");
      expect(payload.lessonsAndChecksMarkdown).toContain("concise-opening");
    } finally {
      await client.close();
      await mcpServer.close();
    }
  });
});
