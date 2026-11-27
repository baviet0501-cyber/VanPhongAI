import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { enqueueOwnerEscalation } from "./owner-inbox.js";
import { OptionalTelegramAdapter } from "./telegram-adapter.js";
import { readGlobalConnections } from "../office-server/connections-manager.js";

export const VP_CHAY_LOG_RETENTION_LIMIT = 30;
export const VP_CHAY_LOCK_STALE_MS = 2 * 3600_000; // 2 hours
export const CLAUDE_RATE_LIMIT_EXIT_CODE = 75; // EX_TEMPFAIL
export const RATE_LIMIT_RETRY_BUFFER_MS = 5 * 60_000; // +5 minutes after reset

export const LastVpChayRunSchema = z.object({
  startedAt: z.string(),
  finishedAt: z.string(),
  exitCode: z.number().int(),
  dryRun: z.boolean(),
  logPath: z.string(),
  retryAfter: z.string().nullable().optional(),
  retryAttempted: z.boolean().optional(),
  retriedAt: z.string().nullable().optional(),
  retrySkippedReason: z.string().nullable().optional()
});

export type LastVpChayRun = z.infer<typeof LastVpChayRunSchema>;

const NOT_LOGGED_IN_RUN_REGEX =
  /(?:Not logged in|Please run \/login|CLAUDE_CLI_NOT_LOGGED_IN|CLAUDE_CLI_NOT_FOUND)/i;

const RATE_LIMIT_TEXT_REGEX =
  /(?:rate[_ -]?limit(?:_error|ed)?|usage[_ -]?limit(?:_reached)?|5-hour limit|limit reached|hit your [^\r\n]{1,40} limit|too many requests|quota exceeded)/i;

function resolveNamedTzOffsetMinutes(tzRaw: string | undefined, fallbackMinutes = 420): number {
  const tz = (tzRaw ?? "").trim();
  if (!tz) return fallbackMinutes;
  const upper = tz.toUpperCase();
  if (upper === "UTC" || upper === "GMT" || upper === "Z") return 0;
  if (
    upper === "ASIA/BANGKOK" ||
    upper === "ASIA/HO_CHI_MINH" ||
    upper === "ASIA/SAIGON" ||
    upper === "ASIA/JAKARTA" ||
    upper === "ICT" ||
    upper === "UTC+7" ||
    upper === "UTC+07:00"
  ) {
    return 420;
  }
  const explicitUtc = /^UTC([+-])(\d{1,2})(?::(\d{2}))?$/i.exec(tz);
  if (explicitUtc) {
    const sign = explicitUtc[1] === "-" ? -1 : 1;
    const hh = Number(explicitUtc[2]);
    const mm = Number(explicitUtc[3] ?? "0");
    return sign * (hh * 60 + mm);
  }
  try {
    const now = new Date();
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      timeZoneName: "shortOffset"
    }).formatToParts(now);
    const tzPart = parts.find((p) => p.type === "timeZoneName")?.value ?? "";
    const gmtMatch = /GMT([+-])(\d{1,2})(?::(\d{2}))?/i.exec(tzPart);
    if (gmtMatch) {
      const sign = gmtMatch[1] === "-" ? -1 : 1;
      return sign * (Number(gmtMatch[2]) * 60 + Number(gmtMatch[3] ?? "0"));
    }
  } catch {
    // Unknown timezone identifier -> fallback
  }
  return fallbackMinutes;
}

/**
 * Extracts or computes an ISO `retryAfter` timestamp from Claude CLI JSON & text output.
 */
