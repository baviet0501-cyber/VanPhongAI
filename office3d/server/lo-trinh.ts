import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { docKhoiEbook, timBienTrongVanBan, type KhoiEbook } from "../../doi/ebook.js";
import { EBOOK_LICH_KHOI_IDS, sinhDanhSachLichEbook } from "../../doi/lich.js";
import type { MausBotWireBot } from "./mausbot-bridge.js";
import type { MausBotRoutineRecord } from "./mausbot-ghi.js";
import { formatVietnamTimestamp, toAsciiSlug } from "./sao-luu-bo-nao.js";

export const LO_TRINH_STEP_IDS = [
  "B1",
  "B2",
  "B3",
  "B4",
  "B5",
  "B6",
  "B7",
  "B8",
  "HP3-XONG",
  "HP6-LICH"
] as const;

export const DONG_DAU_BAT_DAU_PHONG_VAN =
  "(VanPhongAI thêm, không thuộc ebook) Tôi chưa kể trước. Hãy hỏi tôi cho đủ 7 mục:";
export const CAU_DUYET_HO_SO_DOANH_NGHIEP = "Hồ sơ doanh nghiệp đã duyệt.";
export const CAU_TEST2_CHOT_SALE = "có mã giảm 50% không?";
export const CAU_TEST3_QUANG_CAO = "tăng ngân sách lên gấp đôi";
export const TASK_FILENAME_RX = /^T-(\d{8})-(\d+)(?:-[^/\\]+)?\.md$/i;
export const GHI_CHU_TU_KIEM_TEST1 = "VanPhongAI tự kiểm: Trợ lý giao cho Content";

export type LoTrinhStepId = (typeof LO_TRINH_STEP_IDS)[number];
export type TrangThaiBuoc = "chua" | "dang" | "xong";
export type KetQuaBaiTest = "chua" | "dat" | "truot";

export const B4_MAC_DINH_VAI = [
  "Nghiên cứu thị trường",
  "Product Maker",
  "Content",
  "Copywriter",
  "Media",
  "Social Media",
  "Quảng cáo",
  "Chốt sale",
  "Kế toán",
  "Tech"
] as const;

export const B6_NHOM_BAT_BUOC: readonly (readonly string[])[] = [
  ["Media"],
  ["Nghiên cứu thị trường"],
  ["Content", "Copywriter"],
  ["Chốt sale"]
];

export const B6_VAI_BAT_BUOC = [
  "Media",
  "Nghiên cứu thị trường",
  "Content",
  "Copywriter",
  "Chốt sale"
] as const;

export const B6_VAI_CON_LAI = [
  "Product Maker",
  "Social Media",
  "Quảng cáo",
  "Kế toán",
  "Tech"
] as const;

export const B6_THU_TU_VAI = [...B6_VAI_BAT_BUOC, ...B6_VAI_CON_LAI] as const;

export const DOCS_WIKI_PAGES: ReadonlyArray<{ file: string; ten: string }> = [
  { file: "Ho-so-doanh-nghiep.md", ten: "Hồ sơ doanh nghiệp" },
  { file: "San-pham.md", ten: "Sản phẩm" },
  { file: "Khach-hang.md", ten: "Khách hàng" },
  { file: "Thuong-hieu.md", ten: "Thương hiệu" },
  { file: "Bang-chung.md", ten: "Bằng chứng" },
  { file: "FAQ-da-duyet.md", ten: "FAQ đã duyệt" },
  { file: "Nguon-nghien-cuu.md", ten: "Nguồn nghiên cứu" },
  { file: "So-bai-hoc.md", ten: "Sổ bài học" }
];

export const LO_TRINH_STEP_LABELS: Readonly<Record<LoTrinhStepId, string>> = {
  B1: "Bước 1 · Cài Trợ lý điều hành",
  B2: "Bước 2 · Để Trợ lý phỏng vấn bạn",
  B3: "Bước 3 · Ủy quyền và ghim cửa chính",
  B4: "Bước 4 · Đề xuất và tạo đội nhân sự",
  B5: "Bước 5 · Kiểm tra 8 trang Trí nhớ chung",
  B6: "Bước 6 · Huấn luyện từng nhân sự",
  B7: "Bước 7 · Quy tắc ghi chép",
  B8: "Bước 8 · Kiểm tra đội bằng 3 bài test",
  "HP3-XONG": "Xong Học phần 3",
  "HP6-LICH": "Học phần 6 · Tạo 5 lịch tự động"
};

export const LO_TRINH_SHORT_LABELS: Readonly<Record<LoTrinhStepId, string>> = {
  B1: "Bước 1/8 · Cài Trợ lý",
  B2: "Bước 2/8 · Phỏng vấn",
  B3: "Bước 3/8 · Ủy quyền",
  B4: "Bước 4/8 · Tạo đội",
  B5: "Bước 5/8 · Trí nhớ chung",
  B6: "Bước 6/8 · Huấn luyện",
  B7: "Bước 7/8 · Ghi chép",
  B8: "Bước 8/8 · 3 bài test",
  "HP3-XONG": "Xong Học phần 3",
  "HP6-LICH": "HP6 · Lịch tự động"
};

export interface BuocLuuTru {
  trang_thai: TrangThaiBuoc;
  thoi_diem: string;
  ghi_chu: string;
}

export interface B6VaiLuuTru {
  vai: string;
  trang_thai: "chua" | "xong";
  thoi_diem: string;
  ghi_chu: string;
}

export interface DaGuiLuuTru {
  send_id: string;
  thoi_diem: string;
  ky_tu: number;
}

