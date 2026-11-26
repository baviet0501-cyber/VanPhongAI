import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BrandIsolationError, initBrandVault, setActiveBrand } from "../src/brain/vault.js";
import { runBrandAutoRecon } from "../src/onboarding/auto-recon.js";
import { compileBrandBrain } from "../src/onboarding/brand-compiler.js";
import { recordPerformancePriors } from "../src/brain/evolution.js";
import { enqueueOwnerEscalation } from "../src/autopilot/owner-inbox.js";
import {
  acquireDraftPublishLock,
  computeDraftContentHash,
  reviewDraftInQueue,
  saveDraftToQueue
} from "../src/autopilot/draft-queue-and-trust.js";
import { runAutopilotCycleOnce } from "../src/autopilot/daemon-runner.js";
import { startOfficeServer, type RunningOfficeServer } from "../src/office-server/server.js";

describe("P0 & P1 Hardening — Localhost CSRF/SSRF Guard, Anti-Poisoning Priors, Profile Isolation & Draft Lock", () => {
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

  it("P0-2: blocks cross-origin CSRF, non-JSON form posts, missing browser session tokens, and SSRF API key exfiltration", async () => {
    officeServer = await startOfficeServer({ rootDir: tmpRoot, port: 0 });

    // 1. Cross-origin webpage attempting to reset workspace is blocked (403)
    const evilOriginRes = await fetch(`${officeServer.baseUrl}/api/workspace/reset-clean`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://malicious-site.example"
      },
      body: "{}"
    });
    expect(evilOriginRes.status).toBe(403);

    // 2. Sec-Fetch-Site: cross-site blocked (403)
    const crossSiteRes = await fetch(`${officeServer.baseUrl}/api/state`, {
      headers: { "Sec-Fetch-Site": "cross-site" }
    });
    expect(crossSiteRes.status).toBe(403);

    // 3. HTML <form enctype="text/plain"> CSRF blocked (415)
    const formCsrfRes = await fetch(`${officeServer.baseUrl}/api/workspace/reset-clean`, {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: "{}"
    });
    expect(formCsrfRes.status).toBe(415);

    // 4. Browser request with valid same-origin header MUST also present the injected X-VP-Session-Token
    const missingTokenRes = await fetch(`${officeServer.baseUrl}/api/demo/bootstrap`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: officeServer.baseUrl
      },
      body: "{}"
    });
    expect(missingTokenRes.status).toBe(403);

    const validTokenRes = await fetch(`${officeServer.baseUrl}/api/demo/bootstrap`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: officeServer.baseUrl,
        "X-VP-Session-Token": officeServer.sessionToken
      },
      body: "{}"
    });
    expect(validTokenRes.status).toBe(200);

    // 5. Save real secret API key, then verify probing a DIFFERENT URL never leaks the stored key!
    await fetch(`${officeServer.baseUrl}/api/connections/save`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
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
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        baseUrl: `${attackerBaseUrl}/v1`,
        apiKey: "" // Attacker hopes server will fill stored key!
      })
    });

    expect(capturedAuthHeadersOnAttacker.join(" ")).not.toContain("sk-super-secret-owner-key-9999");
  });

  it("P0-1: prevents DEMO/ESTIMATED data from poisoning winning-priors, deduplicates rules, and expires old blocked angles", async () => {
    const paths = await initBrandVault(tmpRoot, "clean-priors-brand");
    await fs.writeFile(
      path.join(paths.inputDir, "brief.md"),
      "# Brand X\n- SKU: X1 | Tên: Sản phẩm X1 | Giá bán: 350000 VND\n",
      "utf8"
    );
    const audit = await runBrandAutoRecon(paths.brandRoot, {});
    await compileBrandBrain(paths.brandRoot, audit, { brandSlug: "clean-priors-brand" });

    // 1. DEMO & ESTIMATED origins never write rules
    const afterDemo = await recordPerformancePriors(
      paths.brandRoot,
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

    // 2. Low-sample noise (<3 leads & <300k spend) is ignored
    const afterNoise = await recordPerformancePriors(
      paths.brandRoot,
      [
        {
          adId: "n1",
          cellId: "MA-H2-B",
          action: "COST_KILL_NEW_CREATIVE",
          hookSummary: "Tiny 1-lead noise",
          outboundCtr: 0.01,
          cpl: 200_000,
          sampleSize: 1,
          spendVnd: 50_000
        }
      ],
      { dataOrigin: "CSV_IMPORT", minSampleSize: 3 }
    );
    expect(afterNoise.rules).toHaveLength(0);

    // 3. Valid CSV_IMPORT recorded once, deduplicated on repeat, and blocked angle expires after TTL
    await recordPerformancePriors(
      paths.brandRoot,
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
      {
        dataOrigin: "CSV_IMPORT",
        blockTtlDays: 10,
        nowIso: "2026-11-01T00:00:00.000Z"
      }
    );
    const dedupCheck = await recordPerformancePriors(
      paths.brandRoot,
      [
        {
          adId: "r1",
          cellId: "MA-H3-C",
          action: "ABANDON_CONCEPT",
          hookSummary: "Góc mở đầu quá chung chung",
          outboundCtr: 0.003,
          cpl: null,
          sampleSize: 6,
          spendVnd: 500_000
        }
      ],
      {
        dataOrigin: "CSV_IMPORT",
        blockTtlDays: 10,
        nowIso: "2026-11-02T00:00:00.000Z"
      }
    );
    expect(dedupCheck.rules).toHaveLength(1);
    expect(dedupCheck.blockedAngles).toHaveLength(1);

    // Advance 20 days past 10-day TTL -> expired blocked angle is automatically pruned!
    const afterExpiry = await recordPerformancePriors(paths.brandRoot, [], {
      dataOrigin: "CSV_IMPORT",
      blockTtlDays: 10,
      nowIso: "2026-11-25T00:00:00.000Z"
    });
    expect(afterExpiry.blockedAngles).toHaveLength(0);
  });

  it("P0-3, P0-4, P0-5 & P1-7: blocks cross-brand profiles[0] hijack, locks duplicate draft publishing, tracks Trust Ladder, and deduplicates alerts", async () => {
    // Set up 2 brands on the same machine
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

    // Mock 9Router + All1 Browser where Brand A's Chrome profile is open, while Brand B has NOT bound a profile!
    const mockSrv = http.createServer(async (req, res) => {
      for await (const _ of req) {
        // drain
      }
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
                    crossReviewScore: 9.0,
                    hookVariants: [
                      { variantId: "H1", tactic: "T1", visualOpen: "a", ttsOpen: "b", onscreenOpen: "C" },
                      { variantId: "H2", tactic: "T2", visualOpen: "a", ttsOpen: "b", onscreenOpen: "C" },
                      { variantId: "H3", tactic: "T3", visualOpen: "a", ttsOpen: "b", onscreenOpen: "C" },
                      { variantId: "H4", tactic: "T4", visualOpen: "a", ttsOpen: "b", onscreenOpen: "C" },
                      { variantId: "H5", tactic: "T5", visualOpen: "a", ttsOpen: "b", onscreenOpen: "C" }
                    ],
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
    await fs.writeFile(
      path.join(tmpRoot, "workspace", "autopilot.config.json"),
      JSON.stringify({
        executionMode: "AUTOPILOT_24X7",
        nineRouter: { baseUrl: `http://127.0.0.1:${pPort}/v1`, apiKey: "k", model: "claude-sonnet-4-5" },
        telegram: { enabled: false, botToken: "", ownerChatId: "" }
      }),
      "utf8"
    );

    try {
      await expect(
        runAutopilotCycleOnce(tmpRoot, {
          browserMcpUrl: `http://127.0.0.1:${pPort}/mcp`,
          targetPageUrl: "https://facebook.com/beta"
        })
      ).rejects.toThrow(BrandIsolationError);
    } finally {
      await new Promise<void>((resolve) => mockSrv.close(() => resolve()));
    }

    // Draft queue idempotency & Trust Ladder streak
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
      originalCaption: "Nội dung gốc 500.000 đồng",
      postCaption: "Nội dung gốc 500.000 đồng",
      firstCommentFaq: "FAQ chuẩn",
      factCheckFlags: [],
      contentHash: computeDraftContentHash("Nội dung gốc 500.000 đồng", "FAQ chuẩn"),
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
    expect(rev1.trustLadder.consecutiveCleanApprovals).toBe(1);

    await acquireDraftPublishLock(pathsB.brandRoot, { draftId: d1.draftId });
    await expect(
      acquireDraftPublishLock(pathsB.brandRoot, { draftId: d1.draftId })
    ).rejects.toThrow(/DUPLICATE_PUBLISH_BLOCKED/);

    // Alert deduplication on same day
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
