import path from "node:path";
import { hasValidCaiDoiPostHeaders } from "./cai-doi.js";
import {
  detectLoaiDeXuat,
  readVanPhongConfig,
  type LoaiDeXuat,
  type MausBotOptionCardData,
  type MausBotWireBot,
  type MausBotWireBotWithMessages,
  type MausBotWireMessage
} from "./mausbot-bridge.js";
import {
  BOT_ID_RX,
  MAX_CARD_ANSWER_LENGTH,
  MAX_CHAT_TEXT_LENGTH,
  MausBotHttpError,
  MausBotWriter,
  assertTokenFileOutsideBoNao,
  isCardPending,
  taoSendIdNgauNhien,
  type BotMessagesSnapshot,
  type CardRespondBehavior,
  type MausBotSendResult,
  type TraLoiTheInput,
  type TraLoiTheResult
} from "./mausbot-ghi.js";
import { readJsonBody, sendJson, type OfficeEventBus, type RouteHandler } from "./server.js";

export interface ChatWriterLike {
  docBotMoi(): Promise<MausBotWireBot[]>;
  docTinNhanBot(botId: string, limit?: number): Promise<BotMessagesSnapshot>;
  docBotKemTinNhan?(limit?: number): Promise<MausBotWireBotWithMessages[]>;
  guiTinChoBot(
    botId: string,
    text: string,
    sendId: string,
    opts?: { dryRun?: boolean }
  ): Promise<MausBotSendResult>;
  traLoiThe?(input: TraLoiTheInput): Promise<TraLoiTheResult>;
}

export interface ChatHandlerOptions {
  rootDir: string;
  eventBus: OfficeEventBus;
  writer?: ChatWriterLike;
  getCurrentBots?: () => MausBotWireBot[];
}

export interface PendingCardSummary {
  botId: string;
  botName?: string;
  threadId: string;
  messageId: string;
  requestId: string;
  requestType: "permission" | "question";
  title: string;
  subtitle: string;
  tool?: string;
  options: string[];
  fixedOptions?: boolean;
  loaiDeXuat?: LoaiDeXuat;
}

export function sanitizeOptionCard(
  raw: MausBotOptionCardData | undefined | null
): MausBotOptionCardData | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const loaiDeXuat = detectLoaiDeXuat(raw);
  return {
    ...(typeof raw.title === "string" ? { title: raw.title } : {}),
    ...(typeof raw.subtitle === "string" ? { subtitle: raw.subtitle } : {}),
    ...(Array.isArray(raw.options)
      ? { options: raw.options.filter((x): x is string => typeof x === "string") }
      : {}),
    ...(raw.requestType === "permission" || raw.requestType === "question"
      ? { requestType: raw.requestType }
      : {}),
    ...(typeof raw.answered === "string" ? { answered: raw.answered } : {}),
    ...(typeof raw.answeredText === "string" ? { answeredText: raw.answeredText } : {}),
    ...(raw.dismissed === true ? { dismissed: true } : {}),
    ...(typeof raw.requestId === "string" ? { requestId: raw.requestId } : {}),
    ...(typeof raw.tool === "string" ? { tool: raw.tool } : {}),
    ...(typeof raw.held === "string" ? { held: raw.held } : {}),
    ...(raw.expired === true ? { expired: true } : {}),
    ...(raw.stopped === true ? { stopped: true } : {}),
    ...(raw.autoApplied === true ? { autoApplied: true } : {}),
    ...(raw.fixedOptions === true ? { fixedOptions: true } : {}),
    ...(loaiDeXuat ? { loaiDeXuat } : {})
  };
}

