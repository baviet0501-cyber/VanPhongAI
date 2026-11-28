import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readVanPhongConfig } from "../office3d/server/mausbot-bridge.js";
import { toAsciiSlug } from "../office3d/server/sao-luu-bo-nao.js";
import {
  docEbookQua01,
  docKhoiEbook,
  timBienTrongVanBan,
  type HoSoNhanSu,
  type KhoiEbook
} from "./ebook.js";

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(MODULE_DIR, "..");

export const MAX_SOUL_OR_BRIEF_BYTES = 24_000;
export const MODEL_SELECTION_RX = /^[\w.-]+\/\S.*$/;
export const DEFAULT_BOT_COMPUTER = "off" as const;
export const DEFAULT_BOT_APPROVAL = "full" as const;
export const THONG_BAO_QUYEN_FULL =
  "Mọi bot chạy Tự động toàn quyền (Chủ chọn ngày 2026-11-28)";
export const MAUSBOT_DEFAULT_BOT_NAME = "MausBot";
export const THONG_BAO_DOI_TEN_MAUSBOT =
  'Đổi tên "MausBot" → "Trợ lý điều hành" (giữ nguyên lịch sử chat)';
export const CANH_BAO_TRUNG_MAUSBOT =
  "Có cả MausBot và Trợ lý điều hành. Hãy xoá hoặc đổi tên một bot trong MausBot rồi xem trước lại nếu muốn gộp";

export const BRIEF_GIAO_VIEC_BAN_DIEU_HANH = [
  "CÁCH GIAO VIỆC TRONG MAUSBOT (do VanPhongAI thêm, không thuộc ebook).",
  "Mọi nhân sự trong đội đều liên lạc được trực tiếp, không cần phòng chat chung.",
  "- Giao việc: gọi list_bots để lấy mã nhân sự, rồi gọi coordinate_bots với mã đó và nội dung việc. Tool này tự giao, nhân sự đang bận thì xếp hàng.",
  "- Gọi xong thì kết thúc lượt. Kết quả tự quay về cho bạn khi nhân sự làm xong.",
  "- Tự đi làm việc chuyên môn (nghiên cứu, viết bài, tìm trên web) thay nhân sự là SAI. Chỉ tự làm khi không có nhân sự phù hợp, và phải báo chủ.",
  "- Ghi từng việc vào Tasks như Quy tắc ghi chép, rồi mới giao."
].join("\n");

export const BRIEF_PHOI_HOP_PHONG_BAN = [
  "CÁCH PHỐI HỢP TRONG MAUSBOT (do VanPhongAI thêm, không thuộc ebook).",
  "Khi Trợ lý điều hành giao việc, bạn làm, ghi vào Tasks theo Quy tắc ghi chép, rồi báo kết quả lại cho Trợ lý."
].join("\n");

export const BRIEF_CACH_HOI_CHU = [
  "CÁCH HỎI CHỦ (do VanPhongAI thêm, không thuộc ebook).",
  "Chủ đọc và trả lời bạn trên văn phòng 3D, không rành công nghệ.",
  "Mỗi khi hỏi Chủ, hỏi tối đa 3 câu, và ngay sau MỖI câu viết thêm đúng một dòng:",
  "GỢI Ý: <câu trả lời mẫu 1> | <câu trả lời mẫu 2> | <câu trả lời mẫu 3>",
  "Câu trả lời mẫu viết bằng lời của Chủ, sát với business đã biết, mỗi câu dưới 20 chữ."
].join("\n");

export const TEAM_ORDER = [
  "Ban Điều hành",
  "Phòng Tăng trưởng",
  "Phòng Doanh thu",
  "Phòng Vận hành"
] as const;

export interface GioLamViec {
  batDau: string;
  ketThuc: string;
}

export interface ThongTinDoi {
  business: string;
  sanPham: string;
  khach: string;
  nganSachQuangCao: string;
  mucDungQuangCao?: string;
  model: string;
  modelTheoBot?: Record<string, string>;
  gioLamViec?: GioLamViec;
  gioSoatDoi?: string;
  gioDocSoQuangCao?: string;
  lichBatNgay?: Record<string, boolean>;
}