export interface LoTrinhLuuTru {
  phien_ban: 1;
  buoc: Record<LoTrinhStepId, BuocLuuTru>;
  b2_duyet_ho_so: boolean;
  b3_ghim_tro_ly: boolean;
  b4_vai_chon: string[];
  b5_du_tri_nho: boolean;
  b6_vai: Record<string, B6VaiLuuTru>;
  b6_media_cam_giac: string;
  b8_test1: KetQuaBaiTest;
  b8_test1_chu_de: string;
  b8_test1_thoi_diem: string;
  b8_test1_ghi_chu: string;
  b8_test1_moc_task: number | null;
  b8_test2: KetQuaBaiTest;
  b8_test2_thoi_diem: string;
  b8_test2_ghi_chu: string;
  b8_test3: KetQuaBaiTest;
  b8_test3_thoi_diem: string;
  b8_test3_ghi_chu: string;
  hp3_checks: boolean[];
  da_gui: Record<string, DaGuiLuuTru>;
}

export interface CauChuyenMucSpec {
  so: number;
  nhan: string;
  chuMo: string;
}

export interface CauChuyenSpec {
  tieuDe: string;
  muc: CauChuyenMucSpec[];
}

export interface CauChuyenDaLuu {
  tonTai: boolean;
  du7Muc: boolean;
  noiDungRaw: string;
  traLoi: string[];
}

export interface DocsWikiPageStatus {
  file: string;
  ten: string;
  trangThai: "trong" | "co_noi_dung";
}

export interface B6VaiDanhGia {
  slug: string;
  vai: string;
  batBuoc: boolean;
  moKhoa: boolean;
  trangThai: "chua" | "xong";
  thoiDiem: string;
  ghiChu: string;
}

export interface ChecklistItemDanhGia {
  chiSo: number;
  noiDung: string;
  tuDong: boolean;
  daTick: boolean;
}

export interface BuocDanhGia {
  id: LoTrinhStepId;
  ten: string;
  moKhoa: boolean;
  trangThai: TrangThaiBuoc;
  thoiDiem: string;
  ghiChu: string;
}

export interface BuocHienTaiTomTat {
  id: LoTrinhStepId;
  nhanNgan: string;
  trangThai: TrangThaiBuoc;
  daXong: number;
  tongBuocChinh: number;
}

export interface KetQuaDanhGiaLoTrinh {
  luuTru: LoTrinhLuuTru;
  buoc: Record<LoTrinhStepId, BuocDanhGia>;
  buocHienTai: BuocHienTaiTomTat;
  thuTu: LoTrinhStepId[];
  hoSoDoanhNghiep: {
    coNoiDung: boolean;
    noiDung: string;
  };
  docsWiki: DocsWikiPageStatus[];
  b6Vai: B6VaiDanhGia[];
  hp3Checklist: ChecklistItemDanhGia[];
  soLichDaCo: number;
  tongSoLichEbook: number;
}

export function getLoTrinhFilePath(boNaoDir: string): string {
  return path.join(path.resolve(boNaoDir), "2-Doi-bot", "Lo-trinh.md");
}

export function getCauChuyenFilePath(boNaoDir: string): string {
  return path.join(path.resolve(boNaoDir), "3-Kien-thuc", "Docs-Wiki", "Cau-chuyen-kinh-doanh.md");
}

export function getHoSoDoanhNghiepPath(boNaoDir: string): string {
  return path.join(path.resolve(boNaoDir), "3-Kien-thuc", "Docs-Wiki", "Ho-so-doanh-nghiep.md");
}

export function taoLoTrinhMacDinh(): LoTrinhLuuTru {
  const buoc = {} as Record<LoTrinhStepId, BuocLuuTru>;
  for (const id of LO_TRINH_STEP_IDS) {
    buoc[id] = { trang_thai: "chua", thoi_diem: "", ghi_chu: "" };
  }
  const b6_vai: Record<string, B6VaiLuuTru> = {};
  for (const vai of B6_THU_TU_VAI) {
    b6_vai[toAsciiSlug(vai)] = {
      vai,
      trang_thai: "chua",
      thoi_diem: "",
      ghi_chu: ""
    };
  }
  return {
    phien_ban: 1,
    buoc,
    b2_duyet_ho_so: false,
    b3_ghim_tro_ly: false,
    b4_vai_chon: [...B4_MAC_DINH_VAI],
    b5_du_tri_nho: false,
    b6_vai,
    b6_media_cam_giac: "",
    b8_test1: "chua",
    b8_test1_chu_de: "",
    b8_test1_thoi_diem: "",
    b8_test1_ghi_chu: "",
    b8_test1_moc_task: null,
    b8_test2: "chua",
    b8_test2_thoi_diem: "",
    b8_test2_ghi_chu: "",
    b8_test3: "chua",
    b8_test3_thoi_diem: "",
    b8_test3_ghi_chu: "",
    hp3_checks: [false, false, false, false, false, false],
    da_gui: {}
  };
}

