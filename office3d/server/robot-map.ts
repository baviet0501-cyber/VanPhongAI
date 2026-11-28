import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { MausBotWireBot } from "./mausbot-bridge.js";

export interface RobotRosterEntry {
  readonly id: string;
  readonly shortName: string;
  readonly roleHint: string;
}

/**
 * Canonical 11-robot roster matching OFFICE_ROSTER in office3d/ui/robots-and-motion.js.
 */
export const ROBOT_ROSTER: readonly RobotRosterEntry[] = [
  { id: "cao", shortName: "CAO · Giám Đốc AI", roleHint: "Trợ lý điều hành" },
  { id: "reviewer", shortName: "Giám Khảo Độc Lập", roleHint: "Tech" },
  {
    id: "agent_01_brand_architect",
    shortName: "01 · Trưởng Kiến Trúc",
    roleHint: "Product Maker"
  },
  {
    id: "agent_02_competitor_spy",
    shortName: "02 · Tình Báo Đối Thủ",
    roleHint: "Nghiên cứu thị trường"
  },
  { id: "agent_tin_tuc", shortName: "Bản Tin Ngành", roleHint: "Copywriter" },
  { id: "agent_03_content_matrix", shortName: "03 · Biên Kịch 5-Hook", roleHint: "Content" },
  { id: "agent_04_workflow_packager", shortName: "04 · Đạo Diễn 9:16", roleHint: "Media" },
  {
    id: "agent_05_browser_publisher",
    shortName: "05 · Xuất Bản Page",
    roleHint: "Social Media"
  },
  { id: "agent_06_ads_performance", shortName: "06 · Trưởng Meta Ads", roleHint: "Quảng cáo" },
  { id: "agent_07_chat_closer", shortName: "07 · Trưởng Chốt Đơn", roleHint: "Chốt sale" },
  { id: "agent_08_care_bowtie", shortName: "08 · Hậu Mãi Hình Nơ", roleHint: "Kế toán" }
] as const;

export const ROBOT_IDS: readonly string[] = ROBOT_ROSTER.map((r) => r.id);
export const ROBOT_ID_SET: ReadonlySet<string> = new Set(ROBOT_IDS);

export type RobotMapRecord = Record<string, string | null>;

export interface RobotMapFile {
  version: 1;
  map: RobotMapRecord;
}

export function isValidRobotId(value: unknown): value is string {
  return typeof value === "string" && ROBOT_ID_SET.has(value);
}

export function getRobotMapFilePath(rootDir: string): string {
  return path.join(rootDir, "workspace", "mausbot-robots.json");
}

