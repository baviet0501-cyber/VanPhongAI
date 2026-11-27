import fs from "node:fs/promises";
import path from "node:path";
import { getActiveBrand, getBrandPaths } from "../brain/vault.js";
import {
  ACTIVITY_LOG_REL,
  readAgentActivitySince,
  resolveRobotIdForRole
} from "../brain/activity-log.js";
import type { OfficeEventBus } from "./office-state.js";

/**
 * Tails the active brand's `campaigns/activity.jsonl` and `workspace/.runs/{vp-chay.lock,last-vp-chay.json}`
 * and re-emits `agent_activity` and `vp_chay_run` SSE events so the 3D Office follows real `/vp-chay` runs.
 */
export interface ActivityWatcherState {
  brandSlug: string | null;
  offset: number;
  lockPresent: boolean;
  lastRunMtimeMs: number;
}

export async function createActivityWatcherState(rootDir: string): Promise<ActivityWatcherState> {
  const state: ActivityWatcherState = {
    brandSlug: null,
    offset: 0,
    lockPresent: false,
    lastRunMtimeMs: 0
  };
  await syncBrand(rootDir, state, { skipToEnd: true });
  const runs = await readRunsState(rootDir);
  state.lockPresent = runs.lockPresent;
  state.lastRunMtimeMs = runs.lastRunMtimeMs;
  return state;
}

function runsDir(rootDir: string): string {
  return path.join(rootDir, "workspace", ".runs");
}

async function readRunsState(
  rootDir: string
): Promise<{ lockPresent: boolean; lastRunMtimeMs: number }> {
  const dir = runsDir(rootDir);
  const [lock, last] = await Promise.all([
    fs.stat(path.join(dir, "vp-chay.lock")).catch(() => null),
    fs.stat(path.join(dir, "last-vp-chay.json")).catch(() => null)
  ]);
  return {
    lockPresent: Boolean(lock),
    lastRunMtimeMs: last ? last.mtimeMs : 0
  };
}

async function syncBrand(
  rootDir: string,
  state: ActivityWatcherState,
  opts: { skipToEnd: boolean }
): Promise<string | null> {
  const brand = await getActiveBrand(rootDir).catch(() => null);
  if (brand !== state.brandSlug) {
    state.brandSlug = brand;
    state.offset = 0;
    if (brand && opts.skipToEnd) {
      const filePath = path.join(
        getBrandPaths(rootDir, brand).brandRoot,
        ...ACTIVITY_LOG_REL.split("/")
      );
      state.offset = await fs
        .stat(filePath)
        .then((s) => s.size)
        .catch(() => 0);
    }
  }
  return brand;
}

export async function pollActivityOnce(
  rootDir: string,
  state: ActivityWatcherState,
  eventBus: OfficeEventBus
): Promise<number> {
  let emitted = 0;
  const brand = await syncBrand(rootDir, state, { skipToEnd: true });

  const runs = await readRunsState(rootDir);
  if (runs.lockPresent && !state.lockPresent) {
    eventBus.emitEvent("vp_chay_run", brand ?? "uninitialized", { phase: "STARTED" });
    emitted++;
  }

  if (brand) {
    const filePath = path.join(
      getBrandPaths(rootDir, brand).brandRoot,
      ...ACTIVITY_LOG_REL.split("/")
    );
    const { entries, nextOffset } = await readAgentActivitySince(filePath, state.offset);
    state.offset = nextOffset;
    for (const entry of entries) {
      const robotId = resolveRobotIdForRole(entry.roleId);
      eventBus.emitEvent("agent_activity", brand, {
        ...entry,
        robotId,
        agentId: robotId
      });
      emitted++;
    }
  }

  if (runs.lastRunMtimeMs > state.lastRunMtimeMs) {
    let summary: Record<string, unknown> = {};
    try {
      const raw = await fs.readFile(path.join(runsDir(rootDir), "last-vp-chay.json"), "utf8");
      const parsed = JSON.parse(raw.replace(/^\uFEFF/, "")) as Record<string, unknown>;
      summary = {
        exitCode: parsed.exitCode,
        startedAt: parsed.startedAt,
        finishedAt: parsed.finishedAt,
        dryRun: parsed.dryRun
      };
    } catch {
      // File may still be flushing
    }
    eventBus.emitEvent("vp_chay_run", brand ?? "uninitialized", {
      phase: "FINISHED",
      ...summary
    });
    emitted++;
  }

  state.lockPresent = runs.lockPresent;
  state.lastRunMtimeMs = Math.max(state.lastRunMtimeMs, runs.lastRunMtimeMs);
  return emitted;
}