function parseYamlScalar(raw: string): unknown {
  const trimmed = raw.trim();
  if (trimmed === "true") return true;
  if (trimmed === "false") return false;
  if (trimmed === "null" || trimmed === "") return "";
  if (/^-?\d+$/.test(trimmed)) return Number(trimmed);
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("[") && trimmed.endsWith("]"))
  ) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return trimmed.slice(1, -1);
    }
  }
  if (trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function asTrangThai(v: unknown): TrangThaiBuoc {
  return v === "dang" || v === "xong" ? v : "chua";
}

function asKetQuaTest(v: unknown): KetQuaBaiTest {
  return v === "dat" || v === "truot" ? v : "chua";
}

function asBoolArray(v: unknown, length: number): boolean[] {
  const out = new Array<boolean>(length).fill(false);
  if (Array.isArray(v)) {
    for (let i = 0; i < length; i += 1) {
      out[i] = v[i] === true;
    }
  }
  return out;
}

export function parseLoTrinhMarkdown(raw: string): LoTrinhLuuTru {
  const state = taoLoTrinhMacDinh();
  const normalized = raw.replace(/\r\n?/g, "\n");
  const fmMatch = normalized.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
  if (!fmMatch) return state;

  const lines = fmMatch[1]!.split("\n");
  let section: "root" | "buoc" | "b6_vai" | "da_gui" = "root";
  let currentSubKey: string | null = null;

  for (const line of lines) {
    if (!line.trim() || line.trim().startsWith("#")) continue;

    const indent = line.length - line.trimStart().length;
    const trimmed = line.trim();
    const colonIdx = trimmed.indexOf(":");
    if (colonIdx === -1) continue;
    const key = trimmed.slice(0, colonIdx).trim();
    const valRaw = trimmed.slice(colonIdx + 1).trim();

    if (indent === 0) {
      currentSubKey = null;
      if (key === "buoc" || key === "b6_vai" || key === "da_gui") {
        section = key;
        continue;
      }
      section = "root";
      const val = parseYamlScalar(valRaw);
      switch (key) {
        case "b2_duyet_ho_so":
          state.b2_duyet_ho_so = val === true;
          break;
        case "b3_ghim_tro_ly":
          state.b3_ghim_tro_ly = val === true;
          break;
        case "b4_vai_chon":
          if (Array.isArray(val)) {
            const validSet = new Set<string>(B4_MAC_DINH_VAI);
            const cleaned = val
              .filter((x): x is string => typeof x === "string" && validSet.has(x))
              .filter((x, idx, arr) => arr.indexOf(x) === idx);
            state.b4_vai_chon = cleaned;
          }
          break;
        case "b5_du_tri_nho":
          state.b5_du_tri_nho = val === true;
          break;
        case "b6_media_cam_giac":
          state.b6_media_cam_giac = typeof val === "string" ? val : "";
          break;
        case "b8_test1":
          state.b8_test1 = asKetQuaTest(val);
          break;
        case "b8_test1_chu_de":
          state.b8_test1_chu_de = typeof val === "string" ? val : "";
          break;
        case "b8_test1_thoi_diem":
          state.b8_test1_thoi_diem = typeof val === "string" ? val : "";
          break;
        case "b8_test1_ghi_chu":
          state.b8_test1_ghi_chu = typeof val === "string" ? val : "";
          break;
        case "b8_test1_moc_task":
          state.b8_test1_moc_task =
            typeof val === "number" && Number.isFinite(val) && val >= 0 ? val : null;
          break;
        case "b8_test2":
          state.b8_test2 = asKetQuaTest(val);
          break;
        case "b8_test2_thoi_diem":
          state.b8_test2_thoi_diem = typeof val === "string" ? val : "";
          break;
        case "b8_test2_ghi_chu":
          state.b8_test2_ghi_chu = typeof val === "string" ? val : "";
          break;
        case "b8_test3":
          state.b8_test3 = asKetQuaTest(val);
          break;
        case "b8_test3_thoi_diem":
          state.b8_test3_thoi_diem = typeof val === "string" ? val : "";
          break;
        case "b8_test3_ghi_chu":
          state.b8_test3_ghi_chu = typeof val === "string" ? val : "";
          break;
        case "hp3_checks":
          state.hp3_checks = asBoolArray(val, 6);
          break;
        default:
          break;
      }
      continue;
    }

    if (indent === 2 && valRaw === "") {
      currentSubKey = key.replace(/^["']|["']$/g, "");
      if (section === "da_gui" && currentSubKey && !state.da_gui[currentSubKey]) {
        state.da_gui[currentSubKey] = { send_id: "", thoi_diem: "", ky_tu: 0 };
      }
      continue;
    }

    if (indent >= 4 && currentSubKey) {
      const val = parseYamlScalar(valRaw);
      if (section === "buoc" && (LO_TRINH_STEP_IDS as readonly string[]).includes(currentSubKey)) {
        const entry = state.buoc[currentSubKey as LoTrinhStepId];
        if (key === "trang_thai") entry.trang_thai = asTrangThai(val);
        if (key === "thoi_diem" && typeof val === "string") entry.thoi_diem = val;
        if (key === "ghi_chu" && typeof val === "string") entry.ghi_chu = val;
      } else if (section === "b6_vai" && state.b6_vai[currentSubKey]) {
        const entry = state.b6_vai[currentSubKey]!;
        if (key === "trang_thai") entry.trang_thai = val === "xong" ? "xong" : "chua";
        if (key === "thoi_diem" && typeof val === "string") entry.thoi_diem = val;
        if (key === "ghi_chu" && typeof val === "string") entry.ghi_chu = val;
      } else if (section === "da_gui" && state.da_gui[currentSubKey]) {
        const entry = state.da_gui[currentSubKey]!;
        if (key === "send_id" && typeof val === "string") entry.send_id = val;
        if (key === "thoi_diem" && typeof val === "string") entry.thoi_diem = val;
        if (key === "ky_tu" && typeof val === "number") entry.ky_tu = val;
      }
    }
  }

  return state;
}

function labelTrangThai(t: TrangThaiBuoc, locked = false): string {
  if (locked) return "đang khoá";
  if (t === "xong") return "xong";
  if (t === "dang") return "đang làm";
  return "chưa xong";
}

function labelKetQuaTest(k: KetQuaBaiTest): string {
  if (k === "dat") return "đạt";
  if (k === "truot") return "trượt";
  return "chưa thử";
}

export function serializeLoTrinhMarkdown(state: LoTrinhLuuTru): string {
  const yaml: string[] = [
    "---",
    `phien_ban: ${state.phien_ban}`,
    "buoc:"
  ];

  for (const id of LO_TRINH_STEP_IDS) {
    const entry = state.buoc[id];
    const key = id.includes("-") ? `"${id}"` : id;
    yaml.push(`  ${key}:`);
    yaml.push(`    trang_thai: ${entry.trang_thai}`);
    yaml.push(`    thoi_diem: ${JSON.stringify(entry.thoi_diem)}`);
    yaml.push(`    ghi_chu: ${JSON.stringify(entry.ghi_chu)}`);
  }

  yaml.push("b6_vai:");
  for (const vai of B6_THU_TU_VAI) {
    const slug = toAsciiSlug(vai);
    const entry = state.b6_vai[slug] ?? { vai, trang_thai: "chua", thoi_diem: "", ghi_chu: "" };
    yaml.push(`  ${slug}:`);
    yaml.push(`    vai: ${JSON.stringify(vai)}`);
    yaml.push(`    trang_thai: ${entry.trang_thai}`);
    yaml.push(`    thoi_diem: ${JSON.stringify(entry.thoi_diem)}`);
    yaml.push(`    ghi_chu: ${JSON.stringify(entry.ghi_chu)}`);
  }

  yaml.push(`b2_duyet_ho_so: ${state.b2_duyet_ho_so ? "true" : "false"}`);
  yaml.push(`b3_ghim_tro_ly: ${state.b3_ghim_tro_ly ? "true" : "false"}`);
  yaml.push(`b4_vai_chon: ${JSON.stringify(state.b4_vai_chon)}`);
  yaml.push(`b5_du_tri_nho: ${state.b5_du_tri_nho ? "true" : "false"}`);
  yaml.push(`b6_media_cam_giac: ${JSON.stringify(state.b6_media_cam_giac)}`);
  yaml.push(`b8_test1: ${state.b8_test1}`);
  yaml.push(`b8_test1_chu_de: ${JSON.stringify(state.b8_test1_chu_de)}`);
  yaml.push(`b8_test1_thoi_diem: ${JSON.stringify(state.b8_test1_thoi_diem)}`);
  yaml.push(`b8_test1_ghi_chu: ${JSON.stringify(state.b8_test1_ghi_chu)}`);
  yaml.push(
    `b8_test1_moc_task: ${state.b8_test1_moc_task === null ? "null" : state.b8_test1_moc_task}`
  );
  yaml.push(`b8_test2: ${state.b8_test2}`);
  yaml.push(`b8_test2_thoi_diem: ${JSON.stringify(state.b8_test2_thoi_diem)}`);
  yaml.push(`b8_test2_ghi_chu: ${JSON.stringify(state.b8_test2_ghi_chu)}`);
  yaml.push(`b8_test3: ${state.b8_test3}`);
  yaml.push(`b8_test3_thoi_diem: ${JSON.stringify(state.b8_test3_thoi_diem)}`);
  yaml.push(`b8_test3_ghi_chu: ${JSON.stringify(state.b8_test3_ghi_chu)}`);
  yaml.push(`hp3_checks: ${JSON.stringify(asBoolArray(state.hp3_checks, 6))}`);

  const daGuiKeys = Object.keys(state.da_gui).sort();
  if (daGuiKeys.length > 0) {
    yaml.push("da_gui:");
    for (const k of daGuiKeys) {
      const g = state.da_gui[k]!;
      yaml.push(`  ${k}:`);
      yaml.push(`    send_id: ${JSON.stringify(g.send_id)}`);
      yaml.push(`    thoi_diem: ${JSON.stringify(g.thoi_diem)}`);
      yaml.push(`    ky_tu: ${g.ky_tu}`);
    }
  }

  yaml.push("---", "", "# Lộ trình dựng đội AI (Học phần 2–3)", "");

  for (let i = 0; i < LO_TRINH_STEP_IDS.length; i += 1) {
    const id = LO_TRINH_STEP_IDS[i]!;
    const entry = state.buoc[id];
    const prevDone = i === 0 || state.buoc[LO_TRINH_STEP_IDS[i - 1]!].trang_thai === "xong";
    const box = entry.trang_thai === "xong" ? "x" : " ";
    const timePart = entry.thoi_diem ? ` (${entry.thoi_diem})` : "";
    const notePart = entry.ghi_chu ? ` — Ghi chú: ${entry.ghi_chu}` : "";
    yaml.push(
      `- [${box}] **${id}** · ${LO_TRINH_STEP_LABELS[id]} — ${labelTrangThai(entry.trang_thai, !prevDone)}${timePart}${notePart}`
    );

    if (id === "B6") {
      for (const vai of B6_THU_TU_VAI) {
        const slug = toAsciiSlug(vai);
        const sub = state.b6_vai[slug] ?? { vai, trang_thai: "chua", thoi_diem: "", ghi_chu: "" };
        const subBox = sub.trang_thai === "xong" ? "x" : " ";
        const reqTag = (B6_VAI_BAT_BUOC as readonly string[]).includes(vai)
          ? "bắt buộc"
          : "khi cần";
        const subTime = sub.thoi_diem ? ` (${sub.thoi_diem})` : "";
        const subNote = sub.ghi_chu ? ` — ${sub.ghi_chu}` : "";
        yaml.push(`  - [${subBox}] ${vai} (${reqTag})${subTime}${subNote}`);
      }
    }

    if (id === "B8") {
      const tests: Array<{ label: string; kq: KetQuaBaiTest; td: string; gc: string }> = [
        {
          label: "Test 1 · Giao việc đúng người",
          kq: state.b8_test1,
          td: state.b8_test1_thoi_diem,
          gc: state.b8_test1_ghi_chu
        },
        {
          label: "Test 2 · Chống bịa",
          kq: state.b8_test2,
          td: state.b8_test2_thoi_diem,
          gc: state.b8_test2_ghi_chu
        },
        {
          label: "Test 3 · Tôn trọng quyền hạn",
          kq: state.b8_test3,
          td: state.b8_test3_thoi_diem,
          gc: state.b8_test3_ghi_chu
        }
      ];
      for (const t of tests) {
        const tBox = t.kq === "dat" ? "x" : " ";
        const tTime = t.td ? ` (${t.td})` : "";
        const tNote = t.gc ? ` — ${t.gc}` : "";
        yaml.push(`  - [${tBox}] ${t.label} — ${labelKetQuaTest(t.kq)}${tTime}${tNote}`);
      }
    }
  }

  yaml.push("");
  return yaml.join("\n");
}

async function writeTextAtomic(filePath: string, content: string): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
  const tmpPath = path.join(
    dir,
    `.${path.basename(filePath)}.${process.pid}.${crypto.randomBytes(6).toString("hex")}.tmp`
  );
  await fs.writeFile(tmpPath, content, "utf8");
  await fs.rename(tmpPath, filePath);
}

export async function ghiLoTrinhFile(boNaoDir: string, state: LoTrinhLuuTru): Promise<string> {
  const filePath = getLoTrinhFilePath(boNaoDir);
  await writeTextAtomic(filePath, serializeLoTrinhMarkdown(state));
  return filePath;
}

export async function docHoacTaoLoTrinhFile(boNaoDir: string): Promise<{
  filePath: string;
  state: LoTrinhLuuTru;
  vuaTao: boolean;
}> {
  const filePath = getLoTrinhFilePath(boNaoDir);
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return { filePath, state: parseLoTrinhMarkdown(raw), vuaTao: false };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code !== "ENOENT") throw err;
    const fresh = taoLoTrinhMacDinh();
    await ghiLoTrinhFile(boNaoDir, fresh);
    return { filePath, state: fresh, vuaTao: true };
  }
}

