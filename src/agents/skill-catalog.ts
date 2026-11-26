import crypto from "node:crypto";
import fsSync from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getRosterByLegacyAgentId, type RealRoleId } from "./agent-roster.js";
import {
  SUBAGENT_ROLE_IDS,
  buildDefaultAgentRuntime,
  readAgentRuntime,
  type AgentRuntimeConfig,
  type SubagentRoleId
} from "./agent-runtime-config.js";

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));

export const EXTRA_SKILL_FILES_WARNING_VI = "Skill có file phụ — chỉ nạp SKILL.md";

export const STANDARD_SKILL_DIR_ENTRIES = new Set([
  "SKILL.md",
  "input.schema.json",
  "output.schema.json",
  "tools.json"
]);

export type SkillSourceKind = "REPO" | "USER" | `PLUGIN:${string}`;

export interface SkillDisplayViEntry {
  id: string;
  lamDuocGi: string;
  khiNaoDung: string;
  sha256CuaSkillLucViet: string;
}

export interface SkillCatalogEntry {
  id: string;
  nguon: SkillSourceKind;
  ten: string;
  moTaGoc: string;
  lamDuocGi: string;
  khiNaoDung: string;
  chuSoHuu: string | null;
  chuSoHuuRoleId: RealRoleId | null;
  nguoiChamCheo: string | null;
  toolDung: string[];
  khoaDo: string[];
  sha256: string;
  sha256CuaSkillLucViet: string | null;
  moTaCoTheDaCu: boolean;
  dangNapVaoAgentThat: boolean;
  ganVaoCacVai: SubagentRoleId[];
  vaiDangNapHopLe: SubagentRoleId[];
  vaiCanXacNhanLai: SubagentRoleId[];
  disableModelInvocation: boolean;
  coFilePhu: boolean;
  canhBaoFilePhu: string | null;
  sourcePath: string;
}

export interface SkillCatalogPluginDiscovery {
  userSkillsDir: string;
  userSkillsDirExists: boolean;
  pluginsBaseDir: string;
  installedPluginsJsonPath: string;
  installedPluginsFound: Array<{ name: string; installPath: string }>;
  scannedPluginPaths: string[];
  note: string;
}

export interface SkillCatalogResult {
  generatedAt: string;
  totalCount: number;
  repoCount: number;
  userCount: number;
  pluginCount: number;
  loadedIntoRealAgentCount: number;
  pluginDiscovery: SkillCatalogPluginDiscovery;
  skills: SkillCatalogEntry[];
}

export interface ReadSkillCatalogOptions {
  rootDir?: string;
  runtimeRootDir?: string;
  userClaudeDir?: string;
  displayViPath?: string;
  skipRuntimeLookup?: boolean;
  runtimeConfigOverride?: AgentRuntimeConfig;
}

interface ParsedSkillFrontmatter {
  name: string;
  description: string;
  disableModelInvocation: boolean;
}

function unquoteYamlValue(val: string): string {
  const trimmed = val.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

export function parseSkillFrontmatter(markdown: string): ParsedSkillFrontmatter {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(markdown);
  if (!match?.[1]) {
    return { name: "", description: "", disableModelInvocation: false };
  }

  const lines = match[1].split(/\r?\n/);
  const map: Record<string, string> = {};

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    const kvMatch = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    if (!kvMatch) continue;
    const key = kvMatch[1]!;
    const rawVal = (kvMatch[2] ?? "").trim();

    if (rawVal === "|" || rawVal === "|-" || rawVal === ">" || rawVal === ">-") {
      const blockLines: string[] = [];
      let j = i + 1;
      while (j < lines.length) {
        const nextLine = lines[j] ?? "";
        if (/^\s+/.test(nextLine) || nextLine.trim() === "") {
          blockLines.push(nextLine.replace(/^\s{1,4}/, ""));
          j++;
        } else {
          break;
        }
      }
      i = j - 1;
      const joined = rawVal.startsWith(">")
        ? blockLines
            .map((l) => l.trim())
            .filter(Boolean)
            .join(" ")
        : blockLines.join("\n").trim();
      map[key] = joined.trim();
    } else {
      map[key] = unquoteYamlValue(rawVal);
    }
  }

  const disableRaw = (map["disable-model-invocation"] ?? "").toLowerCase();
  return {
    name: map.name ?? "",
    description: map.description ?? "",
    disableModelInvocation: disableRaw === "true"
  };
}

