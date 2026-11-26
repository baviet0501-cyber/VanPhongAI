import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from "jose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { updateAutonomyByOwner } from "../../src/autopilot/brand-autonomy.js";
import {
  saveDraftToQueue,
  saveTrustLadder
} from "../../src/autopilot/draft-queue-and-trust.js";
import { enqueueRemoteOwnerCommand } from "../../src/autopilot/owner-inbox.js";
import { saveBrandCompetitors } from "../../src/brain/competitors-registry.js";
import { submitDailyNewsBrief } from "../../src/brain/news-briefs.js";
import { setActiveBrand } from "../../src/brain/vault.js";
import { saveAdsLedger } from "../../src/bridges/meta-ads-writer.js";
import { runCli } from "../../src/cli/index.js";
import { runVpDoctor } from "../../src/onboarding/vp-doctor.js";
import { startViewerServer, type RunningViewerServer } from "../../src/viewer-server/server.js";
import { addViewerUser, removeViewerUser } from "../../src/viewer-server/viewer-auth.js";
import { OFFICE_DEFAULT_PORT, readViewerConfig } from "../../src/viewer-server/viewer-config.js";
import { buildViewerSnapshot } from "../../src/viewer-server/viewer-snapshot.js";

const execFileAsync = promisify(execFile);

const EXPECTED_7_ROLES = [
  "orchestrator",
  "doi-thu",
  "tin-tuc",
  "noi-dung",
  "dang-bai",
  "quang-cao",
  "reviewer"
];

function extractSessionCookie(setCookieHeader: string | null): string {
  expect(setCookieHeader).toBeTruthy();
  const firstPair = (setCookieHeader ?? "").split(";")[0] ?? "";
  expect(firstPair.startsWith("vp_viewer_session=")).toBe(true);
  return firstPair;
}

