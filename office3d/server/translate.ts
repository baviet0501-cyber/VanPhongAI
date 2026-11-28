import type {
  MausBotActivity,
  MausBotRuntimeEvent,
  MausBotServerFrame,
  MausBotWireBot,
  MausBotWireGroup
} from "./mausbot-bridge.js";

export const MAX_LABEL_LENGTH = 60;
export const CONTENT_DELTA_THROTTLE_MS = 1_000;
export const DEFAULT_WAITING_OWNER_DELAY_MS = 3_000;

export type RobotMood = "FOCUS" | "HAPPY" | "ALERT" | "STANDBY";

export interface AgentActivityPayload {
  source: "mausbot";
  robotId: string;
  phase: string;
  label: string;
  ok: boolean;
  mood: RobotMood;
  waitingOwner?: true;
}

export interface MausBotHandoffPayload {
  fromRobotId: string;
  toRobotId: string;
  label: string;
}

export interface MausBotMeetingPayload {
  robotIds: string[];
  topic: string;
}

export type TranslatedEvent =
  | { type: "agent_activity"; payload: AgentActivityPayload }
  | { type: "mausbot_handoff"; payload: MausBotHandoffPayload }
  | { type: "mausbot_meeting"; payload: MausBotMeetingPayload };

export interface TranslatorState {
  readonly seenHandoffThreadIds: ReadonlySet<string>;
  readonly activeMeetingGroupIds: ReadonlySet<string>;
  readonly lastDeltaAtByBot: ReadonlyMap<string, number>;
  readonly lastBotActivity: ReadonlyMap<string, MausBotActivity>;
}

export interface TranslateContext {
  getBotIdForThread: (threadId: string) => string | undefined;
  getRobotIdForBot: (botId: string) => string | null | undefined;
}

export interface TranslateResult {
  state: TranslatorState;
  events: TranslatedEvent[];
}

export function createTranslatorState(): TranslatorState {
  return {
    seenHandoffThreadIds: new Set<string>(),
    activeMeetingGroupIds: new Set<string>(),
    lastDeltaAtByBot: new Map<string, number>(),
    lastBotActivity: new Map<string, MausBotActivity>()
  };
}

export function seedTranslatorStateFromSnapshot(
  bots: readonly MausBotWireBot[]
): TranslatorState {
  const seenHandoffThreadIds = new Set<string>();
  const lastBotActivity = new Map<string, MausBotActivity>();

  for (const bot of bots) {
    if (bot.activity) {
      lastBotActivity.set(bot.id, bot.activity);
    }
    if (Array.isArray(bot.tasks)) {
      for (const task of bot.tasks) {
        if (task.openedBy?.botId && task.openedBy.botId !== bot.id && !task.busy) {
          seenHandoffThreadIds.add(task.threadId);
        }
      }
    }
  }

  return {
    seenHandoffThreadIds,
    activeMeetingGroupIds: new Set<string>(),
    lastDeltaAtByBot: new Map<string, number>(),
    lastBotActivity
  };
}

export function truncateLabel(raw: string, maxLen = MAX_LABEL_LENGTH): string {
  const normalized = raw.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLen) return normalized;
  if (maxLen <= 1) return normalized.slice(0, maxLen);
  return `${normalized.slice(0, maxLen - 1)}…`;
}

export function stripMcpPrefix(toolTitle: string): string {
  const withoutRun = toolTitle.replace(/\s+/g, " ").trim().replace(/^Run\s+/i, "");
  if (/^mcp__.+?__/i.test(withoutRun)) {
    return withoutRun.replace(/^mcp__.+?__/i, "");
  }
  return withoutRun.replace(/^mcp_[^_\s]+_/i, "");
}

export interface WaitingOwnerDebouncer {
  handle(evt: TranslatedEvent): void;
  cancelAll(): void;
}

/**
 * Delays `waitingOwner: true` events by `delayMs` (default 3s) so transient approval
 * states during task delegation do not send `cao` to the approval pillar.
 * Any subsequent event for that robot within `delayMs` cancels the pending walk.
 */
