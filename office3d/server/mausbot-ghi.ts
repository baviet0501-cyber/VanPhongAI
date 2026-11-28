import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fsSync from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { MausBotRoutineCreateBody } from "../../doi/lich.js";
import {
  DEFAULT_MAUSBOT_PORTS,
  buildCandidatePorts,
  detectLoaiDeXuat,
  discoverMausBotPort,
  mausbotGet,
  type MausBotBotsResponse,
  type MausBotOptionCardData,
  type MausBotWireBot,
  type MausBotWireBotWithMessages,
  type MausBotWireMessage,
  type VanPhongConfig
} from "./mausbot-bridge.js";

export const DEFAULT_CLI_TIMEOUT_MS = 60_000;
export const DEFAULT_HTTP_TIMEOUT_MS = 15_000;
export const DEFAULT_CLI_CMD: readonly string[] = ["openmausbot"];
export const MAX_CHAT_TEXT_LENGTH = 8_000;
export const BOT_ID_RX = /^[\w-]+$/;

export type CliRunner = (
  command: string,
  args: readonly string[],
  options?: { cwd?: string; timeoutMs?: number }
) => Promise<{ stdout: string; stderr: string; exitCode: number }>;

export interface TeamApplyResult {
  ok: boolean;
  dryRun: boolean;
  file: string;
  plan: string[];
  created: number;
  changed: number;
  unchanged: number;
  deleted: number;
  applied: boolean;
  writes: number;
  warnings: string[];
}

export interface MausBotRoutineRecord {
  id: string;
  name: string;
  botId: string;
  enabled: boolean;
  prompt?: string;
  schedule?: unknown;
}

export interface MausBotModelOption {
  id: string;
  instanceId: string;
  modelId: string;
  label: string;
  engineName: string;
  available: boolean;
  isDefault: boolean;
}

export interface MausBotSendResult {
  ok: boolean;
  botId: string;
  taskId?: string;
  sendId: string;
  kyTu: number;
  dryRun: boolean;
  deduped?: boolean;
}

export function tinhSendId(buoc: string, text: string): string {
  const hash = crypto.createHash("sha256").update(`${buoc}\n${text}`, "utf8").digest("hex");
  return `vp-${buoc.toLowerCase()}-${hash.slice(0, 32)}`;
}

export function taoSendIdNgauNhien(prefix = "vp-chat"): string {
  return `${prefix}-${crypto.randomBytes(12).toString("hex")}`;
}

export function isCardPending(card: MausBotOptionCardData | undefined | null): boolean {
  if (!card || typeof card.requestId !== "string" || card.requestId.trim().length === 0) {
    return false;
  }
  return !card.answered && !card.dismissed && !card.expired && !card.stopped && !card.autoApplied;
}

export interface BotMessagesSnapshot {
  bot: MausBotWireBot;
  threadId: string;
  messages: MausBotWireMessage[];
}

export type CardRespondBehavior = "allow" | "deny" | "answer";

export interface TraLoiTheInput {
  botId: string;
  threadId?: string;
  requestId: string;
  behavior: CardRespondBehavior;
  message?: string;
}

export interface TraLoiTheResult {
  ok: true;
  botId: string;
  threadId: string;
  requestId: string;
  behavior: CardRespondBehavior;
  outcome?: string;
}

const RESPOND_PATH_RX = /^\/api\/bots\/[\w-]+\/respond$/;
export const MAX_CARD_ANSWER_LENGTH = 4_000;

export class MausBotHttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "MausBotHttpError";
    this.status = status;
  }
}

function normalizeForPathCompare(p: string): string {
  const resolved = path.resolve(p);
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}

function tryRealpath(p: string): string | null {
  try {
    return fsSync.realpathSync(p);
  } catch {
    return null;
  }
}

export function isPathInsideDir(targetPath: string, parentDir: string): boolean {
  const targetNorm = normalizeForPathCompare(targetPath);
  const parentNorm = normalizeForPathCompare(parentDir);
  if (
    targetNorm === parentNorm ||
    targetNorm.startsWith(parentNorm + path.sep)
  ) {
    return true;
  }

  const realParent = tryRealpath(parentDir);
  const realTarget = tryRealpath(targetPath) ?? tryRealpath(path.dirname(targetPath));
  if (realParent && realTarget) {
    const pNorm = process.platform === "win32" ? realParent.toLowerCase() : realParent;
    const tNorm = process.platform === "win32" ? realTarget.toLowerCase() : realTarget;
    if (tNorm === pNorm || tNorm.startsWith(pNorm + path.sep)) {
      return true;
    }
  }
  return false;
}

