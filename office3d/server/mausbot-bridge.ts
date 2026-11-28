import fs from "node:fs/promises";
import path from "node:path";

export const DEFAULT_MAUSBOT_PORTS = [8799, 18799, 28799] as const;
export const DEFAULT_RETRY_INTERVAL_MS = 10_000;
export const DEFAULT_PROBE_TIMEOUT_MS = 1_500;

export type MausBotActivity =
  | "working"
  | "waiting-on-you"
  | "idle"
  | "no-signal"
  | "dead"
  | "parked.computer";

export interface MausBotTaskOpenedBy {
  botId: string;
  name?: string;
  at?: number;
}

export interface MausBotWireTask {
  threadId: string;
  title?: string;
  openedBy?: MausBotTaskOpenedBy;
  activity?: MausBotActivity;
  busy?: boolean;
  closedBy?: { botId: string; name?: string };
}

export interface MausBotWireBot {
  id: string;
  threadId: string;
  mainThreadId?: string;
  name: string;
  title?: string;
  defaultBot?: Record<string, unknown> | boolean;
  chiefOfStaff?: boolean;
  activity?: MausBotActivity;
  busy?: boolean;
  tasks?: MausBotWireTask[];
}

export interface MausBotRoomQueueEntry {
  botId: string;
  threadId: string;
  state: "running" | "queued";
  position?: number;
  of?: number;
}

export interface MausBotWireGroup {
  id: string;
  threadId?: string;
  name: string;
  memberIds?: string[];
  working?: boolean;
  busyBotId?: string | null;
  queue?: MausBotRoomQueueEntry[];
}

export interface MausBotRuntimeEventBase {
  eventId?: string;
  provider?: string;
  threadId: string;
  turnId?: string;
  itemId?: string;
  requestId?: string;
}

export type MausBotRuntimeEvent = MausBotRuntimeEventBase &
  (
    | { type: "turn.started" }
    | { type: "turn.completed"; ok: boolean; stopReason?: string | null }
    | {
        type: "item.started";
        itemType: "tool" | "reasoning";
        title?: string;
        summary?: string;
        input?: string;
      }
    | {
        type: "item.completed";
        itemType: "tool" | "assistant_text" | "assistant_image";
        ok?: boolean;
        output?: string;
        text?: string;
      }
    | {
        type: "content.delta";
        streamKind?: "assistant_text" | "reasoning_text";
        delta?: string;
        botId?: string;
      }
    | {
        type: "request.opened";
        requestType?: "permission" | "question";
        tool?: string;
        summary?: string;
        commandLine?: string;
      }
    | {
        type: "runtime.error";
        message?: string;
        limit?: "engine" | "model" | "credits";
        trialCredit?: string;
        stalled?: boolean;
        setup?: boolean;
      }
    | { type: string; [key: string]: unknown }
  );

export const LOAI_DE_XUAT_FIELDS = [
  "teamSetupRequest",
  "mcpRequest",
  "routineRequest",
  "profileRequest",
  "modelRequest",
  "skillRequest",
  "webhookRequest",
  "appTriggerRequest"
] as const;

export type LoaiDeXuat = (typeof LOAI_DE_XUAT_FIELDS)[number];

export function detectLoaiDeXuat(raw: unknown): LoaiDeXuat | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const rec = raw as Record<string, unknown>;
  for (const key of LOAI_DE_XUAT_FIELDS) {
    if (rec[key] !== undefined && rec[key] !== null) {
      return key;
    }
  }
  if (
    typeof rec.loaiDeXuat === "string" &&
    (LOAI_DE_XUAT_FIELDS as readonly string[]).includes(rec.loaiDeXuat)
  ) {
    return rec.loaiDeXuat as LoaiDeXuat;
  }
  return undefined;
}