describe("Remote Read-Only Viewer Server, Auth, Snapshot & Tunnel Guards", () => {
  let tmpRoot: string;
  const openServers: RunningViewerServer[] = [];
  const openHttpServers: http.Server[] = [];

  beforeEach(async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-viewer-test-"));
  });

  afterEach(async () => {
    while (openServers.length > 0) {
      const srv = openServers.pop();
      await srv?.close().catch(() => undefined);
    }
    while (openHttpServers.length > 0) {
      const hs = openHttpServers.pop();
      await new Promise<void>((resolve) => hs?.close(() => resolve()) ?? resolve());
    }
    await fs.rm(tmpRoot, { recursive: true, force: true });
  });

  it("1. refuses to bind on non-loopback hosts and refuses startup with 0 users in PASSWORD mode", async () => {
    await expect(
      startViewerServer({ rootDir: tmpRoot, host: "0.0.0.0", port: 4186 })
    ).rejects.toThrow(/VIEWER_NON_LOOPBACK_HOST_FORBIDDEN/);

    await expect(
      startViewerServer({ rootDir: tmpRoot, host: "192.168.1.50", port: 4186 })
    ).rejects.toThrow(/VIEWER_NON_LOOPBACK_HOST_FORBIDDEN/);

    await expect(
      startViewerServer({ rootDir: tmpRoot, host: "::", port: 4186 })
    ).rejects.toThrow(/VIEWER_NON_LOOPBACK_HOST_FORBIDDEN/);

    // 0 users in PASSWORD mode -> refuse startup
    await expect(
      startViewerServer({ rootDir: tmpRoot, host: "127.0.0.1", port: 4186 })
    ).rejects.toThrow(/VIEWER_NO_USERS/);
  });

  it("2. enforces strict route allowlist (404 on unknown & office routes, never proxies office) and security headers", async () => {
    await addViewerUser(tmpRoot, "sep-xem", "MatKhauManh123!");
    const srv = await startViewerServer({ rootDir: tmpRoot, host: "127.0.0.1", port: 4186 });
    openServers.push(srv);

    const checkHeaders = (res: Response) => {
      expect(res.headers.get("content-security-policy")).toContain("default-src 'self'");
      expect(res.headers.get("x-frame-options")).toBe("DENY");
      expect(res.headers.get("referrer-policy")).toBe("no-referrer");
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    };

    // Allowed static routes
    const homeRes = await fetch(`${srv.baseUrl}/`);
    expect(homeRes.status).toBe(200);
    checkHeaders(homeRes);
    const homeHtml = await homeRes.text();
    expect(homeHtml).toContain("viewer-app.js");
    expect(homeHtml).not.toContain("/app.js");

    const sceneModRes = await fetch(`${srv.baseUrl}/office-ui/scene-architecture.js`);
    expect(sceneModRes.status).toBe(200);
    checkHeaders(sceneModRes);

    const robotsModRes = await fetch(`${srv.baseUrl}/office-ui/robots-and-motion.js`);
    expect(robotsModRes.status).toBe(200);
    checkHeaders(robotsModRes);

    // Office app.js and all office API routes MUST return 404
    const forbiddenOrUnknownPaths = [
      { method: "GET", path: "/office-ui/app.js" },
      { method: "GET", path: "/api/state" },
      { method: "GET", path: "/api/events" },
      { method: "POST", path: "/api/ssot/update" },
      { method: "POST", path: "/api/brands/delete" },
      { method: "POST", path: "/viewer/api/snapshot" },
      { method: "GET", path: "/viewer/api/unknown" },
      { method: "GET", path: "/non-existent-route" }
    ];

    for (const item of forbiddenOrUnknownPaths) {
      const r = await fetch(`${srv.baseUrl}${item.path}`, { method: item.method });
      expect(r.status).toBe(404);
      checkHeaders(r);
    }
  });

  it("3. requires login for /viewer/api/snapshot (401 -> 200), sets secure 12h cookie, handles expiration/logout & Telegram alert", async () => {
    await addViewerUser(tmpRoot, "boss", "MatKhauAnToan99");

    // Mock Telegram server to verify login notification
    const tgMessages: string[] = [];
    const tgServer = http.createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(Buffer.from(c));
      const payload = JSON.parse(Buffer.concat(chunks).toString("utf8")) as { text?: string };
      if (payload.text) tgMessages.push(payload.text);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
    });
    await new Promise<void>((resolve) => tgServer.listen(0, "127.0.0.1", () => resolve()));
    openHttpServers.push(tgServer);
    const tgPort = (tgServer.address() as AddressInfo).port;

    await fs.mkdir(path.join(tmpRoot, "workspace"), { recursive: true });
    await fs.writeFile(
      path.join(tmpRoot, "workspace", "autopilot.config.json"),
      JSON.stringify({
        telegram: {
          enabled: true,
          botToken: "987654321:FakeBotTokenSecretXYZ123",
          ownerChatId: "555666777"
        }
      }),
      "utf8"
    );

    let fakeNowMs = 1_760_000_000_000;
    const srv = await startViewerServer({
      rootDir: tmpRoot,
      host: "127.0.0.1",
      port: 4186,
      telegramApiBaseUrl: `http://127.0.0.1:${tgPort}`,
      passwordAuthOptions: {
        sessionTtlMs: 12 * 3600_000,
        nowFn: () => fakeNowMs
      }
    });
    openServers.push(srv);

    // Unauthenticated snapshot -> 401
    const unauthRes = await fetch(`${srv.baseUrl}/viewer/api/snapshot`);
    expect(unauthRes.status).toBe(401);
    expect(unauthRes.headers.get("x-frame-options")).toBe("DENY");

    // Login -> 200 + strict cookie attributes + Telegram notification
    const loginRes = await fetch(`${srv.baseUrl}/viewer/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "boss", password: "MatKhauAnToan99" })
    });
    expect(loginRes.status).toBe(200);
    const setCookie = loginRes.headers.get("set-cookie");
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("Secure");
    expect(setCookie).toContain("SameSite=Strict");
    expect(setCookie).toContain("Max-Age=43200");
    const cookiePair = extractSessionCookie(setCookie);
    expect(cookiePair.slice("vp_viewer_session=".length).length).toBe(64); // 32 random bytes hex
    expect(tgMessages.length).toBe(1);
    expect(tgMessages[0]).toContain("boss");

    // Authenticated snapshot -> 200
    const authSnapRes = await fetch(`${srv.baseUrl}/viewer/api/snapshot`, {
      headers: { Cookie: cookiePair }
    });
    expect(authSnapRes.status).toBe(200);

    // Advance time past 12h -> expired cookie returns 401
    fakeNowMs += 12 * 3600_000 + 1000;
    const expiredRes = await fetch(`${srv.baseUrl}/viewer/api/snapshot`, {
      headers: { Cookie: cookiePair }
    });
    expect(expiredRes.status).toBe(401);

    // Re-login and test explicit logout invalidates session
    const login2Res = await fetch(`${srv.baseUrl}/viewer/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "boss", password: "MatKhauAnToan99" })
    });
    const cookie2 = extractSessionCookie(login2Res.headers.get("set-cookie"));
    const logoutRes = await fetch(`${srv.baseUrl}/viewer/logout`, {
      method: "POST",
      headers: { Cookie: cookie2 }
    });
    expect(logoutRes.status).toBe(200);

    const afterLogoutRes = await fetch(`${srv.baseUrl}/viewer/api/snapshot`, {
      headers: { Cookie: cookie2 }
    });
    expect(afterLogoutRes.status).toBe(401);
  });

  it("4. NEVER leaks secrets, connections, autonomy, raw ledger, trust ladder, SSOT, or SKILL.md and obeys strict allowlist keys", async () => {
    const slug = "aura-clinic";
    const brandRoot = path.join(tmpRoot, "workspace", "brands", slug);
    await fs.mkdir(path.join(brandRoot, "dist"), { recursive: true });
    await fs.mkdir(path.join(brandRoot, "ssot"), { recursive: true });
    await fs.mkdir(path.join(brandRoot, "campaigns", "drafts"), { recursive: true });
    await fs.mkdir(path.join(brandRoot, "campaigns", "news-briefs"), { recursive: true });
    await fs.mkdir(path.join(brandRoot, "memory"), { recursive: true });
    await fs.mkdir(path.join(tmpRoot, "workspace", ".runs"), { recursive: true });
    await fs.mkdir(path.join(tmpRoot, "workspace", "logs"), { recursive: true });

    const secretMetaToken = "EAABsbCS1234567890SecretTokenXYZ";
    const secretTgToken = "123456789:ABCDEFghijKLMNOPqrstUVwxyz";
    const secretSkKey = "sk-proj-SecretOpenAiKey99887766";
    const secretQueryParam = "access_token=EAALiveSecret998877";
    const secretOfficeSession = "office-session-secret-999111222";
    const secretAdAcct = "act_888999000111";
    const secretChatId = "9988776655";
    const secretSsotMarker = "INTERNAL_RAW_SSOT_DO_NOT_LEAK_COGS_022";

    await setActiveBrand(tmpRoot, slug);
    await fs.writeFile(
      path.join(tmpRoot, "workspace", ".office-session.token"),
      secretOfficeSession,
      "utf8"
    );
    await fs.writeFile(
      path.join(tmpRoot, "workspace", "autopilot.config.json"),
      JSON.stringify({
        telegram: { enabled: true, botToken: secretTgToken, ownerChatId: secretChatId },
        nineRouter: { apiKey: secretSkKey },
        all1Browser: { apiKey: "all1-secret-bearer-token" }
      }),
      "utf8"
    );
    await fs.writeFile(
      path.join(brandRoot, "dist", "brand_context.json"),
      JSON.stringify({
        brandSlug: slug,
        brandName: "Nha Khoa Aura",
        complianceLevel: "R1_STRICT",
        products: [{ sku: "IMP-01", name: "Implant", sellingPriceVnd: 15_000_000 }],
        voiceAndVisuals: { hexColors: { primary: "#0D9488" } },
        funnelBlueprint: { industryPack: "PACK_02_LOCAL_CLINIC" }
      }),
      "utf8"
    );
    await fs.writeFile(
      path.join(brandRoot, "ssot", "01-usp.md"),
      `# SSOT\n${secretSsotMarker}\n`,
      "utf8"
    );
    await fs.writeFile(
      path.join(brandRoot, "campaigns", "integrations.local.json"),
      JSON.stringify({
        browserProfileId: "prof-secret-1",
        metaAdsReadOnly: { adAccountId: secretAdAcct, accessToken: secretMetaToken }
      }),
      "utf8"
    );
    await updateAutonomyByOwner(
      brandRoot,
      "SETUP",
      {
        autoPublish: { enabled: true, maxPostsPerDay: 3 },
        autoAds: {
          enabled: true,
          dailyCapVnd: 300_000,
          totalCapVnd: 2_100_000,
          startDate: "2026-11-20",
          endDate: "2026-11-30"
        }
      },
      "SECRET_AUTONOMY_NOTE"
    );
    await saveTrustLadder(brandRoot, {
      brandSlug: slug,
      consecutiveCleanApprovals: 9,
      trustThreshold: 10,
      totalApprovedClean: 9,
      totalEdited: 0,
      totalRejected: 0,
      autoPublishUnlocked: false,
      updatedAt: "2026-11-26T00:00:00.000Z"
    });
    await saveAdsLedger(brandRoot, {
      brandSlug: slug,
      updatedAt: new Date().toISOString(),
      entries: [
        {
          draftId: "draft-1",
          cellId: "MA-H1-A",
          postUrl: "https://www.facebook.com/auraclinic/posts/123456",
          objectStoryId: "111222_123456",
          campaignId: "camp_secret_123",
          adSetId: "adset_secret_123",
          adCreativeId: "cre_secret_123",
          adId: "ad_secret_123",
          currency: "VND",
          dailyBudgetVnd: 300_000,
          durationDays: 7,
          allocatedCapVnd: 2_100_000,
          spendCapSubunits: 2_100_000,
          endTimeIso: "2026-11-30T23:59:59+07:00",
          status: "ACTIVE",
          adSetStatus: "ACTIVE",
          adStatus: "ACTIVE",
          actualSpendVnd: 145_000,
          createdAt: new Date().toISOString()
        }
      ]
    });
    // Real repo writer writes to <brandRoot>/competitors.json (NOT campaigns/competitors.json)
    await saveBrandCompetitors(tmpRoot, slug, {
      targets: [
        {
          domain: "nhakhoabenchmark.vn",
          url: "https://nhakhoabenchmark.vn",
          label: "Benchmark",
          addedAt: "2026-11-26T00:00:00.000Z",
          addedVia: "AUTO_DISCOVERY"
        }
      ],
      excluded: [],
      lastDiscoveryAt: "2026-11-26T08:00:00.000Z"
    });
    // Decoy at wrong path <brandRoot>/campaigns/competitors.json must NEVER be read
    await fs.writeFile(
      path.join(brandRoot, "campaigns", "competitors.json"),
      JSON.stringify({
        targets: [
          {
            domain: "wrong-campaigns-path-decoy.vn",
            url: "https://wrong-campaigns-path-decoy.vn",
            label: "Decoy",
            addedAt: "2026-11-26T00:00:00.000Z",
            addedVia: "AUTO_DISCOVERY"
          }
        ],
        excluded: [],
        lastDiscoveryAt: "2026-11-26T08:00:00.000Z"
      }),
      "utf8"
    );
    await submitDailyNewsBrief(
      tmpRoot,
      slug,
      {
        items: [
          {
            url: "https://suckhoedoisong.vn/bai-viet-1",
            title: "Xu hướng chăm sóc răng miệng 2026",
            publishedAt: new Date().toISOString(),
            quote: "Chăm sóc răng miệng định kỳ mỗi sáu tháng giúp phòng ngừa viêm nha chu bền vững.",
            summary: "Khuyến nghị kiểm tra răng miệng định kỳ 6 tháng.",
            angle: "Nhắc lịch kiểm tra định kỳ"
          }
        ]
      },
      {
        telegramApiBaseUrl: "http://127.0.0.1:9",
        pageReaderOptions: {
          lookupFn: async () => [{ address: "93.184.216.34", family: 4 }],
          fetchFn: async (inputUrl) => {
            const urlStr = String(inputUrl);
            if (urlStr.endsWith("/robots.txt")) {
              return new Response("User-agent: *\nAllow: /\n", {
                status: 200,
                headers: { "content-type": "text/plain" }
              });
            }
            return new Response(
              "<html><body><p>Chăm sóc răng miệng định kỳ mỗi sáu tháng giúp phòng ngừa viêm nha chu bền vững.</p></body></html>",
              { status: 200, headers: { "content-type": "text/html; charset=utf-8" } }
            );
          }
        }
      }
    );
    await saveDraftToQueue(brandRoot, {
      draftId: "draft-1",
      brandSlug: slug,
      agentId: "agent_03_content_matrix",
      dataMode: "REAL",
      directive: "Chuẩn bị bài viết",
      createdAt: "2026-11-26T09:00:00.000Z",
      updatedAt: "2026-11-26T09:10:00.000Z",
      publishMethod: "ALL1_BROWSER_NATIVE_UI_ONLY",
      status: "PUBLISHED_ON_BROWSER",
      cellId: "MA-H1-A",
      originalCaption: "Bài giới thiệu sạch",
      postCaption: `Bài giới thiệu sạch ${secretMetaToken} ${secretTgToken} ${secretSkKey} ${secretQueryParam}`,
      firstCommentFaq: "Giải đáp câu hỏi thường gặp",
      factCheckFlags: [],
      contentHash: "",
      approvedContentHash: null,
      crossReviewScore: 9.1,
      reviewerCritique: "Đạt chuẩn",
      gatePassed: true,
      gateFailureReasons: [],
      workflowBatchId: null,
      hookVariants: [],
      postUrl: "https://www.facebook.com/auraclinic/posts/123456",
      rejectionReason: null,
      boundBrowserProfileName: "Aura",
      boundTargetPageUrl: "https://www.facebook.com/auraclinic"
    });
    await fs.writeFile(
      path.join(tmpRoot, "workspace", "logs", "vp-chay-20261126-090000.log"),
      `doi-thu xong\n${secretMetaToken}\n${secretTgToken}\n${secretSkKey}\n${secretQueryParam}\n`,
      "utf8"
    );
    await fs.writeFile(
      path.join(tmpRoot, "workspace", ".runs", "last-vp-chay.json"),
      JSON.stringify({
        startedAt: "2026-11-26T09:00:00.000Z",
        finishedAt: "2026-11-26T09:12:00.000Z",
        exitCode: 0,
        dryRun: false,
        logPath: "workspace/logs/vp-chay-20261126-090000.log"
      }),
      "utf8"
    );

    const snapshot = await buildViewerSnapshot(tmpRoot);
    const jsonText = JSON.stringify(snapshot);

    // Must contain NO forbidden secret values or internal files
    for (const forbidden of [
      secretMetaToken,
      secretTgToken,
      secretSkKey,
      "EAALiveSecret998877",
      secretOfficeSession,
      secretAdAcct,
      secretChatId,
      secretSsotMarker,
      "SECRET_AUTONOMY_NOTE",
      "camp_secret_123",
      "consecutiveCleanApprovals",
      "all1-secret-bearer-token"
    ]) {
      expect(jsonText).not.toContain(forbidden);
    }

    // Strict top-level allowlist check
    expect(Object.keys(snapshot).sort()).toEqual(
      [
        "activeBrand",
        "ads",
        "competitors",
        "generatedAt",
        "hiddenSections",
        "news",
        "posts",
        "roles",
        "timeline"
      ].sort()
    );

    expect(snapshot.roles?.map((r) => r.roleId)).toEqual(EXPECTED_7_ROLES);
    expect(snapshot.timeline!.length).toBeLessThanOrEqual(100);
    for (const evt of snapshot.timeline!) {
      expect(Object.keys(evt).sort()).toEqual(["timestamp", "title"]);
    }
    expect(snapshot.ads).toEqual({
      totalSpendVnd: 145_000,
      dailyCapVnd: 300_000,
      totalCapVnd: 2_100_000,
      activeCampaignsCount: 1
    });
    expect(snapshot.ads).not.toHaveProperty("spendTodayVnd");
    expect(jsonText).not.toContain("spendTodayVnd");
    expect(snapshot.competitors).toEqual(["nhakhoabenchmark.vn"]);
    expect(jsonText).not.toContain("wrong-campaigns-path-decoy.vn");
    await expect(fs.access(path.join(brandRoot, "competitors.json"))).resolves.toBeUndefined();
    expect(snapshot.news?.items).toEqual([
      { title: "Xu hướng chăm sóc răng miệng 2026", url: "https://suckhoedoisong.vn/bai-viet-1" }
    ]);

    // Test section hiding via workspace/viewer.json
    await fs.writeFile(
      path.join(tmpRoot, "workspace", "viewer.json"),
      JSON.stringify({ version: 1, hiddenSections: { ads: true, competitors: true } }),
      "utf8"
    );
    const hiddenSnap = await buildViewerSnapshot(tmpRoot);
    expect(hiddenSnap.ads).toBeNull();
    expect(hiddenSnap.competitors).toBeNull();
    expect(hiddenSnap.roles).not.toBeNull();
  });

  it("5. locks account for 15 minutes after 5 failed password attempts within 10 minutes", async () => {
    await addViewerUser(tmpRoot, "locked-user", "CorrectPass123");
    let fakeNowMs = 1_760_000_000_000;
    const srv = await startViewerServer({
      rootDir: tmpRoot,
      host: "127.0.0.1",
      port: 4186,
      passwordAuthOptions: {
        nowFn: () => fakeNowMs
      }
    });
    openServers.push(srv);

    // 4 wrong attempts -> 401
    for (let i = 0; i < 4; i++) {
      const r = await fetch(`${srv.baseUrl}/viewer/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "locked-user", password: "WrongPassword!" })
      });
      expect(r.status).toBe(401);
    }

    // 5th wrong attempt -> 429 ACCOUNT_LOCKED
    const r5 = await fetch(`${srv.baseUrl}/viewer/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "locked-user", password: "WrongPassword!" })
    });
    expect(r5.status).toBe(429);

    // Even correct password MUST be rejected while locked
    const duringLock = await fetch(`${srv.baseUrl}/viewer/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "locked-user", password: "CorrectPass123" })
    });
    expect(duringLock.status).toBe(429);

    // After 15 minutes + 1s -> unlocks and accepts correct password
    fakeNowMs += 15 * 60_000 + 1000;
    const afterUnlock = await fetch(`${srv.baseUrl}/viewer/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "locked-user", password: "CorrectPass123" })
    });
    expect(afterUnlock.status).toBe(200);
  });

  it("6. verifies Cloudflare Access JWT via jose (blocks missing, bad sig, wrong aud, expired; allows valid JWT & logs email)", async () => {
    const goodKeys = await generateKeyPair("RS256");
    const badKeys = await generateKeyPair("RS256");
    const goodPubJwk = await exportJWK(goodKeys.publicKey);
    goodPubJwk.kid = "cf-key-1";
    goodPubJwk.alg = "RS256";
    goodPubJwk.use = "sig";

    const localJwks = createLocalJWKSet({ keys: [goodPubJwk] });
    const teamDomain = "https://vanphongai-team.cloudflareaccess.com";
    const expectedAud = "cf-access-aud-tag-123";
    const accessLogPath = path.join(tmpRoot, "workspace", "logs", "viewer-access.log");

    await fs.mkdir(path.join(tmpRoot, "workspace"), { recursive: true });
    await fs.writeFile(
      path.join(tmpRoot, "workspace", "viewer.json"),
      JSON.stringify({
        version: 1,
        authMode: "CLOUDFLARE_ACCESS",
        cloudflareAccess: { teamDomain, aud: expectedAud }
      }),
      "utf8"
    );

    const srv = await startViewerServer({
      rootDir: tmpRoot,
      host: "127.0.0.1",
      port: 4186,
      accessLogPath,
      cloudflareAccess: {
        teamDomain,
        aud: expectedAud,
        keyResolver: localJwks
      }
    });
    openServers.push(srv);

    // Case A: Missing JWT -> 403
    const missingRes = await fetch(`${srv.baseUrl}/viewer/api/snapshot`);
    expect(missingRes.status).toBe(403);

    // Case B: Invalid signature (signed with wrong private key) -> 403
    const badSigJwt = await new SignJWT({ email: "sep@company.vn" })
      .setProtectedHeader({ alg: "RS256", kid: "cf-key-1" })
      .setIssuer(teamDomain)
      .setAudience(expectedAud)
      .setExpirationTime("10m")
      .sign(badKeys.privateKey);
    const badSigRes = await fetch(`${srv.baseUrl}/viewer/api/snapshot`, {
      headers: { "Cf-Access-Jwt-Assertion": badSigJwt }
    });
    expect(badSigRes.status).toBe(403);

    // Case C: Wrong audience -> 403
    const wrongAudJwt = await new SignJWT({ email: "sep@company.vn" })
      .setProtectedHeader({ alg: "RS256", kid: "cf-key-1" })
      .setIssuer(teamDomain)
      .setAudience("wrong-aud-999")
      .setExpirationTime("10m")
      .sign(goodKeys.privateKey);
    const wrongAudRes = await fetch(`${srv.baseUrl}/viewer/api/snapshot`, {
      headers: { "Cf-Access-Jwt-Assertion": wrongAudJwt }
    });
    expect(wrongAudRes.status).toBe(403);

    // Case D: Expired JWT -> 403
    const expiredJwt = await new SignJWT({ email: "sep@company.vn" })
      .setProtectedHeader({ alg: "RS256", kid: "cf-key-1" })
      .setIssuer(teamDomain)
      .setAudience(expectedAud)
      .setIssuedAt(Math.floor(Date.now() / 1000) - 3600)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
      .sign(goodKeys.privateKey);
    const expiredRes = await fetch(`${srv.baseUrl}/viewer/api/snapshot`, {
      headers: { "Cf-Access-Jwt-Assertion": expiredJwt }
    });
    expect(expiredRes.status).toBe(403);

    // Case E: Valid JWT -> 200 and writes email to access log
    const validJwt = await new SignJWT({ email: "sep@company.vn" })
      .setProtectedHeader({ alg: "RS256", kid: "cf-key-1" })
      .setIssuer(teamDomain)
      .setAudience(expectedAud)
      .setExpirationTime("10m")
      .sign(goodKeys.privateKey);
    const validRes = await fetch(`${srv.baseUrl}/viewer/api/snapshot`, {
      headers: { "Cf-Access-Jwt-Assertion": validJwt }
    });
    expect(validRes.status).toBe(200);
    const logContent = await fs.readFile(accessLogPath, "utf8");
    expect(logContent).toContain("identity=sep@company.vn");
  });

  it("7. refuses password via CLI args, hashes passwords with scrypt + salt, and enforces 5-user limit", async () => {
    await expect(
      runCli(["viewer", "add-user", "sep", "PlaintextPasswordArg"], tmpRoot)
    ).rejects.toThrow(/PASSWORD_CLI_ARG_FORBIDDEN/);

    await expect(
      runCli(["viewer", "add-user", "sep", "--password", "PlaintextPasswordArg"], tmpRoot)
    ).rejects.toThrow(/PASSWORD_CLI_ARG_FORBIDDEN/);

    const plainPw = "UniqueSecretPass2026!";
    for (let i = 1; i <= 5; i++) {
      await addViewerUser(tmpRoot, `viewer-${i}`, plainPw);
    }
    await expect(addViewerUser(tmpRoot, "viewer-6", plainPw)).rejects.toThrow(/VIEWER_USER_LIMIT/);

    const authRaw = await fs.readFile(
      path.join(tmpRoot, "workspace", "viewer-auth.json"),
      "utf8"
    );
    expect(authRaw).not.toContain(plainPw);
    const parsed = JSON.parse(authRaw) as {
      users: Array<{ username: string; salt: string; passwordHash: string; role: string }>;
    };
    expect(parsed.users).toHaveLength(5);
    expect(new Set(parsed.users.map((u) => u.salt)).size).toBe(5);
    expect(new Set(parsed.users.map((u) => u.passwordHash)).size).toBe(5);

    await removeViewerUser(tmpRoot, "viewer-5");
    const afterRemove = JSON.parse(
      await fs.readFile(path.join(tmpRoot, "workspace", "viewer-auth.json"), "utf8")
    ) as { users: Array<{ username: string }> };
    expect(afterRemove.users).toHaveLength(4);
  });

  it("8. verifies start-quick-tunnel.ps1 refuses 0 users & never auto-downloads cloudflared, and vp doctor checks loopback/quick-tunnel", async () => {
    const repoRoot = path.resolve(import.meta.dirname, "..", "..");
    const quickTunnelPath = path.join(repoRoot, "scripts", "start-quick-tunnel.ps1");
    const scriptText = await fs.readFile(quickTunnelPath, "utf8");

    expect(scriptText).toContain("cloudflared");
    expect(scriptText).toContain("http://localhost:$Port");
    expect(scriptText).toContain("VIEWER_NO_USERS");
    expect(scriptText).toContain("VIEWER_ACCESS_INCOMPLETE");
    expect(scriptText).not.toMatch(/Invoke-WebRequest|Start-BitsTransfer|winget install|choco install/i);

    // Execute script against empty workspace (0 users) -> must exit non-zero
    const wsDir = path.join(tmpRoot, "workspace");
    await fs.mkdir(wsDir, { recursive: true });
    let exitedNonZero = false;
    try {
      await execFileAsync("powershell.exe", [
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        quickTunnelPath,
        "-WorkspaceDir",
        wsDir
      ]);
    } catch (err) {
      exitedNonZero = true;
      const errOut = String((err as { stderr?: string }).stderr ?? "");
      expect(errOut).toContain("VIEWER_NO_USERS");
    }
    expect(exitedNonZero).toBe(true);

    // vp doctor checks when viewer is enabled: non-loopback office host -> LỖI, Quick Tunnel -> CẢNH BÁO
    await fs.writeFile(
      path.join(wsDir, "viewer.json"),
      JSON.stringify({
        version: 1,
        enabled: true,
        authMode: "PASSWORD",
        host: "127.0.0.1",
        tunnelMode: "QUICK_TUNNEL"
      }),
      "utf8"
    );
    await addViewerUser(tmpRoot, "doc-user", "DoctorTest123");

    const docReport = await runVpDoctor({
      rootDir: tmpRoot,
      skipClaude: true,
      officeHost: "0.0.0.0",
      viewerHost: "127.0.0.1"
    });
    const loopbackRow = docReport.rows.find((r) => r.id === "10B_VIEWER_LOOPBACK");
    const quickTunnelRow = docReport.rows.find((r) => r.id === "10C_VIEWER_QUICK_TUNNEL");
    expect(loopbackRow?.status).toBe("LỖI");
    expect(quickTunnelRow?.status).toBe("CẢNH BÁO");
  });

  it("9. verifies viewer-ui uses textContent (no innerHTML), 5s polling (no SSE), and zero mutating buttons", async () => {
    const repoRoot = path.resolve(import.meta.dirname, "..", "..");
    const [htmlText, jsText] = await Promise.all([
      fs.readFile(path.join(repoRoot, "src", "viewer-ui", "index.html"), "utf8"),
      fs.readFile(path.join(repoRoot, "src", "viewer-ui", "viewer-app.js"), "utf8")
    ]);

    expect(jsText).not.toContain("innerHTML");
    expect(jsText).not.toContain("EventSource");
    expect(jsText).not.toContain("app.js");
    expect(jsText).toContain("5000");
    expect(jsText).toContain("document.hidden");
    expect(jsText).toContain("textContent");
    expect(jsText).toContain("/office-ui/scene-architecture.js");
    expect(jsText).toContain("/office-ui/robots-and-motion.js");
    expect(jsText).not.toContain("spendTodayVnd");
    expect(jsText).not.toContain("ads-spend-today");
    expect(htmlText).toContain("Đã chi tích lũy");
    expect(htmlText).not.toContain("ads-spend-today");
    expect(htmlText).not.toContain("Chi hôm nay");
    expect(htmlText).not.toContain("/api/");
  });

  it("10. revokes active session immediately (401) when user is removed via CLI or password hash changes", async () => {
    await addViewerUser(tmpRoot, "temp-viewer", "MatKhauBanDau123!");
    await addViewerUser(tmpRoot, "keep-viewer", "MatKhauDuPhong456!");

    const srv = await startViewerServer({ rootDir: tmpRoot, host: "127.0.0.1", port: 4186 });
    openServers.push(srv);

    // 1. Login as temp-viewer -> snapshot returns 200
    const loginTemp = await fetch(`${srv.baseUrl}/viewer/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "temp-viewer", password: "MatKhauBanDau123!" })
    });
    expect(loginTemp.status).toBe(200);
    const tempCookie = extractSessionCookie(loginTemp.headers.get("set-cookie"));

    const beforeRemoveRes = await fetch(`${srv.baseUrl}/viewer/api/snapshot`, {
      headers: { Cookie: tempCookie }
    });
    expect(beforeRemoveRes.status).toBe(200);

    // 2. Remove temp-viewer via real CLI command -> active session must immediately return 401
    await runCli(["viewer", "remove-user", "temp-viewer"], tmpRoot);

    const afterRemoveRes = await fetch(`${srv.baseUrl}/viewer/api/snapshot`, {
      headers: { Cookie: tempCookie }
    });
    expect(afterRemoveRes.status).toBe(401);

    // 3. Password hash change check: login as keep-viewer -> rotate password hash -> old session must return 401
    const loginKeep = await fetch(`${srv.baseUrl}/viewer/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "keep-viewer", password: "MatKhauDuPhong456!" })
    });
    expect(loginKeep.status).toBe(200);
    const keepCookie = extractSessionCookie(loginKeep.headers.get("set-cookie"));

    const keepOkRes = await fetch(`${srv.baseUrl}/viewer/api/snapshot`, {
      headers: { Cookie: keepCookie }
    });
    expect(keepOkRes.status).toBe(200);

    await runCli(["viewer", "remove-user", "keep-viewer"], tmpRoot);
    await addViewerUser(tmpRoot, "keep-viewer", "MatKhauDaDoiMoi789!");

    const afterHashChangeRes = await fetch(`${srv.baseUrl}/viewer/api/snapshot`, {
      headers: { Cookie: keepCookie }
    });
    expect(afterHashChangeRes.status).toBe(401);
  });

  it("11. never exposes ownerCommands[].text in timeline or snapshot, showing only 'Chủ gửi lệnh'", async () => {
    const slug = "private-cmd-brand";
    const brandRoot = path.join(tmpRoot, "workspace", "brands", slug);
    await fs.mkdir(path.join(brandRoot, "dist"), { recursive: true });
    await setActiveBrand(tmpRoot, slug);

    const privateOwnerText =
      "PRIVATE_OWNER_CMD_SECRET: Giảm chiết khấu đại lý VIP 18% cho anh Minh 0909888777";
    const createdCmd = await enqueueRemoteOwnerCommand(brandRoot, privateOwnerText, "TELEGRAM");

    const snapshot = await buildViewerSnapshot(tmpRoot);
    const serialized = JSON.stringify(snapshot);

    expect(serialized).not.toContain("PRIVATE_OWNER_CMD_SECRET");
    expect(serialized).not.toContain("0909888777");
    expect(serialized).not.toContain("chiết khấu đại lý VIP");
    expect(snapshot.timeline).toContainEqual({
      title: "Chủ gửi lệnh",
      timestamp: createdCmd.receivedAt
    });
  });

  it("12. derives role currentStep strictly from structured state (never raw log lines) while keeping log filenames in timeline", async () => {
    const slug = "structured-roles-brand";
    const brandRoot = path.join(tmpRoot, "workspace", "brands", slug);
    await fs.mkdir(path.join(brandRoot, "dist"), { recursive: true });
    await fs.mkdir(path.join(tmpRoot, "workspace", ".runs"), { recursive: true });
    await fs.mkdir(path.join(tmpRoot, "workspace", "logs"), { recursive: true });
    await setActiveBrand(tmpRoot, slug);

    const rawJsonLogLine = JSON.stringify({
      type: "result",
      subtype: "success",
      rolesMentioned: "orchestrator doi-thu tin-tuc noi-dung dang-bai quang-cao reviewer",
      rawLogMarker: "RAW_CLAUDE_JSON_LOG_NEVER_EXPOSED_8822"
    });
    const logFileName = "vp-chay-20261126-120000.log";
    await fs.writeFile(
      path.join(tmpRoot, "workspace", "logs", logFileName),
      `${rawJsonLogLine}\n`,
      "utf8"
    );

    const lockStartedIso = new Date().toISOString();
    await fs.writeFile(
      path.join(tmpRoot, "workspace", ".runs", "vp-chay.lock"),
      JSON.stringify({ pid: 12345, startedAt: lockStartedIso }),
      "utf8"
    );

    const snapshot = await buildViewerSnapshot(tmpRoot);
    const serialized = JSON.stringify(snapshot);

    expect(serialized).not.toContain("RAW_CLAUDE_JSON_LOG_NEVER_EXPOSED_8822");
    expect(serialized).not.toContain("rolesMentioned");
    expect(
      snapshot.timeline?.some((evt) => evt.title === `Nhật ký chạy ${logFileName}`)
    ).toBe(true);

    const orchestratorRole = snapshot.roles?.find((r) => r.roleId === "orchestrator");
    expect(orchestratorRole?.status).toBe("RUNNING");
    expect(orchestratorRole?.currentStep).toBe("Đang điều phối chuỗi /vp-chay");

    const repoRoot = path.resolve(import.meta.dirname, "..", "..");
    const snapSource = await fs.readFile(
      path.join(repoRoot, "src", "viewer-server", "viewer-snapshot.ts"),
      "utf8"
    );
    expect(snapSource).not.toContain("inferRoleStepFromLog");
  });

  it("13. refuses non-viewer ports (4173, 4176, or mismatched viewer.json port) in start-quick-tunnel.ps1", async () => {
    const repoRoot = path.resolve(import.meta.dirname, "..", "..");
    const quickTunnelPath = path.join(repoRoot, "scripts", "start-quick-tunnel.ps1");
    const scriptText = await fs.readFile(quickTunnelPath, "utf8");

    expect(scriptText).toContain("VIEWER_PORT_FORBIDDEN");
    expect(scriptText).toContain("ConfiguredViewerPort");

    const wsDir = path.join(tmpRoot, "workspace");
    await fs.mkdir(wsDir, { recursive: true });
    await addViewerUser(tmpRoot, "tunnel-user", "TunnelPass123!");

    for (const forbiddenPort of ["4173", "4176"]) {
      let failed = false;
      try {
        await execFileAsync("powershell.exe", [
          "-NoProfile",
          "-ExecutionPolicy",
          "Bypass",
          "-File",
          quickTunnelPath,
          "-WorkspaceDir",
          wsDir,
          "-Port",
          forbiddenPort
        ]);
      } catch (err) {
        failed = true;
        const stderr = String((err as { stderr?: string }).stderr ?? "");
        expect(stderr).toContain("VIEWER_PORT_FORBIDDEN");
        expect(stderr).toContain(forbiddenPort);
      }
      expect(failed).toBe(true);
    }

    // Custom viewer.json port (4196) -> passing default 4186 must also be rejected
    await fs.writeFile(
      path.join(wsDir, "viewer.json"),
      JSON.stringify({ version: 1, port: 4196, authMode: "PASSWORD" }),
      "utf8"
    );
    let mismatchFailed = false;
    try {
      await execFileAsync("powershell.exe", [
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        quickTunnelPath,
        "-WorkspaceDir",
        wsDir,
        "-Port",
        "4186"
      ]);
    } catch (err) {
      mismatchFailed = true;
      const stderr = String((err as { stderr?: string }).stderr ?? "");
      expect(stderr).toContain("VIEWER_PORT_FORBIDDEN");
      expect(stderr).toContain("4196");
    }
    expect(mismatchFailed).toBe(true);
  });

  it("14. executes scrypt and timingSafeEqual on non-existent username login to prevent timing enumeration", async () => {
    await addViewerUser(tmpRoot, "real-viewer", "RealPassword123!");
    const srv = await startViewerServer({ rootDir: tmpRoot, host: "127.0.0.1", port: 4186 });
    openServers.push(srv);

    const scryptSpy = vi.spyOn(crypto, "scrypt");
    const timingSpy = vi.spyOn(crypto, "timingSafeEqual");
    try {
      const unknownRes = await fetch(`${srv.baseUrl}/viewer/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "nonexistent-account", password: "SomePassword123!" })
      });
      expect(unknownRes.status).toBe(401);
      const unknownBody = (await unknownRes.json()) as { error?: string };
      expect(unknownBody.error).toBe("INVALID_CREDENTIALS");
      expect(scryptSpy).toHaveBeenCalledTimes(1);
      expect(timingSpy).toHaveBeenCalledTimes(1);
    } finally {
      scryptSpy.mockRestore();
      timingSpy.mockRestore();
    }
  });

  it("15. returns strictly { error: 'INTERNAL_ERROR' } on 500 without leaking err.message, logging details via console.error", async () => {
    await addViewerUser(tmpRoot, "err-viewer", "SafePass123!");
    const srv = await startViewerServer({ rootDir: tmpRoot, host: "127.0.0.1", port: 4186 });
    openServers.push(srv);

    const loginRes = await fetch(`${srv.baseUrl}/viewer/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "err-viewer", password: "SafePass123!" })
    });
    const cookiePair = extractSessionCookie(loginRes.headers.get("set-cookie"));

    // Corrupt workspace/viewer.json after startup so buildViewerSnapshot throws inside request handler
    await fs.writeFile(
      path.join(tmpRoot, "workspace", "viewer.json"),
      "{ broken json INTERNAL_SERVER_DETAIL_9911",
      "utf8"
    );

    const errSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const snapRes = await fetch(`${srv.baseUrl}/viewer/api/snapshot`, {
        headers: { Cookie: cookiePair }
      });
      expect(snapRes.status).toBe(500);
      const rawBody = await snapRes.text();
      expect(rawBody).not.toContain("INTERNAL_SERVER_DETAIL_9911");
      expect(rawBody).not.toContain("SyntaxError");
      expect(JSON.parse(rawBody)).toEqual({ error: "INTERNAL_ERROR" });
      expect(errSpy).toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
    }
  });

  it("16. rejects OFFICE_DEFAULT_PORT (4173) in readViewerConfig, startViewerServer, and start-quick-tunnel.ps1 even if set in viewer.json", async () => {
    expect(OFFICE_DEFAULT_PORT).toBe(4173);

    const wsDir = path.join(tmpRoot, "workspace");
    await fs.mkdir(wsDir, { recursive: true });
    await addViewerUser(tmpRoot, "port-guard-user", "PortGuardPass123!");

    // 1. Passing port: 4173 directly to startViewerServer (when viewer.json is absent) -> VIEWER_PORT_FORBIDDEN
    await expect(
      startViewerServer({ rootDir: tmpRoot, host: "127.0.0.1", port: OFFICE_DEFAULT_PORT })
    ).rejects.toThrow(/VIEWER_PORT_FORBIDDEN/);

    // 2. Writing port: 4173 into workspace/viewer.json -> readViewerConfig, startViewerServer, and start-quick-tunnel.ps1 ALL reject
    await fs.writeFile(
      path.join(wsDir, "viewer.json"),
      JSON.stringify({ version: 1, port: OFFICE_DEFAULT_PORT, authMode: "PASSWORD" }),
      "utf8"
    );

    await expect(readViewerConfig(tmpRoot)).rejects.toThrow(/VIEWER_PORT_FORBIDDEN/);
    await expect(startViewerServer({ rootDir: tmpRoot, host: "127.0.0.1" })).rejects.toThrow(
      /VIEWER_PORT_FORBIDDEN/
    );

    const repoRoot = path.resolve(import.meta.dirname, "..", "..");
    const quickTunnelPath = path.join(repoRoot, "scripts", "start-quick-tunnel.ps1");

    for (const extraArgs of [[], ["-Port", String(OFFICE_DEFAULT_PORT)]]) {
      let tunnelExitedWithError = false;
      try {
        await execFileAsync("powershell.exe", [
          "-NoProfile",
          "-ExecutionPolicy",
          "Bypass",
          "-File",
          quickTunnelPath,
          "-WorkspaceDir",
          wsDir,
          ...extraArgs
        ]);
      } catch (err) {
        tunnelExitedWithError = true;
        const stderr = String((err as { stderr?: string }).stderr ?? "");
        expect(stderr).toContain("VIEWER_PORT_FORBIDDEN");
      }
      expect(tunnelExitedWithError).toBe(true);
    }
  });
});
