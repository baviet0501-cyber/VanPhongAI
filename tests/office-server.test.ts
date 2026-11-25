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

  it("bootstraps all1-flagship-demo on an empty workspace and serves Three.js vendor safely", async () => {
    server = await startOfficeServer({ rootDir: tmpRoot, port: 0 });

    const stateRes = await fetch(`${server.baseUrl}/api/state`);
    expect(stateRes.status).toBe(200);
    const state = (await stateRes.json()) as {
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
  });

  it("onboards a new brand in 2 steps via Web API, switches brands, and enforces BrandIsolationError", async () => {
    server = await startOfficeServer({ rootDir: tmpRoot, port: 0 });

    const reconRes = await fetch(`${server.baseUrl}/api/brands/recon-preview`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        brandSlug: "serum-aha-lab",
        rawProductNotes:
          "# Serum AHA Phục Hồi\n- SKU: SERUM-30ML | Giá bán: 420.000 VND\nMỹ phẩm chăm sóc da chu kỳ mua lại 30 ngày."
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
      headers: { "Content-Type": "application/json" },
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
      snapshot: { brandContext: { brandName: string; voiceAndVisuals: { hexColors: { primary: string } } } };
    };
    expect(compileJson.activeBrand).toBe("serum-aha-lab");
    expect(compileJson.snapshot.brandContext.brandName).toBe("Serum AHA Lab");
    expect(compileJson.snapshot.brandContext.voiceAndVisuals.hexColors.primary).toBe("#E11D48");

    // Switch back to all1-flagship-demo
    const switchRes = await fetch(`${server.baseUrl}/api/brands/switch`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ brandSlug: "all1-flagship-demo" })
    });
    expect(switchRes.status).toBe(200);

    // Block malicious brand slug
    const badSwitch = await fetch(`${server.baseUrl}/api/brands/switch`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ brandSlug: "../escape" })
    });
    expect(badSwitch.status).toBe(400);
  });

  it("resolves Owner Inbox escalations, routes Web CAO commands, snapshots SSOT edits, and diagnoses uploaded Meta Ads CSV", async () => {
    server = await startOfficeServer({ rootDir: tmpRoot, port: 0 });

    const initial = (await (await fetch(`${server.baseUrl}/api/state`)).json()) as {
      snapshot: { ownerInbox: { escalations: Array<{ id: string; status: string }> } };
    };
    const escId = initial.snapshot.ownerInbox.escalations[0]!.id;

    // 1. Approve Owner Inbox item
    const resolveRes = await fetch(`${server.baseUrl}/api/inbox/resolve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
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
      headers: { "Content-Type": "application/json" },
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
      headers: { "Content-Type": "application/json" },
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
      headers: { "Content-Type": "application/json" },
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
      headers: { "Content-Type": "application/json" },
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
      headers: { "Content-Type": "application/json" },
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