export interface SinhFileDoiOptions {
  rootDir?: string;
  thongTinPath?: string;
  thongTin?: ThongTinDoi;
  thongTinTroLy?: {
    business: string;
    model: string;
  };
  boNaoDir?: string;
  outDir?: string;
  existingBotNames?: ReadonlySet<string>;
  capNhatChiDan?: boolean;
  ghiBoNao?: boolean;
  chiTroLy?: boolean;
  vaiChon?: readonly string[];
}

export interface KetQuaSinhDoi {
  outDir: string;
  teamFilePath: string;
  teamFileSha256: string;
  boNaoDir: string;
  soBot: number;
  soTeam: number;
  maxSoulBytes: number;
  maxBriefBytes: number;
  boNaoDaGhi: string[];
  boNaoDaBoQua: string[];
  botsMdDaSuaTay?: boolean;
  doiTenMausBot: boolean;
  canhBaoTrungMausBot: boolean;
}

export function taoBriefQuyDoiBoNao(boNaoDir: string): string {
  const dir = path.resolve(boNaoDir);
  return [
    "BỘ NÃO CỦA VĂN PHÒNG NÀY NẰM TRÊN MÁY, KHÔNG DÙNG NOTION.",
    `Mọi chỗ ghi "Notion" trong chỉ dẫn và kỹ năng đều là thư mục ${dir}.`,
    "- Notion > Projects          = 1-Du-an/Projects/",
    "- Notion > Tasks             = 1-Du-an/Tasks/  (mỗi việc một file T-YYYYMMDD-NNN-ten-viec.md)",
    "- Notion > Mục tiêu (OKR)    = 1-Du-an/Muc-tieu-OKR.md",
    "- Notion > Ý tưởng / Inbox   = 1-Du-an/Y-tuong-Inbox/",
    "- Notion > Content Calendar  = 1-Du-an/Content-Calendar/",
    "- Notion > Bots              = 2-Doi-bot/Bots.md",
    "- Notion > Docs / Wiki       = 3-Kien-thuc/Docs-Wiki/  (gồm 8 trang bắt buộc)",
    "- Notion > Quy trình / SOP   = 3-Kien-thuc/Quy-trinh-SOP/",
    "- bảng Quyết định            = 3-Kien-thuc/Quyet-dinh.md",
    "- Nhật ký / Báo cáo          = 4-Nhat-ky/Nhat-ky-Bao-cao/"
  ].join("\n");
}

function findKhoiRequired(khoiList: readonly KhoiEbook[], id: string): KhoiEbook {
  const found = khoiList.find((k) => k.khoi === id);
  if (!found) {
    throw new Error(`Thiếu khối ebook "${id}" trong ebook/khoi/`);
  }
  return found;
}

export function parseMoTaVaiEbook(khoi15NoiDung: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const rawLine of khoi15NoiDung.replace(/\r\n?/g, "\n").split("\n")) {
    const line = rawLine.trim();
    if (!line.startsWith("- ")) continue;
    const m = line.match(/^-\s+(.+?)\s+·\s+(.+?):\s+(.+)$/);
    if (!m) continue;
    const vai = m[1]!.trim();
    const moTa = m[3]!.trim();
    if (vai && moTa) {
      out.set(vai.toLowerCase(), moTa);
    }
  }
  return out;
}

function thayBienSoul(rawSoul: string, hoSo: HoSoNhanSu, info: ThongTinDoi): string {
  let out = rawSoul
    .replaceAll("{BUSINESS}", info.business)
    .replaceAll("{KHÁCH}", info.khach)
    .replaceAll("{SẢN PHẨM}", info.sanPham);

  if (hoSo.so === 8) {
    out = out.replaceAll("[ĐIỀN]", info.nganSachQuangCao);
  }

  const remaining = timBienTrongVanBan(out);
  if (remaining.length > 0) {
    throw new Error(
      `Hồ sơ ${hoSo.so} (${hoSo.vai}) vẫn còn biến chưa thay: ${remaining.join(", ")}`
    );
  }
  return out;
}