export interface MausBotOptionCardData {
  title?: string;
  subtitle?: string;
  options?: string[];
  requestType?: "permission" | "question";
  answered?: string;
  answeredText?: string;
  dismissed?: boolean;
  requestId?: string;
  tool?: string;
  held?: string;
  expired?: boolean;
  stopped?: boolean;
  autoApplied?: boolean;
  fixedOptions?: boolean;
  questionRequest?: unknown;
  loaiDeXuat?: LoaiDeXuat;
}

export interface MausBotWireMessage {
  id: string;
  role: string;
  kind: string;
  text?: string;
  at?: number;
  senderName?: string;
  tool?: {
    name?: string;
    title?: string;
    label?: string;
    summary?: string;
  };
  card?: MausBotOptionCardData;
  attachments?: Array<{
    name?: string;
    path?: string;
    kind?: string;
  }>;
}

export interface MausBotWireBotWithMessages extends MausBotWireBot {
  messages?: MausBotWireMessage[];
  hasMore?: boolean;
  activeLeafId?: string | null;
}

export type MausBotServerFrame =
  | { kind: "hello"; cursor: string; resumed: boolean }
  | { kind: "ping" }
  | { kind: "bot"; bot: MausBotWireBot; tasksPartial?: boolean }
  | { kind: "bot.deleted"; botId: string }
  | { kind: "group"; group: MausBotWireGroup }
  | { kind: "group.deleted"; groupId: string }
  | { kind: "runtime"; event: MausBotRuntimeEvent }
  | { kind: "message"; threadId: string; message?: MausBotWireMessage }
  | { kind: "message.patch"; threadId: string; message?: MausBotWireMessage }
  | { kind: string; [key: string]: unknown };

export interface MausBotBotsResponse {
  bots: MausBotWireBot[];
  groups?: MausBotWireGroup[];
}

export interface MausBotHealthResponse {
  app?: string;
  version?: string;
}

export type MausBotStatusEvent =
  | { status: "connected"; port: number; botCount: number }
  | { status: "not_running" }
  | { status: "disconnected"; port?: number };

export interface BoNaoConfig {
  dir: string;
  gitRemote?: string;
  backupIntervalMinutes?: number;
  pushTime?: string;
}

export interface VanPhongConfig {
  mausbot: {
    enabled: boolean;
    port?: number;
    dataDir?: string;
    cli?: string[];
    tokenFile?: string;
  };
  boNao?: BoNaoConfig;
}

