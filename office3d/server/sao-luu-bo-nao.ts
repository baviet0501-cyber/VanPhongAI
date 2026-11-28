import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type { BoNaoConfig, MausBotWireBot } from "./mausbot-bridge.js";

const execFileAsync = promisify(execFile);

export const DEFAULT_BACKUP_INTERVAL_MINUTES = 30;
export const DEFAULT_PUSH_TIME_VN = "23:30";
export const DEFAULT_GIT_TIMEOUT_MS = 30_000;

export type GitRunner = (
  args: readonly string[],
  options: { cwd: string; timeoutMs?: number }
) => Promise<{ stdout: string; stderr: string }>;

export interface BoNaoEventEmitter {
  emit(type: string, payload: unknown): unknown;
}

export interface BoNaoSaoLuuEventPayload {
  ok: boolean;
  gio: string;
  soFileDoi?: number;
  files?: string[];
  lyDo?: string;
  file?: string;
  goiY?: string;
  pushed?: boolean;
}

export function maskGitRemoteUrl(text: string): string {
  return text.replace(/([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)([^/@\s]+)@/g, "$1***@");
}

/**
 * Enforces Luật 7: only safe, non-destructive git subcommands are permitted.
 * Explicitly blocks push --force, reset --hard, rebase, branch delete, filter-branch, gc --prune.
 */
export function assertAllowedGitArgs(args: readonly string[]): void {
  if (args.length === 0) {
    throw new Error("GIT_COMMAND_FORBIDDEN: empty args");
  }

  // Allow safe -c options only for quotepath=false or fallback local committer identity
  let idx = 0;
  while (idx + 1 < args.length && args[idx] === "-c") {
    const kv = args[idx + 1]!;
    if (
      kv === "core.quotepath=false" ||
      kv === "user.name=VanPhongAI" ||
      kv === "user.email=vanphongai@local"
    ) {
      idx += 2;
      continue;
    }
    throw new Error(`GIT_COMMAND_FORBIDDEN: disallowed -c option ${kv}`);
  }

  const rest = args.slice(idx);
  const sub = rest[0];

  if (
    sub === "status" &&
    rest.length === 3 &&
    rest[1] === "--porcelain" &&
    rest[2] === "-uall"
  ) {
    return;
  }
  if (sub === "add" && rest.length === 2 && rest[1] === "-A") {
    return;
  }
  if (
    sub === "commit" &&
    rest.length === 3 &&
    rest[1] === "-m" &&
    typeof rest[2] === "string" &&
    rest[2].length > 0
  ) {
    return;
  }
  if (
    sub === "push" &&
    rest.length === 3 &&
    typeof rest[1] === "string" &&
    rest[1].length > 0 &&
    !rest[1].startsWith("-") &&
    rest[2] === "HEAD"
  ) {
    return;
  }
  if (
    sub === "rev-parse" &&
    rest.length === 2 &&
    (rest[1] === "--is-inside-work-tree" || rest[1] === "--verify")
  ) {
    return;
  }
  if (
    sub === "rev-parse" &&
    rest.length === 3 &&
    rest[1] === "--verify" &&
    rest[2] === "HEAD"
  ) {
    return;
  }

  throw new Error(`GIT_COMMAND_FORBIDDEN: ${args.join(" ")}`);
}

export const defaultGitRunner: GitRunner = async (args, options) => {
  assertAllowedGitArgs(args);
  const result = await execFileAsync("git", [...args], {
    cwd: options.cwd,
    timeout: options.timeoutMs ?? DEFAULT_GIT_TIMEOUT_MS,
    windowsHide: true,
    env: {
      ...process.env,
      GIT_TERMINAL_PROMPT: "0"
    }
  });
  return {
    stdout: String(result.stdout ?? ""),
    stderr: String(result.stderr ?? "")
  };
};

export function toAsciiSlug(raw: string): string {
  const cleaned = raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "bot";
}

export function formatVietnamTimestamp(now = new Date()): {
  label: string;
  dateKey: string;
  hhmm: string;
} {
  const vnMs = now.getTime() + 7 * 60 * 60 * 1000;
  const vn = new Date(vnMs);
  const y = vn.getUTCFullYear();
  const m = String(vn.getUTCMonth() + 1).padStart(2, "0");
  const d = String(vn.getUTCDate()).padStart(2, "0");
  const hh = String(vn.getUTCHours()).padStart(2, "0");
  const mm = String(vn.getUTCMinutes()).padStart(2, "0");
  return {
    label: `${y}-${m}-${d} ${hh}:${mm}`,
    dateKey: `${y}-${m}-${d}`,
    hhmm: `${hh}:${mm}`
  };
}

const SECRET_RULES: ReadonlyArray<{ name: string; rx: RegExp }> = [
  { name: "PRIVATE_KEY", rx: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/ },
  { name: "OPENAI_OR_SK", rx: /\bsk-[A-Za-z0-9_-]{12,}/ },
  { name: "GITHUB_PAT", rx: /\b(?:ghp_[A-Za-z0-9]{12,}|github_pat_[A-Za-z0-9_]{12,})/ },
  { name: "AWS_AKIA", rx: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "GOOGLE_AIZA", rx: /\bAIza[0-9A-Za-z_-]{20,}/ },
  { name: "SLACK_XOX", rx: /\bxox[baprs]-[A-Za-z0-9-]{10,}/ },
  {
    name: "PASSWORD_LINE",
    rx: /(?:^|\n)\s*(?:mật\s*khẩu|mat\s*khau|password)\s*[:=]\s*(?!['"]?\s*(?:$|#))(['"]?[^\s'"\r\n]{1,}['"]?)/i
  }
];

const HEX_40_RX = /\b[0-9a-fA-F]{40,}\b/g;
const BASE64_40_RX = /(?:^|[\s"':=])([A-Za-z0-9+/]{40,}={0,2})(?=$|[\s"',;\r\n])/g;

function isCommitHashContext(text: string, startIndex: number, matchLen: number): boolean {
  if (matchLen !== 40) return false;
  const before = text.slice(Math.max(0, startIndex - 180), startIndex);
  if (/(?:^|[^A-Za-z0-9_])(?:commit|sha)\s*[:=#/\s"'`(\[-]*$/i.test(before)) {
    return true;
  }
  if (/(?:https?:\/\/)?(?:www\.)?github\.com\/[^\s"'<>)]*\/commit\/$/i.test(before)) {
    return true;
  }
  return false;
}

function looksLikeBase64Secret(candidate: string): boolean {
  if (candidate.length < 40) return false;
  if (/^[a-zA-Z]+$/.test(candidate)) return false;
  if (/^[0-9a-fA-F]+$/.test(candidate)) return false;
  const hasLower = /[a-z]/.test(candidate);
  const hasUpper = /[A-Z]/.test(candidate);
  const hasDigit = /\d/.test(candidate);
  const hasSymbolOrPad = /[+/=]/.test(candidate);
  return (hasLower && hasUpper && hasDigit) || (hasSymbolOrPad && (hasLower || hasUpper) && hasDigit);
}

/**
 * Scans text for secret tokens/keys. Returns rule name if found, or null if clean.
 * Never returns or logs the secret value itself.
 */
export function scanSecretInText(text: string): string | null {
  if (!text) return null;
  for (const rule of SECRET_RULES) {
    rule.rx.lastIndex = 0;
    if (rule.rx.test(text)) {
      return rule.name;
    }
  }
  HEX_40_RX.lastIndex = 0;
  let hexMatch: RegExpExecArray | null;
  while ((hexMatch = HEX_40_RX.exec(text)) !== null) {
    if (!isCommitHashContext(text, hexMatch.index, hexMatch[0].length)) {
      return "HEX_40";
    }
  }
  BASE64_40_RX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = BASE64_40_RX.exec(text)) !== null) {
    if (match[1] && looksLikeBase64Secret(match[1])) {
      return "BASE64_40";
    }
  }
  return null;
}

async function pathExists(targetPath: string): Promise<boolean> {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function copyIfChanged(srcFile: string, destFile: string): Promise<boolean> {
  const srcBytes = await fs.readFile(srcFile);
  try {
    const destBytes = await fs.readFile(destFile);
    if (srcBytes.equals(destBytes)) {
      return false;
    }
  } catch {
    // dest does not exist yet
  }
  await fs.mkdir(path.dirname(destFile), { recursive: true });
  await fs.writeFile(destFile, srcBytes);
  return true;
}

async function collectMdFilesSkipLogs(dir: string, relBase = ""): Promise<string[]> {
  const entries = await fs.readdir(path.join(dir, relBase), { withFileTypes: true });
  const out: string[] = [];
  for (const entry of entries) {
    if (relBase === "" && entry.isDirectory() && entry.name.toLowerCase() === "log") {
      continue;
    }
    const rel = relBase ? path.join(relBase, entry.name) : entry.name;
    if (entry.isDirectory()) {
      out.push(...(await collectMdFilesSkipLogs(dir, rel)));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".md")) {
      out.push(rel);
    }
  }
  return out;
}

export async function copyBotMemoriesToBoNao(params: {
  mausbotDataDir?: string;
  boNaoDir: string;
  bots: readonly Pick<MausBotWireBot, "id" | "name">[];
}): Promise<string[]> {
  if (!params.mausbotDataDir) return [];
  const workspacesDir = path.join(params.mausbotDataDir, "workspaces");
  if (!(await pathExists(workspacesDir))) {
    return [];
  }

  const copiedFiles: string[] = [];
  const usedSlugs = new Set<string>();

  for (const bot of params.bots) {
    const botWs = path.join(workspacesDir, bot.id);
    if (!(await pathExists(botWs))) continue;

    let slug = toAsciiSlug(bot.name);
    if (usedSlugs.has(slug)) {
      slug = `${slug}-${toAsciiSlug(bot.id).slice(0, 6)}`;
    }
    usedSlugs.add(slug);

    const destBotDir = path.join(params.boNaoDir, "rieng", slug);

    const mainMem = path.join(botWs, "MEMORY.md");
    if (await pathExists(mainMem)) {
      const destMain = path.join(destBotDir, "MEMORY.md");
      if (await copyIfChanged(mainMem, destMain)) {
        copiedFiles.push(path.relative(params.boNaoDir, destMain));
      }
    }

    const memSubDir = path.join(botWs, "memory");
    if (await pathExists(memSubDir)) {
      const mdFiles = await collectMdFilesSkipLogs(memSubDir);
      for (const relMd of mdFiles) {
        const src = path.join(memSubDir, relMd);
        const dest = path.join(destBotDir, "memory", relMd);
        if (await copyIfChanged(src, dest)) {
          copiedFiles.push(path.relative(params.boNaoDir, dest));
        }
      }
    }
  }

  return copiedFiles;
}

function parseGitPorcelainPaths(stdout: string): string[] {
  const paths: string[] = [];
  for (const rawLine of stdout.split(/\r?\n/)) {
    if (!rawLine || rawLine.length < 4) continue;
    let filePart = rawLine.slice(3).trim();
    const arrowIdx = filePart.indexOf(" -> ");
    if (arrowIdx !== -1) {
      filePart = filePart.slice(arrowIdx + 4).trim();
    }
    if (filePart.startsWith('"') && filePart.endsWith('"')) {
      filePart = filePart.slice(1, -1);
    }
    if (filePart) {
      paths.push(filePart);
    }
  }
  return paths;
}

export interface BoNaoBackupServiceOptions {
  boNao: BoNaoConfig;
  mausbotDataDir?: string;
  getBots: () => readonly Pick<MausBotWireBot, "id" | "name">[];
  eventBus?: BoNaoEventEmitter;
  gitRunner?: GitRunner;
  now?: () => Date;
  log?: (line: string) => void;
}

export interface BackupCycleResult {
  ok: boolean;
  committed: boolean;
  gio: string;
  soFileDoi: number;
  files: string[];
  lyDo?: string;
  file?: string;
  goiY?: string;
}

export class BoNaoBackupService {
  private readonly options: BoNaoBackupServiceOptions;
  private readonly git: GitRunner;
  private readonly now: () => Date;
  private readonly log: (line: string) => void;

  private backupTimer: NodeJS.Timeout | null = null;
  private pushCheckTimer: NodeJS.Timeout | null = null;
  private runningCycle = false;
  private pushing = false;
  private lastPushedDateKey: string | null = null;
  private failedPushDateKey: string | null = null;

  constructor(options: BoNaoBackupServiceOptions) {
    this.options = options;
    this.git = options.gitRunner ?? defaultGitRunner;
    this.now = options.now ?? (() => new Date());
    this.log = options.log ?? ((line) => console.log(`[bo-nao-sao-luu] ${line}`));
  }

  start(): void {
    if (this.backupTimer || this.pushCheckTimer) return;
    const intervalMin =
      this.options.boNao.backupIntervalMinutes ?? DEFAULT_BACKUP_INTERVAL_MINUTES;
    const intervalMs = Math.max(10_000, Math.round(intervalMin * 60_000));

    this.backupTimer = setInterval(() => {
      void this.runBackupOnce();
    }, intervalMs);
    this.backupTimer.unref();

    this.pushCheckTimer = setInterval(() => {
      void this.runPushIfDue("schedule");
    }, 60_000);
    this.pushCheckTimer.unref();

    // Catch-up push on startup if already past pushTime and not yet pushed today
    void this.runPushIfDue("startup");
  }

  stop(): void {
    if (this.backupTimer) {
      clearInterval(this.backupTimer);
      this.backupTimer = null;
    }
    if (this.pushCheckTimer) {
      clearInterval(this.pushCheckTimer);
      this.pushCheckTimer = null;
    }
  }

  private emitEvent(payload: BoNaoSaoLuuEventPayload): void {
    this.options.eventBus?.emit("bo_nao_sao_luu", payload);
  }

  async runBackupOnce(): Promise<BackupCycleResult> {
    const ts = formatVietnamTimestamp(this.now());
    if (this.runningCycle) {
      return { ok: true, committed: false, gio: ts.label, soFileDoi: 0, files: [] };
    }
    this.runningCycle = true;
    const boNaoDir = path.resolve(this.options.boNao.dir);

    let outcome: BackupCycleResult;
    let shouldRetryPush = false;

    try {
      if (!(await pathExists(path.join(boNaoDir, ".git")))) {
        return {
          ok: false,
          committed: false,
          gio: ts.label,
          soFileDoi: 0,
          files: [],
          lyDo: "chua_co_git"
        };
      }

      await copyBotMemoriesToBoNao({
        mausbotDataDir: this.options.mausbotDataDir,
        boNaoDir,
        bots: this.options.getBots()
      });

      const statusRes = await this.git(
        ["-c", "core.quotepath=false", "status", "--porcelain", "-uall"],
        { cwd: boNaoDir }
      );
      const changedFiles = parseGitPorcelainPaths(statusRes.stdout);

      if (changedFiles.length === 0) {
        shouldRetryPush = this.failedPushDateKey === ts.dateKey;
        outcome = { ok: true, committed: false, gio: ts.label, soFileDoi: 0, files: [] };
      } else {
        for (const relFile of changedFiles) {
          const absFile = path.join(boNaoDir, relFile);
          if (!(await pathExists(absFile))) continue;
          const stat = await fs.stat(absFile);
          if (!stat.isFile()) continue;
          const text = await fs.readFile(absFile, "utf8");
          const hit = scanSecretInText(text);
          if (hit) {
            const goiY = `Mở file ${relFile}, xoá khoá rồi chờ lượt tự lưu sau`;
            this.log(`Chặn commit vì phát hiện khoá bí mật trong file: ${relFile}`);
            const payload: BoNaoSaoLuuEventPayload = {
              ok: false,
              gio: ts.label,
              lyDo: "co_khoa",
              file: relFile,
              goiY
            };
            this.emitEvent(payload);
            return {
              ok: false,
              committed: false,
              gio: ts.label,
              soFileDoi: changedFiles.length,
              files: changedFiles,
              lyDo: "co_khoa",
              file: relFile,
              goiY
            };
          }
        }

        await this.git(["add", "-A"], { cwd: boNaoDir });
        try {
          await this.git(["commit", "-m", `Tự lưu ${ts.label}`], { cwd: boNaoDir });
        } catch {
          // Fallback local committer identity if machine git user.name/email is unset
          await this.git(
            [
              "-c",
              "user.name=VanPhongAI",
              "-c",
              "user.email=vanphongai@local",
              "commit",
              "-m",
              `Tự lưu ${ts.label}`
            ],
            { cwd: boNaoDir }
          );
        }

        this.log(`Đã tự lưu ${changedFiles.length} file (${changedFiles.join(", ")})`);
        const payload: BoNaoSaoLuuEventPayload = {
          ok: true,
          gio: ts.label,
          soFileDoi: changedFiles.length,
          files: changedFiles
        };
        this.emitEvent(payload);

        shouldRetryPush = this.failedPushDateKey === ts.dateKey;
        outcome = {
          ok: true,
          committed: true,
          gio: ts.label,
          soFileDoi: changedFiles.length,
          files: changedFiles
        };
      }
    } catch (err) {
      const rawReason = err instanceof Error ? err.message.split("\n")[0] ?? "loi_git" : "loi_git";
      const reason = maskGitRemoteUrl(rawReason);
      this.log(`Lỗi sao lưu (${reason})`);
      this.emitEvent({
        ok: false,
        gio: ts.label,
        lyDo: "loi_sao_luu"
      });
      return {
        ok: false,
        committed: false,
        gio: ts.label,
        soFileDoi: 0,
        files: [],
        lyDo: "loi_sao_luu"
      };
    } finally {
      this.runningCycle = false;
    }

    if (shouldRetryPush) {
      await this.runPushIfDue("retry");
    }
    return outcome;
  }

  async runPushNow(): Promise<{ ok: boolean; pushed: boolean; gio: string; lyDo?: string }> {
    const ts = formatVietnamTimestamp(this.now());
    const remote = this.options.boNao.gitRemote?.trim();
    if (!remote) {
      return { ok: true, pushed: false, gio: ts.label };
    }
    const boNaoDir = path.resolve(this.options.boNao.dir);
    try {
      await this.git(["rev-parse", "--verify", "HEAD"], { cwd: boNaoDir });
    } catch {
      return { ok: true, pushed: false, gio: ts.label };
    }

    const maskedRemote = maskGitRemoteUrl(remote);
    try {
      await this.git(["push", remote, "HEAD"], { cwd: boNaoDir });
      this.log(`Đã đẩy git lên ${maskedRemote}`);
      this.emitEvent({ ok: true, gio: ts.label, pushed: true });
      return { ok: true, pushed: true, gio: ts.label };
    } catch {
      this.log(`Không đẩy được git lên kho từ xa (${maskedRemote})`);
      this.emitEvent({ ok: false, gio: ts.label, lyDo: "loi_push" });
      return { ok: false, pushed: false, gio: ts.label, lyDo: "loi_push" };
    }
  }

  async runPushIfDue(source: "schedule" | "startup" | "retry" = "schedule"): Promise<boolean> {
    if (!this.options.boNao.gitRemote || this.pushing) return false;
    const ts = formatVietnamTimestamp(this.now());
    const targetHhmm = this.options.boNao.pushTime ?? DEFAULT_PUSH_TIME_VN;
    if (ts.hhmm < targetHhmm) return false;
    if (this.lastPushedDateKey === ts.dateKey) return false;
    if (source === "schedule" && this.failedPushDateKey === ts.dateKey) {
      return false;
    }

    this.pushing = true;
    try {
      const res = await this.runPushNow();
      if (res.pushed) {
        this.lastPushedDateKey = ts.dateKey;
        this.failedPushDateKey = null;
        return true;
      }
      if (!res.ok) {
        this.failedPushDateKey = ts.dateKey;
      }
      return false;
    } finally {
      this.pushing = false;
    }
  }
}