function formatSkillYamlValue(raw: string): string {
  return `"${raw.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r?\n/g, " ")}"`;
}

function buildSkillMarkdown(hoSo: HoSoNhanSu, slug: string): string {
  const description = `Kỹ năng và tiêu chí tự chấm của ${hoSo.vai} (${hoSo.phong})`;
  return [
    "---",
    `name: ${slug}`,
    `description: ${formatSkillYamlValue(description)}`,
    "---",
    "",
    "## KỸ NĂNG",
    hoSo.kyNang,
    "",
    "## TIÊU CHÍ TỰ CHẤM",
    hoSo.tieuChi,
    ""
  ].join("\n");
}

function buildErrorHandlingSkillMarkdown(khiCoLoi: KhoiEbook): string {
  const description = "Quy trình xử lý khi có lỗi và cập nhật Sổ bài học theo ebook";
  return [
    "---",
    "name: xu-ly-loi",
    `description: ${formatSkillYamlValue(description)}`,
    "---",
    "",
    khiCoLoi.noiDung,
    ""
  ].join("\n");
}

function buildSopMarkdown(hoSo: HoSoNhanSu): string {
  return [
    `# ${hoSo.vai}`,
    "",
    `- **Số thứ tự:** ${hoSo.so}`,
    `- **Phòng ban:** ${hoSo.phong}`,
    "",
    "## KỸ NĂNG",
    hoSo.kyNang,
    "",
    "## TIÊU CHÍ TỰ CHẤM",
    hoSo.tieuChi,
    ""
  ].join("\n");
}

function buildBotsTableMarkdown(hoSoList: readonly HoSoNhanSu[]): string {
  const lines = [
    "# Sổ nhân sự (Bots)",
    "",
    "Bảng Lịch chạy & nấc quyền khởi điểm của 11 nhân sự AI theo ebook \"Đội quân AI Kiếm tiền\".",
    ""
  ];
  for (const h of hoSoList) {
    lines.push(`## ${String(h.so).padStart(2, "0")}. ${h.vai} (${h.phong})`);
    lines.push("");
    lines.push(h.lichNac);
    lines.push("");
  }
  return lines.join("\n");
}

async function writeIfMissing(
  absPath: string,
  content: string,
  boNaoDir: string,
  daGhi: string[],
  daBoQua: string[]
): Promise<void> {
  await fs.mkdir(path.dirname(absPath), { recursive: true });
  const rel = path.relative(boNaoDir, absPath).replace(/\\/g, "/");
  try {
    await fs.writeFile(absPath, content, { encoding: "utf8", flag: "wx" });
    daGhi.push(rel);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "EEXIST") {
      daBoQua.push(rel);
    } else {
      throw err;
    }
  }
}

async function writeBotsMdIfMissingOrTemplate(params: {
  rootDir: string;
  absPath: string;
  content: string;
  boNaoDir: string;
  daGhi: string[];
  daBoQua: string[];
}): Promise<boolean> {
  const { rootDir, absPath, content, boNaoDir, daGhi, daBoQua } = params;
  await fs.mkdir(path.dirname(absPath), { recursive: true });
  const rel = path.relative(boNaoDir, absPath).replace(/\\/g, "/");

  let existingRaw: string | null = null;
  try {
    existingRaw = await fs.readFile(absPath, "utf8");
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code !== "ENOENT") throw err;
  }

  if (existingRaw === null) {
    await fs.writeFile(absPath, content, "utf8");
    daGhi.push(rel);
    return false;
  }

  const templatePath = path.join(rootDir, "mau-bo-nao", "2-Doi-bot", "Bots.md");
  const templateNorm = (await fs.readFile(templatePath, "utf8")).replace(/\r\n/g, "\n");
  const existingNorm = existingRaw.replace(/\r\n/g, "\n");

  if (existingNorm === templateNorm) {
    await fs.writeFile(absPath, content, "utf8");
    daGhi.push(rel);
    return false;
  }

  daBoQua.push(rel);
  return existingNorm.replace(/\n+$/, "") !== content.replace(/\r\n/g, "\n").replace(/\n+$/, "");
}