export interface MausBotGetOptions {
  headers?: Record<string, string>;
  signal?: AbortSignal;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/**
 * Single HTTP entry point for all OpenMausBot communication.
 * Strictly enforces read-only GET requests to loopback 127.0.0.1.
 */
export async function mausbotGet(url: string, options: MausBotGetOptions = {}): Promise<Response> {
  if ("method" in (options as Record<string, unknown>)) {
    const passedMethod = (options as Record<string, unknown>).method;
    if (passedMethod !== undefined && String(passedMethod).toUpperCase() !== "GET") {
      throw new Error("MAUSBOT_READ_ONLY_GET_ONLY");
    }
  }

  const parsed = new URL(url);
  if (parsed.protocol !== "http:" || parsed.hostname !== "127.0.0.1") {
    throw new Error("MAUSBOT_LOOPBACK_ONLY");
  }

  const fetchFn = options.fetchImpl ?? globalThis.fetch;
  let signal = options.signal;
  let timeoutId: NodeJS.Timeout | undefined;
  let localController: AbortController | undefined;

  if (options.timeoutMs !== undefined && options.timeoutMs > 0) {
    localController = new AbortController();
    const onParentAbort = () => localController?.abort();
    if (options.signal) {
      if (options.signal.aborted) {
        localController.abort();
      } else {
        options.signal.addEventListener("abort", onParentAbort, { once: true });
      }
    }
    timeoutId = setTimeout(() => localController?.abort(), options.timeoutMs);
    timeoutId.unref();
    signal = localController.signal;
  }

  try {
    return await fetchFn(parsed.toString(), {
      method: "GET",
      headers: options.headers,
      signal
    });
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

export async function readVanPhongConfig(rootDir: string): Promise<VanPhongConfig> {
  const configPath = path.join(rootDir, "workspace", "vanphongai.config.json");
  try {
    const raw = await fs.readFile(configPath, "utf8");
    const parsed = JSON.parse(raw) as {
      mausbot?: {
        enabled?: unknown;
        port?: unknown;
        dataDir?: unknown;
        cli?: unknown;
        tokenFile?: unknown;
      };
      boNao?: {
        dir?: unknown;
        gitRemote?: unknown;
        backupIntervalMinutes?: unknown;
        pushTime?: unknown;
      };
    };
    const enabled =
      typeof parsed?.mausbot?.enabled === "boolean" ? parsed.mausbot.enabled : true;
    const rawPort = parsed?.mausbot?.port;
    const port =
      typeof rawPort === "number" && Number.isInteger(rawPort) && rawPort > 0 && rawPort <= 65535
        ? rawPort
        : undefined;
    const rawDataDir = parsed?.mausbot?.dataDir;
    const dataDir =
      typeof rawDataDir === "string" && rawDataDir.trim().length > 0
        ? rawDataDir.trim()
        : undefined;
    const rawCli = parsed?.mausbot?.cli;
    const cli =
      Array.isArray(rawCli) &&
      rawCli.length > 0 &&
      rawCli.every((item) => typeof item === "string" && item.trim().length > 0)
        ? rawCli.map((item) => (item as string).trim())
        : undefined;
    const rawTokenFile = parsed?.mausbot?.tokenFile;
    const tokenFile =
      typeof rawTokenFile === "string" && rawTokenFile.trim().length > 0
        ? rawTokenFile.trim()
        : undefined;

    let boNao: BoNaoConfig | undefined;
    if (
      parsed?.boNao &&
      typeof parsed.boNao === "object" &&
      typeof parsed.boNao.dir === "string" &&
      parsed.boNao.dir.trim().length > 0
    ) {
      const gitRemote =
        typeof parsed.boNao.gitRemote === "string" && parsed.boNao.gitRemote.trim().length > 0
          ? parsed.boNao.gitRemote.trim()
          : undefined;
      const rawInterval = parsed.boNao.backupIntervalMinutes;
      const backupIntervalMinutes =
        typeof rawInterval === "number" && Number.isFinite(rawInterval) && rawInterval > 0
          ? rawInterval
          : undefined;
      const rawPushTime = parsed.boNao.pushTime;
      const pushTime =
        typeof rawPushTime === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(rawPushTime.trim())
          ? rawPushTime.trim()
          : undefined;
      boNao = {
        dir: parsed.boNao.dir.trim(),
        ...(gitRemote !== undefined ? { gitRemote } : {}),
        ...(backupIntervalMinutes !== undefined ? { backupIntervalMinutes } : {}),
        ...(pushTime !== undefined ? { pushTime } : {})
      };
    }

    return {
      mausbot: {
        enabled,
        ...(port !== undefined ? { port } : {}),
        ...(dataDir !== undefined ? { dataDir } : {}),
        ...(cli !== undefined ? { cli } : {}),
        ...(tokenFile !== undefined ? { tokenFile } : {})
      },
      ...(boNao !== undefined ? { boNao } : {})
    };
  } catch {
    return { mausbot: { enabled: true } };
  }
}

export function buildCandidatePorts(
  configuredPort?: number,
  fallbackPorts: readonly number[] = DEFAULT_MAUSBOT_PORTS
): number[] {
  const seen = new Set<number>();
  const result: number[] = [];
  if (
    configuredPort !== undefined &&
    Number.isInteger(configuredPort) &&
    configuredPort > 0 &&
    configuredPort <= 65535
  ) {
    seen.add(configuredPort);
    result.push(configuredPort);
  }
  for (const p of fallbackPorts) {
    if (!seen.has(p)) {
      seen.add(p);
      result.push(p);
    }
  }
  return result;
}

export async function probeMausBotPort(
  port: number,
  options: { signal?: AbortSignal; timeoutMs?: number; fetchImpl?: typeof fetch } = {}
): Promise<boolean> {
  try {
    const res = await mausbotGet(`http://127.0.0.1:${port}/api/health`, {
      signal: options.signal,
      timeoutMs: options.timeoutMs ?? DEFAULT_PROBE_TIMEOUT_MS,
      fetchImpl: options.fetchImpl
    });
    if (!res.ok) return false;
    const body = (await res.json()) as MausBotHealthResponse;
    return body?.app === "openmausbot";
  } catch {
    return false;
  }
}

export async function discoverMausBotPort(
  ports: readonly number[],
  options: { signal?: AbortSignal; timeoutMs?: number; fetchImpl?: typeof fetch } = {}
): Promise<number | null> {
  for (const port of ports) {
    if (options.signal?.aborted) return null;
    const ok = await probeMausBotPort(port, options);
    if (ok) return port;
  }
  return null;
}

export interface ParsedSseMessage {
  event: string;
  id?: string;
  data: string;
}

export class SseStreamParser {
  private buffer = "";
  private currentEvent = "message";
  private currentId: string | undefined;
  private dataLines: string[] = [];

  feed(chunk: string, onMessage: (msg: ParsedSseMessage) => void): void {
    this.buffer += chunk;
    let newlineIndex = this.buffer.indexOf("\n");

    while (newlineIndex !== -1) {
      let line = this.buffer.slice(0, newlineIndex);
      this.buffer = this.buffer.slice(newlineIndex + 1);
      if (line.endsWith("\r")) {
        line = line.slice(0, -1);
      }

      if (line === "") {
        this.flush(onMessage);
      } else if (line.startsWith(":")) {
        // SSE comment / heartbeat ping — ignore
      } else {
        const colonIdx = line.indexOf(":");
        const field = colonIdx === -1 ? line : line.slice(0, colonIdx);
        let value = colonIdx === -1 ? "" : line.slice(colonIdx + 1);
        if (value.startsWith(" ")) value = value.slice(1);

        if (field === "event") {
          this.currentEvent = value || "message";
        } else if (field === "id") {
          if (!value.includes("\0")) {
            this.currentId = value;
          }
        } else if (field === "data") {
          this.dataLines.push(value);
        }
      }

      newlineIndex = this.buffer.indexOf("\n");
    }
  }

  private flush(onMessage: (msg: ParsedSseMessage) => void): void {
    if (this.dataLines.length === 0) {
      this.currentEvent = "message";
      return;
    }
    const msg: ParsedSseMessage = {
      event: this.currentEvent,
      id: this.currentId,
      data: this.dataLines.join("\n")
    };
    this.currentEvent = "message";
    this.dataLines = [];
    onMessage(msg);
  }
}

export function sanitizeBotForMemory(raw: MausBotWireBot): MausBotWireBot {
  const tasks: MausBotWireTask[] | undefined = Array.isArray(raw.tasks)
    ? raw.tasks
        .filter((t): t is MausBotWireTask => Boolean(t && typeof t.threadId === "string"))
        .map((t) => ({
          threadId: t.threadId,
          ...(typeof t.title === "string" ? { title: t.title } : {}),
          ...(t.openedBy && typeof t.openedBy.botId === "string"
            ? {
                openedBy: {
                  botId: t.openedBy.botId,
                  ...(typeof t.openedBy.name === "string" ? { name: t.openedBy.name } : {}),
                  ...(typeof t.openedBy.at === "number" ? { at: t.openedBy.at } : {})
                }
              }
            : {}),
          ...(t.activity ? { activity: t.activity } : {}),
          ...(typeof t.busy === "boolean" ? { busy: t.busy } : {}),
          ...(t.closedBy && typeof t.closedBy.botId === "string"
            ? { closedBy: { botId: t.closedBy.botId } }
            : {})
        }))
    : undefined;

  return {
    id: raw.id,
    threadId: raw.threadId,
    ...(typeof raw.mainThreadId === "string" ? { mainThreadId: raw.mainThreadId } : {}),
    name: raw.name,
    ...(typeof raw.title === "string" ? { title: raw.title } : {}),
    ...(raw.defaultBot ? { defaultBot: raw.defaultBot } : {}),
    ...(typeof raw.chiefOfStaff === "boolean" ? { chiefOfStaff: raw.chiefOfStaff } : {}),
    ...(raw.activity ? { activity: raw.activity } : {}),
    ...(typeof raw.busy === "boolean" ? { busy: raw.busy } : {}),
    ...(tasks ? { tasks } : {})
  };
}

export interface MausBotBridgeOptions {
  rootDir?: string;
  config?: VanPhongConfig;
  candidatePorts?: readonly number[];
  retryIntervalMs?: number;
  probeTimeoutMs?: number;
  fetchImpl?: typeof fetch;
  onStatus?: (status: MausBotStatusEvent) => void;
  onBotsSnapshot?: (bots: MausBotWireBot[], groups: MausBotWireGroup[]) => void;
  onFrame?: (frame: MausBotServerFrame) => void;
}

export class MausBotBridge {
  private readonly options: MausBotBridgeOptions;
  private readonly retryIntervalMs: number;
  private readonly probeTimeoutMs: number;

  private running = false;
  private activeController: AbortController | null = null;
  private retryTimer: NodeJS.Timeout | null = null;

  private connectedPort: number | null = null;
  private lastCursor: string | null = null;
  private lastStatus: MausBotStatusEvent = { status: "not_running" };
  private lastStatusEmittedKey: string | null = null;

  private readonly botsById = new Map<string, MausBotWireBot>();
  private readonly threadToBotId = new Map<string, string>();

  constructor(options: MausBotBridgeOptions = {}) {
    this.options = options;
    this.retryIntervalMs = options.retryIntervalMs ?? DEFAULT_RETRY_INTERVAL_MS;
    this.probeTimeoutMs = options.probeTimeoutMs ?? DEFAULT_PROBE_TIMEOUT_MS;
  }

  getStatus(): MausBotStatusEvent {
    return this.lastStatus;
  }

  getConnectedPort(): number | null {
    return this.connectedPort;
  }

  getBots(): MausBotWireBot[] {
    return Array.from(this.botsById.values());
  }

  getBotIdForThread(threadId: string): string | undefined {
    return this.threadToBotId.get(threadId);
  }

  getThreadToBotMap(): ReadonlyMap<string, string> {
    return this.threadToBotId;
  }

  async start(): Promise<void> {
    if (this.running) return;
    const config =
      this.options.config ??
      (this.options.rootDir
        ? await readVanPhongConfig(this.options.rootDir)
        : { mausbot: { enabled: true } });

    if (!config.mausbot.enabled) {
      return;
    }

    this.running = true;
    const ports = this.options.candidatePorts
      ? [...this.options.candidatePorts]
      : buildCandidatePorts(config.mausbot.port);

    void this.runLoop(ports);
  }

  async stop(): Promise<void> {
    this.running = false;
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    if (this.activeController) {
      this.activeController.abort();
      this.activeController = null;
    }
  }

  private emitStatus(status: MausBotStatusEvent): void {
    this.lastStatus = status;
    const key = JSON.stringify(status);
    if (key === this.lastStatusEmittedKey) return;
    this.lastStatusEmittedKey = key;
    this.options.onStatus?.(status);
  }

  private replaceBotsSnapshot(rawBots: MausBotWireBot[], rawGroups: MausBotWireGroup[] = []): void {
    this.botsById.clear();
    this.threadToBotId.clear();

    for (const raw of rawBots) {
      if (!raw || typeof raw.id !== "string") continue;
      const bot = sanitizeBotForMemory(raw);
      this.botsById.set(bot.id, bot);
      this.indexBotThreads(bot);
    }

    this.options.onBotsSnapshot?.(this.getBots(), rawGroups);
  }

  private upsertBot(raw: MausBotWireBot, tasksPartial?: boolean): void {
    if (!raw || typeof raw.id !== "string") return;
    const incoming = sanitizeBotForMemory(raw);
    const existing = this.botsById.get(incoming.id);

    if (tasksPartial && existing?.tasks && incoming.tasks) {
      const merged = new Map<string, MausBotWireTask>();
      for (const t of existing.tasks) merged.set(t.threadId, t);
      for (const t of incoming.tasks) merged.set(t.threadId, t);
      incoming.tasks = Array.from(merged.values());
    } else if (tasksPartial && existing?.tasks && !incoming.tasks) {
      incoming.tasks = existing.tasks;
    }

    this.botsById.set(incoming.id, incoming);
    this.indexBotThreads(incoming);
  }

  private removeBot(botId: string): void {
    this.botsById.delete(botId);
    for (const [tid, bid] of this.threadToBotId.entries()) {
      if (bid === botId) {
        this.threadToBotId.delete(tid);
      }
    }
  }

  private indexBotThreads(bot: MausBotWireBot): void {
    if (bot.threadId) this.threadToBotId.set(bot.threadId, bot.id);
    if (bot.mainThreadId) this.threadToBotId.set(bot.mainThreadId, bot.id);
    if (Array.isArray(bot.tasks)) {
      for (const task of bot.tasks) {
        if (task.threadId) {
          this.threadToBotId.set(task.threadId, bot.id);
        }
      }
    }
  }

  private async fetchBotsSnapshot(port: number, signal: AbortSignal): Promise<boolean> {
    const res = await mausbotGet(`http://127.0.0.1:${port}/api/bots`, {
      signal,
      timeoutMs: 5_000,
      fetchImpl: this.options.fetchImpl
    });
    if (!res.ok) return false;
    const data = (await res.json()) as MausBotBotsResponse;
    const bots = Array.isArray(data?.bots) ? data.bots : [];
    const groups = Array.isArray(data?.groups) ? data.groups : [];
    this.replaceBotsSnapshot(bots, groups);
    return true;
  }

  private async sleepRetry(): Promise<void> {
    if (!this.running) return;
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        this.retryTimer = null;
        resolve();
      }, this.retryIntervalMs);
      timer.unref();
      this.retryTimer = timer;
    });
  }

  private async runLoop(ports: readonly number[]): Promise<void> {
    while (this.running) {
      const controller = new AbortController();
      this.activeController = controller;

      try {
        const probeOrder =
          this.connectedPort !== null
            ? buildCandidatePorts(this.connectedPort, ports)
            : [...ports];

        const port = await discoverMausBotPort(probeOrder, {
          signal: controller.signal,
          timeoutMs: this.probeTimeoutMs,
          fetchImpl: this.options.fetchImpl
        });

        if (!this.running) break;

        if (port === null) {
          this.connectedPort = null;
          this.emitStatus({ status: "not_running" });
          await this.sleepRetry();
          continue;
        }

        const isReconnectSamePort =
          this.connectedPort === port && this.lastCursor !== null;

        if (!isReconnectSamePort) {
          const ok = await this.fetchBotsSnapshot(port, controller.signal);
          if (!ok) {
            this.emitStatus({ status: "disconnected", port });
            await this.sleepRetry();
            continue;
          }
          this.connectedPort = port;
          this.emitStatus({
            status: "connected",
            port,
            botCount: this.botsById.size
          });
        }

        const headers: Record<string, string> = {
          Accept: "text/event-stream"
        };
        if (isReconnectSamePort && this.lastCursor) {
          headers["Last-Event-ID"] = this.lastCursor;
        }

        const sseRes = await mausbotGet(
          `http://127.0.0.1:${port}/api/events?screens=off&frames=thread`,
          {
            headers,
            signal: controller.signal,
            fetchImpl: this.options.fetchImpl
          }
        );

        if (!sseRes.ok || !sseRes.body) {
          this.emitStatus({ status: "disconnected", port });
          await this.sleepRetry();
          continue;
        }

        await this.consumeSse(port, sseRes.body, isReconnectSamePort, controller.signal);

        if (this.running) {
          this.emitStatus({ status: "disconnected", port });
          await this.sleepRetry();
        }
      } catch {
        if (!this.running) break;
        this.emitStatus({
          status: "disconnected",
          ...(this.connectedPort !== null ? { port: this.connectedPort } : {})
        });
        await this.sleepRetry();
      } finally {
        if (this.activeController === controller) {
          this.activeController = null;
        }
      }
    }
  }

  private async consumeSse(
    port: number,
    body: ReadableStream<Uint8Array>,
    isReconnectSamePort: boolean,
    signal: AbortSignal
  ): Promise<void> {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    const parser = new SseStreamParser();
    const pendingMessages: ParsedSseMessage[] = [];

    try {
      while (this.running && !signal.aborted) {
        const { value, done } = await reader.read();
        if (done) break;
        const text = decoder.decode(value, { stream: true });
        parser.feed(text, (msg) => pendingMessages.push(msg));

        while (pendingMessages.length > 0 && this.running && !signal.aborted) {
          const msg = pendingMessages.shift()!;
          await this.handleSseMessage(port, msg, isReconnectSamePort, signal);
        }
      }
    } finally {
      reader.releaseLock();
    }
  }

  private async handleSseMessage(
    port: number,
    msg: ParsedSseMessage,
    isReconnectSamePort: boolean,
    signal: AbortSignal
  ): Promise<void> {
    if (msg.event === "ping") return;
    if (msg.id) {
      this.lastCursor = msg.id;
    }

    let frame: MausBotServerFrame;
    try {
      frame = JSON.parse(msg.data) as MausBotServerFrame;
    } catch {
      return;
    }

    if (!frame || typeof frame.kind !== "string" || frame.kind === "ping") {
      return;
    }

    if (frame.kind === "hello") {
      const hello = frame as { kind: "hello"; cursor?: string; resumed?: boolean };
      if (typeof hello.cursor === "string" && hello.cursor.length > 0) {
        this.lastCursor = hello.cursor;
      }
      if (hello.resumed === false && isReconnectSamePort) {
        await this.fetchBotsSnapshot(port, signal);
      }
      this.connectedPort = port;
      this.emitStatus({
        status: "connected",
        port,
        botCount: this.botsById.size
      });
      this.options.onFrame?.(frame);
      return;
    }

    if (frame.kind === "bot") {
      const botFrame = frame as { kind: "bot"; bot: MausBotWireBot; tasksPartial?: boolean };
      const prevSize = this.botsById.size;
      this.upsertBot(botFrame.bot, botFrame.tasksPartial);
      if (this.botsById.size !== prevSize) {
        this.emitStatus({
          status: "connected",
          port,
          botCount: this.botsById.size
        });
      }
      this.options.onFrame?.({
        kind: "bot",
        bot: sanitizeBotForMemory(botFrame.bot),
        ...(botFrame.tasksPartial ? { tasksPartial: true } : {})
      });
      return;
    }

    if (frame.kind === "bot.deleted") {
      const delFrame = frame as { kind: "bot.deleted"; botId: string };
      if (typeof delFrame.botId === "string") {
        this.removeBot(delFrame.botId);
        this.emitStatus({
          status: "connected",
          port,
          botCount: this.botsById.size
        });
      }
      this.options.onFrame?.(frame);
      return;
    }

    if (
      frame.kind === "runtime" ||
      frame.kind === "group" ||
      frame.kind === "group.deleted" ||
      frame.kind === "message" ||
      frame.kind === "message.patch"
    ) {
      this.options.onFrame?.(frame);
    }
  }
}
