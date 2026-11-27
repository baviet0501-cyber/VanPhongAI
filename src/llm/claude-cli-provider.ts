import { spawn } from "node:child_process";
import fsSync from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { getActiveBrand, getBrandPaths } from "../brain/vault.js";
import { enqueueOwnerEscalation } from "../autopilot/owner-inbox.js";
import { readAgentRuntime } from "../agents/agent-runtime-config.js";
import { CodexCliProvider } from "./codex-cli-provider.js";
import { appendUsageLedgerEntry, parseClaudeJsonUsage } from "./usage-ledger.js";

export type LlmProviderKind = "CLAUDE_CODE" | "NINEROUTER" | "CODEX";

export type ClaudeCliErrorCode =
  | "CLAUDE_CLI_NOT_FOUND"
  | "CLAUDE_CLI_NOT_LOGGED_IN"
  | "CLAUDE_DAILY_LIMIT_EXCEEDED"
  | "CLAUDE_MAX_QUOTA_EXCEEDED"
  | "CLAUDE_CLI_TIMEOUT"
  | "CLAUDE_CLI_EXEC_ERROR"
  | "CLAUDE_INVALID_JSON_OUTPUT"
  | "CLAUDE_SCHEMA_VALIDATION_ERROR";

export class ClaudeCliProviderError extends Error {
  public readonly code: ClaudeCliErrorCode;

  constructor(code: ClaudeCliErrorCode, message: string) {
    super(`${code}: ${message}`);
    this.name = "ClaudeCliProviderError";
    this.code = code;
  }
}

export interface StructuredLlmProvider {
  readonly providerKind?: LlmProviderKind;
  completeStructured<T>(params: {
    systemInstruction: string;
    userPrompt: string;
    outputSchema: z.ZodType<T>;
    purpose?: string;
  }): Promise<T>;
}

export interface ClaudeCliRunRequest {
  command: string;
  args: string[];
  stdinPrompt: string;
  timeoutMs: number;
  cwd?: string;
}

export interface ClaudeCliRunResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  timedOut?: boolean;
}

export type ClaudeCliRunner = (req: ClaudeCliRunRequest) => Promise<ClaudeCliRunResult>;

export interface ClaudeDailyUsageRecord {
  date: string;
  count: number;
  maxCallsPerDay: number;
  updatedAt: string;
  calls: Array<{
    at: string;
    purpose: string;
  }>;
}

export type ClaudeExecutableSource =
  | "CONFIG"
  | "ENV"
  | "WIN32_PATH_EXE"
  | "WIN32_USER_LOCAL_BIN"
  | "WIN32_CMD_SHIM"
  | "POSIX_PATH"
  | "NOT_FOUND";

export interface ClaudeExecutableResolution {
  executablePath: string;
  source: ClaudeExecutableSource;
  found: boolean;
}

export interface ClaudeCliSelfTestResult {
  ok: boolean;
  executablePath: string;
  resolutionSource: ClaudeExecutableSource;
  loggedIn: boolean;
  durationMs: number;
  errorCode: ClaudeCliErrorCode | null;
  message: string;
}

export const DEFAULT_MAX_CLAUDE_CALLS_PER_DAY = 60;
export const DEFAULT_CLAUDE_TIMEOUT_MS = 120_000;

let defaultRunnerOverrideForTests: ClaudeCliRunner | null = null;

export function setDefaultClaudeCliRunnerForTests(runner: ClaudeCliRunner | null): void {
  defaultRunnerOverrideForTests = runner;
}

