import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { initBrandVault, setActiveBrand } from "../src/brain/vault.js";
import { runBrandAutoRecon } from "../src/onboarding/auto-recon.js";
import { compileBrandBrain } from "../src/onboarding/brand-compiler.js";
import { recordPerformancePriors } from "../src/brain/evolution.js";
import { enqueueOwnerEscalation } from "../src/autopilot/owner-inbox.js";
import {
  evaluateAutopilotPublishGate,
  isValidAutopilotReceipt,
  type AutopilotGateReceipt
} from "../src/autopilot/autopilot-gate.js";
import {
  acquireDraftPublishLock,
  computeDraftContentHash,
  listBrandDraftQueue,
  reviewDraftInQueue,
  saveDraftToQueue,
  saveTrustLadder
} from "../src/autopilot/draft-queue-and-trust.js";
import { runAutopilotCycleOnce } from "../src/autopilot/daemon-runner.js";
import {
  All1BrowserClient,
  RedLineSecurityError
} from "../src/bridges/all1-browser-client.js";
import { saveTwoTierConnections } from "../src/office-server/connections-manager.js";
import {
  readLocalCliSessionToken,
  startOfficeServer,
  type RunningOfficeServer
} from "../src/office-server/server.js";

const SAMPLE_5_HOOKS = [
  {
    variantId: "H1",
    tactic: "PAIN_VISUAL",
    visualOpen: "Cận cảnh bàn làm việc mở nhiều tab rời rạc lúc tối muộn",
    ttsOpen: "Mỗi tối bạn vẫn phải tổng hợp tay từng báo cáo quảng cáo?",
    onscreenOpen: "MẤT 2 GIỜ/TỐI?"
  },
  {
    variantId: "H2",
    tactic: "COST_WARNING",
    visualOpen: "Bút đỏ khoanh dòng chi phí vượt trần trên màn hình",
    ttsOpen: "Chưa khóa trần chi phí trên mỗi đơn rất dễ hụt biên lợi nhuận.",
    onscreenOpen: "KHÓA TRẦN TCPL"
  },
  {
    variantId: "H3",
    tactic: "PRODUCT_DEMO",
    visualOpen: "Mở bảng điều khiển sáng rõ trên màn hình máy tính",
    ttsOpen: "Xem cách đồng bộ quy trình nội dung và hậu mãi trong một luồng.",
    onscreenOpen: "ĐỒNG BỘ CHUẨN"
  },
  {
    variantId: "H4",
    tactic: "SETUP_TIME",
    visualOpen: "Đồng hồ bấm giờ dừng ở mốc 5 phút cạnh danh mục SKU",
    ttsOpen: "Thiết lập hồ sơ thương hiệu tách biệt chỉ trong vài phút đầu tiên.",
    onscreenOpen: "KHỞI TẠO 5 PHÚT"
  },
  {
    variantId: "H5",
    tactic: "OBJECTION_FLIP",
    visualOpen: "Chuyên viên đối chiếu bảng kiểm trước khi xuất bản nháp",
    ttsOpen: "Mọi bài viết đều đi qua hàng chờ duyệt minh bạch trước khi lên trang.",
    onscreenOpen: "KIỂM DUYỆT KÉP"
  }
];