export function createWaitingOwnerDebouncer(options: {
  delayMs?: number;
  onEmit: (evt: TranslatedEvent) => void;
}): WaitingOwnerDebouncer {
  const delayMs = options.delayMs ?? DEFAULT_WAITING_OWNER_DELAY_MS;
  const pendingByRobot = new Map<string, NodeJS.Timeout>();

  const cancelRobot = (robotId: string) => {
    const timer = pendingByRobot.get(robotId);
    if (timer) {
      clearTimeout(timer);
      pendingByRobot.delete(robotId);
    }
  };

  return {
    handle(evt: TranslatedEvent) {
      if (evt.type === "agent_activity" && evt.payload.waitingOwner === true) {
        const robotId = evt.payload.robotId;
        if (delayMs <= 0) {
          cancelRobot(robotId);
          options.onEmit(evt);
          return;
        }
        if (pendingByRobot.has(robotId)) {
          return;
        }
        const timer = setTimeout(() => {
          pendingByRobot.delete(robotId);
          options.onEmit(evt);
        }, delayMs);
        timer.unref();
        pendingByRobot.set(robotId, timer);
        return;
      }

      if (evt.type === "agent_activity") {
        cancelRobot(evt.payload.robotId);
      } else if (evt.type === "mausbot_handoff") {
        cancelRobot(evt.payload.fromRobotId);
        cancelRobot(evt.payload.toRobotId);
      } else if (evt.type === "mausbot_meeting") {
        for (const rid of evt.payload.robotIds) {
          cancelRobot(rid);
        }
      }

      options.onEmit(evt);
    },

    cancelAll() {
      for (const timer of pendingByRobot.values()) {
        clearTimeout(timer);
      }
      pendingByRobot.clear();
    }
  };
}

function sanitizeEngineName(provider: string | undefined): string {
  if (!provider) return "AI";
  const safe = provider.replace(/[^a-zA-Z0-9._-]/g, "").slice(0, 24);
  return safe || "AI";
}

function cloneState(state: TranslatorState): {
  seenHandoffThreadIds: Set<string>;
  activeMeetingGroupIds: Set<string>;
  lastDeltaAtByBot: Map<string, number>;
  lastBotActivity: Map<string, MausBotActivity>;
} {
  return {
    seenHandoffThreadIds: new Set(state.seenHandoffThreadIds),
    activeMeetingGroupIds: new Set(state.activeMeetingGroupIds),
    lastDeltaAtByBot: new Map(state.lastDeltaAtByBot),
    lastBotActivity: new Map(state.lastBotActivity)
  };
}