export function assertTokenFileOutsideBoNao(tokenFile: string, boNaoDir?: string): void {
  const cleanToken = tokenFile.trim();
  if (!cleanToken) {
    throw new Error("Chưa cấu hình mausbot.tokenFile trong workspace/vanphongai.config.json.");
  }
  if (!boNaoDir || !boNaoDir.trim()) return;
  if (isPathInsideDir(cleanToken, boNaoDir)) {
    throw new Error(
      `TOKEN_FILE_IN_BO_NAO: Đường dẫn token (${cleanToken}) phải nằm NGOÀI thư mục Bộ não (${boNaoDir}).`
    );
  }
}

export function redactToken(text: string, token?: string): string {
  let out = text.replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer ***");
  if (token && token.length > 0) {
    out = out.replaceAll(token, "***");
    const encoded = encodeURIComponent(token);
    if (encoded !== token) {
      out = out.replaceAll(encoded, "***");
    }
  }
  return out;
}

function isLoopbackUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === "http:" && u.hostname === "127.0.0.1";
  } catch {
    return false;
  }
}

/**
 * CLI allowlist (Luật 2): ONLY `team apply` (optional `--dry-run`), `models`, and
 * `send <botId> --message-file <file> --task current --send-id <id> [--dry-run] --url <loopback> --token-file <file> --json`.
 * Explicitly forbids `--prune`, `--rotate-secrets`, `bots delete`, `set-model`, `engine set`, `send-channel`, positional send text, etc.
 */
export function assertAllowedCliArgs(args: readonly string[]): void {
  if (args.length === 0) {
    throw new Error("CLI_COMMAND_FORBIDDEN: empty args");
  }

  for (const a of args) {
    if (a === "--prune" || a.startsWith("--prune=") || a === "--rotate-secrets") {
      throw new Error(`CLI_COMMAND_FORBIDDEN: disallowed flag ${a}`);
    }
  }

  if (args[0] === "models") {
    let i = 1;
    while (i < args.length) {
      const f = args[i]!;
      if (f === "--json") {
        i += 1;
        continue;
      }
      if ((f === "--url" || f === "--token-file") && i + 1 < args.length) {
        if (f === "--url" && !isLoopbackUrl(args[i + 1]!)) {
          throw new Error(`CLI_COMMAND_FORBIDDEN: non-loopback url`);
        }
        i += 2;
        continue;
      }
      throw new Error(`CLI_COMMAND_FORBIDDEN: disallowed models arg ${f}`);
    }
    return;
  }

  if (args[0] === "team" && args[1] === "apply" && args.length >= 3) {
    const targetFile = args[2]!;
    if (!targetFile || targetFile.startsWith("-")) {
      throw new Error("CLI_COMMAND_FORBIDDEN: missing team apply file");
    }
    let i = 3;
    while (i < args.length) {
      const f = args[i]!;
      if (f === "--dry-run" || f === "--json") {
        i += 1;
        continue;
      }
      if ((f === "--url" || f === "--token-file") && i + 1 < args.length) {
        if (f === "--url" && !isLoopbackUrl(args[i + 1]!)) {
          throw new Error("CLI_COMMAND_FORBIDDEN: non-loopback url");
        }
        i += 2;
        continue;
      }
      throw new Error(`CLI_COMMAND_FORBIDDEN: disallowed team apply arg ${f}`);
    }
    return;
  }

  if (args[0] === "send" && args.length >= 3) {
    const targetBotId = args[1]!;
    if (!targetBotId || targetBotId.startsWith("-")) {
      throw new Error("CLI_COMMAND_FORBIDDEN: missing send botId");
    }
    let hasMessageFile = false;
    let hasTaskCurrent = false;
    let hasSendId = false;
    let hasUrl = false;
    let hasTokenFile = false;
    let hasJson = false;

    let i = 2;
    while (i < args.length) {
      const f = args[i]!;
      if (f === "--json") {
        hasJson = true;
        i += 1;
        continue;
      }
      if (f === "--dry-run") {
        i += 1;
        continue;
      }
      if (
        (f === "--message-file" ||
          f === "--task" ||
          f === "--send-id" ||
          f === "--url" ||
          f === "--token-file") &&
        i + 1 < args.length
      ) {
        const val = args[i + 1]!;
        if (!val || val.startsWith("-")) {
          throw new Error(`CLI_COMMAND_FORBIDDEN: invalid value for ${f}`);
        }
        if (f === "--message-file") {
          if (hasMessageFile) throw new Error("CLI_COMMAND_FORBIDDEN: duplicate --message-file");
          hasMessageFile = true;
        } else if (f === "--task") {
          if (val !== "current") {
            throw new Error(`CLI_COMMAND_FORBIDDEN: send --task must be current`);
          }
          hasTaskCurrent = true;
        } else if (f === "--send-id") {
          hasSendId = true;
        } else if (f === "--url") {
          if (!isLoopbackUrl(val)) {
            throw new Error("CLI_COMMAND_FORBIDDEN: non-loopback url");
          }
          hasUrl = true;
        } else if (f === "--token-file") {
          hasTokenFile = true;
        }
        i += 2;
        continue;
      }
      throw new Error(`CLI_COMMAND_FORBIDDEN: disallowed send arg ${f}`);
    }

    if (!hasMessageFile || !hasTaskCurrent || !hasSendId || !hasUrl || !hasTokenFile || !hasJson) {
      throw new Error("CLI_COMMAND_FORBIDDEN: send missing required flags");
    }
    return;
  }

  throw new Error(`CLI_COMMAND_FORBIDDEN: ${args.slice(0, 2).join(" ")}`);
}