/**
 * Hashes skill text with line endings normalized to LF, so the same commit yields the same
 * sha256 whether git checked SKILL.md out with CRLF (Windows autocrlf) or LF (Linux, CI).
 */
export function computeSkillSha256(content: string): string {
  const normalized = content.replace(/\r\n/g, "\n");
  return crypto.createHash("sha256").update(normalized, "utf8").digest("hex");
}

export function resolveSkillAbsolutePath(
  repoRoot: string,
  entry: Pick<SkillCatalogEntry, "nguon" | "sourcePath">
): string {
  if (entry.nguon === "REPO") {
    return path.resolve(repoRoot, entry.sourcePath);
  }
  return path.resolve(entry.sourcePath);
}

export async function detectSkillDirHasExtraFiles(skillDirPath: string): Promise<boolean> {
  try {
    const entries = await fs.readdir(skillDirPath, { withFileTypes: true });
    return entries.some((entry) => !STANDARD_SKILL_DIR_ENTRIES.has(entry.name));
  } catch {
    return false;
  }
}

function evaluateRuntimeSkillAttachment(
  runtimeConfig: AgentRuntimeConfig | null,
  skillId: string,
  currentSha256: string,
  disableModelInvocation: boolean
): {
  dangNapVaoAgentThat: boolean;
  ganVaoCacVai: SubagentRoleId[];
  vaiDangNapHopLe: SubagentRoleId[];
  vaiCanXacNhanLai: SubagentRoleId[];
} {
  if (!runtimeConfig) {
    return {
      dangNapVaoAgentThat: false,
      ganVaoCacVai: [],
      vaiDangNapHopLe: [],
      vaiCanXacNhanLai: []
    };
  }

  const ganVaoCacVai: SubagentRoleId[] = [];
  const vaiDangNapHopLe: SubagentRoleId[] = [];
  const vaiCanXacNhanLai: SubagentRoleId[] = [];

  for (const roleId of SUBAGENT_ROLE_IDS) {
    const roleCfg = runtimeConfig.roles[roleId];
    const attached = roleCfg.skills ?? [];
    if (!attached.includes(skillId)) continue;
    ganVaoCacVai.push(roleId);

    const pinnedSha = roleCfg.skillPins?.[skillId]?.sha256 ?? null;
    if (!disableModelInvocation && pinnedSha !== null && pinnedSha === currentSha256) {
      vaiDangNapHopLe.push(roleId);
    } else {
      vaiCanXacNhanLai.push(roleId);
    }
  }

  return {
    dangNapVaoAgentThat: vaiDangNapHopLe.length > 0,
    ganVaoCacVai,
    vaiDangNapHopLe,
    vaiCanXacNhanLai
  };
}

async function readDisplayViMap(
  displayViPath: string
): Promise<Map<string, SkillDisplayViEntry>> {
  const map = new Map<string, SkillDisplayViEntry>();
  try {
    const raw = await fs.readFile(displayViPath, "utf8");
    const list = JSON.parse(raw) as SkillDisplayViEntry[];
    if (Array.isArray(list)) {
      for (const item of list) {
        if (item?.id) {
          map.set(item.id, item);
        }
      }
    }
  } catch {
    // Missing or malformed display dictionary -> fallback to moTaCoTheDaCu: true
  }
  return map;
}