export function parseClaudeRateLimitResetIso(params: {
  text: string;
  jsonEnvelope?: Record<string, unknown> | null;
  referenceNow?: Date;
  defaultFallbackMinutes?: number;
}): string {
  const refNow = params.referenceNow ?? new Date();
  const fallbackMin = Math.max(1, params.defaultFallbackMinutes ?? 60);
  const envObj = params.jsonEnvelope ?? null;

  // 1. Explicit structured field (`retryAfter`, `retry_after`, `resets_at`, `reset_at`, `retry_after_seconds`)
  if (envObj) {
    for (const key of [
      "retryAfter",
      "retry_after",
      "resets_at",
      "reset_at",
      "retry_after_seconds"
    ]) {
      const val = envObj[key];
      if (typeof val === "number" && Number.isFinite(val) && val > 0) {
        if (val < 1_000_000_000) {
          return new Date(refNow.getTime() + Math.round(val * 1000)).toISOString();
        }
        const epochMs = val < 1_000_000_000_000 ? val * 1000 : val;
        return new Date(epochMs).toISOString();
      }
      if (typeof val === "string" && val.trim()) {
        const asNum = Number(val.trim());
        if (Number.isFinite(asNum) && asNum > 0) {
          if (asNum < 1_000_000_000) {
            return new Date(refNow.getTime() + Math.round(asNum * 1000)).toISOString();
          }
          const epochMs = asNum < 1_000_000_000_000 ? asNum * 1000 : asNum;
          return new Date(epochMs).toISOString();
        }
        const parsedMs = Date.parse(val.trim());
        if (Number.isFinite(parsedMs)) {
          return new Date(parsedMs).toISOString();
        }
      }
    }
  }

  // 2. Explicit ISO-8601 timestamp in message text
  const isoMatch =
    /(?:resets?(?:\s+at)?|retry[\s_-]*after|until|mở\s+lại(?:\s+lúc)?)\s*:?\s*(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2}))/i.exec(
      params.text
    );
  if (isoMatch?.[1]) {
    const parsedIso = Date.parse(isoMatch[1]);
    if (Number.isFinite(parsedIso)) {
      return new Date(parsedIso).toISOString();
    }
  }

  // 3. Human wall-clock reset time, e.g. "resets 11:40pm (Asia/Bangkok)" or "resets at 14:30"
  const wallMatch =
    /(?:resets?(?:\s+at)?|mở\s+lại(?:\s+lúc)?)\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?(?:\s*\(([^)]+)\))?/i.exec(
      params.text
    );
  if (wallMatch) {
    let hour = Number(wallMatch[1]);
    const minute = Number(wallMatch[2] ?? "0");
    const ampm = (wallMatch[3] ?? "").toLowerCase();
    const tzName = wallMatch[4];

    if (
      Number.isFinite(hour) &&
      Number.isFinite(minute) &&
      minute >= 0 &&
      minute <= 59 &&
      ((ampm && hour >= 1 && hour <= 12) || (!ampm && hour >= 0 && hour <= 23))
    ) {
      if (ampm === "pm" && hour < 12) hour += 12;
      if (ampm === "am" && hour === 12) hour = 0;

      const offsetMin = resolveNamedTzOffsetMinutes(tzName, 420);
      const shiftedRef = new Date(refNow.getTime() + offsetMin * 60_000);
      let candidateUtcMs =
        Date.UTC(
          shiftedRef.getUTCFullYear(),
          shiftedRef.getUTCMonth(),
          shiftedRef.getUTCDate(),
          hour,
          minute,
          0,
          0
        ) -
        offsetMin * 60_000;

      if (candidateUtcMs < refNow.getTime() - 120_000) {
        candidateUtcMs += 24 * 3600_000;
      }
      return new Date(candidateUtcMs).toISOString();
    }
  }

  return new Date(refNow.getTime() + fallbackMin * 60_000).toISOString();
}

function tryParseLastClaudeJsonEnvelope(rawStdout: string): Record<string, unknown> | null {
  const trimmed = rawStdout.trim();
  if (!trimmed) return null;
  const candidates = [trimmed, ...trimmed.split(/\r?\n/).reverse()];
  for (const line of candidates) {
    const s = line.trim();
    if (!s.startsWith("{") || !s.endsWith("}")) continue;
    try {
      const parsed = JSON.parse(s) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Continue scanning lines
    }
  }
  return null;
}

export interface ClassifiedVpChayRunOutcome {
  exitCode: 0 | 1 | 2 | 75;
  reason: "OK" | "NOT_LOGGED_IN" | "RATE_LIMITED" | "EXEC_ERROR";
  retryAfter: string | null;
}

/**
 * Classifies `claude -p` exit code and output into:
 * - `0`: clean run
 * - `2`: missing CLI / not logged in (`/login`)
 * - `75`: Claude Max / API rate limit or usage limit (429), with computed `retryAfter` ISO timestamp
 * - `1`: other execution failure
 */