/**
 * HTTP write allowlist (Luật 2):
 * - GET or POST on http://127.0.0.1:<port>/api/routines
 * - POST on http://127.0.0.1:<port>/api/bots/<id>/respond (Trả lời thẻ)
 */
export function assertAllowedWriteHttp(method: string, urlStr: string): void {
  const m = method.toUpperCase();
  if (m !== "GET" && m !== "POST") {
    throw new Error(`HTTP_REQUEST_FORBIDDEN: disallowed method ${m}`);
  }
  const u = new URL(urlStr);
  if (u.protocol !== "http:" || u.hostname !== "127.0.0.1") {
    throw new Error(`HTTP_REQUEST_FORBIDDEN: disallowed host ${u.hostname}`);
  }
  if (u.pathname === "/api/routines") {
    return;
  }
  if (m === "POST" && RESPOND_PATH_RX.test(u.pathname)) {
    return;
  }
  throw new Error(`HTTP_REQUEST_FORBIDDEN: disallowed target ${u.pathname}`);
}

export const defaultCliRunner: CliRunner = (command, args, options) => {
  return new Promise((resolve, reject) => {
    execFile(
      command,
      [...args],
      {
        cwd: options?.cwd,
        timeout: options?.timeoutMs ?? DEFAULT_CLI_TIMEOUT_MS,
        windowsHide: true,
        maxBuffer: 4 * 1024 * 1024
      },
      (err, stdout, stderr) => {
        if (!err) {
          resolve({ stdout: String(stdout ?? ""), stderr: String(stderr ?? ""), exitCode: 0 });
          return;
        }
        const execErr = err as NodeJS.ErrnoException & { code?: unknown };
        if (typeof execErr.code === "number") {
          resolve({
            stdout: String(stdout ?? ""),
            stderr: String(stderr ?? ""),
            exitCode: execErr.code
          });
          return;
        }
        reject(err);
      }
    );
  });
};

export interface MausBotWriterOptions {
  config: Pick<VanPhongConfig, "mausbot" | "boNao">;
  cliRunner?: CliRunner;
  fetchImpl?: typeof fetch;
  getBots?: () => MausBotWireBot[];
  candidatePorts?: readonly number[];
  probeTimeoutMs?: number;
}

export class MausBotWriter {
  private readonly options: MausBotWriterOptions;
  private readonly cliRunner: CliRunner;
  private readonly fetchImpl: typeof fetch;

  constructor(options: MausBotWriterOptions) {
    this.options = options;
    this.cliRunner = options.cliRunner ?? defaultCliRunner;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
  }

  private getCliCommand(): { command: string; prefixArgs: string[] } {
    const configured = this.options.config.mausbot.cli;
    const parts = configured && configured.length > 0 ? configured : [...DEFAULT_CLI_CMD];
    return {
      command: parts[0]!,
      prefixArgs: parts.slice(1)
    };
  }

