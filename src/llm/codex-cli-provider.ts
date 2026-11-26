import { spawn } from "node:child_process";
import fsSync from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { getActiveBrand, getBrandPaths } from "../brain/vault.js";
import { enqueueOwnerEscalation } from "../autopilot/owner-inbox.js";
import type { LlmProviderKind, StructuredLlmProvider } from "./claude-cli-provider.js";
import {
  appendUsageLedgerEntry,
  parseCodexJsonlUsage,
  redactStringsInValue,
  redactUsageSecrets
} from "./usage-ledger.js";

export type CodexCliErrorCode =
  | "CODEX_CLI_NOT_FOUND"
  | "CODEX_NOT_LOGGED_IN"
  | "CODEX_DAILY_LIMIT_EXCEEDED"
  | "CODEX_QUOTA_EXCEEDED"
  | "CODEX_CLI_TIMEOUT"
  | "CODEX_CLI_EXEC_ERROR"
  | "CODEX_INVALID_JSON_OUTPUT"
  | "CODEX_SCHEMA_VALIDATION_ERROR";

export class CodexCliProviderError extends Error {
  public readonly code: CodexCliErrorCode;

  constructor(code: CodexCliErrorCode, message: string) {
    super(`${code}: ${message}`);
    this.name = "CodexCliProviderError";
    this.code = code;
  }
}

export interface CodexCliRunRequest {
  command: string;
  args: string[];
  stdinPrompt: string;
  timeoutMs: number;
  cwd: string;
  env: NodeJS.ProcessEnv;
  outputFilePath: string;
  schemaFilePath: string;
}

export interface CodexCliRunResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  timedOut?: boolean;
  outputFileContent?: string;
}

export type CodexCliRunner = (req: CodexCliRunRequest) => Promise<CodexCliRunResult>;

export interface CodexDailyUsageRecord {
  date: string;
  count: number;
  maxCallsPerDay: number;
  updatedAt: string;
  calls: Array<{
    at: string;
    purpose: string;
  }>;
}

export type CodexExecutableSource =
  | "CONFIG"
  | "ENV"
  | "WIN32_PATH_EXE"
  | "WIN32_CMD_SHIM"
  | "POSIX_PATH"
  | "NOT_FOUND";

export interface CodexExecutableResolution {
  executablePath: string;
  prefixArgs: string[];
  source: CodexExecutableSource;
  found: boolean;
}

export const DEFAULT_MAX_CODEX_CALLS_PER_DAY = 60;
export const DEFAULT_CODEX_TIMEOUT_MS = 120_000;
export const DEFAULT_CODEX_MAX_STRING_LENGTH = 4000;

let defaultCodexRunnerOverrideForTests: CodexCliRunner | null = null;

export function setDefaultCodexCliRunnerForTests(runner: CodexCliRunner | null): void {
  defaultCodexRunnerOverrideForTests = runner;
}