export function classifyVpChayRunOutcome(params: {
  rawExitCode: number;
  stdout: string;
  stderr?: string;
  referenceNow?: Date;
  defaultFallbackMinutes?: number;
}): ClassifiedVpChayRunOutcome {
  const stdout = params.stdout ?? "";
  const stderr = params.stderr ?? "";
  const combined = `${stdout}\n${stderr}`.trim();
  const envelope = tryParseLastClaudeJsonEnvelope(stdout);

  const envelopeResultText =
    envelope && typeof envelope.result === "string" ? envelope.result : "";
  const isEnvelopeError = Boolean(envelope && envelope.is_error === true);

  if (
    NOT_LOGGED_IN_RUN_REGEX.test(envelopeResultText) ||
    (params.rawExitCode !== 0 && NOT_LOGGED_IN_RUN_REGEX.test(combined))
  ) {
    return { exitCode: 2, reason: "NOT_LOGGED_IN", retryAfter: null };
  }

  const hasJsonRateLimitSignal = Boolean(
    envelope &&
      (envelope.api_error_status === 429 ||
        envelope.status === 429 ||
        (typeof envelope.api_error_type === "string" &&
          /rate[_ -]?limit|usage[_ -]?limit|limit_reached|429/i.test(envelope.api_error_type)) ||
        (typeof envelope.api_error === "string" &&
          /rate[_ -]?limit|usage[_ -]?limit|limit_reached/i.test(envelope.api_error)) ||
        (isEnvelopeError && RATE_LIMIT_TEXT_REGEX.test(envelopeResultText)))
  );

  const hasTextRateLimitSignal =
    (params.rawExitCode !== 0 || isEnvelopeError) && RATE_LIMIT_TEXT_REGEX.test(combined);

  if (hasJsonRateLimitSignal || hasTextRateLimitSignal) {
    const retryAfter = parseClaudeRateLimitResetIso({
      text: `${envelopeResultText}\n${combined}`,
      jsonEnvelope: envelope,
      referenceNow: params.referenceNow,
      defaultFallbackMinutes: params.defaultFallbackMinutes
    });
    return {
      exitCode: CLAUDE_RATE_LIMIT_EXIT_CODE,
      reason: "RATE_LIMITED",
      retryAfter
    };
  }

  if (params.rawExitCode === 0 && !isEnvelopeError) {
    return { exitCode: 0, reason: "OK", retryAfter: null };
  }

  return { exitCode: 1, reason: "EXEC_ERROR", retryAfter: null };
}

function getHourInUtcOffset(epochMs: number, utcOffsetMinutes: number): number {
  const shifted = new Date(epochMs + utcOffsetMinutes * 60_000);
  return shifted.getUTCHours();
}

export type VpChayRetryRunner = (params: {
  rootDir: string;
  dryRun: boolean;
  isRetry?: boolean;
}) => Promise<void>;

export function buildRunTang1RetrySpawnArgs(params: {
  rootDir: string;
  dryRun: boolean;
}): string[] {
  const scriptPath = path.resolve(params.rootDir, "scripts", "run-tang1.ps1");
  const psArgs = [
    "-NoProfile",
    "-WindowStyle",
    "Hidden",
    "-ExecutionPolicy",
    "Bypass",
    "-File",
    scriptPath,
    "-LaChayLai"
  ];
  if (params.dryRun) {
    psArgs.push("-DryRun");
  }
  return psArgs;
}

export function defaultSpawnRunTang1Background(params: {
  rootDir: string;
  dryRun: boolean;
}): Promise<void> {
  const psArgs = buildRunTang1RetrySpawnArgs(params);
  const child = spawn("powershell.exe", psArgs, {
    cwd: params.rootDir,
    detached: true,
    windowsHide: true,
    stdio: "ignore"
  });
  child.unref();
  return Promise.resolve();
}

export type RateLimitRetryDecision =
  | { action: "NONE" }
  | { action: "WAITING_UNTIL_RETRY_AFTER"; retryAt: string }
  | { action: "SKIPPED_AFTER_22H"; retryAfter: string }
  | { action: "RETRIED_ONCE"; retriedAt: string; retryAfter: string };

/**
 * Evaluates `workspace/.runs/last-vp-chay.json` inside the lightweight guard (0 Claude calls):
 * - If `exitCode === 75` and `retryAfter` is present and `retryAttempted !== true`:
 *   - If reset time (or `retryAfter + 5m`) falls at or after `22:00` in machine/UTC+7 timezone:
 *     marks skipped and waits for the next scheduled slot.
 *   - Otherwise, once `now >= retryAfter + 5 minutes`, marks `retryAttempted = true` FIRST,
 *     notifies Owner Inbox + Telegram, and triggers `run-tang1.ps1` **at most 1 time**.
 */
