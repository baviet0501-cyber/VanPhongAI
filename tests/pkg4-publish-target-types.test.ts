import http from "node:http";
import type { AddressInfo } from "node:net";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { initBrandVault, setActiveBrand } from "../src/brain/vault.js";
import { runBrandAutoRecon } from "../src/onboarding/auto-recon.js";
import { compileBrandBrain } from "../src/onboarding/brand-compiler.js";
import {
  readBrandConnections,
  saveTwoTierConnections,
  validateTargetUrlMatchesType
} from "../src/office-server/connections-manager.js";
import { publishWebDraftViaBrowser } from "../src/office-server/live-web-composer.js";
import {
  computeDraftContentHash,
  saveDraftToQueue
} from "../src/autopilot/draft-queue-and-trust.js";
import { launchMetaAdsForPublishedPost } from "../src/bridges/meta-ads-writer.js";
import { updateAutonomyByOwner } from "../src/autopilot/brand-autonomy.js";
import { runVpDoctor } from "../src/onboarding/vp-doctor.js";

describe("Package 4 — Publish Target Types (page / profile / group), Doctor URL Shape Check & ADS_SKIPPED_NOT_A_PAGE", () => {
  let tmpRoot = "";
  let brandRoot = "";
  let mockAll1Server: http.Server | null = null;
  let all1Url = "";
  let capturedScenarioInputs: Array<Record<string, unknown>> = [];

  beforeEach(async () => {
    capturedScenarioInputs = [];
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-pkg4-target-"));
    const paths = await initBrandVault(tmpRoot, "target-brand");
    await setActiveBrand(tmpRoot, "target-brand");
    brandRoot = paths.brandRoot;

    await fs.writeFile(
      path.join(paths.inputDir, "brief.md"),
      "# Thương hiệu Thử Đích Đăng\n- SKU: SP-01 | Tên: Gói Tư Vấn Trực Tuyến | Giá bán: 300000\n",
      "utf8"
    );
    const audit = await runBrandAutoRecon(brandRoot);
    await compileBrandBrain(brandRoot, audit, { brandSlug: "target-brand" });

    mockAll1Server = http.createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const rpc = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      const args = rpc.params?.arguments ?? {};
      res.setHeader("Content-Type", "application/json");

      if (rpc.params?.name === "all1_list_profiles") {
        res.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id: rpc.id,
            result: {
              structuredContent: {
                profiles: [
                  { id: "prof-live-1", name: "Chrome Live", browserType: "chrome", health: "live" }
                ]
              }
            }
          })
        );
        return;
      }

      if (rpc.params?.name === "all1_api_request") {
        if (args.path === "/api/v1/automation/scenarios/validate") {
          res.end(
            JSON.stringify({
              jsonrpc: "2.0",
              id: rpc.id,
              result: { structuredContent: { valid: true } }
            })
          );
          return;
        }
        if (args.path === "/api/v1/automation/runs") {
          capturedScenarioInputs.push(args.body.input as Record<string, unknown>);
          res.end(
            JSON.stringify({
              jsonrpc: "2.0",
              id: rpc.id,
              result: {
                structuredContent: {
                  id: `run-${capturedScenarioInputs.length}`,
                  status: "completed",
                  postUrl: `https://www.facebook.com/posts/10000${capturedScenarioInputs.length}`
                }
              }
            })
          );
          return;
        }
      }
      res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id, result: {} }));
    });

    await new Promise<void>((resolve) =>
      mockAll1Server!.listen(0, "127.0.0.1", () => resolve())
    );
    const port = (mockAll1Server.address() as AddressInfo).port;
    all1Url = `http://127.0.0.1:${port}/mcp`;
  });

  afterEach(async () => {
    if (mockAll1Server) {
      await new Promise<void>((resolve) => mockAll1Server!.close(() => resolve()));
      mockAll1Server = null;
    }
    if (tmpRoot) {
      await fs.rm(tmpRoot, { recursive: true, force: true }).catch(() => undefined);
    }
  });

  async function seedReadyDraft(draftId: string) {
    const caption = `[${draftId}] Lịch tư vấn 1-1 trực tuyến 30 phút với Gói Tư Vấn Trực Tuyến giá 300.000 đồng.`;
    const faq = "Đặt lịch trước 24 giờ.";
    const hash = computeDraftContentHash(caption, faq);
    await saveDraftToQueue(brandRoot, {
      draftId,
      brandSlug: "target-brand",
      agentId: "agent_03_content_matrix",
      dataMode: "REAL",
      directive: "Test",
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
      approvedContentHash: null,
      crossReviewScore: 9.0,
      reviewerCritique: "OK",
      gatePassed: true,
      gateFailureReasons: [],
      workflowBatchId: null,
      hookVariants: [],
      postUrl: null,
      rejectionReason: null,
      boundBrowserProfileName: "Chrome Live",
      boundTargetPageUrl: "https://www.facebook.com/demo"
    });
  }

  it("1. forwards targetType ('page' | 'profile' | 'group') accurately to All1 Browser and defaults legacy brands without targetType to 'page'", async () => {
    // Legacy brand integrations.local.json without targetType -> defaults to "page"
    await fs.mkdir(path.join(brandRoot, "campaigns"), { recursive: true });
    await fs.writeFile(
      path.join(brandRoot, "campaigns", "integrations.local.json"),
      JSON.stringify({
        browserProfileId: "prof-live-1",
        browserProfileName: "Chrome Live",
        targetPageUrl: "https://www.facebook.com/fanpage-cu"
      }),
      "utf8"
    );
    const legacyConn = await readBrandConnections(tmpRoot, "target-brand");
    expect(legacyConn.targetType).toBe("page");

    await seedReadyDraft("draft-legacy-page");
    await publishWebDraftViaBrowser(tmpRoot, "target-brand", {
      draftId: "draft-legacy-page",
      browserMcpUrlOverride: all1Url
    });
    expect(capturedScenarioInputs[0]?.targetType).toBe("page");

    // Profile target
    await saveTwoTierConnections(tmpRoot, "target-brand", {
      brand: {
        browserProfileId: "prof-live-1",
        browserProfileName: "Chrome Live",
        targetPageUrl: "https://www.facebook.com/profile.php?id=1000888999",
        targetType: "profile"
      }
    });
    await seedReadyDraft("draft-profile");
    await publishWebDraftViaBrowser(tmpRoot, "target-brand", {
      draftId: "draft-profile",
      browserMcpUrlOverride: all1Url
    });
    expect(capturedScenarioInputs[1]?.targetType).toBe("profile");

    // Group target
    await saveTwoTierConnections(tmpRoot, "target-brand", {
      brand: {
        browserProfileId: "prof-live-1",
        browserProfileName: "Chrome Live",
        targetPageUrl: "https://www.facebook.com/groups/congdongkinhdoanh",
        targetType: "group"
      }
    });
    await seedReadyDraft("draft-group");
    await publishWebDraftViaBrowser(tmpRoot, "target-brand", {
      draftId: "draft-group",
      browserMcpUrlOverride: all1Url
    });
    expect(capturedScenarioInputs[2]?.targetType).toBe("group");
  });

  it("2. skips Meta Ads creation with ADS_SKIPPED_NOT_A_PAGE when targetType is 'profile' (zero Meta API calls)", async () => {
    await saveTwoTierConnections(tmpRoot, "target-brand", {
      brand: {
        browserProfileId: "prof-live-1",
        browserProfileName: "Chrome Live",
        targetPageUrl: "https://www.facebook.com/nguyenvana.official",
        targetType: "profile"
      }
    });
    await seedReadyDraft("draft-prof-ads");
    await publishWebDraftViaBrowser(tmpRoot, "target-brand", {
      draftId: "draft-prof-ads",
      browserMcpUrlOverride: all1Url
    });

    let metaCalls = 0;
    const res = await launchMetaAdsForPublishedPost(
      tmpRoot,
      "target-brand",
      {
        draftId: "draft-prof-ads",
        dailyBudgetVnd: 200_000,
        durationDays: 3
      },
      {
        fetchFn: (async () => {
          metaCalls += 1;
          throw new Error("META_API_MUST_NOT_BE_CALLED");
        }) as unknown as typeof fetch
      }
    );

    expect(res).toMatchObject({
      status: "ADS_SKIPPED_NOT_A_PAGE",
      code: "ADS_SKIPPED_NOT_A_PAGE",
      skipped: true,
      targetType: "profile"
    });
    expect(metaCalls).toBe(0);
  });

  it("3. validates URL shape vs targetType in validateTargetUrlMatchesType and vp doctor, and verifies Web UI & agent descriptions", async () => {
    expect(
      validateTargetUrlMatchesType("https://www.facebook.com/ten-fanpage", "page").valid
    ).toBe(true);
    expect(
      validateTargetUrlMatchesType("https://www.facebook.com/profile.php?id=615500123456", "page")
        .valid
    ).toBe(true);
    expect(
      validateTargetUrlMatchesType("https://www.facebook.com/profile.php", "page").valid
    ).toBe(false);
    expect(
      validateTargetUrlMatchesType("https://www.facebook.com/groups/x", "page").valid
    ).toBe(false);
    expect(
      validateTargetUrlMatchesType("https://www.facebook.com/people/Nguyen-Van-A/100012345", "page")
        .valid
    ).toBe(false);
    expect(
      validateTargetUrlMatchesType("https://www.facebook.com/profile.php?id=100012345", "profile")
        .valid
    ).toBe(true);
    expect(
      validateTargetUrlMatchesType("https://www.facebook.com/groups/nhom-chia-se", "group").valid
    ).toBe(true);
    expect(
      validateTargetUrlMatchesType("https://www.facebook.com/ten-fanpage", "group").valid
    ).toBe(false);

    // Doctor passes Check #5 when targetType='page' uses New Pages Experience profile.php?id=615...
    await updateAutonomyByOwner(brandRoot, "SETUP", {
      autoPublish: { enabled: false, maxPostsPerDay: 1 },
      autoAds: { enabled: false }
    });
    await saveTwoTierConnections(tmpRoot, "target-brand", {
      global: { all1Browser: { endpointUrl: all1Url, apiKey: "" } },
      brand: {
        browserProfileId: "prof-live-1",
        browserProfileName: "Chrome Live",
        targetPageUrl: "https://www.facebook.com/profile.php?id=615500123456",
        targetType: "page"
      }
    });
    const docNewPageExp = await runVpDoctor({
      rootDir: tmpRoot,
      skipClaude: true,
      timezoneOffsetMinutes: 420
    });
    const row5NewPageExp = docNewPageExp.rows.find((r) => r.id === "5_ALL1_BROWSER");
    expect(row5NewPageExp?.status).toBe("ĐẠT");

    // Doctor reports LỖI when targetType='page' is paired with a /groups/ URL
    await saveTwoTierConnections(tmpRoot, "target-brand", {
      global: { all1Browser: { endpointUrl: all1Url, apiKey: "" } },
      brand: {
        browserProfileId: "prof-live-1",
        browserProfileName: "Chrome Live",
        targetPageUrl: "https://www.facebook.com/groups/nhom-sai-loai",
        targetType: "page"
      }
    });

    const docMismatch = await runVpDoctor({
      rootDir: tmpRoot,
      skipClaude: true,
      timezoneOffsetMinutes: 420
    });
    const row5Mismatch = docMismatch.rows.find((r) => r.id === "5_ALL1_BROWSER");
    expect(row5Mismatch?.status).toBe("LỖI");
    expect(row5Mismatch?.detail).toContain("/groups/");

    // Static check on UI & agent markdown updates
    const indexHtml = await fs.readFile(
      path.resolve(process.cwd(), "src/office-ui/index.html"),
      "utf8"
    );
    expect(indexHtml).toContain('id="conn-brand-target-type"');
    expect(indexHtml).toContain("rủi ro checkpoint cao hơn");

    const dangBaiMd = await fs.readFile(
      path.resolve(process.cwd(), ".claude/agents/dang-bai.md"),
      "utf8"
    );
    expect(dangBaiMd).toContain("trang đích");
  });
});
