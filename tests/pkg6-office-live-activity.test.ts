import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createVanPhongMcpServer } from "../src/mcp/server.js";
import { initBrandVault, setActiveBrand } from "../src/brain/vault.js";
import { runBrandAutoRecon } from "../src/onboarding/auto-recon.js";
import { compileBrandBrain } from "../src/onboarding/brand-compiler.js";
import {
  AGENT_ROSTER,
  REAL_ROLE_IDS,
  getRosterByRoleId
} from "../src/agents/agent-roster.js";
import {
  ACTIVITY_LOG_REL,
  ACTIVITY_SILENT_TOOLS,
  TOOL_ACTIVITY_SPECS,
  appendAgentActivity,
  describeToolActivity,
  readAgentActivitySince,
  resolveRobotIdForRole
} from "../src/brain/activity-log.js";
import {
  createActivityWatcherState,
  pollActivityOnce
} from "../src/office-server/activity-watcher.js";
import { OfficeEventBus } from "../src/office-server/office-state.js";

describe("Package 6 — Live 3D Office Activity Log, Role Mapping, Zero Argument Leakage & Log Rotation", () => {
  let tmpRoot = "";
  let brandRoot = "";
  let client: Client | null = null;

  beforeEach(async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-pkg6-activity-"));
    const paths = await initBrandVault(tmpRoot, "live-office-brand");
    await setActiveBrand(tmpRoot, "live-office-brand");
    brandRoot = paths.brandRoot;

    await fs.writeFile(
      path.join(paths.inputDir, "brief.md"),
      "# Thương hiệu Văn Phòng Sống Động\n- SKU: SP-01 | Tên: Gói Dịch Vụ Tiêu Chuẩn | Giá bán: 450000\n",
      "utf8"
    );
    const audit = await runBrandAutoRecon(brandRoot);
    await compileBrandBrain(brandRoot, audit, { brandSlug: "live-office-brand" });

    const server = createVanPhongMcpServer(tmpRoot);
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: "pkg6-test-client", version: "1.0.0" }, { capabilities: {} });
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  });

  afterEach(async () => {
    if (client) {
      await client.close().catch(() => undefined);
      client = null;
    }
    if (tmpRoot) {
      await fs.rm(tmpRoot, { recursive: true, force: true }).catch(() => undefined);
    }
  });

  it("1. maps every MCP tool to a valid roleId and robotId from src/agents/agent-roster.ts", async () => {
    const validRoles = new Set<string>(REAL_ROLE_IDS);
    const validRobots = new Set<string>(AGENT_ROSTER.map((r) => r.robotId));

    const { tools } = await client!.listTools();
    for (const t of tools) {
      if (ACTIVITY_SILENT_TOOLS.has(t.name)) continue;
      expect(
        TOOL_ACTIVITY_SPECS[t.name],
        `MCP tool "${t.name}" must have an explicit fixed entry in TOOL_ACTIVITY_SPECS`
      ).toBeDefined();

      const spec = describeToolActivity(t.name);
      expect(validRoles.has(spec.roleId)).toBe(true);
      expect(spec.label.trim().length).toBeGreaterThan(3);

      const rosterEntry = getRosterByRoleId(spec.roleId);
      expect(rosterEntry).toBeDefined();
      const robotId = resolveRobotIdForRole(spec.roleId);
      expect(validRobots.has(robotId)).toBe(true);
    }

    // Key `/vp-chay` specialist role assignments
    expect(describeToolActivity("competitors_discovery_submit").roleId).toBe("doi-thu");
    expect(describeToolActivity("news_submit_brief").roleId).toBe("tin-tuc");
    expect(describeToolActivity("content_submit_matrix").roleId).toBe("noi-dung");
    expect(describeToolActivity("post_submit_draft").roleId).toBe("reviewer");
    expect(describeToolActivity("post_publish_draft").roleId).toBe("dang-bai");
    expect(describeToolActivity("ads_launch_for_post").roleId).toBe("quang-cao");
    expect(describeToolActivity("emergency_stop").roleId).toBe("orchestrator");
  });

  it("2. logs only fixed fields (tool, roleId, label, durationMs, errorCode), leaks ZERO arguments/content/secrets, and writes nothing on /vp-baocao tools", async () => {
    const activityPath = path.join(brandRoot, ...ACTIVITY_LOG_REL.split("/"));

    // 1. Read-only `/vp-baocao` tools (`report_summary`, `autonomy_get`) MUST NOT create or write `activity.jsonl`
    await client!.callTool({ name: "report_summary", arguments: {} });
    await client!.callTool({ name: "autonomy_get", arguments: {} });
    await expect(fs.access(activityPath)).rejects.toThrow();

    // 2. Call tools with sensitive-looking strings, captions, URLs, and invalid inputs
    const secretSentinel = "SECRET_SENTINEL_EAA1234567890ABCDEF_DO_NOT_LOG";
    const captionSentinel = "CAPTION_SENTINEL_NOI_DUNG_BAI_VIET_RIENG_TU_999";
    await client!.callTool({
      name: "lint_copy_gates",
      arguments: {
        text: `${captionSentinel} ${secretSentinel}`,
        complianceLevel: "R1_STRICT"
      }
    });

    // Trigger a Zod validation failure carrying sensitive values inside arguments
    await client!.callTool({
      name: "competitors_add",
      arguments: {
        name: secretSentinel,
        websiteUrl: `not-a-url-${captionSentinel}`
      }
    });

    const rawLog = await fs.readFile(activityPath, "utf8");
    expect(rawLog).not.toContain(secretSentinel);
    expect(rawLog).not.toContain(captionSentinel);
    expect(rawLog).not.toContain("EAA1234567890");

    const lines = rawLog
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l) as Record<string, unknown>);
    expect(lines).toHaveLength(4); // start+end for lint_copy_gates, start+end for competitors_add

    const allowedKeys = new Set([
      "at",
      "phase",
      "tool",
      "roleId",
      "label",
      "ok",
      "durationMs",
      "errorCode"
    ]);
    for (const entry of lines) {
      for (const k of Object.keys(entry)) {
        expect(allowedKeys.has(k), `Unexpected key "${k}" in activity.jsonl`).toBe(true);
      }
    }

    expect(lines[0]).toMatchObject({
      phase: "start",
      tool: "lint_copy_gates",
      roleId: "noi-dung",
      label: "Chạy cổng lint-copy"
    });
    expect(lines[1]).toMatchObject({
      phase: "end",
      tool: "lint_copy_gates",
      roleId: "noi-dung",
      ok: true
    });
    expect(lines[3]).toMatchObject({
      phase: "end",
      tool: "competitors_add",
      roleId: "doi-thu",
      ok: false,
      errorCode: "INVALID_TOOL_INPUT"
    });
  });

  it("3. rotates activity.jsonl cleanly when exceeding maxBytes and emits SSE agent_activity + vp_chay_run events via ActivityWatcher", async () => {
    const activityPath = path.join(brandRoot, ...ACTIVITY_LOG_REL.split("/"));
    const watcherState = await createActivityWatcherState(tmpRoot);
    const bus = new OfficeEventBus();
    const emittedEvents: Array<{ type: string; payload: Record<string, unknown> }> = [];
    bus.subscribe((evt) => {
      emittedEvents.push({ type: evt.type, payload: evt.payload });
    });

    // Simulate `/vp-chay` lock creation + MCP activity entries + rotation under a tight 450-byte cap
    const runsDir = path.join(tmpRoot, "workspace", ".runs");
    await fs.mkdir(runsDir, { recursive: true });
    await fs.writeFile(path.join(runsDir, "vp-chay.lock"), '{"pid":1234}', "utf8");

    const smallCapBytes = 450;
    for (let i = 0; i < 6; i++) {
      await appendAgentActivity(
        brandRoot,
        {
          at: new Date(Date.now() + i * 10).toISOString(),
          phase: i % 2 === 0 ? "start" : "end",
          tool: "competitor_fetch_page",
          roleId: "doi-thu",
          label: "Đọc trang đối thủ",
          ...(i % 2 === 1 ? { ok: true, durationMs: 120 } : {})
        },
        smallCapBytes
      );
    }

    // Verify rotation created `activity.jsonl.1` and kept `activity.jsonl` <= smallCapBytes
    const [activeStat, rotatedStat] = await Promise.all([
      fs.stat(activityPath),
      fs.stat(`${activityPath}.1`)
    ]);
    expect(activeStat.size).toBeLessThanOrEqual(smallCapBytes);
    expect(rotatedStat.size).toBeGreaterThan(0);

    // Watcher resets offset seamlessly after rotation and emits `vp_chay_run` STARTED + `agent_activity` with `robotId: "agent_02_competitor_spy"`
    await pollActivityOnce(tmpRoot, watcherState, bus);
    expect(emittedEvents.some((e) => e.type === "vp_chay_run" && e.payload.phase === "STARTED")).toBe(
      true
    );
    const actEvt = emittedEvents.find((e) => e.type === "agent_activity");
    expect(actEvt?.payload).toMatchObject({
      tool: "competitor_fetch_page",
      roleId: "doi-thu",
      robotId: "agent_02_competitor_spy",
      agentId: "agent_02_competitor_spy"
    });

    // Simulate `/vp-chay` completion
    await fs.rm(path.join(runsDir, "vp-chay.lock"), { force: true });
    await fs.writeFile(
      path.join(runsDir, "last-vp-chay.json"),
      JSON.stringify({
        startedAt: "2026-11-27T01:00:00.000Z",
        finishedAt: "2026-11-27T01:05:00.000Z",
        exitCode: 0,
        dryRun: false
      }),
      "utf8"
    );
    await pollActivityOnce(tmpRoot, watcherState, bus);
    expect(
      emittedEvents.some(
        (e) => e.type === "vp_chay_run" && e.payload.phase === "FINISHED" && e.payload.exitCode === 0
      )
    ).toBe(true);

    // Also verify `readAgentActivitySince` restarts from 0 when prior offset > current rotated size
    const reread = await readAgentActivitySince(activityPath, 999_999);
    expect(reread.entries.length).toBeGreaterThan(0);
  });
});
