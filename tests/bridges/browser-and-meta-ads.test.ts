import { describe, it, expect, beforeEach, afterEach } from "vitest";
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { parse as parseCsvSync } from "csv-parse/sync";
import { initBrandVault, setActiveBrand } from "../../src/brain/vault.js";
import { runBrandAutoRecon } from "../../src/onboarding/auto-recon.js";
import { compileBrandBrain } from "../../src/onboarding/brand-compiler.js";
import {
  All1BrowserClient,
  RedLineSecurityError
} from "../../src/bridges/all1-browser-client.js";
import {
  parseMetaAdsCsv,
  diagnoseBrandMetaAdsFromCsv,
  buildPausedCampaignDraftPayload
} from "../../src/bridges/meta-ads-connector.js";
import { readOwnerInbox } from "../../src/autopilot/owner-inbox.js";
import {
  computeDraftContentHash,
  getDraftByIdOrLatest,
  markDraftAsUnpublished,
  saveDraftToQueue,
  type DraftQueueItem
} from "../../src/autopilot/draft-queue-and-trust.js";
import { saveTwoTierConnections } from "../../src/office-server/connections-manager.js";
import {
  publishWebDraftViaBrowser,
  recheckUnconfirmedDraftRun
} from "../../src/office-server/live-web-composer.js";
import { runSpecialistAgentOnce } from "../../src/agents/specialist-runners.js";

function makeCleanDraft(brandSlug: string, draftId: string): DraftQueueItem {
  const caption = "2 tuần làm dịu vùng chữ T cho da dầu nhạy cảm với Serum 30ml giá 300.000 đồng.";
  const faq = "1. Không cồn khô. 2. Đổi trả trong 7 ngày.";
  const hash = computeDraftContentHash(caption, faq);
  return {
    draftId,
    brandSlug,
    agentId: "agent_03_content_matrix",
    dataMode: "REAL",
    directive: "Kiểm thử xuất bản trình duyệt chuẩn CLAUDE.md",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    publishMethod: "ALL1_BROWSER_NATIVE_UI_ONLY",
    status: "READY_FOR_BROWSER_PUBLISH",
    cellId: "MA-H1-A",
    originalCaption: caption,
    postCaption: caption,
    firstCommentFaq: faq,
    factCheckFlags: [],
    contentHash: hash,
    approvedContentHash: hash,
    crossReviewScore: 9.2,
    reviewerCritique: "Đạt chuẩn SSOT",
    gatePassed: true,
    gateFailureReasons: [],
    workflowBatchId: null,
    hookVariants: [],
    postUrl: null,
    rejectionReason: null,
    boundBrowserProfileName: "DermaCalm Official Page",
    boundTargetPageUrl: "https://www.facebook.com/dermacalm"
  };
}

