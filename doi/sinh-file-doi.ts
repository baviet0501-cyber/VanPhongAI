import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readVanPhongConfig } from "../office3d/server/mausbot-bridge.js";
import { toAsciiSlug } from "../office3d/server/sao-luu-bo-nao.js";
import { docEbookQua01, timBienTrongVanBan, type HoSoNhanSu } from "./ebook.js";

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(MODULE_DIR, "..");

export const MAX_SOUL_OR_BRIEF_BYTES = 24_000;

export const TEAM_ORDER = [
  "Ban Điều hành",
  "Phòng Tăng trưởng",
  "Phòng Doanh thu",
  "Phòng Vận hành"
] as const;

export interface ThongTinDoi {
  business: string;
  sanPham: string;
  khach: string;
  nganSachQuangCao: string;
  model: string;
}

export interface SinhFileDoiOptions {
  rootDir?: string;
  thongTinPath?: string;
  thongTin?: ThongTinDoi;
  boNaoDir?: string;
  outDir?: string;
}

export interface KetQuaSinhDoi {
  outDir: string;
  teamFilePath: string;
  boNaoDir: string;
  soBot: number;
  soTeam: number;
  maxSoulBytes: number;
  maxBriefBytes: number;
  boNaoDaGhi: string[];
  boNaoDaBoQua: string[];
  botsMdDaSuaTay?: boolean;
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
  const fields: Array<keyof ThongTinDoi> = [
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
  if (!/^[\w.-]+\/\S.*$/.test(parsed.model!.trim())) {
    throw new Error(`Trường "model" phải có dạng INSTANCE/MODEL, nhận được: ${parsed.model}`);
  }

  return {
    business: parsed.business!.trim(),
    sanPham: parsed.sanPham!.trim(),
    khach: parsed.khach!.trim(),
    nganSachQuangCao: parsed.nganSachQuangCao!.trim(),
    model: parsed.model!.trim()
  };
}

export async function sinhFileDoi(options: SinhFileDoiOptions = {}): Promise<KetQuaSinhDoi> {
  const rootDir = path.resolve(options.rootDir ?? REPO_ROOT);
  const info = options.thongTin ?? (await loadThongTin(rootDir, options.thongTinPath));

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

  const ebook = await docEbookQua01(rootDir);
  const brief = taoBriefQuyDoiBoNao(resolvedBoNaoDir);
  const maxBriefBytes = Buffer.byteLength(brief, "utf8");
  if (maxBriefBytes > MAX_SOUL_OR_BRIEF_BYTES) {
    throw new Error(`Brief phòng ban vượt quá ${MAX_SOUL_OR_BRIEF_BYTES} byte.`);
  }

  const soulsDir = path.join(outDir, "souls");
  const skillsDir = path.join(outDir, "skills");
  await fs.mkdir(soulsDir, { recursive: true });
  await fs.mkdir(skillsDir, { recursive: true });

  const boNaoDaGhi: string[] = [];
  const boNaoDaBoQua: string[] = [];

  let maxSoulBytes = 0;
  const botsPayload: Array<Record<string, unknown>> = [];

  for (const h of ebook.hoSo) {
    const so2 = String(h.so).padStart(2, "0");
    const slug = toAsciiSlug(h.vai);

    const replacedSoul = thayBienSoul(h.soul, h, info);
    const fullSoul = `${replacedSoul}\n\n${ebook.luatChung}\n`;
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

    // Copy SOP & Self-check to bo-nao/3-Kien-thuc/Quy-trinh-SOP/<vai>.md if not already present
    const sopPath = path.join(resolvedBoNaoDir, "3-Kien-thuc", "Quy-trinh-SOP", `${slug}.md`);
    await writeIfMissing(sopPath, buildSopMarkdown(h), resolvedBoNaoDir, boNaoDaGhi, boNaoDaBoQua);

    const isChief = h.so === 1;
    const otherTeams = TEAM_ORDER.filter((t) => t !== h.phong);

    botsPayload.push({
      name: h.vai,
      team: h.phong,
      ...(isChief ? { chief: true, manages: otherTeams } : {}),
      soul: { file: relSoulFile },
      model: info.model,
      approval: "ask",
      computer: "local",
      cwd: resolvedBoNaoDir,
      skills: [{ file: relSkillFile, enabled: true }]
    });
  }

  // Copy 11-role schedule & authority level table into bo-nao/2-Doi-bot/Bots.md if missing or still identical to template
  const botsMdPath = path.join(resolvedBoNaoDir, "2-Doi-bot", "Bots.md");
  const botsMdDaSuaTay = await writeBotsMdIfMissingOrTemplate({
    rootDir,
    absPath: botsMdPath,
    content: buildBotsTableMarkdown(ebook.hoSo),
    boNaoDir: resolvedBoNaoDir,
    daGhi: boNaoDaGhi,
    daBoQua: boNaoDaBoQua
  });

  const teamFileObj = {
    version: 1,
    engines: {},
    teams: TEAM_ORDER.map((name) => ({
      name,
      brief,
      prune: false
    })),
    bots: botsPayload
  };

  const teamFilePath = path.join(outDir, "vanphongai-doi.json");
  await fs.writeFile(teamFilePath, `${JSON.stringify(teamFileObj, null, 2)}\n`, "utf8");

  return {
    outDir,
    teamFilePath,
    boNaoDir: resolvedBoNaoDir,
    soBot: botsPayload.length,
    soTeam: TEAM_ORDER.length,
    maxSoulBytes,
    maxBriefBytes,
    boNaoDaGhi,
    boNaoDaBoQua,
    botsMdDaSuaTay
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
