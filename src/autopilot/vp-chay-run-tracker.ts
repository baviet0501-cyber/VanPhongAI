import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { OptionalTelegramAdapter } from "./telegram-adapter.js";
import { readGlobalConnections } from "../office-server/connections-manager.js";

export const VP_CHAY_LOG_RETENTION_LIMIT = 30;
export const VP_CHAY_LOCK_STALE_MS = 2 * 3600_000; // 2 hours

export const LastVpChayRunSchema = z.object({
  startedAt: z.string(),
  finishedAt: z.string(),
  exitCode: z.number().int(),
  dryRun: z.boolean(),
  logPath: z.string()
});

export type LastVpChayRun = z.infer<typeof LastVpChayRunSchema>;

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