export async function evaluateAndTriggerVpChayRateLimitRetry(
  rootDir: string,
  brandRoot: string,
  opts?: {
    now?: Date;
    timezoneOffsetMinutes?: number;
    telegramApiBaseUrl?: string;
    retryRunner?: VpChayRetryRunner;
  }
): Promise<RateLimitRetryDecision> {
  const runsDir = path.resolve(rootDir, "workspace", ".runs");
  const lastRunPath = path.join(runsDir, "last-vp-chay.json");
  const lockPath = path.join(runsDir, "vp-chay.lock");

  let parsedLast: LastVpChayRun;
  try {
    const raw = await fs.readFile(lastRunPath, "utf8");
    parsedLast = LastVpChayRunSchema.parse(JSON.parse(raw.replace(/^\uFEFF/, "")));
  } catch {
    return { action: "NONE" };
  }

  if (
    parsedLast.exitCode !== CLAUDE_RATE_LIMIT_EXIT_CODE ||
    !parsedLast.retryAfter ||
    parsedLast.retryAttempted === true
  ) {
    return { action: "NONE" };
  }

  const resetMs = Date.parse(parsedLast.retryAfter);
  if (!Number.isFinite(resetMs)) {
    return { action: "NONE" };
  }

  // Respect active vp-chay.lock if a run is currently executing
  const lockStat = await fs.stat(lockPath).catch(() => null);
  const now = opts?.now ?? new Date();
  if (lockStat && now.getTime() - lockStat.mtimeMs <= VP_CHAY_LOCK_STALE_MS) {
    return { action: "NONE" };
  }

  const tzOffsetMin =
    opts?.timezoneOffsetMinutes !== undefined
      ? opts.timezoneOffsetMinutes
      : -now.getTimezoneOffset();

  const dueMs = resetMs + RATE_LIMIT_RETRY_BUFFER_MS;
  const resetLocalHour = getHourInUtcOffset(resetMs, tzOffsetMin);
  const dueLocalHour = getHourInUtcOffset(dueMs, tzOffsetMin);

  const globalCfg = await readGlobalConnections(rootDir);
  const telegram = new OptionalTelegramAdapter(globalCfg.telegram, {
    apiBaseUrl: opts?.telegramApiBaseUrl
  });

  if (resetLocalHour >= 22 || dueLocalHour >= 22) {
    const updated: LastVpChayRun = {
      ...parsedLast,
      retryAttempted: true,
      retriedAt: null,
      retrySkippedReason: "AFTER_22H_WAIT_NEXT_SLOT"
    };
    await fs.writeFile(lastRunPath, JSON.stringify(updated, null, 2) + "\n", "utf8");

    const esc = await enqueueOwnerEscalation(brandRoot, {
      type: "CLAUDE_QUOTA_LIMIT_REACHED",
      title: "Lượt /vp-chay chạm hạn mức 429 — giờ mở lại sau 22:00 nên chờ ca sáng",
      summary: `Giờ mở lại dự kiến (${parsedLast.retryAfter}) rơi vào sau 22:00. Hệ thống không tự chạy lại ban đêm và sẽ chờ lượt lịch kế tiếp.`,
      dedupeKey: `VP_CHAY_429_SKIP_22H:${parsedLast.startedAt}`
    });
    if (!esc.wasDeduplicated) {
      await telegram.notifyEscalationIfEnabled(esc).catch(() => undefined);
    }
    return { action: "SKIPPED_AFTER_22H", retryAfter: parsedLast.retryAfter };
  }

  if (now.getTime() < dueMs) {
    return {
      action: "WAITING_UNTIL_RETRY_AFTER",
      retryAt: new Date(dueMs).toISOString()
    };
  }

  // Persist retryAttempted = true BEFORE spawning so retry happens AT MOST 1 TIME
  const retriedAtIso = now.toISOString();
  const marked: LastVpChayRun = {
    ...parsedLast,
    retryAttempted: true,
    retriedAt: retriedAtIso,
    retrySkippedReason: null
  };
  await fs.writeFile(lastRunPath, JSON.stringify(marked, null, 2) + "\n", "utf8");

  const esc = await enqueueOwnerEscalation(brandRoot, {
    type: "CLAUDE_QUOTA_LIMIT_REACHED",
    title: "Bộ trực gác tự chạy lại /vp-chay (1 lần) sau khi mở lại hạn mức 429",
    summary: `Lượt chạy lúc ${parsedLast.startedAt} thoát mã 75 (hết hạn mức 429, mở lại lúc ${parsedLast.retryAfter}). Bộ trực gác đã kích hoạt chạy bù đúng 1 lần lúc ${retriedAtIso}.`,
    dedupeKey: `VP_CHAY_429_RETRY_ONCE:${parsedLast.startedAt}`
  });
  if (!esc.wasDeduplicated) {
    await telegram.notifyEscalationIfEnabled(esc).catch(() => undefined);
  }

  const runner = opts?.retryRunner ?? defaultSpawnRunTang1Background;
  await runner({ rootDir, dryRun: parsedLast.dryRun, isRetry: true });

  return {
    action: "RETRIED_ONCE",
    retriedAt: retriedAtIso,
    retryAfter: parsedLast.retryAfter
  };
}