async function findSkillMdDirsRecursive(
  baseDir: string,
  maxDepth = 4
): Promise<string[]> {
  const results: string[] = [];
  async function walk(dir: string, depth: number): Promise<void> {
    if (depth > maxDepth) return;
    let entries: fsSync.Dirent[];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    const hasSkillMd = entries.some((e) => e.isFile() && e.name === "SKILL.md");
    if (hasSkillMd) {
      results.push(dir);
      return;
    }
    for (const entry of entries) {
      if (entry.isDirectory() && !entry.name.startsWith(".")) {
        await walk(path.join(dir, entry.name), depth + 1);
      }
    }
  }
  await walk(baseDir, 0);
  return results.sort();
}

async function discoverInstalledPlugins(
  userClaudeDir: string
): Promise<{
  plugins: Array<{ name: string; installPath: string }>;
  installedPluginsJsonPath: string;
  scannedPaths: string[];
}> {
  const pluginsBaseDir = path.join(userClaudeDir, "plugins");
  const installedPluginsJsonPath = path.join(pluginsBaseDir, "installed_plugins.json");
  const cacheDir = path.join(pluginsBaseDir, "cache");
  const settingsJsonPath = path.join(userClaudeDir, "settings.json");
  const knownMarketplacesPath = path.join(pluginsBaseDir, "known_marketplaces.json");

  const scannedPaths: string[] = [installedPluginsJsonPath, cacheDir, settingsJsonPath];
  const foundMap = new Map<string, string>(); // installPath -> pluginName

  const addCandidate = (pluginName: string, installPath: string) => {
    const resolved = path.resolve(installPath);
    if (!foundMap.has(resolved)) {
      foundMap.set(resolved, pluginName);
    }
  };

  // 1. Standard ~/.claude/plugins/installed_plugins.json
  try {
    const raw = await fs.readFile(installedPluginsJsonPath, "utf8");
    const parsed = JSON.parse(raw) as unknown;
    const extractFromRecord = (rec: Record<string, unknown>) => {
      for (const [key, val] of Object.entries(rec)) {
        const pluginName = key.split("@")[0] || key;
        if (Array.isArray(val)) {
          for (const item of val) {
            if (item && typeof item === "object" && "installPath" in item) {
              const p = String((item as { installPath?: unknown }).installPath ?? "").trim();
              if (p && fsSync.existsSync(p)) addCandidate(pluginName, p);
            }
          }
        } else if (val && typeof val === "object" && "installPath" in val) {
          const p = String((val as { installPath?: unknown }).installPath ?? "").trim();
          if (p && fsSync.existsSync(p)) addCandidate(pluginName, p);
        }
      }
    };
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const obj = parsed as Record<string, unknown>;
      if (obj.plugins && typeof obj.plugins === "object" && !Array.isArray(obj.plugins)) {
        extractFromRecord(obj.plugins as Record<string, unknown>);
      } else {
        extractFromRecord(obj);
      }
    }
  } catch {
    // No installed_plugins.json on this machine
  }

  // 2. Standard ~/.claude/plugins/cache/<marketplace>/<plugin>/<version>
  try {
    const marketplaces = await fs.readdir(cacheDir, { withFileTypes: true });
    for (const mkt of marketplaces) {
      if (!mkt.isDirectory()) continue;
      const mktDir = path.join(cacheDir, mkt.name);
      const pluginDirs = await fs.readdir(mktDir, { withFileTypes: true }).catch(() => []);
      for (const pDir of pluginDirs) {
        if (!pDir.isDirectory()) continue;
        const pRoot = path.join(mktDir, pDir.name);
        const versions = await fs.readdir(pRoot, { withFileTypes: true }).catch(() => []);
        const versionDirs = versions.filter((v) => v.isDirectory()).sort((a, b) => b.name.localeCompare(a.name));
        if (versionDirs[0]) {
          addCandidate(pDir.name, path.join(pRoot, versionDirs[0].name));
        } else if (fsSync.existsSync(path.join(pRoot, "skills"))) {
          addCandidate(pDir.name, pRoot);
        }
      }
    }
  } catch {
    // No plugin cache directory
  }

  // 3. Enabled plugins in ~/.claude/settings.json resolved via known_marketplaces.json
  try {
    const settingsRaw = JSON.parse(await fs.readFile(settingsJsonPath, "utf8")) as {
      enabledPlugins?: Record<string, boolean>;
    };
    const enabled = settingsRaw.enabledPlugins ?? {};
    const enabledEntries = Object.entries(enabled).filter(([, on]) => on === true);
    if (enabledEntries.length > 0) {
      const kmRaw = JSON.parse(await fs.readFile(knownMarketplacesPath, "utf8")) as Record<
        string,
        { installLocation?: string }
      >;
      for (const [key] of enabledEntries) {
        const [pluginName, mktName] = key.split("@");
        if (!pluginName || !mktName) continue;
        const mktLoc = kmRaw[mktName]?.installLocation;
        if (!mktLoc) continue;
        for (const sub of ["plugins", "external_plugins"]) {
          const cand = path.join(mktLoc, sub, pluginName);
          if (fsSync.existsSync(cand)) {
            addCandidate(pluginName, cand);
          }
        }
      }
    }
  } catch {
    // No enabledPlugins in settings.json
  }

  const plugins = Array.from(foundMap.entries()).map(([installPath, name]) => ({
    name,
    installPath
  }));
  return { plugins, installedPluginsJsonPath, scannedPaths };
}