  private getTokenFilePath(): string {
    const tokenFile = this.options.config.mausbot.tokenFile?.trim();
    if (!tokenFile) {
      throw new Error("Chưa cấu hình mausbot.tokenFile trong workspace/vanphongai.config.json.");
    }
    assertTokenFileOutsideBoNao(tokenFile, this.options.config.boNao?.dir);
    return path.resolve(tokenFile);
  }

  private async readToken(): Promise<{ tokenFile: string; token: string }> {
    const tokenFile = this.getTokenFilePath();
    let raw: string;
    try {
      raw = await fs.readFile(tokenFile, "utf8");
    } catch {
      throw new Error(`Không đọc được file token tại: ${tokenFile}`);
    }
    const token = raw.trim();
    if (!token) {
      throw new Error(`File token rỗng: ${tokenFile}`);
    }
    return { tokenFile, token };
  }

  private async resolvePort(): Promise<number> {
    const ports = this.options.candidatePorts
      ? [...this.options.candidatePorts]
      : buildCandidatePorts(this.options.config.mausbot.port, DEFAULT_MAUSBOT_PORTS);
    const port = await discoverMausBotPort(ports, {
      timeoutMs: this.options.probeTimeoutMs ?? 1_500,
      fetchImpl: this.fetchImpl
    });
    if (port === null) {
      throw new Error("Chưa kết nối được tới OpenMausBot trên 127.0.0.1.");
    }
    return port;
  }

  private async runCli(
    cliArgs: readonly string[],
    tokenToRedact?: string
  ): Promise<{ stdout: string; stderr: string; exitCode: number }> {
    assertAllowedCliArgs(cliArgs);
    const { command, prefixArgs } = this.getCliCommand();
    try {
      return await this.cliRunner(command, [...prefixArgs, ...cliArgs], {
        timeoutMs: DEFAULT_CLI_TIMEOUT_MS
      });
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : String(err);
      throw new Error(`Không chạy được CLI OpenMausBot: ${redactToken(rawMsg, tokenToRedact)}`);
    }
  }

  async teamApply(file: string, opts: { dryRun: boolean }): Promise<TeamApplyResult> {
    const { tokenFile, token } = await this.readToken();
    const port = await this.resolvePort();
    const absFile = path.resolve(file);
    const args = [
      "team",
      "apply",
      absFile,
      ...(opts.dryRun ? ["--dry-run"] : []),
      "--url",
      `http://127.0.0.1:${port}`,
      "--token-file",
      tokenFile,
      "--json"
    ];

    const res = await this.runCli(args, token);
    let parsed: Record<string, unknown> | null = null;
    try {
      parsed = JSON.parse(res.stdout) as Record<string, unknown>;
    } catch {
      parsed = null;
    }

    if (res.exitCode !== 0 || !parsed || parsed.ok === false) {
      const rawErr =
        (parsed && typeof parsed.error === "string" ? parsed.error : "") ||
        res.stderr.trim() ||
        res.stdout.trim() ||
        `CLI thoát mã ${res.exitCode}`;
      throw new Error(`Lỗi team apply: ${redactToken(rawErr, token)}`);
    }

    return {
      ok: true,
      dryRun: opts.dryRun,
      file: typeof parsed.file === "string" ? parsed.file : absFile,
      plan: Array.isArray(parsed.plan) ? parsed.plan.map((l) => redactToken(String(l), token)) : [],
      created: Number(parsed.created) || 0,
      changed: Number(parsed.changed) || 0,
      unchanged: Number(parsed.unchanged) || 0,
      deleted: Number(parsed.deleted) || 0,
      applied: Boolean(parsed.applied),
      writes: Number(parsed.writes) || 0,
      warnings: Array.isArray(parsed.warnings)
        ? parsed.warnings.map((w) => redactToken(String(w), token))
        : []
    };
  }

