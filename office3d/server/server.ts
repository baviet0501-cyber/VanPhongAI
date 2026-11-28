import { execFile } from "node:child_process";
import { EventEmitter } from "node:events";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  MausBotBridge,
  readVanPhongConfig,
  type MausBotBridgeOptions,
  type MausBotServerFrame,
  type MausBotStatusEvent,
  type MausBotWireBot
} from "./mausbot-bridge.js";
import { createCaiDoiHandler, type CaiDoiHandlerOptions } from "./cai-doi.js";
import {
  createChatHandler,
  sanitizeWireMessage,
  type ChatHandlerOptions
} from "./chat-api.js";
import { createLoTrinhHandler, type LoTrinhHandlerOptions } from "./lo-trinh-api.js";
import { BoNaoBackupService } from "./sao-luu-bo-nao.js";
import {
  ROBOT_ROSTER,
  mergeRobotMapForSave,
  readRobotMapFile,
  resolveRobotMap,
  validateRobotMapInput,
  writeRobotMapFileAtomic,
  type RobotMapRecord
} from "./robot-map.js";
import {
  DEFAULT_WAITING_OWNER_DELAY_MS,
  createTranslatorState,
  createWaitingOwnerDebouncer,
  seedTranslatorStateFromSnapshot,
  stripMcpPrefix,
  translateFrame,
  truncateLabel,
  type TranslatorState
} from "./translate.js";

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT_DIR = path.resolve(MODULE_DIR, "..", "..");
const DEFAULT_UI_DIR = path.resolve(MODULE_DIR, "..", "ui");
const DEFAULT_THREE_DIR = path.resolve(DEFAULT_ROOT_DIR, "node_modules", "three");

export const LOOPBACK_HOST = "127.0.0.1" as const;
export const DEFAULT_PORT = 4173;
export const TOKEN_HEADER = "x-vanphongai-token" as const;
const MAX_BODY_BYTES = 256 * 1024;

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon"
};

export interface OfficeBusEvent {
  type: string;
  payload: unknown;
  at: string;
}

export class OfficeEventBus {
  private readonly emitter = new EventEmitter();

  constructor() {
    this.emitter.setMaxListeners(100);
  }

  emit(type: string, payload: unknown): OfficeBusEvent {
    const event: OfficeBusEvent = {
      type,
      payload,
      at: new Date().toISOString()
    };
    this.emitter.emit("event", event);
    return event;
  }

  subscribe(listener: (event: OfficeBusEvent) => void): () => void {
    this.emitter.on("event", listener);
    return () => {
      this.emitter.off("event", listener);
    };
  }
}

export type RouteHandler = (
  req: http.IncomingMessage,
  res: http.ServerResponse,
  url: URL
) => Promise<boolean> | boolean;

export interface Office3dServerOptions {
  rootDir?: string;
  port?: number;
  uiDir?: string;
  threeDir?: string;
  pingIntervalMs?: number;
  waitingOwnerDelayMs?: number;
  eventBus?: OfficeEventBus;
  initialEvents?: () => OfficeBusEvent[];
  handleApiRoute?: RouteHandler;
  enableMausBotBridge?: boolean;
  enableBoNaoBackup?: boolean;
  mausbotBridgeOptions?: Omit<MausBotBridgeOptions, "onStatus" | "onBotsSnapshot" | "onFrame">;
  /** Optional static bot provider for isolated API testing without a live bridge. */
  getBotsOverride?: () => MausBotWireBot[];
  /** Optional overrides for Cài đội routes (used in isolated tests). */
  caiDoiOptions?: Omit<CaiDoiHandlerOptions, "rootDir" | "eventBus">;
  /** Optional overrides for Lộ trình routes (used in isolated tests). */
  loTrinhOptions?: Omit<LoTrinhHandlerOptions, "rootDir" | "eventBus">;
  /** Optional overrides for Chat routes (used in isolated tests). */
  chatOptions?: Omit<ChatHandlerOptions, "rootDir" | "eventBus">;
}

export interface RunningOffice3dServer {
  host: typeof LOOPBACK_HOST;
  port: number;
  baseUrl: string;
  token: string;
  eventBus: OfficeEventBus;
  server: http.Server;
  bridge: MausBotBridge | null;
  boNaoBackup: BoNaoBackupService | null;
  close: () => Promise<void>;
}