function expandWin32ShimVars(rawTarget: string, shimDir: string): string {
  const cleanDir = shimDir.replace(/[\\/]+$/, "");
  const expanded = rawTarget
    .replace(/%~dp0/gi, `${cleanDir}\\`)
    .replace(/%dp0%/gi, `${cleanDir}\\`)
    .replace(/\$dp0/gi, `${cleanDir}\\`)
    .replace(/\$basedir/gi, `${cleanDir}\\`)
    .replace(/\//g, "\\");

  if (/^[A-Za-z]:\\/.test(expanded) || expanded.startsWith("\\\\")) {
    return path.win32.normalize(expanded);
  }
  return path.win32.resolve(cleanDir, expanded);
}

/**
 * Unwraps a Windows `codex.cmd` shim into either a native `codex.exe` or `node.exe + codex.js`
 * so `spawn(..., { shell: false })` runs without ever invoking `cmd.exe` shell interpolation.
 */
export function parseCodexCmdShim(
  cmdShimFilePath: string,
  cmdShimContent: string
): { command: string; prefixArgs: string[] } | null {
  const shimDir = path.win32.dirname(cmdShimFilePath);
  const exeQuoted = /"([^"\r\n]*?codex\.exe)"/i.exec(cmdShimContent);
  const exeUnquoted = !exeQuoted ? /([^\s"\r\n]*?codex\.exe)/i.exec(cmdShimContent) : null;
  const rawExe = (exeQuoted?.[1] ?? exeUnquoted?.[1] ?? "").trim();
  if (rawExe) {
    return { command: expandWin32ShimVars(rawExe, shimDir), prefixArgs: [] };
  }

  const jsQuoted = /"([^"\r\n]*?codex\.js)"/i.exec(cmdShimContent);
  const jsUnquoted = !jsQuoted ? /([^\s"\r\n]*?codex\.js)/i.exec(cmdShimContent) : null;
  const rawJs = (jsQuoted?.[1] ?? jsUnquoted?.[1] ?? "").trim();
  if (rawJs) {
    const resolvedJs = expandWin32ShimVars(rawJs, shimDir);
    const localNode = path.win32.join(shimDir, "node.exe");
    const nodeCmd = fsSync.existsSync(localNode) ? localNode : process.execPath;
    return { command: nodeCmd, prefixArgs: [resolvedJs] };
  }
  return null;
}

export function resolveCodexCliExecutable(opts?: {
  codexCliPath?: string;
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  pathExistsFn?: (filePath: string) => boolean;
  readFileSyncFn?: (filePath: string) => string;
}): CodexExecutableResolution {
  const env = opts?.env ?? process.env;
  const platform = opts?.platform ?? process.platform;
  const existsFn = opts?.pathExistsFn ?? ((p: string) => fsSync.existsSync(p));
  const readFn = opts?.readFileSyncFn ?? ((p: string) => fsSync.readFileSync(p, "utf8"));

  const unwrapIfWin32Cmd = (candidatePath: string): { command: string; prefixArgs: string[] } => {
    if (platform === "win32" && /\.(cmd|bat)$/i.test(candidatePath) && existsFn(candidatePath)) {
      try {
        const unwrapped = parseCodexCmdShim(candidatePath, readFn(candidatePath));
        if (unwrapped) {
          const targetToCheck =
            unwrapped.prefixArgs.length > 0 ? unwrapped.prefixArgs[0]! : unwrapped.command;
          if (existsFn(targetToCheck)) {
            return unwrapped;
          }
        }
      } catch {
        // Fallback to candidatePath
      }
    }
    return { command: candidatePath, prefixArgs: [] };
  };

  const explicit = (opts?.codexCliPath ?? "").trim();
  if (explicit) {
    const unwrapped = unwrapIfWin32Cmd(explicit);
    const checkTarget =
      unwrapped.prefixArgs.length > 0 ? unwrapped.prefixArgs[0]! : unwrapped.command;
    return {
      executablePath: unwrapped.command,
      prefixArgs: unwrapped.prefixArgs,
      source: "CONFIG",
      found: existsFn(checkTarget)
    };
  }

  const envPath = (env.CODEX_CLI_PATH ?? "").trim();
  if (envPath) {
    const unwrapped = unwrapIfWin32Cmd(envPath);
    const checkTarget =
      unwrapped.prefixArgs.length > 0 ? unwrapped.prefixArgs[0]! : unwrapped.command;
    return {
      executablePath: unwrapped.command,
      prefixArgs: unwrapped.prefixArgs,
      source: "ENV",
      found: existsFn(checkTarget)
    };
  }

  const rawPathVar = env.PATH ?? env.Path ?? env.path ?? "";
  const pathDirs = rawPathVar
    .split(platform === "win32" ? ";" : ":")
    .map((entry) => entry.trim().replace(/^"+|"+$/g, ""))
    .filter(Boolean);

  if (platform !== "win32") {
    for (const dir of pathDirs) {
      const candidate = path.posix.join(dir, "codex");
      if (existsFn(candidate)) {
        return {
          executablePath: candidate,
          prefixArgs: [],
          source: "POSIX_PATH",
          found: true
        };
      }
    }
    return {
      executablePath: "codex",
      prefixArgs: [],
      source: "NOT_FOUND",
      found: false
    };
  }

  for (const dir of pathDirs) {
    const candidateExe = path.win32.join(dir, "codex.exe");
    if (existsFn(candidateExe)) {
      return {
        executablePath: candidateExe,
        prefixArgs: [],
        source: "WIN32_PATH_EXE",
        found: true
      };
    }
  }

  for (const dir of pathDirs) {
    const candidateShim = path.win32.join(dir, "codex.cmd");
    if (existsFn(candidateShim)) {
      try {
        const unwrapped = parseCodexCmdShim(candidateShim, readFn(candidateShim));
        if (unwrapped) {
          const checkTarget =
            unwrapped.prefixArgs.length > 0 ? unwrapped.prefixArgs[0]! : unwrapped.command;
          if (existsFn(checkTarget)) {
            return {
              executablePath: unwrapped.command,
              prefixArgs: unwrapped.prefixArgs,
              source: "WIN32_CMD_SHIM",
              found: true
            };
          }
        }
      } catch {
        // Continue scanning PATH
      }
    }
  }

  return {
    executablePath: "codex.exe",
    prefixArgs: [],
    source: "NOT_FOUND",
    found: false
  };
}

const SAFE_OS_ENV_KEYS = new Set([
  "PATH",
  "Path",
  "PATHEXT",
  "SystemRoot",
  "SYSTEMROOT",
  "SYSTEMDRIVE",
  "WINDIR",
  "COMSPEC",
  "ComSpec",
  "TEMP",
  "TMP",
  "TMPDIR",
  "USERPROFILE",
  "HOME",
  "HOMEDRIVE",
  "HOMEPATH",
  "APPDATA",
  "LOCALAPPDATA",
  "PROGRAMDATA",
  "ProgramData",
  "CODEX_HOME",
  "NODE_EXTRA_CA_CERTS",
  "SSL_CERT_FILE",
  "HTTP_PROXY",
  "HTTPS_PROXY",
  "NO_PROXY",
  "LANG",
  "LC_ALL",
  "TERM"
]);

/**
 * Allowlists only non-secret OS/Codex runtime env vars so repo tokens
 * (Meta, Telegram, All1 Browser, 9Router, Anthropic, session tokens) never reach Codex.
 */
export function buildSanitizedCodexEnv(sourceEnv: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const clean: NodeJS.ProcessEnv = {};
  for (const key of Object.keys(sourceEnv)) {
    if (SAFE_OS_ENV_KEYS.has(key)) {
      const val = sourceEnv[key];
      if (val !== undefined) {
        clean[key] = val;
      }
    }
  }
  return clean;
}

/**
 * Recursively enforces `maxLength` on all string properties and `additionalProperties: false`
 * on all object schemas so `codex exec --output-schema` bounds output text length.
 */
export function enforceMaxStringLengthsInJsonSchema(
  schema: Record<string, unknown>,
  maxLength = DEFAULT_CODEX_MAX_STRING_LENGTH
): Record<string, unknown> {
  const visit = (node: unknown): unknown => {
    if (Array.isArray(node)) {
      return node.map(visit);
    }
    if (!node || typeof node !== "object") {
      return node;
    }
    const obj = { ...(node as Record<string, unknown>) };
    if (obj.type === "string") {
      const existingMax = typeof obj.maxLength === "number" ? obj.maxLength : undefined;
      obj.maxLength = existingMax !== undefined ? Math.min(existingMax, maxLength) : maxLength;
    }
    if (obj.type === "object" && obj.additionalProperties === undefined) {
      obj.additionalProperties = false;
    }
    if (obj.properties && typeof obj.properties === "object" && !Array.isArray(obj.properties)) {
      const nextProps: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(obj.properties as Record<string, unknown>)) {
        nextProps[k] = visit(v);
      }
      obj.properties = nextProps;
    }
    if (obj.items !== undefined) {
      obj.items = visit(obj.items);
    }
    for (const combinator of ["anyOf", "oneOf", "allOf"] as const) {
      if (Array.isArray(obj[combinator])) {
        obj[combinator] = (obj[combinator] as unknown[]).map(visit);
      }
    }
    return obj;
  };
  return visit(schema) as Record<string, unknown>;
}

