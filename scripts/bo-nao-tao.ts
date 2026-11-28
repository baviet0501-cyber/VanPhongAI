import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { readVanPhongConfig } from "../office3d/server/mausbot-bridge.js";

const execFileAsync = promisify(execFile);

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(MODULE_DIR, "..");

export interface TaoBoNaoOptions {
  rootDir?: string;
  targetDir?: string;
  templateDir?: string;
}

export interface TaoBoNaoResult {
  dir: string;
  daTao: string[];
  daBoQua: string[];
  gitDaKhoiTao: boolean;
}

async function listTemplateFiles(
  baseDir: string,
  relPrefix = ""
): Promise<Array<{ relPath: string; absPath: string }>> {
  const entries = await fs.readdir(path.join(baseDir, relPrefix), { withFileTypes: true });
  const files: Array<{ relPath: string; absPath: string }> = [];

  for (const entry of entries) {
    const relPath = relPrefix ? path.join(relPrefix, entry.name) : entry.name;
    const absPath = path.join(baseDir, relPath);
    if (entry.isDirectory()) {
      files.push(...(await listTemplateFiles(baseDir, relPath)));
    } else if (entry.isFile()) {
      files.push({ relPath, absPath });
    }
  }
  return files.sort((a, b) => a.relPath.localeCompare(b.relPath));
}

async function exists(targetPath: string): Promise<boolean> {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

export async function taoBoNao(options: TaoBoNaoOptions = {}): Promise<TaoBoNaoResult> {
  const rootDir = path.resolve(options.rootDir ?? REPO_ROOT);
  const templateDir = path.resolve(options.templateDir ?? path.join(rootDir, "mau-bo-nao"));

  let targetDir = options.targetDir;
  if (!targetDir) {
    const cfg = await readVanPhongConfig(rootDir);
    targetDir = cfg.boNao?.dir;
  }
  if (!targetDir || !path.isAbsolute(targetDir)) {
    throw new Error(
      "Chưa cấu hình đường dẫn tuyệt đối boNao.dir trong workspace/vanphongai.config.json."
    );
  }
  const resolvedTarget = path.resolve(targetDir);
  await fs.mkdir(resolvedTarget, { recursive: true });

  const templateFiles = await listTemplateFiles(templateDir);
  const daTao: string[] = [];
  const daBoQua: string[] = [];

  for (const item of templateFiles) {
    const dest = path.join(resolvedTarget, item.relPath);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    const content = await fs.readFile(item.absPath);
    try {
      await fs.writeFile(dest, content, { flag: "wx" });
      daTao.push(item.relPath);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code === "EEXIST") {
        daBoQua.push(item.relPath);
      } else {
        throw err;
      }
    }
  }

  let gitDaKhoiTao = false;
  if (!(await exists(path.join(resolvedTarget, ".git")))) {
    await execFileAsync("git", ["init"], {
      cwd: resolvedTarget,
      timeout: 15_000,
      windowsHide: true
    });
    gitDaKhoiTao = true;
  }

  return {
    dir: resolvedTarget,
    daTao,
    daBoQua,
    gitDaKhoiTao
  };
}

const isDirectEntry =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectEntry) {
  taoBoNao()
    .then((res) => {
      console.log(`Bộ não tại: ${res.dir}`);
      console.log(`  Đã tạo mới: ${res.daTao.length} file`);
      console.log(`  Đã có sẵn (giữ nguyên): ${res.daBoQua.length} file`);
      console.log(`  Kho git: ${res.gitDaKhoiTao ? "vừa khởi tạo" : "đã có sẵn"}`);
    })
    .catch((err: unknown) => {
      console.error(
        "Không thể tạo Bộ não:",
        err instanceof Error ? err.message : String(err)
      );
      process.exit(1);
    });
}
