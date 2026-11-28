import path from "node:path";
import { fileURLToPath } from "node:url";
import { docKhoiEbook, timBienTrongVanBan, type KhoiEbook } from "./ebook.js";
import type { GioLamViec, ThongTinDoi } from "./sinh-file-doi.js";

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(MODULE_DIR, "..");

export const TIME_HHMM_RX = /^([01]\d|2[0-3]):[0-5]\d$/;
export const VIETNAM_TIME_ZONE = "Asia/Ho_Chi_Minh" as const;
export const ALL_WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const;

export const DEFAULT_GIO_LAM_VIEC: GioLamViec = {
  batDau: "08:00",
  ketThuc: "20:00"
};
export const DEFAULT_GIO_SOAT_DOI = "20:00";
export const DEFAULT_GIO_DOC_SO_QUANG_CAO = "09:00";

export const EBOOK_LICH_KHOI_IDS = [
  "lich-quet-tasks",
  "lich-nghien-cuu-0800",
  "lich-tong-ket-2100",
  "lich-soat-doi-chu-nhat",
  "lich-quang-cao-do-so"
] as const;

export type MausBotRoutineSchedule =
  | { type: "daily"; time: string; weekdays: number[] }
  | { type: "cron"; expression: string; timeZone: string };

export interface LichEbookSpec {
  readonly khoi: string;
  readonly name: string;
  readonly tenLich: string;
  readonly botVai: string;
  readonly khiNaoEbook: string;
  readonly moTaLich: string;
  readonly prompt: string;
  readonly schedule: MausBotRoutineSchedule;
  readonly enabled: boolean;
  readonly nguon: string;
}

export interface MausBotRoutineCreateBody {
  name: string;
  prompt: string;
  target: "bot";
  botId: string;
  runOn: "maus";
  enabled: boolean;
  schedule: MausBotRoutineSchedule;
}

export interface LichChoChuVietEntry {
  readonly vai: string;
  readonly tenLich: string;
  readonly thoiDiem: string;
  readonly trangThai: "chờ Chủ viết nội dung";
}

export const LICH_CHO_CHU_VIET: readonly LichChoChuVietEntry[] = [
  {
    vai: "Tech",
    tenLich: "Kiểm tra hệ thống buổi sáng",
    thoiDiem: "07:30 hằng ngày",
    trangThai: "chờ Chủ viết nội dung"
  },
  {
    vai: "Kế toán",
    tenLich: "Đối soát đơn hàng & doanh thu cuối ngày",
    thoiDiem: "22:00 hằng ngày",
    trangThai: "chờ Chủ viết nội dung"
  },
  {
    vai: "Nghiên cứu thị trường",
    tenLich: "Báo cáo đối thủ hằng tuần",
    thoiDiem: "Thứ Hai hằng tuần",
    trangThai: "chờ Chủ viết nội dung"
  },
  {
    vai: "Trợ lý điều hành",
    tenLich: "Tổng kết tuần",
    thoiDiem: "Chủ nhật hằng tuần",
    trangThai: "chờ Chủ viết nội dung"
  },
  {
    vai: "Social Media",
    tenLich: "Lập lịch đăng bài cả tuần",
    thoiDiem: "Chủ nhật hằng tuần",
    trangThai: "chờ Chủ viết nội dung"
  }
];

function parseHhmmToMinutes(raw: string, label: string): number {
  const cleaned = raw.trim();
  if (!TIME_HHMM_RX.test(cleaned)) {
    throw new Error(`${label} phải theo định dạng HH:MM (00:00–23:59), nhận được: "${raw}"`);
  }
  const [hh, mm] = cleaned.split(":").map(Number);
  return hh! * 60 + mm!;
}