function expandWin32CmdShimPath(rawTarget: string, shimDir: string): string {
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

export type ParsedClaudeCmdShim =
  | { kind: "exe"; exePath: string }
  | { kind: "npm_js"; cmdShimPath: string; jsPath: string }
  | { kind: "cmd_script"; cmdShimPath: string };

export function inspectClaudeCmdShim(
  cmdShimFilePath: string,
  cmdShimContent: string
): ParsedClaudeCmdShim {
  const shimDir = path.win32.dirname(cmdShimFilePath);
  const quotedExe = /"([^"\r\n]*?claude\.exe)"/i.exec(cmdShimContent);
  const unquotedExe = !quotedExe ? /([^\s"\r\n]*?claude\.exe)/i.exec(cmdShimContent) : null;
  const rawExe = (quotedExe?.[1] ?? unquotedExe?.[1] ?? "").trim();
  if (rawExe) {
    return {
      kind: "exe",
      exePath: expandWin32CmdShimPath(rawExe, shimDir)
    };
  }

  const quotedJs = /"([^"\r\n]*?\.(?:m|c)?js)"/i.exec(cmdShimContent);
  const unquotedJs = !quotedJs ? /([^\s"\r\n]*?\.(?:m|c)?js)/i.exec(cmdShimContent) : null;
  const rawJs = (quotedJs?.[1] ?? unquotedJs?.[1] ?? "").trim();
  if (rawJs) {
    return {
      kind: "npm_js",
      cmdShimPath: cmdShimFilePath,
      jsPath: expandWin32CmdShimPath(rawJs, shimDir)
    };
  }

  return {
    kind: "cmd_script",
    cmdShimPath: cmdShimFilePath
  };
}

/**
 * Parses an npm-generated `claude.cmd` shim on Windows to extract the underlying real
 * `...\@anthropic-ai\claude-code\bin\claude.exe` path so `spawn(..., { shell: false })` works natively.
 */
export function parseClaudeCmdShimToExePath(
  cmdShimFilePath: string,
  cmdShimContent: string
): string | null {
  const inspected = inspectClaudeCmdShim(cmdShimFilePath, cmdShimContent);
  return inspected.kind === "exe" ? inspected.exePath : null;
}

/**
 * Resolves the real Claude CLI executable path across ALL candidates in `PATH`:
 * 1. `claudeCliPath` from config (highest priority — overrides `CLAUDE_CLI_PATH`).
 * 2. `CLAUDE_CLI_PATH` environment variable.
 * 3. On `win32`, searches in strict order:
 *    a) ALL `claude.exe` entries in `PATH`;
 *    b) `%USERPROFILE%\.local\bin\claude.exe` (native installer);
 *    c) ALL `claude.cmd` entries in `PATH`:
 *       - if shim references `claude.exe` and it exists -> uses that `.exe` (if missing -> skips broken shim!);
 *       - if shim is an npm `node ... cli.js` shim and `cli.js` exists -> uses the `.cmd` file itself.
 */
export function resolveClaudeCliExecutable(opts?: {
  claudeCliPath?: string;
  legacyCommand?: string;
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  pathExistsFn?: (filePath: string) => boolean;
  readFileSyncFn?: (filePath: string) => string;
}): ClaudeExecutableResolution {
  const env = opts?.env ?? process.env;
  const platform = opts?.platform ?? process.platform;
  const existsFn = opts?.pathExistsFn ?? ((p: string) => fsSync.existsSync(p));
  const readFn = opts?.readFileSyncFn ?? ((p: string) => fsSync.readFileSync(p, "utf8"));

  const resolveWin32CmdCandidate = (candidatePath: string): string | null => {
    if (!existsFn(candidatePath)) return null;
    try {
      const inspected = inspectClaudeCmdShim(candidatePath, readFn(candidatePath));
      if (inspected.kind === "exe") {
        return existsFn(inspected.exePath) ? inspected.exePath : null;
      }
      if (inspected.kind === "npm_js") {
        return existsFn(inspected.jsPath) ? inspected.cmdShimPath : null;
      }
      return null;
    } catch {
      return null;
    }
  };

  const maybeUnwrapCmdShimOnWin32 = (candidatePath: string): { path: string; valid: boolean } => {
    if (platform === "win32" && /\.cmd$/i.test(candidatePath)) {
      if (!existsFn(candidatePath)) {
        return { path: candidatePath, valid: false };
      }
      const resolved = resolveWin32CmdCandidate(candidatePath);
      if (resolved) {
        return { path: resolved, valid: true };
      }
      return { path: candidatePath, valid: false };
    }
    return { path: candidatePath, valid: existsFn(candidatePath) };
  };

  const explicitConfigPath = (opts?.claudeCliPath ?? "").trim();
  if (explicitConfigPath) {
    const resolved = maybeUnwrapCmdShimOnWin32(explicitConfigPath);
    return {
      executablePath: resolved.path,
      source: "CONFIG",
      found: resolved.valid
    };
  }

  const legacyCmd = (opts?.legacyCommand ?? "").trim();
  if (legacyCmd && legacyCmd.toLowerCase() !== "claude") {
    const resolved = maybeUnwrapCmdShimOnWin32(legacyCmd);
    return {
      executablePath: resolved.path,
      source: "CONFIG",
      found: resolved.valid
    };
  }

  const envPath = (env.CLAUDE_CLI_PATH ?? "").trim();
  if (envPath) {
    const resolved = maybeUnwrapCmdShimOnWin32(envPath);
    return {
      executablePath: resolved.path,
      source: "ENV",
      found: resolved.valid
    };
  }

  if (platform !== "win32") {
    return {
      executablePath: "claude",
      source: "POSIX_PATH",
      found: true
    };
  }

  const rawPathVar = env.PATH ?? env.Path ?? env.path ?? "";
  const pathDirs = rawPathVar
    .split(";")
    .map((entry) => entry.trim().replace(/^"+|"+$/g, ""))
    .filter(Boolean);

  // (a) ALL `claude.exe` candidates in PATH
  for (const dir of pathDirs) {
    const candidateExe = path.win32.join(dir, "claude.exe");
    if (existsFn(candidateExe)) {
      return {
        executablePath: candidateExe,
        source: "WIN32_PATH_EXE",
        found: true
      };
    }
  }

  // (b) `%USERPROFILE%\.local\bin\claude.exe` (native Claude Code installer)
  const userProfile = (env.USERPROFILE ?? os.homedir() ?? "").trim();
  if (userProfile) {
    const nativeExe = path.win32.join(userProfile, ".local", "bin", "claude.exe");
    if (existsFn(nativeExe)) {
      return {
        executablePath: nativeExe,
        source: "WIN32_USER_LOCAL_BIN",
        found: true
      };
    }
  }

  // (c) ALL `claude.cmd` candidates in PATH (skips broken shims, supports both exe shims & npm cli.js shims)
  for (const dir of pathDirs) {
    const candidateShim = path.win32.join(dir, "claude.cmd");
    if (!existsFn(candidateShim)) continue;
    const resolvedShim = resolveWin32CmdCandidate(candidateShim);
    if (resolvedShim) {
      return {
        executablePath: resolvedShim,
        source: "WIN32_CMD_SHIM",
        found: true
      };
    }
  }

  return {
    executablePath: "claude.exe",
    source: "NOT_FOUND",
    found: false
  };
}

export function prepareWin32SpawnTarget(
  command: string,
  args: string[],
  platform: NodeJS.Platform = process.platform
): { file: string; spawnArgs: string[]; windowsVerbatimArguments: boolean } {
  if (platform === "win32" && /\.(cmd|bat)$/i.test(command)) {
    if (!fsSync.existsSync(command)) {
      const notFoundErr = new Error(`ENOENT: Không tìm thấy file shim "${command}".`) as NodeJS.ErrnoException;
      notFoundErr.code = "ENOENT";
      throw notFoundErr;
    }
    const rawShim = fsSync.readFileSync(command, "utf8");
    const inspected = inspectClaudeCmdShim(command, rawShim);
    if (inspected.kind === "exe") {
      if (!fsSync.existsSync(inspected.exePath)) {
        const brokenExeErr = new Error(
          `ENOENT: Shim "${command}" trỏ tới "${inspected.exePath}" không tồn tại.`
        ) as NodeJS.ErrnoException;
        brokenExeErr.code = "ENOENT";
        throw brokenExeErr;
      }
      return { file: inspected.exePath, spawnArgs: args, windowsVerbatimArguments: false };
    }
    if (inspected.kind === "npm_js") {
      if (!fsSync.existsSync(inspected.jsPath)) {
        const brokenJsErr = new Error(
          `ENOENT: Shim "${command}" trỏ tới "${inspected.jsPath}" không tồn tại.`
        ) as NodeJS.ErrnoException;
        brokenJsErr.code = "ENOENT";
        throw brokenJsErr;
      }
      const shimDir = path.win32.dirname(command);
      const localNode = path.win32.join(shimDir, "node.exe");
      const nodeCmd = fsSync.existsSync(localNode) ? localNode : process.execPath;
      return {
        file: nodeCmd,
        spawnArgs: [inspected.jsPath, ...args],
        windowsVerbatimArguments: false
      };
    }
    throw new ClaudeCliProviderError(
      "CLAUDE_CLI_EXEC_ERROR",
      `UNSUPPORTED_CMD_SCRIPT_SHIM: Từ chối chạy trực tiếp file batch "${command}" qua cmd.exe để tránh tách sai ký tự đặc biệt (" | & < > ^ %). Hãy trỏ trực tiếp tới claude.exe hoặc npm shim cli.js hợp lệ.`
    );
  }
  return { file: command, spawnArgs: args, windowsVerbatimArguments: false };
}

/**
 * Spawns `claude` directly WITHOUT a shell (`shell: false`) and pipes the prompt via `stdin`
 * so Windows command-line length limits (8191 chars) are never hit and shell metacharacters are inert.
 * Also supports Windows npm `.cmd` shims (`node ... cli.js` or `.cmd` wrappers) cleanly without `shell: true`.
 */
export const spawnClaudeCliRunner: ClaudeCliRunner = async (
  req: ClaudeCliRunRequest
): Promise<ClaudeCliRunResult> => {
  return new Promise<ClaudeCliRunResult>((resolve, reject) => {
    let settled = false;
    let timedOut = false;
    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    const prepared = prepareWin32SpawnTarget(req.command, req.args);

    const child = spawn(prepared.file, prepared.spawnArgs, {
      cwd: req.cwd,
      shell: false,
      windowsHide: true,
      windowsVerbatimArguments: prepared.windowsVerbatimArguments,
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
      // Child may exit early before consuming stdin; handled in close/error
    });
    child.stdin.write(req.stdinPrompt, "utf8");
    child.stdin.end();
  });
};

function usageFilePathForDate(rootDir: string, ymd: string): string {
  return path.resolve(rootDir, "workspace", ".claude-usage", `${ymd}.json`);
}

export async function readClaudeDailyUsage(
  rootDir: string,
  dateYmd = new Date().toISOString().slice(0, 10),
  maxCallsPerDay = DEFAULT_MAX_CLAUDE_CALLS_PER_DAY
): Promise<ClaudeDailyUsageRecord> {
  const filePath = usageFilePathForDate(rootDir, dateYmd);
  try {
    const raw = JSON.parse(await fs.readFile(filePath, "utf8")) as Partial<ClaudeDailyUsageRecord>;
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

const NOT_LOGGED_IN_REGEX =
  /(not\s+logged\s+in|please\s+run\s+\/login|login\s+required|authentication[_\s-]?failed|unauthorized|chưa\s+đăng\s+nhập)/i;

const QUOTA_EXHAUSTED_REGEX =
  /(rate[_\s-]?limit|usage\s+limit|max\s+plan|quota|limit\s+reached|hit\s+your\s+limit|out\s+of\s+credits|429)/i;

const NOT_FOUND_DIAGNOSTIC_REGEX =
  /(\bENOENT\b|is\s+not\s+recognized\s+as\s+an\s+internal\s+or\s+external\s+command|command\s+not\s+found)/i;

function buildNotFoundVietnameseMessage(commandTried: string, detail?: string): string {
  const suffix = detail ? ` (${detail})` : "";
  return `Không tìm thấy file thực thi Claude CLI '${commandTried}'${suffix}. Vui lòng cài đặt Claude Code, mở terminal chạy lệnh 'claude' rồi gõ '/login' để đăng nhập (hoặc cấu hình đường dẫn claude.exe vào khóa claudeCliPath).`;
}

function buildNotLoggedInVietnameseMessage(detail: string): string {
  return `Claude CLI chưa được đăng nhập (${detail}). Vui lòng mở terminal, chạy lệnh 'claude' rồi gõ '/login' để đăng nhập tài khoản Claude trước khi vận hành.`;
}

function extractJsonFromText(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced?.[1]?.trim() ?? trimmed;
  return JSON.parse(candidate);
}

function unwrapClaudeCliJsonOutput(rawStdout: string): {
  isErrorEnvelope: boolean;
  envelopeErrorMessage?: string;
  structuredCandidate: unknown;
} {
  const parsed = extractJsonFromText(rawStdout);
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { isErrorEnvelope: false, structuredCandidate: parsed };
  }

  const rec = parsed as Record<string, unknown>;
  if (rec.is_error === true || rec.subtype === "error" || rec.type === "error") {
    const msg =
      typeof rec.result === "string"
        ? rec.result
        : typeof rec.error === "string"
          ? rec.error
          : JSON.stringify(rec);
    return {
      isErrorEnvelope: true,
      envelopeErrorMessage: msg,
      structuredCandidate: null
    };
  }

  if (rec.structured_output !== undefined && rec.structured_output !== null) {
    return {
      isErrorEnvelope: false,
      structuredCandidate: rec.structured_output
    };
  }

  if (typeof rec.result === "string" && rec.type === "result") {
    return {
      isErrorEnvelope: false,
      structuredCandidate: extractJsonFromText(rec.result)
    };
  }

  return {
    isErrorEnvelope: false,
    structuredCandidate: parsed
  };
}

export interface ClaudeCliProviderOptions {
  rootDir?: string;
  brandRoot?: string;
  claudeCliPath?: string;
  command?: string;
  model?: string;
  fallbackModel?: string;
  role?: "orchestrator" | "reviewer";
  disableRuntimeRoleOverride?: boolean;
  timeoutMs?: number;
  maxClaudeCallsPerDay?: number;
  maxCodexCallsPerDay?: number;
  skipQuotaTracking?: boolean;
  skipUsageLedger?: boolean;
  nowDateFn?: () => Date;
  runner?: ClaudeCliRunner;
}

export function buildClaudeOutputJsonSchema(outputSchema: z.ZodType): Record<string, unknown> {
  const rawSchema = z.toJSONSchema(outputSchema, {
    target: "draft-07",
    reused: "inline"
  }) as Record<string, unknown>;
  const { $schema: _ignoredSchemaMeta, ...cleanJsonSchema } = rawSchema;
  return cleanJsonSchema;
}

export class ClaudeCliProvider implements StructuredLlmProvider {
  public readonly providerKind: LlmProviderKind = "CLAUDE_CODE";
  private readonly rootDir: string;
  private readonly brandRoot?: string;
  private readonly resolution: ClaudeExecutableResolution;
  private readonly model: string;
  private readonly fallbackModel: string;
  private readonly role?: "orchestrator" | "reviewer";
  private readonly disableRuntimeRoleOverride: boolean;
  private readonly timeoutMs: number;
  private readonly maxClaudeCallsPerDay: number;
  private readonly maxCodexCallsPerDay: number;
  private readonly skipQuotaTracking: boolean;
  private readonly skipUsageLedger: boolean;
  private readonly nowDateFn: () => Date;
  private readonly runner?: ClaudeCliRunner;

  constructor(opts?: ClaudeCliProviderOptions) {
    this.rootDir = path.resolve(opts?.rootDir ?? process.cwd());
    this.brandRoot = opts?.brandRoot;
    this.resolution = resolveClaudeCliExecutable({
      claudeCliPath: opts?.claudeCliPath,
      legacyCommand: opts?.command
    });
    this.model = (opts?.model ?? process.env.CLAUDE_MODEL ?? "").trim();
    this.fallbackModel = (opts?.fallbackModel ?? "").trim();
    this.role = opts?.role;
    this.disableRuntimeRoleOverride = Boolean(opts?.disableRuntimeRoleOverride);
    this.timeoutMs = Math.max(50, opts?.timeoutMs ?? DEFAULT_CLAUDE_TIMEOUT_MS);
    this.maxClaudeCallsPerDay = Math.max(
      1,
      Math.floor(opts?.maxClaudeCallsPerDay ?? DEFAULT_MAX_CLAUDE_CALLS_PER_DAY)
    );
    this.maxCodexCallsPerDay = Math.max(
      1,
      Math.floor(opts?.maxCodexCallsPerDay ?? DEFAULT_MAX_CLAUDE_CALLS_PER_DAY)
    );
    this.skipQuotaTracking = Boolean(opts?.skipQuotaTracking);
    this.skipUsageLedger = Boolean(opts?.skipUsageLedger);
    this.nowDateFn = opts?.nowDateFn ?? (() => new Date());
    this.runner = opts?.runner;
  }

  public getExecutableResolution(): ClaudeExecutableResolution {
    return this.resolution;
  }

  private async checkAndConsumeDailyBudget(purpose: string): Promise<void> {
    if (this.skipQuotaTracking) return;

    const now = this.nowDateFn();
    const ymd = now.toISOString().slice(0, 10);
    const filePath = usageFilePathForDate(this.rootDir, ymd);
    const current = await readClaudeDailyUsage(this.rootDir, ymd, this.maxClaudeCallsPerDay);

    if (current.count >= this.maxClaudeCallsPerDay) {
      const targetBrandRoot = await resolveEscalationBrandRoot(this.rootDir, this.brandRoot);
      if (targetBrandRoot) {
        await enqueueOwnerEscalation(targetBrandRoot, {
          type: "CLAUDE_QUOTA_LIMIT_REACHED",
          title: `Đã chạm trần ${this.maxClaudeCallsPerDay} lượt gọi Claude Code trong ngày ${ymd}`,
          summary: `Hệ thống từ chối gọi thêm Claude CLI (mục đích: ${purpose}) để bảo vệ hạn mức gói Claude Max. Chủ có thể nâng maxClaudeCallsPerDay trong cấu hình nếu cần.`,
          dedupeKey: `CLAUDE_DAILY_CAP:${ymd}`
        });
      }
      throw new ClaudeCliProviderError(
        "CLAUDE_DAILY_LIMIT_EXCEEDED",
        `Đã vượt giới hạn ${this.maxClaudeCallsPerDay} lượt gọi Claude trong ngày ${ymd}.`
      );
    }

    const updated: ClaudeDailyUsageRecord = {
      date: ymd,
      count: current.count + 1,
      maxCallsPerDay: this.maxClaudeCallsPerDay,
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
    const isReviewerCall = this.role === "reviewer" || purpose === "independent-reviewer";

    let effectiveModel = this.model;
    let effectiveFallbackModel = this.fallbackModel;
    if (isReviewerCall && !this.disableRuntimeRoleOverride) {
      try {
        const runtime = await readAgentRuntime(this.rootDir);
        if (runtime.exists) {
          const reviewerCfg = runtime.config.roles.reviewer;
          if (reviewerCfg.provider === "CODEX") {
            const codexProvider = new CodexCliProvider({
              rootDir: this.rootDir,
              brandRoot: this.brandRoot,
              model: reviewerCfg.model,
              timeoutMs: this.timeoutMs,
              maxCodexCallsPerDay: this.maxCodexCallsPerDay,
              skipQuotaTracking: this.skipQuotaTracking,
              skipUsageLedger: this.skipUsageLedger,
              nowDateFn: this.nowDateFn
            });
            return codexProvider.completeStructured(params);
          }
          effectiveModel =
            reviewerCfg.model !== "inherit"
              ? reviewerCfg.model
              : runtime.config.roles.orchestrator.model;
          if (reviewerCfg.fallbackModel) {
            effectiveFallbackModel = reviewerCfg.fallbackModel;
          }
        }
      } catch {
        // Fallback to instance-configured model if runtime config is unreadable
      }
    }

    await this.checkAndConsumeDailyBudget(purpose);

    const cleanJsonSchema = buildClaudeOutputJsonSchema(params.outputSchema);

    const args: string[] = [
      "-p",
      "--output-format",
      "json",
      "--json-schema",
      JSON.stringify(cleanJsonSchema),
      "--tools",
      "",
      "--strict-mcp-config",
      "--no-session-persistence"
    ];
    if (effectiveModel.length > 0) {
      args.push("--model", effectiveModel);
    }
    if (effectiveFallbackModel.length > 0) {
      args.push("--fallback-model", effectiveFallbackModel);
    }

    const stdinPrompt = [
      "[SYSTEM_INSTRUCTION]",
      params.systemInstruction.trim(),
      "",
      "[USER_INPUT]",
      params.userPrompt.trim(),
      "",
      "Trả về duy nhất kết quả JSON hợp lệ theo đúng JSON Schema đã khai báo."
    ].join("\n");

    const activeRunner = this.runner ?? defaultRunnerOverrideForTests ?? spawnClaudeCliRunner;
    const executable = this.resolution.executablePath;
    const startedAtMs = Date.now();

    let execRes: ClaudeCliRunResult;
    const recordClaudeLedger = async (
      outcome: "OK" | "ERROR",
      errorCode: string | null,
      rawStdout = ""
    ): Promise<void> => {
      if (this.skipUsageLedger || purpose === "claude-selftest") return;
      const usageParsed = parseClaudeJsonUsage(rawStdout);
      await appendUsageLedgerEntry(this.rootDir, {
        timestamp: this.nowDateFn().toISOString(),
        runType: `structured-call:${purpose}`,
        role: isReviewerCall ? "reviewer" : (this.role ?? "orchestrator"),
        provider: "CLAUDE_CODE",
        model: effectiveModel || "default",
        inputTokens: usageParsed.inputTokens,
        outputTokens: usageParsed.outputTokens,
        cacheReadTokens: usageParsed.cacheReadTokens,
        cacheCreationTokens: usageParsed.cacheCreationTokens,
        totalCostUsd: usageParsed.totalCostUsd,
        modelUsage: usageParsed.modelUsage,
        durationMs: usageParsed.durationMs ?? Math.max(0, Date.now() - startedAtMs),
        numTurns: usageParsed.numTurns,
        outcome,
        errorCode
      }).catch(() => undefined);
    };

    try {
      execRes = await activeRunner({
        command: executable,
        args,
        stdinPrompt,
        timeoutMs: this.timeoutMs,
        cwd: this.rootDir
      });
    } catch (err) {
      const errCode = (err as NodeJS.ErrnoException | undefined)?.code;
      const msg = err instanceof Error ? err.message : String(err);
      if (errCode === "ENOENT" || NOT_FOUND_DIAGNOSTIC_REGEX.test(msg)) {
        await recordClaudeLedger("ERROR", "CLAUDE_CLI_NOT_FOUND");
        throw new ClaudeCliProviderError(
          "CLAUDE_CLI_NOT_FOUND",
          buildNotFoundVietnameseMessage(executable, msg)
        );
      }
      await recordClaudeLedger("ERROR", "CLAUDE_CLI_EXEC_ERROR");
      throw new ClaudeCliProviderError(
        "CLAUDE_CLI_EXEC_ERROR",
        `Không thể khởi chạy tiến trình '${executable}': ${msg}`
      );
    }

    if (execRes.timedOut) {
      await recordClaudeLedger("ERROR", "CLAUDE_CLI_TIMEOUT", execRes.stdout);
      throw new ClaudeCliProviderError(
        "CLAUDE_CLI_TIMEOUT",
        `Lệnh '${executable}' quá hạn chờ ${this.timeoutMs}ms.`
      );
    }

    // Inspect JSON envelope early if stdout contains one (even when exitCode !== 0, e.g. "Not logged in")
    let earlyEnvelopeError: string | undefined;
    if (execRes.stdout.trim()) {
      try {
        const probe = unwrapClaudeCliJsonOutput(execRes.stdout);
        if (probe.isErrorEnvelope && probe.envelopeErrorMessage) {
          earlyEnvelopeError = probe.envelopeErrorMessage;
        }
      } catch {
        // Handled below if exitCode === 0
      }
    }

    const combinedDiagnostics = [earlyEnvelopeError, execRes.stderr, execRes.stdout]
      .filter(Boolean)
      .join("\n")
      .trim();

    if (execRes.exitCode !== 0) {
      if (execRes.exitCode === 127 || NOT_FOUND_DIAGNOSTIC_REGEX.test(combinedDiagnostics)) {
        await recordClaudeLedger("ERROR", "CLAUDE_CLI_NOT_FOUND", execRes.stdout);
        throw new ClaudeCliProviderError(
          "CLAUDE_CLI_NOT_FOUND",
          buildNotFoundVietnameseMessage(executable, combinedDiagnostics.slice(0, 200))
        );
      }
      if (NOT_LOGGED_IN_REGEX.test(combinedDiagnostics)) {
        await recordClaudeLedger("ERROR", "CLAUDE_CLI_NOT_LOGGED_IN", execRes.stdout);
        throw new ClaudeCliProviderError(
          "CLAUDE_CLI_NOT_LOGGED_IN",
          buildNotLoggedInVietnameseMessage(
            (earlyEnvelopeError ?? combinedDiagnostics).slice(0, 240)
          )
        );
      }
      if (QUOTA_EXHAUSTED_REGEX.test(combinedDiagnostics)) {
        await recordClaudeLedger("ERROR", "CLAUDE_MAX_QUOTA_EXCEEDED", execRes.stdout);
        throw new ClaudeCliProviderError(
          "CLAUDE_MAX_QUOTA_EXCEEDED",
          `Tài khoản Claude hết lượt sử dụng hoặc chạm giới hạn tốc độ: ${combinedDiagnostics.slice(0, 300)}`
        );
      }
      await recordClaudeLedger("ERROR", "CLAUDE_CLI_EXEC_ERROR", execRes.stdout);
      throw new ClaudeCliProviderError(
        "CLAUDE_CLI_EXEC_ERROR",
        `Tiến trình '${executable}' kết thúc với mã lỗi ${execRes.exitCode}: ${(earlyEnvelopeError || execRes.stderr || execRes.stdout || "unknown error").trim().slice(0, 300)}`
      );
    }

    if (!execRes.stdout.trim()) {
      await recordClaudeLedger("ERROR", "CLAUDE_INVALID_JSON_OUTPUT");
      throw new ClaudeCliProviderError(
        "CLAUDE_INVALID_JSON_OUTPUT",
        "Tiến trình Claude CLI trả về stdout rỗng."
      );
    }

    let unwrapped: ReturnType<typeof unwrapClaudeCliJsonOutput>;
    try {
      unwrapped = unwrapClaudeCliJsonOutput(execRes.stdout);
    } catch (err) {
      if (NOT_LOGGED_IN_REGEX.test(combinedDiagnostics)) {
        await recordClaudeLedger("ERROR", "CLAUDE_CLI_NOT_LOGGED_IN", execRes.stdout);
        throw new ClaudeCliProviderError(
          "CLAUDE_CLI_NOT_LOGGED_IN",
          buildNotLoggedInVietnameseMessage(combinedDiagnostics.slice(0, 240))
        );
      }
      if (QUOTA_EXHAUSTED_REGEX.test(combinedDiagnostics)) {
        await recordClaudeLedger("ERROR", "CLAUDE_MAX_QUOTA_EXCEEDED", execRes.stdout);
        throw new ClaudeCliProviderError(
          "CLAUDE_MAX_QUOTA_EXCEEDED",
          `Tài khoản Claude chạm giới hạn sử dụng: ${combinedDiagnostics.slice(0, 300)}`
        );
      }
      await recordClaudeLedger("ERROR", "CLAUDE_INVALID_JSON_OUTPUT", execRes.stdout);
      throw new ClaudeCliProviderError(
        "CLAUDE_INVALID_JSON_OUTPUT",
        `Không phân tích được JSON từ Claude CLI: ${err instanceof Error ? err.message : String(err)}`
      );
    }

    if (unwrapped.isErrorEnvelope) {
      const errMsg = unwrapped.envelopeErrorMessage ?? "Claude CLI returned is_error=true";
      if (NOT_LOGGED_IN_REGEX.test(errMsg)) {
        await recordClaudeLedger("ERROR", "CLAUDE_CLI_NOT_LOGGED_IN", execRes.stdout);
        throw new ClaudeCliProviderError(
          "CLAUDE_CLI_NOT_LOGGED_IN",
          buildNotLoggedInVietnameseMessage(errMsg)
        );
      }
      if (QUOTA_EXHAUSTED_REGEX.test(errMsg)) {
        await recordClaudeLedger("ERROR", "CLAUDE_MAX_QUOTA_EXCEEDED", execRes.stdout);
        throw new ClaudeCliProviderError("CLAUDE_MAX_QUOTA_EXCEEDED", errMsg);
      }
      await recordClaudeLedger("ERROR", "CLAUDE_CLI_EXEC_ERROR", execRes.stdout);
      throw new ClaudeCliProviderError("CLAUDE_CLI_EXEC_ERROR", errMsg);
    }

    const parsed = params.outputSchema.safeParse(unwrapped.structuredCandidate);
    if (!parsed.success) {
      const issues = parsed.error.issues
        .map((i) => `${i.path.join(".") || "<root>"}: ${i.message}`)
        .join("; ");
      await recordClaudeLedger("ERROR", "CLAUDE_SCHEMA_VALIDATION_ERROR", execRes.stdout);
      throw new ClaudeCliProviderError(
        "CLAUDE_SCHEMA_VALIDATION_ERROR",
        `Đầu ra Claude CLI không khớp schema Zod (${issues}).`
      );
    }

    await recordClaudeLedger("OK", null, execRes.stdout);
    return parsed.data;
  }
}

const ClaudeSelfTestSchema = z.object({
  ok: z.boolean()
});

/**
 * Runs a lightweight 1-turn Claude CLI diagnostic (`{ ok: boolean }`),
 * reporting the resolved executable path, login status, duration, and structured error code.
 */
export async function runClaudeCliSelfTest(opts?: {
  rootDir?: string;
  claudeCliPath?: string;
  model?: string;
  timeoutMs?: number;
  runner?: ClaudeCliRunner;
}): Promise<ClaudeCliSelfTestResult> {
  const rootDir = path.resolve(opts?.rootDir ?? process.cwd());
  let cfgCliPath = opts?.claudeCliPath;
  let cfgLegacyCmd: string | undefined;
  let cfgModel = opts?.model;

  if (!cfgCliPath) {
    try {
      const rawCfg = JSON.parse(
        await fs.readFile(path.join(rootDir, "workspace", "autopilot.config.json"), "utf8")
      ) as {
        claudeCliPath?: string;
        claudeCli?: { command?: string; model?: string };
      };
      if (typeof rawCfg.claudeCliPath === "string" && rawCfg.claudeCliPath.trim()) {
        cfgCliPath = rawCfg.claudeCliPath.trim();
      }
      if (typeof rawCfg.claudeCli?.command === "string" && rawCfg.claudeCli.command.trim()) {
        cfgLegacyCmd = rawCfg.claudeCli.command.trim();
      }
      if (cfgModel === undefined && typeof rawCfg.claudeCli?.model === "string") {
        cfgModel = rawCfg.claudeCli.model.trim();
      }
    } catch {
      // No workspace config file yet
    }
  }

  const provider = new ClaudeCliProvider({
    rootDir,
    claudeCliPath: cfgCliPath,
    command: cfgLegacyCmd,
    model: cfgModel,
    timeoutMs: opts?.timeoutMs ?? 30_000,
    skipQuotaTracking: true,
    runner: opts?.runner
  });

  const resolution = provider.getExecutableResolution();
  const startedAt = Date.now();

  try {
    const out = await provider.completeStructured({
      systemInstruction: "Bạn là bộ kiểm tra kết nối tự động của VanPhongAI.",
      userPrompt: "Trả về JSON {\"ok\": true}.",
      outputSchema: ClaudeSelfTestSchema,
      purpose: "claude-selftest"
    });
    const durationMs = Date.now() - startedAt;
    return {
      ok: Boolean(out.ok),
      executablePath: resolution.executablePath,
      resolutionSource: resolution.source,
      loggedIn: true,
      durationMs,
      errorCode: null,
      message: `Claude CLI hoạt động tốt và đã đăng nhập (${resolution.executablePath}).`
    };
  } catch (err) {
    const durationMs = Date.now() - startedAt;
    if (err instanceof ClaudeCliProviderError) {
      const isLoggedIn =
        err.code !== "CLAUDE_CLI_NOT_LOGGED_IN" && err.code !== "CLAUDE_CLI_NOT_FOUND";
      return {
        ok: false,
        executablePath: resolution.executablePath,
        resolutionSource: resolution.source,
        loggedIn: isLoggedIn,
        durationMs,
        errorCode: err.code,
        message: err.message
      };
    }
    const rawMsg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      executablePath: resolution.executablePath,
      resolutionSource: resolution.source,
      loggedIn: false,
      durationMs,
      errorCode: "CLAUDE_CLI_EXEC_ERROR",
      message: rawMsg
    };
  }
}
