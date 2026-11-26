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
import { OptionalTelegramAdapter } from "../src/autopilot/telegram-adapter.js";
import { readBrandAutonomy, updateAutonomyByOwner } from "../src/autopilot/brand-autonomy.js";
import {
  computeDraftContentHash,
  evaluateIndependentReviewerScore,
  readTrustLadder,
  saveDraftToQueue,
  saveTrustLadder
} from "../src/autopilot/draft-queue-and-trust.js";
import {
  readAdsLedger,
  setDefaultMetaAdsWriterOptionsForTests,
  verifyMetaGraphApiVersionLive
} from "../src/bridges/meta-ads-writer.js";
import { evaluateAutopilotPublishGate } from "../src/autopilot/autopilot-gate.js";
import {
  runAutopilotCycleOnce,
  runLightweightGuardOnce
} from "../src/autopilot/daemon-runner.js";
import {
  ClaudeCliProvider,
  ClaudeCliProviderError,
  parseClaudeCmdShimToExePath,
  readClaudeDailyUsage,
  resolveClaudeCliExecutable,
  runClaudeCliSelfTest,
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
    setDefaultMetaAdsWriterOptionsForTests(undefined);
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
        daemonContentEnabled: true,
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

  // =========================================================================
  // PHẦN 4 — META ADS WRITER, HARD CAPS, CURRENCY OFFSETS & SECRET REDACTION (TESTS 19..26)
  // =========================================================================

  it("19, 20, 21, 22, 26. [Phần 4] creates PAUSED ads when autoAds=false, blocks all 3 cap breaches with 0 Meta calls, sets spend_cap + end_time + special_ad_categories:[], blocks duplicate draftId launch, and reads metaGraphApiVersion from config", async () => {
    const { paths } = await setupCompiledTestBrand(tmpRoot, "derma-meta-writer");
    const fixedNow = new Date("2026-11-26T10:00:00.000Z");

    const metaRequests: Array<{ method: string; url: string; body: Record<string, unknown> | null }> = [];
    let accountCurrency = "VND";

    setDefaultMetaAdsWriterOptionsForTests({
      graphBaseUrl: "https://mock-graph.example",
      nowDateFn: () => fixedNow,
      fetchFn: (async (inputUrl: string | URL | Request, init?: RequestInit) => {
        const urlStr = String(inputUrl);
        const method = init?.method ?? "GET";
        const bodyObj =
          typeof init?.body === "string"
            ? (JSON.parse(init.body) as Record<string, unknown>)
            : null;
        metaRequests.push({ method, url: urlStr, body: bodyObj });

        if (method === "GET" && urlStr.includes("?fields=currency")) {
          return new Response(JSON.stringify({ id: "act_555666", currency: accountCurrency }), {
            status: 200
          });
        }
        if (method === "GET" && urlStr.includes("/dermacalm?fields=id")) {
          return new Response(JSON.stringify({ id: "1122334455" }), { status: 200 });
        }
        if (method === "POST" && urlStr.endsWith("/campaigns")) {
          return new Response(JSON.stringify({ id: `camp-${metaRequests.length}` }), { status: 200 });
        }
        if (method === "POST" && urlStr.endsWith("/adsets")) {
          return new Response(JSON.stringify({ id: `adset-${metaRequests.length}` }), { status: 200 });
        }
        if (method === "POST" && urlStr.endsWith("/adcreatives")) {
          return new Response(JSON.stringify({ id: `creative-${metaRequests.length}` }), {
            status: 200
          });
        }
        if (method === "POST" && urlStr.endsWith("/ads")) {
          return new Response(JSON.stringify({ id: `ad-${metaRequests.length}` }), { status: 200 });
        }
        return new Response(JSON.stringify({ success: true }), { status: 200 });
      }) as unknown as typeof fetch
    });

    // Configure custom metaGraphApiVersion ("v26.0") + metaMarketingApiVersion ("v25.0") to verify Test 26!
    await saveTwoTierConnections(tmpRoot, "derma-meta-writer", {
      global: {
        llmProvider: "CLAUDE_CODE",
        metaMarketingApiVersion: "v25.0",
        metaGraphApiVersion: "v26.0"
      },
      brand: {
        targetPageUrl: "https://www.facebook.com/dermacalm",
        metaAdsReadOnly: {
          adAccountId: "555666",
          accessToken: "EAAB_SECRET_WRITER_TOKEN_112233"
        }
      }
    });

    const seedPublishedDraft = async (draftId: string, postIdNum: string) => {
      const cap = `Bài đăng thật ${draftId} giới thiệu Serum Phục Hồi B5 30ml giá 420.000 đồng.`;
      const faq = "Đổi trả minh bạch trong 7 ngày.";
      const hash = computeDraftContentHash(cap, faq);
      await saveDraftToQueue(paths.brandRoot, {
        draftId,
        brandSlug: "derma-meta-writer",
        agentId: "agent_03_content_matrix",
        dataMode: "REAL",
        directive: "Seed published post",
        createdAt: fixedNow.toISOString(),
        updatedAt: fixedNow.toISOString(),
        publishMethod: "ALL1_BROWSER_NATIVE_UI_ONLY",
        status: "PUBLISHED_ON_BROWSER",
        cellId: "MA-H1-A",
        originalCaption: cap,
        postCaption: cap,
        firstCommentFaq: faq,
        factCheckFlags: [],
        contentHash: hash,
        approvedContentHash: hash,
        crossReviewScore: 9.2,
        reviewerCritique: "OK",
        gatePassed: true,
        gateFailureReasons: [],
        workflowBatchId: null,
        hookVariants: [],
        postUrl: `https://www.facebook.com/dermacalm/posts/${postIdNum}`,
        rejectionReason: null,
        boundBrowserProfileName: "DermaCalm Chrome",
        boundTargetPageUrl: "https://www.facebook.com/dermacalm"
      });
    };

    await seedPublishedDraft("draft-pub-paused", "70001");
    await seedPublishedDraft("draft-pub-active", "70002");
    await seedPublishedDraft("draft-pub-cap-test", "70003");

    const mcpServer = createVanPhongMcpServer(tmpRoot);
    const client = new Client({ name: "mcp-ads-writer", version: "1.0.0" });
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await Promise.all([mcpServer.connect(st), client.connect(ct)]);

    try {
      // Test 19 & Test 26: `autoAds` is OFF -> creates campaign + adset + ad with `status: "PAUSED"`,
      // uses `metaGraphApiVersion` ("v26.0") for page lookup and `metaMarketingApiVersion` ("v25.0") for Ads!
      const pausedLaunch = await client.callTool({
        name: "ads_launch_for_post",
        arguments: {
          draftId: "draft-pub-paused",
          dailyBudgetVnd: 150_000,
          durationDays: 3
        }
      });
      const pausedJson = JSON.parse(
        ((pausedLaunch.content as Array<{ text: string }>)[0]?.text ?? "{}")
      ) as { status: string; objectStoryId: string; graphApiVersion: string; marketingApiVersion: string };
      expect(pausedJson.status).toBe("PAUSED");
      expect(pausedJson.objectStoryId).toBe("1122334455_70001");
      expect(pausedJson.graphApiVersion).toBe("v26.0");
      expect(pausedJson.marketingApiVersion).toBe("v25.0");

      expect(metaRequests.some((r) => r.url.includes("/v26.0/dermacalm?fields=id"))).toBe(true);
      const firstCampPost = metaRequests.find((r) => r.url.endsWith("/v25.0/act_555666/campaigns"));
      expect(firstCampPost?.body?.status).toBe("PAUSED");

      // Test 22: Launching a 2nd time for the same `draft-pub-paused` -> REJECTED with 0 extra Meta requests!
      const callsBeforeDup = metaRequests.length;
      let dupErr = "";
      try {
        const dupRes = await client.callTool({
          name: "ads_launch_for_post",
          arguments: { draftId: "draft-pub-paused", dailyBudgetVnd: 150_000, durationDays: 3 }
        });
        if (dupRes.isError) dupErr = (dupRes.content as Array<{ text?: string }>)[0]?.text ?? "";
      } catch (err) {
        dupErr = err instanceof Error ? err.message : String(err);
      }
      expect(dupErr).toContain("DUPLICATE_ADS_LAUNCH_FOR_DRAFT");
      expect(metaRequests.length).toBe(callsBeforeDup);

      // Now enable `autoAds` with dailyCap=300_000, totalCap=1_000_000, maxActiveCampaigns=1, endDate="2026-12-02"
      await updateAutonomyByOwner(paths.brandRoot, "OWNER_UI", {
        autoPublish: { enabled: true, maxPostsPerDay: 3 },
        autoAds: {
          enabled: true,
          dailyCapVnd: 300_000,
          totalCapVnd: 1_000_000,
          startDate: "2026-11-26",
          endDate: "2026-12-02",
          maxActiveCampaigns: 1
        }
      });

      // Test 20A: Exceeding `dailyCapVnd` (350_000 > 300_000) -> rejected with ZERO Meta requests!
      metaRequests.length = 0;
      let dailyCapErr = "";
      try {
        const res = await client.callTool({
          name: "ads_launch_for_post",
          arguments: { draftId: "draft-pub-cap-test", dailyBudgetVnd: 350_000, durationDays: 2 }
        });
        if (res.isError) dailyCapErr = (res.content as Array<{ text?: string }>)[0]?.text ?? "";
      } catch (err) {
        dailyCapErr = err instanceof Error ? err.message : String(err);
      }
      expect(dailyCapErr).toContain("ADS_DAILY_CAP_EXCEEDED");
      expect(metaRequests).toHaveLength(0);

      // Test 20B: Exceeding projected `totalCapVnd` (250_000 * 5 = 1_250_000 > 1_000_000) -> rejected with ZERO Meta requests!
      let totalCapErr = "";
      try {
        const res = await client.callTool({
          name: "ads_launch_for_post",
          arguments: { draftId: "draft-pub-cap-test", dailyBudgetVnd: 250_000, durationDays: 5 }
        });
        if (res.isError) totalCapErr = (res.content as Array<{ text?: string }>)[0]?.text ?? "";
      } catch (err) {
        totalCapErr = err instanceof Error ? err.message : String(err);
      }
      expect(totalCapErr).toContain("ADS_TOTAL_CAP_EXCEEDED");
      expect(metaRequests).toHaveLength(0);

      // Test 21: Valid ACTIVE launch (dailyBudget=200_000, durationDays=3 <= totalCap=1_000_000)
      // Verify `spend_cap` = min(200_000 * 3, 1_000_000) = 600_000, `special_ad_categories: []`, `end_time` = min(endDate, today+2d) = `2026-11-28T23:59:59+07:00`!
      accountCurrency = "VND";
      const activeLaunch = await client.callTool({
        name: "ads_launch_for_post",
        arguments: { draftId: "draft-pub-active", dailyBudgetVnd: 200_000, durationDays: 3 }
      });
      const activeJson = JSON.parse(
        ((activeLaunch.content as Array<{ text: string }>)[0]?.text ?? "{}")
      ) as { status: string; allocatedCapVnd: number; spendCapSubunits: number; endTime: string };
      expect(activeJson.status).toBe("ACTIVE");
      expect(activeJson.allocatedCapVnd).toBe(600_000);
      expect(activeJson.spendCapSubunits).toBe(600_000);
      expect(activeJson.endTime).toBe("2026-11-28T23:59:59+07:00");

      const activeCampReq = metaRequests.find((r) => r.url.endsWith("/campaigns"));
      const activeAdSetReq = metaRequests.find((r) => r.url.endsWith("/adsets"));
      expect(activeCampReq?.body).toMatchObject({
        special_ad_categories: [],
        spend_cap: 600_000,
        status: "ACTIVE"
      });
      expect(activeAdSetReq?.body).toMatchObject({
        daily_budget: 200_000,
        end_time: "2026-11-28T23:59:59+07:00",
        status: "ACTIVE"
      });

      // Test 20C: Now 1 ACTIVE campaign exists (`maxActiveCampaigns = 1`) -> launching another ACTIVE campaign is rejected with ZERO Meta requests!
      metaRequests.length = 0;
      let maxCampErr = "";
      try {
        const res = await client.callTool({
          name: "ads_launch_for_post",
          arguments: { draftId: "draft-pub-cap-test", dailyBudgetVnd: 50_000, durationDays: 2 }
        });
        if (res.isError) maxCampErr = (res.content as Array<{ text?: string }>)[0]?.text ?? "";
      } catch (err) {
        maxCampErr = err instanceof Error ? err.message : String(err);
      }
      expect(maxCampErr).toContain("ADS_MAX_ACTIVE_CAMPAIGNS_EXCEEDED");
      expect(metaRequests).toHaveLength(0);
    } finally {
      await client.close();
      await mcpServer.close();
    }
  });

  it("23, 24, 25. [Phần 4] auto-pauses ads hitting COST_KILL, pauses all ads when actual spend >= totalCapVnd, and NEVER leaks Meta accessToken in MCP outputs, errors, or workspace files", async () => {
    const { paths } = await setupCompiledTestBrand(tmpRoot, "derma-ads-guard-secret");
    const secretToken = "EAAB_ULTRA_SECRET_NEVER_LEAK_9988776655";

    await saveTwoTierConnections(tmpRoot, "derma-ads-guard-secret", {
      global: {
        llmProvider: "CLAUDE_CODE",
        metaMarketingApiVersion: "v25.0"
      },
      brand: {
        pageId: "123456789",
        targetPageUrl: "https://www.facebook.com/dermacalm",
        metaAdsReadOnly: {
          adAccountId: "act_777888",
          accessToken: secretToken
        }
      }
    });

    await updateAutonomyByOwner(paths.brandRoot, "OWNER_UI", {
      autoPublish: { enabled: false, maxPostsPerDay: 2 },
      autoAds: {
        enabled: true,
        dailyCapVnd: 500_000,
        totalCapVnd: 1_000_000,
        startDate: "2026-11-20",
        endDate: "2026-12-10",
        maxActiveCampaigns: 3
      }
    });

    // Seed 2 ACTIVE system campaigns in ads-ledger.json
    await fs.writeFile(
      path.join(paths.campaignsDir, "ads-ledger.json"),
      JSON.stringify(
        {
          brandSlug: "derma-ads-guard-secret",
          updatedAt: "2026-11-20T00:00:00.000Z",
          entries: [
            {
              draftId: "d-kill-1",
              cellId: "MA-H2-C",
              postUrl: "https://www.facebook.com/dermacalm/posts/801",
              objectStoryId: "123456789_801",
              campaignId: "camp-kill-1",
              adSetId: "adset-kill-1",
              adCreativeId: "cr-kill-1",
              adId: "ad-kill-1",
              currency: "VND",
              dailyBudgetVnd: 200_000,
              durationDays: 10,
              spendCapSubunits: 1_000_000,
              endTimeIso: "2026-12-10T23:59:59+07:00",
              status: "ACTIVE",
              adSetStatus: "ACTIVE",
              adStatus: "ACTIVE",
              actualSpendVnd: 0,
              createdAt: "2026-11-16T00:00:00.000Z"
            },
            {
              draftId: "d-win-2",
              cellId: "MA-H1-A",
              postUrl: "https://www.facebook.com/dermacalm/posts/802",
              objectStoryId: "123456789_802",
              campaignId: "camp-win-2",
              adSetId: "adset-win-2",
              adCreativeId: "cr-win-2",
              adId: "ad-win-2",
              currency: "VND",
              dailyBudgetVnd: 200_000,
              durationDays: 10,
              spendCapSubunits: 1_000_000,
              endTimeIso: "2026-12-10T23:59:59+07:00",
              status: "ACTIVE",
              adSetStatus: "ACTIVE",
              adStatus: "ACTIVE",
              actualSpendVnd: 0,
              createdAt: "2026-11-16T00:00:00.000Z"
            }
          ]
        },
        null,
        2
      ) + "\n",
      "utf8"
    );

    const pausedObjectsOnMeta: string[] = [];
    let insightsScenario: "cost_kill_only" | "over_total_cap" | "echo_token_error" = "cost_kill_only";

    setDefaultMetaAdsWriterOptionsForTests({
      graphBaseUrl: "https://mock-graph.example",
      nowDateFn: () => new Date("2026-11-26T12:00:00.000Z"),
      fetchFn: (async (inputUrl: string | URL | Request, init?: RequestInit) => {
        const urlStr = String(inputUrl);
        const method = init?.method ?? "GET";

        if (method === "GET" && urlStr.includes("/insights")) {
          if (insightsScenario === "echo_token_error") {
            return new Response(
              JSON.stringify({
                error: { message: `Invalid OAuth access token: ${secretToken}` }
              }),
              { status: 400 }
            );
          }
          if (insightsScenario === "cost_kill_only") {
            // Ad 1: good CTR (400/20000 = 2%), high CPL (450k / 2 = 225k > 1.5x TCPL=100k) -> COST_KILL_NEW_CREATIVE!
            // Total spend = 450k + 200k = 650k < 1_000_000 totalCap
            return new Response(
              JSON.stringify({
                data: [
                  {
                    ad_id: "ad-kill-1",
                    ad_name: "[MA-H2-C] Hook Chi Phí Cao",
                    campaign_id: "camp-kill-1",
                    spend: "450000",
                    impressions: "20000",
                    outbound_clicks: "400",
                    video_p25_watched_actions: [{ value: "6500" }],
                    actions: [{ action_type: "lead", value: "2" }],
                    frequency: "1.4"
                  },
                  {
                    ad_id: "ad-win-2",
                    ad_name: "[MA-H1-A] Hook Hiệu Quả",
                    campaign_id: "camp-win-2",
                    spend: "200000",
                    impressions: "15000",
                    outbound_clicks: "350",
                    video_p25_watched_actions: [{ value: "5200" }],
                    actions: [{ action_type: "lead", value: "5" }],
                    frequency: "1.2"
                  }
                ]
              }),
              { status: 200 }
            );
          }
          // `over_total_cap`: total spend = 550k + 500k = 1,050,000 >= totalCapVnd (1,000,000) -> pause ALL!
          return new Response(
            JSON.stringify({
              data: [
                {
                  ad_id: "ad-kill-1",
                  ad_name: "[MA-H2-C] Hook A",
                  campaign_id: "camp-kill-1",
                  spend: "550000",
                  impressions: "25000",
                  outbound_clicks: "500",
                  video_p25_watched_actions: [{ value: "7000" }],
                  actions: [{ action_type: "lead", value: "8" }],
                  frequency: "1.4"
                },
                {
                  ad_id: "ad-win-2",
                  ad_name: "[MA-H1-A] Hook B",
                  campaign_id: "camp-win-2",
                  spend: "500000",
                  impressions: "25000",
                  outbound_clicks: "520",
                  video_p25_watched_actions: [{ value: "7200" }],
                  actions: [{ action_type: "lead", value: "9" }],
                  frequency: "1.3"
                }
              ]
            }),
            { status: 200 }
          );
        }

        if (method === "POST") {
          const idSeg = urlStr.split("/").pop() ?? "";
          pausedObjectsOnMeta.push(idSeg);
          return new Response(JSON.stringify({ success: true }), { status: 200 });
        }

        return new Response(JSON.stringify({}), { status: 200 });
      }) as unknown as typeof fetch
    });

    const mcpServer = createVanPhongMcpServer(tmpRoot);
    const client = new Client({ name: "mcp-ads-guard", version: "1.0.0" });
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await Promise.all([mcpServer.connect(st), client.connect(ct)]);

    try {
      // Test 24: `ad-kill-1` hits COST_KILL_NEW_CREATIVE -> automatically paused on Meta while `camp-win-2` stays ACTIVE!
      const status1Res = await client.callTool({
        name: "ads_status",
        arguments: { tcplOverride: 100_000 }
      });
      const status1Text = (status1Res.content as Array<{ text: string }>)[0]?.text ?? "{}";
      const status1 = JSON.parse(status1Text) as {
        dataOrigin: string;
        capOrExpiryTriggered: boolean;
        autoPausedIds: string[];
      };
      expect(status1.dataOrigin).toBe("REAL_API");
      expect(status1.capOrExpiryTriggered).toBe(false);
      expect(status1.autoPausedIds).toContain("ad-kill-1");
      expect(pausedObjectsOnMeta).toContain("ad-kill-1");

      const ledgerMid = await readAdsLedger(paths.brandRoot);
      expect(ledgerMid.entries.find((e) => e.adId === "ad-kill-1")?.adStatus).toBe("PAUSED");
      expect(ledgerMid.entries.find((e) => e.campaignId === "camp-win-2")?.status).toBe("ACTIVE");

      // Test 23: Insights show total spend (1,050,000) >= totalCapVnd (1,000,000) -> pauses ALL system campaigns!
      insightsScenario = "over_total_cap";
      const status2Res = await client.callTool({
        name: "ads_status",
        arguments: { tcplOverride: 100_000 }
      });
      const status2Text = (status2Res.content as Array<{ text: string }>)[0]?.text ?? "{}";
      const status2 = JSON.parse(status2Text) as {
        capOrExpiryTriggered: boolean;
        autoPausedIds: string[];
      };
      expect(status2.capOrExpiryTriggered).toBe(true);
      expect(pausedObjectsOnMeta).toContain("camp-win-2");

      const ledgerAfterCap = await readAdsLedger(paths.brandRoot);
      expect(ledgerAfterCap.entries.every((e) => e.status === "PAUSED")).toBe(true);

      // Test 25: Even when Meta API echoes the raw access token in an HTTP 400 error, it is REDACTED!
      insightsScenario = "echo_token_error";
      let errOutput = "";
      try {
        const errRes = await client.callTool({ name: "ads_status", arguments: {} });
        errOutput = JSON.stringify(errRes);
      } catch (err) {
        errOutput = err instanceof Error ? err.message : String(err);
      }
      expect(errOutput).not.toContain(secretToken);

      const setupStatusRes = await client.callTool({ name: "brand_setup_status", arguments: {} });
      const setupStatusText = JSON.stringify(setupStatusRes);
      expect(setupStatusText).not.toContain(secretToken);
      expect(status1Text).not.toContain(secretToken);
      expect(status2Text).not.toContain(secretToken);

      // Walk every file inside `workspace/` EXCEPT `integrations.local.json` -> secretToken MUST NOT appear anywhere!
      const walkFiles = async (dir: string): Promise<string[]> => {
        const entries = await fs.readdir(dir, { withFileTypes: true });
        const acc: string[] = [];
        for (const e of entries) {
          const full = path.join(dir, e.name);
          if (e.isDirectory()) {
            if (e.name === ".brain-git") continue;
            acc.push(...(await walkFiles(full)));
          } else {
            acc.push(full);
          }
        }
        return acc;
      };

      const allWorkspaceFiles = await walkFiles(path.join(tmpRoot, "workspace"));
      for (const filePath of allWorkspaceFiles) {
        if (path.basename(filePath) === "integrations.local.json") continue;
        const content = await fs.readFile(filePath, "utf8");
        expect(content).not.toContain(secretToken);
      }
    } finally {
      await client.close();
      await mcpServer.close();
    }
  });

  it.runIf(process.env.META_LIVE_CHECK === "1")(
    "Optional Live Meta API Version Check (META_LIVE_CHECK=1): calls GET /<version>/me?fields=id with real token",
    async () => {
      const liveToken = (process.env.META_LIVE_TOKEN ?? "").trim();
      if (!liveToken) {
        throw new Error("META_LIVE_CHECK=1 requires META_LIVE_TOKEN environment variable.");
      }
      const version = process.env.META_MARKETING_API_VERSION ?? "v25.0";
      const res = await verifyMetaGraphApiVersionLive({
        accessToken: liveToken,
        apiVersion: version
      });
      expect(res.id).toBeTruthy();
      expect(res.apiVersion).toBe(version);
    }
  );

  // ==========================================================================
  // PHẦN 5: Claude Code Repo Configuration (.mcp.json.example, .claude/*)
  // ==========================================================================
  it("27. [Phần 5] validates .mcp.json.example, .claude/settings.json PreToolUse Bash blocker, 4 scoped subagents, and 2 slash commands", async () => {
    const repoRoot = process.cwd();
    const { spawnSync } = await import("node:child_process");

    // 1. .mcp.json.example registers ONLY vanphongai-mcp
    const mcpExample = JSON.parse(
      await fs.readFile(path.join(repoRoot, ".mcp.json.example"), "utf8")
    ) as { mcpServers: Record<string, { command: string; args: string[] }> };
    expect(Object.keys(mcpExample.mcpServers)).toEqual(["vanphongai-mcp"]);
    expect(mcpExample.mcpServers["vanphongai-mcp"]?.command).toBe("npx");
    expect(mcpExample.mcpServers["vanphongai-mcp"]?.args).toEqual(["tsx", "src/mcp/server.ts"]);

    // 2. .claude/settings.json denies All1 Browser MCP + graph.facebook.com WebFetch, and blocks Bash bypasses
    const claudeSettings = JSON.parse(
      await fs.readFile(path.join(repoRoot, ".claude", "settings.json"), "utf8")
    ) as {
      permissions: { deny: string[] };
      hooks: { PreToolUse: Array<{ matcher: string; hooks: Array<{ type: string; command: string }> }> };
    };
    expect(claudeSettings.permissions.deny).toContain("mcp__all1-browser");
    expect(claudeSettings.permissions.deny).toContain("WebFetch(domain:graph.facebook.com)");

    const bashHookCmd = claudeSettings.hooks.PreToolUse.find((h) => h.matcher === "Bash")?.hooks[0]
      ?.command;
    expect(bashHookCmd).toBeTruthy();

    const runHook = (bashCommand: string) =>
      spawnSync(bashHookCmd!, {
        shell: true,
        input: JSON.stringify({ tool_name: "Bash", tool_input: { command: bashCommand } }),
        encoding: "utf8"
      });

    expect(runHook("curl http://127.0.0.1:47860/mcp").status).toBe(2);
    expect(runHook("curl https://graph.facebook.com/v25.0/me").status).toBe(2);
    expect(runHook("echo access_token=EAAB123").status).toBe(2);
    expect(runHook("npm run vp -- lint-copy \"Kiểm tra nội dung hợp lệ\"").status).toBe(0);

    // 3. 4 Subagents strictly scope `tools:` to their respective MCP domain
    const checkAgentTools = async (fileName: string, expectedTools: string[]) => {
      const md = await fs.readFile(path.join(repoRoot, ".claude", "agents", fileName), "utf8");
      const toolsMatch = /^tools:\s*(.+)$/m.exec(md);
      expect(toolsMatch).toBeTruthy();
      const parsedTools = toolsMatch![1]!
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .sort();
      expect(parsedTools).toEqual([...expectedTools].sort());
    };

    await checkAgentTools("doi-thu.md", [
      "WebSearch",
      "mcp__vanphongai-mcp__competitor_fetch_page",
      "mcp__vanphongai-mcp__competitor_submit_findings",
      "mcp__vanphongai-mcp__competitors_discovery_due",
      "mcp__vanphongai-mcp__competitors_discovery_submit",
      "mcp__vanphongai-mcp__competitors_list",
      "mcp__vanphongai-mcp__content_context",
      "mcp__vanphongai-mcp__memory_recall"
    ]);
    await checkAgentTools("tin-tuc.md", [
      "WebSearch",
      "mcp__vanphongai-mcp__content_context",
      "mcp__vanphongai-mcp__news_brief_due",
      "mcp__vanphongai-mcp__news_submit_brief"
    ]);
    await checkAgentTools("noi-dung.md", [
      "mcp__vanphongai-mcp__content_context",
      "mcp__vanphongai-mcp__content_submit_matrix",
      "mcp__vanphongai-mcp__lint_copy_gates",
      "mcp__vanphongai-mcp__memory_recall"
    ]);
    await checkAgentTools("dang-bai.md", [
      "mcp__vanphongai-mcp__autonomy_get",
      "mcp__vanphongai-mcp__post_publish_draft",
      "mcp__vanphongai-mcp__post_submit_draft"
    ]);
    await checkAgentTools("quang-cao.md", [
      "mcp__vanphongai-mcp__ads_launch_for_post",
      "mcp__vanphongai-mcp__ads_pause",
      "mcp__vanphongai-mcp__ads_status",
      "mcp__vanphongai-mcp__autonomy_get"
    ]);

    // 4. Slash commands use /vp-* prefix (no legacy setup-brand.md or tang1-chay-chuoi.md)
    const cmdFiles = await fs.readdir(path.join(repoRoot, ".claude", "commands"));
    expect(cmdFiles).not.toContain("setup-brand.md");
    expect(cmdFiles).not.toContain("tang1-chay-chuoi.md");

    const setupCmd = await fs.readFile(
      path.join(repoRoot, ".claude", "commands", "vp-setup.md"),
      "utf8"
    );
    expect(setupCmd).toContain("(Khuyến nghị)");
    expect(setupCmd).toContain("tiêu tiền thật tới mức trần bạn nhập");
    expect(setupCmd).toContain("brand_setup_submit");
    expect(setupCmd).toContain("autonomy_setup_submit");

    const runChainCmd = await fs.readFile(
      path.join(repoRoot, ".claude", "commands", "vp-chay.md"),
      "utf8"
    );
    expect(runChainCmd).toContain("doi-thu");
    expect(runChainCmd).toContain("noi-dung");
    expect(runChainCmd).toContain("dang-bai");
    expect(runChainCmd).toContain("quang-cao");
    expect(runChainCmd).toContain("sha256");
  });

  // ==========================================================================
  // REVIEW FIX 1: Windows claude.exe resolver, ENOENT -> CLAUDE_CLI_NOT_FOUND,
  // "Not logged in" -> CLAUDE_CLI_NOT_LOGGED_IN, and claude-selftest
  // ==========================================================================
  it("28. [Review Fix 1] resolves Windows claude.cmd shim to claude.exe (prioritizing claudeCliPath > CLAUDE_CLI_PATH > PATH > .local/bin > .cmd), maps ENOENT to CLAUDE_CLI_NOT_FOUND, and maps 'Not logged in' to CLAUDE_CLI_NOT_LOGGED_IN", async () => {
    const sampleCmdShim = [
      "@ECHO off",
      "GOTO start",
      ":find_dp0",
      "SET dp0=%~dp0",
      "EXIT /b",
      ":start",
      "SETLOCAL",
      "CALL :find_dp0",
      '"%dp0%\\node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe"   %*'
    ].join("\r\n");

    const parsedExe = parseClaudeCmdShimToExePath(
      "C:\\Users\\Demo\\AppData\\Roaming\\npm\\claude.cmd",
      sampleCmdShim
    );
    expect(parsedExe).toBe(
      "C:\\Users\\Demo\\AppData\\Roaming\\npm\\node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe"
    );

    // Priority order check on win32:
    // 1) claudeCliPath beats CLAUDE_CLI_PATH
    const fromConfig = resolveClaudeCliExecutable({
      claudeCliPath: "D:\\Custom\\claude.exe",
      env: { CLAUDE_CLI_PATH: "D:\\Env\\claude.exe" },
      platform: "win32",
      pathExistsFn: (p) => p === "D:\\Custom\\claude.exe"
    });
    expect(fromConfig.source).toBe("CONFIG");
    expect(fromConfig.executablePath).toBe("D:\\Custom\\claude.exe");

    // 2) .cmd shim fallback when neither PATH claude.exe nor %USERPROFILE%\.local\bin\claude.exe exists
    const virtualFiles = new Set([
      "C:\\Users\\Demo\\AppData\\Roaming\\npm\\claude.cmd",
      "C:\\Users\\Demo\\AppData\\Roaming\\npm\\node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe"
    ]);
    const fromShim = resolveClaudeCliExecutable({
      env: {
        PATH: "C:\\Windows\\System32;C:\\Users\\Demo\\AppData\\Roaming\\npm",
        USERPROFILE: "C:\\Users\\Demo"
      },
      platform: "win32",
      pathExistsFn: (p) => virtualFiles.has(p),
      readFileSyncFn: () => sampleCmdShim
    });
    expect(fromShim.source).toBe("WIN32_CMD_SHIM");
    expect(fromShim.executablePath).toBe(
      "C:\\Users\\Demo\\AppData\\Roaming\\npm\\node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe"
    );

    // 3) %USERPROFILE%\.local\bin\claude.exe beats .cmd shim, and PATH claude.exe beats .local\bin
    const withLocalBin = new Set([
      ...virtualFiles,
      "C:\\Users\\Demo\\.local\\bin\\claude.exe"
    ]);
    const fromLocalBin = resolveClaudeCliExecutable({
      env: {
        PATH: "C:\\Users\\Demo\\AppData\\Roaming\\npm",
        USERPROFILE: "C:\\Users\\Demo"
      },
      platform: "win32",
      pathExistsFn: (p) => withLocalBin.has(p),
      readFileSyncFn: () => sampleCmdShim
    });
    expect(fromLocalBin.source).toBe("WIN32_USER_LOCAL_BIN");
    expect(fromLocalBin.executablePath).toBe("C:\\Users\\Demo\\.local\\bin\\claude.exe");

    // 4) Simulated ENOENT -> CLAUDE_CLI_NOT_FOUND with Vietnamese /login instructions
    const { z } = await import("zod");
    const enoentProvider = new ClaudeCliProvider({
      rootDir: tmpRoot,
      claudeCliPath: "C:\\Missing\\claude.exe",
      runner: async () => {
        const e = Object.assign(new Error("spawn C:\\Missing\\claude.exe ENOENT"), {
          code: "ENOENT"
        });
        throw e;
      }
    });
    await expect(
      enoentProvider.completeStructured({
        systemInstruction: "Test",
        userPrompt: "Test",
        outputSchema: z.object({ ok: z.boolean() })
      })
    ).rejects.toMatchObject({
      name: "ClaudeCliProviderError",
      code: "CLAUDE_CLI_NOT_FOUND"
    });

    // 5) Envelope "Not logged in · Please run /login" -> CLAUDE_CLI_NOT_LOGGED_IN
    const unauthSelfTest = await runClaudeCliSelfTest({
      rootDir: tmpRoot,
      claudeCliPath: "C:\\Tools\\claude.exe",
      runner: async () => ({
        exitCode: 1,
        stdout: JSON.stringify({
          type: "result",
          is_error: true,
          result: "Not logged in · Please run /login"
        }),
        stderr: ""
      })
    });
    expect(unauthSelfTest.ok).toBe(false);
    expect(unauthSelfTest.loggedIn).toBe(false);
    expect(unauthSelfTest.errorCode).toBe("CLAUDE_CLI_NOT_LOGGED_IN");
    expect(unauthSelfTest.message).toContain("/login");

    // 6) Successful claude-selftest turn
    const okSelfTest = await runClaudeCliSelfTest({
      rootDir: tmpRoot,
      claudeCliPath: "C:\\Tools\\claude.exe",
      runner: async () => ({
        exitCode: 0,
        stdout: JSON.stringify({
          type: "result",
          is_error: false,
          structured_output: { ok: true }
        }),
        stderr: ""
      })
    });
    expect(okSelfTest.ok).toBe(true);
    expect(okSelfTest.loggedIn).toBe(true);
    expect(okSelfTest.executablePath).toBe("C:\\Tools\\claude.exe");
  });

  // ==========================================================================
  // REVIEW FIX 2: Multi-campaign allocatedCapVnd & spend_cap <= totalCapVnd
  // ==========================================================================
  it("29. [Review Fix 2] prevents multi-campaign spend_cap sum from exceeding totalCapVnd (3 campaigns x 1M/day x 3d against 3M totalCap, plus shrinking remaining spend_cap)", async () => {
    const { paths } = await setupCompiledTestBrand(tmpRoot, "derma-multi-cap");
    const fixedNow = new Date("2026-11-26T08:00:00.000Z");
    const createdCampPayloads: Array<Record<string, unknown>> = [];

    setDefaultMetaAdsWriterOptionsForTests({
      graphBaseUrl: "https://mock-graph.example",
      nowDateFn: () => fixedNow,
      fetchFn: (async (inputUrl: string | URL | Request, init?: RequestInit) => {
        const urlStr = String(inputUrl);
        const method = init?.method ?? "GET";
        const bodyObj =
          typeof init?.body === "string"
            ? (JSON.parse(init.body) as Record<string, unknown>)
            : null;

        if (method === "GET" && urlStr.includes("?fields=currency")) {
          return new Response(JSON.stringify({ id: "act_999111", currency: "VND" }), { status: 200 });
        }
        if (method === "POST" && urlStr.endsWith("/campaigns")) {
          if (bodyObj) createdCampPayloads.push(bodyObj);
          return new Response(
            JSON.stringify({ id: `camp-${createdCampPayloads.length}` }),
            { status: 200 }
          );
        }
        return new Response(
          JSON.stringify({ id: `obj-${Math.random().toString(36).slice(2, 8)}` }),
          { status: 200 }
        );
      }) as unknown as typeof fetch
    });

    await saveTwoTierConnections(tmpRoot, "derma-multi-cap", {
      global: { llmProvider: "CLAUDE_CODE", metaMarketingApiVersion: "v25.0" },
      brand: {
        pageId: "888777666",
        targetPageUrl: "https://www.facebook.com/dermacalm",
        metaAdsReadOnly: {
          adAccountId: "act_999111",
          accessToken: "EAAB_MULTI_CAP_TEST_TOKEN_123456"
        }
      }
    });

    // Exact reviewer scenario: totalCap = 3,000,000đ, dailyCap = 3,000,000đ, maxActiveCampaigns = 5
    await updateAutonomyByOwner(paths.brandRoot, "OWNER_UI", {
      autoPublish: { enabled: true, maxPostsPerDay: 5 },
      autoAds: {
        enabled: true,
        dailyCapVnd: 3_000_000,
        totalCapVnd: 3_000_000,
        startDate: "2026-11-26",
        endDate: "2026-12-05",
        maxActiveCampaigns: 5
      }
    });

    const seedPost = async (draftId: string, postId: string) => {
      const cap = `Bài đăng ${draftId} giới thiệu Serum Phục Hồi B5 30ml giá 420.000 đồng.`;
      const faq = "Đổi trả 7 ngày.";
      const hash = computeDraftContentHash(cap, faq);
      await saveDraftToQueue(paths.brandRoot, {
        draftId,
        brandSlug: "derma-multi-cap",
        agentId: "agent_03_content_matrix",
        dataMode: "REAL",
        directive: "Seed",
        createdAt: fixedNow.toISOString(),
        updatedAt: fixedNow.toISOString(),
        publishMethod: "ALL1_BROWSER_NATIVE_UI_ONLY",
        status: "PUBLISHED_ON_BROWSER",
        cellId: "MA-H1-A",
        originalCaption: cap,
        postCaption: cap,
        firstCommentFaq: faq,
        factCheckFlags: [],
        contentHash: hash,
        approvedContentHash: hash,
        crossReviewScore: 9.0,
        reviewerCritique: "OK",
        gatePassed: true,
        gateFailureReasons: [],
        workflowBatchId: null,
        hookVariants: [],
        postUrl: `https://www.facebook.com/dermacalm/posts/${postId}`,
        rejectionReason: null,
        boundBrowserProfileName: "Chrome",
        boundTargetPageUrl: "https://www.facebook.com/dermacalm"
      });
    };

    await seedPost("draft-m1", "90001");
    await seedPost("draft-m2", "90002");
    await seedPost("draft-m3", "90003");

    const { launchMetaAdsForPublishedPost } = await import("../src/bridges/meta-ads-writer.js");

    // Launch 1: 1,000,000đ/day x 3 days -> allocatedCapVnd = 3,000,000đ
    const res1 = await launchMetaAdsForPublishedPost(tmpRoot, "derma-multi-cap", {
      draftId: "draft-m1",
      dailyBudgetVnd: 1_000_000,
      durationDays: 3
    });
    expect(res1.allocatedCapVnd).toBe(3_000_000);
    expect(res1.spendCapSubunits).toBe(3_000_000);

    // Launch 2 & Launch 3: 1,000,000đ/day x 3 days -> MUST BE REJECTED (unallocated pool = 0), ZERO extra campaigns created!
    await expect(
      launchMetaAdsForPublishedPost(tmpRoot, "derma-multi-cap", {
        draftId: "draft-m2",
        dailyBudgetVnd: 1_000_000,
        durationDays: 3
      })
    ).rejects.toThrow(/ADS_TOTAL_CAP_EXCEEDED/);

    await expect(
      launchMetaAdsForPublishedPost(tmpRoot, "derma-multi-cap", {
        draftId: "draft-m3",
        dailyBudgetVnd: 1_000_000,
        durationDays: 3
      })
    ).rejects.toThrow(/ADS_TOTAL_CAP_EXCEEDED/);

    expect(createdCampPayloads).toHaveLength(1);
    const ledgerAfterScenario1 = await readAdsLedger(paths.brandRoot);
    const sumActiveSpendCap = ledgerAfterScenario1.entries
      .filter((e) => e.status === "ACTIVE")
      .reduce((s, e) => s + e.spendCapSubunits, 0);
    expect(sumActiveSpendCap).toBeLessThanOrEqual(3_000_000);
    expect(sumActiveSpendCap).toBe(3_000_000);

    // Partial shrinking check: raise totalCapVnd to 4,200,000đ -> remaining unallocated = 1,200,000đ.
    // Launch 2 requests 600,000đ/day x 3 days (1,800,000đ) -> shrinks `spend_cap` to 1,200,000đ so total ACTIVE spend_cap = 4,200,000đ!
    await updateAutonomyByOwner(paths.brandRoot, "OWNER_UI", {
      autoAds: {
        enabled: true,
        dailyCapVnd: 3_000_000,
        totalCapVnd: 4_200_000,
        startDate: "2026-11-26",
        endDate: "2026-12-05",
        maxActiveCampaigns: 5
      }
    });

    const res2 = await launchMetaAdsForPublishedPost(tmpRoot, "derma-multi-cap", {
      draftId: "draft-m2",
      dailyBudgetVnd: 600_000,
      durationDays: 3
    });
    expect(res2.allocatedCapVnd).toBe(1_200_000);
    expect(res2.spendCapSubunits).toBe(1_200_000);

    const ledgerAfterScenario2 = await readAdsLedger(paths.brandRoot);
    const sumActiveSpendCap2 = ledgerAfterScenario2.entries
      .filter((e) => e.status === "ACTIVE")
      .reduce((s, e) => s + e.spendCapSubunits, 0);
    expect(sumActiveSpendCap2).toBe(4_200_000);
  });

  // ==========================================================================
  // REVIEW FIX 3: Headless run-tang1.ps1 tool isolation & interactive settings.json deny rules
  // ==========================================================================
  it("30. [Review Fix 3] isolates scripts/run-tang1.ps1 to MCP + Agent/Skill (no file/Bash tools) and blocks sensitive workspace files & port 4173 in .claude/settings.json", async () => {
    const repoRoot = process.cwd();
    const { spawnSync } = await import("node:child_process");

    // 1. Inspect scripts/run-tang1.ps1
    const ps1 = await fs.readFile(path.join(repoRoot, "scripts", "run-tang1.ps1"), "utf8");
    expect(ps1).toContain("/vp-chay");
    expect(ps1).not.toContain("/tang1-chay-chuoi");
    expect(ps1).toContain("--strict-mcp-config");
    expect(ps1).toContain("--mcp-config");
    expect(ps1).toContain('"--tools", "Agent,Skill,WebSearch"');
    expect(ps1).toContain("mcp__vanphongai-mcp__*");
    expect(ps1).toContain("claudeCliPath");

    const toolsFlagMatch = /"--tools",\s*"([^"]+)"/.exec(ps1);
    expect(toolsFlagMatch).toBeTruthy();
    const enabledBuiltInTools = toolsFlagMatch![1]!.split(",").map((s) => s.trim());
    expect(enabledBuiltInTools).toEqual(["Agent", "Skill", "WebSearch"]);
    for (const forbiddenTool of ["Bash", "PowerShell", "Read", "Write", "Edit", "WebFetch", "Glob", "Grep"]) {
      expect(enabledBuiltInTools).not.toContain(forbiddenTool);
    }

    // 2. Inspect .claude/settings.json deny list for Read / Edit / Write on all sensitive paths
    const claudeSettings = JSON.parse(
      await fs.readFile(path.join(repoRoot, ".claude", "settings.json"), "utf8")
    ) as {
      permissions: { deny: string[] };
      hooks: { PreToolUse: Array<{ matcher: string; hooks: Array<{ command: string }> }> };
    };
    const requiredSensitivePaths = [
      "workspace/**/integrations.local.json",
      "workspace/**/autonomy.json",
      "workspace/**/ads-ledger.json",
      "workspace/**/trust-ladder.json",
      "workspace/**/competitors.json",
      "workspace/**/news-sources.json",
      "workspace/**/drafts/**",
      "workspace/autopilot.config.json",
      "workspace/.office-session.token",
      ".mcp.json"
    ];
    for (const p of requiredSensitivePaths) {
      expect(claudeSettings.permissions.deny).toContain(`Read(${p})`);
      expect(claudeSettings.permissions.deny).toContain(`Edit(${p})`);
      expect(claudeSettings.permissions.deny).toContain(`Write(${p})`);
    }

    // 3. Verify Bash PreToolUse hook blocks 4173, integrations.local, autonomy.json, ads-ledger, office-session
    const bashHookCmd = claudeSettings.hooks.PreToolUse.find((h) => h.matcher === "Bash")?.hooks[0]
      ?.command;
    expect(bashHookCmd).toBeTruthy();

    const runHook = (bashCommand: string) =>
      spawnSync(bashHookCmd!, {
        shell: true,
        input: JSON.stringify({ tool_name: "Bash", tool_input: { command: bashCommand } }),
        encoding: "utf8"
      });

    expect(runHook("curl http://127.0.0.1:4173/api/autonomy/update").status).toBe(2);
    expect(runHook("type workspace\\brands\\a\\campaigns\\integrations.local.json").status).toBe(2);
    expect(runHook("echo {} > workspace/brands/a/autonomy.json").status).toBe(2);
    expect(runHook("cat workspace/brands/a/campaigns/ads-ledger.json").status).toBe(2);
    expect(runHook("cat workspace/.office-session.token").status).toBe(2);
  });

  // ==========================================================================
  // REVIEW FIX 4: Lightweight 2-minute Guard (Telegram /dung + Ads status with ZERO Claude calls)
  // & daemonContentEnabled default false in CLAUDE_CODE mode
  // ==========================================================================
  it("31. [Review Fix 4] executes Telegram /dung in 1 lightweight guard tick while daemon is OFF, pauses all system ads & disables both permissions, makes ZERO Claude calls, and blocks overlap", async () => {
    const { paths } = await setupCompiledTestBrand(tmpRoot, "derma-guard-dung");

    let claudeCallsCount = 0;
    setDefaultClaudeCliRunnerForTests(async () => {
      claudeCallsCount++;
      throw new Error("Claude CLI MUST NOT be called by lightweight guard or default daemon!");
    });

    const pausedMetaCampIds: string[] = [];
    setDefaultMetaAdsWriterOptionsForTests({
      graphBaseUrl: "https://mock-graph.example",
      fetchFn: (async (inputUrl: string | URL | Request, init?: RequestInit) => {
        const urlStr = String(inputUrl);
        const method = init?.method ?? "GET";
        const bodyObj =
          typeof init?.body === "string"
            ? (JSON.parse(init.body) as Record<string, unknown>)
            : null;
        if (method === "POST" && bodyObj?.status === "PAUSED") {
          const idPart = urlStr.split("/").pop() ?? "";
          pausedMetaCampIds.push(idPart);
          return new Response(JSON.stringify({ success: true }), { status: 200 });
        }
        if (method === "GET" && urlStr.includes("/insights")) {
          return new Response(JSON.stringify({ data: [] }), { status: 200 });
        }
        return new Response(JSON.stringify({ success: true }), { status: 200 });
      }) as unknown as typeof fetch
    });

    // Mock Telegram Bot API returning `/dung` on first getUpdates call
    let tgUpdatesServed = false;
    const tgServer = http.createServer((req, res) => {
      if (req.url?.includes("/getUpdates")) {
        if (!tgUpdatesServed) {
          tgUpdatesServed = true;
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              ok: true,
              result: [
                {
                  update_id: 701,
                  message: {
                    chat: { id: 998877 },
                    text: "/dung"
                  }
                }
              ]
            })
          );
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, result: [] }));
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, result: {} }));
    });
    await new Promise<void>((resolve) => tgServer.listen(0, "127.0.0.1", () => resolve()));
    const tgPort = (tgServer.address() as AddressInfo).port;

    try {
      // Configure brand with daemon OFF (`daemon.enabled = false`), `daemonContentEnabled` omitted (defaults false),
      // Telegram enabled, and Meta Ads configured
      await saveTwoTierConnections(tmpRoot, "derma-guard-dung", {
        global: {
          llmProvider: "CLAUDE_CODE",
          telegram: {
            enabled: true,
            botToken: "123456:TEST_GUARD_BOT",
            ownerChatId: "998877"
          }
        },
        brand: {
          pageId: "123456789",
          targetPageUrl: "https://www.facebook.com/dermacalm",
          metaAdsReadOnly: {
            adAccountId: "act_445566",
            accessToken: "EAAB_GUARD_TOKEN_778899"
          }
        }
      });

      const globalCfg = await readGlobalConnections(tmpRoot);
      expect(globalCfg.daemon.enabled).toBe(false);
      expect(globalCfg.daemonContentEnabled).toBe(false);

      // Verify `runAutopilotCycleOnce` in CLAUDE_CODE mode with `daemonContentEnabled=false` skips content & makes 0 Claude calls
      const skippedCycle = await runAutopilotCycleOnce(tmpRoot, {
        telegramApiBaseUrl: `http://127.0.0.1:1/unused` // don't consume tgUpdatesServed yet
      });
      expect(skippedCycle.skippedContentGeneration).toBe(true);
      expect(skippedCycle.workflowExported).toBe(false);
      expect(claudeCallsCount).toBe(0);

      // Enable both autoPublish and autoAds + seed 2 ACTIVE system campaigns in ads-ledger.json
      await updateAutonomyByOwner(paths.brandRoot, "OWNER_UI", {
        autoPublish: { enabled: true, maxPostsPerDay: 3 },
        autoAds: {
          enabled: true,
          dailyCapVnd: 500_000,
          totalCapVnd: 2_000_000,
          startDate: "2026-11-26",
          endDate: "2026-12-05",
          maxActiveCampaigns: 3
        }
      });
      const { saveAdsLedger } = await import("../src/bridges/meta-ads-writer.js");
      await saveAdsLedger(paths.brandRoot, {
        brandSlug: "derma-guard-dung",
        updatedAt: new Date().toISOString(),
        entries: [
          {
            draftId: "d-g1",
            cellId: "MA-H1-A",
            postUrl: "https://www.facebook.com/dermacalm/posts/111",
            objectStoryId: "123456789_111",
            campaignId: "camp_guard_1",
            adSetId: "set_guard_1",
            adCreativeId: "cr_1",
            adId: "ad_guard_1",
            currency: "VND",
            dailyBudgetVnd: 200_000,
            durationDays: 3,
            allocatedCapVnd: 600_000,
            spendCapSubunits: 600_000,
            endTimeIso: "2026-11-28T23:59:59+07:00",
            status: "ACTIVE",
            adSetStatus: "ACTIVE",
            adStatus: "ACTIVE",
            actualSpendVnd: 50_000,
            createdAt: "2026-11-26T01:00:00.000Z"
          },
          {
            draftId: "d-g2",
            cellId: "MA-H2-B",
            postUrl: "https://www.facebook.com/dermacalm/posts/222",
            objectStoryId: "123456789_222",
            campaignId: "camp_guard_2",
            adSetId: "set_guard_2",
            adCreativeId: "cr_2",
            adId: "ad_guard_2",
            currency: "VND",
            dailyBudgetVnd: 200_000,
            durationDays: 3,
            allocatedCapVnd: 600_000,
            spendCapSubunits: 600_000,
            endTimeIso: "2026-11-28T23:59:59+07:00",
            status: "ACTIVE",
            adSetStatus: "ACTIVE",
            adStatus: "ACTIVE",
            actualSpendVnd: 40_000,
            createdAt: "2026-11-26T02:00:00.000Z"
          }
        ]
      });

      // Run 2 concurrent guard calls to verify overlap protection + 1st tick handling `/dung`
      const [tick1, tick2] = await Promise.all([
        runLightweightGuardOnce(tmpRoot, {
          telegramApiBaseUrl: `http://127.0.0.1:${tgPort}`
        }),
        runLightweightGuardOnce(tmpRoot, {
          telegramApiBaseUrl: `http://127.0.0.1:${tgPort}`
        })
      ]);

      expect(tick1.skippedOverlap).toBe(false);
      expect(tick1.telegramPolled).toBe(true);
      expect(tick2.skippedOverlap).toBe(true);

      // Verify ALL system ads paused & BOTH autonomy permissions disabled, with ZERO Claude calls!
      expect(pausedMetaCampIds.sort()).toEqual(["camp_guard_1", "camp_guard_2"]);
      const ledgerAfter = await readAdsLedger(paths.brandRoot);
      expect(ledgerAfter.entries.every((e) => e.status === "PAUSED")).toBe(true);

      const autonomyAfter = await readBrandAutonomy(paths.brandRoot);
      expect(autonomyAfter.autonomy.autoPublish.enabled).toBe(false);
      expect(autonomyAfter.autonomy.autoAds.enabled).toBe(false);
      expect(claudeCallsCount).toBe(0);
    } finally {
      await new Promise<void>((resolve) => tgServer.close(() => resolve()));
    }
  });

  // ==========================================================================
  // REVIEW FIX 5: Turning OFF autoPublish via UI resets Trust Ladder & blocks MCP post_publish_draft
  // ==========================================================================
  it("32. [Review Fix 5] resets unlocked trustLadder when Owner disables autoPublish via UI and forces MCP post_publish_draft to return WAITING_OWNER_APPROVAL", async () => {
    const { paths } = await setupCompiledTestBrand(tmpRoot, "derma-ui-disable-pub");
    let all1BrowserHits = 0;
    const trapAll1 = http.createServer((_req, res) => {
      all1BrowserHits++;
      res.writeHead(500).end("All1 Browser MUST NOT be called when autoPublish is disabled!");
    });
    await new Promise<void>((resolve) => trapAll1.listen(0, "127.0.0.1", () => resolve()));
    const trapAll1Port = (trapAll1.address() as AddressInfo).port;

    await saveTwoTierConnections(tmpRoot, "derma-ui-disable-pub", {
      global: {
        llmProvider: "CLAUDE_CODE",
        all1Browser: { endpointUrl: `http://127.0.0.1:${trapAll1Port}/mcp`, apiKey: "" }
      },
      brand: {
        browserProfileId: "prof-live-1",
        browserProfileName: "Derma Chrome",
        targetPageUrl: "https://www.facebook.com/dermacalm"
      }
    });

    // 1. Start with `autoPublish.enabled = true` AND unlocked Trust Ladder (12 >= 10)
    await updateAutonomyByOwner(paths.brandRoot, "SETUP", {
      autoPublish: { enabled: true, maxPostsPerDay: 3 }
    });
    await saveTrustLadder(paths.brandRoot, {
      brandSlug: "derma-ui-disable-pub",
      consecutiveCleanApprovals: 12,
      trustThreshold: 10,
      totalApprovedClean: 12,
      totalEdited: 0,
      totalRejected: 0,
      autoPublishUnlocked: true,
      updatedAt: new Date().toISOString()
    });
    expect((await readTrustLadder(paths.brandRoot)).autoPublishUnlocked).toBe(true);

    // 2. Owner turns OFF `autoPublish` on the Web UI (`POST /api/autonomy/update`)
    const { startOfficeServer } = await import("../src/office-server/server.js");
    const office = await startOfficeServer({ rootDir: tmpRoot, port: 0 });

    const mcpServer = createVanPhongMcpServer(tmpRoot);
    const client = new Client({ name: "mcp-fix5", version: "1.0.0" });
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await Promise.all([mcpServer.connect(st), client.connect(ct)]);

    try {
      const uiRes = await fetch(`${office.baseUrl}/api/autonomy/update`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-VP-Session-Token": office.sessionToken
        },
        body: JSON.stringify({
          autoPublish: { enabled: false, maxPostsPerDay: 3 }
        })
      });
      expect(uiRes.status).toBe(200);

      // Verify Trust Ladder was reset immediately when Owner disabled autoPublish
      const ladderAfterUi = await readTrustLadder(paths.brandRoot);
      expect(ladderAfterUi.consecutiveCleanApprovals).toBe(0);
      expect(ladderAfterUi.autoPublishUnlocked).toBe(false);

      // Seed a clean, 9.4-scored draft
      const cap =
        "Chu trình tối giản buổi tối cùng Serum Phục Hồi B5 30ml niêm yết 420.000 đồng hỗ trợ cấp ẩm.";
      const faq = "Đổi trả minh bạch 7 ngày.";
      const hash = computeDraftContentHash(cap, faq);
      await saveDraftToQueue(paths.brandRoot, {
        draftId: "draft-fix5-1",
        brandSlug: "derma-ui-disable-pub",
        agentId: "agent_03_content_matrix",
        dataMode: "REAL",
        directive: "Fix 5 test",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        publishMethod: "ALL1_BROWSER_NATIVE_UI_ONLY",
        status: "READY_FOR_BROWSER_PUBLISH",
        cellId: "MA-H1-A",
        originalCaption: cap,
        postCaption: cap,
        firstCommentFaq: faq,
        factCheckFlags: [],
        contentHash: hash,
        approvedContentHash: null,
        crossReviewScore: 9.4,
        reviewerCritique: "OK",
        gatePassed: true,
        gateFailureReasons: [],
        workflowBatchId: null,
        hookVariants: CLEAN_5_HOOKS,
        postUrl: null,
        rejectionReason: null,
        boundBrowserProfileName: "Derma Chrome",
        boundTargetPageUrl: "https://www.facebook.com/dermacalm"
      });

      // 3. Call MCP `post_publish_draft` -> MUST return `WAITING_OWNER_APPROVAL` and make 0 calls to All1!
      const pubRes1 = await client.callTool({
        name: "post_publish_draft",
        arguments: { draftId: "draft-fix5-1" }
      });
      const pubJson1 = JSON.parse(
        ((pubRes1.content as Array<{ text: string }>)[0]?.text ?? "{}")
      ) as { status: string; reasons: string[] };
      expect(pubJson1.status).toBe("WAITING_OWNER_APPROVAL");
      expect(pubJson1.reasons).toContain("AUTONOMY_AUTO_PUBLISH_DISABLED");
      expect(all1BrowserHits).toBe(0);

      // 4. Even if Trust Ladder becomes unlocked again later (10 manual approvals), MCP STILL checks `autonomy.autoPublish.enabled` exclusively!
      await saveTrustLadder(paths.brandRoot, {
        brandSlug: "derma-ui-disable-pub",
        consecutiveCleanApprovals: 15,
        trustThreshold: 10,
        totalApprovedClean: 15,
        totalEdited: 0,
        totalRejected: 0,
        autoPublishUnlocked: true,
        updatedAt: new Date().toISOString()
      });
      const pubRes2 = await client.callTool({
        name: "post_publish_draft",
        arguments: { draftId: "draft-fix5-1" }
      });
      const pubJson2 = JSON.parse(
        ((pubRes2.content as Array<{ text: string }>)[0]?.text ?? "{}")
      ) as { status: string };
      expect(pubJson2.status).toBe("WAITING_OWNER_APPROVAL");
      expect(all1BrowserHits).toBe(0);
    } finally {
      await client.close();
      await mcpServer.close();
      await office.close();
      await new Promise<void>((resolve) => trapAll1.close(() => resolve()));
    }
  });

  // ==========================================================================
  // BỘ LỆNH /vp-* (Mục 1–2): 5 commands, read-only report_summary (0 writes, 0 secrets), & emergency_stop (OWNER_CLAUDE)
  // ==========================================================================
  it("33. [/vp-* Mục 1–2] verifies 5 vp-*.md commands, /vp-baocao allowed-tools, zero-write/zero-secret report_summary, and MCP emergency_stop with via='OWNER_CLAUDE'", async () => {
    const repoRoot = process.cwd();

    // 1. Mandatory Test 1 & Test 7: 5 vp-*.md files, no old files, every file has `description:`, and vp-baocao allowed-tools
    const cmdDir = path.join(repoRoot, ".claude", "commands");
    const files = (await fs.readdir(cmdDir)).filter((f) => f.endsWith(".md")).sort();
    expect(files).not.toContain("setup-brand.md");
    expect(files).not.toContain("tang1-chay-chuoi.md");
    expect(files).toEqual([
      "vp-baocao.md",
      "vp-chay.md",
      "vp-doithu.md",
      "vp-dung.md",
      "vp-setup.md"
    ]);

    for (const f of files) {
      const md = await fs.readFile(path.join(cmdDir, f), "utf8");
      expect(/^description:\s*\S+/m.test(md)).toBe(true);
    }

    const baocaoMd = await fs.readFile(path.join(cmdDir, "vp-baocao.md"), "utf8");
    const allowedMatch = /^allowed-tools:\s*(.+)$/m.exec(baocaoMd);
    expect(allowedMatch).toBeTruthy();
    const baocaoTools = allowedMatch![1]!
      .split(",")
      .map((t) => t.trim().replace(/^mcp__vanphongai-mcp__/, ""))
      .filter(Boolean)
      .sort();
    expect(baocaoTools).toEqual(["autonomy_get", "report_summary"]);

    // 2. Mandatory Test 2: scripts/run-tang1.ps1 calls /vp-chay with --strict-mcp-config and --tools "Agent,Skill"
    const ps1 = await fs.readFile(path.join(repoRoot, "scripts", "run-tang1.ps1"), "utf8");
    expect(ps1).toContain('"/vp-chay"');
    expect(ps1).toContain("--strict-mcp-config");
    expect(ps1).toContain('"--tools", "Agent,Skill,WebSearch"');

    // 3. Seed rich brand state + synthetic secrets to verify Mandatory Tests 3, 4, and 5
    const { paths } = await setupCompiledTestBrand(tmpRoot, "derma-vp-suite");
    const fakeMetaToken = "EAAB_FAKE_META_SECRET_999111222";
    const fakeTgToken = "88776655:FAKE_TELEGRAM_BOT_SECRET_TOKEN_XYZ123456";
    const fakeSessionToken = "vp_sess_super_secret_token_abcdef987654";

    await fs.writeFile(
      path.join(tmpRoot, "workspace", ".office-session.token"),
      `${fakeSessionToken}\n`,
      "utf8"
    );

    await saveTwoTierConnections(tmpRoot, "derma-vp-suite", {
      global: {
        llmProvider: "CLAUDE_CODE",
        maxClaudeCallsPerDay: 45,
        telegram: {
          enabled: true,
          botToken: fakeTgToken,
          ownerChatId: "112233"
        }
      },
      brand: {
        pageId: "99887766",
        targetPageUrl: "https://www.facebook.com/dermacalm",
        metaAdsReadOnly: {
          adAccountId: "act_123321",
          accessToken: fakeMetaToken
        }
      }
    });

    await updateAutonomyByOwner(paths.brandRoot, "OWNER_UI", {
      autoPublish: { enabled: true, maxPostsPerDay: 4 },
      autoAds: {
        enabled: true,
        dailyCapVnd: 600_000,
        totalCapVnd: 3_000_000,
        startDate: "2026-11-26",
        endDate: "2026-12-05",
        maxActiveCampaigns: 3
      }
    });

    await saveTrustLadder(paths.brandRoot, {
      brandSlug: "derma-vp-suite",
      consecutiveCleanApprovals: 11,
      trustThreshold: 10,
      totalApprovedClean: 11,
      totalEdited: 0,
      totalRejected: 0,
      autoPublishUnlocked: true,
      updatedAt: new Date().toISOString()
    });

    // Seed 1 published post today + 1 pending draft
    const nowIso = new Date().toISOString();
    const pubCap = "Bài đã đăng thật hôm nay với giá niêm yết 420.000 đồng.";
    const pendCap = "Bài nháp đang chờ Chủ duyệt với giá niêm yết 420.000 đồng.";
    await saveDraftToQueue(paths.brandRoot, {
      draftId: "draft-rep-pub",
      brandSlug: "derma-vp-suite",
      agentId: "agent_03_content_matrix",
      dataMode: "REAL",
      directive: "Published",
      createdAt: nowIso,
      updatedAt: nowIso,
      publishMethod: "ALL1_BROWSER_NATIVE_UI_ONLY",
      status: "PUBLISHED_ON_BROWSER",
      cellId: "MA-H1-A",
      originalCaption: pubCap,
      postCaption: pubCap,
      firstCommentFaq: "Đổi trả 7 ngày.",
      factCheckFlags: [],
      contentHash: computeDraftContentHash(pubCap, "Đổi trả 7 ngày."),
      approvedContentHash: computeDraftContentHash(pubCap, "Đổi trả 7 ngày."),
      crossReviewScore: 9.1,
      reviewerCritique: "OK",
      gatePassed: true,
      gateFailureReasons: [],
      workflowBatchId: null,
      hookVariants: [],
      postUrl: "https://www.facebook.com/dermacalm/posts/88801",
      rejectionReason: null,
      boundBrowserProfileName: "Chrome",
      boundTargetPageUrl: "https://www.facebook.com/dermacalm"
    });
    await saveDraftToQueue(paths.brandRoot, {
      draftId: "draft-rep-wait",
      brandSlug: "derma-vp-suite",
      agentId: "agent_03_content_matrix",
      dataMode: "REAL",
      directive: "Waiting",
      createdAt: nowIso,
      updatedAt: nowIso,
      publishMethod: "ALL1_BROWSER_NATIVE_UI_ONLY",
      status: "READY_FOR_BROWSER_PUBLISH",
      cellId: "MA-H2-B",
      originalCaption: pendCap,
      postCaption: pendCap,
      firstCommentFaq: "Đổi trả 7 ngày.",
      factCheckFlags: [],
      contentHash: computeDraftContentHash(pendCap, "Đổi trả 7 ngày."),
      approvedContentHash: null,
      crossReviewScore: 8.6,
      reviewerCritique: "OK",
      gatePassed: true,
      gateFailureReasons: [],
      workflowBatchId: null,
      hookVariants: [],
      postUrl: null,
      rejectionReason: null,
      boundBrowserProfileName: "Chrome",
      boundTargetPageUrl: "https://www.facebook.com/dermacalm"
    });

    // Seed 1 ACTIVE + 1 PAUSED campaign in ads-ledger.json
    const { saveAdsLedger } = await import("../src/bridges/meta-ads-writer.js");
    await saveAdsLedger(paths.brandRoot, {
      brandSlug: "derma-vp-suite",
      updatedAt: nowIso,
      entries: [
        {
          draftId: "draft-rep-pub",
          cellId: "MA-H1-A",
          postUrl: "https://www.facebook.com/dermacalm/posts/88801",
          objectStoryId: "99887766_88801",
          campaignId: "camp_active_vp1",
          adSetId: "set_vp1",
          adCreativeId: "cr_vp1",
          adId: "ad_vp1",
          currency: "VND",
          dailyBudgetVnd: 250_000,
          durationDays: 3,
          allocatedCapVnd: 750_000,
          spendCapSubunits: 750_000,
          endTimeIso: "2026-11-28T23:59:59+07:00",
          status: "ACTIVE",
          adSetStatus: "ACTIVE",
          adStatus: "ACTIVE",
          actualSpendVnd: 120_000,
          createdAt: nowIso
        },
        {
          draftId: "draft-old-paused",
          cellId: "MA-H3-C",
          postUrl: "https://www.facebook.com/dermacalm/posts/88800",
          objectStoryId: "99887766_88800",
          campaignId: "camp_paused_vp0",
          adSetId: "set_vp0",
          adCreativeId: "cr_vp0",
          adId: "ad_vp0",
          currency: "VND",
          dailyBudgetVnd: 200_000,
          durationDays: 2,
          allocatedCapVnd: 400_000,
          spendCapSubunits: 400_000,
          endTimeIso: "2026-11-27T23:59:59+07:00",
          status: "PAUSED",
          adSetStatus: "PAUSED",
          adStatus: "PAUSED",
          actualSpendVnd: 180_000,
          createdAt: nowIso,
          pausedAt: nowIso,
          pauseReason: "AUTO_COST_KILL_NEW_CREATIVE"
        }
      ]
    });

    // Seed runtime-status.json, 1 open question + 1 conflict in proposals/, and 1 legacy scheduled agent
    await fs.writeFile(
      path.join(paths.brandRoot, "campaigns", "runtime-status.json"),
      JSON.stringify(
        {
          lastGuardRunAt: "2026-11-26T08:00:00.000Z",
          lastVpChayRunAt: "2026-11-26T07:30:00.000Z"
        },
        null,
        2
      ) + "\n",
      "utf8"
    );
    await fs.mkdir(path.join(paths.brandRoot, "proposals"), { recursive: true });
    await fs.writeFile(
      path.join(paths.brandRoot, "proposals", "p-q1.json"),
      JSON.stringify({ proposalId: "p-q1", status: "OPEN_QUESTION" }),
      "utf8"
    );
    await fs.writeFile(
      path.join(paths.brandRoot, "proposals", "p-c1.json"),
      JSON.stringify({ proposalId: "p-c1", status: "CONFLICT" }),
      "utf8"
    );
    const { updateAgentSchedule } = await import("../src/agents/agent-workspace.js");
    await updateAgentSchedule(paths.brandRoot, "agent_02_competitor_spy", {
      enabled: true,
      mode: "DAILY_CLOCK",
      dailyTimeHHMM: "07:00"
    });

    const pausedMetaIds: string[] = [];
    setDefaultMetaAdsWriterOptionsForTests({
      graphBaseUrl: "https://mock-graph.example",
      fetchFn: (async (inputUrl: string | URL | Request, init?: RequestInit) => {
        if ((init?.method ?? "GET") === "POST") {
          pausedMetaIds.push(String(inputUrl).split("/").pop() ?? "");
        }
        return new Response(JSON.stringify({ success: true }), { status: 200 });
      }) as unknown as typeof fetch
    });

    // Helper to snapshot all paths + mtimeMs across workspace/
    const snapshotWorkspaceMtimes = async (dir: string): Promise<Array<[string, number]>> => {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      const out: Array<[string, number]> = [];
      for (const e of entries) {
        const full = path.join(dir, e.name);
        const st = await fs.stat(full);
        out.push([path.relative(tmpRoot, full), Math.round(st.mtimeMs)]);
        if (e.isDirectory()) {
          out.push(...(await snapshotWorkspaceMtimes(full)));
        }
      }
      return out.sort((a, b) => a[0].localeCompare(b[0]));
    };

    const mcpServer = createVanPhongMcpServer(tmpRoot);
    const client = new Client({ name: "mcp-vp-suite", version: "1.0.0" });
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await Promise.all([mcpServer.connect(st), client.connect(ct)]);

    try {
      // Mandatory Test 4: Snapshot workspace mtimes BEFORE calling report_summary
      await new Promise((r) => setTimeout(r, 30));
      const mtimesBefore = await snapshotWorkspaceMtimes(path.join(tmpRoot, "workspace"));

      const repRes = await client.callTool({ name: "report_summary", arguments: {} });
      const repRawText = (repRes.content as Array<{ text: string }>)[0]?.text ?? "{}";

      const mtimesAfter = await snapshotWorkspaceMtimes(path.join(tmpRoot, "workspace"));
      expect(mtimesAfter).toEqual(mtimesBefore);

      // Mandatory Test 3: Verify ZERO secret leakage & ALL required summary sections
      expect(repRawText).not.toContain(fakeMetaToken);
      expect(repRawText).not.toContain(fakeTgToken);
      expect(repRawText).not.toContain(fakeSessionToken);

      const rep = JSON.parse(repRawText) as {
        awaitingOwner: {
          pendingDrafts: Array<{ draftId: string }>;
          memoryOpenQuestionsCount: number;
          memoryConflictsCount: number;
          legacyScheduledAgents: Array<{ agentId: string }>;
        };
        posts: {
          publishedToday: Array<{ draftId: string; postUrl: string; reviewerScore: number }>;
          publishedLast7Days: Array<{ draftId: string }>;
        };
        autonomy: { autoPublish: { enabled: boolean }; autoAds: { enabled: boolean } };
        ads: {
          dailyCapVnd: number;
          totalCapVnd: number;
          totalActualSpendVnd: number;
          activeCampaignsCount: number;
          pausedCampaigns: Array<{ campaignId: string; reason: string }>;
        };
        claudeUsageToday: { callsToday: number; maxClaudeCallsPerDay: number };
        runtime: { lastGuardRunAt: string; lastVpChayRunAt: string };
      };

      expect(rep.posts.publishedToday).toHaveLength(1);
      expect(rep.posts.publishedToday[0]?.postUrl).toBe(
        "https://www.facebook.com/dermacalm/posts/88801"
      );
      expect(rep.posts.publishedToday[0]?.reviewerScore).toBe(9.1);
      expect(rep.posts.publishedLast7Days).toHaveLength(1);
      expect(rep.awaitingOwner.pendingDrafts.map((d) => d.draftId)).toContain("draft-rep-wait");
      expect(rep.autonomy.autoPublish.enabled).toBe(true);
      expect(rep.autonomy.autoAds.enabled).toBe(true);
      expect(rep.ads.dailyCapVnd).toBe(600_000);
      expect(rep.ads.totalCapVnd).toBe(3_000_000);
      expect(rep.ads.totalActualSpendVnd).toBe(300_000);
      expect(rep.ads.activeCampaignsCount).toBe(1);
      expect(rep.ads.pausedCampaigns).toEqual([
        expect.objectContaining({
          campaignId: "camp_paused_vp0",
          reason: "AUTO_COST_KILL_NEW_CREATIVE"
        })
      ]);
      expect(rep.claudeUsageToday.maxClaudeCallsPerDay).toBe(45);
      expect(rep.runtime.lastGuardRunAt).toBe("2026-11-26T08:00:00.000Z");
      expect(rep.runtime.lastVpChayRunAt).toBe("2026-11-26T07:30:00.000Z");
      expect(rep.awaitingOwner.memoryOpenQuestionsCount).toBe(1);
      expect(rep.awaitingOwner.memoryConflictsCount).toBe(1);
      expect(rep.awaitingOwner.legacyScheduledAgents.map((a) => a.agentId)).toEqual([
        "agent_02_competitor_spy"
      ]);

      // Mandatory Test 5: `emergency_stop` via MCP pauses all system ads, disables both permissions,
      // resets trust ladder, and records `via: "OWNER_CLAUDE"` in history!
      const stopRes = await client.callTool({ name: "emergency_stop", arguments: {} });
      const stopJson = JSON.parse(
        ((stopRes.content as Array<{ text: string }>)[0]?.text ?? "{}")
      ) as {
        status: string;
        pausedCampaignIds: string[];
        grantedVia: string;
      };
      expect(stopJson.status).toBe("EMERGENCY_STOPPED");
      expect(stopJson.pausedCampaignIds).toEqual(["camp_active_vp1"]);
      expect(stopJson.grantedVia).toBe("OWNER_CLAUDE");
      expect(pausedMetaIds).toContain("camp_active_vp1");

      const autonomyAfter = await readBrandAutonomy(paths.brandRoot);
      expect(autonomyAfter.autonomy.autoPublish.enabled).toBe(false);
      expect(autonomyAfter.autonomy.autoAds.enabled).toBe(false);
      expect(autonomyAfter.autonomy.history.at(-1)?.via).toBe("OWNER_CLAUDE");

      const ladderAfter = await readTrustLadder(paths.brandRoot);
      expect(ladderAfter.consecutiveCleanApprovals).toBe(0);
      expect(ladderAfter.autoPublishUnlocked).toBe(false);
    } finally {
      await client.close();
      await mcpServer.close();
    }
  });

  // ==========================================================================
  // BỘ LỆNH /vp-* (Mục 3 — Mandatory Test 6): Privilege Boundary Scan across .claude/commands/*.md & MCP Tools
  // ==========================================================================
  it("34. [/vp-* Mục 3] audits .claude/commands/*.md and all registered MCP tools to guarantee NO command or tool can approve drafts, enable autonomy after setup, or raise caps / maxClaudeCallsPerDay", async () => {
    const repoRoot = process.cwd();
    const cmdDir = path.join(repoRoot, ".claude", "commands");
    const cmdFiles = (await fs.readdir(cmdDir)).filter((f) => f.endsWith(".md")).sort();

    // 1. Scan `.claude/commands/*.md` — forbid `/vp-duyet`, `/vp-batdang`, `/vp-batads`, `/vp-tran`, etc.
    const forbiddenCmdPattern =
      /^(vp-(?:duyet|batdang|bat-dang|batads|bat-ads|tran|nang-?tran|approve|enable|quota|limit))/i;
    for (const fileName of cmdFiles) {
      const base = fileName.replace(/\.md$/i, "");
      expect(forbiddenCmdPattern.test(base)).toBe(false);
    }
    expect(cmdFiles).toEqual([
      "vp-baocao.md",
      "vp-chay.md",
      "vp-doithu.md",
      "vp-dung.md",
      "vp-setup.md"
    ]);

    // 2. Scan registered MCP tools list, schemas & runtime behavior
    await setupCompiledTestBrand(tmpRoot, "derma-priv-audit");
    const mcpServer = createVanPhongMcpServer(tmpRoot);
    const client = new Client({ name: "mcp-priv-audit", version: "1.0.0" });
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await Promise.all([mcpServer.connect(st), client.connect(ct)]);

    try {
      const { tools } = await client.listTools();
      const toolNames = tools.map((t) => t.name);

      // Forbidden tool names (approving drafts, enabling autonomy, raising budget/Claude caps)
      const forbiddenToolNameRegex =
        /(approve_draft|draft_approve|post_approve|autonomy_enable|autonomy_update|raise_cap|set_cap|update_cap|max_claude_calls|set_quota)/i;
      for (const name of toolNames) {
        expect(forbiddenToolNameRegex.test(name)).toBe(false);
      }

      // `post_publish_draft` MUST NOT expose `humanApproved` in inputSchema
      const postPubTool = tools.find((t) => t.name === "post_publish_draft");
      expect(postPubTool).toBeTruthy();
      expect(
        Object.keys((postPubTool!.inputSchema.properties ?? {}) as Record<string, unknown>)
      ).not.toContain("humanApproved");

      // Neither `owner_inbox_manage` nor `memory_resolve` may include `"approve"` in action enum
      const inboxTool = tools.find((t) => t.name === "owner_inbox_manage");
      const inboxActions = (
        (inboxTool?.inputSchema.properties as Record<string, { enum?: string[] }>)?.action?.enum ??
        []
      );
      expect(inboxActions).not.toContain("approve");

      const memResolveTool = tools.find((t) => t.name === "memory_resolve");
      const memResolveActions = (
        (memResolveTool?.inputSchema.properties as Record<string, { enum?: string[] }>)?.action
          ?.enum ?? []
      );
      expect(memResolveActions).not.toContain("approve");

      // No MCP tool inputSchema may accept `maxClaudeCallsPerDay`
      for (const t of tools) {
        const propKeys = Object.keys((t.inputSchema.properties ?? {}) as Record<string, unknown>);
        expect(propKeys).not.toContain("maxClaudeCallsPerDay");
      }

      // Runtime check: calling `owner_inbox_manage` with `action: "approve"` is hard-blocked
      let inboxApproveErr = "";
      try {
        const res = await client.callTool({
          name: "owner_inbox_manage",
          arguments: { action: "approve", escalationId: "esc-1" }
        });
        if (res.isError) inboxApproveErr = (res.content as Array<{ text?: string }>)[0]?.text ?? "";
      } catch (err) {
        inboxApproveErr = err instanceof Error ? err.message : String(err);
      }
      expect(inboxApproveErr).toContain("MCP_APPROVE_FORBIDDEN");
    } finally {
      await client.close();
      await mcpServer.close();
    }
  });

  // ==========================================================================
  // BỘ LỆNH /vp-* (Mục 4): Parallel Legacy Agent Schedule Warning & 2nd Confirmation Gate
  // ==========================================================================
  it("35. [/vp-* Mục 4] warns and requires 2nd confirmation before enabling a legacy agent schedule in CLAUDE_CODE mode, then surfaces active legacy schedules in report_summary", async () => {
    const repoRoot = process.cwd();
    await setupCompiledTestBrand(tmpRoot, "derma-parallel-warn");
    await saveTwoTierConnections(tmpRoot, "derma-parallel-warn", {
      global: { llmProvider: "CLAUDE_CODE" }
    });

    // Check UI markup & handler presence
    const html = await fs.readFile(path.join(repoRoot, "src", "office-ui", "index.html"), "utf8");
    const appJs = await fs.readFile(path.join(repoRoot, "src", "office-ui", "app.js"), "utf8");
    expect(html).toContain("agent-sched-claude-warning");
    expect(html).toContain("agent-sched-confirm-parallel");
    expect(appJs).toContain("confirmParallelClaudeSchedule");

    const { startOfficeServer } = await import("../src/office-server/server.js");
    const office = await startOfficeServer({ rootDir: tmpRoot, port: 0 });
    const mcpServer = createVanPhongMcpServer(tmpRoot);
    const client = new Client({ name: "mcp-m4", version: "1.0.0" });
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await Promise.all([mcpServer.connect(st), client.connect(ct)]);

    try {
      // 1st attempt WITHOUT 2nd confirmation -> rejected with 409 PARALLEL_CLAUDE_SCHEDULE_CONFIRMATION_REQUIRED
      const firstAttempt = await fetch(`${office.baseUrl}/api/agents/schedule`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-VP-Session-Token": office.sessionToken
        },
        body: JSON.stringify({
          agentId: "agent_03_content_matrix",
          enabled: true,
          mode: "DAILY_CLOCK",
          dailyTimeHHMM: "09:00"
        })
      });
      expect(firstAttempt.status).toBe(409);
      const errBody = (await firstAttempt.json()) as {
        code: string;
        requiresSecondConfirmation: boolean;
      };
      expect(errBody.code).toBe("PARALLEL_CLAUDE_SCHEDULE_CONFIRMATION_REQUIRED");
      expect(errBody.requiresSecondConfirmation).toBe(true);

      // 2nd attempt WITH explicit `confirmParallelClaudeSchedule: true` -> 200 OK
      const secondAttempt = await fetch(`${office.baseUrl}/api/agents/schedule`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-VP-Session-Token": office.sessionToken
        },
        body: JSON.stringify({
          agentId: "agent_03_content_matrix",
          enabled: true,
          mode: "DAILY_CLOCK",
          dailyTimeHHMM: "09:00",
          confirmParallelClaudeSchedule: true
        })
      });
      expect(secondAttempt.status).toBe(200);

      // Verify `report_summary` immediately lists `agent_03_content_matrix` under `legacyScheduledAgents`
      const repRes = await client.callTool({ name: "report_summary", arguments: {} });
      const rep = JSON.parse(((repRes.content as Array<{ text: string }>)[0]?.text ?? "{}")) as {
        awaitingOwner: { legacyScheduledAgents: Array<{ agentId: string }> };
      };
      expect(rep.awaitingOwner.legacyScheduledAgents.map((a) => a.agentId)).toEqual([
        "agent_03_content_matrix"
      ]);
    } finally {
      await client.close();
      await mcpServer.close();
      await office.close();
    }
  });

  // ==========================================================================
  // ĐẶT LỊCH VPS (Mục 1 — Mandatory Tests 1..4): Auto-Discovery Competitors & Owner Exclusion
  // ==========================================================================
  it("36. [VPS Mục 1] validates competitors_discovery_submit (SSRF, verbatim quote, own/excluded/marketplace domains, 1/domain, <=5 AUTO_DISCOVERY), EXCLUDED_BY_OWNER, competitors_discovery_due, and zero MCP exclude tools", async () => {
    const { paths } = await setupCompiledTestBrand(tmpRoot, "derma-comp-auto");

    // Write brand's own website into SSOT so OWN_BRAND_DOMAIN filter catches it
    const ssotFiles = (await fs.readdir(paths.ssotDir)).filter((f) => f.endsWith(".md")).sort();
    expect(ssotFiles.length).toBeGreaterThan(0);
    const ssot01Path = path.join(paths.ssotDir, ssotFiles[0]!);
    const prevSsot01 = await fs.readFile(ssot01Path, "utf8");
    await fs.writeFile(ssot01Path, `${prevSsot01}\n- Website: https://dermacalm.vn\n`, "utf8");

    const mockPages: Record<string, string> = {
      "rival1.vn":
        "<html><body><h1>Phòng khám Da liễu Rival 1 Quận 3</h1><p>Liệu trình phục hồi hàng rào ẩm chuyên sâu bảo hành 14 ngày tại Quận 3.</p></body></html>",
      "rival2.vn":
        "<html><body><h1>Viện Chăm Sóc Da Rival 2 TP.HCM</h1><p>Tinh chất dưỡng ẩm dịu nhẹ cho da nhạy cảm công sở niêm yết công khai.</p></body></html>",
      "rival3.vn":
        "<html><body><h1>Derma Lab Rival 3 Bình Thạnh</h1><p>Phác đồ tối giản hai bước buổi tối dành riêng cho dân văn phòng ngồi máy lạnh.</p></body></html>",
      "rival4.vn":
        "<html><body><h1>Clinic Rival 4 Phú Nhuận</h1><p>Cam kết bảng giá minh bạch niêm yết trên website và đổi trả trong bảy ngày.</p></body></html>",
      "rival5.vn":
        "<html><body><h1>Skin Studio Rival 5 Quận 1</h1><p>Chăm sóc phục hồi da yếu sau mụn với quy trình chuẩn y khoa dịu nhẹ.</p></body></html>",
      "rival6.vn":
        "<html><body><h1>Rival 6 Thủ Đức</h1><p>Dịch vụ soi da miễn phí và tư vấn chu trình dưỡng ẩm chuyên biệt tại Thủ Đức.</p></body></html>"
    };

    setMcpPageReaderOptionsForTests({
      lookupFn: async (hostname) => {
        if (hostname === "127.0.0.1" || hostname === "localhost") {
          return [{ address: "127.0.0.1", family: 4 }];
        }
        return [{ address: "93.184.216.34", family: 4 }];
      },
      fetchFn: (async (inputUrl: string | URL | Request) => {
        const u = new URL(String(inputUrl));
        if (u.pathname === "/robots.txt") {
          return new Response("User-agent: *\nAllow: /\n", {
            status: 200,
            headers: { "content-type": "text/plain" }
          });
        }
        const host = u.hostname.replace(/^www\./, "");
        const html = mockPages[host];
        if (!html) {
          return new Response("Not found", { status: 404, headers: { "content-type": "text/plain" } });
        }
        return new Response(html, { status: 200, headers: { "content-type": "text/html" } });
      }) as unknown as typeof fetch
    });

    const { excludeCompetitorByOwner, checkCompetitorsDiscoveryDue, readBrandCompetitors } =
      await import("../src/brain/competitors-registry.js");

    // Pre-exclude `rival4.vn` by Owner -> submitting it MUST fail with `EXCLUDED_BY_OWNER`
    await excludeCompetitorByOwner(tmpRoot, "derma-comp-auto", "rival4.vn", "OWNER_UI");

    const mcpServer = createVanPhongMcpServer(tmpRoot);
    const client = new Client({ name: "mcp-comp-auto", version: "1.0.0" });
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await Promise.all([mcpServer.connect(st), client.connect(ct)]);

    try {
      // Mandatory Test 4: Scan registered MCP tools -> NO tool to exclude or un-exclude competitors!
      const { tools } = await client.listTools();
      for (const t of tools) {
        expect(/(competitors?_exclude|competitors?_remove|competitors?_unexclude|bodoithu)/i.test(t.name)).toBe(
          false
        );
      }

      // Mandatory Test 3 (part 1): Before first discovery -> `due === true`
      const dueInitialRes = await client.callTool({
        name: "competitors_discovery_due",
        arguments: {}
      });
      const dueInitial = JSON.parse(
        ((dueInitialRes.content as Array<{ text: string }>)[0]?.text ?? "{}")
      ) as { due: boolean; reasons: string[] };
      expect(dueInitial.due).toBe(true);
      expect(dueInitial.reasons).toContain("NEVER_DISCOVERED");

      // Mandatory Tests 1 & 2: Submit mixed batch of bad + valid candidates
      const submitRes = await client.callTool({
        name: "competitors_discovery_submit",
        arguments: {
          candidates: [
            // Internal IP / file:// / weird port -> SSRF_BLOCKED
            {
              url: "file:///C:/Windows/win.ini",
              label: "Local file",
              query: " skincare q3",
              reason: "Test",
              quote: "Liệu trình phục hồi hàng rào ẩm chuyên sâu bảo hành 14 ngày"
            },
            {
              url: "http://127.0.0.1/secret",
              label: "Loopback",
              query: "skincare q3",
              reason: "Test",
              quote: "Liệu trình phục hồi hàng rào ẩm chuyên sâu bảo hành 14 ngày"
            },
            {
              url: "https://rival1.vn:8443/dich-vu",
              label: "Bad port",
              query: "skincare q3",
              reason: "Test",
              quote: "Liệu trình phục hồi hàng rào ẩm chuyên sâu bảo hành 14 ngày"
            },
            // Own brand domain -> OWN_BRAND_DOMAIN
            {
              url: "https://www.dermacalm.vn/san-pham",
              label: "Own brand",
              query: "skincare q3",
              reason: "Test",
              quote: "Liệu trình phục hồi hàng rào ẩm chuyên sâu bảo hành 14 ngày"
            },
            // Excluded by owner -> EXCLUDED_BY_OWNER
            {
              url: "https://rival4.vn/bang-gia",
              label: "Excluded rival",
              query: "skincare phu nhuan",
              reason: "Test",
              quote: "Cam kết bảng giá minh bạch niêm yết trên website và đổi trả trong bảy ngày."
            },
            // Marketplace & Social -> EXCLUDED_PLATFORM_OR_MEDIA_DOMAIN
            {
              url: "https://shopee.vn/shop-my-pham",
              label: "Shopee",
              query: "serum b5",
              reason: "Test",
              quote: "Liệu trình phục hồi hàng rào ẩm chuyên sâu bảo hành 14 ngày"
            },
            {
              url: "https://www.facebook.com/fanpage-doi-thu",
              label: "FB Page",
              query: "serum b5",
              reason: "Test",
              quote: "Liệu trình phục hồi hàng rào ẩm chuyên sâu bảo hành 14 ngày"
            },
            // Quote NOT verbatim in rival1.vn -> QUOTE_NOT_VERBATIM
            {
              url: "https://rival1.vn/sai-quote",
              label: "Rival 1 bad quote",
              query: "da lieu q3",
              reason: "Cùng khu vực",
              quote: "Câu trích dẫn này hoàn toàn bịa đặt không có trên trang web"
            },
            // Valid #1: rival1.vn
            {
              url: "https://rival1.vn/lieu-trinh",
              label: "Rival 1 Quận 3",
              query: "phòng khám da liễu quận 3",
              reason: "Cùng phân khúc phục hồi da Quận 3",
              quote: "Liệu trình phục hồi hàng rào ẩm chuyên sâu bảo hành 14 ngày tại Quận 3."
            },
            // Duplicate domain rival1.vn -> DUPLICATE_DOMAIN
            {
              url: "https://www.rival1.vn/trang-khac",
              label: "Rival 1 Dup",
              query: "phòng khám da liễu quận 3",
              reason: "Trùng domain",
              quote: "Liệu trình phục hồi hàng rào ẩm chuyên sâu bảo hành 14 ngày tại Quận 3."
            },
            // Valid #2: rival2.vn
            {
              url: "https://rival2.vn/",
              label: "Rival 2 TP.HCM",
              query: "chăm sóc da nhạy cảm tphcm",
              reason: "Cùng tệp da nhạy cảm công sở",
              quote: "Tinh chất dưỡng ẩm dịu nhẹ cho da nhạy cảm công sở niêm yết công khai."
            },
            // Valid #3: rival3.vn
            {
              url: "https://rival3.vn/",
              label: "Rival 3 Bình Thạnh",
              query: "serum phục hồi bình thạnh",
              reason: "Cùng tệp văn phòng máy lạnh",
              quote: "Phác đồ tối giản hai bước buổi tối dành riêng cho dân văn phòng ngồi máy lạnh."
            }
          ]
        }
      });

      const subJson = JSON.parse(
        ((submitRes.content as Array<{ text: string }>)[0]?.text ?? "{}")
      ) as {
        acceptedCount: number;
        rejected: Array<{ url: string; reasonCode: string }>;
        accepted: Array<{ domain: string; addedVia: string }>;
      };

      expect(subJson.acceptedCount).toBe(3);
      expect(subJson.accepted.every((a) => a.addedVia === "AUTO_DISCOVERY")).toBe(true);

      const reasonByUrl = new Map(subJson.rejected.map((r) => [r.url, r.reasonCode]));
      expect(reasonByUrl.get("file:///C:/Windows/win.ini")).toBe("SSRF_BLOCKED");
      expect(reasonByUrl.get("http://127.0.0.1/secret")).toBe("SSRF_BLOCKED");
      expect(reasonByUrl.get("https://rival1.vn:8443/dich-vu")).toBe("SSRF_BLOCKED");
      expect(reasonByUrl.get("https://www.dermacalm.vn/san-pham")).toBe("OWN_BRAND_DOMAIN");
      expect(reasonByUrl.get("https://rival4.vn/bang-gia")).toBe("EXCLUDED_BY_OWNER");
      expect(reasonByUrl.get("https://shopee.vn/shop-my-pham")).toBe(
        "EXCLUDED_PLATFORM_OR_MEDIA_DOMAIN"
      );
      expect(reasonByUrl.get("https://www.facebook.com/fanpage-doi-thu")).toBe(
        "EXCLUDED_PLATFORM_OR_MEDIA_DOMAIN"
      );
      expect(reasonByUrl.get("https://rival1.vn/sai-quote")).toBe("QUOTE_NOT_VERBATIM");
      expect(reasonByUrl.get("https://www.rival1.vn/trang-khac")).toBe("DUPLICATE_DOMAIN");

      // Mandatory Test 3 (part 2): Now 3 valid targets & fresh lastDiscoveryAt -> `due === false`!
      const dueAfter3Res = await client.callTool({
        name: "competitors_discovery_due",
        arguments: {}
      });
      const dueAfter3 = JSON.parse(
        ((dueAfter3Res.content as Array<{ text: string }>)[0]?.text ?? "{}")
      ) as { due: boolean };
      expect(dueAfter3.due).toBe(false);

      // Over 7 days later -> `due === true`
      const storedAfter3 = (await readBrandCompetitors(tmpRoot, "derma-comp-auto")).data;
      const eightDaysLater = new Date(Date.parse(storedAfter3.lastDiscoveryAt!) + 8 * 86_400_000);
      expect(checkCompetitorsDiscoveryDue(storedAfter3, eightDaysLater).due).toBe(true);

      // Add rival5 + rival6 (only rival5 fits max 5, rival6 rejected with MAX_TARGETS_REACHED!)
      // Make rival4 un-excluded? NO — test rival5 + rival6 + another new domain rival7:
      mockPages["rival7.vn"] =
        "<html><body><p>Trung tâm phục hồi da nhạy cảm Rival 7 Quận 7 uy tín.</p></body></html>";
      const capSubmitRes = await client.callTool({
        name: "competitors_discovery_submit",
        arguments: {
          candidates: [
            {
              url: "https://rival5.vn/",
              label: "Rival 5",
              query: "da liễu q1",
              reason: "Đối thủ Q1",
              quote: "Chăm sóc phục hồi da yếu sau mụn với quy trình chuẩn y khoa dịu nhẹ."
            },
            {
              url: "https://rival6.vn/",
              label: "Rival 6",
              query: "da liễu thủ đức",
              reason: "Đối thủ Thủ Đức",
              quote: "Dịch vụ soi da miễn phí và tư vấn chu trình dưỡng ẩm chuyên biệt tại Thủ Đức."
            },
            {
              url: "https://rival7.vn/",
              label: "Rival 7",
              query: "da liễu q7",
              reason: "Thừa quá 5",
              quote: "Trung tâm phục hồi da nhạy cảm Rival 7 Quận 7 uy tín."
            }
          ]
        }
      });
      const capJson = JSON.parse(
        ((capSubmitRes.content as Array<{ text: string }>)[0]?.text ?? "{}")
      ) as {
        totalTargetsCount: number;
        rejected: Array<{ url: string; reasonCode: string }>;
      };
      expect(capJson.totalTargetsCount).toBe(5);
      expect(capJson.rejected.find((r) => r.url === "https://rival7.vn/")?.reasonCode).toBe(
        "MAX_TARGETS_REACHED"
      );

      // Owner excludes 3 rivals so valid count drops to 2 (< 3) -> `due` becomes `true` again,
      // and re-submitting an excluded rival returns `EXCLUDED_BY_OWNER`!
      await excludeCompetitorByOwner(tmpRoot, "derma-comp-auto", "rival5.vn", "TELEGRAM_OWNER");
      await excludeCompetitorByOwner(tmpRoot, "derma-comp-auto", "rival6.vn", "TELEGRAM_OWNER");
      await excludeCompetitorByOwner(tmpRoot, "derma-comp-auto", "rival3.vn", "OWNER_UI");

      const dueWhenUnder3 = JSON.parse(
        (((await client.callTool({ name: "competitors_discovery_due", arguments: {} }))
          .content as Array<{ text: string }>)[0]?.text ?? "{}")
      ) as { due: boolean };
      expect(dueWhenUnder3.due).toBe(true);

      const resubmitExcluded = JSON.parse(
        (((
          await client.callTool({
            name: "competitors_discovery_submit",
            arguments: {
              candidates: [
                {
                  url: "https://rival5.vn/",
                  label: "Rival 5 retry",
                  query: "da liễu q1",
                  reason: "Retry",
                  quote: "Chăm sóc phục hồi da yếu sau mụn với quy trình chuẩn y khoa dịu nhẹ."
                }
              ]
            }
          })
        ).content as Array<{ text: string }>)[0]?.text ?? "{}")
      ) as { acceptedCount: number; rejected: Array<{ reasonCode: string }> };
      expect(resubmitExcluded.acceptedCount).toBe(0);
      expect(resubmitExcluded.rejected[0]?.reasonCode).toBe("EXCLUDED_BY_OWNER");
    } finally {
      setMcpPageReaderOptionsForTests(undefined);
      await client.close();
      await mcpServer.close();
    }
  });

  // ==========================================================================
  // ĐẶT LỊCH VPS (Mục 2 — Mandatory Tests 5..7): Subagent tin-tuc, news_submit_brief, content_context & UTC+07:00
  // ==========================================================================
  it("37. [VPS Mục 2] validates news_submit_brief (quote mismatch, >7d age, >300 chars, sensitive -> usableForContent=false, non-official medical -> usableForNumbers=false), content_context filtering, and UTC+07:00 news_brief_due", async () => {
    await setupCompiledTestBrand(tmpRoot, "derma-news-daily");

    const newsPages: Record<string, string> = {
      "thoibao-da.vn":
        "<html><body><h1>Xu hướng dưỡng ẩm mùa hanh khô</h1><p>Nhu cầu tìm kiếm kem phục hồi hàng rào ẩm tăng mạnh trong tuần đầu mùa lạnh tại các đô thị lớn.</p></body></html>",
      "tin-thoi-su.vn":
        "<html><body><h1>Cảnh báo bão lũ miền Trung</h1><p>Mưa lớn kéo dài gây bão lũ nghiêm trọng tại nhiều địa phương ven biển trong ba ngày qua.</p></body></html>",
      "trang-suc-khoe-tu-nhan.vn":
        "<html><body><h1>Thống kê da liễu mùa khô</h1><p>Khảo sát cho thấy 68% bệnh nhân viêm da kích ứng do dùng sai hoạt chất tẩy tế bào chết nồng độ cao.</p></body></html>",
      "moh.gov.vn":
        "<html><body><h1>Khuyến cáo chăm sóc da mùa lạnh</h1><p>Bộ Y tế ghi nhận 42% trường hợp viêm da tiếp xúc cải thiện rõ khi dưỡng ẩm đúng cách mỗi ngày.</p></body></html>",
      "nguon-bi-gach.vn":
        "<html><body><h1>Tin khuyến mãi tổng hợp</h1><p>Nhiều cửa hàng mỹ phẩm đồng loạt treo biển xả kho cuối năm thu hút người mua.</p></body></html>"
    };

    setMcpPageReaderOptionsForTests({
      lookupFn: async () => [{ address: "93.184.216.34", family: 4 }],
      fetchFn: (async (inputUrl: string | URL | Request) => {
        const u = new URL(String(inputUrl));
        if (u.pathname === "/robots.txt") {
          return new Response("User-agent: *\nAllow: /\n", {
            status: 200,
            headers: { "content-type": "text/plain" }
          });
        }
        const host = u.hostname.replace(/^www\./, "");
        const html = newsPages[host];
        if (!html) {
          return new Response("Not found", { status: 404, headers: { "content-type": "text/plain" } });
        }
        return new Response(html, { status: 200, headers: { "content-type": "text/html" } });
      }) as unknown as typeof fetch
    });

    const {
      checkNewsBriefDue,
      excludeNewsSourceByOwner,
      submitDailyNewsBrief,
      todayYmdUtc7
    } = await import("../src/brain/news-briefs.js");
    const { handleContentContext } = await import("../src/mcp/claude-brain-tools.js");

    // Mandatory Test 7: `news_brief_due` strictly follows `UTC+07:00`!
    // At 2026-11-26T18:30:00Z, UTC date is still 2026-11-26, but UTC+07:00 is ALREADY 2026-11-27 (01:30 AM)!
    const utcLateNight = new Date("2026-11-26T18:30:00.000Z");
    expect(todayYmdUtc7(utcLateNight)).toBe("2026-11-27");
    const dueBefore = await checkNewsBriefDue(tmpRoot, "derma-news-daily", utcLateNight);
    expect(dueBefore.due).toBe(true);
    expect(dueBefore.dateYmd).toBe("2026-11-27");

    // Owner excludes `nguon-bi-gach.vn` (simulating `/bonguon nguon-bi-gach.vn`)
    await excludeNewsSourceByOwner(tmpRoot, "derma-news-daily", "nguon-bi-gach.vn", "TELEGRAM_OWNER");

    const over300Text = "A".repeat(305);

    // Mandatory Test 5: Submit mixed news items at `2026-11-26T18:30:00Z` (date in UTC+07:00 = `2026-11-27`)
    const briefRes = await submitDailyNewsBrief(
      tmpRoot,
      "derma-news-daily",
      {
        items: [
          // 1) Quote mismatch -> rejected (`QUOTE_NOT_VERBATIM`)
          {
            url: "https://thoibao-da.vn/sai-quote",
            title: "Sai trích dẫn",
            publishedAt: "2026-11-25",
            quote: "Câu trích dẫn này không hề tồn tại trong bài viết gốc trên trang",
            summary: "Tóm tắt ngắn gọn hợp lệ.",
            angle: "Góc dưỡng ẩm mùa hanh khô."
          },
          // 2) Older than 7 days -> rejected (`PUBLISHED_OLDER_THAN_7_DAYS`)
          {
            url: "https://thoibao-da.vn/tin-cu",
            title: "Tin quá 7 ngày",
            publishedAt: "2026-11-10",
            quote: "Nhu cầu tìm kiếm kem phục hồi hàng rào ẩm tăng mạnh trong tuần đầu mùa lạnh",
            summary: "Tin đã cũ hơn 7 ngày.",
            angle: "Góc dưỡng ẩm."
          },
          // 3) Summary > 300 chars -> rejected (`SUMMARY_EXCEEDS_300_CHARS`)
          {
            url: "https://thoibao-da.vn/summary-dai",
            title: "Tóm tắt quá dài",
            publishedAt: "2026-11-25",
            quote: "Nhu cầu tìm kiếm kem phục hồi hàng rào ẩm tăng mạnh trong tuần đầu mùa lạnh",
            summary: over300Text,
            angle: "Góc dưỡng ẩm."
          },
          // 4) Quote > 300 chars -> rejected (`QUOTE_EXCEEDS_300_CHARS`)
          {
            url: "https://thoibao-da.vn/quote-dai",
            title: "Trích dẫn quá dài",
            publishedAt: "2026-11-25",
            quote: over300Text,
            summary: "Tóm tắt hợp lệ.",
            angle: "Góc dưỡng ẩm."
          },
          // 5) Excluded news source -> rejected (`EXCLUDED_NEWS_SOURCE`)
          {
            url: "https://nguon-bi-gach.vn/xa-kho",
            title: "Nguồn bị gạch",
            publishedAt: "2026-11-25",
            quote: "Nhiều cửa hàng mỹ phẩm đồng loạt treo biển xả kho cuối năm thu hút người mua.",
            summary: "Tin từ nguồn chủ đã gạch.",
            angle: "Góc mua sắm."
          },
          // 6) Valid normal industry trend -> `usableForContent: true`, `usableForNumbers: true`
          {
            url: "https://thoibao-da.vn/xu-huong",
            title: "Xu hướng dưỡng ẩm mùa hanh khô",
            publishedAt: "2026-11-25",
            quote: "Nhu cầu tìm kiếm kem phục hồi hàng rào ẩm tăng mạnh trong tuần đầu mùa lạnh tại các đô thị lớn.",
            summary: "Người đi làm văn phòng tìm kiếm sản phẩm dưỡng ẩm phục hồi nhiều hơn khi thời tiết chuyển hanh khô.",
            angle: "Nhắc chu trình dưỡng ẩm tối giản 2 bước cho dân công sở."
          },
          // 7) Sensitive keyword ("bão lũ") -> accepted into archive, `usableForContent: false`!
          {
            url: "https://tin-thoi-su.vn/bao-lu",
            title: "Cảnh báo bão lũ miền Trung",
            publishedAt: "2026-11-25",
            quote: "Mưa lớn kéo dài gây bão lũ nghiêm trọng tại nhiều địa phương ven biển trong ba ngày qua.",
            summary: "Thời tiết mưa lớn kéo dài tại miền Trung trong tuần qua.",
            angle: "Không khai thác nội dung bán hàng."
          },
          // 8) Medical stats from non-official source (`trang-suc-khoe-tu-nhan.vn`) -> `usableForContent: true`, `usableForNumbers: false`!
          {
            url: "https://trang-suc-khoe-tu-nhan.vn/thong-ke-da-lieu",
            title: "Thống kê da liễu mùa khô",
            publishedAt: "2026-11-25",
            quote: "Khảo sát cho thấy 68% bệnh nhân viêm da kích ứng do dùng sai hoạt chất tẩy tế bào chết nồng độ cao.",
            summary: "Nhiều trường hợp kích ứng da xuất phát từ thói quen lạm dụng tẩy tế bào chết mạnh vào mùa khô.",
            angle: "Khuyên khách ưu tiên phục hồi hàng rào ẩm dịu nhẹ, không dẫn số liệu phần trăm."
          },
          // 9) Medical stats from official `*.gov.vn` (`moh.gov.vn`) -> `usableForContent: true`, `usableForNumbers: true`!
          {
            url: "https://moh.gov.vn/khuyen-cao-da",
            title: "Khuyến cáo chăm sóc da mùa lạnh",
            publishedAt: "2026-11-26",
            quote: "Bộ Y tế ghi nhận 42% trường hợp viêm da tiếp xúc cải thiện rõ khi dưỡng ẩm đúng cách mỗi ngày.",
            summary: "Khuyến cáo chính thống về việc duy trì dưỡng ẩm đều đặn giúp giảm kích ứng mùa lạnh.",
            angle: "Hướng dẫn bôi dưỡng ẩm ngay sau khi rửa mặt."
          }
        ]
      },
      {
        nowDateFn: () => utcLateNight,
        pageReaderOptions: {
          lookupFn: async () => [{ address: "93.184.216.34", family: 4 }],
          fetchFn: (async (inputUrl: string | URL | Request) => {
            const u = new URL(String(inputUrl));
            if (u.pathname === "/robots.txt") {
              return new Response("User-agent: *\nAllow: /\n", { status: 200 });
            }
            const html = newsPages[u.hostname.replace(/^www\./, "")];
            return html ? new Response(html, { status: 200, headers: { "content-type": "text/html" } }) : new Response("404", { status: 404 });
          }) as unknown as typeof fetch
        }
      }
    );

    expect(briefRes.date).toBe("2026-11-27");
    expect(briefRes.acceptedCount).toBe(4);
    expect(briefRes.usableForContentCount).toBe(3);

    const rejMap = new Map(briefRes.rejected.map((r) => [r.url, r.reasonCode]));
    expect(rejMap.get("https://thoibao-da.vn/sai-quote")).toBe("QUOTE_NOT_VERBATIM");
    expect(rejMap.get("https://thoibao-da.vn/tin-cu")).toBe("PUBLISHED_OLDER_THAN_7_DAYS");
    expect(rejMap.get("https://thoibao-da.vn/summary-dai")).toBe("SUMMARY_EXCEEDS_300_CHARS");
    expect(rejMap.get("https://thoibao-da.vn/quote-dai")).toBe("QUOTE_EXCEEDS_300_CHARS");
    expect(rejMap.get("https://nguon-bi-gach.vn/xa-kho")).toBe("EXCLUDED_NEWS_SOURCE");

    const sensitiveItem = briefRes.items.find((i) => i.domain === "tin-thoi-su.vn");
    expect(sensitiveItem?.usableForContent).toBe(false);

    const privateMedItem = briefRes.items.find((i) => i.domain === "trang-suc-khoe-tu-nhan.vn");
    expect(privateMedItem?.usableForContent).toBe(true);
    expect(privateMedItem?.usableForNumbers).toBe(false);

    const govMedItem = briefRes.items.find((i) => i.domain === "moh.gov.vn");
    expect(govMedItem?.usableForContent).toBe(true);
    expect(govMedItem?.usableForNumbers).toBe(true);

    // Mandatory Test 7 (part 2): `news_brief_due` is now `false` for `2026-11-27` (UTC+07:00),
    // and still `true` if checked on `2026-11-26T16:00:00Z` (= `2026-11-26 23:00` UTC+07:00)!
    expect((await checkNewsBriefDue(tmpRoot, "derma-news-daily", utcLateNight)).due).toBe(false);
    expect(
      (await checkNewsBriefDue(tmpRoot, "derma-news-daily", new Date("2026-11-26T16:00:00.000Z"))).due
    ).toBe(true);

    // Mandatory Test 6: `content_context` ONLY returns items with `usableForContent === true`!
    const ctx = await handleContentContext(tmpRoot);
    expect(ctx.latestNewsBrief).toBeTruthy();
    expect(ctx.latestNewsBrief!.items).toHaveLength(3);
    expect(ctx.latestNewsBrief!.items.every((i) => i.usableForContent === true)).toBe(true);
    expect(ctx.latestNewsBrief!.items.some((i) => i.domain === "tin-thoi-su.vn")).toBe(false);
    const ctxPrivateMed = ctx.latestNewsBrief!.items.find(
      (i) => i.domain === "trang-suc-khoe-tu-nhan.vn"
    );
    expect(ctxPrivateMed?.usableForNumbers).toBe(false);
    expect(ctxPrivateMed?.numbersPolicyNote).toContain("KHÔNG ĐƯỢC trích dẫn số liệu");
  });

  // ==========================================================================
  // ĐẶT LỊCH VPS (Mục 3 — Mandatory Tests 8..9): Scoped WebSearch in Subagents, /vp-chay & run-tang1.ps1
  // ==========================================================================
  it("38. [VPS Mục 3] scopes WebSearch strictly to doi-thu and tin-tuc frontmatter (blocking noi-dung, dang-bai, quang-cao, and /vp-chay orchestrator) and enforces run-tang1.ps1 --tools without WebFetch/Bash/Read/Write/Edit", async () => {
    const repoRoot = process.cwd();

    const readFrontmatterTools = async (relPath: string, key: "tools" | "allowed-tools") => {
      const raw = await fs.readFile(path.join(repoRoot, relPath), "utf8");
      const m = new RegExp(`^${key}:\\s*(.+)$`, "m").exec(raw);
      expect(m).toBeTruthy();
      return m![1]!.split(",").map((s) => s.trim()).filter(Boolean);
    };

    // Mandatory Test 8: ONLY `doi-thu` and `tin-tuc` have `WebSearch`; `noi-dung`, `dang-bai`, `quang-cao` do NOT!
    expect(await readFrontmatterTools(".claude/agents/doi-thu.md", "tools")).toContain("WebSearch");
    expect(await readFrontmatterTools(".claude/agents/tin-tuc.md", "tools")).toContain("WebSearch");

    for (const noSearchAgent of ["noi-dung.md", "dang-bai.md", "quang-cao.md"]) {
      const agentTools = await readFrontmatterTools(`.claude/agents/${noSearchAgent}`, "tools");
      expect(agentTools).not.toContain("WebSearch");
      expect(agentTools).not.toContain("WebFetch");
    }

    // Verify per-run query limits <= 6 in doi-thu.md & tin-tuc.md
    const doiThuMd = await fs.readFile(path.join(repoRoot, ".claude/agents/doi-thu.md"), "utf8");
    const tinTucMd = await fs.readFile(path.join(repoRoot, ".claude/agents/tin-tuc.md"), "utf8");
    expect(doiThuMd).toMatch(/tối đa 6/i);
    expect(tinTucMd).toMatch(/tối đa 5/i);

    // Orchestrator `/vp-chay` does NOT self-call WebSearch and orders `doi-thu -> tin-tuc -> noi-dung -> dang-bai -> quang-cao`
    const vpChayAllowed = await readFrontmatterTools(".claude/commands/vp-chay.md", "allowed-tools");
    expect(vpChayAllowed).not.toContain("WebSearch");
    const vpChayMd = await fs.readFile(path.join(repoRoot, ".claude/commands/vp-chay.md"), "utf8");
    expect(vpChayMd).toContain("`doi-thu` → `tin-tuc` → `noi-dung` → `dang-bai` → `quang-cao`");
    expect(vpChayMd).toContain("KHÔNG tự tìm kiếm");

    // Mandatory Test 9: `scripts/run-tang1.ps1` has `WebSearch` in `--tools`, NO `WebFetch`, `Bash`, `Read`, `Write`, `Edit`, and keeps `--strict-mcp-config`
    const ps1 = await fs.readFile(path.join(repoRoot, "scripts", "run-tang1.ps1"), "utf8");
    expect(ps1).toContain("--strict-mcp-config");
    const toolsMatch = /"--tools",\s*"([^"]+)"/.exec(ps1);
    expect(toolsMatch).toBeTruthy();
    const toolsList = toolsMatch![1]!.split(",").map((s) => s.trim());
    expect(toolsList).toContain("WebSearch");
    for (const denied of ["WebFetch", "Bash", "PowerShell", "Read", "Write", "Edit"]) {
      expect(toolsList).not.toContain(denied);
      expect(ps1).not.toContain(`"${denied}"`);
    }
  });

  // ==========================================================================
  // ĐẶT LỊCH VPS (Mục 4 — Mandatory Tests 10..11): Log Redaction, 30-File Retention & Single-Instance Lock
  // ==========================================================================
  it("39. [VPS Mục 4] redacts EAA+20, sk-+20, and access_token=abc in logs, retains <= 30 log files, exits code 3 on fresh vp-chay.lock, and removes stale >2h lock to continue", async () => {
    const repoRoot = process.cwd();
    const { spawnSync } = await import("node:child_process");
    const { pruneVpChayLogs, redactVpChayLogSecrets } = await import(
      "../src/autopilot/vp-chay-run-tracker.js"
    );
    await setupCompiledTestBrand(tmpRoot, "derma-runner-lock");

    // 1. Unit check on TS redactor + 30-file log retention
    const fakeEaa = "EAA" + "B1234567890ABCDEFGHJ"; // EAA + 20 chars
    const fakeSk = "sk-" + "proj1234567890ABCDEF"; // sk- + 20 chars
    const fakeTg = "123456789:AAH_SecretTelegramToken12345";
    const sampleDirty = `Error calling API with ${fakeEaa}, key=${fakeSk}, bot=${fakeTg}, url=https://graph.facebook.com/me?access_token=abc&fields=id`;
    const scrubbed = redactVpChayLogSecrets(sampleDirty);
    expect(scrubbed).not.toContain(fakeEaa);
    expect(scrubbed).not.toContain(fakeSk);
    expect(scrubbed).not.toContain(fakeTg);
    expect(scrubbed).not.toContain("access_token=abc");
    expect(scrubbed).toContain("EAA[REDACTED]");
    expect(scrubbed).toContain("sk-[REDACTED]");
    expect(scrubbed).toContain("access_token=[REDACTED]");

    const wsDir = path.join(tmpRoot, "workspace");
    const logsDir = path.join(wsDir, "logs");
    const runsDir = path.join(wsDir, ".runs");
    await fs.mkdir(logsDir, { recursive: true });
    await fs.mkdir(runsDir, { recursive: true });

    // Seed 34 older log files -> pruning or running script must keep only 30!
    for (let i = 1; i <= 34; i++) {
      const idx = String(i).padStart(2, "0");
      await fs.writeFile(
        path.join(logsDir, `vp-chay-20261101-0800${idx}.log`),
        `old log ${idx}\n`,
        "utf8"
      );
    }
    const pruned = await pruneVpChayLogs(logsDir, 30);
    expect(pruned.keptCount).toBe(30);
    expect(pruned.deletedCount).toBe(4);

    // 2. End-to-end execution of REAL `scripts/run-tang1.ps1` on Windows PowerShell:
    //    Create a mock `.cmd` executable that prints dirty secrets to stdout/stderr and exits 0!
    const mockClaudeCmd = path.join(tmpRoot, "mock-claude.cmd");
    await fs.writeFile(
      mockClaudeCmd,
      [
        "@echo off",
        `echo Running mock claude with token ${fakeEaa} and ${fakeSk}`,
        "echo Calling endpoint?access_token=abc&v=1 1>&2",
        "exit /b 0"
      ].join("\r\n"),
      "utf8"
    );

    const scriptPath = path.join(repoRoot, "scripts", "run-tang1.ps1");

    // Mandatory Test 11 (part A): Fresh lock (< 2h) -> exits with code 3 immediately!
    const lockPath = path.join(runsDir, "vp-chay.lock");
    await fs.writeFile(
      lockPath,
      JSON.stringify({ pid: 99999, startedAt: new Date().toISOString() }),
      "utf8"
    );

    const blockedRun = spawnSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        scriptPath,
        "-DryRun",
        "-ClaudeCliPath",
        mockClaudeCmd,
        "-WorkspaceDir",
        wsDir
      ],
      { encoding: "utf8" }
    );
    expect(blockedRun.status).toBe(3);

    // Mandatory Test 11 (part B) & Mandatory Test 10:
    // Backdate lock mtime to 2 hours 15 minutes ago -> stale lock is removed, run succeeds (code 0),
    // writes redacted log, keeps <= 30 logs total, writes `last-vp-chay.json`, and cleans up lock!
    const staleDate = new Date(Date.now() - 135 * 60_000);
    await fs.utimes(lockPath, staleDate, staleDate);

    // Add 2 more old logs (32 before run -> after adding 1 new log = 33 -> pruned back to 30!)
    await fs.writeFile(path.join(logsDir, "vp-chay-20261102-090001.log"), "extra 1\n", "utf8");
    await fs.writeFile(path.join(logsDir, "vp-chay-20261102-090002.log"), "extra 2\n", "utf8");

    const okRun = spawnSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        scriptPath,
        "-DryRun",
        "-ClaudeCliPath",
        mockClaudeCmd,
        "-WorkspaceDir",
        wsDir
      ],
      { encoding: "utf8" }
    );
    expect(okRun.status).toBe(0);

    // Lock must be cleaned up after completion
    await expect(fs.access(lockPath)).rejects.toThrow();

    // Verify 30-file cap in `workspace/logs/`
    const remainingLogs = (await fs.readdir(logsDir))
      .filter((f) => f.startsWith("vp-chay-") && f.endsWith(".log"))
      .sort();
    expect(remainingLogs).toHaveLength(30);

    // Read newest log & verify secrets were redacted BEFORE hitting disk!
    const latestLogName = remainingLogs.at(-1)!;
    const latestLogContent = await fs.readFile(path.join(logsDir, latestLogName), "utf8");
    expect(latestLogContent).not.toContain(fakeEaa);
    expect(latestLogContent).not.toContain(fakeSk);
    expect(latestLogContent).not.toContain("access_token=abc");
    expect(latestLogContent).toContain("EAA[REDACTED]");
    expect(latestLogContent).toContain("sk-[REDACTED]");
    expect(latestLogContent).toContain("access_token=[REDACTED]");

    // Verify `workspace/.runs/last-vp-chay.json` & `report_summary` integration
    const lastRunJson = JSON.parse(
      await fs.readFile(path.join(runsDir, "last-vp-chay.json"), "utf8")
    ) as {
      startedAt: string;
      finishedAt: string;
      exitCode: number;
      dryRun: boolean;
      logPath: string;
    };
    expect(lastRunJson.exitCode).toBe(0);
    expect(lastRunJson.dryRun).toBe(true);
    expect(lastRunJson.logPath).toBe(`workspace/logs/${latestLogName}`);

    const { handleReportSummary } = await import("../src/mcp/claude-brain-tools.js");
    const rep = await handleReportSummary(tmpRoot);
    expect(rep.runtime.lastVpChayRunAt).toBe(lastRunJson.finishedAt);
    expect(rep.runtime.lastVpChayRun?.exitCode).toBe(0);
  });

  // ==========================================================================
  // ĐẶT LỊCH VPS (Mục 5 — Mandatory Test 12): Read-only `vp doctor` Preflight Checks & Zero Token Leak
  // ==========================================================================
  it("40. [VPS Mục 5] validates read-only vp doctor: missing autonomy.json -> LỖI, timezone != UTC+07:00 -> CẢNH BÁO, < 3 competitors -> CẢNH BÁO, and zero secret token leakage", async () => {
    const { paths } = await setupCompiledTestBrand(tmpRoot, "derma-doctor-test");
    const { runVpDoctor } = await import("../src/onboarding/vp-doctor.js");

    // Seed valid `.mcp.json` in tmpRoot
    await fs.writeFile(
      path.join(tmpRoot, ".mcp.json"),
      JSON.stringify({
        mcpServers: {
          "vanphongai-mcp": { command: "npx", args: ["tsx", "src/mcp/server.ts"] }
        }
      }),
      "utf8"
    );

    const fakeMetaSecret = "EAAB_SUPER_SECRET_DOCTOR_META_TOKEN_99887766";
    const fakeTgSecret = "887766554:AAH_SUPER_SECRET_DOCTOR_TG_TOKEN_1122";
    const fakeAll1Key = "sk-all1-secret-bearer-doctor-55443322";

    await saveTwoTierConnections(tmpRoot, "derma-doctor-test", {
      global: {
        llmProvider: "CLAUDE_CODE",
        all1Browser: {
          endpointUrl: "http://127.0.0.1:47860/mcp",
          apiKey: fakeAll1Key
        },
        telegram: {
          enabled: true,
          botToken: fakeTgSecret,
          ownerChatId: "99887766"
        }
      },
      brand: {
        browserProfileId: "prof-chrome-live-01",
        browserProfileName: "Derma Chrome Live",
        targetPageUrl: "https://www.facebook.com/dermacalm",
        pageId: "123456",
        metaAdsReadOnly: {
          adAccountId: "act_55667788",
          accessToken: fakeMetaSecret
        }
      }
    });

    const mockFetch: typeof fetch = (async (inputUrl: string | URL | Request) => {
      const urlStr = String(inputUrl);
      if (urlStr.includes("47860/mcp")) {
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            result: {
              structuredContent: {
                profiles: [
                  {
                    id: "prof-chrome-live-01",
                    name: "Derma Chrome Live",
                    browserType: "chrome",
                    health: "live"
                  }
                ]
              }
            }
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      if (urlStr.includes("/me?fields=id")) {
        return new Response(JSON.stringify({ id: "sys_user_01" }), {
          status: 200,
          headers: { "content-type": "application/json" }
        });
      }
      if (urlStr.includes("/act_55667788?fields=currency")) {
        return new Response(JSON.stringify({ currency: "VND" }), {
          status: 200,
          headers: { "content-type": "application/json" }
        });
      }
      if (urlStr.includes("/getMe")) {
        return new Response(
          JSON.stringify({ ok: true, result: { id: 887766554, username: "vp_guard_bot" } }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      return new Response("Not found", { status: 404 });
    }) as unknown as typeof fetch;

    // Case A: `autonomy.json` DOES NOT EXIST yet + timezone UTC+00:00 (offset 0 != 420) + 0 competitors (< 3)
    const reportMissingAutonomy = await runVpDoctor({
      rootDir: tmpRoot,
      skipClaude: true,
      timezoneOffsetMinutes: 0,
      fetchFn: mockFetch
    });

    expect(reportMissingAutonomy.hasErrors).toBe(true);
    const rowAutMissing = reportMissingAutonomy.rows.find((r) => r.id === "4_BRAND_SSOT_AUTONOMY");
    expect(rowAutMissing?.status).toBe("LỖI");
    expect(rowAutMissing?.detail).toContain("autonomy.json");

    const rowTzWarn = reportMissingAutonomy.rows.find((r) => r.id === "3_TIMEZONE");
    expect(rowTzWarn?.status).toBe("CẢNH BÁO");

    const rowCompWarn = reportMissingAutonomy.rows.find((r) => r.id === "4B_COMPETITORS");
    expect(rowCompWarn?.status).toBe("CẢNH BÁO");
    expect(rowCompWarn?.detail).toContain("sẽ tự tìm ở lần chạy tới");

    // Zero secret token leakage in both happy & error paths!
    expect(reportMissingAutonomy.formattedTable).not.toContain(fakeMetaSecret);
    expect(reportMissingAutonomy.formattedTable).not.toContain(fakeTgSecret);
    expect(reportMissingAutonomy.formattedTable).not.toContain(fakeAll1Key);

    // Case B: Create `autonomy.json`, simulate Meta returning an error echoing the token back -> still scrubbed!
    await updateAutonomyByOwner(paths.brandRoot, "SETUP", {
      autoPublish: { enabled: true, maxPostsPerDay: 1 },
      autoAds: {
        enabled: true,
        dailyCapVnd: 100_000,
        totalCapVnd: 500_000,
        startDate: "2026-11-26",
        endDate: "2026-12-03"
      }
    });

    const reportHealthyWithWarnings = await runVpDoctor({
      rootDir: tmpRoot,
      skipClaude: true,
      timezoneOffsetMinutes: 0, // still UTC+00:00 -> CẢNH BÁO (not LỖI)
      fetchFn: mockFetch
    });
    expect(reportHealthyWithWarnings.hasErrors).toBe(false);
    expect(reportHealthyWithWarnings.errorCount).toBe(0);
    expect(reportHealthyWithWarnings.warningCount).toBeGreaterThanOrEqual(2);
    expect(reportHealthyWithWarnings.formattedTable).toContain("VND");
    expect(reportHealthyWithWarnings.formattedTable).not.toContain(fakeMetaSecret);
    expect(reportHealthyWithWarnings.formattedTable).not.toContain(fakeTgSecret);
    expect(reportHealthyWithWarnings.formattedTable).not.toContain(fakeAll1Key);

    // Even if upstream API echoes raw token in error message, doctor MUST scrub it
    const reportEchoError = await runVpDoctor({
      rootDir: tmpRoot,
      skipClaude: true,
      timezoneOffsetMinutes: 420,
      fetchFn: (async () =>
        new Response(
          JSON.stringify({
            error: { message: `Invalid OAuth token ${fakeMetaSecret} and ${fakeTgSecret}` }
          }),
          { status: 401, headers: { "content-type": "application/json" } }
        )) as unknown as typeof fetch
    });
    expect(reportEchoError.hasErrors).toBe(true);
    expect(reportEchoError.formattedTable).not.toContain(fakeMetaSecret);
    expect(reportEchoError.formattedTable).not.toContain(fakeTgSecret);
    expect(reportEchoError.formattedTable).not.toContain(fakeAll1Key);

    // Node >= 22.12.0 gate in vp doctor (aligned with Vitest 5 & package.json engines.node)
    const reportOldNode = await runVpDoctor({
      rootDir: tmpRoot,
      skipClaude: true,
      nodeVersion: "v22.11.0",
      timezoneOffsetMinutes: 420,
      fetchFn: mockFetch
    });
    const oldNodeRow = reportOldNode.rows.find((r) => r.id === "1_NODE_AND_MCP");
    expect(oldNodeRow?.status).toBe("LỖI");
    expect(oldNodeRow?.fix).toContain(">= 22.12.0");

    const reportMinNode = await runVpDoctor({
      rootDir: tmpRoot,
      skipClaude: true,
      nodeVersion: "v22.12.0",
      timezoneOffsetMinutes: 420,
      fetchFn: mockFetch
    });
    const minNodeRow = reportMinNode.rows.find((r) => r.id === "1_NODE_AND_MCP");
    expect(minNodeRow?.status).toBe("ĐẠT");
    expect(minNodeRow?.detail).toContain(">= 22.12.0");
  });

  // ==========================================================================
  // ĐẶT LỊCH VPS (Mục 6 — Mandatory Test 13): Static & Syntax Audit of `scripts/register-schedule.ps1`
  // ==========================================================================
  it("41. [VPS Mục 6] statically validates scripts/register-schedule.ps1 (LogonType Interactive, RunLevel Limited, StartWhenAvailable, IgnoreNew, no -Password, no RunLevel Highest) without registering real OS tasks", async () => {
    const repoRoot = process.cwd();
    const { spawnSync } = await import("node:child_process");

    const scriptPath = path.join(repoRoot, "scripts", "register-schedule.ps1");
    const rawPs1 = await fs.readFile(scriptPath, "utf8");

    // Mandatory Test 13 static checks
    expect(rawPs1).toContain("LogonType Interactive");
    expect(rawPs1).toContain("RunLevel Limited");
    expect(rawPs1).toContain("StartWhenAvailable");
    expect(rawPs1).toContain("IgnoreNew");
    expect(rawPs1).toContain("VanPhongAI-Office");
    expect(rawPs1).toContain("VanPhongAI-VpChay");
    expect(rawPs1).toContain("doctor --skip-claude");
    expect(rawPs1).toContain("Khi rời VPS hãy Disconnect Remote Desktop, KHÔNG Sign out");

    // Must NEVER store credentials or elevate to Highest
    expect(rawPs1).not.toMatch(/-Password\b/i);
    expect(rawPs1).not.toMatch(/RunLevel\s+Highest/i);
    expect(rawPs1).not.toMatch(/LogonType\s+(?:Password|S4U)/i);

    // Parse PowerShell AST cleanly without executing Task Scheduler cmdlets
    const astCheck = spawnSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-Command",
        `$tokens = $null; $errors = $null; [void][System.Management.Automation.Language.Parser]::ParseFile('${scriptPath.replace(/'/g, "''")}', [ref]$tokens, [ref]$errors); if ($errors.Count -gt 0) { $errors | ForEach-Object { Write-Error $_.ToString() }; exit 1 }`
      ],
      { encoding: "utf8" }
    );
    expect(astCheck.status).toBe(0);
  });
});