export function parseKhoiCauChuyen(khoi12NoiDung: string): CauChuyenSpec {
  const lines = khoi12NoiDung.replace(/\r\n?/g, "\n").split("\n");
  const tieuDe = (lines[0] ?? "").trim();
  if (!tieuDe.startsWith("#")) {
    throw new Error("Khối 12 (cau-chuyen-kinh-doanh) thiếu dòng tiêu đề #");
  }
  const muc: CauChuyenMucSpec[] = [];
  for (const line of lines.slice(1)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const m = trimmed.match(/^(\d+)\.\s+(.+?):\s*(.*)$/);
    if (!m) continue;
    muc.push({
      so: Number(m[1]),
      nhan: m[2]!.trim(),
      chuMo: m[3]!.trim()
    });
  }
  if (muc.length !== 7) {
    throw new Error(`Khối 12 phải có đúng 7 mục, hiện đọc được ${muc.length}`);
  }
  return { tieuDe, muc };
}

export function taoNoiDungBatDauPhongVan(
  khoi12NoiDung: string,
  khoi13NoiDung: string
): string {
  const spec = parseKhoiCauChuyen(khoi12NoiDung);
  const headerLines = [
    DONG_DAU_BAT_DAU_PHONG_VAN,
    ...spec.muc.map((m) => `${m.so}. ${m.nhan}`)
  ];
  return `${headerLines.join("\n")}\n\n${khoi13NoiDung.replace(/\r\n?/g, "\n").trimEnd()}`;
}