  async docLich(): Promise<MausBotRoutineRecord[]> {
    const { token } = await this.readToken();
    const port = await this.resolvePort();
    const url = `http://127.0.0.1:${port}/api/routines`;
    assertAllowedWriteHttp("GET", url);

    const res = await this.fetchImpl(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`
      },
      signal: AbortSignal.timeout(DEFAULT_HTTP_TIMEOUT_MS)
    });

    if (!res.ok) {
      const bodyText = redactToken(await res.text().catch(() => ""), token);
      throw new MausBotHttpError(
        res.status,
        res.status === 401
          ? "Token OpenMausBot đã hết hạn hoặc không hợp lệ (401)."
          : `Không đọc được danh sách lịch (${res.status}): ${bodyText || "lỗi máy chủ"}`
      );
    }

    const data = (await res.json()) as { routines?: MausBotRoutineRecord[] };
    return Array.isArray(data?.routines) ? data.routines : [];
  }

  async taoLich(input: MausBotRoutineCreateBody): Promise<MausBotRoutineRecord> {
    const { token } = await this.readToken();
    const port = await this.resolvePort();
    const url = `http://127.0.0.1:${port}/api/routines`;
    assertAllowedWriteHttp("POST", url);

    const res = await this.fetchImpl(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(DEFAULT_HTTP_TIMEOUT_MS)
    });

    if (!res.ok) {
      const bodyText = redactToken(await res.text().catch(() => ""), token);
      throw new MausBotHttpError(
        res.status,
        res.status === 401
          ? "Token OpenMausBot đã hết hạn hoặc không hợp lệ (401)."
          : `Không tạo được lịch "${input.name}" (${res.status}): ${bodyText || "lỗi máy chủ"}`
      );
    }

    const data = (await res.json()) as { routine?: MausBotRoutineRecord };
    if (!data?.routine || typeof data.routine.id !== "string") {
      throw new Error(`Phản hồi tạo lịch "${input.name}" không hợp lệ.`);
    }
    return data.routine;
  }

  async docModel(): Promise<MausBotModelOption[]> {
    let token: string | undefined;
    let tokenFile: string | undefined;
    if (this.options.config.mausbot.tokenFile?.trim()) {
      const read = await this.readToken();
      token = read.token;
      tokenFile = read.tokenFile;
    }

    const port = await this.resolvePort();
    const args = [
      "models",
      "--url",
      `http://127.0.0.1:${port}`,
      ...(tokenFile ? ["--token-file", tokenFile] : []),
      "--json"
    ];
    const res = await this.runCli(args, token);

    type ModelsPayload = {
      ok?: boolean;
      error?: string;
      instances?: Array<{
        instanceId?: string;
        displayName?: string;
        snapshot?: { state?: string };
        models?: {
          default?: string;
          options?: Array<string | { id?: string; label?: string; name?: string }>;
        };
      }>;
    };
    let parsed: ModelsPayload | null = null;
    try {
      parsed = JSON.parse(res.stdout) as ModelsPayload;
    } catch {
      parsed = null;
    }

    if (res.exitCode !== 0 || !parsed || !Array.isArray(parsed.instances)) {
      const rawErr =
        (parsed && typeof parsed.error === "string" ? parsed.error : "") ||
        res.stderr.trim() ||
        `CLI thoát mã ${res.exitCode}`;
      throw new Error(`Không đọc được danh sách model: ${redactToken(rawErr, token)}`);
    }

    const list: MausBotModelOption[] = [];
    const seenIds = new Set<string>();

    for (const inst of parsed.instances) {
      const instanceId = inst.instanceId?.trim();
      if (!instanceId) continue;
      const engineName = inst.displayName?.trim() || instanceId;
      const available = inst.snapshot?.state === "available";
      const defaultModel = inst.models?.default?.trim();

      const candidates: Array<{ modelId: string; label: string }> = [];
      if (defaultModel) {
        candidates.push({ modelId: defaultModel, label: defaultModel });
      }
      for (const opt of inst.models?.options ?? []) {
        if (typeof opt === "string" && opt.trim()) {
          candidates.push({ modelId: opt.trim(), label: opt.trim() });
        } else if (opt && typeof opt === "object" && typeof opt.id === "string" && opt.id.trim()) {
          const modelId = opt.id.trim();
          const label = opt.label?.trim() || opt.name?.trim() || modelId;
          candidates.push({ modelId, label });
        }
      }

      for (const c of candidates) {
        const fullId = `${instanceId}/${c.modelId}`;
        if (seenIds.has(fullId)) continue;
        seenIds.add(fullId);
        list.push({
          id: fullId,
          instanceId,
          modelId: c.modelId,
          label: `${engineName} · ${c.label}`,
          engineName,
          available,
          isDefault: c.modelId === defaultModel
        });
      }
    }

    return list;
  }

