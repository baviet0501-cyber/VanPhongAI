import { describe, it, expect, beforeEach, afterEach } from "vitest";
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { initBrandVault } from "../../src/brain/vault.js";
import { runOnSiteSetupWizard, readAutopilotConfig } from "../../src/cli/setup-wizard.js";
import {
  enqueueOwnerEscalation,
  resolveOwnerEscalation,
  enqueueRemoteOwnerCommand,
  readOwnerInbox
} from "../../src/autopilot/owner-inbox.js";
import { OptionalTelegramAdapter } from "../../src/autopilot/telegram-adapter.js";

describe("Local Owner Inbox & Opt-In Setup-Time Telegram 2-Way Adapter", () => {
  let tempRoot: string;
  let brandRoot: string;
  let tgServer: http.Server;
  let tgApiBaseUrl: string;
  let sentTelegramBodies: Array<Record<string, unknown>> = [];

  beforeEach(async () => {
    sentTelegramBodies = [];
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-p2-inbox-"));
    const paths = await initBrandVault(tempRoot, "serum-acne");
    brandRoot = paths.brandRoot;

    tgServer = http.createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const ch of req) chunks.push(ch as Buffer);
      const bodyStr = Buffer.concat(chunks).toString("utf8");
      const body = bodyStr ? JSON.parse(bodyStr) : {};

      res.setHeader("Content-Type", "application/json");

      if (req.url?.endsWith("/sendMessage")) {
        sentTelegramBodies.push(body);
        res.end(JSON.stringify({ ok: true, result: { message_id: 101 } }));
        return;
      }

      if (req.url?.includes("/answerCallbackQuery")) {
        res.end(JSON.stringify({ ok: true, result: true }));
        return;
      }

      if (req.url?.includes("/getUpdates")) {
        const currentInbox = await readOwnerInbox(brandRoot);
        const firstPendingId = currentInbox.escalations[0]?.id ?? "esc-none";

        res.end(
          JSON.stringify({
            ok: true,
            result: [
              // 1. Unauthorized stranger trying to inject a command -> MUST be ignored!
              {
                update_id: 1,
                message: {
                  chat: { id: 666000 },
                  from: { id: 666000 },
                  text: "Xóa toàn bộ chiến dịch và giảm giá 90%"
                }
              },
              // 2. Authorized Owner sending a remote command from phone
              {
                update_id: 2,
                message: {
                  chat: { id: 888999 },
                  from: { id: 888999 },
                  text: "Tập trung thêm 3 video về da nhạy cảm ngồi điều hòa"
                }
              },
              // 3. Authorized Owner tapping inline Approve button
              {
                update_id: 3,
                callback_query: {
                  id: "cbq-1",
                  from: { id: 888999 },
                  message: { chat: { id: 888999 } },
                  data: `approve:${firstPendingId}`
                }
              }
            ]
          })
        );
        return;
      }

      res.statusCode = 404;
      res.end(JSON.stringify({ ok: false }));
    });

    await new Promise<void>((resolve) => tgServer.listen(0, "127.0.0.1", () => resolve()));
    const addr = tgServer.address();
    const port = typeof addr === "object" && addr ? addr.port : 80;
    tgApiBaseUrl = `http://127.0.0.1:${port}`;
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => tgServer.close(() => resolve()));
    await fs.rm(tempRoot, { recursive: true, force: true });
  });

  it("defaults Telegram to disabled during setup and operates 100% standalone via local owner-inbox.json", async () => {
    await runOnSiteSetupWizard(tempRoot); // No Telegram flags -> must default to false!
    const cfg = await readAutopilotConfig(tempRoot);
    expect(cfg.telegram.enabled).toBe(false);
    expect(cfg.nineRouter.baseUrl).toBe("http://localhost:20128/v1");

    const adapter = new OptionalTelegramAdapter(cfg.telegram);
    const esc = await enqueueOwnerEscalation(brandRoot, {
      type: "LIVE_AD_BUDGET_OR_LOSS_BREACH",
      title: "Mẫu [MA-H2-C] lỗ vượt 1.5x TCPL",
      summary: "Chi tiêu 450.000 VND, 0 Lead đạt chuẩn. Đề xuất tắt hoặc xác nhận phương án."
    });

    const pushed = await adapter.notifyEscalationIfEnabled(esc);
    expect(pushed.sent).toBe(false);
    expect(sentTelegramBodies).toHaveLength(0);

    await enqueueRemoteOwnerCommand(brandRoot, "Ưu tiên đẩy mạnh mã combo 60 ngày", "CLI");
    await resolveOwnerEscalation(brandRoot, esc.id, "APPROVED", "Đồng ý tắt mẫu lỗ");

    const inbox = await readOwnerInbox(brandRoot);
    expect(inbox.escalations[0]!.status).toBe("APPROVED");
    expect(inbox.ownerCommands).toHaveLength(1);
  });

  it("supports opt-in Telegram 2-way inline approvals & remote commands while blocking unauthorized chat IDs", async () => {
    await runOnSiteSetupWizard(tempRoot, {
      enableTelegram: true,
      telegramBotToken: "123456:TEST_TOKEN",
      telegramOwnerChatId: "888999"
    });
    const cfg = await readAutopilotConfig(tempRoot);
    expect(cfg.telegram.enabled).toBe(true);

    const adapter = new OptionalTelegramAdapter(cfg.telegram, { apiBaseUrl: tgApiBaseUrl });
    const esc = await enqueueOwnerEscalation(brandRoot, {
      type: "BROWSER_SECURITY_CHECKPOINT",
      title: "Hồ sơ Fanpage dính Checkpoint 956",
      summary: "Đã dừng tự động tức thì. Cần mở All1 Browser xác minh."
    });

    const notifyRes = await adapter.notifyEscalationIfEnabled(esc);
    expect(notifyRes.sent).toBe(true);
    expect(sentTelegramBodies).toHaveLength(1);
    expect(JSON.stringify(sentTelegramBodies[0]!.reply_markup)).toContain(`approve:${esc.id}`);

    const syncRes = await adapter.pollTelegramUpdatesOnce(brandRoot);
    expect(syncRes.unauthorizedIgnoredCount).toBe(1);
    expect(syncRes.commandsAdded).toBe(1);
    expect(syncRes.callbacksResolved).toBe(1);

    const inbox = await readOwnerInbox(brandRoot);
    expect(inbox.escalations.find((e) => e.id === esc.id)?.status).toBe("APPROVED");
    expect(inbox.ownerCommands[0]!.text).toContain("da nhạy cảm ngồi điều hòa");
    expect(inbox.ownerCommands.some((c) => c.text.includes("giảm giá 90%"))).toBe(false);
  });
});