export function sanitizeWireMessage(raw: MausBotWireMessage): MausBotWireMessage {
  const card = sanitizeOptionCard(raw.card);
  const tool =
    raw.tool && typeof raw.tool === "object"
      ? {
          ...(typeof raw.tool.name === "string" ? { name: raw.tool.name } : {}),
          ...(typeof raw.tool.title === "string" ? { title: raw.tool.title } : {}),
          ...(typeof raw.tool.label === "string" ? { label: raw.tool.label } : {}),
          ...(typeof raw.tool.summary === "string" ? { summary: raw.tool.summary } : {})
        }
      : undefined;
  const attachments = Array.isArray(raw.attachments)
    ? raw.attachments
        .filter((a) => a && typeof a === "object")
        .map((a) => ({
          ...(typeof a.name === "string" ? { name: a.name } : {}),
          ...(typeof a.path === "string" ? { path: a.path } : {}),
          ...(typeof a.kind === "string" ? { kind: a.kind } : {})
        }))
    : undefined;

  return {
    id: String(raw.id ?? ""),
    role: String(raw.role ?? "bot"),
    kind: String(raw.kind ?? "text"),
    ...(typeof raw.text === "string" ? { text: raw.text } : {}),
    ...(typeof raw.at === "number" ? { at: raw.at } : {}),
    ...(typeof raw.senderName === "string" ? { senderName: raw.senderName } : {}),
    ...(tool && Object.keys(tool).length > 0 ? { tool } : {}),
    ...(card ? { card } : {}),
    ...(attachments && attachments.length > 0 ? { attachments } : {})
  };
}

export function extractPendingCards(
  botId: string,
  threadId: string,
  messages: readonly MausBotWireMessage[],
  botName?: string
): PendingCardSummary[] {
  const out: PendingCardSummary[] = [];
  for (const m of messages) {
    if (!m.card || !isCardPending(m.card)) continue;
    const reqId = m.card.requestId!.trim();
    const requestType: "permission" | "question" =
      m.card.requestType === "question" ? "question" : "permission";
    out.push({
      botId,
      ...(botName ? { botName } : {}),
      threadId,
      messageId: m.id,
      requestId: reqId,
      requestType,
      title: m.card.title || (requestType === "permission" ? "Approval needed" : "Câu hỏi"),
      subtitle: m.card.subtitle || "",
      ...(m.card.tool ? { tool: m.card.tool } : {}),
      options: Array.isArray(m.card.options) ? m.card.options : [],
      ...(m.card.fixedOptions === true ? { fixedOptions: true } : {}),
      ...(m.card.loaiDeXuat ? { loaiDeXuat: m.card.loaiDeXuat } : {})
    });
  }
  return out;
}

