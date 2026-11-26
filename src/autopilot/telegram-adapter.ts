import path from "node:path";
import {
  enqueueRemoteOwnerCommand,
  readOwnerInbox,
  resolveOwnerEscalation,
  saveOwnerInbox,
  type OwnerEscalationItem
} from "./owner-inbox.js";
import {
  executeEmergencyStopForBrand,
  updateAutonomyByOwner
} from "./brand-autonomy.js";

export type OwnerDomainExcludeHook = (
  rootDir: string,
  brandSlug: string,
  rawDomainOrUrl: string
) => Promise<{ removedCount?: number; excludedDomain: string }>;

let registeredCompetitorExcludeHook: OwnerDomainExcludeHook | null = null;
let registeredNewsSourceExcludeHook: OwnerDomainExcludeHook | null = null;

export function registerTelegramCompetitorExcludeHook(hook: OwnerDomainExcludeHook | null): void {
  registeredCompetitorExcludeHook = hook;
}

export function registerTelegramNewsSourceExcludeHook(hook: OwnerDomainExcludeHook | null): void {
  registeredNewsSourceExcludeHook = hook;
}

export interface TelegramConfig {
  enabled: boolean;
  botToken: string;
  ownerChatId: string;
}

interface TelegramUpdate {
  update_id: number;
  message?: {
    chat?: { id?: number | string };
    from?: { id?: number | string };
    text?: string;
  };
  callback_query?: {
    id: string;
    from?: { id?: number | string };
    message?: { chat?: { id?: number | string } };
    data?: string;
  };
}

export class OptionalTelegramAdapter {
  private readonly cfg: TelegramConfig;
  private readonly apiBaseUrl: string;

  constructor(cfg: TelegramConfig, opts?: { apiBaseUrl?: string }) {
    this.cfg = cfg;
    this.apiBaseUrl = opts?.apiBaseUrl ?? "https://api.telegram.org";
  }

  private get isActive(): boolean {
    return (
      this.cfg.enabled &&
      this.cfg.botToken.trim().length > 0 &&
      this.cfg.ownerChatId.trim().length > 0
    );
  }

