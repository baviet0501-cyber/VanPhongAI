import crypto from "node:crypto";
import fsSync from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getRosterByLegacyAgentId, type RealRoleId } from "./agent-roster.js";

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));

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
  disableModelInvocation: boolean;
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
  userClaudeDir?: string;
  displayViPath?: string;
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
function sha256Utf8(content: string): string {
  const normalized = content.replace(/\r\n/g, "\n");
  return crypto.createHash("sha256").update(normalized, "utf8").digest("hex");
}

async function readInstalledSubagentLoadedSkills(
  rootDir: string
): Promise<Map<string, Set<string>>> {
  // Inspect .claude/agents/*.md to determine accurately whether any real subagent
  // has BOTH `Skill` in `tools:` AND `skills:` declared in frontmatter.
  const loadedBySkillName = new Map<string, Set<string>>();
  const agentsDir = path.join(rootDir, ".claude", "agents");
  let entries: fsSync.Dirent[] = [];
  try {
    entries = await fs.readdir(agentsDir, { withFileTypes: true });
  } catch {
    return loadedBySkillName;
  }

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
    try {
      const raw = await fs.readFile(path.join(agentsDir, entry.name), "utf8");
      const fmMatch = /^---\r?\n([\s\S]*?)\r?\n---/.exec(raw);
      if (!fmMatch?.[1]) continue;
      const block = fmMatch[1];

      const nameLine = /^name:\s*(.+)$/m.exec(block)?.[1]?.trim() ?? entry.name.replace(/\.md$/, "");
      const toolsLine = /^tools:\s*(.+)$/m.exec(block)?.[1] ?? "";
      const hasSkillTool = toolsLine
        .split(",")
        .map((t) => t.trim())
        .includes("Skill");
      if (!hasSkillTool) continue;

      const skillsLineMatch = /^skills:\s*(.*)$/m.exec(block);
      if (!skillsLineMatch) continue;

      const declaredSkills: string[] = [];
      const inlineVal = (skillsLineMatch[1] ?? "").trim();
      if (inlineVal) {
        const cleaned = inlineVal.replace(/^\[|\]$/g, "");
        for (const item of cleaned.split(",")) {
          const s = unquoteYamlValue(item);
          if (s) declaredSkills.push(s);
        }
      } else {
        const lines = block.split(/\r?\n/);
        const startIdx = lines.findIndex((l) => /^skills:\s*$/.test(l.trim()));
        if (startIdx >= 0) {
          for (let i = startIdx + 1; i < lines.length; i++) {
            const line = lines[i] ?? "";
            const bullet = /^\s*-\s+(.+)$/.exec(line);
            if (bullet?.[1]) {
              const s = unquoteYamlValue(bullet[1]);
              if (s) declaredSkills.push(s);
            } else if (/^\S/.test(line)) {
              break;
            }
          }
        }
      }

      for (const skillRef of declaredSkills) {
        const set = loadedBySkillName.get(skillRef) ?? new Set<string>();
        set.add(nameLine);
        loadedBySkillName.set(skillRef, set);
      }
    } catch {
      // Ignore unreadable subagent definition
    }
  }

  return loadedBySkillName;
}

function isSkillLoadedInRealAgent(
  loadedMap: Map<string, Set<string>>,
  skillId: string,
  skillName: string,
  nguon: SkillSourceKind
): boolean {
  if (loadedMap.size === 0) return false;
  if (loadedMap.has(skillId) || loadedMap.has(skillName)) return true;
  if (nguon.startsWith("PLUGIN:")) {
    const pluginName = nguon.slice("PLUGIN:".length);
    if (loadedMap.has(`${pluginName}:${skillName}`)) return true;
  }
  return false;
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
  const userClaudeDir = path.resolve(opts.userClaudeDir ?? path.join(os.homedir(), ".claude"));
  const displayViPath = path.resolve(
    opts.displayViPath ?? path.join(MODULE_DIR, "skill-display.vi.json")
  );

  const [displayViMap, loadedMap, pluginDisc] = await Promise.all([
    readDisplayViMap(displayViPath),
    readInstalledSubagentLoadedSkills(rootDir),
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
      const sha256 = sha256Utf8(mdContent);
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
        dangNapVaoAgentThat: isSkillLoadedInRealAgent(loadedMap, id, ten, "REPO"),
        disableModelInvocation: fm.disableModelInvocation,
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
        sha256: sha256Utf8(mdContent),
        sha256CuaSkillLucViet: null,
        moTaCoTheDaCu: false,
        dangNapVaoAgentThat: isSkillLoadedInRealAgent(loadedMap, id, ten, "USER"),
        disableModelInvocation: fm.disableModelInvocation,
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
        sha256: sha256Utf8(mdContent),
        sha256CuaSkillLucViet: null,
        moTaCoTheDaCu: false,
        dangNapVaoAgentThat: isSkillLoadedInRealAgent(loadedMap, id, ten, nguon),
        disableModelInvocation: fm.disableModelInvocation,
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