export function createChatHandler(options: ChatHandlerOptions): RouteHandler {
  const rootDir = path.resolve(options.rootDir);
  let dangGui = false;
  let dangTraLoi = false;

  const getWriter = async () => {
    const cfg = await readVanPhongConfig(rootDir);
    const writer: ChatWriterLike =
      options.writer ??
      new MausBotWriter({
        config: cfg,
        getBots: options.getCurrentBots
      });
    return { cfg, writer };
  };

  return async (req, res, url) => {
    const method = (req.method ?? "GET").toUpperCase();
    const pathname = url.pathname;

    if (!pathname.startsWith("/api/chat/") && !pathname.startsWith("/api/the/")) {
      return false;
    }

    if (method === "GET" && pathname === "/api/the/cho") {
      try {
        const { writer } = await getWriter();
        const botsWithMsgs =
          typeof writer.docBotKemTinNhan === "function"
            ? await writer.docBotKemTinNhan(40)
            : await Promise.all(
                (await writer.docBotMoi()).map(async (b) => {
                  try {
                    const snap = await writer.docTinNhanBot(b.id, 40);
                    return { ...snap.bot, threadId: snap.threadId, messages: snap.messages };
                  } catch {
                    return { ...b, messages: [] as MausBotWireMessage[] };
                  }
                })
              );

        const byBot: Record<string, PendingCardSummary[]> = {};
        const cards: PendingCardSummary[] = [];
        for (const bot of botsWithMsgs) {
          const msgs = Array.isArray(bot.messages) ? bot.messages.map(sanitizeWireMessage) : [];
          const pending = extractPendingCards(bot.id, bot.threadId, msgs, bot.name);
          if (pending.length > 0) {
            byBot[bot.id] = pending;
            cards.push(...pending);
          }
        }
        sendJson(res, 200, {
          ok: true,
          total: cards.length,
          byBot,
          cards
        });
      } catch (err) {
        sendJson(res, 200, {
          ok: true,
          total: 0,
          byBot: {},
          cards: [],
          loi: err instanceof Error ? err.message : "Chưa kết nối tới OpenMausBot."
        });
      }
      return true;
    }

    if (method === "POST" && pathname === "/api/the/tra-loi") {
      if (!hasValidCaiDoiPostHeaders(req)) {
        sendJson(res, 403, {
          ok: false,
          error: "Yêu cầu bị từ chối: thiếu Origin hợp lệ, X-VanPhongAI: 1 hoặc Content-Type JSON."
        });
        return true;
      }

      if (dangTraLoi) {
        sendJson(res, 409, {
          ok: false,
          error: "Đang xử lý câu trả lời thẻ khác. Vui lòng đợi xong."
        });
        return true;
      }

      let body: unknown;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        const msg =
          err instanceof Error && err.message === "BODY_TOO_LARGE"
            ? "Dữ liệu gửi lên quá lớn."
            : "JSON gửi lên không hợp lệ.";
        sendJson(res, 400, { ok: false, error: msg });
        return true;
      }

      const rec =
        body && typeof body === "object" && !Array.isArray(body)
          ? (body as Record<string, unknown>)
          : {};
      const botId = typeof rec.botId === "string" ? rec.botId.trim() : "";
      const threadId = typeof rec.threadId === "string" ? rec.threadId.trim() : undefined;
      const requestId = typeof rec.requestId === "string" ? rec.requestId.trim() : "";
      const behavior = typeof rec.behavior === "string" ? rec.behavior.trim() : "";
      const message = typeof rec.message === "string" ? rec.message.trim() : undefined;

      if (!botId || !BOT_ID_RX.test(botId)) {
        sendJson(res, 400, { ok: false, error: "Mã bot (botId) không hợp lệ." });
        return true;
      }
      if (!requestId) {
        sendJson(res, 400, { ok: false, error: "Thiếu mã thẻ (requestId)." });
        return true;
      }
      if (behavior !== "allow" && behavior !== "deny" && behavior !== "answer") {
        sendJson(res, 400, {
          ok: false,
          error: 'Giá trị behavior phải là "allow", "deny" hoặc "answer".'
        });
        return true;
      }
      if (behavior === "answer" && message && message.length > MAX_CARD_ANSWER_LENGTH) {
        sendJson(res, 400, {
          ok: false,
          error: `Câu trả lời thẻ vượt quá ${MAX_CARD_ANSWER_LENGTH} ký tự.`
        });
        return true;
      }

      dangTraLoi = true;
      try {
        const { cfg, writer } = await getWriter();
        if (typeof writer.traLoiThe !== "function") {
          sendJson(res, 500, { ok: false, error: "Writer không hỗ trợ trả lời thẻ." });
          return true;
        }
        if (!options.writer) {
          const tokenFile = cfg.mausbot.tokenFile?.trim();
          if (!tokenFile) {
            sendJson(res, 400, {
              ok: false,
              error: "Chưa cấu hình mausbot.tokenFile trong workspace/vanphongai.config.json."
            });
            return true;
          }
          assertTokenFileOutsideBoNao(tokenFile, cfg.boNao?.dir);
        }

        const result = await writer.traLoiThe({
          botId,
          ...(threadId ? { threadId } : {}),
          requestId,
          behavior: behavior as CardRespondBehavior,
          ...(behavior === "answer" && message ? { message } : {})
        });

        options.eventBus.emit("the_da_tra_loi", {
          botId: result.botId,
          threadId: result.threadId,
          requestId: result.requestId,
          behavior: result.behavior
        });

        sendJson(res, 200, result);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Không trả lời được thẻ.";
        const status =
          msg.startsWith("THE_DA_XU_LY") || msg.startsWith("THE_CAN_MO_MAUSBOT")
            ? 409
            : msg.startsWith("THE_KHONG_HO_TRO_ANSWER") || msg.startsWith("THE_THIEU_CAU_TRA_LOI")
              ? 400
              : msg.startsWith("THE_KHONG_TON_TAI") || msg.startsWith("KHONG_THAY_BOT")
                ? 404
                : err instanceof MausBotHttpError
                  ? err.status
                  : 500;
        sendJson(res, status, { ok: false, error: msg });
      } finally {
        dangTraLoi = false;
      }
      return true;
    }

    if (method === "GET" && pathname === "/api/chat/bot") {
      const botId = (url.searchParams.get("botId") ?? "").trim();
      if (!botId || !BOT_ID_RX.test(botId)) {
        sendJson(res, 400, { ok: false, error: "Thiếu hoặc sai mã bot (botId)." });
        return true;
      }
      const rawLimit = Number(url.searchParams.get("limit") ?? "80");
      const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(200, Math.floor(rawLimit))) : 80;

      try {
        const { writer } = await getWriter();
        const snap = await writer.docTinNhanBot(botId, limit);
        const cleanMessages = snap.messages.map(sanitizeWireMessage);
        const pendingCards = extractPendingCards(
          snap.bot.id,
          snap.threadId,
          cleanMessages,
          snap.bot.name
        );
        sendJson(res, 200, {
          ok: true,
          bot: {
            id: snap.bot.id,
            name: snap.bot.name,
            title: snap.bot.title ?? "",
            threadId: snap.threadId,
            activity: snap.bot.activity ?? null,
            busy: Boolean(snap.bot.busy),
            chiefOfStaff: Boolean(snap.bot.chiefOfStaff)
          },
          threadId: snap.threadId,
          messages: cleanMessages,
          pendingCards
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Không đọc được cuộc trò chuyện của bot.";
        const status = msg.startsWith("KHONG_THAY_BOT")
          ? 404
          : err instanceof MausBotHttpError
            ? err.status
            : 503;
        sendJson(res, status, { ok: false, error: msg });
      }
      return true;
    }

    if (method === "POST" && pathname === "/api/chat/gui") {
      if (!hasValidCaiDoiPostHeaders(req)) {
        sendJson(res, 403, {
          ok: false,
          error: "Yêu cầu bị từ chối: thiếu Origin hợp lệ, X-VanPhongAI: 1 hoặc Content-Type JSON."
        });
        return true;
      }

      if (dangGui) {
        sendJson(res, 409, {
          ok: false,
          error: "Đang gửi một tin nhắn khác. Vui lòng đợi xong."
        });
        return true;
      }

      let body: unknown;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        const msg =
          err instanceof Error && err.message === "BODY_TOO_LARGE"
            ? "Dữ liệu gửi lên quá lớn."
            : "JSON gửi lên không hợp lệ.";
        sendJson(res, 400, { ok: false, error: msg });
        return true;
      }

      const rec =
        body && typeof body === "object" && !Array.isArray(body)
          ? (body as Record<string, unknown>)
          : {};
      const botId = typeof rec.botId === "string" ? rec.botId.trim() : "";
      const text = typeof rec.text === "string" ? rec.text : "";

      if (!botId || !BOT_ID_RX.test(botId)) {
        sendJson(res, 400, { ok: false, error: "Mã bot không hợp lệ." });
        return true;
      }
      if (text.trim().length === 0) {
        sendJson(res, 400, { ok: false, error: "Nội dung tin nhắn không được để trống." });
        return true;
      }
      if (text.length > MAX_CHAT_TEXT_LENGTH) {
        sendJson(res, 400, {
          ok: false,
          error: `Tin nhắn vượt quá giới hạn ${MAX_CHAT_TEXT_LENGTH} ký tự (${text.length} ký tự).`
        });
        return true;
      }

      dangGui = true;
      try {
        const { cfg, writer } = await getWriter();
        if (!options.writer) {
          const tokenFile = cfg.mausbot.tokenFile?.trim();
          if (!tokenFile) {
            sendJson(res, 400, {
              ok: false,
              error: "Chưa cấu hình mausbot.tokenFile trong workspace/vanphongai.config.json."
            });
            return true;
          }
          assertTokenFileOutsideBoNao(tokenFile, cfg.boNao?.dir);
        }

        const sendId = taoSendIdNgauNhien("vp-chat");
        const sent = await writer.guiTinChoBot(botId, text, sendId);

        // Không ghi nội dung tin ra log/sự kiện — chỉ ghi số ký tự (Luật 2 / H2)
        options.eventBus.emit("chat_sent", {
          botId: sent.botId,
          sendId: sent.sendId,
          kyTu: sent.kyTu
        });

        sendJson(res, 200, {
          ok: true,
          botId: sent.botId,
          ...(sent.taskId ? { taskId: sent.taskId } : {}),
          sendId: sent.sendId,
          kyTu: sent.kyTu
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Không gửi được tin nhắn.";
        const status = msg.startsWith("KHONG_THAY_BOT")
          ? 404
          : err instanceof MausBotHttpError && err.status === 401
            ? 401
            : 500;
        sendJson(res, status, { ok: false, error: msg });
      } finally {
        dangGui = false;
      }
      return true;
    }

    return false;
  };
}