  async docBotMoi(): Promise<MausBotWireBot[]> {
    const port = await this.resolvePort();
    const res = await mausbotGet(`http://127.0.0.1:${port}/api/bots?messages=0`, {
      timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
      fetchImpl: this.fetchImpl
    });
    if (!res.ok) {
      throw new MausBotHttpError(res.status, `Không đọc được danh sách bot (${res.status}).`);
    }
    const data = (await res.json()) as MausBotBotsResponse;
    return Array.isArray(data?.bots) ? data.bots : [];
  }

  async docBot(): Promise<MausBotWireBot[]> {
    if (this.options.getBots) {
      return this.options.getBots();
    }
    return this.docBotMoi();
  }

  /**
   * Đọc cuộc trò chuyện hiện tại của một bot qua GET chỉ đọc từ OpenMausBot.
   */
  async docTinNhanBot(botId: string, limit = 80): Promise<BotMessagesSnapshot> {
    const cleanBotId = botId.trim();
    if (!BOT_ID_RX.test(cleanBotId)) {
      throw new Error(`KHONG_THAY_BOT: Mã bot không hợp lệ: "${botId}".`);
    }
    const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
    const port = await this.resolvePort();

    // 1. Try single-bot endpoint GET /api/bots/:id?messages=<limit>
    const singleUrl = `http://127.0.0.1:${port}/api/bots/${encodeURIComponent(cleanBotId)}?messages=${safeLimit}`;
    const singleRes = await mausbotGet(singleUrl, {
      timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
      fetchImpl: this.fetchImpl
    });
    if (singleRes.ok) {
      const payload = (await singleRes.json()) as { bot?: MausBotWireBotWithMessages };
      if (payload?.bot && payload.bot.id === cleanBotId) {
        const messages = Array.isArray(payload.bot.messages) ? payload.bot.messages : [];
        return {
          bot: payload.bot,
          threadId: payload.bot.threadId,
          messages
        };
      }
    }

    // 2. Fallback to GET /api/bots?messages=<limit> (+ optional GET /api/threads/:threadId/messages)
    const listRes = await mausbotGet(
      `http://127.0.0.1:${port}/api/bots?messages=${safeLimit}`,
      {
        timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
        fetchImpl: this.fetchImpl
      }
    );
    if (!listRes.ok) {
      throw new MausBotHttpError(
        listRes.status,
        `Không đọc được danh sách bot (${listRes.status}).`
      );
    }
    const listData = (await listRes.json()) as { bots?: MausBotWireBotWithMessages[] };
    const found = (Array.isArray(listData?.bots) ? listData.bots : []).find(
      (b) => b.id === cleanBotId
    );
    if (!found) {
      throw new Error(`KHONG_THAY_BOT: Không tìm thấy bot "${cleanBotId}" trong OpenMausBot.`);
    }

    let messages: MausBotWireMessage[] = Array.isArray(found.messages) ? found.messages : [];
    if (!Array.isArray(found.messages) && found.threadId && BOT_ID_RX.test(found.threadId)) {
      const threadRes = await mausbotGet(
        `http://127.0.0.1:${port}/api/threads/${encodeURIComponent(found.threadId)}/messages?limit=${safeLimit}`,
        {
          timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
          fetchImpl: this.fetchImpl
        }
      ).catch(() => null);
      if (threadRes && threadRes.ok) {
        const threadData = (await threadRes.json()) as { messages?: MausBotWireMessage[] };
        if (Array.isArray(threadData?.messages)) {
          messages = threadData.messages;
        }
      }
    }

    return {
      bot: found,
      threadId: found.threadId,
      messages
    };
  }

  /**
   * Đọc nhanh danh sách bot kèm tin nhắn gần nhất để thống kê thẻ đang chờ (chỉ đọc GET).
   */
  async docBotKemTinNhan(limit = 40): Promise<MausBotWireBotWithMessages[]> {
    const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
    const port = await this.resolvePort();
    const res = await mausbotGet(`http://127.0.0.1:${port}/api/bots?messages=${safeLimit}`, {
      timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
      fetchImpl: this.fetchImpl
    });
    if (!res.ok) {
      throw new MausBotHttpError(res.status, `Không đọc được danh sách bot (${res.status}).`);
    }
    const data = (await res.json()) as { bots?: MausBotWireBotWithMessages[] };
    return Array.isArray(data?.bots) ? data.bots : [];
  }