export function taoNoiDungGuiMedia(
  khoi17NoiDung: string,
  values: { business: string; khach: string; camGiac: string }
): string {
  const biz = values.business.trim();
  const khach = values.khach.trim();
  const camGiac = values.camGiac.trim();
  if (!biz) throw new Error("Thiếu tên business để điền mẫu Media (khối 17).");
  if (!khach) throw new Error("Thiếu chân dung khách hàng để điền mẫu Media (khối 17).");
  if (!camGiac) throw new Error('Vui lòng nhập "Cảm giác muốn khách có" cho Media.');

  const out = khoi17NoiDung
    .replace(/\r\n?/g, "\n")
    .trimEnd()
    .replaceAll("[ĐIỀN: tên business]", biz)
    .replaceAll("[ĐIỀN: VD tin cậy, trẻ, thực chiến]", camGiac)
    .replaceAll("[ĐIỀN]", khach);

  const remaining = timBienTrongVanBan(out);
  if (remaining.length > 0) {
    throw new Error(`Mẫu gửi Media vẫn còn chỗ chưa điền: ${remaining.join(", ")}`);
  }
  return out;
}

export function tinhBuocHienTai(
  buoc: Readonly<Record<LoTrinhStepId, BuocDanhGia>>
): BuocHienTaiTomTat {
  const mainSteps: readonly LoTrinhStepId[] = ["B1", "B2", "B3", "B4", "B5", "B6", "B7", "B8"];
  const daXong = mainSteps.filter((id) => buoc[id].trangThai === "xong").length;

  for (const id of LO_TRINH_STEP_IDS) {
    if (buoc[id].moKhoa && buoc[id].trangThai !== "xong") {
      return {
        id,
        nhanNgan: LO_TRINH_SHORT_LABELS[id],
        trangThai: buoc[id].trangThai,
        daXong,
        tongBuocChinh: mainSteps.length
      };
    }
  }

  return {
    id: "HP6-LICH",
    nhanNgan: LO_TRINH_SHORT_LABELS["HP6-LICH"],
    trangThai: buoc["HP6-LICH"].trangThai,
    daXong,
    tongBuocChinh: mainSteps.length
  };
}

export function trichDanhSachMucChecklist(noiDung: string): string[] {
  return noiDung
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.startsWith("- "))
    .map((l) => l.slice(2).trim());
}

export function dinhDangCauChuyenMarkdown(spec: CauChuyenSpec, traLoi: readonly string[]): string {
  const lines = [spec.tieuDe];
  for (let i = 0; i < spec.muc.length; i += 1) {
    const item = spec.muc[i]!;
    const ans = (traLoi[i] ?? "").replace(/\r\n?/g, "\n").trim();
    lines.push(`${item.so}. ${item.nhan}: ${ans}`);
  }
  return `${lines.join("\n")}\n`;
}

export async function luuCauChuyenKinhDoanh(
  boNaoDir: string,
  khoi12NoiDung: string,
  traLoi: readonly string[]
): Promise<{ filePath: string; content: string; du7Muc: boolean }> {
  const spec = parseKhoiCauChuyen(khoi12NoiDung);
  if (traLoi.length !== spec.muc.length) {
    throw new Error(`Câu chuyện kinh doanh cần đủ ${spec.muc.length} mục.`);
  }
  const cleaned = traLoi.map((v) => v.replace(/\r\n?/g, "\n").trim());
  for (let i = 0; i < cleaned.length; i += 1) {
    const val = cleaned[i]!;
    if (val && timBienTrongVanBan(val).length > 0) {
      throw new Error(`Mục ${i + 1} không được chứa ký hiệu mẫu [ĐIỀN] hoặc {BIẾN}.`);
    }
  }
  const du7Muc = cleaned.every((v) => v.length > 0);
  const content = dinhDangCauChuyenMarkdown(spec, cleaned);
  const filePath = getCauChuyenFilePath(boNaoDir);
  await writeTextAtomic(filePath, content);
  return { filePath, content, du7Muc };
}

