import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  getRobotMapFilePath,
  guessRobotIdForBot,
  mergeRobotMapForSave,
  readRobotMapFile,
  resolveRobotMap,
  ROBOT_IDS,
  validateRobotMapInput,
  writeRobotMapFileAtomic
} from "../office3d/server/robot-map.js";
import {
  createOffice3dServer,
  TOKEN_HEADER,
  type RunningOffice3dServer
} from "../office3d/server/server.js";

describe("[K5] office3d/server/robot-map.ts & /api/robots", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      if (fn) await fn();
    }
  });

  it("keeps the 11 server robot IDs in exact sync with OFFICE_ROSTER in robots-and-motion.js", async () => {
    const uiFile = path.resolve(process.cwd(), "office3d", "ui", "robots-and-motion.js");
    const content = await fs.readFile(uiFile, "utf8");
    const rosterMatch = content.match(/export const OFFICE_ROSTER\s*=\s*\[([\s\S]*?)\n\];/);
    expect(rosterMatch).not.toBeNull();

    const uiIds = Array.from(rosterMatch![1]!.matchAll(/\bid:\s*['"]([^'"]+)['"]/g)).map(
      (m) => m[1]!
    );

    expect(uiIds).toHaveLength(11);
    expect(ROBOT_IDS).toHaveLength(11);
    expect(new Set(ROBOT_IDS)).toEqual(new Set(uiIds));
    expect(ROBOT_IDS).toEqual(uiIds);
  });

  it("auto-guesses all 11 ebook roles + default/chief MausBot and leaves duplicate robot slots empty (null)", () => {
    const ebookCases: Array<{ bot: { id: string; name: string; defaultBot?: Record<string, unknown>; chiefOfStaff?: boolean }; expected: string }> = [
      { bot: { id: "b1", name: "Trợ lý điều hành" }, expected: "cao" },
      { bot: { id: "b2", name: "Nghiên cứu thị trường" }, expected: "agent_02_competitor_spy" },
      { bot: { id: "b3", name: "Product Maker" }, expected: "agent_01_brand_architect" },
      { bot: { id: "b4", name: "Content" }, expected: "agent_03_content_matrix" },
      { bot: { id: "b5", name: "Copywriter" }, expected: "agent_tin_tuc" },
      { bot: { id: "b6", name: "Media" }, expected: "agent_04_workflow_packager" },
      { bot: { id: "b7", name: "Social Media" }, expected: "agent_05_browser_publisher" },
      { bot: { id: "b8", name: "Quảng cáo" }, expected: "agent_06_ads_performance" },
      { bot: { id: "b9", name: "Chốt sale" }, expected: "agent_07_chat_closer" },
      { bot: { id: "b10", name: "Kế toán" }, expected: "agent_08_care_bowtie" },
      { bot: { id: "b11", name: "Tech" }, expected: "reviewer" }
    ];

    for (const c of ebookCases) {
      expect(guessRobotIdForBot(c.bot)).toBe(c.expected);
    }

    // Default bot and chiefOfStaff -> cao even with arbitrary name
    expect(guessRobotIdForBot({ name: "Mochi", defaultBot: {} })).toBe("cao");
    expect(guessRobotIdForBot({ name: "Sếp", chiefOfStaff: true })).toBe("cao");
    expect(guessRobotIdForBot({ name: "Chief" })).toBe("cao");

    // Live 4 MausBot bots from section 2.3
    const live4 = resolveRobotMap(
      [
        { id: "m1", name: "MausBot", defaultBot: {} },
        { id: "m2", name: "Quảng cáo" },
        { id: "m3", name: "Nội dung" },
        { id: "m4", name: "Đối thủ" }
      ],
      {}
    );
    expect(live4).toEqual({
      m1: "cao",
      m2: "agent_06_ads_performance",
      m3: "agent_03_content_matrix",
      m4: "agent_02_competitor_spy"
    });

    // Collision: two Content bots -> second becomes null
    const collision = resolveRobotMap(
      [
        { id: "c1", name: "Nội dung 1" },
        { id: "c2", name: "Content 2" }
      ],
      {}
    );
    expect(collision).toEqual({
      c1: "agent_03_content_matrix",
      c2: null
    });

    // Saved explicit null is respected and not overwritten by auto-guess
    const withExplicitNull = resolveRobotMap(
      [{ id: "c1", name: "Nội dung" }],
      { c1: null }
    );
    expect(withExplicitNull).toEqual({ c1: null });
  });

  it("blocks unknown robotIds and duplicate robot assignments", () => {
    expect(validateRobotMapInput({ b1: "unknown_robot" }).ok).toBe(false);
    expect(validateRobotMapInput({ b1: "cao", b2: "cao" }).ok).toBe(false);
    expect(validateRobotMapInput({ b1: "cao", b2: null })).toEqual({
      ok: true,
      map: { b1: "cao", b2: null }
    });
  });

  it("persists workspace/mausbot-robots.json atomically and exposes GET /api/robots + token-guarded POST /api/robots/save", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-k5-root-"));
    cleanups.push(() => fs.rm(tmpRoot, { recursive: true, force: true }));

    await writeRobotMapFileAtomic(tmpRoot, { "bot-1": "cao" });
    expect(await readRobotMapFile(tmpRoot)).toEqual({ "bot-1": "cao" });

    const srv: RunningOffice3dServer = await createOffice3dServer({
      rootDir: tmpRoot,
      port: 0,
      enableMausBotBridge: false,
      getBotsOverride: () => [
        { id: "bot-1", name: "MausBot", threadId: "t1", defaultBot: {} },
        { id: "bot-2", name: "Nội dung", threadId: "t2" }
      ]
    });
    cleanups.push(() => srv.close());

    // GET /api/robots returns bots, resolved map, and 11 robots
    const getRes = await fetch(`${srv.baseUrl}/api/robots`);
    expect(getRes.status).toBe(200);
    const data = (await getRes.json()) as {
      bots: Array<{ id: string; name: string }>;
      map: Record<string, string | null>;
      robots: Array<{ id: string }>;
    };
    expect(data.bots).toHaveLength(2);
    expect(data.robots).toHaveLength(11);
    expect(data.map).toEqual({
      "bot-1": "cao",
      "bot-2": "agent_03_content_matrix"
    });

    // POST without token -> 403
    const noTokenRes = await fetch(`${srv.baseUrl}/api/robots/save`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ map: { "bot-1": "cao" } })
    });
    expect(noTokenRes.status).toBe(403);

    // POST with unknown robotId -> 400
    const badRobotRes = await fetch(`${srv.baseUrl}/api/robots/save`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        [TOKEN_HEADER]: srv.token
      },
      body: JSON.stringify({ map: { "bot-1": "robot_la_123" } })
    });
    expect(badRobotRes.status).toBe(400);

    // POST with valid mapping -> 200 and persisted on disk
    const saveRes = await fetch(`${srv.baseUrl}/api/robots/save`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        [TOKEN_HEADER]: srv.token
      },
      body: JSON.stringify({
        map: {
          "bot-1": "cao",
          "bot-2": "agent_tin_tuc"
        }
      })
    });
    expect(saveRes.status).toBe(200);

    const diskContent = JSON.parse(
      await fs.readFile(getRobotMapFilePath(tmpRoot), "utf8")
    ) as { version: number; map: Record<string, string | null> };
    expect(diskContent).toEqual({
      version: 1,
      map: {
        "bot-1": "cao",
        "bot-2": "agent_tin_tuc"
      }
    });
  });

  it("[S1] ignores absent bots in resolveRobotMap and /api/robots, and clears conflicting absent robots on save", async () => {
    // 1. file { old: Biên Kịch }, bot hiện có [new "Nội dung"] -> new được đoán Biên Kịch, old không xuất hiện
    const resolved = resolveRobotMap(
      [{ id: "new", name: "Nội dung" }],
      { old: "agent_03_content_matrix" }
    );
    expect(resolved).toEqual({ new: "agent_03_content_matrix" });
    expect("old" in resolved).toBe(false);

    // 2. mergeRobotMapForSave giữ absent bot không trùng, xoá (null) absent bot trùng robot
    expect(
      mergeRobotMapForSave(
        { old: "agent_03_content_matrix", otherOld: "cao" },
        { new: "agent_03_content_matrix" },
        new Set(["new"])
      )
    ).toEqual({
      new: "agent_03_content_matrix",
      old: null,
      otherOld: "cao"
    });

    // 3. Tích hợp GET /api/robots + POST /api/robots/save khi file còn bot cũ
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-s1-root-"));
    cleanups.push(() => fs.rm(tmpRoot, { recursive: true, force: true }));

    await writeRobotMapFileAtomic(tmpRoot, {
      old: "agent_03_content_matrix",
      otherOld: "cao"
    });

    const srv: RunningOffice3dServer = await createOffice3dServer({
      rootDir: tmpRoot,
      port: 0,
      enableMausBotBridge: false,
      getBotsOverride: () => [{ id: "new", name: "Nội dung", threadId: "t-new" }]
    });
    cleanups.push(() => srv.close());

    const getRes = await fetch(`${srv.baseUrl}/api/robots`);
    expect(getRes.status).toBe(200);
    const getBody = (await getRes.json()) as {
      bots: Array<{ id: string }>;
      map: Record<string, string | null>;
    };
    expect(getBody.bots.map((b) => b.id)).toEqual(["new"]);
    expect(getBody.map).toEqual({ new: "agent_03_content_matrix" });
    expect("old" in getBody.map).toBe(false);
    expect("otherOld" in getBody.map).toBe(false);

    const saveRes = await fetch(`${srv.baseUrl}/api/robots/save`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        [TOKEN_HEADER]: srv.token
      },
      body: JSON.stringify({ map: { new: "agent_03_content_matrix" } })
    });
    expect(saveRes.status).toBe(200);
    const saveBody = (await saveRes.json()) as { ok: boolean; map: Record<string, string | null> };
    expect(saveBody).toEqual({
      ok: true,
      map: { new: "agent_03_content_matrix" }
    });

    const diskContent = JSON.parse(
      await fs.readFile(getRobotMapFilePath(tmpRoot), "utf8")
    ) as { version: number; map: Record<string, string | null> };
    expect(diskContent).toEqual({
      version: 1,
      map: {
        new: "agent_03_content_matrix",
        old: null,
        otherOld: "cao"
      }
    });

    // 4. UI saveRobotMapFromModal chỉ gửi các bot đang hiện trong bảng, không trộn currentMap
    const appSource = await fs.readFile(
      path.resolve(process.cwd(), "office3d", "ui", "app.js"),
      "utf8"
    );
    const fnMatch = appSource.match(/async function saveRobotMapFromModal\s*\([\s\S]*?\n\}/);
    expect(fnMatch).not.toBeNull();
    expect(fnMatch![0]).toContain("const nextMap = {};");
    expect(fnMatch![0]).not.toContain("{ ...currentMap }");
  });
});