export function translateFrame(
  state: TranslatorState,
  frame: MausBotServerFrame,
  context: TranslateContext,
  nowMs = Date.now()
): TranslateResult {
  const events: TranslatedEvent[] = [];
  let next = state;

  const ensureMutable = () => {
    if (next === state) {
      next = cloneState(state);
    }
    return next as {
      seenHandoffThreadIds: Set<string>;
      activeMeetingGroupIds: Set<string>;
      lastDeltaAtByBot: Map<string, number>;
      lastBotActivity: Map<string, MausBotActivity>;
    };
  };

  if (frame.kind === "bot" && "bot" in frame && frame.bot && typeof frame.bot === "object") {
    const bot = frame.bot as MausBotWireBot;
    const ownerRobotId = context.getRobotIdForBot(bot.id) ?? null;

    // 1. Check new delegated tasks (handoff)
    if (Array.isArray(bot.tasks)) {
      for (const task of bot.tasks) {
        const openerBotId = task.openedBy?.botId;
        if (
          openerBotId &&
          openerBotId !== bot.id &&
          typeof task.threadId === "string" &&
          !next.seenHandoffThreadIds.has(task.threadId)
        ) {
          ensureMutable().seenHandoffThreadIds.add(task.threadId);
          const fromRobotId = context.getRobotIdForBot(openerBotId) ?? null;
          if (fromRobotId && ownerRobotId && fromRobotId !== ownerRobotId) {
            events.push({
              type: "mausbot_handoff",
              payload: {
                fromRobotId,
                toRobotId: ownerRobotId,
                label: truncateLabel(task.title || "Bàn giao việc")
              }
            });
          }
        }
      }
    }

    // 2. Check bot-level activity transitions (waiting-on-you / idle)
    if (bot.activity) {
      const prevActivity = next.lastBotActivity.get(bot.id);
      if (prevActivity !== bot.activity) {
        ensureMutable().lastBotActivity.set(bot.id, bot.activity);
        if (ownerRobotId) {
          if (bot.activity === "waiting-on-you") {
            events.push({
              type: "agent_activity",
              payload: {
                source: "mausbot",
                robotId: ownerRobotId,
                phase: "waiting_owner",
                label: "Chờ Chủ duyệt",
                ok: true,
                mood: "ALERT",
                waitingOwner: true
              }
            });
          } else if (bot.activity === "idle") {
            events.push({
              type: "agent_activity",
              payload: {
                source: "mausbot",
                robotId: ownerRobotId,
                phase: "idle",
                label: "Đang chờ việc",
                ok: true,
                mood: "STANDBY"
              }
            });
          }
        }
      }
    }

    return { state: next, events };
  }

  if (frame.kind === "group" && "group" in frame && frame.group && typeof frame.group === "object") {
    const group = frame.group as MausBotWireGroup;
    const activeBotSet = new Set<string>();

    if (Array.isArray(group.queue)) {
      for (const entry of group.queue) {
        if (entry && (entry.state === "running" || entry.state === "queued") && entry.botId) {
          activeBotSet.add(entry.botId);
        }
      }
    }
    if (group.busyBotId) {
      activeBotSet.add(group.busyBotId);
    }

    if (activeBotSet.size >= 2) {
      if (!next.activeMeetingGroupIds.has(group.id)) {
        ensureMutable().activeMeetingGroupIds.add(group.id);
        const robotSet = new Set<string>();
        for (const bid of activeBotSet) {
          const rid = context.getRobotIdForBot(bid);
          if (rid) robotSet.add(rid);
        }
        if (robotSet.size >= 2) {
          events.push({
            type: "mausbot_meeting",
            payload: {
              robotIds: Array.from(robotSet),
              topic: truncateLabel(group.name || "Họp nhóm")
            }
          });
        }
      }
    } else if (activeBotSet.size === 0 && group.working !== true) {
      if (next.activeMeetingGroupIds.has(group.id)) {
        ensureMutable().activeMeetingGroupIds.delete(group.id);
      }
    }

    return { state: next, events };
  }

  if (frame.kind === "group.deleted" && "groupId" in frame && typeof frame.groupId === "string") {
    if (next.activeMeetingGroupIds.has(frame.groupId)) {
      ensureMutable().activeMeetingGroupIds.delete(frame.groupId);
    }
    return { state: next, events };
  }

  if (frame.kind === "runtime" && "event" in frame && frame.event && typeof frame.event === "object") {
    const ev = frame.event as MausBotRuntimeEvent;
    const botId =
      ev.type === "content.delta" && typeof ev.botId === "string" && ev.botId.length > 0
        ? ev.botId
        : context.getBotIdForThread(ev.threadId);
    if (!botId) return { state: next, events };

    const robotId = context.getRobotIdForBot(botId);
    if (!robotId) return { state: next, events };

    switch (ev.type) {
      case "turn.started": {
        ensureMutable().lastBotActivity.set(botId, "working");
        events.push({
          type: "agent_activity",
          payload: {
            source: "mausbot",
            robotId,
            phase: "turn.started",
            label: "Đang nhận việc…",
            ok: true,
            mood: "FOCUS"
          }
        });
        break;
      }

      case "item.started": {
        const itemEv = ev as {
          type: "item.started";
          itemType?: "tool" | "reasoning";
          title?: string;
        };
        if (itemEv.itemType === "reasoning") {
          ensureMutable().lastBotActivity.set(botId, "working");
          events.push({
            type: "agent_activity",
            payload: {
              source: "mausbot",
              robotId,
              phase: "reasoning",
              label: "Đang suy nghĩ…",
              ok: true,
              mood: "FOCUS"
            }
          });
        } else if (itemEv.itemType === "tool") {
          ensureMutable().lastBotActivity.set(botId, "working");
          const toolName = stripMcpPrefix(typeof itemEv.title === "string" ? itemEv.title : "");
          const label = truncateLabel(`Đang dùng: ${toolName || "tool"}`);
          events.push({
            type: "agent_activity",
            payload: {
              source: "mausbot",
              robotId,
              phase: "tool",
              label,
              ok: true,
              mood: "FOCUS"
            }
          });
        }
        break;
      }

      case "content.delta": {
        const prevDeltaAt = next.lastDeltaAtByBot.get(botId);
        if (prevDeltaAt === undefined || nowMs - prevDeltaAt >= CONTENT_DELTA_THROTTLE_MS) {
          const mutable = ensureMutable();
          mutable.lastDeltaAtByBot.set(botId, nowMs);
          mutable.lastBotActivity.set(botId, "working");
          events.push({
            type: "agent_activity",
            payload: {
              source: "mausbot",
              robotId,
              phase: "responding",
              label: "Đang trả lời…",
              ok: true,
              mood: "FOCUS"
            }
          });
        }
        break;
      }

      case "request.opened": {
        ensureMutable().lastBotActivity.set(botId, "waiting-on-you");
        events.push({
          type: "agent_activity",
          payload: {
            source: "mausbot",
            robotId,
            phase: "waiting_owner",
            label: "Chờ Chủ duyệt",
            ok: true,
            mood: "ALERT",
            waitingOwner: true
          }
        });
        break;
      }

      case "turn.completed": {
        const compEv = ev as {
          type: "turn.completed";
          ok?: boolean;
          stopReason?: string | null;
          provider?: string;
        };
        if (compEv.ok === true) {
          events.push({
            type: "agent_activity",
            payload: {
              source: "mausbot",
              robotId,
              phase: "turn.completed",
              label: "Xong",
              ok: true,
              mood: "HAPPY"
            }
          });
        } else {
          const reason = typeof compEv.stopReason === "string" ? compEv.stopReason : "";
          let label = "Lỗi: Lượt xử lý thất bại";
          if (/limit|quota|credit/i.test(reason)) {
            label = truncateLabel(`Hết hạn mức ${sanitizeEngineName(compEv.provider)}`);
          } else if (reason === "auth_required") {
            label = "Lỗi: Cần đăng nhập engine";
          }
          events.push({
            type: "agent_activity",
            payload: {
              source: "mausbot",
              robotId,
              phase: "error",
              label,
              ok: false,
              mood: "ALERT"
            }
          });
        }
        break;
      }

      case "runtime.error": {
        const errEv = ev as {
          type: "runtime.error";
          provider?: string;
          limit?: "engine" | "model" | "credits";
          trialCredit?: string;
          stalled?: boolean;
          setup?: boolean;
        };
        let label = "Lỗi: Lượt xử lý gặp sự cố";
        if (errEv.limit || errEv.trialCredit) {
          label = truncateLabel(`Hết hạn mức ${sanitizeEngineName(errEv.provider)}`);
        } else if (errEv.stalled) {
          label = "Lỗi: Quá thời gian chờ";
        } else if (errEv.setup) {
          label = "Lỗi: Cần cấu hình engine";
        }
        events.push({
          type: "agent_activity",
          payload: {
            source: "mausbot",
            robotId,
            phase: "error",
            label,
            ok: false,
            mood: "ALERT"
          }
        });
        break;
      }

      default:
        break;
    }

    return { state: next, events };
  }

  return { state: next, events };
}