export function buildCodexOutputJsonSchema(
  outputSchema: z.ZodType,
  maxLength = DEFAULT_CODEX_MAX_STRING_LENGTH
): Record<string, unknown> {
  const rawSchema = z.toJSONSchema(outputSchema, {
    target: "draft-07",
    reused: "inline"
  }) as Record<string, unknown>;
  const { $schema: _ignoredSchemaMeta, ...cleanJsonSchema } = rawSchema;
  return enforceMaxStringLengthsInJsonSchema(cleanJsonSchema, maxLength);
}

export const spawnCodexCliRunner: CodexCliRunner = async (
  req: CodexCliRunRequest
): Promise<CodexCliRunResult> => {
  return new Promise<CodexCliRunResult>((resolve, reject) => {
    let settled = false;
    let timedOut = false;
    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];

    const child = spawn(req.command, req.args, {
      cwd: req.cwd,
      env: req.env,
      shell: false,
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"]
    });

    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill("SIGKILL");
      } catch {
        // Ignore kill race
      }
    }, req.timeoutMs);

    child.stdout.on("data", (chunk: Buffer | string) => {
      stdoutChunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    child.stderr.on("data", (chunk: Buffer | string) => {
      stderrChunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        exitCode: typeof code === "number" ? code : 1,
        stdout: Buffer.concat(stdoutChunks).toString("utf8"),
        stderr: Buffer.concat(stderrChunks).toString("utf8"),
        timedOut
      });
    });

    child.stdin.on("error", () => {
      // Child may exit early
    });
    child.stdin.write(req.stdinPrompt, "utf8");
    child.stdin.end();
  });
};

