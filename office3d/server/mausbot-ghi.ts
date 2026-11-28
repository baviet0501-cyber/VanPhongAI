import { execFile } from "node:child_process";
import fsSync from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import type { MausBotRoutineCreateBody } from "../../doi/lich.js";
import {
  DEFAULT_MAUSBOT_PORTS,
  buildCandidatePorts,
  discoverMausBotPort,
  mausbotGet,
  type MausBotBotsResponse,
  type MausBotWireBot,
  type VanPhongConfig
} from "./mausbot-bridge.js";

export const DEFAULT_CLI_TIMEOUT_MS = 60_000;
export const DEFAULT_HTTP_TIMEOUT_MS = 15_000;
export const DEFAULT_CLI_CMD: readonly string[] = ["openmausbot"];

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
 * CLI allowlist (Luật 2): ONLY `team apply` (optional `--dry-run`) and `models`.
 * Explicitly forbids `--prune`, `--rotate-secrets`, `bots delete`, `set-model`, `engine set`, `send`, etc.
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

  throw new Error(`CLI_COMMAND_FORBIDDEN: ${args.slice(0, 2).join(" ")}`);
}

/**
 * HTTP write allowlist (Luật 2): ONLY GET or POST on http://127.0.0.1:<port>/api/routines.
 */
export function assertAllowedWriteHttp(method: string, urlStr: string): void {
  const m = method.toUpperCase();
  if (m !== "GET" && m !== "POST") {
    throw new Error(`HTTP_REQUEST_FORBIDDEN: disallowed method ${m}`);
  }
  const u = new URL(urlStr);
  if (u.protocol !== "http:" || u.hostname !== "127.0.0.1" || u.pathname !== "/api/routines") {
    throw new Error(`HTTP_REQUEST_FORBIDDEN: disallowed target ${u.pathname}`);
  }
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
}