describe("Tier 3 Native All1 Browser MCP Client & Meta Ads Connector", () => {
  let tempRoot: string;
  let brandRoot: string;
  let proposalsDir: string;
  let server: http.Server;
  let mcpUrl: string;
  let runScenarioMode:
    | "ok"
    | "checkpoint"
    | "cancelled_no_code"
    | "error_no_code"
    | "unknown_status"
    | "succeeded_missing_url"
    | "timeout_hang" = "ok";

  beforeEach(async () => {
    runScenarioMode = "ok";
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-tier3-test-"));
    const paths = await initBrandVault(tempRoot, "serum-acne");
    await setActiveBrand(tempRoot, "serum-acne");
    brandRoot = paths.brandRoot;
    proposalsDir = paths.proposalsDir;

    await fs.writeFile(
      path.join(paths.inputDir, "brief.md"),
      "# Thương hiệu: DermaCalm\nNgành: Mỹ phẩm serum dầu mụn\n- SKU: SRM-30 | Tên: Serum 30ml | Giá bán: 300000\n",
      "utf8"
    );
    const audit = await runBrandAutoRecon(brandRoot);
    await compileBrandBrain(brandRoot, audit, { brandSlug: "serum-acne" });

    // Local mock server replicating profiledeck-pure-rust /mcp Streamable HTTP JSON-RPC
    server = http.createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const ch of req) chunks.push(ch as Buffer);
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      const toolName = body.params?.name;
      const args = body.params?.arguments ?? {};

      res.setHeader("Content-Type", "application/json");

      if (toolName === "all1_list_profiles") {
        res.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id: body.id,
            result: {
              content: [
                {
                  type: "text",
                  text: JSON.stringify({
                    profiles: [
                      { id: "prof-firefox-1", name: "FF Page", browserType: "firefox", health: "live" },
                      { id: "prof-dead-1", name: "Broken Chrome", browserType: "chrome", health: "checkpoint_956" },
                      { id: "prof-unknown-health", name: "Unknown Chrome", browserType: "chrome", health: "unknown" },
                      { id: "prof-missing-health", name: "Missing Health", browserType: "chrome" },
                      { id: "prof-null-health", name: "Null Health", browserType: "chrome", health: null },
                      { id: "prof-missing-browser", name: "Missing BrowserType", health: "live" },
                      { id: "prof-null-browser", name: "Null BrowserType", browserType: null, health: "live" },
                      { id: "prof-chrome-main", name: "DermaCalm Official Page", browserType: "  Chrome ", health: " LIVE " }
                    ]
                  })
                }
              ],
              isError: false
            }
          })
        );
        return;
      }

      if (toolName === "all1_api_request") {
        if (args.path === "/api/v1/automation/media" && args.method === "POST") {
          if ("path" in (args.body ?? {})) {
            res.end(
              JSON.stringify({
                jsonrpc: "2.0",
                id: body.id,
                result: {
                  content: [{ type: "text", text: "Lỗi 403: Chỉ giao diện ứng dụng mới được phép đọc file từ đường dẫn cục bộ" }],
                  isError: true
                }
              })
            );
            return;
          }
          if (!args.body?.dataBase64) {
            res.end(
              JSON.stringify({
                jsonrpc: "2.0",
                id: body.id,
                result: {
                  content: [{ type: "text", text: "Lỗi 400: missing dataBase64" }],
                  isError: true
                }
              })
            );
            return;
          }
          res.end(
            JSON.stringify({
              jsonrpc: "2.0",
              id: body.id,
              result: {
                content: [{ type: "text", text: JSON.stringify({ id: "media-uuid-001", mimeType: "image/png", size: 8 }) }],
                isError: false
              }
            })
          );
          return;
        }

        if (args.path === "/api/v1/automation/scenarios/validate") {
          if (args.body?.input?.targetUrl === "https://evil.example.com") {
            res.end(
              JSON.stringify({
                jsonrpc: "2.0",
                id: body.id,
                result: {
                  content: [{ type: "text", text: "Lỗi 400: Đường dẫn đích phải thuộc facebook.com" }],
                  isError: true
                }
              })
            );
            return;
          }
          res.end(
            JSON.stringify({
              jsonrpc: "2.0",
              id: body.id,
              result: {
                content: [{ type: "text", text: JSON.stringify({ valid: true, scenario: "facebook-post" }) }],
                isError: false
              }
            })
          );
          return;
        }

        if (args.path === "/api/v1/automation/runs") {
          const runId = `run-${runScenarioMode}-01`;
          res.end(
            JSON.stringify({
              jsonrpc: "2.0",
              id: body.id,
              result: {
                content: [
                  {
                    type: "text",
                    text: JSON.stringify({
                      id: runId,
                      status: "running",
                      profiles: [
                        {
                          profileId: "prof-chrome-main",
                          status: "pending",
                          errorCode: null,
                          message: null,
                          postUrl: ""
                        }
                      ]
                    })
                  }
                ],
                isError: false
              }
            })
          );
          return;
        }
      }

      if (toolName === "all1_get_run") {
        if (runScenarioMode === "checkpoint" || args.runId === "run-checkpoint-01") {
          res.end(
            JSON.stringify({
              jsonrpc: "2.0",
              id: body.id,
              result: {
                content: [
                  {
                    type: "text",
                    text: JSON.stringify({
                      id: args.runId,
                      status: "completed",
                      profiles: [
                        {
                          profileId: "prof-chrome-main",
                          status: "failed",
                          errorCode: "checkpoint",
                          message: "Tài khoản đang bị khóa hoặc cần xác minh danh tính trên Facebook (checkpoint)",
                          postUrl: ""
                        }
                      ]
                    })
                  }
                ],
                isError: false
              }
            })
          );
          return;
        }

        if (runScenarioMode === "cancelled_no_code") {
          res.end(
            JSON.stringify({
              jsonrpc: "2.0",
              id: body.id,
              result: {
                content: [
                  {
                    type: "text",
                    text: JSON.stringify({
                      id: args.runId,
                      status: "cancelled",
                      profiles: [
                        {
                          profileId: "prof-chrome-main",
                          status: "cancelled",
                          errorCode: null,
                          message: null,
                          postUrl: null
                        }
                      ]
                    })
                  }
                ],
                isError: false
              }
            })
          );
          return;
        }

        if (runScenarioMode === "error_no_code") {
          res.end(
            JSON.stringify({
              jsonrpc: "2.0",
              id: body.id,
              result: {
                content: [
                  {
                    type: "text",
                    text: JSON.stringify({
                      id: args.runId,
                      status: "error",
                      profiles: [
                        {
                          profileId: "prof-chrome-main",
                          status: "error",
                          errorCode: null,
                          message: null,
                          postUrl: null
                        }
                      ]
                    })
                  }
                ],
                isError: false
              }
            })
          );
          return;
        }

        if (runScenarioMode === "unknown_status") {
          res.end(
            JSON.stringify({
              jsonrpc: "2.0",
              id: body.id,
              result: {
                content: [
                  {
                    type: "text",
                    text: JSON.stringify({
                      id: args.runId,
                      status: "mystery_state"
                    })
                  }
                ],
                isError: false
              }
            })
          );
          return;
        }

        if (runScenarioMode === "succeeded_missing_url") {
          res.end(
            JSON.stringify({
              jsonrpc: "2.0",
              id: body.id,
              result: {
                content: [
                  {
                    type: "text",
                    text: JSON.stringify({
                      id: args.runId,
                      status: "succeeded",
                      profiles: [
                        {
                          profileId: "prof-chrome-main",
                          status: "succeeded",
                          errorCode: null,
                          message: null,
                          postUrl: ""
                        }
                      ]
                    })
                  }
                ],
                isError: false
              }
            })
          );
          return;
        }

        if (runScenarioMode === "timeout_hang") {
          res.end(
            JSON.stringify({
              jsonrpc: "2.0",
              id: body.id,
              result: {
                content: [
                  {
                    type: "text",
                    text: JSON.stringify({
                      id: args.runId,
                      status: "running",
                      profiles: [
                        {
                          profileId: "prof-chrome-main",
                          status: "running",
                          errorCode: null,
                          message: null,
                          postUrl: ""
                        }
                      ]
                    })
                  }
                ],
                isError: false
              }
            })
          );
          return;
        }

        res.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id: body.id,
            result: {
              content: [
                {
                  type: "text",
                  text: JSON.stringify({
                    id: args.runId ?? "run-ok-01",
                    status: "completed",
                    profiles: [
                      {
                        profileId: "prof-chrome-main",
                        status: "done",
                        errorCode: null,
                        message: null,
                        postUrl: "https://www.facebook.com/dermacalm/posts/99887766"
                      }
                    ]
                  })
                }
              ],
              isError: false
            }
          })
        );
        return;
      }

      res.statusCode = 404;
      res.end(JSON.stringify({ error: "unknown tool" }));
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const addr = server.address();
    const port = typeof addr === "object" && addr ? addr.port : 47860;
    mcpUrl = `http://127.0.0.1:${port}/mcp`;

    await saveTwoTierConnections(tempRoot, "serum-acne", {
      global: {
        all1Browser: {
          endpointUrl: mcpUrl,
          apiKey: "test-key"
        }
      },
      brand: {
        browserProfileId: "prof-chrome-main",
        browserProfileName: "DermaCalm Official Page",
        targetPageUrl: "https://www.facebook.com/dermacalm"
      }
    });
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await fs.rm(tempRoot, { recursive: true, force: true });
  });

  it("1. strictly filters profiles to browserType='chrome' AND health='live' (rejecting health='unknown', missing health, and missing browserType)", async () => {
    const client = new All1BrowserClient({ endpointUrl: mcpUrl, apiKey: "test-key", pollIntervalMs: 15 });
    const eligible = await client.listEligiblePageProfiles("He_Thong_Fanpage");

    // Out of 8 mock profiles (firefox, checkpoint_956, unknown, missing health, null health, missing browserType, null browserType, Chrome+LIVE), ONLY Chrome+LIVE passes!
    expect(eligible).toHaveLength(1);
    expect(eligible[0]).toEqual({
      id: "prof-chrome-main",
      name: "DermaCalm Official Page",
      browserType: "chrome",
      health: "live"
    });

    const sampleImgPath = path.join(tempRoot, "banner.png");
    await fs.writeFile(sampleImgPath, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));

    // Unapproved publish must throw RedLineSecurityError
    await expect(
      client.publishApprovedPagePost(brandRoot, {
        humanApproved: false,
        profileId: "prof-chrome-main",
        targetUrl: "https://www.facebook.com/dermacalm",
        cellId: "MA-H1-A",
        content: "2 tuần làm dịu vùng chữ T cho da dầu nhạy cảm.",
        imagePaths: [sampleImgPath],
        firstCommentFaq: "1. Không cồn khô. 2. Đổi trả trong 7 ngày."
      })
    ).rejects.toThrow(RedLineSecurityError);

    // MCP result.isError === true surfaces clean tool error
    await expect(
      client.publishApprovedPagePost(brandRoot, {
        humanApproved: true,
        profileId: "prof-chrome-main",
        targetUrl: "https://evil.example.com",
        cellId: "MA-H1-ERR",
        content: "2 tuần làm dịu vùng chữ T cho da dầu nhạy cảm.",
        imagePaths: [],
        firstCommentFaq: ""
      })
    ).rejects.toThrow(/All1 Browser MCP tool error.*facebook\.com/);

    // Approved publish succeeds when terminal status is completed/done AND postUrl is present
    const pub = await client.publishApprovedPagePost(brandRoot, {
      humanApproved: true,
      profileId: "prof-chrome-main",
      targetUrl: "https://www.facebook.com/dermacalm",
      cellId: "MA-H1-A",
      content: "2 tuần làm dịu vùng chữ T cho da dầu nhạy cảm.",
      imagePaths: [sampleImgPath],
      firstCommentFaq: "1. Không cồn khô. 2. Đổi trả trong 7 ngày."
    });
    expect(pub.status).toBe("PUBLISHED");
    expect(pub.runId).toBe("run-ok-01");
    expect(pub.postUrl).toBe("https://www.facebook.com/dermacalm/posts/99887766");

    // Simulate Facebook security checkpoint -> immediate deterministic halt with real runId
    runScenarioMode = "checkpoint";
    const chk = await client.publishApprovedPagePost(brandRoot, {
      humanApproved: true,
      profileId: "prof-chrome-main",
      targetUrl: "https://www.facebook.com/dermacalm",
      cellId: "MA-H1-B",
      content: "Nhật ký 14 ngày tối giản chu trình chăm da.",
      imagePaths: [],
      firstCommentFaq: "FAQ chính hãng"
    });
    expect(chk.status).toBe("HALTED_SECURITY_CHECKPOINT");
    expect(chk.runId).toBe("run-checkpoint-01");
  });

  it("2. throws on cancelled, error, or unknown terminal run status even without errorCode, and never marks draft PUBLISHED_ON_BROWSER", async () => {
    await saveDraftToQueue(brandRoot, makeCleanDraft("serum-acne", "draft-cancel-test"));

    // Case A: cancelled without errorCode
    runScenarioMode = "cancelled_no_code";
    await expect(
      publishWebDraftViaBrowser(tempRoot, "serum-acne", {
        draftId: "draft-cancel-test",
        browserPollIntervalMsOverride: 15
      })
    ).rejects.toThrow(/runStatus="cancelled"/);

    const afterCancel = await getDraftByIdOrLatest(brandRoot, "draft-cancel-test");
    expect(afterCancel!.status).not.toBe("PUBLISHED_ON_BROWSER");
    expect(afterCancel!.status).toBe("READY_FOR_BROWSER_PUBLISH");

    // Case B: error without errorCode
    runScenarioMode = "error_no_code";
    await expect(
      publishWebDraftViaBrowser(tempRoot, "serum-acne", {
        draftId: "draft-cancel-test",
        browserPollIntervalMsOverride: 15
      })
    ).rejects.toThrow(/runStatus="error"/);

    const afterError = await getDraftByIdOrLatest(brandRoot, "draft-cancel-test");
    expect(afterError!.status).not.toBe("PUBLISHED_ON_BROWSER");
    expect(afterError!.status).toBe("READY_FOR_BROWSER_PUBLISH");

    // Case C: unrecognized status
    runScenarioMode = "unknown_status";
    await expect(
      publishWebDraftViaBrowser(tempRoot, "serum-acne", {
        draftId: "draft-cancel-test",
        browserPollIntervalMsOverride: 15
      })
    ).rejects.toThrow(/runStatus="mystery_state"/);
  });

  it("3. returns PUBLISHED_UNCONFIRMED and escalates to Owner Inbox when run succeeds without postUrl", async () => {
    await saveDraftToQueue(brandRoot, makeCleanDraft("serum-acne", "draft-no-url"));
    runScenarioMode = "succeeded_missing_url";

    const res = await publishWebDraftViaBrowser(tempRoot, "serum-acne", {
      draftId: "draft-no-url",
      browserPollIntervalMsOverride: 15
    });

    expect(res.publishResult.status).toBe("PUBLISHED_UNCONFIRMED");
    expect(res.publishResult.postUrl).toBeNull();
    expect(res.draft.status).toBe("PUBLISHED_UNCONFIRMED");

    const inbox = await readOwnerInbox(brandRoot);
    expect(inbox.escalations.length).toBeGreaterThanOrEqual(1);
    expect(inbox.escalations[0]!.type).toBe("BROWSER_PUBLISH_UNCONFIRMED");
    expect(inbox.escalations[0]!.title).toContain("thiếu postUrl");
  });

  it("4. moves timed-out run to RUN_STILL_IN_PROGRESS / PUBLISHING_UNCONFIRMED, blocks re-publishing, and unlocks via 'Kiểm tra lại' or 'Đánh dấu chưa đăng'", async () => {
    await saveDraftToQueue(brandRoot, makeCleanDraft("serum-acne", "draft-timeout-lock"));
    runScenarioMode = "timeout_hang";

    const timedOut = await publishWebDraftViaBrowser(tempRoot, "serum-acne", {
      draftId: "draft-timeout-lock",
      browserPollIntervalMsOverride: 15,
      browserMaxWaitMsOverride: 60
    });

    expect(timedOut.publishResult.status).toBe("RUN_STILL_IN_PROGRESS");
    expect(timedOut.publishResult.runId).toBe("run-timeout_hang-01");
    expect(timedOut.draft.status).toBe("PUBLISHING_UNCONFIRMED");
    expect(timedOut.draft.lastPublishRunId).toBe("run-timeout_hang-01");

    // Calling publish again while PUBLISHING_UNCONFIRMED MUST be rejected by publish lock!
    await expect(
      publishWebDraftViaBrowser(tempRoot, "serum-acne", {
        draftId: "draft-timeout-lock",
        browserPollIntervalMsOverride: 15
      })
    ).rejects.toThrow(/PUBLISHING_UNCONFIRMED_LOCKED/);

    // Path A: Owner clicks "Kiểm tra lại" (calls all1_get_run by runId) after run finishes on All1
    runScenarioMode = "ok";
    const rechecked = await recheckUnconfirmedDraftRun(tempRoot, "serum-acne", {
      draftId: "draft-timeout-lock"
    });
    expect(rechecked.publishResult?.status).toBe("PUBLISHED");
    expect(rechecked.draft.status).toBe("PUBLISHED_ON_BROWSER");
    expect(rechecked.draft.postUrl).toBe("https://www.facebook.com/dermacalm/posts/99887766");

    // Path B: On another timed-out draft, Owner verifies Fanpage manually and clicks "Đánh dấu chưa đăng" -> re-opens for publish
    const secondDraft = makeCleanDraft("serum-acne", "draft-timeout-manual-reset");
    secondDraft.postCaption =
      "Chu trình tối giản 2 bước ban đêm với Serum 30ml niêm yết 300.000 đồng cho da nhạy cảm.";
    secondDraft.contentHash = computeDraftContentHash(
      secondDraft.postCaption,
      secondDraft.firstCommentFaq
    );
    secondDraft.approvedContentHash = secondDraft.contentHash;
    await saveDraftToQueue(brandRoot, secondDraft);

    runScenarioMode = "timeout_hang";
    const secondTimeout = await publishWebDraftViaBrowser(tempRoot, "serum-acne", {
      draftId: "draft-timeout-manual-reset",
      browserPollIntervalMsOverride: 15,
      browserMaxWaitMsOverride: 60
    });
    expect(secondTimeout.draft.status).toBe("PUBLISHING_UNCONFIRMED");

    const unlocked = await markDraftAsUnpublished(brandRoot, "draft-timeout-manual-reset");
    expect(unlocked.status).toBe("READY_FOR_BROWSER_PUBLISH");
    expect(unlocked.lastPublishRunId).toBeNull();
  });

  it("5. forces origin='AGENT' on memoryProposals passed to runSpecialistAgentOnce even when caller supplies origin='OWNER'", async () => {
    await runSpecialistAgentOnce(tempRoot, "serum-acne", "agent_01_brand_architect", {
      dataMode: "REAL",
      memoryProposals: [
        {
          proposalId: "prop-spoofed-owner",
          origin: "OWNER",
          type: "business",
          title: "Thử giả mạo origin OWNER qua input runner",
          description: "Phải bị ép cứng về AGENT",
          body: "Nội dung truyền qua memoryProposals của specialist-runners.",
          source: "owner",
          evidence: "OWNER_STATED"
        }
      ]
    });

    const savedRaw = await fs.readFile(
      path.join(proposalsDir, "prop-spoofed-owner.json"),
      "utf8"
    );
    const saved = JSON.parse(savedRaw) as { origin: string; status: string; blockReason?: string };
    expect(saved.origin).toBe("AGENT");
    // And because origin was forced to AGENT while claiming source='owner'/OWNER_STATED, curateMemory blocked it!
    expect(saved.status).toBe("BLOCKED");
    expect(saved.blockReason).toContain("OWNER_CLAIM_FORBIDDEN");
  });

  it("6. parses Vietnamese Meta Ads CSV, updates winning-priors.json, and hard-locks draft campaigns to PAUSED", async () => {
    const vnCsv = [
      "\uFEFFTên quảng cáo,Số tiền đã chi tiêu (VND),Lượt hiển thị,Số lần nhấp liên kết ra bên ngoài,Lượt phát video trong tối thiểu 3 giây,Kết quả,Khách hàng tiềm năng đạt chuẩn,Tần suất,Số ngày chạy",
      '"[MA-H1-A] Hook Contrarian Chi Phí","540.000","25.000","480","9.200","8","6","1,5","15"',
      '"[MA-H2-C] Hook Hỏi Chung Chung","450.000","12.000","45","1.400","0","0","1,8","10"'
    ].join("\n");

    const rows = parseMetaAdsCsv(vnCsv, { dailySetBudget: 400_000, activeAdsInSet: 2 });
    expect(rows).toHaveLength(2);
    expect(rows[0]!.cellId).toBe("MA-H1-A");
    expect(rows[0]!.spend).toBe(540_000);
    expect(rows[0]!.frequency).toBeCloseTo(1.5, 2);

    const diag = await diagnoseBrandMetaAdsFromCsv(brandRoot, vnCsv, {
      tcplOverride: 100_000,
      dailySetBudget: 400_000,
      activeAdsInSet: 2
    });
    expect(diag.decisions.find((d) => d.cellId === "MA-H1-A")?.action).toBe("GRADUATE_TO_SCALING_CBO");
    expect(diag.decisions.find((d) => d.cellId === "MA-H2-C")?.action).toBe("ABANDON_CONCEPT");

    // Hard-lock PAUSED status on Meta Ads draft creation
    expect(() =>
      buildPausedCampaignDraftPayload({
        campaignName: "Test Campaign",
        dailyBudgetVnd: 300_000,
        existingPostId: "99887766",
        requestedStatus: "ACTIVE" as "PAUSED"
      })
    ).toThrow(RedLineSecurityError);

    const safeDraft = buildPausedCampaignDraftPayload({
      campaignName: "Test Campaign Safe",
      dailyBudgetVnd: 300_000,
      existingPostId: "99887766"
    });
    expect(safeDraft.campaign.status).toBe("PAUSED");
    expect(safeDraft.adSet.status).toBe("PAUSED");
    expect(safeDraft.ad.status).toBe("PAUSED");
  });

  it("7. handles Meta CSV BOM, leading/trailing U+00A0, Vietnamese number 1.234.567, and blocks __proto__/constructor prototype replacement", () => {
    const csvWithBomNbspAndProto = [
      "\uFEFF__proto__,constructor,\u00A0Tên quảng cáo\u00A0,Số tiền đã chi tiêu (VND),Lượt hiển thị,Số lần nhấp liên kết ra bên ngoài,Kết quả",
      '"{""polluted"":true}",evil_ctor,\u00A0[MA-H1-B] Hook NBSP Unquoted\u00A0,"\u00A01.234.567\u00A0",\u00A025.000\u00A0,"\u00A0320\u00A0",\u00A012\u00A0',
      'polluted_str,evil_ctor_2,"\u00A0[MA-H3-D] Hook NBSP Quoted\u00A0",1.234.567,10.500,150,4'
    ].join("\n");

    const rawRecords = parseCsvSync(csvWithBomNbspAndProto.replace(/^\uFEFF/, ""), {
      columns: true,
      skip_empty_lines: true,
      trim: true
    }) as Array<Record<string, string>>;

    expect(rawRecords).toHaveLength(2);
    for (const rec of rawRecords) {
      expect(Object.getPrototypeOf(rec)).toBe(Object.prototype);
      expect(Object.prototype.hasOwnProperty.call(rec, "__proto__")).toBe(true);
      expect(Object.prototype.hasOwnProperty.call(rec, "constructor")).toBe(true);
    }
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();

    const rows = parseMetaAdsCsv(csvWithBomNbspAndProto, {
      dailySetBudget: 500_000,
      activeAdsInSet: 2
    });
    expect(rows).toHaveLength(2);
    expect(Object.getPrototypeOf(rows[0]!)).toBe(Object.prototype);
    expect(rows[0]!.constructor).toBe(Object);
    expect(rows[0]!.adName).toBe("[MA-H1-B] Hook NBSP Unquoted");
    expect(rows[0]!.cellId).toBe("MA-H1-B");
    expect(rows[0]!.spend).toBe(1_234_567);
    expect(rows[0]!.impressions).toBe(25_000);
    expect(rows[0]!.outboundClicks).toBe(320);
    expect(rows[0]!.leads).toBe(12);

    expect(rows[1]!.adName).toBe("[MA-H3-D] Hook NBSP Quoted");
    expect(rows[1]!.cellId).toBe("MA-H3-D");
    expect(rows[1]!.spend).toBe(1_234_567);
    expect(rows[1]!.impressions).toBe(10_500);
    expect(rows[1]!.outboundClicks).toBe(150);
    expect(rows[1]!.leads).toBe(4);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});