function codexUsageFilePathForDate(rootDir: string, ymd: string): string {
  return path.resolve(rootDir, "workspace", ".codex-usage", `${ymd}.json`);
}

export async function readCodexDailyUsage(
  rootDir: string,
  dateYmd = new Date().toISOString().slice(0, 10),
  maxCallsPerDay = DEFAULT_MAX_CODEX_CALLS_PER_DAY
): Promise<CodexDailyUsageRecord> {
  const filePath = codexUsageFilePathForDate(rootDir, dateYmd);
  try {
    const raw = JSON.parse(await fs.readFile(filePath, "utf8")) as Partial<CodexDailyUsageRecord>;
    return {
      date: dateYmd,
      count: Math.max(0, Number(raw.count ?? 0)),
      maxCallsPerDay: Math.max(1, Number(raw.maxCallsPerDay ?? maxCallsPerDay)),
      updatedAt: raw.updatedAt ?? new Date().toISOString(),
      calls: Array.isArray(raw.calls) ? raw.calls : []
    };
  } catch {
    return {
      date: dateYmd,
      count: 0,
      maxCallsPerDay,
      updatedAt: new Date().toISOString(),
      calls: []
    };
  }
}

async function resolveEscalationBrandRoot(
  rootDir: string,
  explicitBrandRoot?: string
): Promise<string | null> {
  if (explicitBrandRoot) return explicitBrandRoot;
  try {
    const active = await getActiveBrand(rootDir);
    return getBrandPaths(rootDir, active).brandRoot;
  } catch {
    return null;
  }
}

const CODEX_NOT_LOGGED_IN_REGEX =
  /(not\s+logged\s+in|please\s+run\s+codex\s+login|codex\s+login|login\s+required|authentication[_\s-]?failed|unauthorized|invalid[_\s-]?api[_\s-]?key|chưa\s+đăng\s+nhập|\b401\b)/i;

const CODEX_QUOTA_REGEX =
  /(rate[_\s-]?limit|usage\s+limit|quota|limit\s+reached|out\s+of\s+credits|\b429\b)/i;

