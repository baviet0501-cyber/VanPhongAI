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
import { setMcpPageReaderOptionsForTests } from "../src/mcp/claude-brain-tools.js";
import { OptionalTelegramAdapter } from "../src/autopilot/telegram-adapter.js";
import { readBrandAutonomy } from "../src/autopilot/brand-autonomy.js";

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
    delete process.env.VP_DRY_RUN;
    setDefaultClaudeCliRunnerForTests(null);
    setMcpPageReaderOptionsForTests(undefined);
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

  // =========================================================================
  // PHẦN 2 & 3 — CLAUDE BRAIN MCP TOOLS & AUTONOMY GUARDS (TESTS 9..13, 15..18)
  // =========================================================================

  it("9, 10, 11. [Phần 2–3] post_publish_draft ignores humanApproved when autoPublish=false, publishes 1st post immediately when autoPublish=true + score>=8 (no 10-post wait), and enforces maxPostsPerDay", async () => {
    const { paths } = await setupCompiledTestBrand(tmpRoot, "derma-mcp-publish");

    let all1RunCalls = 0;
    const mockAll1 = http.createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
      const rpc = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
        id: number;
        params?: { name?: string; arguments?: Record<string, unknown> };
      };
      const toolName = rpc.params?.name;
      const toolArgs = rpc.params?.arguments ?? {};
      res.writeHead(200, { "Content-Type": "application/json" });

      if (toolName === "all1_api_request" && toolArgs.path === "/api/v1/automation/scenarios/validate") {
        res.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id: rpc.id,
            result: { structuredContent: { valid: true } }
          })
        );
        return;
      }
      if (toolName === "all1_api_request" && toolArgs.path === "/api/v1/automation/runs") {
        all1RunCalls++;
        res.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id: rpc.id,
            result: {
              structuredContent: {
                id: `run-mcp-${all1RunCalls}`,
                status: "completed",
                postUrl: `https://www.facebook.com/dermacalm/posts/100${all1RunCalls}`
              }
            }
          })
        );
        return;
      }
      res.end(
        JSON.stringify({
          jsonrpc: "2.0",
          id: rpc.id,
          result: { structuredContent: { profiles: [] } }
        })
      );
    });
    await new Promise<void>((resolve) => mockAll1.listen(0, "127.0.0.1", () => resolve()));
    const all1Port = (mockAll1.address() as AddressInfo).port;

    await saveTwoTierConnections(tmpRoot, "derma-mcp-publish", {
      global: {
        llmProvider: "CLAUDE_CODE",
        all1Browser: { endpointUrl: `http://127.0.0.1:${all1Port}/mcp`, apiKey: "k" }
      },
      brand: {
        browserProfileId: "prof-chrome-live-1",
        browserProfileName: "DermaCalm Chrome",
        targetPageUrl: "https://www.facebook.com/dermacalm"
      }
    });

    setDefaultClaudeCliRunnerForTests(async () => ({
      exitCode: 0,
      stderr: "",
      stdout: JSON.stringify({
        score: 8.9,
        factCheckFlags: [],
        critique: "Chuẩn SSOT 420.000đ."
      })
    }));

    const mcpServer = createVanPhongMcpServer(tmpRoot);
    const client = new Client({ name: "mcp-pub-test", version: "1.0.0" });
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await Promise.all([mcpServer.connect(st), client.connect(ct)]);

    try {
      // Submit Draft #1
      const d1Res = await client.callTool({
        name: "post_submit_draft",
        arguments: {
          cellId: "MA-H1-A",
          caption:
            "Chu trình tối giản hai bước buổi tối với Serum Phục Hồi B5 30ml niêm yết 420.000 đồng.",
          firstCommentFaq: "Chính sách đổi trả rõ ràng trong 7 ngày."
        }
      });
      const d1 = JSON.parse(((d1Res.content as Array<{ text: string }>)[0]?.text ?? "{}")) as {
        draftId: string;
        score: number;
      };
      expect(d1.score).toBe(8.9);

      // Test 9: Sneaking `humanApproved: true` into MCP `post_publish_draft` while `autoPublish` is OFF -> WAITING_OWNER_APPROVAL, 0 All1 calls!
      const blockedPub = await client.callTool({
        name: "post_publish_draft",
        arguments: {
          draftId: d1.draftId,
          humanApproved: true
        }
      });
      const blockedPayload = JSON.parse(
        ((blockedPub.content as Array<{ text: string }>)[0]?.text ?? "{}")
      ) as { status: string };
      expect(blockedPayload.status).toBe("WAITING_OWNER_APPROVAL");
      expect(all1RunCalls).toBe(0);

      // Test 10: Enable `autoPublish` with `maxPostsPerDay: 1` on first-time setup -> publishes immediately on 1st post (0 Trust Ladder streak needed!)
      await client.callTool({
        name: "autonomy_setup_submit",
        arguments: {
          autoPublish: { enabled: true, maxPostsPerDay: 1 },
          autoAds: { enabled: false }
        }
      });

      const okPub = await client.callTool({
        name: "post_publish_draft",
        arguments: { draftId: d1.draftId }
      });
      const okPayload = JSON.parse(
        ((okPub.content as Array<{ text: string }>)[0]?.text ?? "{}")
      ) as { status: string; postUrl: string };
      expect(okPayload.status).toBe("PUBLISHED");
      expect(okPayload.postUrl).toBe("https://www.facebook.com/dermacalm/posts/1001");
      expect(all1RunCalls).toBe(1);

      // Test 11: Submit Draft #2 on the same day -> exceeds `maxPostsPerDay = 1` -> REJECTED!
      const d2Res = await client.callTool({
        name: "post_submit_draft",
        arguments: {
          cellId: "MA-H2-B",
          caption:
            "Bổ sung độ ẩm dịu nhẹ vùng chữ T cùng Serum Phục Hồi B5 30ml giá niêm yết 420.000 đồng.",
          firstCommentFaq: "Đổi trả minh bạch trong 7 ngày."
        }
      });
      const d2 = JSON.parse(((d2Res.content as Array<{ text: string }>)[0]?.text ?? "{}")) as {
        draftId: string;
      };

      let capErr = "";
      try {
        const overCap = await client.callTool({
          name: "post_publish_draft",
          arguments: { draftId: d2.draftId }
        });
        if (overCap.isError) {
          capErr = (overCap.content as Array<{ text?: string }>)[0]?.text ?? "";
        }
      } catch (err) {
        capErr = err instanceof Error ? err.message : String(err);
      }
      expect(capErr).toContain("MAX_POSTS_PER_DAY_EXCEEDED");
      expect(all1RunCalls).toBe(1);
      expect(paths.brandRoot).toBeTruthy();
    } finally {
      await client.close();
      await mcpServer.close();
      await new Promise<void>((resolve) => mockAll1.close(() => resolve()));
    }
  });

  it("12, 13. [Phần 2–3] enforces strict autoAds cap schema (no defaults) and prevents MCP autonomy_setup_submit from enabling once autonomy.json exists (allowing disable only)", async () => {
    await setupCompiledTestBrand(tmpRoot, "derma-autonomy-lock");

    const mcpServer = createVanPhongMcpServer(tmpRoot);
    const client = new Client({ name: "mcp-autonomy-test", version: "1.0.0" });
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await Promise.all([mcpServer.connect(st), client.connect(ct)]);

    try {
      // Test 13: autoAds.enabled = true WITHOUT dailyCapVnd / totalCapVnd / dates -> schema error!
      let missingCapErr = "";
      try {
        const badAds = await client.callTool({
          name: "autonomy_setup_submit",
          arguments: {
            autoPublish: { enabled: false },
            autoAds: { enabled: true }
          }
        });
        if (badAds.isError) {
          missingCapErr = (badAds.content as Array<{ text?: string }>)[0]?.text ?? "";
        }
      } catch (err) {
        missingCapErr = err instanceof Error ? err.message : String(err);
      }
      expect(missingCapErr).toMatch(/MISSING_DAILY_CAP|MISSING_TOTAL_CAP/);

      // First-time setup with valid caps succeeds
      const firstSetup = await client.callTool({
        name: "autonomy_setup_submit",
        arguments: {
          autoPublish: { enabled: true, maxPostsPerDay: 2 },
          autoAds: {
            enabled: true,
            dailyCapVnd: 300_000,
            totalCapVnd: 2_100_000,
            startDate: "2026-11-26",
            endDate: "2026-12-03",
            maxActiveCampaigns: 2
          }
        }
      });
      expect(firstSetup.isError).toBeFalsy();

      // Test 12A: Once autonomy.json exists, attempting to pass enabled: true via MCP MUST fail!
      let reEnableErr = "";
      try {
        const attemptEnable = await client.callTool({
          name: "autonomy_setup_submit",
          arguments: {
            autoPublish: { enabled: true, maxPostsPerDay: 5 }
          }
        });
        if (attemptEnable.isError) {
          reEnableErr = (attemptEnable.content as Array<{ text?: string }>)[0]?.text ?? "";
        }
      } catch (err) {
        reEnableErr = err instanceof Error ? err.message : String(err);
      }
      expect(reEnableErr).toContain("AUTONOMY_MCP_ENABLE_FORBIDDEN");

      // Test 12B: Turning permissions OFF via MCP (`enabled: false`) IS permitted!
      const disableRes = await client.callTool({
        name: "autonomy_setup_submit",
        arguments: {
          autoPublish: { enabled: false },
          autoAds: { enabled: false }
        }
      });
      const disabledJson = JSON.parse(
        ((disableRes.content as Array<{ text: string }>)[0]?.text ?? "{}")
      ) as { autonomy: { autoPublish: { enabled: boolean }; autoAds: { enabled: boolean } } };
      expect(disabledJson.autonomy.autoPublish.enabled).toBe(false);
      expect(disabledJson.autonomy.autoAds.enabled).toBe(false);
    } finally {
      await client.close();
      await mcpServer.close();
    }
  });

  it("15. [Phần 2] brand_setup_submit writes ssot/ on first-time setup, and creates pending proposal without modifying ssot/ byte-for-byte when ssot/ already exists", async () => {
    const freshPaths = await initBrandVault(tmpRoot, "brand-first-setup");
    await setActiveBrand(tmpRoot, "brand-first-setup");

    const mcpServer = createVanPhongMcpServer(tmpRoot);
    const client = new Client({ name: "mcp-setup-test", version: "1.0.0" });
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await Promise.all([mcpServer.connect(st), client.connect(ct)]);

    try {
      // 1. First-time setup -> compiles 5 SSOT files directly
      const firstRes = await client.callTool({
        name: "brand_setup_submit",
        arguments: {
          brandName: "Nha Khoa Minh Tâm",
          uspStatement: "Bọc sứ bảo tồn răng thật, bảo hành điện tử chính hãng 10 năm.",
          products: [{ sku: "ZIR-01", name: "Răng sứ Zirconia Đức", priceVnd: 4_500_000 }],
          cogsRatio: 0.25,
          codReturnRate: 0.02
        }
      });
      const firstJson = JSON.parse(
        ((firstRes.content as Array<{ text: string }>)[0]?.text ?? "{}")
      ) as { status: string; ssotFiles: string[] };
      expect(firstJson.status).toBe("COMPILED_FIRST_TIME");
      expect(firstJson.ssotFiles).toHaveLength(5);

      // Snapshot all 5 ssot/*.md files byte-for-byte
      const beforeBytes = new Map<string, Buffer>();
      for (const f of firstJson.ssotFiles) {
        beforeBytes.set(f, await fs.readFile(path.join(freshPaths.ssotDir, f)));
      }

      // 2. Second call when ssot/ ALREADY exists -> stages pending proposal, ssot/ unchanged byte-for-byte!
      const secondRes = await client.callTool({
        name: "brand_setup_submit",
        arguments: {
          brandName: "Nha Khoa Minh Tâm Đổi Giá",
          uspStatement: "Thử ghi đè giá xuống 500.000đ trái phép",
          products: [{ sku: "ZIR-01", name: "Răng sứ Zirconia Đức", priceVnd: 500_000 }]
        }
      });
      const secondJson = JSON.parse(
        ((secondRes.content as Array<{ text: string }>)[0]?.text ?? "{}")
      ) as { status: string; proposalPath: string };
      expect(secondJson.status).toBe("PENDING_OWNER_APPROVAL");
      expect(secondJson.proposalPath).toContain("campaigns/pending-approvals/");

      for (const [f, oldBuf] of beforeBytes.entries()) {
        const afterBuf = await fs.readFile(path.join(freshPaths.ssotDir, f));
        expect(Buffer.compare(oldBuf, afterBuf)).toBe(0);
      }
    } finally {
      await client.close();
      await mcpServer.close();
    }
  });

  it("16, 17, 18. [Phần 2] enforces verbatim quote>=20 + MCP INFERRED on competitor_submit_findings, blocks lint-failing matrix items from storyboard_batch, and honors VP_DRY_RUN=1", async () => {
    const { paths } = await setupCompiledTestBrand(tmpRoot, "derma-comp-matrix-dry");

    // Local HTTP page simulating a public competitor site (pinned to 93.184.216.34 via lookupFn + custom fetchFn)
    const compHtml = `<html><body><h1>Serum Đối Thủ X</h1><p>Sản phẩm giao hàng sau 5 đến 7 ngày làm việc và chưa công bố chính sách đổi trả mở hộp.</p></body></html>`;
    setMcpPageReaderOptionsForTests({
      lookupFn: async () => [{ address: "93.184.216.34", family: 4 }],
      fetchFn: (async () =>
        new Response(compHtml, {
          status: 200,
          headers: { "content-type": "text/html; charset=utf-8" }
        })) as unknown as typeof fetch
    });

    let externalHitsInDryRun = 0;
    const trapExternal = http.createServer((_req, res) => {
      externalHitsInDryRun++;
      res.writeHead(500).end("Should not be called in VP_DRY_RUN=1");
    });
    await new Promise<void>((resolve) => trapExternal.listen(0, "127.0.0.1", () => resolve()));
    const trapPort = (trapExternal.address() as AddressInfo).port;
    await saveTwoTierConnections(tmpRoot, "derma-comp-matrix-dry", {
      global: {
        all1Browser: { endpointUrl: `http://127.0.0.1:${trapPort}/mcp`, apiKey: "k" }
      },
      brand: {
        browserProfileId: "prof-1",
        targetPageUrl: "https://www.facebook.com/dermacalm"
      }
    });

    const mcpServer = createVanPhongMcpServer(tmpRoot);
    const client = new Client({ name: "mcp-t16-18", version: "1.0.0" });
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await Promise.all([mcpServer.connect(st), client.connect(ct)]);

    try {
      // Test 16: Fetch competitor page + submit 1 short quote (<20 chars), 1 fabricated quote, and 1 valid verbatim quote
      const fetchRes = await client.callTool({
        name: "competitor_fetch_page",
        arguments: { url: "https://competitor-demo.example/serum" }
      });
      const fetchJson = JSON.parse(
        ((fetchRes.content as Array<{ text: string }>)[0]?.text ?? "{}")
      ) as { ok: boolean; sourcePath: string };
      expect(fetchJson.ok).toBe(true);
      expect(fetchJson.sourcePath).toMatch(/^sources\/competitors\//);

      const submitFindingsRes = await client.callTool({
        name: "competitor_submit_findings",
        arguments: {
          sourcePath: fetchJson.sourcePath,
          findings: [
            {
              insight: "Trích dẫn quá ngắn",
              quote: "giao hàng sau 5",
              counterAngle: "Giao nhanh 24h"
            },
            {
              insight: "Trích dẫn tự bịa không có trong trang nguồn",
              quote: "Cam kết hoàn tiền gấp đôi nếu khách không hài lòng sau ba ngày",
              counterAngle: "Đổi trả 7 ngày"
            },
            {
              insight: "Đối thủ giao chậm 5-7 ngày và thiếu chính sách đổi trả mở hộp",
              quote: "giao hàng sau 5 đến 7 ngày làm việc và chưa công bố chính sách đổi trả",
              counterAngle: "Nhấn mạnh đổi trả minh bạch 7 ngày của DermaCalm Lab"
            }
          ]
        }
      });
      const findingsJson = JSON.parse(
        ((submitFindingsRes.content as Array<{ text: string }>)[0]?.text ?? "{}")
      ) as { acceptedCount: number; rejectedCount: number; reportPath: string };
      expect(findingsJson.acceptedCount).toBe(1);
      expect(findingsJson.rejectedCount).toBe(2);
      expect(findingsJson.reportPath).toMatch(/^campaigns\/competitor-reports\/\d{4}-\d{2}-\d{2}\.md$/);

      const propFiles = (await fs.readdir(paths.proposalsDir)).filter((f) => f.endsWith(".json"));
      expect(propFiles).toHaveLength(1);
      const storedProp = JSON.parse(
        await fs.readFile(path.join(paths.proposalsDir, propFiles[0]!), "utf8")
      ) as { origin: string; evidence: string };
      expect(storedProp.origin).toBe("MCP");
      expect(storedProp.evidence).toBe("INFERRED");

      // Verify content_context returns priors + voc + lessons + latestCompetitorReport
      const ctxRes = await client.callTool({ name: "content_context", arguments: {} });
      const ctxJson = JSON.parse(
        ((ctxRes.content as Array<{ text: string }>)[0]?.text ?? "{}")
      ) as {
        products: Array<{ sellingPriceVnd: number }>;
        memory: { winningPriors: unknown; vocBank: unknown };
        latestCompetitorReport: { content: string } | null;
      };
      expect(ctxJson.products[0]!.sellingPriceVnd).toBe(420_000);
      expect(ctxJson.memory.winningPriors).toBeTruthy();
      expect(ctxJson.latestCompetitorReport?.content).toContain("chưa công bố chính sách đổi trả");

      // Test 17: `content_submit_matrix` rejects Decree 38 / AI-slop violating item and writes ZERO storyboard_batch files!
      const badMatrixRes = await client.callTool({
        name: "content_submit_matrix",
        arguments: {
          items: [
            {
              cellId: "MA-H1-A",
              funnelStage: "SEE",
              persuasionModel: "PAS",
              hookVariants: CLEAN_5_HOOKS,
              postCaption:
                "Không phải mỹ phẩm thường mà là sản phẩm số 1 Việt Nam trị dứt điểm 100% mụn!",
              firstCommentFaq: "Đổi trả 7 ngày.",
              bodyScenes: [
                {
                  sceneIndex: 1,
                  durationSec: 18,
                  visualAction: "Thoa serum",
                  ttsLine: "Serum cấp ẩm dịu nhẹ cho vùng chữ T",
                  onscreenText: "DỊU NHẸ CHỮ T",
                  assetHint: "b5"
                }
              ],
              ctaText: "Nhắn tin ngay để nhận tư vấn."
            }
          ]
        }
      });
      const badMatrixJson = JSON.parse(
        ((badMatrixRes.content as Array<{ text: string }>)[0]?.text ?? "{}")
      ) as { status: string; passedCount: number; failedCount: number; workflowExport: unknown };
      expect(badMatrixJson.status).toBe("REJECTED_BY_LINT");
      expect(badMatrixJson.passedCount).toBe(0);
      expect(badMatrixJson.failedCount).toBe(1);
      expect(badMatrixJson.workflowExport).toBeNull();
      expect(await fs.readdir(paths.workflowBatchesDir)).toHaveLength(0);

      // Test 18: `VP_DRY_RUN=1` -> zero network requests to All1 Browser or Meta API!
      setDefaultClaudeCliRunnerForTests(async () => ({
        exitCode: 0,
        stderr: "",
        stdout: JSON.stringify({ score: 9.0, factCheckFlags: [], critique: "OK" })
      }));
      const cleanDraftRes = await client.callTool({
        name: "post_submit_draft",
        arguments: {
          cellId: "MA-H1-A",
          caption:
            "Chu trình hai bước buổi tối gọn nhẹ với Serum Phục Hồi B5 30ml niêm yết 420.000 đồng.",
          firstCommentFaq: "Đổi trả minh bạch trong 7 ngày."
        }
      });
      const cleanDraft = JSON.parse(
        ((cleanDraftRes.content as Array<{ text: string }>)[0]?.text ?? "{}")
      ) as { draftId: string };

      process.env.VP_DRY_RUN = "1";
      const dryPub = await client.callTool({
        name: "post_publish_draft",
        arguments: { draftId: cleanDraft.draftId }
      });
      const dryAds = await client.callTool({
        name: "ads_launch_for_post",
        arguments: { draftId: cleanDraft.draftId, dailyBudgetVnd: 200_000, durationDays: 5 }
      });
      expect(JSON.parse(((dryPub.content as Array<{ text: string }>)[0]?.text ?? "{}")).status).toBe(
        "DRY_RUN"
      );
      expect(JSON.parse(((dryAds.content as Array<{ text: string }>)[0]?.text ?? "{}")).status).toBe(
        "DRY_RUN"
      );
      expect(externalHitsInDryRun).toBe(0);
    } finally {
      await client.close();
      await mcpServer.close();
      await new Promise<void>((resolve) => trapExternal.close(() => resolve()));
    }
  });

  it("14. [Phần 3] executes Telegram /batdang, /batads, and /dung emergency stop — pausing all system ads and disabling both autoPublish and autoAds", async () => {
    const { paths } = await setupCompiledTestBrand(tmpRoot, "derma-telegram-dung");

    // Seed 2 ACTIVE system campaigns in campaigns/ads-ledger.json
    await fs.writeFile(
      path.join(paths.campaignsDir, "ads-ledger.json"),
      JSON.stringify(
        {
          brandSlug: "derma-telegram-dung",
          updatedAt: new Date().toISOString(),
          entries: [
            {
              draftId: "d-01",
              campaignId: "camp-sys-01",
              adSetId: "adset-sys-01",
              adId: "ad-sys-01",
              dailyBudgetVnd: 200_000,
              status: "ACTIVE"
            },
            {
              draftId: "d-02",
              campaignId: "camp-sys-02",
              adSetId: "adset-sys-02",
              adId: "ad-sys-02",
              dailyBudgetVnd: 150_000,
              status: "ACTIVE"
            }
          ]
        },
        null,
        2
      ) + "\n",
      "utf8"
    );

    const pendingUpdates = [
      {
        update_id: 101,
        message: {
          chat: { id: "998877" },
          from: { id: "998877" },
          text: "/batdang 4"
        }
      },
      {
        update_id: 102,
        message: {
          chat: { id: "998877" },
          from: { id: "998877" },
          text: "/batads 350000 2450000 2026-12-10"
        }
      }
    ];

    const mockTgServer = http.createServer(async (req, res) => {
      for await (const _ of req) {
        // drain
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      if (req.url?.includes("/getUpdates")) {
        const batch = pendingUpdates.splice(0, pendingUpdates.length);
        res.end(JSON.stringify({ ok: true, result: batch }));
        return;
      }
      res.end(JSON.stringify({ ok: true, result: { message_id: 1 } }));
    });
    await new Promise<void>((resolve) => mockTgServer.listen(0, "127.0.0.1", () => resolve()));
    const tgPort = (mockTgServer.address() as AddressInfo).port;

    const tg = new OptionalTelegramAdapter(
      { enabled: true, botToken: "bot-test-token", ownerChatId: "998877" },
      { apiBaseUrl: `http://127.0.0.1:${tgPort}` }
    );

    try {
      // 1. Owner enables autoPublish (/batdang 4) & autoAds (/batads 350000 2450000 2026-12-10)
      await tg.pollTelegramUpdatesOnce(paths.brandRoot);
      const enabledState = await readBrandAutonomy(paths.brandRoot);
      expect(enabledState.autonomy.autoPublish.enabled).toBe(true);
      expect(enabledState.autonomy.autoPublish.maxPostsPerDay).toBe(4);
      expect(enabledState.autonomy.autoAds.enabled).toBe(true);
      expect(enabledState.autonomy.autoAds.dailyCapVnd).toBe(350_000);
      expect(enabledState.autonomy.autoAds.totalCapVnd).toBe(2_450_000);

      // 2. Owner sends `/dung` -> pauses ALL system ads + turns OFF both autoPublish & autoAds!
      pendingUpdates.push({
        update_id: 103,
        message: {
          chat: { id: "998877" },
          from: { id: "998877" },
          text: "/dung"
        }
      });
      await tg.pollTelegramUpdatesOnce(paths.brandRoot);

      const stoppedState = await readBrandAutonomy(paths.brandRoot);
      expect(stoppedState.autonomy.autoPublish.enabled).toBe(false);
      expect(stoppedState.autonomy.autoAds.enabled).toBe(false);
      expect(
        stoppedState.autonomy.history.some((h) => h.change.includes("DỪNG KHẨN CẤP"))
      ).toBe(true);

      const ledgerAfter = JSON.parse(
        await fs.readFile(path.join(paths.campaignsDir, "ads-ledger.json"), "utf8")
      ) as { entries: Array<{ status: string }> };
      expect(ledgerAfter.entries.every((e) => e.status === "PAUSED")).toBe(true);
    } finally {
      await new Promise<void>((resolve) => mockTgServer.close(() => resolve()));
    }
  });
});