function formatMinutesToHhmm(totalMinutes: number): string {
  const hh = Math.floor(totalMinutes / 60);
  const mm = totalMinutes % 60;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

/**
 * Computes every 3-hour trigger time within [batDau, ketThuc] (inclusive).
 * Example: 08:00–20:00 -> ["08:00", "11:00", "14:00", "17:00", "20:00"].
 */
export function tinhCacMocQuetTasks(gioLamViec: GioLamViec): string[] {
  const start = parseHhmmToMinutes(gioLamViec.batDau, "Giờ bắt đầu làm việc");
  const end = parseHhmmToMinutes(gioLamViec.ketThuc, "Giờ kết thúc làm việc");
  if (start > end) {
    throw new Error("Giờ bắt đầu làm việc không được muộn hơn giờ kết thúc.");
  }

  const slots: string[] = [];
  for (let m = start; m <= end; m += 180) {
    slots.push(formatMinutesToHhmm(m));
  }
  return slots;
}

function extractBotVaiFromDich(dich: string): string {
  const cleaned = dich.replace(/^lịch của\s+/i, "").trim();
  if (!cleaned) {
    throw new Error(`Không đọc được tên vai từ trường dich: "${dich}"`);
  }
  return cleaned;
}

function buildScheduleForKhoi(
  khoi: KhoiEbook,
  params: {
    gioLamViec: GioLamViec;
    gioSoatDoi: string;
    gioDocSoQuangCao: string;
    mucDungQuangCao: string;
  }
): {
  prompt: string;
  schedule: MausBotRoutineSchedule;
  moTaLich: string;
} {
  if (khoi.khoi === "lich-quet-tasks") {
    const slots = tinhCacMocQuetTasks(params.gioLamViec);
    const minute = Number(slots[0]!.split(":")[1]);
    const hours = slots.map((s) => Number(s.split(":")[0]));
    return {
      prompt: khoi.noiDung,
      schedule: {
        type: "cron",
        expression: `${minute} ${hours.join(",")} * * *`,
        timeZone: VIETNAM_TIME_ZONE
      },
      moTaLich: `Hằng ngày lúc ${slots.join(", ")} (giờ VN)`
    };
  }

  if (khoi.khoi === "lich-nghien-cuu-0800") {
    return {
      prompt: khoi.noiDung,
      schedule: {
        type: "daily",
        time: "08:00",
        weekdays: [...ALL_WEEKDAYS]
      },
      moTaLich: "08:00 hằng ngày (giờ VN)"
    };
  }

  if (khoi.khoi === "lich-tong-ket-2100") {
    return {
      prompt: khoi.noiDung,
      schedule: {
        type: "daily",
        time: "21:00",
        weekdays: [...ALL_WEEKDAYS]
      },
      moTaLich: "21:00 hằng ngày (giờ VN)"
    };
  }

  if (khoi.khoi === "lich-soat-doi-chu-nhat") {
    parseHhmmToMinutes(params.gioSoatDoi, "Giờ soát đội Chủ nhật");
    const time = params.gioSoatDoi.trim();
    return {
      prompt: khoi.noiDung,
      schedule: {
        type: "daily",
        time,
        weekdays: [0]
      },
      moTaLich: `${time} Chủ nhật hằng tuần (giờ VN)`
    };
  }

  if (khoi.khoi === "lich-quang-cao-do-so") {
    parseHhmmToMinutes(params.gioDocSoQuangCao, "Giờ đọc số Quảng cáo");
    const time = params.gioDocSoQuangCao.trim();
    const mucDung = params.mucDungQuangCao.trim();
    if (!mucDung) {
      throw new Error("Thiếu mức tiêu thử tối đa trước khi dừng (ô [ĐIỀN] của lịch Quảng cáo).");
    }
    const prompt = khoi.noiDung.replaceAll("[ĐIỀN]", mucDung);
    const remaining = timBienTrongVanBan(prompt);
    if (remaining.length > 0) {
      throw new Error(`Lịch Quảng cáo vẫn còn biến chưa thay: ${remaining.join(", ")}`);
    }
    return {
      prompt,
      schedule: {
        type: "daily",
        time,
        weekdays: [...ALL_WEEKDAYS]
      },
      moTaLich: `${time} hằng ngày (giờ VN)`
    };
  }

  throw new Error(`Không hỗ trợ sinh lịch cho khối không xác định: ${khoi.khoi}`);
}

export async function sinhDanhSachLichEbook(options: {
  rootDir?: string;
  thongTin: Pick<
    ThongTinDoi,
    "mucDungQuangCao" | "gioLamViec" | "gioSoatDoi" | "gioDocSoQuangCao" | "lichBatNgay"
  >;
}): Promise<LichEbookSpec[]> {
  const rootDir = path.resolve(options.rootDir ?? REPO_ROOT);
  const khoiList = await docKhoiEbook(rootDir);
  const byId = new Map(khoiList.map((k) => [k.khoi, k]));

  const gioLamViec = options.thongTin.gioLamViec ?? DEFAULT_GIO_LAM_VIEC;
  const gioSoatDoi = options.thongTin.gioSoatDoi?.trim() || DEFAULT_GIO_SOAT_DOI;
  const gioDocSoQuangCao =
    options.thongTin.gioDocSoQuangCao?.trim() || DEFAULT_GIO_DOC_SO_QUANG_CAO;
  const mucDungQuangCao = options.thongTin.mucDungQuangCao?.trim() ?? "";

  const result: LichEbookSpec[] = [];

  for (const khoiId of EBOOK_LICH_KHOI_IDS) {
    const khoi = byId.get(khoiId);
    if (!khoi) {
      throw new Error(`Thiếu file khối lịch "${khoiId}" trong ebook/khoi/`);
    }
    if (!khoi.tenLich) {
      throw new Error(`Khối lịch ${khoi.file} thiếu trường ten_lich`);
    }
    const botVai = extractBotVaiFromDich(khoi.dich);
    const built = buildScheduleForKhoi(khoi, {
      gioLamViec,
      gioSoatDoi,
      gioDocSoQuangCao,
      mucDungQuangCao
    });

    result.push({
      khoi: khoi.khoi,
      name: `VanPhongAI · ${khoi.tenLich}`,
      tenLich: khoi.tenLich,
      botVai,
      khiNaoEbook: khoi.khiNao ?? "",
      moTaLich: built.moTaLich,
      prompt: built.prompt,
      schedule: built.schedule,
      // Mặc định ĐANG TẮT theo Học phần 6 trang 45; chỉ bật khi Chủ tích ô "Bật ngay"
      enabled: options.thongTin.lichBatNgay?.[khoi.khoi] === true,
      nguon: khoi.nguon
    });
  }

  return result;
}

export function taoBodyTaoLich(spec: LichEbookSpec, botId: string): MausBotRoutineCreateBody {
  const cleanBotId = botId.trim();
  if (!cleanBotId) {
    throw new Error(`Thiếu botId cho lịch "${spec.name}"`);
  }
  return {
    name: spec.name,
    prompt: spec.prompt,
    target: "bot",
    botId: cleanBotId,
    runOn: "maus",
    enabled: spec.enabled,
    schedule: spec.schedule
  };
}