const CODEX_NOT_FOUND_REGEX =
  /(\bENOENT\b|is\s+not\s+recognized\s+as\s+an\s+internal\s+or\s+external\s+command|command\s+not\s+found|CODEX_CLI_NOT_FOUND)/i;

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced?.[1]?.trim() ?? trimmed;
  return JSON.parse(candidate);
}

export interface CodexCliProviderOptions {
  rootDir?: string;
  brandRoot?: string;
  codexCliPath?: string;
  model?: string;
  timeoutMs?: number;
  maxCodexCallsPerDay?: number;
  skipQuotaTracking?: boolean;
  skipUsageLedger?: boolean;
  nowDateFn?: () => Date;
  runner?: CodexCliRunner;
  env?: NodeJS.ProcessEnv;
}

export class CodexCliProvider implements StructuredLlmProvider {
  public readonly providerKind: LlmProviderKind = "CODEX";
  public readonly isCodexProvider = true;
  private readonly rootDir: string;
  private readonly brandRoot?: string;
  private readonly resolution: CodexExecutableResolution;
  private readonly model: string;
  private readonly timeoutMs: number;
  private readonly maxCodexCallsPerDay: number;
  private readonly skipQuotaTracking: boolean;
  private readonly skipUsageLedger: boolean;
  private readonly nowDateFn: () => Date;
  private readonly runner?: CodexCliRunner;
  private readonly sourceEnv?: NodeJS.ProcessEnv;

  constructor(opts?: CodexCliProviderOptions) {
    this.rootDir = path.resolve(opts?.rootDir ?? process.cwd());
    this.brandRoot = opts?.brandRoot;
    this.resolution = resolveCodexCliExecutable({
      codexCliPath: opts?.codexCliPath,
      env: opts?.env
    });
    this.model = (opts?.model ?? process.env.CODEX_MODEL ?? "").trim();
    this.timeoutMs = Math.max(50, opts?.timeoutMs ?? DEFAULT_CODEX_TIMEOUT_MS);
    this.maxCodexCallsPerDay = Math.max(
      1,
      Math.floor(opts?.maxCodexCallsPerDay ?? DEFAULT_MAX_CODEX_CALLS_PER_DAY)
    );
    this.skipQuotaTracking = Boolean(opts?.skipQuotaTracking);
    this.skipUsageLedger = Boolean(opts?.skipUsageLedger);
    this.nowDateFn = opts?.nowDateFn ?? (() => new Date());
    this.runner = opts?.runner;
    this.sourceEnv = opts?.env;
  }

  public getExecutableResolution(): CodexExecutableResolution {
    return this.resolution;
  }