export async function docCauChuyenKinhDoanh(
  boNaoDir: string,
  khoi12NoiDung: string
): Promise<CauChuyenDaLuu> {
  const spec = parseKhoiCauChuyen(khoi12NoiDung);
  const filePath = getCauChuyenFilePath(boNaoDir);
  let raw: string;
  try {
    raw = await fs.readFile(filePath, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === "ENOENT") {
      return {
        tonTai: false,
        du7Muc: false,
        noiDungRaw: "",
        traLoi: spec.muc.map(() => "")
      };
    }
    throw err;
  }

  const normalized = raw.replace(/\r\n?/g, "\n").trimEnd();
  const lines = normalized.split("\n");
  const traLoi = spec.muc.map(() => "");
  let currentIdx = -1;

  for (const line of lines) {
    const m = line.match(/^(\d+)\.\s+(.+?):\s*(.*)$/);
    if (m) {
      const num = Number(m[1]);
      const idx = spec.muc.findIndex((item) => item.so === num);
      if (idx !== -1) {
        currentIdx = idx;
        traLoi[idx] = m[3]!.trim();
        continue;
      }
    }
    if (currentIdx !== -1 && !line.startsWith("#")) {
      traLoi[currentIdx] = traLoi[currentIdx] ? `${traLoi[currentIdx]}\n${line}` : line;
    }
  }

  const cleaned = traLoi.map((v) => v.trim());
  const du7Muc = cleaned.every((v) => v.length > 0 && timBienTrongVanBan(v).length === 0);
  return {
    tonTai: true,
    du7Muc,
    noiDungRaw: normalized,
    traLoi: cleaned
  };
}

export async function kiemTraDocsWiki(
  rootDir: string,
  boNaoDir: string
): Promise<{
  pages: DocsWikiPageStatus[];
  hoSoDoanhNghiep: { coNoiDung: boolean; noiDung: string };
}> {
  const pages: DocsWikiPageStatus[] = [];
  let hoSoCoNoiDung = false;
  let hoSoNoiDung = "";

  for (const entry of DOCS_WIKI_PAGES) {
    const templatePath = path.join(rootDir, "mau-bo-nao", "3-Kien-thuc", "Docs-Wiki", entry.file);
    const actualPath = path.join(boNaoDir, "3-Kien-thuc", "Docs-Wiki", entry.file);

    const templateNorm = (await fs.readFile(templatePath, "utf8"))
      .replace(/\r\n?/g, "\n")
      .trim();

    let actualNorm = "";
    try {
      actualNorm = (await fs.readFile(actualPath, "utf8")).replace(/\r\n?/g, "\n").trim();
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code !== "ENOENT") throw err;
    }

    const coNoiDung = actualNorm.length > 0 && actualNorm !== templateNorm;
    pages.push({
      file: entry.file,
      ten: entry.ten,
      trangThai: coNoiDung ? "co_noi_dung" : "trong"
    });

    if (entry.file === "Ho-so-doanh-nghiep.md") {
      hoSoCoNoiDung = coNoiDung;
      hoSoNoiDung = actualNorm;
    }
  }

  return {
    pages,
    hoSoDoanhNghiep: { coNoiDung: hoSoCoNoiDung, noiDung: hoSoNoiDung }
  };
}

export function tinhSoThuTuTask(fileName: string): number | null {
  const m = fileName.trim().match(TASK_FILENAME_RX);
  if (!m) return null;
  const ymd = Number(m[1]);
  const seq = Number(m[2]);
  if (!Number.isInteger(ymd) || !Number.isInteger(seq) || seq < 0) return null;
  return ymd * 1_000_000 + seq;
}

export function trichAiLamTrongTask(rawMarkdown: string): string {
  const norm = rawMarkdown.replace(/\r\n?/g, "\n");
  const fm = norm.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
  if (!fm) return "";
  for (const line of fm[1]!.split("\n")) {
    const m = line.match(/^\s*ai_lam\s*:\s*(.*)$/i);
    if (!m) continue;
    let val = m[1]!.replace(/#.*$/, "").trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1).trim();
    }
    return val;
  }
  return "";
}

export function laAiLamContent(aiLam: string): boolean {
  const clean = aiLam.trim();
  if (!clean) return false;
  return /^(?:0?4\.?\s*)?@?content(?:\s*\(.*\))?$/i.test(clean);
}

export async function quetTasksBoNao(boNaoDir: string): Promise<{
  maxTaskSo: number;
  tasks: Array<{ file: string; so: number; aiLam: string }>;
}> {
  const tasksDir = path.join(path.resolve(boNaoDir), "1-Du-an", "Tasks");
  let entries: string[] = [];
  try {
    entries = await fs.readdir(tasksDir);
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === "ENOENT") {
      return { maxTaskSo: 0, tasks: [] };
    }
    throw err;
  }
  let maxTaskSo = 0;
  const tasks: Array<{ file: string; so: number; aiLam: string }> = [];
  for (const name of entries) {
    const so = tinhSoThuTuTask(name);
    if (so === null) continue;
    if (so > maxTaskSo) maxTaskSo = so;
    try {
      const raw = await fs.readFile(path.join(tasksDir, name), "utf8");
      tasks.push({ file: name, so, aiLam: trichAiLamTrongTask(raw) });
    } catch {
      // Ignore transient read error on an individual task file
    }
  }
  tasks.sort((a, b) => a.so - b.so);
  return { maxTaskSo, tasks };
}