function normalizeText(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

const NAME_MATCH_RULES: ReadonlyArray<{ robotId: string; patterns: readonly RegExp[] }> = [
  {
    robotId: "cao",
    patterns: [/\btro ly\b/, /\bchief\b/, /\bmausbot\b/, /\bgiam doc\b/, /\btong quan\b/, /^cao$/]
  },
  {
    robotId: "agent_02_competitor_spy",
    patterns: [
      /\bnghien cuu thi truong\b/,
      /\bthi truong\b/,
      /\bdoi thu\b/,
      /\bcompetitor\b/,
      /\btinh bao\b/,
      /\bresearch\b/
    ]
  },
  {
    robotId: "agent_01_brand_architect",
    patterns: [/\bproduct maker\b/, /\bsan pham\b/, /\bkien truc\b/, /\bproduct\b/]
  },
  {
    robotId: "agent_03_content_matrix",
    patterns: [/\bcontent\b/, /\bnoi dung\b/, /\bbien kich\b/]
  },
  {
    robotId: "agent_tin_tuc",
    patterns: [/\bcopywriter\b/, /\bcopy\b/, /\bban tin\b/, /\btin tuc\b/, /\bviet ban hang\b/]
  },
  // Check Social Media BEFORE Media so "Social Media" maps to agent_05_browser_publisher
  {
    robotId: "agent_05_browser_publisher",
    patterns: [/\bsocial media\b/, /\bsocial\b/, /\bfanpage\b/, /\bxuat ban\b/, /\bdang bai\b/]
  },
  {
    robotId: "agent_04_workflow_packager",
    patterns: [/\bmedia\b/, /\bvideo\b/, /\bhinh anh\b/, /\bthiet ke\b/, /\bdesign\b/, /\bdao dien\b/]
  },
  {
    robotId: "agent_06_ads_performance",
    patterns: [/\bquang cao\b/, /\bmeta ads\b/, /\bads\b/, /\bhieu suat\b/, /\bperformance\b/]
  },
  {
    robotId: "agent_07_chat_closer",
    patterns: [/\bchot sale\b/, /\bchot don\b/, /\bsales?\b/, /\btu van\b/, /\bcloser\b/]
  },
  {
    robotId: "agent_08_care_bowtie",
    patterns: [/\bke toan\b/, /\btai chinh\b/, /\baccounting\b/, /\bfinance\b/, /\bcskh\b/, /\bcham soc\b/]
  },
  {
    robotId: "reviewer",
    patterns: [/\btech\b/, /\bky thuat\b/, /^it$/, /\bdev\b/, /\bgiam khao\b/, /\breviewer\b/]
  }
];

/**
 * Guesses a robotId for a MausBot bot based on section 2.3 rules.
 */
export function guessRobotIdForBot(
  bot: Pick<MausBotWireBot, "name" | "title" | "defaultBot" | "chiefOfStaff">
): string | null {
  if (bot.defaultBot || bot.chiefOfStaff) {
    return "cao";
  }

  const normalizedName = normalizeText(bot.name ?? "");
  for (const rule of NAME_MATCH_RULES) {
    if (rule.patterns.some((rx) => rx.test(normalizedName))) {
      return rule.robotId;
    }
  }

  const normalizedTitle = normalizeText(bot.title ?? "");
  if (normalizedTitle) {
    for (const rule of NAME_MATCH_RULES) {
      if (rule.patterns.some((rx) => rx.test(normalizedTitle))) {
        return rule.robotId;
      }
    }
  }

  return null;
}

/**
 * Resolves effective botId -> robotId|null mapping:
 * - Only bots currently present in `bots` keep saved mappings or claim robots
 * - Auto-guesses any current bot not present in savedMap
 * - Guarantees 1 robot per bot; collisions leave later bot as null
 */
export function resolveRobotMap(
  bots: readonly Pick<MausBotWireBot, "id" | "name" | "title" | "defaultBot" | "chiefOfStaff">[],
  savedMap: Readonly<RobotMapRecord>
): RobotMapRecord {
  const effective: RobotMapRecord = {};
  const usedRobots = new Set<string>();
  const currentBotIds = new Set(bots.map((b) => b.id));

  // First pass: lock in valid saved mappings ONLY for bots currently present
  for (const [botId, robotId] of Object.entries(savedMap)) {
    if (!currentBotIds.has(botId)) {
      continue;
    }
    if (robotId === null) {
      effective[botId] = null;
    } else if (isValidRobotId(robotId) && !usedRobots.has(robotId)) {
      effective[botId] = robotId;
      usedRobots.add(robotId);
    } else {
      effective[botId] = null;
    }
  }

  // Second pass: guess for any current bot missing from savedMap
  for (const bot of bots) {
    if (Object.prototype.hasOwnProperty.call(effective, bot.id)) {
      continue;
    }
    const guessed = guessRobotIdForBot(bot);
    if (guessed && !usedRobots.has(guessed)) {
      effective[bot.id] = guessed;
      usedRobots.add(guessed);
    } else {
      effective[bot.id] = null;
    }
  }

  return effective;
}

/**
 * Merges an owner-submitted map with existing saved entries on disk:
 * - Every entry in incomingMap is written as submitted
 * - Absent bots (not in incomingMap and not in currentBotIds) keep their saved robotId
 *   only if not claimed by incomingMap; otherwise cleared to null
 */
export function mergeRobotMapForSave(
  savedMap: Readonly<RobotMapRecord>,
  incomingMap: Readonly<RobotMapRecord>,
  currentBotIds: ReadonlySet<string> = new Set()
): RobotMapRecord {
  const merged: RobotMapRecord = {};
  const usedRobots = new Set<string>();

  for (const [botId, robotId] of Object.entries(incomingMap)) {
    merged[botId] = robotId;
    if (robotId !== null && isValidRobotId(robotId)) {
      usedRobots.add(robotId);
    }
  }

  for (const [botId, prevRobotId] of Object.entries(savedMap)) {
    if (Object.prototype.hasOwnProperty.call(merged, botId) || currentBotIds.has(botId)) {
      continue;
    }
    if (prevRobotId !== null && isValidRobotId(prevRobotId) && !usedRobots.has(prevRobotId)) {
      merged[botId] = prevRobotId;
      usedRobots.add(prevRobotId);
    } else {
      merged[botId] = null;
    }
  }

  return merged;
}

export type ValidateMapResult =
  | { ok: true; map: RobotMapRecord }
  | { ok: false; error: string };

export function validateRobotMapInput(input: unknown): ValidateMapResult {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "Bản đồ ghép robot không hợp lệ." };
  }

  const rawMap = input as Record<string, unknown>;
  const cleaned: RobotMapRecord = {};
  const seenRobots = new Set<string>();

  for (const [botId, value] of Object.entries(rawMap)) {
    if (typeof botId !== "string" || botId.trim().length === 0 || botId.length > 128) {
      return { ok: false, error: "Mã bot không hợp lệ." };
    }

    if (value === null || value === "") {
      cleaned[botId] = null;
      continue;
    }

    if (!isValidRobotId(value)) {
      return { ok: false, error: `Mã robot không tồn tại: ${String(value)}` };
    }

    if (seenRobots.has(value)) {
      return { ok: false, error: `Mỗi robot chỉ ghép tối đa 1 bot (trùng: ${value}).` };
    }

    seenRobots.add(value);
    cleaned[botId] = value;
  }

  return { ok: true, map: cleaned };
}

export async function readRobotMapFile(rootDir: string): Promise<RobotMapRecord> {
  const filePath = getRobotMapFilePath(rootDir);
  try {
    const raw = await fs.readFile(filePath, "utf8");
    const parsed = JSON.parse(raw) as Partial<RobotMapFile>;
    if (parsed?.version !== 1 || !parsed.map || typeof parsed.map !== "object") {
      return {};
    }
    const result: RobotMapRecord = {};
    const used = new Set<string>();
    for (const [botId, robotId] of Object.entries(parsed.map)) {
      if (robotId === null) {
        result[botId] = null;
      } else if (isValidRobotId(robotId) && !used.has(robotId)) {
        result[botId] = robotId;
        used.add(robotId);
      } else {
        result[botId] = null;
      }
    }
    return result;
  } catch {
    return {};
  }
}

export async function writeRobotMapFileAtomic(
  rootDir: string,
  map: RobotMapRecord
): Promise<string> {
  const filePath = getRobotMapFilePath(rootDir);
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });

  const payload: RobotMapFile = {
    version: 1,
    map
  };
  const tmpPath = path.join(
    dir,
    `.mausbot-robots.${process.pid}.${crypto.randomBytes(6).toString("hex")}.tmp`
  );

  await fs.writeFile(tmpPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  await fs.rename(tmpPath, filePath);
  return filePath;
}