  private async checkAndConsumeDailyBudget(purpose: string): Promise<void> {
    if (this.skipQuotaTracking) return;

    const now = this.nowDateFn();
    const ymd = now.toISOString().slice(0, 10);
    const filePath = codexUsageFilePathForDate(this.rootDir, ymd);
    const current = await readCodexDailyUsage(this.rootDir, ymd, this.maxCodexCallsPerDay);

    if (current.count >= this.maxCodexCallsPerDay) {
      const targetBrandRoot = await resolveEscalationBrandRoot(this.rootDir, this.brandRoot);
      if (targetBrandRoot) {
        await enqueueOwnerEscalation(targetBrandRoot, {
          type: "CLAUDE_QUOTA_LIMIT_REACHED",
          title: `Đã chạm trần ${this.maxCodexCallsPerDay} lượt gọi Codex CLI trong ngày ${ymd}`,
          summary: `Hệ thống từ chối gọi thêm Codex CLI (mục đích: ${purpose}) để bảo vệ hạn mức tài khoản.`,
          dedupeKey: `CODEX_DAILY_CAP:${ymd}`
        });
      }
      throw new CodexCliProviderError(
        "CODEX_DAILY_LIMIT_EXCEEDED",
        `Đã vượt giới hạn ${this.maxCodexCallsPerDay} lượt gọi Codex trong ngày ${ymd}.`
      );
    }

    const updated: CodexDailyUsageRecord = {
      date: ymd,
      count: current.count + 1,
      maxCallsPerDay: this.maxCodexCallsPerDay,
      updatedAt: now.toISOString(),
      calls: [
        ...current.calls.slice(-199),
        {
          at: now.toISOString(),
          purpose
        }
      ]
    };
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, JSON.stringify(updated, null, 2) + "\n", "utf8");
  }

  async completeStructured<T>(params: {
    systemInstruction: string;
    userPrompt: string;
    outputSchema: z.ZodType<T>;
    purpose?: string;
  }): Promise<T> {
    const purpose = params.purpose ?? "structured-call";
    await this.checkAndConsumeDailyBudget(purpose);

    const activeRunner =
      this.runner ?? defaultCodexRunnerOverrideForTests ?? spawnCodexCliRunner;

    if (!this.resolution.found && !this.runner && !defaultCodexRunnerOverrideForTests) {
      throw new CodexCliProviderError(
        "CODEX_CLI_NOT_FOUND",
        `Không tìm thấy Codex CLI (${this.resolution.executablePath}). Vui lòng cài đặt Codex CLI và chạy 'codex login' trước khi sử dụng.`
      );
    }

    const boundedJsonSchema = buildCodexOutputJsonSchema(params.outputSchema);

    const tempCwd = await fs.mkdtemp(path.join(os.tmpdir(), "vp-codex-cwd-"));
    const tempIoDir = await fs.mkdtemp(path.join(os.tmpdir(), "vp-codex-io-"));
    const schemaFilePath = path.join(tempIoDir, "output-schema.json");
    const outputFilePath = path.join(tempIoDir, "last-message.json");
    const startedAtMs = Date.now();

    let execRes: CodexCliRunResult | null = null;
    let outcome: "OK" | "ERROR" = "ERROR";
    let errorCode: string | null = null;

    try {
      await fs.writeFile(schemaFilePath, JSON.stringify(boundedJsonSchema, null, 2), "utf8");

      const args: string[] = [
        ...this.resolution.prefixArgs,
        "exec",
        "--sandbox",
        "read-only",
        "--skip-git-repo-check",
        "--output-schema",
        schemaFilePath,
        "-o",
        outputFilePath,
        "--json"
      ];
      if (this.model.length > 0) {
        args.push("--model", this.model);
      }
      args.push("-");

      const stdinPrompt = [
        "[SYSTEM_INSTRUCTION]",
        params.systemInstruction.trim(),
        "",
        "[USER_INPUT]",
        params.userPrompt.trim(),
        "",
        "Trả về duy nhất đối tượng JSON hợp lệ theo đúng JSON Schema đã khai báo."
      ].join("\n");

      const sanitizedEnv = buildSanitizedCodexEnv(this.sourceEnv ?? process.env);

      try {
        execRes = await activeRunner({
          command: this.resolution.executablePath,
          args,
          stdinPrompt,
          timeoutMs: this.timeoutMs,
          cwd: tempCwd,
          env: sanitizedEnv,
          outputFilePath,
          schemaFilePath
        });
      } catch (err) {
        const errCode = (err as NodeJS.ErrnoException | undefined)?.code;
        const msg = redactUsageSecrets(err instanceof Error ? err.message : String(err));
        if (errCode === "ENOENT" || CODEX_NOT_FOUND_REGEX.test(msg)) {
          errorCode = "CODEX_CLI_NOT_FOUND";
          throw new CodexCliProviderError(
            "CODEX_CLI_NOT_FOUND",
            `Không tìm thấy Codex CLI '${this.resolution.executablePath}' (${msg}).`
          );
        }
        errorCode = "CODEX_CLI_EXEC_ERROR";
        throw new CodexCliProviderError(
          "CODEX_CLI_EXEC_ERROR",
          `Không thể khởi chạy Codex CLI '${this.resolution.executablePath}': ${msg}`
        );
      }

      if (execRes.timedOut) {
        errorCode = "CODEX_CLI_TIMEOUT";
        throw new CodexCliProviderError(
          "CODEX_CLI_TIMEOUT",
          `Lệnh Codex CLI quá hạn chờ ${this.timeoutMs}ms.`
        );
      }

      const parsedEvents = parseCodexJsonlUsage(execRes.stdout);
      const combinedDiag = redactUsageSecrets(
        [...parsedEvents.errorMessages, execRes.stderr, execRes.stdout].filter(Boolean).join("\n")
      );

      if (execRes.exitCode !== 0) {
        if (execRes.exitCode === 127 || CODEX_NOT_FOUND_REGEX.test(combinedDiag)) {
          errorCode = "CODEX_CLI_NOT_FOUND";
          throw new CodexCliProviderError(
            "CODEX_CLI_NOT_FOUND",
            `Không tìm thấy Codex CLI (${combinedDiag.slice(0, 200)}).`
          );
        }
        if (CODEX_NOT_LOGGED_IN_REGEX.test(combinedDiag)) {
          errorCode = "CODEX_NOT_LOGGED_IN";
          throw new CodexCliProviderError(
            "CODEX_NOT_LOGGED_IN",
            `Codex CLI chưa đăng nhập (${combinedDiag.slice(0, 220)}). Vui lòng chạy 'codex login' trên terminal.`
          );
        }
        if (CODEX_QUOTA_REGEX.test(combinedDiag)) {
          errorCode = "CODEX_QUOTA_EXCEEDED";
          throw new CodexCliProviderError(
            "CODEX_QUOTA_EXCEEDED",
            `Codex chạm giới hạn sử dụng: ${combinedDiag.slice(0, 240)}`
          );
        }
        errorCode = "CODEX_CLI_EXEC_ERROR";
        throw new CodexCliProviderError(
          "CODEX_CLI_EXEC_ERROR",
          `Codex CLI kết thúc với mã lỗi ${execRes.exitCode}: ${combinedDiag.slice(0, 280)}`
        );
      }

      let rawOutputText = execRes.outputFileContent ?? "";
      if (!rawOutputText.trim()) {
        rawOutputText = await fs.readFile(outputFilePath, "utf8").catch(() => "");
      }
      if (!rawOutputText.trim() && parsedEvents.lastAgentMessage) {
        rawOutputText = parsedEvents.lastAgentMessage;
      }
      if (!rawOutputText.trim()) {
        errorCode = "CODEX_INVALID_JSON_OUTPUT";
        throw new CodexCliProviderError(
          "CODEX_INVALID_JSON_OUTPUT",
          "Codex CLI không xuất dữ liệu JSON ở file đầu ra (-o) hay sự kiện JSONL."
        );
      }

      let parsedCandidate: unknown;
      try {
        parsedCandidate = extractJsonObject(rawOutputText);
      } catch (err) {
        errorCode = "CODEX_INVALID_JSON_OUTPUT";
        throw new CodexCliProviderError(
          "CODEX_INVALID_JSON_OUTPUT",
          `Không phân tích được JSON từ Codex CLI: ${err instanceof Error ? err.message : String(err)}`
        );
      }

      const redactedCandidate = redactStringsInValue(parsedCandidate);
      const validated = params.outputSchema.safeParse(redactedCandidate);
      if (!validated.success) {
        const issues = validated.error.issues
          .map((i) => `${i.path.join(".") || "<root>"}: ${i.message}`)
          .join("; ");
        errorCode = "CODEX_SCHEMA_VALIDATION_ERROR";
        throw new CodexCliProviderError(
          "CODEX_SCHEMA_VALIDATION_ERROR",
          `Đầu ra Codex CLI không khớp schema Zod (${redactUsageSecrets(issues)}).`
        );
      }

      outcome = "OK";
      return validated.data;
    } finally {
      if (!this.skipUsageLedger && execRes) {
        const parsedEvents = parseCodexJsonlUsage(execRes.stdout);
        await appendUsageLedgerEntry(this.rootDir, {
          timestamp: this.nowDateFn().toISOString(),
          runType: `structured-call:${purpose}`,
          role: purpose === "independent-reviewer" ? "reviewer" : "reviewer",
          provider: "CODEX",
          model: this.model || "default",
          inputTokens: parsedEvents.inputTokens,
          outputTokens: parsedEvents.outputTokens,
          cacheReadTokens: parsedEvents.cacheReadTokens,
          cacheCreationTokens: 0,
          totalCostUsd: null,
          modelUsage: {},
          durationMs: Math.max(0, Date.now() - startedAtMs),
          numTurns: parsedEvents.numTurns || null,
          outcome,
          errorCode
        }).catch(() => undefined);
      }
      await fs.rm(tempCwd, { recursive: true, force: true }).catch(() => undefined);
      await fs.rm(tempIoDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}

export async function checkCodexCliStatus(opts?: {
  codexCliPath?: string;
  env?: NodeJS.ProcessEnv;
  runner?: (req: {
    command: string;
    args: string[];
    env: NodeJS.ProcessEnv;
    timeoutMs: number;
  }) => Promise<{ exitCode: number; stdout: string; stderr: string }>;
}): Promise<{
  installed: boolean;
  loggedIn: boolean;
  executablePath: string;
  errorCode: CodexCliErrorCode | null;
  detail: string;
}> {
  const resolution = resolveCodexCliExecutable({
    codexCliPath: opts?.codexCliPath,
    env: opts?.env
  });

  if (!resolution.found && !opts?.runner) {
    return {
      installed: false,
      loggedIn: false,
      executablePath: resolution.executablePath,
      errorCode: "CODEX_CLI_NOT_FOUND",
      detail: `Không tìm thấy Codex CLI (${resolution.executablePath}).`
    };
  }

  const sanitizedEnv = buildSanitizedCodexEnv(opts?.env ?? process.env);
  const args = [...resolution.prefixArgs, "login", "status"];

  const runStatus =
    opts?.runner ??
    ((req) =>
      new Promise<{ exitCode: number; stdout: string; stderr: string }>((resolve, reject) => {
        const child = spawn(req.command, req.args, {
          env: req.env,
          shell: false,
          windowsHide: true,
          stdio: ["ignore", "pipe", "pipe"]
        });
        let stdout = "";
        let stderr = "";
        const timer = setTimeout(() => {
          try {
            child.kill("SIGKILL");
          } catch {}
        }, req.timeoutMs);
        child.stdout.setEncoding("utf8");
        child.stderr.setEncoding("utf8");
        child.stdout.on("data", (c: string) => {
          stdout += c;
        });
        child.stderr.on("data", (c: string) => {
          stderr += c;
        });
        child.on("error", (err) => {
          clearTimeout(timer);
          reject(err);
        });
        child.on("close", (code) => {
          clearTimeout(timer);
          resolve({ exitCode: code ?? 1, stdout, stderr });
        });
      }));

  try {
    const res = await runStatus({
      command: resolution.executablePath,
      args,
      env: sanitizedEnv,
      timeoutMs: 8000
    });
    const combined = redactUsageSecrets(`${res.stdout}\n${res.stderr}`.trim());
    if (res.exitCode === 0 && !CODEX_NOT_LOGGED_IN_REGEX.test(combined)) {
      return {
        installed: true,
        loggedIn: true,
        executablePath: resolution.executablePath,
        errorCode: null,
        detail: combined || "Codex CLI đã cài đặt và đăng nhập."
      };
    }
    if (CODEX_NOT_FOUND_REGEX.test(combined) || res.exitCode === 127) {
      return {
        installed: false,
        loggedIn: false,
        executablePath: resolution.executablePath,
        errorCode: "CODEX_CLI_NOT_FOUND",
        detail: combined || "Không tìm thấy Codex CLI."
      };
    }
    return {
      installed: true,
      loggedIn: false,
      executablePath: resolution.executablePath,
      errorCode: "CODEX_NOT_LOGGED_IN",
      detail: combined || "Codex CLI chưa đăng nhập (chạy 'codex login')."
    };
  } catch (err) {
    const msg = redactUsageSecrets(err instanceof Error ? err.message : String(err));
    return {
      installed: false,
      loggedIn: false,
      executablePath: resolution.executablePath,
      errorCode: "CODEX_CLI_NOT_FOUND",
      detail: msg
    };
  }
}
