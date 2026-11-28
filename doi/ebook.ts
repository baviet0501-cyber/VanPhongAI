import fs from "node:fs/promises";
import path from "node:path";

export interface HoSoNhanSu {
  readonly so: number;
  readonly phong: string;
  readonly vai: string;
  readonly nguon: string;
  readonly file: string;
  readonly soul: string;
  readonly kyNang: string;
  readonly tieuChi: string;
  readonly lichNac: string;
}

export interface EbookQua01 {
  readonly cachDung: string;
  readonly luatChung: string;
  readonly hoSo: readonly HoSoNhanSu[];
}

export interface KhoiEbook {
  readonly file: string;
  readonly khoi: string;
  readonly dich: string;
  readonly tenLich?: string;
  readonly khiNao?: string;
  readonly nguon: string;
  readonly noiDung: string;
}

export type MausBotApprovalLevel = "ask" | "edits" | "auto";

const EBOOK_REL_DIR = path.join("ebook", "qua-01");
const EBOOK_KHOI_REL_DIR = path.join("ebook", "khoi");
const REQUIRED_HEADINGS = [
  "## SOUL",
  "## KỸ NĂNG",
  "## TIÊU CHÍ TỰ CHẤM",
  "## LỊCH & NẤC QUYỀN"
] as const;

function normalizeLf(raw: string): string {
  return raw.replace(/\r\n?/g, "\n");
}

function unquoteScalar(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length >= 2) {
    const first = trimmed[0];
    const last = trimmed[trimmed.length - 1];
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      return trimmed.slice(1, -1);
    }
  }
  return trimmed;
}

function parseFrontmatter(content: string, fileName: string): {
  fields: Record<string, string>;
  body: string;
} {
  const normalized = normalizeLf(content);
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) {
    throw new Error(`Hồ sơ ${fileName} thiếu khối frontmatter ---`);
  }
  const fields: Record<string, string> = {};
  for (const line of match[1]!.split("\n")) {
    const kv = line.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
    if (!kv) continue;
    fields[kv[1]!] = unquoteScalar(kv[2]!);
  }
  return { fields, body: match[2]! };
}

function extractSections(body: string, fileName: string): Record<(typeof REQUIRED_HEADINGS)[number], string> {
  const lines = body.split("\n");
  const buckets = new Map<string, string[]>();
  let currentHeading: string | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if ((REQUIRED_HEADINGS as readonly string[]).includes(trimmed)) {
      if (buckets.has(trimmed)) {
        throw new Error(`Hồ sơ ${fileName} lặp lại mục ${trimmed}`);
      }
      currentHeading = trimmed;
      buckets.set(trimmed, []);
      continue;
    }
    if (currentHeading !== null) {
      buckets.get(currentHeading)!.push(line);
    }
  }

  const out = {} as Record<(typeof REQUIRED_HEADINGS)[number], string>;
  for (const heading of REQUIRED_HEADINGS) {
    const collected = buckets.get(heading);
    if (!collected) {
      throw new Error(`Hồ sơ ${fileName} thiếu mục ${heading}`);
    }
    const text = collected.join("\n").trim();
    if (!text) {
      throw new Error(`Hồ sơ ${fileName} có mục ${heading} rỗng`);
    }
    out[heading] = text;
  }
  return out;
}

export function timBienTrongVanBan(text: string): string[] {
  const matches = text.match(/\{[^}\n]+\}|\[ĐIỀN(?:[^\]]*)\]/g);
  return matches ? [...matches] : [];
}

export function trichDongLichNac(
  lichNac: string,
  nhan: "Nấc khởi điểm" | "Bộ não gợi ý"
): string {
  const prefix = `${nhan}:`;
  for (const rawLine of normalizeLf(lichNac).split("\n")) {
    const trimmed = rawLine.trim();
    if (trimmed.startsWith(prefix)) {
      return trimmed.slice(prefix.length).trim();
    }
  }
  return "";
}

/**
 * Quy đổi mức duyệt OpenMausBot theo nấc nhỏ nhất trong dòng "Nấc khởi điểm":
 * - nấc 1–2 -> "ask": Chủ ngồi xem và sửa từng bước;
 * - nấc 3   -> "edits": bot tự ghi file trong Bộ não, Chủ duyệt kết quả qua bảng Tasks;
 * - nấc >=4 -> "auto". Không bao giờ sinh "full" (Luật 3, Luật 4).
 */