export function parsePort(raw: string | undefined, fallback = DEFAULT_PORT): number {
  if (!raw) return fallback;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 65535) {
    return fallback;
  }
  return parsed;
}

function hasUnsafePathSequence(rawPath: string): boolean {
  if (rawPath.includes("\0") || rawPath.includes("\\")) return true;
  if (/(^|\/)\.\.(\/|$)/.test(rawPath)) return true;
  if (/%2e/i.test(rawPath) || /%5c/i.test(rawPath) || /%00/i.test(rawPath)) return true;
  return false;
}

export async function resolveSafeStaticPath(
  baseDir: string,
  rawRelPath: string
): Promise<string | null> {
  if (hasUnsafePathSequence(rawRelPath)) return null;

  let decoded: string;
  try {
    decoded = decodeURIComponent(rawRelPath);
  } catch {
    return null;
  }

  if (hasUnsafePathSequence(decoded)) return null;

  const trimmed = decoded.replace(/^\/+/, "");
  const resolvedBase = path.resolve(baseDir);
  const candidate = path.resolve(resolvedBase, trimmed);

  if (candidate !== resolvedBase && !candidate.startsWith(resolvedBase + path.sep)) {
    return null;
  }

  try {
    const realBase = await fs.realpath(resolvedBase);
    const realTarget = await fs.realpath(candidate);
    if (realTarget !== realBase && !realTarget.startsWith(realBase + path.sep)) {
      return null;
    }
    const stat = await fs.stat(realTarget);
    if (!stat.isFile()) return null;
    return realTarget;
  } catch {
    return null;
  }
}

export function isValidToken(provided: string | string[] | undefined, expected: string): boolean {
  if (typeof provided !== "string" || provided.length === 0) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function isAllowedHostHeader(
  hostHeader: string | string[] | undefined,
  port: number
): boolean {
  if (typeof hostHeader !== "string") return false;
  const normalized = hostHeader.trim().toLowerCase();
  return normalized === `127.0.0.1:${port}` || normalized === `localhost:${port}`;
}

interface BotMetaEntry {
  name: string;
  title: string;
}

function buildBotMetaSnapshot(bots: readonly MausBotWireBot[]): Map<string, BotMetaEntry> {
  const snapshot = new Map<string, BotMetaEntry>();
  for (const b of bots) {
    snapshot.set(b.id, { name: b.name ?? "", title: b.title ?? "" });
  }
  return snapshot;
}

function isBotMetaEqual(
  a: ReadonlyMap<string, BotMetaEntry>,
  b: ReadonlyMap<string, BotMetaEntry>
): boolean {
  if (a.size !== b.size) return false;
  for (const [id, entryA] of a.entries()) {
    const entryB = b.get(id);
    if (!entryB || entryA.name !== entryB.name || entryA.title !== entryB.title) {
      return false;
    }
  }
  return true;
}

function isRobotMapEqual(a: Readonly<RobotMapRecord>, b: Readonly<RobotMapRecord>): boolean {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(b, key) || a[key] !== b[key]) {
      return false;
    }
  }
  return true;
}

export function injectTokenIntoHtml(html: string, token: string): string {
  const metaTag = `<meta name="vanphongai-token" content="${token}" />`;
  if (/<\/head>/i.test(html)) {
    return html.replace(/<\/head>/i, `  ${metaTag}\n</head>`);
  }
  return `${metaTag}\n${html}`;
}

export function sendJson(res: http.ServerResponse, statusCode: number, body: unknown): void {
  const data = JSON.stringify(body);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(data);
}

export async function readJsonBody(req: http.IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let total = 0;

  for await (const chunk of req) {
    const buf = typeof chunk === "string" ? Buffer.from(chunk, "utf8") : (chunk as Buffer);
    total += buf.length;
    if (total > MAX_BODY_BYTES) {
      throw new Error("BODY_TOO_LARGE");
    }
    chunks.push(buf);
  }

  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  return JSON.parse(raw) as unknown;
}

