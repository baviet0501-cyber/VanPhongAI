import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { startOfficeServer, type RunningOfficeServer } from "../src/office-server/server.js";

describe("Phase 4 — Office HTTP + SSE Web Command Center Server", () => {
  let tmpRoot: string;
  let server: RunningOfficeServer | null = null;

  beforeEach(async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-office-test-"));
  });

  afterEach(async () => {
    if (server) {
      await server.close();
      server = null;
    }
    await fs.rm(tmpRoot, { recursive: true, force: true });
  });

  it("starts in Clean First-Run Setup Mode on an empty client PC, supports Demo Bootstrap, Pre-Flight check, and Clean Reset", async () => {
    server = await startOfficeServer({ rootDir: tmpRoot, port: 0 });

    // 1. Fresh client PC starts clean (zero fake demo brand clutter!)
    const emptyStateRes = await fetch(`${server.baseUrl}/api/state`);
    expect(emptyStateRes.status).toBe(200);
    const emptyState = (await emptyStateRes.json()) as {
      needsFirstTimeSetup: boolean;
      activeBrand: string | null;
      brands: unknown[];
      snapshot: unknown;
    };
    expect(emptyState.needsFirstTimeSetup).toBe(true);
    expect(emptyState.activeBrand).toBeNull();
    expect(emptyState.brands).toHaveLength(0);
    expect(emptyState.snapshot).toBeNull();

    // 2. Pre-Flight System Health Doctor & Global Connections work even when activeBrand is null
    const preflightRes = await fetch(`${server.baseUrl}/api/system/preflight`);
    expect(preflightRes.status).toBe(200);
    const preflight = (await preflightRes.json()) as {
      nodeOk: boolean;
      workspaceWritable: boolean;
    };
    expect(preflight.nodeOk).toBe(true);
    expect(preflight.workspaceWritable).toBe(true);

    const connEmptyRes = await fetch(`${server.baseUrl}/api/connections`);
    expect(connEmptyRes.status).toBe(200);
    const connEmpty = (await connEmptyRes.json()) as { activeBrand: string };
    expect(connEmpty.activeBrand).toBe("");

    // 3. Explicit Demo Bootstrap button loads all1-flagship-demo when desired
    const demoBootRes = await fetch(`${server.baseUrl}/api/demo/bootstrap`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": server.sessionToken
      },
      body: "{}"
    });
    expect(demoBootRes.status).toBe(200);

    const stateRes = await fetch(`${server.baseUrl}/api/state`);
    expect(stateRes.status).toBe(200);
    const state = (await stateRes.json()) as {
      needsFirstTimeSetup: boolean;
      activeBrand: string;
      brands: Array<{ brandSlug: string; brandName: string; primaryHex: string }>;
      snapshot: {
        brandContext: {
          brandName: string;
          voiceAndVisuals: { hexColors: { primary: string } };
        };
        ssotFiles: Array<{ fileName: string; content: string }>;
        latestWorkflowBatch: { batchId: string; items: unknown[] } | null;
        latestAdsDiagnostics: { tcplUsed: number; decisions: unknown[] } | null;
        ownerInbox: { escalations: Array<{ id: string; status: string }> };
      };
    };

    expect(state.needsFirstTimeSetup).toBe(false);
    expect(state.activeBrand).toBe("all1-flagship-demo");
    expect(state.brands.length).toBe(1);
    expect(state.snapshot.ssotFiles.length).toBe(5);
    expect(state.snapshot.latestWorkflowBatch).not.toBeNull();
    expect(state.snapshot.latestAdsDiagnostics).not.toBeNull();
    expect(state.snapshot.ownerInbox.escalations.length).toBeGreaterThanOrEqual(1);

    // Offline Three.js ES module & OrbitControls + UI assets served cleanly
    const threeRes = await fetch(`${server.baseUrl}/vendor/three/build/three.module.js`);
    expect(threeRes.status).toBe(200);
    expect(threeRes.headers.get("content-type")).toContain("javascript");

    const orbitRes = await fetch(
      `${server.baseUrl}/vendor/three/examples/jsm/controls/OrbitControls.js`
    );
    expect(orbitRes.status).toBe(200);

    // PBR Addons (RoomEnvironment, RoundedBoxGeometry, RectAreaLightUniformsLib, EffectComposer, UnrealBloomPass)
    for (const addonPath of [
      "environments/RoomEnvironment.js",
      "geometries/RoundedBoxGeometry.js",
      "lights/RectAreaLightUniformsLib.js",
      "postprocessing/EffectComposer.js",
      "postprocessing/UnrealBloomPass.js",
      "postprocessing/OutputPass.js"
    ]) {
      const addonRes = await fetch(`${server.baseUrl}/vendor/three/examples/jsm/${addonPath}`);
      expect(addonRes.status).toBe(200);
    }

    const htmlRes = await fetch(`${server.baseUrl}/`);
    expect(htmlRes.status).toBe(200);
    expect(await htmlRes.text()).toContain("Văn Phòng Kính AI");

    // Path traversal blocked
    const evilRes = await fetch(`${server.baseUrl}/vendor/three/..%2F..%2Fpackage.json`);
    expect(evilRes.status).toBeGreaterThanOrEqual(400);

    // 4. Delete Brand / Reset Clean returns PC back to Clean First-Run Setup Mode
    const badDel = await fetch(`${server.baseUrl}/api/brands/delete`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": server.sessionToken
      },
      body: JSON.stringify({ brandSlug: "../evil" })
    });
    expect(badDel.status).toBe(400);

    const delRes = await fetch(`${server.baseUrl}/api/brands/delete`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": server.sessionToken
      },
      body: JSON.stringify({ brandSlug: "all1-flagship-demo" })
    });
    expect(delRes.status).toBe(200);
    const delJson = (await delRes.json()) as { needsFirstTimeSetup: boolean };
    expect(delJson.needsFirstTimeSetup).toBe(true);
  });

  it("onboards a new brand in 2 steps via Web API (without website, using structuredSkus + uploadedFiles), switches brands, and enforces BrandIsolationError", async () => {
    server = await startOfficeServer({ rootDir: tmpRoot, port: 0 });
    await fetch(`${server.baseUrl}/api/demo/bootstrap`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": server.sessionToken
      },
      body: "{}"
    });

    const reconRes = await fetch(`${server.baseUrl}/api/brands/recon-preview`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": server.sessionToken
      },
      body: JSON.stringify({
        brandSlug: "serum-aha-lab",
        uspText: "Phục hồi da nhạy cảm dịu nhẹ chuẩn phòng lab, đổi trả 14 ngày",
        structuredSkus: [
          { name: "Serum AHA Phục Hồi 30ml", priceVnd: 420_000 },
          { name: "Kem Dưỡng Khóa Ẩm B5 50g", priceVnd: 360_000 }
        ],
        uploadedFiles: [
          {
            fileName: "chinh-sach-cskh.md",
            content: "Bằng chứng: Hoàn tiền trong 14 ngày nếu kích ứng theo phiếu theo dõi da."
          }
        ]
      })
    });
    expect(reconRes.status).toBe(200);
    const reconJson = (await reconRes.json()) as {
      deltaQuestions: Array<{ id: string }>;
      funnelBlueprint: { industryPack: string };
    };
    expect(reconJson.deltaQuestions.length).toBeGreaterThanOrEqual(4);

    const compileRes = await fetch(`${server.baseUrl}/api/brands/compile`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": server.sessionToken
      },
      body: JSON.stringify({
        brandSlug: "serum-aha-lab",
        brandNameOverride: "Serum AHA Lab",
        primaryHex: "#E11D48",
        cogsRatio: 0.28,
        codReturnRate: 0.08,
        replenishmentCycleDays: 30,
        teamReviewerMode: "FULL_TEAM"
      })
    });
    expect(compileRes.status).toBe(200);
    const compileJson = (await compileRes.json()) as {
      activeBrand: string;
      snapshot: {
        brandContext: {
          brandName: string;
          products: Array<{ name: string; sellingPriceVnd: number }>;
          voiceAndVisuals: { hexColors: { primary: string } };
        };
      };
    };
    expect(compileJson.activeBrand).toBe("serum-aha-lab");
    expect(compileJson.snapshot.brandContext.brandName).toBe("Serum AHA Lab");
    expect(compileJson.snapshot.brandContext.voiceAndVisuals.hexColors.primary).toBe("#E11D48");
    expect(
      compileJson.snapshot.brandContext.products.some((p) => p.sellingPriceVnd === 420_000)
    ).toBe(true);

    // Switch back to all1-flagship-demo
    const switchRes = await fetch(`${server.baseUrl}/api/brands/switch`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": server.sessionToken
      },
      body: JSON.stringify({ brandSlug: "all1-flagship-demo" })
    });
    expect(switchRes.status).toBe(200);

    // Block malicious brand slug
    const badSwitch = await fetch(`${server.baseUrl}/api/brands/switch`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": server.sessionToken
      },
      body: JSON.stringify({ brandSlug: "../escape" })
    });
    expect(badSwitch.status).toBe(400);
  });

  it("resolves Owner Inbox escalations, routes Web CAO commands, snapshots SSOT edits, and diagnoses uploaded Meta Ads CSV", async () => {
    server = await startOfficeServer({ rootDir: tmpRoot, port: 0 });
    await fetch(`${server.baseUrl}/api/demo/bootstrap`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": server.sessionToken
      },
      body: "{}"
    });

    const initial = (await (await fetch(`${server.baseUrl}/api/state`)).json()) as {
      snapshot: { ownerInbox: { escalations: Array<{ id: string; status: string }> } };
    };
    const escId = initial.snapshot.ownerInbox.escalations[0]!.id;

    // 1. Approve Owner Inbox item
    const resolveRes = await fetch(`${server.baseUrl}/api/inbox/resolve`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": server.sessionToken
      },
      body: JSON.stringify({
        escalationId: escId,
        decision: "APPROVED",
        note: "Đồng ý phương án cắt lỗ từ bàn điều hành 3D"
      })
    });
    expect(resolveRes.status).toBe(200);
    const resolveJson = (await resolveRes.json()) as { resolved: { status: string } };
    expect(resolveJson.resolved.status).toBe("APPROVED");

    // 2. Dispatch CAO natural-language command from Web Office
    const cmdRes = await fetch(`${server.baseUrl}/api/inbox/command`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": server.sessionToken
      },
      body: JSON.stringify({
        text: "Đẩy mạnh loạt kịch bản bóc tách nỗi đau hoàn đơn cho chiến dịch tuần này",
        budgetVnd: 6_000_000
      })
    });
    expect(cmdRes.status).toBe(200);
    const cmdJson = (await cmdRes.json()) as {
      command: { source: string };
      routing: { status: string; tasks: Array<{ taskId: string }> };
    };
    expect(cmdJson.command.source).toBe("WEB_OFFICE");
    expect(cmdJson.routing.status).toBe("PLANNED");
    expect(cmdJson.routing.tasks.length).toBeGreaterThanOrEqual(3);

    // 3. Edit SSOT file safely with automatic .history backup
    const ssotRes = await fetch(`${server.baseUrl}/api/ssot/update`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": server.sessionToken
      },
      body: JSON.stringify({
        fileName: "01-business-and-usp.md",
        content: "# 01. Định Vị Thương Hiệu Đã Cập Nhật Trên Web\n- USP: Chuẩn hóa toàn trình.\n"
      })
    });
    expect(ssotRes.status).toBe(200);
    const ssotJson = (await ssotRes.json()) as { backupPath: string; brainLint: { clean: boolean } };
    expect(ssotJson.backupPath).toContain(".history");
    expect(ssotJson.brainLint.clean).toBe(true);

    // Block SSOT path traversal
    const badSsot = await fetch(`${server.baseUrl}/api/ssot/update`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": server.sessionToken
      },
      body: JSON.stringify({
        fileName: "../manifest.json",
        content: "{}"
      })
    });
    expect(badSsot.status).toBe(400);

    // 4. Upload Meta Ads CSV directly via Web API
    const csvSample = [
      "Tên quảng cáo,Số tiền đã chi tiêu (VND),Lượt hiển thị,Nhấp liên kết ra bên ngoài,Phát video trong tối thiểu 3 giây,Kết quả,Tần suất,Số ngày chạy",
      "Video MA-H1-A Thắng Lớn,450000,18000,390,7200,12,1.3,7",
      "Video MA-H3-C Lỗ Nặng,620000,9000,55,1400,1,2.9,8"
    ].join("\n");

    const adsRes = await fetch(`${server.baseUrl}/api/ads/diagnose-csv`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": server.sessionToken
      },
      body: JSON.stringify({ csvContent: csvSample, tcplOverride: 80_000 })
    });
    expect(adsRes.status).toBe(200);
    const adsJson = (await adsRes.json()) as {
      tcplUsed: number;
      decisions: Array<{ action: string }>;
      escalationsTriggered: number;
    };
    expect(adsJson.tcplUsed).toBe(80_000);
    expect(adsJson.decisions.length).toBe(2);
    expect(adsJson.escalationsTriggered).toBeGreaterThanOrEqual(1);
  });

  it("streams live SSE events when simulating the 24/7 4-Tier sales demo cycle", async () => {
    server = await startOfficeServer({ rootDir: tmpRoot, port: 0 });
    await fetch(`${server.baseUrl}/api/demo/bootstrap`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": server.sessionToken
      },
      body: "{}"
    });

    const abortController = new AbortController();
    const sseRes = await fetch(`${server.baseUrl}/api/events`, {
      signal: abortController.signal
    });
    expect(sseRes.status).toBe(200);
    expect(sseRes.headers.get("content-type")).toContain("text/event-stream");

    const reader = sseRes.body!.getReader();
    const decoder = new TextDecoder();
    let collected = "";

    const simRes = await fetch(`${server.baseUrl}/api/demo/simulate-cycle`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VP-Session-Token": server.sessionToken
      },
      body: JSON.stringify({ stepDelayMs: 10 })
    });
    expect(simRes.status).toBe(200);

    for (let i = 0; i < 12; i++) {
      const { value, done } = await reader.read();
      if (done) break;
      collected += decoder.decode(value, { stream: true });
      if (collected.includes("demo_completed")) break;
    }

    abortController.abort();
    expect(collected).toContain("demo_step");
    expect(collected).toContain("demo_completed");
  });
});