  /**
   * Luật 2 (Trả lời thẻ): đọc lại tin nhắn của bot NGAY TRƯỚC khi gửi để kiểm tra thẻ có
   * đúng requestId và vẫn đang thực sự chờ (chưa trả lời, chưa bỏ qua, chưa hết hạn),
   * rồi chuyển sang POST http://127.0.0.1:<port>/api/bots/<id>/respond bằng Bearer token.
   */
  async traLoiThe(input: TraLoiTheInput): Promise<TraLoiTheResult> {
    const cleanBotId = typeof input.botId === "string" ? input.botId.trim() : "";
    if (!BOT_ID_RX.test(cleanBotId)) {
      throw new Error(`KHONG_THAY_BOT: Mã bot không hợp lệ: "${input.botId}".`);
    }
    const cleanReqId = typeof input.requestId === "string" ? input.requestId.trim() : "";
    if (!cleanReqId) {
      throw new Error("THE_KHONG_TON_TAI: Thiếu mã thẻ (requestId).");
    }
    if (input.behavior !== "allow" && input.behavior !== "deny" && input.behavior !== "answer") {
      throw new Error('Hành động trả lời thẻ không hợp lệ (chỉ chấp nhận "allow", "deny", "answer").');
    }
    const cleanMessage = typeof input.message === "string" ? input.message.trim() : "";
    if (input.behavior === "answer" && cleanMessage.length > MAX_CARD_ANSWER_LENGTH) {
      throw new Error(`Câu trả lời thẻ vượt quá ${MAX_CARD_ANSWER_LENGTH} ký tự.`);
    }

    // Luôn đọc lại tin nhắn mới nhất ngay trước khi gửi để xác nhận thẻ còn đang chờ
    const snap = await this.docTinNhanBot(cleanBotId, 120);
    let candidateThreadId = snap.threadId;
    let candidateMessages = snap.messages;

    const requestedThreadId = typeof input.threadId === "string" ? input.threadId.trim() : "";
    if (requestedThreadId && requestedThreadId !== snap.threadId) {
      if (!BOT_ID_RX.test(requestedThreadId)) {
        throw new Error(`THE_KHONG_TON_TAI: Mã cuộc trò chuyện không hợp lệ.`);
      }
      const port = await this.resolvePort();
      const tRes = await mausbotGet(
        `http://127.0.0.1:${port}/api/threads/${encodeURIComponent(requestedThreadId)}/messages?limit=120`,
        {
          timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
          fetchImpl: this.fetchImpl
        }
      ).catch(() => null);
      if (tRes && tRes.ok) {
        const tData = (await tRes.json()) as { messages?: MausBotWireMessage[] };
        if (Array.isArray(tData?.messages)) {
          candidateThreadId = requestedThreadId;
          candidateMessages = tData.messages;
        }
      }
    }

    const matchedMsg = candidateMessages.find(
      (m) => m.card && typeof m.card.requestId === "string" && m.card.requestId.trim() === cleanReqId
    );
    if (!matchedMsg || !matchedMsg.card) {
      throw new Error(`THE_KHONG_TON_TAI: Không tìm thấy thẻ "${cleanReqId}" của bot "${cleanBotId}".`);
    }
    if (!isCardPending(matchedMsg.card)) {
      throw new Error(`THE_DA_XU_LY: Thẻ "${cleanReqId}" đã được trả lời hoặc không còn chờ.`);
    }
    const loaiDeXuat = detectLoaiDeXuat(matchedMsg.card);
    if (loaiDeXuat && input.behavior !== "deny") {
      throw new Error(
        `THE_CAN_MO_MAUSBOT: Đề xuất (${loaiDeXuat}) cần mở OpenMausBot để xem đủ và duyệt.`
      );
    }
    if (input.behavior === "answer" && matchedMsg.card.requestType !== "question") {
      throw new Error(
        `THE_KHONG_HO_TRO_ANSWER: Thẻ xin phép "${cleanReqId}" chỉ nhận "allow" hoặc "deny", không nhận "answer".`
      );
    }
    if (input.behavior === "answer" && !cleanMessage) {
      throw new Error("THE_THIEU_CAU_TRA_LOI: Cần nhập câu trả lời khi chọn behavior='answer'.");
    }

    const { token } = await this.readToken();
    const port = await this.resolvePort();
    const url = `http://127.0.0.1:${port}/api/bots/${encodeURIComponent(cleanBotId)}/respond`;
    assertAllowedWriteHttp("POST", url);

    const payload: Record<string, unknown> = {
      threadId: candidateThreadId,
      requestId: cleanReqId,
      behavior: input.behavior
    };
    if (input.behavior === "answer") {
      payload.message = cleanMessage;
    }

    const res = await this.fetchImpl(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(DEFAULT_HTTP_TIMEOUT_MS)
    });