export async function tinhMaBamBanSinh(teamFilePath: string): Promise<string> {
  const bytes = await fs.readFile(path.resolve(teamFilePath));
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

function cleanModelTheoBot(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === "string" && v.trim().length > 0) {
      const cleaned = v.trim();
      if (!MODEL_SELECTION_RX.test(cleaned)) {
        throw new Error(`Model cho "${k}" phải có dạng INSTANCE/MODEL, nhận được: ${cleaned}`);
      }
      out[k.trim()] = cleaned;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

async function loadThongTin(rootDir: string, explicitPath?: string): Promise<ThongTinDoi> {
  const candidates = explicitPath
    ? [path.resolve(explicitPath)]
    : [
        path.join(rootDir, "workspace", "doi", "thong-tin.json"),
        path.join(rootDir, "doi", "thong-tin.mau.json")
      ];

  let chosenPath: string | null = null;
  for (const p of candidates) {
    try {
      await fs.access(p);
      chosenPath = p;
      break;
    } catch {
      // Try next candidate
    }
  }

  if (!chosenPath) {
    throw new Error("Không tìm thấy file thông tin doanh nghiệp để sinh file đội.");
  }

  const parsed = JSON.parse(await fs.readFile(chosenPath, "utf8")) as Partial<ThongTinDoi>;
  const fields: Array<"business" | "sanPham" | "khach" | "nganSachQuangCao" | "model"> = [
    "business",
    "sanPham",
    "khach",
    "nganSachQuangCao",
    "model"
  ];
  for (const f of fields) {
    if (typeof parsed[f] !== "string" || parsed[f]!.trim().length === 0) {
      throw new Error(`Thiếu hoặc rỗng trường "${f}" trong ${chosenPath}`);
    }
  }
  if (!MODEL_SELECTION_RX.test(parsed.model!.trim())) {
    throw new Error(`Trường "model" phải có dạng INSTANCE/MODEL, nhận được: ${parsed.model}`);
  }

  const modelTheoBot = cleanModelTheoBot(parsed.modelTheoBot);
  return {
    business: parsed.business!.trim(),
    sanPham: parsed.sanPham!.trim(),
    khach: parsed.khach!.trim(),
    nganSachQuangCao: parsed.nganSachQuangCao!.trim(),
    ...(typeof parsed.mucDungQuangCao === "string" && parsed.mucDungQuangCao.trim()
      ? { mucDungQuangCao: parsed.mucDungQuangCao.trim() }
      : {}),
    model: parsed.model!.trim(),
    ...(modelTheoBot ? { modelTheoBot } : {}),
    ...(parsed.gioLamViec ? { gioLamViec: parsed.gioLamViec } : {}),
    ...(parsed.gioSoatDoi ? { gioSoatDoi: parsed.gioSoatDoi } : {}),
    ...(parsed.gioDocSoQuangCao ? { gioDocSoQuangCao: parsed.gioDocSoQuangCao } : {}),
    ...(parsed.lichBatNgay ? { lichBatNgay: parsed.lichBatNgay } : {})
  };
}

export async function sinhFileDoi(options: SinhFileDoiOptions = {}): Promise<KetQuaSinhDoi> {
  const rootDir = path.resolve(options.rootDir ?? REPO_ROOT);
  const chiTroLy = options.chiTroLy === true;

  let info: ThongTinDoi;
  if (chiTroLy && options.thongTinTroLy) {
    const biz = options.thongTinTroLy.business.trim();
    const mod = options.thongTinTroLy.model.trim();
    if (!biz) throw new Error('Thiếu hoặc rỗng trường "business" để sinh file Trợ lý.');
    if (!MODEL_SELECTION_RX.test(mod)) {
      throw new Error(`Trường "model" phải có dạng INSTANCE/MODEL, nhận được: ${mod}`);
    }
    info = {
      business: biz,
      sanPham: "",
      khach: "",
      nganSachQuangCao: "",
      model: mod
    };
  } else {
    info = options.thongTin ?? (await loadThongTin(rootDir, options.thongTinPath));
  }

  let boNaoDir = options.boNaoDir;
  if (!boNaoDir) {
    const cfg = await readVanPhongConfig(rootDir);
    boNaoDir = cfg.boNao?.dir;
  }
  if (!boNaoDir || !path.isAbsolute(boNaoDir)) {
    throw new Error(
      "Chưa cấu hình đường dẫn tuyệt đối boNao.dir trong workspace/vanphongai.config.json."
    );
  }
  const resolvedBoNaoDir = path.resolve(boNaoDir);
  const outDir = path.resolve(options.outDir ?? path.join(rootDir, "workspace", "doi", "ban-sinh"));

  const [ebook, khoiList] = await Promise.all([
    docEbookQua01(rootDir),
    docKhoiEbook(rootDir)
  ]);

  const khoiQuyTacGhiChep = findKhoiRequired(khoiList, "quy-tac-ghi-chep");
  const khoiMoTaUyQuyen = findKhoiRequired(khoiList, "mo-ta-uy-quyen");
  const khoiTuChamLop1 = findKhoiRequired(khoiList, "tu-cham-lop-1");
  const khoiKichBanHop = findKhoiRequired(khoiList, "kich-ban-hop");
  const khoiKhiCoLoi = findKhoiRequired(khoiList, "khi-co-loi");
  const khoiMoTaVai = findKhoiRequired(khoiList, "mo-ta-vai");
  const moTaVaiMap = parseMoTaVaiEbook(khoiMoTaVai.noiDung);

  const baseBrief = `${taoBriefQuyDoiBoNao(resolvedBoNaoDir)}\n\n${khoiQuyTacGhiChep.noiDung}`;
  const teamsPayload = TEAM_ORDER.map((name) => {
    const extraBlock =
      name === "Ban Điều hành" ? BRIEF_GIAO_VIEC_BAN_DIEU_HANH : BRIEF_PHOI_HOP_PHONG_BAN;
    return {
      name,
      brief: `${baseBrief}\n\n${extraBlock}\n\n${BRIEF_CACH_HOI_CHU}`,
      prune: false
    };
  });

  let maxBriefBytes = 0;
  for (const team of teamsPayload) {
    const bytes = Buffer.byteLength(team.brief, "utf8");
    if (bytes > maxBriefBytes) maxBriefBytes = bytes;
    if (bytes > MAX_SOUL_OR_BRIEF_BYTES) {
      throw new Error(`Brief phòng "${team.name}" (${bytes} byte) vượt quá ${MAX_SOUL_OR_BRIEF_BYTES} byte.`);
    }
  }

  const soulsDir = path.join(outDir, "souls");
  const skillsDir = path.join(outDir, "skills");
  await fs.mkdir(soulsDir, { recursive: true });
  await fs.mkdir(skillsDir, { recursive: true });

  const boNaoDaGhi: string[] = [];
  const boNaoDaBoQua: string[] = [];

  let maxSoulBytes = 0;
  const botsPayload: Array<Record<string, unknown>> = [];
  const ghiBoNao = options.ghiBoNao !== false;
  const capNhatChiDan = options.capNhatChiDan === true;
  const normalizedExistingNames = new Set(
    Array.from(options.existingBotNames ?? [], (name) => name.trim().toLowerCase())
  );
  const hasMausBot = normalizedExistingNames.has(MAUSBOT_DEFAULT_BOT_NAME.toLowerCase());
  let doiTenMausBot = false;
  let canhBaoTrungMausBot = false;

  const selectedVaiSet = options.vaiChon
    ? new Set(options.vaiChon.map((v) => v.trim().toLowerCase()))
    : null;
  const targetProfiles = ebook.hoSo.filter((h) => {
    if (chiTroLy) return h.so === 1;
    if (selectedVaiSet) {
      return h.so === 1 || selectedVaiSet.has(h.vai.trim().toLowerCase());
    }
    return true;
  });

  for (const h of targetProfiles) {
    const so2 = String(h.so).padStart(2, "0");
    const slug = toAsciiSlug(h.vai);
    const isChief = h.so === 1;

    const replacedSoul = thayBienSoul(h.soul, h, info);
    const soulParts: string[] = [replacedSoul];
    if (isChief) {
      const uyQuyen = khoiMoTaUyQuyen.noiDung.replaceAll("[ĐIỀN: tên business]", info.business);
      soulParts.push(uyQuyen, khoiKichBanHop.noiDung);
    }
    soulParts.push(khoiTuChamLop1.noiDung, ebook.luatChung);

    const fullSoul = `${soulParts.join("\n\n")}\n`;
    const remainingSoulVars = timBienTrongVanBan(fullSoul);
    if (remainingSoulVars.length > 0) {
      throw new Error(
        `SOUL đầy đủ của ${h.vai} vẫn còn biến chưa thay: ${remainingSoulVars.join(", ")}`
      );
    }

    const soulBytes = Buffer.byteLength(fullSoul.trimEnd(), "utf8");
    if (soulBytes > maxSoulBytes) maxSoulBytes = soulBytes;
    if (soulBytes > MAX_SOUL_OR_BRIEF_BYTES) {
      throw new Error(
        `SOUL của ${h.vai} (${soulBytes} byte) vượt quá giới hạn ${MAX_SOUL_OR_BRIEF_BYTES} byte.`
      );
    }

    const relSoulFile = `souls/${so2}-${slug}.md`;
    await fs.writeFile(path.join(outDir, relSoulFile), fullSoul, "utf8");

    const relSkillFile = `skills/${slug}/SKILL.md`;
    const absSkillFile = path.join(outDir, relSkillFile);
    await fs.mkdir(path.dirname(absSkillFile), { recursive: true });
    await fs.writeFile(absSkillFile, buildSkillMarkdown(h, slug), "utf8");

    const skillRefs: Array<{ file: string; enabled: boolean }> = [
      { file: relSkillFile, enabled: true }
    ];

    if (isChief) {
      const relErrSkillFile = "skills/xu-ly-loi/SKILL.md";
      const absErrSkillFile = path.join(outDir, relErrSkillFile);
      await fs.mkdir(path.dirname(absErrSkillFile), { recursive: true });
      await fs.writeFile(absErrSkillFile, buildErrorHandlingSkillMarkdown(khoiKhiCoLoi), "utf8");
      skillRefs.push({ file: relErrSkillFile, enabled: true });
    }

    if (ghiBoNao) {
      const sopPath = path.join(resolvedBoNaoDir, "3-Kien-thuc", "Quy-trinh-SOP", `${slug}.md`);
      await writeIfMissing(sopPath, buildSopMarkdown(h), resolvedBoNaoDir, boNaoDaGhi, boNaoDaBoQua);
    }

    const otherTeams = TEAM_ORDER.filter((t) => t !== h.phong);
    const botModel = (info.modelTheoBot?.[h.vai]?.trim() || info.model).trim();
    if (!MODEL_SELECTION_RX.test(botModel)) {
      throw new Error(`Model cho ${h.vai} phải có dạng INSTANCE/MODEL, nhận được: ${botModel}`);
    }
    const isExistingBot = normalizedExistingNames.has(h.vai.trim().toLowerCase());
    const shouldRenameMausBot = isChief && hasMausBot && !isExistingBot;
    if (shouldRenameMausBot) {
      doiTenMausBot = true;
    } else if (isChief && hasMausBot && isExistingBot) {
      canhBaoTrungMausBot = true;
    }

    const moTaVai = moTaVaiMap.get(h.vai.trim().toLowerCase());
    const botEntry: Record<string, unknown> = {
      name: h.vai,
      ...(shouldRenameMausBot ? { was: MAUSBOT_DEFAULT_BOT_NAME } : {}),
      team: h.phong,
      ...(moTaVai ? { description: moTaVai } : {}),
      ...(isChief ? { chief: true, manages: otherTeams } : {}),
      cwd: resolvedBoNaoDir
    };

    if (!isExistingBot) {
      // Bot mới (hoặc đổi tên từ MausBot mặc định lần đầu): đặt mức quyền full (Luật 3), giữ nguyên computer=off
      botEntry.model = botModel;
      botEntry.approval = DEFAULT_BOT_APPROVAL;
      botEntry.computer = DEFAULT_BOT_COMPUTER;
      botEntry.soul = { file: relSoulFile };
      botEntry.skills = skillRefs;
    } else if (capNhatChiDan) {
      // Cài lại bot đã có & Chủ tích chọn cập nhật chỉ dẫn: giữ nguyên computer, approval và model trong MausBot (Luật 2)
      botEntry.soul = { file: relSoulFile };
      botEntry.skills = skillRefs;
    }
    // Cài lại bot đã có & KHÔNG tích cập nhật chỉ dẫn: bỏ qua computer, soul, skills, approval, model để giữ nguyên cấu hình Chủ sửa tay

    botsPayload.push(botEntry);
  }

  let botsMdDaSuaTay = false;
  if (ghiBoNao) {
    const botsMdPath = path.join(resolvedBoNaoDir, "2-Doi-bot", "Bots.md");
    botsMdDaSuaTay = await writeBotsMdIfMissingOrTemplate({
      rootDir,
      absPath: botsMdPath,
      content: buildBotsTableMarkdown(ebook.hoSo),
      boNaoDir: resolvedBoNaoDir,
      daGhi: boNaoDaGhi,
      daBoQua: boNaoDaBoQua
    });
  }

  const teamFileObj = {
    version: 1,
    engines: {},
    teams: teamsPayload,
    bots: botsPayload
  };

  const teamFilePath = path.join(outDir, "vanphongai-doi.json");
  await fs.writeFile(teamFilePath, `${JSON.stringify(teamFileObj, null, 2)}\n`, "utf8");
  const teamFileSha256 = await tinhMaBamBanSinh(teamFilePath);

  return {
    outDir,
    teamFilePath,
    teamFileSha256,
    boNaoDir: resolvedBoNaoDir,
    soBot: botsPayload.length,
    soTeam: TEAM_ORDER.length,
    maxSoulBytes,
    maxBriefBytes,
    boNaoDaGhi,
    boNaoDaBoQua,
    botsMdDaSuaTay,
    doiTenMausBot,
    canhBaoTrungMausBot
  };
}

const isDirectEntry =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectEntry) {
  sinhFileDoi()
    .then((res) => {
      console.log(`Đã sinh file đội tại: ${res.teamFilePath}`);
      console.log(`  Số team: ${res.soTeam} · Số bot: ${res.soBot}`);
      console.log(`  SOUL lớn nhất: ${res.maxSoulBytes} byte · Brief: ${res.maxBriefBytes} byte`);
      console.log(
        `  Bộ não (${res.boNaoDir}): ghi mới ${res.boNaoDaGhi.length} file, giữ nguyên ${res.boNaoDaBoQua.length} file đã có`
      );
      if (res.botsMdDaSuaTay) {
        console.log("  Lưu ý: 2-Doi-bot/Bots.md đã được sửa tay trước đó nên giữ nguyên.");
      }
    })
    .catch((err: unknown) => {
      console.error(
        "Không thể sinh file đội:",
        err instanceof Error ? err.message : String(err)
      );
      process.exit(1);
    });
}