  async notifyEscalationIfEnabled(
    escalation: OwnerEscalationItem
  ): Promise<{ sent: boolean; reason?: string }> {
    if (!this.isActive) {
      return { sent: false, reason: "TELEGRAM_DISABLED_STANDALONE_MODE" };
    }

    const url = `${this.apiBaseUrl}/bot${this.cfg.botToken}/sendMessage`;
    const text = [
      `🚨 [VanPhongAI 24/7 — Cần Owner Quyết Định]`,
      `Loại: ${escalation.type}`,
      `Tiêu đề: ${escalation.title}`,
      `Chi tiết: ${escalation.summary}`,
      `Mã: ${escalation.id}`
    ].join("\n");

    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: this.cfg.ownerChatId,
        text,
        reply_markup: {
          inline_keyboard: [
            [
              { text: "✅ Duyệt", callback_data: `approve:${escalation.id}` },
              { text: "❌ Từ chối", callback_data: `reject:${escalation.id}` }
            ]
          ]
        }
      })
    });

    if (!res.ok) {
      return { sent: false, reason: `HTTP_${res.status}` };
    }
    return { sent: true };
  }

  async sendPlainDigestIfEnabled(text: string): Promise<{ sent: boolean; reason?: string }> {
    if (!this.isActive) {
      return { sent: false, reason: "TELEGRAM_DISABLED_STANDALONE_MODE" };
    }
    const url = `${this.apiBaseUrl}/bot${this.cfg.botToken}/sendMessage`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: this.cfg.ownerChatId,
        text
      })
    });
    if (!res.ok) {
      return { sent: false, reason: `HTTP_${res.status}` };
    }
    return { sent: true };
  }

  async pollTelegramUpdatesOnce(brandRoot: string): Promise<{
    polled: boolean;
    commandsAdded: number;
    callbacksResolved: number;
    unauthorizedIgnoredCount: number;
  }> {
    if (!this.isActive) {
      return {
        polled: false,
        commandsAdded: 0,
        callbacksResolved: 0,
        unauthorizedIgnoredCount: 0
      };
    }

    const inbox = await readOwnerInbox(brandRoot);
    const offset = inbox.lastTelegramUpdateId > 0 ? inbox.lastTelegramUpdateId + 1 : 0;
    const url = `${this.apiBaseUrl}/bot${this.cfg.botToken}/getUpdates?offset=${offset}&timeout=0`;

    const res = await fetch(url, { method: "GET" });
    if (!res.ok) {
      throw new Error(`Telegram getUpdates HTTP ${res.status}`);
    }

    const payload = (await res.json()) as { ok?: boolean; result?: TelegramUpdate[] };
    const updates = payload.result ?? [];

    let maxUpdateId = inbox.lastTelegramUpdateId;
    let commandsAdded = 0;
    let callbacksResolved = 0;
    let unauthorizedIgnoredCount = 0;
    const authorizedId = String(this.cfg.ownerChatId).trim();

    for (const upd of updates) {
      if (upd.update_id > maxUpdateId) {
        maxUpdateId = upd.update_id;
      }

      if (upd.message?.text) {
        const senderChatId = String(upd.message.chat?.id ?? "").trim();
        const senderUserId = String(upd.message.from?.id ?? "").trim();
        if (senderChatId !== authorizedId && senderUserId !== authorizedId) {
          unauthorizedIgnoredCount++;
          continue;
        }
        const trimmedText = upd.message.text.trim();

        // Owner Autonomy & Emergency Slash Commands (/dung, /batdang, /batads)
        if (/^\/dung(?:\s|$)/i.test(trimmedText)) {
          const stopped = await executeEmergencyStopForBrand(brandRoot, "TELEGRAM_OWNER");
          await this.sendPlainDigestIfEnabled(
            `🛑 Đã thực thi DỪNG KHẨN CẤP (/dung): Đã tắt ${stopped.pausedCount} chiến dịch quảng cáo hệ thống và khóa cả 2 quyền tự động (autoPublish=false, autoAds=false).`
          ).catch(() => undefined);
          commandsAdded++;
          continue;
        }

        if (/^\/batdang(?:\s|$)/i.test(trimmedText)) {
          const parts = trimmedText.split(/\s+/);
          const requestedMax = parts[1] ? Number(parts[1]) : 3;
          const maxPostsPerDay =
            Number.isFinite(requestedMax) && requestedMax >= 1 && requestedMax <= 10
              ? Math.floor(requestedMax)
              : 3;
          await updateAutonomyByOwner(
            brandRoot,
            "TELEGRAM_OWNER",
            {
              autoPublish: { enabled: true, maxPostsPerDay }
            },
            `Bật autoPublish qua lệnh Telegram /batdang (maxPostsPerDay=${maxPostsPerDay})`
          );
          await this.sendPlainDigestIfEnabled(
            `✅ Đã bật quyền Tự đăng bài (autoPublish=true, tối đa ${maxPostsPerDay} bài/ngày).`
          ).catch(() => undefined);
          commandsAdded++;
          continue;
        }

        if (/^\/batads(?:\s|$)/i.test(trimmedText)) {
          const parts = trimmedText.split(/\s+/);
          const dailyCapVnd = Number((parts[1] ?? "").replace(/[.,_]/g, ""));
          const totalCapVnd = Number((parts[2] ?? "").replace(/[.,_]/g, ""));
          const endDate = (parts[3] ?? "").trim();
          const maxActive = parts[4] ? Math.max(1, Math.floor(Number(parts[4]))) : 3;
          const todayYmd = new Date().toISOString().slice(0, 10);

          if (
            !Number.isFinite(dailyCapVnd) ||
            dailyCapVnd <= 0 ||
            !Number.isFinite(totalCapVnd) ||
            totalCapVnd <= 0 ||
            !/^\d{4}-\d{2}-\d{2}$/.test(endDate)
          ) {
            await this.sendPlainDigestIfEnabled(
              "⚠️ Sai cú pháp /batads. Cú pháp đúng: /batads <trần_ngày_VND> <trần_tổng_VND> <YYYY-MM-DD>"
            ).catch(() => undefined);
            continue;
          }

          await updateAutonomyByOwner(
            brandRoot,
            "TELEGRAM_OWNER",
            {
              autoAds: {
                enabled: true,
                dailyCapVnd,
                totalCapVnd,
                startDate: todayYmd,
                endDate,
                maxActiveCampaigns: maxActive
              }
            },
            `Bật autoAds qua lệnh Telegram /batads (dailyCap=${dailyCapVnd}, totalCap=${totalCapVnd}, end=${endDate})`
          );
          await this.sendPlainDigestIfEnabled(
            `✅ Đã bật quyền Tự chạy Ads (trần ngày ${dailyCapVnd.toLocaleString("vi-VN")}đ, trần tổng ${totalCapVnd.toLocaleString("vi-VN")}đ, tới ngày ${endDate}).`
          ).catch(() => undefined);
          commandsAdded++;
          continue;
        }

        if (/^\/bodoithu(?:\s|$)/i.test(trimmedText)) {
          const targetArg = trimmedText.replace(/^\/bodoithu\s*/i, "").trim();
          if (!targetArg || !registeredCompetitorExcludeHook) {
            await this.sendPlainDigestIfEnabled(
              "⚠️ Cú pháp đúng: /bodoithu <ten-mien-doi-thu.vn>"
            ).catch(() => undefined);
            continue;
          }
          const brandSlug = path.basename(brandRoot);
          const rootDir = path.resolve(brandRoot, "..", "..", "..");
          try {
            const ex = await registeredCompetitorExcludeHook(rootDir, brandSlug, targetArg);
            await this.sendPlainDigestIfEnabled(
              `🚫 Đã gạch đối thủ "${ex.excludedDomain}" khỏi danh sách theo dõi (agent sẽ không bao giờ tự thêm lại).`
            ).catch(() => undefined);
            commandsAdded++;
          } catch (err) {
            await this.sendPlainDigestIfEnabled(
              `⚠️ Không thể gạch đối thủ: ${err instanceof Error ? err.message : String(err)}`
            ).catch(() => undefined);
          }
          continue;
        }

        if (/^\/bonguon(?:\s|$)/i.test(trimmedText)) {
          const targetArg = trimmedText.replace(/^\/bonguon\s*/i, "").trim();
          if (!targetArg || !registeredNewsSourceExcludeHook) {
            await this.sendPlainDigestIfEnabled(
              "⚠️ Cú pháp đúng: /bonguon <ten-mien-nguon-tin.vn>"
            ).catch(() => undefined);
            continue;
          }
          const brandSlug = path.basename(brandRoot);
          const rootDir = path.resolve(brandRoot, "..", "..", "..");
          try {
            const ex = await registeredNewsSourceExcludeHook(rootDir, brandSlug, targetArg);
            await this.sendPlainDigestIfEnabled(
              `🚫 Đã gạch nguồn tin "${ex.excludedDomain}" (agent tin-tuc sẽ không lấy tin từ nguồn này nữa).`
            ).catch(() => undefined);
            commandsAdded++;
          } catch (err) {
            await this.sendPlainDigestIfEnabled(
              `⚠️ Không thể gạch nguồn tin: ${err instanceof Error ? err.message : String(err)}`
            ).catch(() => undefined);
          }
          continue;
        }

        await enqueueRemoteOwnerCommand(brandRoot, trimmedText, "TELEGRAM");
        commandsAdded++;
      }

      if (upd.callback_query?.data) {
        const fromId = String(upd.callback_query.from?.id ?? "").trim();
        const chatId = String(upd.callback_query.message?.chat?.id ?? "").trim();
        if (fromId !== authorizedId && chatId !== authorizedId) {
          unauthorizedIgnoredCount++;
          continue;
        }

        const [action, escId] = upd.callback_query.data.split(":");
        if (escId && (action === "approve" || action === "reject")) {
          await resolveOwnerEscalation(
            brandRoot,
            escId,
            action === "approve" ? "APPROVED" : "REJECTED",
            "Resolved via Telegram inline button"
          );
          callbacksResolved++;

          // Best-effort callback acknowledgement
          await fetch(`${this.apiBaseUrl}/bot${this.cfg.botToken}/answerCallbackQuery`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ callback_query_id: upd.callback_query.id })
          }).catch(() => undefined);
        }
      }
    }

    const refreshed = await readOwnerInbox(brandRoot);
    refreshed.lastTelegramUpdateId = maxUpdateId;
    await saveOwnerInbox(brandRoot, refreshed);

    return {
      polled: true,
      commandsAdded,
      callbacksResolved,
      unauthorizedIgnoredCount
    };
  }
}