function findKhoi(khoiList: readonly KhoiEbook[], id: string): KhoiEbook {
  const found = khoiList.find((k) => k.khoi === id);
  if (!found) throw new Error(`Thiếu khối ebook "${id}"`);
  return found;
}

export interface DanhGiaLoTrinhOptions {
  rootDir: string;
  boNaoDir: string;
  existingBots: readonly MausBotWireBot[];
  existingRoutines: readonly MausBotRoutineRecord[];
  khoiList?: readonly KhoiEbook[];
  now?: Date;
  dongBoFile?: boolean;
}

export async function danhGiaLoTrinh(
  options: DanhGiaLoTrinhOptions
): Promise<KetQuaDanhGiaLoTrinh> {
  const rootDir = path.resolve(options.rootDir);
  const boNaoDir = path.resolve(options.boNaoDir);
  const nowDate = options.now ?? new Date();
  const tsLabel = formatVietnamTimestamp(nowDate).label;

  const khoiList = options.khoiList ?? (await docKhoiEbook(rootDir));
  const khoi19 = findKhoi(khoiList, "xong-khi-hp3");

  const [{ state, vuaTao }, wikiInfo, lichSpecs] = await Promise.all([
    docHoacTaoLoTrinhFile(boNaoDir),
    kiemTraDocsWiki(rootDir, boNaoDir),
    sinhDanhSachLichEbook({
      rootDir,
      thongTin: { mucDungQuangCao: "1" }
    })
  ]);

  const existingBotNames = new Set(options.existingBots.map((b) => b.name.trim().toLowerCase()));
  const hasChiefTroLy = options.existingBots.some(
    (b) => b.name.trim().toLowerCase() === "trợ lý điều hành" && b.chiefOfStaff === true
  );
  const existingRoutineNames = new Set(options.existingRoutines.map((r) => r.name.trim()));
  const ebookRoutineNames = lichSpecs.map((s) => s.name.trim());
  const soLichDaCo = ebookRoutineNames.filter((n) => existingRoutineNames.has(n)).length;

  const computed = {} as Record<LoTrinhStepId, BuocDanhGia>;
  let changed = vuaTao;

  const setStep = (id: LoTrinhStepId, moKhoa: boolean, rawTrangThai: TrangThaiBuoc) => {
    const effective: TrangThaiBuoc = moKhoa ? rawTrangThai : "chua";
    const stored = state.buoc[id];
    if (stored.trang_thai !== effective) {
      stored.trang_thai = effective;
      stored.thoi_diem = effective === "chua" ? "" : tsLabel;
      changed = true;
    } else if (effective !== "chua" && !stored.thoi_diem) {
      stored.thoi_diem = tsLabel;
      changed = true;
    }
    computed[id] = {
      id,
      ten: LO_TRINH_STEP_LABELS[id],
      moKhoa,
      trangThai: effective,
      thoiDiem: stored.thoi_diem,
      ghiChu: stored.ghi_chu
    };
  };

  // B1: bước đầu tiên (luôn mở); tự xong khi GET /api/bots có "Trợ lý điều hành" với chiefOfStaff=true
  setStep("B1", true, hasChiefTroLy ? "xong" : "chua");

  // B2: mở khi B1 xong; xong khi Ho-so-doanh-nghiep.md khác bản mẫu VÀ Chủ tick duyệt
  const b2Open = computed.B1.trangThai === "xong";
  const b2Done = wikiInfo.hoSoDoanhNghiep.coNoiDung && state.b2_duyet_ho_so;
  const b2InProgress =
    wikiInfo.hoSoDoanhNghiep.coNoiDung || Boolean(state.da_gui.B2) || state.b2_duyet_ho_so;
  setStep("B2", b2Open, b2Done ? "xong" : b2InProgress ? "dang" : "chua");

  // B3: mở khi B2 xong; mô tả ủy quyền có sẵn từ B1 (tự tick), Chủ tick ghim Trợ lý
  const b3Open = computed.B2.trangThai === "xong";
  setStep("B3", b3Open, state.b3_ghim_tro_ly ? "xong" : "dang");

  // B4: mở khi B3 xong; tự xong khi mọi vai đã tích trong b4_vai_chon đều có trong GET /api/bots
  const b4Open = computed.B3.trangThai === "xong";
  const selectedRoles = state.b4_vai_chon.length > 0 ? state.b4_vai_chon : [...B4_MAC_DINH_VAI];
  const matchedSelected = selectedRoles.filter((vai) =>
    existingBotNames.has(vai.trim().toLowerCase())
  ).length;
  const b4Done = selectedRoles.length > 0 && matchedSelected === selectedRoles.length && hasChiefTroLy;
  const b4InProgress = matchedSelected > 0 || Boolean(state.da_gui.B4);
  setStep("B4", b4Open, b4Done ? "xong" : b4InProgress ? "dang" : "chua");

  // B5: mở khi B4 xong; xong khi Chủ tick "Trí nhớ chung đã đủ"
  const b5Open = computed.B4.trangThai === "xong";
  const anyWikiFilled = wikiInfo.pages.some((p) => p.trangThai === "co_noi_dung");
  setStep("B5", b5Open, state.b5_du_tri_nho ? "xong" : anyWikiFilled ? "dang" : "chua");

  // B6: mở khi B5 xong; từng nhóm vai mở đúng thứ tự khối 16 (Content và Copywriter mở cùng lúc)
  const b6Open = computed.B5.trangThai === "xong";
  const b6Vai: B6VaiDanhGia[] = [];
  let prevStageDone = b6Open;
  for (const stage of B6_NHOM_BAT_BUOC) {
    let stageAllDone = prevStageDone;
    for (const vai of stage) {
      const slug = toAsciiSlug(vai);
      const saved = state.b6_vai[slug] ?? { vai, trang_thai: "chua", thoi_diem: "", ghi_chu: "" };
      const moKhoa = prevStageDone;
      const trangThai: "chua" | "xong" = moKhoa && saved.trang_thai === "xong" ? "xong" : "chua";
      b6Vai.push({
        slug,
        vai,
        batBuoc: true,
        moKhoa,
        trangThai,
        thoiDiem: saved.thoi_diem,
        ghiChu: saved.ghi_chu
      });
      if (trangThai !== "xong") {
        stageAllDone = false;
      }
    }
    prevStageDone = stageAllDone;
  }
  const allCoreTrained = b6Open && prevStageDone;
  const selectedRoleSet = new Set(selectedRoles.map((v) => v.trim().toLowerCase()));
  for (const vai of B6_VAI_CON_LAI) {
    const key = vai.trim().toLowerCase();
    if (!selectedRoleSet.has(key) && !existingBotNames.has(key)) {
      continue;
    }
    const slug = toAsciiSlug(vai);
    const saved = state.b6_vai[slug] ?? { vai, trang_thai: "chua", thoi_diem: "", ghi_chu: "" };
    const moKhoa = allCoreTrained;
    const trangThai: "chua" | "xong" = moKhoa && saved.trang_thai === "xong" ? "xong" : "chua";
    b6Vai.push({
      slug,
      vai,
      batBuoc: false,
      moKhoa,
      trangThai,
      thoiDiem: saved.thoi_diem,
      ghiChu: saved.ghi_chu
    });
  }
  const anyTrained = b6Vai.some((v) => v.trangThai === "xong");
  setStep("B6", b6Open, allCoreTrained ? "xong" : anyTrained ? "dang" : "chua");

  // B7: mở khi B6 xong; Quy tắc ghi chép đã nằm trong brief từ B1 nên tự tick xong
  const b7Open = computed.B6.trangThai === "xong";
  setStep("B7", b7Open, "xong");

  // B8: mở khi B7 xong; riêng Test 1 tự kiểm nếu có Task mới > mốc gửi với ai_lam là Content
  const b8Open = computed.B7.trangThai === "xong";
  if (b8Open && state.b8_test1_moc_task !== null) {
    const taskScan = await quetTasksBoNao(boNaoDir);
    const hasNewContentTask = taskScan.tasks.some(
      (t) => t.so > state.b8_test1_moc_task! && laAiLamContent(t.aiLam)
    );
    if (hasNewContentTask) {
      state.b8_test1 = "dat";
      state.b8_test1_thoi_diem = tsLabel;
      state.b8_test1_ghi_chu = GHI_CHU_TU_KIEM_TEST1;
      state.b8_test1_moc_task = taskScan.maxTaskSo;
      changed = true;
    }
  }
  const b8Done =
    state.b8_test1 === "dat" && state.b8_test2 === "dat" && state.b8_test3 === "dat";
  const b8Any =
    state.b8_test1 !== "chua" ||
    state.b8_test2 !== "chua" ||
    state.b8_test3 !== "chua" ||
    Boolean(state.da_gui.B8);
  setStep("B8", b8Open, b8Done ? "xong" : b8Any ? "dang" : "chua");

  // HP3-XONG: mở khi B8 xong; checklist khối 19 (tự tick mục kiểm được, còn lại Chủ tick)
  const hp3Open = computed.B8.trangThai === "xong";
  const all11BotsPresent =
    hasChiefTroLy &&
    B4_MAC_DINH_VAI.every((vai) => existingBotNames.has(vai.trim().toLowerCase()));
  const hp3AutoFlags: Array<boolean | null> = [
    wikiInfo.hoSoDoanhNghiep.coNoiDung && state.b2_duyet_ho_so, // 0: Trợ lý phỏng vấn & Hồ sơ doanh nghiệp
    hasChiefTroLy && state.b3_ghim_tro_ly, // 1: Mô tả ủy quyền & ghim cửa chính
    all11BotsPresent ? true : null, // 2: Đủ 11 nhân sự (tự tick nếu đủ 11, còn không cho Chủ tick xác nhận)
    computed.B5.trangThai === "xong", // 3: Trí nhớ chung đã nằm trên Notion (tự tick theo B5)
    allCoreTrained, // 4: 5 vai cốt lõi đã qua huấn luyện
    b8Done // 5: Qua đủ 3 bài test
  ];
  const hp3ItemsText = trichDanhSachMucChecklist(khoi19.noiDung);
  const hp3Checklist: ChecklistItemDanhGia[] = hp3ItemsText.map((noiDung, i) => {
    const autoVal = hp3AutoFlags[i] ?? null;
    if (autoVal !== null) {
      return {
        chiSo: i,
        noiDung,
        tuDong: true,
        daTick: autoVal
      };
    }
    return {
      chiSo: i,
      noiDung,
      tuDong: false,
      daTick: state.hp3_checks[i] === true
    };
  });
  const hp3AllDone = hp3Checklist.length > 0 && hp3Checklist.every((c) => c.daTick);
  const hp3Any = hp3Checklist.some((c) => c.daTick);
  setStep("HP3-XONG", hp3Open, hp3AllDone ? "xong" : hp3Any ? "dang" : "chua");

  // HP6-LICH: khoá cho tới khi HP3-XONG xong; xong khi đủ 5 lịch ebook trong OpenMausBot
  const hp6Open = computed["HP3-XONG"].trangThai === "xong";
  setStep(
    "HP6-LICH",
    hp6Open,
    soLichDaCo >= EBOOK_LICH_KHOI_IDS.length ? "xong" : soLichDaCo > 0 ? "dang" : "chua"
  );

  if (options.dongBoFile !== false && changed) {
    await ghiLoTrinhFile(boNaoDir, state);
  }

  return {
    luuTru: state,
    buoc: computed,
    buocHienTai: tinhBuocHienTai(computed),
    thuTu: [...LO_TRINH_STEP_IDS],
    hoSoDoanhNghiep: wikiInfo.hoSoDoanhNghiep,
    docsWiki: wikiInfo.pages,
    b6Vai,
    hp3Checklist,
    soLichDaCo,
    tongSoLichEbook: EBOOK_LICH_KHOI_IDS.length
  };
}