export async function createOffice3dServer(
  options: Office3dServerOptions = {}
): Promise<RunningOffice3dServer> {
  const rootDir = path.resolve(options.rootDir ?? DEFAULT_ROOT_DIR);
  const uiDir = path.resolve(options.uiDir ?? path.join(rootDir, "office3d", "ui"));
  const threeDir = path.resolve(
    options.threeDir ??
      (options.rootDir ? path.join(rootDir, "node_modules", "three") : DEFAULT_THREE_DIR)
  );
  const port = options.port ?? parsePort(process.env.VANPHONGAI_PORT, DEFAULT_PORT);
  const pingIntervalMs = options.pingIntervalMs ?? 25_000;
  const eventBus = options.eventBus ?? new OfficeEventBus();
  const token = crypto.randomBytes(24).toString("hex");

  let savedRobotMap: RobotMapRecord = await readRobotMapFile(rootDir);
  let effectiveRobotMap: RobotMapRecord = {};
  let lastBotMeta: Map<string, BotMetaEntry> = new Map();
  let translatorState: TranslatorState = createTranslatorState();
  let latestMausBotStatus: MausBotStatusEvent | null = null;
  let bridge: MausBotBridge | null = null;
  const waitingDebouncer = createWaitingOwnerDebouncer({
    delayMs: options.waitingOwnerDelayMs ?? DEFAULT_WAITING_OWNER_DELAY_MS,
    onEmit: (evt) => {
      eventBus.emit(evt.type, evt.payload);
    }
  });

  const getCurrentBots = (): MausBotWireBot[] => {
    if (options.getBotsOverride) return options.getBotsOverride();
    return bridge ? bridge.getBots() : [];
  };

  const handleCaiDoiRoute = createCaiDoiHandler({
    rootDir,
    eventBus,
    getCurrentBots,
    ...options.caiDoiOptions
  });

  const handleLoTrinhRoute = createLoTrinhHandler({
    rootDir,
    eventBus,
    getCurrentBots,
    ...(options.loTrinhOptions ?? options.caiDoiOptions)
  });

  const handleChatRoute = createChatHandler({
    rootDir,
    eventBus,
    getCurrentBots,
    ...options.chatOptions
  });

  const refreshEffectiveMap = (): RobotMapRecord => {
    effectiveRobotMap = resolveRobotMap(getCurrentBots(), savedRobotMap);
    return effectiveRobotMap;
  };

  if (options.enableMausBotBridge !== false) {
    bridge = new MausBotBridge({
      rootDir,
      ...options.mausbotBridgeOptions,
      onStatus: (status) => {
        latestMausBotStatus = status;
        if (status.status !== "connected") {
          waitingDebouncer.cancelAll();
        }
        eventBus.emit("mausbot_status", status);
      },
      onBotsSnapshot: (bots) => {
        effectiveRobotMap = resolveRobotMap(bots, savedRobotMap);
        lastBotMeta = buildBotMetaSnapshot(bots);
        translatorState = seedTranslatorStateFromSnapshot(bots);
      },
      onFrame: (frame: MausBotServerFrame) => {
        if (frame.kind === "bot" || frame.kind === "bot.deleted") {
          const prevMap = effectiveRobotMap;
          const prevMeta = lastBotMeta;
          const nextMap = refreshEffectiveMap();
          const nextMeta = buildBotMetaSnapshot(getCurrentBots());
          lastBotMeta = nextMeta;
          if (!isBotMetaEqual(prevMeta, nextMeta) || !isRobotMapEqual(prevMap, nextMap)) {
            eventBus.emit("robots_map_updated", { map: nextMap });
          }
        }
        const activeBridge = bridge;
        if (!activeBridge) return;
        if (
          (frame.kind === "message" || frame.kind === "message.patch") &&
          "threadId" in frame &&
          typeof frame.threadId === "string" &&
          "message" in frame &&
          frame.message &&
          typeof frame.message === "object"
        ) {
          const msgBotId = activeBridge.getBotIdForThread(frame.threadId) ?? null;
          eventBus.emit("chat_message", {
            botId: msgBotId,
            threadId: frame.threadId,
            patch: frame.kind === "message.patch",
            message: sanitizeWireMessage(
              frame.message as Parameters<typeof sanitizeWireMessage>[0]
            )
          });
          return;
        }
        if (frame.kind === "runtime" && "event" in frame && frame.event && typeof frame.event === "object") {
          const ev = frame.event as {
            type?: string;
            threadId?: string;
            botId?: string;
            itemType?: string;
            title?: string;
            ok?: boolean;
          };
          const botId =
            ev.type === "content.delta" && typeof ev.botId === "string" && ev.botId.length > 0
              ? ev.botId
              : typeof ev.threadId === "string"
                ? activeBridge.getBotIdForThread(ev.threadId)
                : undefined;
          if (botId) {
            let chatLabel = "";
            let busy = true;
            if (ev.type === "turn.started") {
              chatLabel = "Đang nhận việc…";
            } else if (ev.type === "item.started" && ev.itemType === "reasoning") {
              chatLabel = "Đang suy nghĩ…";
            } else if (ev.type === "item.started" && ev.itemType === "tool") {
              const toolName = stripMcpPrefix(typeof ev.title === "string" ? ev.title : "");
              chatLabel = truncateLabel(`Đang dùng: ${toolName || "tool"}`);
            } else if (ev.type === "content.delta") {
              chatLabel = "Đang trả lời…";
            } else if (ev.type === "request.opened") {
              chatLabel = "Chờ Chủ duyệt";
              busy = false;
            } else if (ev.type === "turn.completed") {
              chatLabel = ev.ok === false ? "Lượt xử lý gặp lỗi" : "";
              busy = false;
            } else if (ev.type === "runtime.error") {
              chatLabel = "Lượt xử lý gặp sự cố";
              busy = false;
            }
            if (
              ev.type === "turn.started" ||
              ev.type === "item.started" ||
              ev.type === "content.delta" ||
              ev.type === "request.opened" ||
              ev.type === "turn.completed" ||
              ev.type === "runtime.error"
            ) {
              eventBus.emit("chat_activity", {
                botId,
                threadId: ev.threadId ?? "",
                phase: ev.type,
                label: chatLabel,
                busy
              });
            }
          }
        }
        const result = translateFrame(translatorState, frame, {
          getBotIdForThread: (tid) => activeBridge.getBotIdForThread(tid),
          getRobotIdForBot: (bid) => effectiveRobotMap[bid] ?? null
        });
        translatorState = result.state;
        for (const evt of result.events) {
          waitingDebouncer.handle(evt);
        }
      }
    });
    await bridge.start();
  } else {
    lastBotMeta = buildBotMetaSnapshot(getCurrentBots());
    refreshEffectiveMap();
  }

  let boNaoBackup: BoNaoBackupService | null = null;
  if (options.enableBoNaoBackup !== false) {
    const cfg = await readVanPhongConfig(rootDir);
    if (cfg.boNao?.dir) {
      boNaoBackup = new BoNaoBackupService({
        boNao: cfg.boNao,
        mausbotDataDir: cfg.mausbot.dataDir,
        getBots: getCurrentBots,
        eventBus
      });
      boNaoBackup.start();
    }
  }

  const sseClients = new Set<{
    res: http.ServerResponse;
    unsubscribe: () => void;
    pingTimer: NodeJS.Timeout;
  }>();

  const server = http.createServer(async (req, res) => {
    try {
      const addr = server.address();
      const activePort = addr && typeof addr === "object" ? addr.port : port;
      if (!isAllowedHostHeader(req.headers.host, activePort)) {
        sendJson(res, 403, { ok: false, error: "FORBIDDEN" });
        return;
      }

      const method = (req.method ?? "GET").toUpperCase();
      const rawUrl = req.url ?? "/";
      const rawPathOnly = rawUrl.split("?")[0] ?? "/";

      if (hasUnsafePathSequence(rawPathOnly)) {
        sendJson(res, 403, { ok: false, error: "INVALID_PATH" });
        return;
      }

      const url = new URL(rawUrl, `http://${LOOPBACK_HOST}`);

      // Every POST request requires valid startup x-vanphongai-token header
      if (method === "POST") {
        const provided = req.headers[TOKEN_HEADER];
        if (!isValidToken(provided, token)) {
          sendJson(res, 403, { ok: false, error: "FORBIDDEN" });
          return;
        }
      }

      if (method === "GET" && url.pathname === "/api/health") {
        sendJson(res, 200, {
          ok: true,
          app: "vanphongai",
          version: "2.0.0"
        });
        return;
      }

      if (method === "GET" && url.pathname === "/api/robots") {
        const bots = getCurrentBots();
        const map = refreshEffectiveMap();
        sendJson(res, 200, {
          bots: bots.map((b) => ({
            id: b.id,
            name: b.name,
            title: b.title ?? "",
            activity: b.activity ?? null,
            defaultBot: Boolean(b.defaultBot),
            chiefOfStaff: Boolean(b.chiefOfStaff)
          })),
          map,
          robots: ROBOT_ROSTER
        });
        return;
      }

      if (method === "POST" && url.pathname === "/api/robots/save") {
        let body: unknown;
        try {
          body = await readJsonBody(req);
        } catch (err) {
          const msg =
            err instanceof Error && err.message === "BODY_TOO_LARGE"
              ? "Dữ liệu quá lớn."
              : "JSON không hợp lệ.";
          sendJson(res, 400, { ok: false, error: msg });
          return;
        }

        const candidate =
          body && typeof body === "object" && "map" in body
            ? (body as { map: unknown }).map
            : body;

        const validation = validateRobotMapInput(candidate);
        if (!validation.ok) {
          sendJson(res, 400, { ok: false, error: validation.error });
          return;
        }

        const currentBotIds = new Set(getCurrentBots().map((b) => b.id));
        const mergedMap = mergeRobotMapForSave(savedRobotMap, validation.map, currentBotIds);
        await writeRobotMapFileAtomic(rootDir, mergedMap);
        savedRobotMap = { ...mergedMap };
        const effective = refreshEffectiveMap();
        eventBus.emit("robots_map_updated", { map: effective });
        sendJson(res, 200, { ok: true, map: effective });
        return;
      }

      if (method === "GET" && url.pathname === "/api/events") {
        res.writeHead(200, {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
          "X-Accel-Buffering": "no"
        });
        res.write(": connected\n\n");

        const writeEvent = (evt: OfficeBusEvent) => {
          if (!res.writableEnded) {
            res.write(`data: ${JSON.stringify(evt)}\n\n`);
          }
        };

        if (latestMausBotStatus) {
          writeEvent({
            type: "mausbot_status",
            payload: latestMausBotStatus,
            at: new Date().toISOString()
          });
        }

        if (options.initialEvents) {
          for (const evt of options.initialEvents()) {
            writeEvent(evt);
          }
        }

        const unsubscribe = eventBus.subscribe(writeEvent);
        const pingTimer = setInterval(() => {
          if (!res.writableEnded) {
            res.write(": ping\n\n");
          }
        }, pingIntervalMs);
        pingTimer.unref();

        const clientEntry = { res, unsubscribe, pingTimer };
        sseClients.add(clientEntry);

        req.on("close", () => {
          clearInterval(pingTimer);
          unsubscribe();
          sseClients.delete(clientEntry);
        });
        return;
      }

      if (url.pathname.startsWith("/api/cai-doi/")) {
        const handledCaiDoi = await handleCaiDoiRoute(req, res, url);
        if (handledCaiDoi) return;
      }

      if (url.pathname.startsWith("/api/lo-trinh/")) {
        const handledLoTrinh = await handleLoTrinhRoute(req, res, url);
        if (handledLoTrinh) return;
      }

      if (url.pathname.startsWith("/api/chat/") || url.pathname.startsWith("/api/the/")) {
        const handledChat = await handleChatRoute(req, res, url);
        if (handledChat) return;
      }

      if (url.pathname.startsWith("/api/") && options.handleApiRoute) {
        const handled = await options.handleApiRoute(req, res, url);
        if (handled) return;
      }

      if (method === "POST") {
        sendJson(res, 404, { ok: false, error: "NOT_FOUND" });
        return;
      }

      if (method !== "GET" && method !== "HEAD") {
        sendJson(res, 405, { ok: false, error: "METHOD_NOT_ALLOWED" });
        return;
      }

      // [S1] Trang Cài đội cũ chuyển hướng 302 sang Lộ trình
      if (rawPathOnly === "/cai-doi.html") {
        res.writeHead(302, {
          Location: "/lo-trinh.html",
          "Cache-Control": "no-store"
        });
        res.end();
        return;
      }

      // [H5] Bỏ trang Lộ trình riêng: chuyển hướng 302 về trang văn phòng 3D
      if (rawPathOnly === "/lo-trinh.html") {
        res.writeHead(302, {
          Location: "/",
          "Cache-Control": "no-store"
        });
        res.end();
        return;
      }

      // Serve /vendor/three/* from node_modules/three
      if (rawPathOnly.startsWith("/vendor/three/")) {
        const rel = rawPathOnly.slice("/vendor/three/".length);
        const target = await resolveSafeStaticPath(threeDir, rel);
        if (!target) {
          sendJson(res, 404, { ok: false, error: "NOT_FOUND" });
          return;
        }
        const ext = path.extname(target).toLowerCase();
        const contentType = MIME_TYPES[ext] ?? "application/octet-stream";
        const content = await fs.readFile(target);
        res.writeHead(200, {
          "Content-Type": contentType,
          "Cache-Control": "public, max-age=3600"
        });
        res.end(method === "HEAD" ? undefined : content);
        return;
      }

      // Serve static UI files from office3d/ui/
      const isRootIndex = rawPathOnly === "/" || rawPathOnly === "/index.html";
      const relUiPath = isRootIndex ? "index.html" : rawPathOnly.slice(1);
      const target = await resolveSafeStaticPath(uiDir, relUiPath);
      if (!target) {
        sendJson(res, 404, { ok: false, error: "NOT_FOUND" });
        return;
      }

      const ext = path.extname(target).toLowerCase();
      if (isRootIndex || ext === ".html") {
        const rawHtml = await fs.readFile(target, "utf8");
        const injected = injectTokenIntoHtml(rawHtml, token);
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store"
        });
        res.end(method === "HEAD" ? undefined : injected);
        return;
      }

      const contentType = MIME_TYPES[ext] ?? "application/octet-stream";
      const content = await fs.readFile(target);
      res.writeHead(200, {
        "Content-Type": contentType,
        "Cache-Control": "no-cache"
      });
      res.end(method === "HEAD" ? undefined : content);
    } catch {
      if (!res.headersSent) {
        sendJson(res, 500, { ok: false, error: "INTERNAL_ERROR" });
      } else {
        res.end();
      }
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, LOOPBACK_HOST, () => {
      server.off("error", reject);
      resolve();
    });
  });

  const addr = server.address() as AddressInfo;
  const actualPort = addr.port;

  return {
    host: LOOPBACK_HOST,
    port: actualPort,
    baseUrl: `http://${LOOPBACK_HOST}:${actualPort}`,
    token,
    eventBus,
    server,
    bridge,
    boNaoBackup,
    close: async () => {
      waitingDebouncer.cancelAll();
      boNaoBackup?.stop();
      if (bridge) {
        await bridge.stop();
      }
      for (const client of sseClients) {
        clearInterval(client.pingTimer);
        client.unsubscribe();
        if (!client.res.writableEnded) {
          client.res.end();
        }
      }
      sseClients.clear();
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    }
  };
}

function openBrowserUrl(url: string): void {
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(url)) return;
  if (process.platform === "win32") {
    execFile("cmd.exe", ["/c", "start", "", url], { windowsHide: true }, () => undefined);
  } else if (process.platform === "darwin") {
    execFile("open", [url], () => undefined);
  } else {
    execFile("xdg-open", [url], () => undefined);
  }
}

const isDirectEntry =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectEntry) {
  const shouldOpen = process.argv.includes("--open");
  createOffice3dServer({ uiDir: DEFAULT_UI_DIR, threeDir: DEFAULT_THREE_DIR })
    .then((running) => {
      console.log(`VanPhongAI 3D đang chạy tại ${running.baseUrl}`);
      if (shouldOpen) {
        openBrowserUrl(running.baseUrl);
      }
      const shutdown = () => {
        void running.close().finally(() => process.exit(0));
      };
      process.once("SIGINT", shutdown);
      process.once("SIGTERM", shutdown);
    })
    .catch((err: unknown) => {
      console.error(
        "Không thể khởi động máy chủ VanPhongAI 3D:",
        err instanceof Error ? err.message : String(err)
      );
      process.exit(1);
    });
}
