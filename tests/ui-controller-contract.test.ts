import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import * as THREE from "three";
import { afterEach, describe, expect, it } from "vitest";

const UI_DIR = path.resolve(process.cwd(), "office3d", "ui");

function extractReturnedMembers(controllerSource: string): Set<string> {
  const fnIdx = controllerSource.indexOf("export function createOfficeRobotsController");
  expect(fnIdx).toBeGreaterThan(-1);
  const body = controllerSource.slice(fnIdx);
  const returnMatches = Array.from(body.matchAll(/return\s*\{([\s\S]*?)\};/g));
  expect(returnMatches.length).toBeGreaterThan(0);

  const lastReturn = returnMatches[returnMatches.length - 1]![1]!;
  const members = new Set<string>();
  for (const line of lastReturn.split("\n")) {
    const cleaned = line.replace(/\/\/.*$/, "").trim().replace(/,$/, "");
    if (!cleaned) continue;
    const key = cleaned.split(":")[0]?.trim();
    if (key) members.add(key);
  }
  return members;
}

describe("[K6] office3d/ui controller contract, moods, active robots, and clean copy", () => {
  const originalDocument = globalThis.document;

  afterEach(() => {
    if (originalDocument === undefined) {
      delete (globalThis as { document?: unknown }).document;
    } else {
      (globalThis as { document?: unknown }).document = originalDocument;
    }
  });

  it("ensures every robotsCtrl.<method> called in app.js exists in createOfficeRobotsController return", async () => {
    const [appSource, ctrlSource] = await Promise.all([
      fs.readFile(path.join(UI_DIR, "app.js"), "utf8"),
      fs.readFile(path.join(UI_DIR, "robots-and-motion.js"), "utf8")
    ]);

    const returned = extractReturnedMembers(ctrlSource);
    expect(returned.has("setAgentWorking")).toBe(true);
    expect(returned.has("setActiveRobots")).toBe(true);

    const calledMethods = new Set<string>();
    for (const match of appSource.matchAll(/robotsCtrl\??\.([a-zA-Z0-9_]+)\s*\(/g)) {
      calledMethods.add(match[1]!);
    }

    expect(calledMethods.size).toBeGreaterThan(0);
    for (const method of calledMethods) {
      expect(returned.has(method), `robotsCtrl.${method} missing from controller return`).toBe(true);
    }
  });

  it("supports setAgentWorking (moods FOCUS/HAPPY/ALERT/STANDBY + fallback + unknown id) and setActiveRobots by robot id", async () => {
    const noopCtx = {
      fillStyle: "",
      strokeStyle: "",
      shadowColor: "",
      shadowBlur: 0,
      lineWidth: 1,
      font: "",
      fillRect: () => undefined,
      beginPath: () => undefined,
      arc: () => undefined,
      stroke: () => undefined,
      moveTo: () => undefined,
      lineTo: () => undefined,
      closePath: () => undefined,
      fill: () => undefined,
      roundRect: () => undefined,
      createRadialGradient: () => ({ addColorStop: () => undefined })
    };

    (globalThis as { document?: unknown }).document = {
      createElement: () => ({
        width: 256,
        height: 128,
        getContext: () => noopCtx
      })
    };

    const moduleUrl = pathToFileURL(path.join(UI_DIR, "robots-and-motion.js")).href;
    const { createOfficeRobotsController } = (await import(moduleUrl)) as {
      createOfficeRobotsController: (
        scene: THREE.Scene,
        interactables: THREE.Object3D[]
      ) => {
        robots: Map<
          string,
          {
            activeInBrand: boolean;
            state: string;
            statusBubble: string;
            currentMood: string;
            waypoints: unknown[];
            rig: { accentMat: { emissiveIntensity: number } };
          }
        >;
        setAgentWorking: (id: string, bubble: string, mood?: string) => void;
        setActiveRobots: (ids: string[]) => void;
        walkToApprovalPillar: (id: string, label: string) => void;
      };
    };

    const scene = new THREE.Scene();
    const interactables: THREE.Object3D[] = [];
    const ctrl = createOfficeRobotsController(scene, interactables);

    // Unknown id does not throw
    expect(() => ctrl.setAgentWorking("khong_ton_tai", "test", "FOCUS")).not.toThrow();

    // Valid moods and fallback to FOCUS for unknown mood
    ctrl.setAgentWorking("cao", "Đang suy nghĩ…", "FOCUS");
    expect(ctrl.robots.get("cao")?.statusBubble).toBe("Đang suy nghĩ…");
    expect(ctrl.robots.get("cao")?.currentMood).toBe("FOCUS");
    expect(ctrl.robots.get("cao")?.state).toBe("DESK_TYPING");

    ctrl.setAgentWorking("cao", "Xong", "HAPPY");
    expect(ctrl.robots.get("cao")?.currentMood).toBe("HAPPY");

    ctrl.setAgentWorking("cao", "Chờ Chủ duyệt", "ALERT");
    expect(ctrl.robots.get("cao")?.currentMood).toBe("ALERT");

    ctrl.setAgentWorking("cao", "Đang chờ việc", "STANDBY");
    expect(ctrl.robots.get("cao")?.currentMood).toBe("STANDBY");
    expect(ctrl.robots.get("cao")?.state).toBe("STANDBY");

    ctrl.setAgentWorking("cao", "Đang xử lý", "UNKNOWN_MOOD");
    expect(ctrl.robots.get("cao")?.currentMood).toBe("FOCUS");
    expect(ctrl.robots.get("cao")?.state).toBe("DESK_TYPING");

    // Walking robot keeps its walking path when setAgentWorking is called
    ctrl.walkToApprovalPillar("cao", "Chờ Chủ duyệt");
    expect(ctrl.robots.get("cao")?.state).toBe("WALKING");
    const waypointsBefore = ctrl.robots.get("cao")?.waypoints.length ?? 0;
    expect(waypointsBefore).toBeGreaterThan(0);
    ctrl.setAgentWorking("cao", "Đang đi ra Cột duyệt", "ALERT");
    expect(ctrl.robots.get("cao")?.state).toBe("WALKING");
    expect(ctrl.robots.get("cao")?.waypoints.length).toBe(waypointsBefore);

    // setActiveRobots works by robot id (not manifestId: agent_07 and agent_08 share manifestId)
    ctrl.setActiveRobots(["cao", "agent_07_chat_closer"]);
    expect(ctrl.robots.get("cao")?.activeInBrand).toBe(true);
    expect(ctrl.robots.get("agent_07_chat_closer")?.activeInBrand).toBe(true);
    expect(ctrl.robots.get("agent_08_care_bowtie")?.activeInBrand).toBe(false);
    expect(ctrl.robots.get("agent_08_care_bowtie")?.rig.accentMat.emissiveIntensity).toBeLessThan(0.2);
    expect(ctrl.robots.get("cao")?.rig.accentMat.emissiveIntensity).toBeGreaterThan(0.5);

    // [N1] Mapped robot at desk put to STANDBY stays STANDBY when setActiveRobots is called again
    ctrl.setAgentWorking("agent_07_chat_closer", "Đang chờ việc", "STANDBY");
    expect(ctrl.robots.get("agent_07_chat_closer")?.state).toBe("STANDBY");
    expect(ctrl.robots.get("agent_07_chat_closer")?.currentMood).toBe("STANDBY");
    ctrl.setActiveRobots(["cao", "agent_07_chat_closer"]);
    expect(ctrl.robots.get("agent_07_chat_closer")?.state).toBe("STANDBY");
    expect(ctrl.robots.get("agent_07_chat_closer")?.currentMood).toBe("STANDBY");

    // Deactivating and re-activating transitions from inactive -> active back to DESK_TYPING
    ctrl.setActiveRobots(["cao"]);
    expect(ctrl.robots.get("agent_07_chat_closer")?.activeInBrand).toBe(false);
    expect(ctrl.robots.get("agent_07_chat_closer")?.state).toBe("STANDBY");
    ctrl.setActiveRobots(["cao", "agent_07_chat_closer"]);
    expect(ctrl.robots.get("agent_07_chat_closer")?.activeInBrand).toBe(true);
    expect(ctrl.robots.get("agent_07_chat_closer")?.state).toBe("DESK_TYPING");
  });

  it("removes deprecated v1 wording (/vp-chay, Brand, Telegram, Owner Inbox) from new UI files and keeps 3D zone labels", async () => {
    const [html, css, app, sceneSrc] = await Promise.all([
      fs.readFile(path.join(UI_DIR, "index.html"), "utf8"),
      fs.readFile(path.join(UI_DIR, "styles.css"), "utf8"),
      fs.readFile(path.join(UI_DIR, "app.js"), "utf8"),
      fs.readFile(path.join(UI_DIR, "scene-architecture.js"), "utf8")
    ]);

    const combinedUi = `${html}\n${css}\n${app}`;
    for (const forbidden of ["/vp-chay", "Telegram", "Owner Inbox", "Brand"]) {
      expect(combinedUi.toLowerCase()).not.toContain(forbidden.toLowerCase());
    }

    // Zone labels in scene-architecture.js remain preserved
    expect(sceneSrc).toContain("★ SẢNH TỔNG CHỈ HUY CAO · TẦNG 0");
    expect(sceneSrc).toContain("TẦNG 1 · AI BRAIN & CONTENT");
    expect(sceneSrc).toContain("TẦNG 2 · STUDIO VIDEO 9:16");
    expect(sceneSrc).toContain("TẦNG 3 · BROWSER & META ADS");
    expect(sceneSrc).toContain("TẦNG 4 · ALL1 CHAT HÌNH NƠ");
  });

  it("[N3] translates 403 and other English server errors into Vietnamese in saveRobotMapFromModal", async () => {
    const appSource = await fs.readFile(path.join(UI_DIR, "app.js"), "utf8");
    expect(appSource).toContain("status === 403");
    expect(appSource).toContain(
      "Máy chủ VanPhongAI vừa khởi động lại. Hãy tải lại trang (F5) rồi lưu lại."
    );
    expect(appSource).toContain("formatSaveRobotMapError(res.status, data.error)");
    expect(appSource).toContain("INTERNAL_ERROR:");
    expect(appSource).toContain("NOT_FOUND:");
    expect(appSource).toContain("METHOD_NOT_ALLOWED:");
  });
});