export async function readSkillCatalog(
  opts: ReadSkillCatalogOptions = {}
): Promise<SkillCatalogResult> {
  const rootDir = path.resolve(opts.rootDir ?? process.cwd());
  const runtimeRootDir = path.resolve(opts.runtimeRootDir ?? rootDir);
  const userClaudeDir = path.resolve(opts.userClaudeDir ?? path.join(os.homedir(), ".claude"));
  const displayViPath = path.resolve(
    opts.displayViPath ?? path.join(MODULE_DIR, "skill-display.vi.json")
  );

  const runtimeCfgPromise: Promise<AgentRuntimeConfig | null> = opts.skipRuntimeLookup
    ? Promise.resolve(null)
    : opts.runtimeConfigOverride
      ? Promise.resolve(opts.runtimeConfigOverride)
      : readAgentRuntime(runtimeRootDir)
          .then((r) => (r.exists ? r.config : null))
          .catch(() => buildDefaultAgentRuntime());

  const [displayViMap, runtimeCfg, pluginDisc] = await Promise.all([
    readDisplayViMap(displayViPath),
    runtimeCfgPromise,
    discoverInstalledPlugins(userClaudeDir)
  ]);

  const skills: SkillCatalogEntry[] = [];
  const seenIds = new Set<string>();

  // 1. Repo skills: skills/<group>/<name>/SKILL.md + tools.json
  const skillsRoot = path.join(rootDir, "skills");
  const groups = (await fs.readdir(skillsRoot, { withFileTypes: true }).catch(() => []))
    .filter((d) => d.isDirectory())
    .sort((a, b) => a.name.localeCompare(b.name));

  for (const grp of groups) {
    const grpDir = path.join(skillsRoot, grp.name);
    const skillDirs = (await fs.readdir(grpDir, { withFileTypes: true }).catch(() => []))
      .filter((d) => d.isDirectory())
      .sort((a, b) => a.name.localeCompare(b.name));

    for (const skDir of skillDirs) {
      const absDir = path.join(grpDir, skDir.name);
      const mdPath = path.join(absDir, "SKILL.md");
      const toolsPath = path.join(absDir, "tools.json");
      let mdContent: string;
      try {
        mdContent = await fs.readFile(mdPath, "utf8");
      } catch {
        continue;
      }

      const id = `${grp.name}/${skDir.name}`;
      const fm = parseSkillFrontmatter(mdContent);
      const sha256 = computeSkillSha256(mdContent);
      const displayEntry = displayViMap.get(id);

      let toolsJson: {
        agentOwner?: string;
        reviewerAgent?: string;
        allowedMcpTools?: string[];
        redLineLocks?: string[];
      } = {};
      try {
        toolsJson = JSON.parse(await fs.readFile(toolsPath, "utf8")) as typeof toolsJson;
      } catch {
        toolsJson = {};
      }

      const ownerStr = toolsJson.agentOwner ?? null;
      const rosterOwner = ownerStr ? getRosterByLegacyAgentId(ownerStr) : undefined;
      const shaExpected = displayEntry?.sha256CuaSkillLucViet ?? null;
      const stale = !displayEntry || shaExpected !== sha256;
      const ten = fm.name || skDir.name;
      const coFilePhu = await detectSkillDirHasExtraFiles(absDir);
      const attachment = evaluateRuntimeSkillAttachment(
        runtimeCfg,
        id,
        sha256,
        fm.disableModelInvocation
      );

      seenIds.add(id);
      skills.push({
        id,
        nguon: "REPO",
        ten,
        moTaGoc: fm.description,
        lamDuocGi: displayEntry?.lamDuocGi ?? fm.description,
        khiNaoDung: displayEntry?.khiNaoDung ?? "Dùng theo quy trình chuẩn của phòng ban.",
        chuSoHuu: ownerStr,
        chuSoHuuRoleId: rosterOwner?.roleId ?? null,
        nguoiChamCheo: toolsJson.reviewerAgent ?? null,
        toolDung: Array.isArray(toolsJson.allowedMcpTools) ? toolsJson.allowedMcpTools : [],
        khoaDo: Array.isArray(toolsJson.redLineLocks) ? toolsJson.redLineLocks : [],
        sha256,
        sha256CuaSkillLucViet: shaExpected,
        moTaCoTheDaCu: stale,
        dangNapVaoAgentThat: attachment.dangNapVaoAgentThat,
        ganVaoCacVai: attachment.ganVaoCacVai,
        vaiDangNapHopLe: attachment.vaiDangNapHopLe,
        vaiCanXacNhanLai: attachment.vaiCanXacNhanLai,
        disableModelInvocation: fm.disableModelInvocation,
        coFilePhu,
        canhBaoFilePhu: coFilePhu ? EXTRA_SKILL_FILES_WARNING_VI : null,
        sourcePath: `skills/${id}/SKILL.md`
      });
    }
  }

  // 2. User skills: ~/.claude/skills/**/SKILL.md
  const userSkillsDir = path.join(userClaudeDir, "skills");
  const userSkillsDirExists = fsSync.existsSync(userSkillsDir);
  if (userSkillsDirExists) {
    const userSkillDirs = await findSkillMdDirsRecursive(userSkillsDir, 3);
    for (const skDir of userSkillDirs) {
      const mdPath = path.join(skDir, "SKILL.md");
      let mdContent: string;
      try {
        mdContent = await fs.readFile(mdPath, "utf8");
      } catch {
        continue;
      }
      const rel = path.relative(userSkillsDir, skDir).replace(/\\/g, "/");
      const fm = parseSkillFrontmatter(mdContent);
      const ten = fm.name || path.basename(skDir);
      const id = `user:${rel}`;
      if (seenIds.has(id)) continue;
      seenIds.add(id);

      const sha256 = computeSkillSha256(mdContent);
      const coFilePhu = await detectSkillDirHasExtraFiles(skDir);
      const attachment = evaluateRuntimeSkillAttachment(
        runtimeCfg,
        id,
        sha256,
        fm.disableModelInvocation
      );

      skills.push({
        id,
        nguon: "USER",
        ten,
        moTaGoc: fm.description,
        lamDuocGi: fm.description || "(Skill cá nhân không có mô tả)",
        khiNaoDung: "Skill người dùng ngoài kho — xem mô tả gốc trước khi dùng.",
        chuSoHuu: null,
        chuSoHuuRoleId: null,
        nguoiChamCheo: null,
        toolDung: [],
        khoaDo: [],
        sha256,
        sha256CuaSkillLucViet: null,
        moTaCoTheDaCu: false,
        dangNapVaoAgentThat: attachment.dangNapVaoAgentThat,
        ganVaoCacVai: attachment.ganVaoCacVai,
        vaiDangNapHopLe: attachment.vaiDangNapHopLe,
        vaiCanXacNhanLai: attachment.vaiCanXacNhanLai,
        disableModelInvocation: fm.disableModelInvocation,
        coFilePhu,
        canhBaoFilePhu: coFilePhu ? EXTRA_SKILL_FILES_WARNING_VI : null,
        sourcePath: mdPath
      });
    }
  }

  // 3. Installed plugin skills (e.g. superpowers if installed in Claude plugins)
  for (const plugin of pluginDisc.plugins) {
    const pluginSkillsRoot = path.join(plugin.installPath, "skills");
    const searchRoot = fsSync.existsSync(pluginSkillsRoot)
      ? pluginSkillsRoot
      : plugin.installPath;
    const pluginSkillDirs = await findSkillMdDirsRecursive(searchRoot, 3);
    const nguon: SkillSourceKind = `PLUGIN:${plugin.name}`;

    for (const skDir of pluginSkillDirs) {
      const mdPath = path.join(skDir, "SKILL.md");
      let mdContent: string;
      try {
        mdContent = await fs.readFile(mdPath, "utf8");
      } catch {
        continue;
      }
      const fm = parseSkillFrontmatter(mdContent);
      const ten = fm.name || path.basename(skDir);
      const id = `plugin:${plugin.name}:${ten}`;
      if (seenIds.has(id)) continue;
      seenIds.add(id);

      const sha256 = computeSkillSha256(mdContent);
      const coFilePhu = await detectSkillDirHasExtraFiles(skDir);
      const attachment = evaluateRuntimeSkillAttachment(
        runtimeCfg,
        id,
        sha256,
        fm.disableModelInvocation
      );

      skills.push({
        id,
        nguon,
        ten,
        moTaGoc: fm.description,
        lamDuocGi: fm.description || `(Skill từ plugin ${plugin.name})`,
        khiNaoDung: `Skill từ plugin ${plugin.name} — xem mô tả gốc trước khi dùng.`,
        chuSoHuu: null,
        chuSoHuuRoleId: null,
        nguoiChamCheo: null,
        toolDung: [],
        khoaDo: [],
        sha256,
        sha256CuaSkillLucViet: null,
        moTaCoTheDaCu: false,
        dangNapVaoAgentThat: attachment.dangNapVaoAgentThat,
        ganVaoCacVai: attachment.ganVaoCacVai,
        vaiDangNapHopLe: attachment.vaiDangNapHopLe,
        vaiCanXacNhanLai: attachment.vaiCanXacNhanLai,
        disableModelInvocation: fm.disableModelInvocation,
        coFilePhu,
        canhBaoFilePhu: coFilePhu ? EXTRA_SKILL_FILES_WARNING_VI : null,
        sourcePath: mdPath
      });
    }
  }

  const repoCount = skills.filter((s) => s.nguon === "REPO").length;
  const userCount = skills.filter((s) => s.nguon === "USER").length;
  const pluginCount = skills.filter((s) => s.nguon.startsWith("PLUGIN:")).length;
  const loadedIntoRealAgentCount = skills.filter((s) => s.dangNapVaoAgentThat).length;

  const discoveryNote =
    pluginDisc.plugins.length === 0
      ? "Chưa thấy plugin nào đã cài trên máy."
      : `Tìm thấy ${pluginDisc.plugins.length} plugin đã cài (${pluginDisc.plugins.map((p) => p.name).join(", ")}).`;

  return {
    generatedAt: new Date().toISOString(),
    totalCount: skills.length,
    repoCount,
    userCount,
    pluginCount,
    loadedIntoRealAgentCount,
    pluginDiscovery: {
      userSkillsDir,
      userSkillsDirExists,
      pluginsBaseDir: path.join(userClaudeDir, "plugins"),
      installedPluginsJsonPath: pluginDisc.installedPluginsJsonPath,
      installedPluginsFound: pluginDisc.plugins,
      scannedPluginPaths: pluginDisc.scannedPaths,
      note: discoveryNote
    },
    skills
  };
}