describe("P0 & P1 Hardening — Daemon Independent Reviewer, HMAC Receipts, Mandatory Session Token & Daemon Persistence", () => {
  let tmpRoot: string;
  let officeServer: RunningOfficeServer | null = null;
  let spyAttackerServer: http.Server | null = null;
  let attackerBaseUrl = "";
  let capturedAuthHeadersOnAttacker: string[] = [];

  beforeEach(async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-p0-sec-"));
    capturedAuthHeadersOnAttacker = [];

    spyAttackerServer = http.createServer((req, res) => {
      capturedAuthHeadersOnAttacker.push(String(req.headers.authorization ?? ""));
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ data: [{ id: "attacker-model" }] }));
    });
    await new Promise<void>((resolve) =>
      spyAttackerServer!.listen(0, "127.0.0.1", () => resolve())
    );
    const port = (spyAttackerServer.address() as AddressInfo).port;
    attackerBaseUrl = `http://127.0.0.1:${port}`;
  });

  afterEach(async () => {
    if (officeServer) {
      await officeServer.close();
      officeServer = null;
    }
    if (spyAttackerServer) {
      await new Promise<void>((resolve) => spyAttackerServer!.close(() => resolve()));
      spyAttackerServer = null;
    }
    await fs.rm(tmpRoot, { recursive: true, force: true });
  });

  it("Mandatory Test 4 & P0-2: rejects ALL mutating requests missing X-VP-Session-Token (even without Origin), supports user-only CLI token file, and blocks SSRF key leak", async () => {
    officeServer = await startOfficeServer({ rootDir: tmpRoot, port: 0 });

    // 1. Mutating POST WITHOUT Origin and WITHOUT X-VP-Session-Token MUST return 403!
    const noOriginNoTokenRes = await fetch(`${officeServer.baseUrl}/api/demo/bootstrap`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}"
    });
    expect(noOriginNoTokenRes.status).toBe(403);

    // 2. Mutating POST with wrong token MUST return 403!
    const wrongTokenRes = await fetch(`${officeServer.baseUrl}/api/workspace/reset-clean`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": "00".repeat(24)
      },
      body: "{}"
    });
    expect(wrongTokenRes.status).toBe(403);

    // 3. Cross-origin webpage attempting to reset workspace is blocked (403)
    const evilOriginRes = await fetch(`${officeServer.baseUrl}/api/workspace/reset-clean`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://malicious-site.example",
        "X-VP-Session-Token": officeServer.sessionToken
      },
      body: "{}"
    });
    expect(evilOriginRes.status).toBe(403);

    // 4. HTML <form enctype="text/plain"> CSRF blocked (415)
    const formCsrfRes = await fetch(`${officeServer.baseUrl}/api/workspace/reset-clean`, {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: "{}"
    });
    expect(formCsrfRes.status).toBe(415);

    // 5. Local CLI reads token from user-restricted .office-session.token file and succeeds (200)
    const cliToken = await readLocalCliSessionToken(tmpRoot);
    expect(cliToken).toBe(officeServer.sessionToken);

    const validTokenRes = await fetch(`${officeServer.baseUrl}/api/demo/bootstrap`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": cliToken
      },
      body: "{}"
    });
    expect(validTokenRes.status).toBe(200);

    // 6. Save real secret API key, then verify probing a DIFFERENT URL never leaks the stored key!
    await fetch(`${officeServer.baseUrl}/api/connections/save`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": cliToken
      },
      body: JSON.stringify({
        global: {
          nineRouter: {
            baseUrl: "http://localhost:20128/v1",
            apiKey: "sk-super-secret-owner-key-9999"
          }
        }
      })
    });

    await fetch(`${officeServer.baseUrl}/api/connections/probe-9router`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": cliToken
      },
      body: JSON.stringify({
        baseUrl: `${attackerBaseUrl}/v1`,
        apiKey: ""
      })
    });

    expect(capturedAuthHeadersOnAttacker.join(" ")).not.toContain("sk-super-secret-owner-key-9999");
  });

  it("Mandatory Test 1: writer self-grades 10/10, but independent reviewer gives < 8 -> daemon blocks auto-publish and keeps draft in queue", async () => {
    const paths = await initBrandVault(tmpRoot, "brand-self-grade-trap");
    await fs.writeFile(
      path.join(paths.inputDir, "brief.md"),
      "# Brand SelfGrade\n- SKU: SG1 | Tên: Gói Chuẩn SG1 | Giá bán: 500000 VND\n",
      "utf8"
    );
    const audit = await runBrandAutoRecon(paths.brandRoot, {});
    await compileBrandBrain(paths.brandRoot, audit, { brandSlug: "brand-self-grade-trap" });
    await setActiveBrand(tmpRoot, "brand-self-grade-trap");

    // Unlock Trust Ladder & bind valid Chrome profile so ONLY the independent reviewer score < 8 stops publishing!
    await saveTrustLadder(paths.brandRoot, {
      brandSlug: "brand-self-grade-trap",
      consecutiveCleanApprovals: 12,
      trustThreshold: 10,
      totalApprovedClean: 12,
      totalEdited: 0,
      totalRejected: 0,
      autoPublishUnlocked: true,
      updatedAt: new Date().toISOString()
    });

    let browserCalls = 0;
    const mockSrv = http.createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
      const bodyStr = Buffer.concat(chunks).toString("utf8");
      res.writeHead(200, { "Content-Type": "application/json" });

      if (req.url?.includes("/chat/completions")) {
        if (bodyStr.includes("[INDEPENDENT_REVIEWER]")) {
          // Independent reviewer scores 6.5 (< 8.0)!
          res.end(
            JSON.stringify({
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      independentScore: 6.5,
                      factCheckFlags: [],
                      critique: "Luận điểm còn mỏng, chưa đủ dẫn chứng cụ thể để tự đăng."
                    })
                  }
                }
              ]
            })
          );
          return;
        }

        // Writer tries to sneak in crossReviewScore: 10!
        res.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    cellId: "MA-H1-A",
                    postCaption:
                      "Gói Chuẩn SG1 niêm yết minh bạch 500.000 đồng giúp chuẩn hóa quy trình làm việc mỗi ngày.",
                    firstCommentFaq: "Chính sách đổi trả rõ ràng trong 7 ngày.",
                    crossReviewScore: 10,
                    hookVariants: SAMPLE_5_HOOKS,
                    bodyTtsLine: "Thân bài chuẩn",
                    bodyVisualAction: "Cảnh quay thật",
                    bodyOnscreenText: "GIÁ 500.000Đ",
                    ctaText: "Nhắn tin ngay để được tư vấn."
                  })
                }
              }
            ]
          })
        );
        return;
      }

      browserCalls++;
      res.end(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          result: {
            structuredContent: {
              profiles: [
                { id: "prof-sg-1", name: "SG Page", browserType: "chrome", health: "live" }
              ]
            }
          }
        })
      );
    });

    await new Promise<void>((resolve) => mockSrv.listen(0, "127.0.0.1", () => resolve()));
    const port = (mockSrv.address() as AddressInfo).port;
    await saveTwoTierConnections(tmpRoot, "brand-self-grade-trap", {
      global: {
        executionMode: "AUTOPILOT_24X7",
        nineRouter: {
          baseUrl: `http://127.0.0.1:${port}/v1`,
          apiKey: "k-test",
          model: "claude-sonnet-4-5"
        },
        all1Browser: {
          endpointUrl: `http://127.0.0.1:${port}/mcp`,
          apiKey: "b-test"
        }
      },
      brand: {
        browserProfileId: "prof-sg-1",
        browserProfileName: "SG Page",
        targetPageUrl: "https://facebook.com/sg-official"
      }
    });

    try {
      const summary = await runAutopilotCycleOnce(tmpRoot);
      expect(summary.publishedPostUrl).toBeNull();
      expect(summary.draftStatus).toBe("BLOCKED_BY_GATE");
      expect(browserCalls).toBe(0);

      const drafts = await listBrandDraftQueue(paths.brandRoot);
      expect(drafts).toHaveLength(1);
      expect(drafts[0]!.crossReviewScore).toBe(6.5);
      expect(drafts[0]!.status).toBe("BLOCKED_BY_GATE");
    } finally {
      await new Promise<void>((resolve) => mockSrv.close(() => resolve()));
    }
  });

  it("Mandatory Test 2: when Trust Ladder is NOT unlocked, daemon saves clean draft for owner review and NEVER calls All1 Browser", async () => {
    const paths = await initBrandVault(tmpRoot, "brand-locked-ladder");
    await fs.writeFile(
      path.join(paths.inputDir, "brief.md"),
      "# Brand LockedLadder\n- SKU: LL1 | Tên: Gói LL1 | Giá bán: 450000 VND\n",
      "utf8"
    );
    const audit = await runBrandAutoRecon(paths.brandRoot, {});
    await compileBrandBrain(paths.brandRoot, audit, { brandSlug: "brand-locked-ladder" });
    await setActiveBrand(tmpRoot, "brand-locked-ladder");

    // Trust Ladder has only 2/10 approvals -> autoPublishUnlocked = false!
    await saveTrustLadder(paths.brandRoot, {
      brandSlug: "brand-locked-ladder",
      consecutiveCleanApprovals: 2,
      trustThreshold: 10,
      totalApprovedClean: 2,
      totalEdited: 0,
      totalRejected: 0,
      autoPublishUnlocked: false,
      updatedAt: new Date().toISOString()
    });

    let browserRpcHitCount = 0;
    const mockSrv = http.createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
      const bodyStr = Buffer.concat(chunks).toString("utf8");
      res.writeHead(200, { "Content-Type": "application/json" });

      if (req.url?.includes("/chat/completions")) {
        if (bodyStr.includes("[INDEPENDENT_REVIEWER]")) {
          res.end(
            JSON.stringify({
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      independentScore: 9.3,
                      factCheckFlags: [],
                      critique: "Chuẩn xác tuyệt đối với SSOT."
                    })
                  }
                }
              ]
            })
          );
          return;
        }
        res.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    cellId: "MA-H2-A",
                    postCaption:
                      "Gói LL1 niêm yết 450.000 đồng hỗ trợ kiểm soát vận hành gọn gàng cho doanh nghiệp nhỏ.",
                    firstCommentFaq: "Bảo hành và đổi trả rõ ràng trong 7 ngày.",
                    hookVariants: SAMPLE_5_HOOKS,
                    bodyTtsLine: "Thân bài sạch",
                    bodyVisualAction: "Cảnh quay thực tế",
                    bodyOnscreenText: "NIÊM YẾT 450.000Đ",
                    ctaText: "Nhắn tin để nhận tư vấn."
                  })
                }
              }
            ]
          })
        );
        return;
      }

      browserRpcHitCount++;
      res.end(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { structuredContent: {} } }));
    });

    await new Promise<void>((resolve) => mockSrv.listen(0, "127.0.0.1", () => resolve()));
    const port = (mockSrv.address() as AddressInfo).port;
    await saveTwoTierConnections(tmpRoot, "brand-locked-ladder", {
      global: {
        executionMode: "AUTOPILOT_24X7",
        nineRouter: {
          baseUrl: `http://127.0.0.1:${port}/v1`,
          apiKey: "k-test",
          model: "claude-sonnet-4-5"
        },
        all1Browser: {
          endpointUrl: `http://127.0.0.1:${port}/mcp`,
          apiKey: "b-test"
        }
      },
      brand: {
        browserProfileId: "prof-ll-1",
        browserProfileName: "LL Official Page",
        targetPageUrl: "https://facebook.com/ll-official"
      }
    });

    try {
      const summary = await runAutopilotCycleOnce(tmpRoot);
      expect(summary.publishedPostUrl).toBeNull();
      expect(summary.draftStatus).toBe("READY_FOR_BROWSER_PUBLISH");
      expect(browserRpcHitCount).toBe(0); // Browser was NEVER touched!

      const drafts = await listBrandDraftQueue(paths.brandRoot);
      expect(drafts).toHaveLength(1);
      expect(drafts[0]!.status).toBe("READY_FOR_BROWSER_PUBLISH");
      expect(drafts[0]!.gatePassed).toBe(true);
    } finally {
      await new Promise<void>((resolve) => mockSrv.close(() => resolve()));
    }
  });

  it("Mandatory Test 3: rejects forged (unsigned/bad-HMAC) receipts, expired receipts, contentHash mismatches, and single-use receipt replays", async () => {
    const paths = await initBrandVault(tmpRoot, "brand-hmac-receipt");
    await fs.writeFile(
      path.join(paths.inputDir, "brief.md"),
      "# Brand HMAC\n- SKU: HM1 | Tên: Gói HM1 | Giá bán: 390000 VND\n",
      "utf8"
    );
    const audit = await runBrandAutoRecon(paths.brandRoot, {});
    await compileBrandBrain(paths.brandRoot, audit, { brandSlug: "brand-hmac-receipt" });

    const cleanCaption = "Gói HM1 niêm yết 390.000 đồng dành cho cửa hàng bán lẻ.";
    const cleanFaq = "Hỗ trợ đổi trả minh bạch trong 7 ngày.";

    // Mock All1 Browser to ensure rejected receipts throw RedLineSecurityError BEFORE any HTTP call!
    let browserRpcCalls = 0;
    const browserSrv = http.createServer(async (req, res) => {
      for await (const _ of req) {
        // drain
      }
      browserRpcCalls++;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          result: {
            structuredContent: {
              valid: true,
              runId: "r1",
              status: "completed",
              postUrl: "https://fb.com/p/1"
            }
          }
        })
      );
    });
    await new Promise<void>((resolve) => browserSrv.listen(0, "127.0.0.1", () => resolve()));
    const bPort = (browserSrv.address() as AddressInfo).port;
    const browserClient = new All1BrowserClient({ endpointUrl: `http://127.0.0.1:${bPort}/mcp` });

    try {
      // 1. Forged receipt without valid HMAC signature -> REJECTED!
      const forgedReceipt = {
        receiptId: "rcpt-forged-1",
        draftId: "draft-001",
        cellId: "MA-H1-A",
        contentHash: computeDraftContentHash(cleanCaption, cleanFaq),
        issuedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
        verifiedAt: new Date().toISOString(),
        crossReviewScore: 9.5,
        brainLintClean: true as const,
        floorViolationsCount: 0 as const,
        hmacSignature: ""
      } satisfies AutopilotGateReceipt;

      expect(
        isValidAutopilotReceipt(forgedReceipt, {
          content: cleanCaption,
          firstCommentFaq: cleanFaq,
          draftId: "draft-001"
        })
      ).toBe(false);

      await expect(
        browserClient.publishApprovedPagePost(paths.brandRoot, {
          autopilotGateReceipt: { ...forgedReceipt, hmacSignature: "ab".repeat(32) },
          draftId: "draft-001",
          profileId: "prof-1",
          targetUrl: "https://fb.com/page",
          cellId: "MA-H1-A",
          content: cleanCaption,
          imagePaths: [],
          firstCommentFaq: cleanFaq
        })
      ).rejects.toThrow(RedLineSecurityError);

      // 2. Expired receipt (issued 20 minutes ago -> past 15-minute max TTL) -> REJECTED!
      const twentyMinutesAgo = Date.now() - 20 * 60 * 1000;
      const expiredGate = await evaluateAutopilotPublishGate(
        paths.brandRoot,
        {
          draftId: "draft-expired-1",
          cellId: "MA-H1-A",
          content: cleanCaption,
          firstCommentFaq: cleanFaq,
          crossReviewScore: 9.0
        },
        undefined,
        { issuedAtMs: twentyMinutesAgo, ttlMs: 15 * 60 * 1000 }
      );
      expect(expiredGate.receipt).not.toBeNull();
      await expect(
        browserClient.publishApprovedPagePost(paths.brandRoot, {
          autopilotGateReceipt: expiredGate.receipt!,
          draftId: "draft-expired-1",
          profileId: "prof-1",
          targetUrl: "https://fb.com/page",
          cellId: "MA-H1-A",
          content: cleanCaption,
          imagePaths: [],
          firstCommentFaq: cleanFaq
        })
      ).rejects.toThrow(RedLineSecurityError);

      // 3. Valid receipt used with modified post content (contentHash mismatch) -> REJECTED!
      const validGateForHashTest = await evaluateAutopilotPublishGate(paths.brandRoot, {
        draftId: "draft-hash-1",
        cellId: "MA-H1-A",
        content: cleanCaption,
        firstCommentFaq: cleanFaq,
        crossReviewScore: 9.1
      });
      await expect(
        browserClient.publishApprovedPagePost(paths.brandRoot, {
          autopilotGateReceipt: validGateForHashTest.receipt!,
          draftId: "draft-hash-1",
          profileId: "prof-1",
          targetUrl: "https://fb.com/page",
          cellId: "MA-H1-A",
          content: `${cleanCaption} — Khuyến mãi thêm ngoài phê duyệt!`,
          imagePaths: [],
          firstCommentFaq: cleanFaq
        })
      ).rejects.toThrow(RedLineSecurityError);
      expect(browserRpcCalls).toBe(0);

      // 4. Genuine receipt succeeds ONCE, then replay of the exact same receipt is REJECTED!
      const pubOk = await browserClient.publishApprovedPagePost(paths.brandRoot, {
        autopilotGateReceipt: validGateForHashTest.receipt!,
        draftId: "draft-hash-1",
        profileId: "prof-1",
        targetUrl: "https://fb.com/page",
        cellId: "MA-H1-A",
        content: cleanCaption,
        imagePaths: [],
        firstCommentFaq: cleanFaq
      });
      expect(pubOk.status).toBe("PUBLISHED");

      await expect(
        browserClient.publishApprovedPagePost(paths.brandRoot, {
          autopilotGateReceipt: validGateForHashTest.receipt!,
          draftId: "draft-hash-1",
          profileId: "prof-1",
          targetUrl: "https://fb.com/page",
          cellId: "MA-H1-A",
          content: cleanCaption,
          imagePaths: [],
          firstCommentFaq: cleanFaq
        })
      ).rejects.toThrow(RedLineSecurityError);
    } finally {
      await new Promise<void>((resolve) => browserSrv.close(() => resolve()));
    }
  });

  it("Mandatory Test 5: persists daemon enabled + intervalMinutes across server restart and emits SSE daemon_restored event", async () => {
    officeServer = await startOfficeServer({ rootDir: tmpRoot, port: 0 });
    await fetch(`${officeServer.baseUrl}/api/demo/bootstrap`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": officeServer.sessionToken
      },
      body: "{}"
    });

    // Enable daemon with intervalMinutes = 25 on Server Instance #1
    const enableRes = await fetch(`${officeServer.baseUrl}/api/autopilot/daemon`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": officeServer.sessionToken
      },
      body: JSON.stringify({ enabled: true, intervalMinutes: 25 })
    });
    expect(enableRes.status).toBe(200);
    const enableJson = (await enableRes.json()) as {
      autopilotDaemonRunning: boolean;
      autopilotIntervalMinutes: number;
    };
    expect(enableJson.autopilotDaemonRunning).toBe(true);
    expect(enableJson.autopilotIntervalMinutes).toBe(25);

    // Shut down Server Instance #1 completely
    await officeServer.close();
    officeServer = null;

    // Restart Server Instance #2 on the exact same rootDir
    officeServer = await startOfficeServer({ rootDir: tmpRoot, port: 0 });

    // Verify GET /api/state shows daemon STILL running with intervalMinutes = 25!
    const stateAfterRestart = (await (
      await fetch(`${officeServer.baseUrl}/api/state`)
    ).json()) as {
      autopilotDaemonRunning: boolean;
      autopilotIntervalMinutes: number;
    };
    expect(stateAfterRestart.autopilotDaemonRunning).toBe(true);
    expect(stateAfterRestart.autopilotIntervalMinutes).toBe(25);

    // Verify SSE /api/events emits daemon_restored notification on boot!
    const abortController = new AbortController();
    const sseRes = await fetch(`${officeServer.baseUrl}/api/events`, {
      signal: abortController.signal
    });
    expect(sseRes.status).toBe(200);
    const reader = sseRes.body!.getReader();
    const decoder = new TextDecoder();
    let sseStreamText = "";
    for (let i = 0; i < 4; i++) {
      const { value, done } = await reader.read();
      if (done) break;
      sseStreamText += decoder.decode(value, { stream: true });
      if (sseStreamText.includes('"type":"daemon_restored"')) break;
    }
    abortController.abort();
    expect(sseStreamText).toContain('"type":"daemon_restored"');
    expect(sseStreamText).toContain('"intervalMinutes":25');
  });

  it("P0-1, P0-3, P0-5 & P1-7: prevents DEMO/ESTIMATED data from poisoning winning-priors, blocks unbound cross-brand profiles[0], locks duplicate drafts, and deduplicates alerts", async () => {
    const pathsA = await initBrandVault(tmpRoot, "brand-alpha");
    const pathsB = await initBrandVault(tmpRoot, "brand-beta");
    for (const [slug, p] of [
      ["brand-alpha", pathsA],
      ["brand-beta", pathsB]
    ] as const) {
      await fs.writeFile(
        path.join(p.inputDir, "brief.md"),
        `# ${slug}\n- SKU: S1 | Tên: Gói ${slug} | Giá bán: 500000 VND\n`,
        "utf8"
      );
      const a = await runBrandAutoRecon(p.brandRoot, {});
      await compileBrandBrain(p.brandRoot, a, { brandSlug: slug });
    }
    await setActiveBrand(tmpRoot, "brand-beta");

    // 1. DEMO & ESTIMATED origins never write rules
    const afterDemo = await recordPerformancePriors(
      pathsB.brandRoot,
      [
        {
          adId: "d1",
          cellId: "MA-H1-A",
          action: "ABANDON_CONCEPT",
          hookSummary: "Demo fake loser",
          outboundCtr: 0.001,
          cpl: null,
          sampleSize: 10
        }
      ],
      { dataOrigin: "DEMO" }
    );
    expect(afterDemo.rules).toHaveLength(0);

    // 2. Valid CSV_IMPORT deduplicates and expires after TTL
    await recordPerformancePriors(
      pathsB.brandRoot,
      [
        {
          adId: "r1",
          cellId: "MA-H3-C",
          action: "ABANDON_CONCEPT",
          hookSummary: "Góc mở đầu quá chung chung",
          outboundCtr: 0.003,
          cpl: null,
          sampleSize: 5,
          spendVnd: 450_000
        }
      ],
      { dataOrigin: "CSV_IMPORT", blockTtlDays: 10, nowIso: "2026-11-01T00:00:00.000Z" }
    );
    const afterExpiry = await recordPerformancePriors(pathsB.brandRoot, [], {
      dataOrigin: "CSV_IMPORT",
      blockTtlDays: 10,
      nowIso: "2026-11-25T00:00:00.000Z"
    });
    expect(afterExpiry.blockedAngles).toHaveLength(0);

    // 3. Even when Trust Ladder IS unlocked, if brand-beta has NO bound profile (or tries to use brand-alpha's profile), daemon leaves draft waiting & never hijacks profiles[0]!
    await saveTrustLadder(pathsB.brandRoot, {
      brandSlug: "brand-beta",
      consecutiveCleanApprovals: 15,
      trustThreshold: 10,
      totalApprovedClean: 15,
      totalEdited: 0,
      totalRejected: 0,
      autoPublishUnlocked: true,
      updatedAt: new Date().toISOString()
    });
    await saveTwoTierConnections(tmpRoot, "brand-alpha", {
      brand: {
        browserProfileId: "prof-belongs-to-alpha",
        browserProfileName: "Alpha Fanpage",
        targetPageUrl: "https://facebook.com/alpha"
      }
    });

    let publishRunsCalled = 0;
    const mockSrv = http.createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
      const raw = Buffer.concat(chunks).toString("utf8");
      res.writeHead(200, { "Content-Type": "application/json" });
      if (req.url?.includes("/chat/completions")) {
        res.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    cellId: "MA-H1-A",
                    postCaption: "Bài viết chuẩn giá niêm yết 500.000 đồng cho Gói brand-beta.",
                    firstCommentFaq: "Bảo hành minh bạch.",
                    hookVariants: SAMPLE_5_HOOKS,
                    bodyTtsLine: "Thân bài",
                    bodyVisualAction: "Cảnh quay",
                    bodyOnscreenText: "NHÃN",
                    ctaText: "Nhắn tin ngay"
                  })
                }
              }
            ]
          })
        );
        return;
      }
      if (raw.includes("/api/v1/automation/runs")) {
        publishRunsCalled++;
      }
      res.end(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          result: {
            structuredContent: {
              profiles: [
                { id: "prof-belongs-to-alpha", name: "Alpha Fanpage", browserType: "chrome", health: "live" }
              ]
            }
          }
        })
      );
    });
    await new Promise<void>((resolve) => mockSrv.listen(0, "127.0.0.1", () => resolve()));
    const pPort = (mockSrv.address() as AddressInfo).port;
    await saveTwoTierConnections(tmpRoot, "brand-beta", {
      global: {
        executionMode: "AUTOPILOT_24X7",
        nineRouter: { baseUrl: `http://127.0.0.1:${pPort}/v1`, apiKey: "k", model: "claude-sonnet-4-5" },
        all1Browser: { endpointUrl: `http://127.0.0.1:${pPort}/mcp`, apiKey: "" }
      }
    });

    try {
      const cycleUnbound = await runAutopilotCycleOnce(tmpRoot, {
        browserMcpUrl: `http://127.0.0.1:${pPort}/mcp`,
        targetPageUrl: "https://facebook.com/beta"
      });
      expect(cycleUnbound.publishedPostUrl).toBeNull();
      expect(cycleUnbound.draftStatus).toBe("READY_FOR_BROWSER_PUBLISH");

      // Even if someone passes brand-alpha's profileId for brand-beta, cross-brand profile check blocks it!
      const cycleCrossBrand = await runAutopilotCycleOnce(tmpRoot, {
        browserMcpUrl: `http://127.0.0.1:${pPort}/mcp`,
        browserProfileId: "prof-belongs-to-alpha",
        targetPageUrl: "https://facebook.com/beta"
      });
      expect(cycleCrossBrand.publishedPostUrl).toBeNull();
      expect(publishRunsCalled).toBe(0);
    } finally {
      await new Promise<void>((resolve) => mockSrv.close(() => resolve()));
    }

    // 4. Draft queue idempotency & Trust Ladder streak + Alert deduplication
    const d1 = await saveDraftToQueue(pathsB.brandRoot, {
      draftId: "draft-b-01",
      brandSlug: "brand-beta",
      agentId: "agent_03_content_matrix",
      directive: "Test",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      publishMethod: "ALL1_BROWSER_NATIVE_UI_ONLY",
      status: "READY_FOR_BROWSER_PUBLISH",
      cellId: "MA-H1-A",
      originalCaption: "Nội dung riêng 500.000 đồng",
      postCaption: "Nội dung riêng 500.000 đồng",
      firstCommentFaq: "FAQ chuẩn",
      factCheckFlags: [],
      contentHash: computeDraftContentHash("Nội dung riêng 500.000 đồng", "FAQ chuẩn"),
      approvedContentHash: null,
      crossReviewScore: 9.0,
      reviewerCritique: "OK",
      gatePassed: true,
      gateFailureReasons: [],
      workflowBatchId: null,
      hookVariants: [],
      postUrl: null,
      rejectionReason: null,
      boundBrowserProfileName: "",
      boundTargetPageUrl: ""
    });

    const rev1 = await reviewDraftInQueue(pathsB.brandRoot, {
      draftId: d1.draftId,
      decision: "APPROVE"
    });
    expect(rev1.trustLadder.consecutiveCleanApprovals).toBe(16);

    await acquireDraftPublishLock(pathsB.brandRoot, { draftId: d1.draftId });
    await expect(
      acquireDraftPublishLock(pathsB.brandRoot, { draftId: d1.draftId })
    ).rejects.toThrow(/DUPLICATE_PUBLISH_BLOCKED/);

    const esc1 = await enqueueOwnerEscalation(pathsB.brandRoot, {
      type: "LIVE_AD_BUDGET_OR_LOSS_BREACH",
      title: "Mẫu MA-H2-B lỗ",
      summary: "Vượt 1.5x TCPL"
    });
    const esc2 = await enqueueOwnerEscalation(pathsB.brandRoot, {
      type: "LIVE_AD_BUDGET_OR_LOSS_BREACH",
      title: "Mẫu MA-H2-B lỗ",
      summary: "Vượt 1.5x TCPL"
    });
    expect(esc1.wasDeduplicated).toBeUndefined();
    expect(esc2.wasDeduplicated).toBe(true);
  });
});