    if (!res.ok) {
      const bodyText = redactToken(await res.text().catch(() => ""), token);
      throw new MausBotHttpError(
        res.status,
        res.status === 401
          ? "Token OpenMausBot đã hết hạn hoặc không hợp lệ (401)."
          : `OpenMausBot từ chối trả lời thẻ (${res.status}): ${bodyText || "lỗi máy chủ"}`
      );
    }

    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; outcome?: string };
    return {
      ok: true,
      botId: cleanBotId,
      threadId: candidateThreadId,
      requestId: cleanReqId,
      behavior: input.behavior,
      ...(typeof data?.outcome === "string" ? { outcome: data.outcome } : {})
    };
  }

  /**
   * Luật 2 (Gửi tin): kiểm botId tồn tại trong GET /api/bots ngay trước khi gửi,
   * rồi gọi CLI `send <botId> --message-file … --task current --send-id … --url … --token-file … --json`.
   * File tạm nằm trong os.tmpdir() và luôn bị xoá ngay sau khi gửi. Không ghi nội dung tin ra log/lỗi.
   */
  async guiTinChoBot(
    botId: string,
    text: string,
    sendId: string,
    opts?: { dryRun?: boolean }
  ): Promise<MausBotSendResult> {
    const cleanBotId = typeof botId === "string" ? botId.trim() : "";
    if (!cleanBotId || cleanBotId.startsWith("-") || !BOT_ID_RX.test(cleanBotId)) {
      throw new Error("KHONG_THAY_BOT: Mã bot đích không hợp lệ.");
    }
    if (typeof text !== "string" || text.trim().length === 0) {
      throw new Error("Nội dung tin nhắn không được rỗng.");
    }
    const cleanSendId = sendId.trim();
    if (!cleanSendId || cleanSendId.startsWith("-") || /\s/.test(cleanSendId)) {
      throw new Error("Mã chống gửi trùng (send-id) không hợp lệ.");
    }

    const liveBots = await this.docBotMoi();
    const targetBot = liveBots.find((b) => b.id === cleanBotId);
    if (!targetBot) {
      throw new Error(`KHONG_THAY_BOT: Không tìm thấy bot "${cleanBotId}" trong OpenMausBot.`);
    }

    const { tokenFile, token } = await this.readToken();
    const port = await this.resolvePort();
    const tmpFile = path.join(
      os.tmpdir(),
      `vp-send-${process.pid}-${crypto.randomBytes(8).toString("hex")}.txt`
    );

    await fs.writeFile(tmpFile, text, { encoding: "utf8", mode: 0o600 });
    try {
      const args = [
        "send",
        targetBot.id,
        "--message-file",
        tmpFile,
        "--task",
        "current",
        "--send-id",
        cleanSendId,
        ...(opts?.dryRun ? ["--dry-run"] : []),
        "--url",
        `http://127.0.0.1:${port}`,
        "--token-file",
        tokenFile,
        "--json"
      ];

      const res = await this.runCli(args, token);
      let parsed: Record<string, unknown> | null = null;
      try {
        parsed = JSON.parse(res.stdout) as Record<string, unknown>;
      } catch {
        parsed = null;
      }

      if (res.exitCode !== 0 || !parsed || parsed.ok === false) {
        const rawErr =
          (parsed && typeof parsed.error === "string" ? parsed.error : "") ||
          res.stderr.trim() ||
          `CLI thoát mã ${res.exitCode}`;
        throw new Error(
          `Lỗi gửi tin tới bot ${targetBot.id} (${text.length} ký tự): ${redactToken(rawErr, token)}`
        );
      }

      const taskId = typeof parsed.taskId === "string" ? parsed.taskId : undefined;
      const deduped = parsed.deduped === true || parsed.duplicate === true;
      return {
        ok: true,
        botId: targetBot.id,
        ...(taskId ? { taskId } : {}),
        sendId: cleanSendId,
        kyTu: text.length,
        dryRun: Boolean(opts?.dryRun),
        ...(deduped ? { deduped: true } : {})
      };
    } finally {
      await fs.rm(tmpFile, { force: true }).catch(() => undefined);
    }
  }
}