/**
 * Scrubs Meta tokens (`EAA...`), Telegram bot tokens, API keys (`sk-...`), and `access_token=...`
 * BEFORE writing any `/vp-chay` log file to disk.
 */
export function redactVpChayLogSecrets(rawText: string): string {
  return rawText
    .replace(/EAA[A-Za-z0-9]{10,}/g, "EAA[REDACTED]")
    .replace(/\b\d{6,14}:[A-Za-z0-9_-]{12,}/g, "[TELEGRAM_TOKEN_REDACTED]")
    .replace(/\bsk-[A-Za-z0-9_-]{10,}/g, "sk-[REDACTED]")
    .replace(/access_token=[^&\s"']+/gi, "access_token=[REDACTED]");
}

/**
 * Retains only the newest `keepCount` (default 30) `vp-chay-*.log` files in `logsDir`.
 */
export async function pruneVpChayLogs(
  logsDir: string,
  keepCount = VP_CHAY_LOG_RETENTION_LIMIT
): Promise<{ keptCount: number; deletedCount: number }> {
  let entries: string[];
  try {
    entries = await fs.readdir(logsDir);
  } catch {
    return { keptCount: 0, deletedCount: 0 };
  }
  const logFiles = entries.filter((f) => /^vp-chay-.*\.log$/i.test(f));
  const withStats = await Promise.all(
    logFiles.map(async (name) => {
      const fullPath = path.join(logsDir, name);
      const st = await fs.stat(fullPath).catch(() => null);
      return { name, fullPath, mtimeMs: st?.mtimeMs ?? 0 };
    })
  );
  // Sort newest first (by filename timestamp descending, tie-breaker mtimeMs descending)
  withStats.sort((a, b) => b.name.localeCompare(a.name) || b.mtimeMs - a.mtimeMs);
  const toDelete = withStats.slice(Math.max(0, keepCount));
  await Promise.all(toDelete.map((f) => fs.rm(f.fullPath, { force: true }).catch(() => undefined)));
  return {
    keptCount: withStats.length - toDelete.length,
    deletedCount: toDelete.length
  };
}

/**
 * Sends a single concise Telegram alert to the Owner when `run-tang1.ps1` exits non-zero.
 * Strictly zero Claude CLI invocations.
 */
export async function notifyVpChayFailureIfTelegramConfigured(
  rootDir: string,
  params: {
    exitCode: number;
    logPath: string;
    retryAfter?: string | null;
    telegramApiBaseUrl?: string;
  }
): Promise<{ sent: boolean }> {
  if (params.exitCode === 0) {
    return { sent: false };
  }
  const globalCfg = await readGlobalConnections(rootDir);
  if (
    !globalCfg.telegram.enabled ||
    !globalCfg.telegram.botToken.trim() ||
    !globalCfg.telegram.ownerChatId.trim()
  ) {
    return { sent: false };
  }

  const reasonLabel =
    params.exitCode === 2
      ? "Thiếu claude.exe hoặc chưa đăng nhập (/login)"
      : params.exitCode === 3
        ? "Đang có phiên /vp-chay khác giữ khóa"
        : params.exitCode === CLAUDE_RATE_LIMIT_EXIT_CODE
          ? `Hết hạn mức gói Claude (429)${params.retryAfter ? ` — mở lại dự kiến ${params.retryAfter}` : ""}`
          : params.exitCode === 124
            ? "Quá thời gian chờ (-TimeoutMinutes)"
            : "Lỗi thực thi chuỗi";

  const safeLogPath = redactVpChayLogSecrets(params.logPath);
  const msg = `⚠️ [/vp-chay] Kết thúc với mã thoát ${params.exitCode} (${reasonLabel}). Kiểm tra log: ${safeLogPath}`;
  const telegram = new OptionalTelegramAdapter(globalCfg.telegram, {
    apiBaseUrl: params.telegramApiBaseUrl
  });
  const res = await telegram.sendPlainDigestIfEnabled(msg);
  return { sent: res.sent };
}
