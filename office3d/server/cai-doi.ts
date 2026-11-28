import type http from "node:http";
import {
  DEFAULT_GIO_DOC_SO_QUANG_CAO,
  DEFAULT_GIO_LAM_VIEC,
  DEFAULT_GIO_SOAT_DOI,
  type taoBodyTaoLich
} from "../../doi/lich.js";
import type { MausBotWireBot } from "./mausbot-bridge.js";
import type {
  BotMessagesSnapshot,
  MausBotModelOption,
  MausBotRoutineRecord,
  MausBotSendResult,
  TeamApplyResult
} from "./mausbot-ghi.js";
import { sendJson, type OfficeEventBus, type RouteHandler } from "./server.js";

export const PREVIEW_TTL_MS = 10 * 60_000;

export const SAMPLE_FORBIDDEN_BUSINESS = "Doanh Nghiệp Mẫu VanPhongAI";
export const SAMPLE_FORBIDDEN_VALUES: Readonly<Record<string, string>> = {
  business: "Doanh Nghiệp Mẫu VanPhongAI",
  sanPham: "Bộ sản phẩm mẫu dùng để chạy thử đội nhân sự AI",
  khach: "Chủ doanh nghiệp nhỏ muốn xây đội AI vận hành mỗi ngày (mẫu)",
  nganSachQuangCao: "500.000đ/ngày (mẫu)",
  mucDungQuangCao: "1.000.000đ (mẫu)"
};

export const INTERVIEW_PLACEHOLDERS = {
  business: "[ĐIỀN: tên business]",
  sanPham: "{SẢN PHẨM} = sản phẩm chính của bạn",
  khach: "{KHÁCH} = chân dung khách hàng mục tiêu trong 1 câu",
  nganSachQuangCao: "[ĐIỀN] — ngân sách tối đa mỗi đề xuất Ads (VD 500.000đ/ngày)",
  mucDungQuangCao: "[ĐIỀN] — VD tiêu hết 1.000.000đ mà chưa có đơn → tắt",
  gioLamViecBatDau: DEFAULT_GIO_LAM_VIEC.batDau,
  gioLamViecKetThuc: DEFAULT_GIO_LAM_VIEC.ketThuc,
  gioSoatDoi: DEFAULT_GIO_SOAT_DOI,
  gioDocSoQuangCao: DEFAULT_GIO_DOC_SO_QUANG_CAO
} as const;

export const CAI_DOI_GONE_BODY = {
  ok: false,
  error: "Trang Cài đội đã thay bằng Lộ trình",
  chuyenToi: "/lo-trinh.html"
} as const;

export interface CaiDoiWriterLike {
  teamApply(file: string, opts: { dryRun: boolean }): Promise<TeamApplyResult>;
  taoLich(input: ReturnType<typeof taoBodyTaoLich>): Promise<MausBotRoutineRecord>;
  docLich(): Promise<MausBotRoutineRecord[]>;
  docModel(): Promise<MausBotModelOption[]>;
  docBot(): Promise<MausBotWireBot[]>;
  docBotMoi(): Promise<MausBotWireBot[]>;
  docTinNhanBot?(botId: string, limit?: number): Promise<BotMessagesSnapshot>;
  guiTinChoBot?(
    botId: string,
    text: string,
    sendId: string,
    opts?: { dryRun?: boolean }
  ): Promise<MausBotSendResult>;
}

export interface CaiDoiHandlerOptions {
  rootDir: string;
  eventBus: OfficeEventBus;
  writer?: CaiDoiWriterLike;
  now?: () => Date;
  getCurrentBots?: () => MausBotWireBot[];
  botRetryAttempts?: number;
  botRetryDelayMs?: number;
}

/**
 * Checks browser-originated POST protection beyond server.ts's Host + x-vanphongai-token checks:
 * Origin must exactly match http://<Host>, X-VanPhongAI: 1 must be present, and Content-Type must be application/json.
 */
export function hasValidCaiDoiPostHeaders(req: http.IncomingMessage): boolean {
  const host = typeof req.headers.host === "string" ? req.headers.host.trim().toLowerCase() : "";
  const origin =
    typeof req.headers.origin === "string" ? req.headers.origin.trim().toLowerCase() : "";
  if (!host || !origin || origin !== `http://${host}`) {
    return false;
  }

  const vpHeader = req.headers["x-vanphongai"];
  if (typeof vpHeader !== "string" || vpHeader.trim() !== "1") {
    return false;
  }

  const contentType =
    typeof req.headers["content-type"] === "string"
      ? req.headers["content-type"].trim().toLowerCase()
      : "";
  if (!contentType.startsWith("application/json")) {
    return false;
  }

  return true;
}

/**
 * [S1] Đóng toàn bộ đường tắt /api/cai-doi/* (trả 410, không gọi gì vào OpenMausBot).
 */
export function createCaiDoiHandler(_options: CaiDoiHandlerOptions): RouteHandler {
  return (req, res, url) => {
    const method = (req.method ?? "GET").toUpperCase();
    const pathname = url.pathname;

    if (
      (method === "GET" && pathname === "/api/cai-doi/trang-thai") ||
      (method === "POST" &&
        (pathname === "/api/cai-doi/xem-truoc" || pathname === "/api/cai-doi/cai"))
    ) {
      sendJson(res, 410, CAI_DOI_GONE_BODY);
      return true;
    }

    return false;
  };
}