export function tinhMucDuyetTuLichNac(lichNac: string): {
  nacNhoNhat: number;
  mucDuyet: MausBotApprovalLevel;
  dongNacKhoiDiem: string;
} {
  const dong = trichDongLichNac(lichNac, "Nấc khởi điểm");
  if (!dong) {
    throw new Error("Thiếu dòng 'Nấc khởi điểm:' trong mục LỊCH & NẤC QUYỀN");
  }
  const boThoiLuong = dong.replace(/\b\d+\s*(?:tuần|ngày|tháng|giờ|phút)\b/gi, " ");
  const cacSo = Array.from(boThoiLuong.matchAll(/\b([1-5])\b/g)).map((m) => Number(m[1]));
  if (cacSo.length === 0) {
    throw new Error(`Không đọc được số nấc trong dòng: ${dong}`);
  }
  const nacNhoNhat = Math.min(...cacSo);
  let mucDuyet: MausBotApprovalLevel;
  if (nacNhoNhat <= 2) {
    mucDuyet = "ask";
  } else if (nacNhoNhat === 3) {
    mucDuyet = "edits";
  } else {
    mucDuyet = "auto";
  }
  return { nacNhoNhat, mucDuyet, dongNacKhoiDiem: dong };
}

export async function docKhoiEbook(rootDir = process.cwd()): Promise<readonly KhoiEbook[]> {
  const khoiDir = path.join(path.resolve(rootDir), EBOOK_KHOI_REL_DIR);
  const entries = await fs.readdir(khoiDir, { withFileTypes: true });
  const khoiFiles = entries
    .filter((e) => e.isFile() && /^(0[1-9]|1\d|20)-.+\.md$/.test(e.name))
    .map((e) => e.name)
    .sort();

  if (khoiFiles.length !== 20) {
    throw new Error(`Cần đủ 20 file khối ebook 01..20, hiện tìm thấy ${khoiFiles.length}`);
  }

  const out: KhoiEbook[] = [];
  for (const fileName of khoiFiles) {
    const raw = await fs.readFile(path.join(khoiDir, fileName), "utf8");
    const { fields, body } = parseFrontmatter(raw, fileName);
    const khoi = (fields.khoi ?? "").trim();
    const dich = (fields.dich ?? "").trim();
    const nguon = (fields.nguon ?? "").trim();
    const tenLich = fields.ten_lich?.trim();
    const khiNao = fields.khi_nao?.trim();
    const noiDung = body.replace(/^\n+/, "").trimEnd();
    if (!khoi || !dich || !nguon || !noiDung) {
      throw new Error(`Khối ebook ${fileName} thiếu trường bắt buộc hoặc nội dung rỗng`);
    }
    out.push({
      file: fileName,
      khoi,
      dich,
      ...(tenLich ? { tenLich } : {}),
      ...(khiNao ? { khiNao } : {}),
      nguon,
      noiDung
    });
  }
  return out;
}

export async function docEbookQua01(rootDir = process.cwd()): Promise<EbookQua01> {
  const ebookDir = path.join(path.resolve(rootDir), EBOOK_REL_DIR);
  const entries = await fs.readdir(ebookDir, { withFileTypes: true });
  const mdFiles = entries
    .filter((e) => e.isFile() && e.name.endsWith(".md"))
    .map((e) => e.name)
    .sort();

  const cachDungRaw = await fs.readFile(path.join(ebookDir, "00-cach-dung.md"), "utf8");
  const luatChungRaw = await fs.readFile(path.join(ebookDir, "00-luat-chung.md"), "utf8");

  const profileFiles = mdFiles.filter((name) => /^(0[1-9]|1[01])-.+\.md$/.test(name));
  if (profileFiles.length !== 11) {
    throw new Error(`Cần đủ 11 file hồ sơ 01..11, hiện tìm thấy ${profileFiles.length}`);
  }

  const hoSo: HoSoNhanSu[] = [];
  const seenNumbers = new Set<number>();

  for (const fileName of profileFiles) {
    const raw = await fs.readFile(path.join(ebookDir, fileName), "utf8");
    const { fields, body } = parseFrontmatter(raw, fileName);
    const so = Number(fields.so);
    if (!Number.isInteger(so) || so < 1 || so > 11) {
      throw new Error(`Hồ sơ ${fileName} có số thứ tự không hợp lệ: ${fields.so ?? ""}`);
    }
    if (seenNumbers.has(so)) {
      throw new Error(`Trùng số thứ tự hồ sơ ${so} tại ${fileName}`);
    }
    seenNumbers.add(so);

    const phong = (fields.phong ?? "").trim();
    const vai = (fields.vai ?? "").trim();
    const nguon = (fields.nguon ?? "").trim();
    if (!phong || !vai) {
      throw new Error(`Hồ sơ ${fileName} thiếu phong hoặc vai`);
    }

    const sections = extractSections(body, fileName);
    hoSo.push({
      so,
      phong,
      vai,
      nguon,
      file: fileName,
      soul: sections["## SOUL"],
      kyNang: sections["## KỸ NĂNG"],
      tieuChi: sections["## TIÊU CHÍ TỰ CHẤM"],
      lichNac: sections["## LỊCH & NẤC QUYỀN"]
    });
  }

  hoSo.sort((a, b) => a.so - b.so);

  return {
    cachDung: normalizeLf(cachDungRaw).trimEnd(),
    luatChung: normalizeLf(luatChungRaw).trimEnd(),
    hoSo
  };
}
