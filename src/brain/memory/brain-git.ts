import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import {
  parseBrandMemoryRef,
  rebuildMemoryIndex,
  safeBrandPath,
  type BrandMemoryRef,
  type ResolvedBrandRef
} from "./index.js";

const execFileAsync = promisify(execFile);

export type BrainCommitPrefix = "learn" | "owner" | "data";

const BRAIN_GITIGNORE_CONTENT = [
  "# Isolated Brand Brain Git Allowlist (.brain-git)",
  "# Ignore everything by default",
  "*",
  "",
  "# Allow traversing ONLY permitted text knowledge & memory directories",
  "!sources/",
  "!sources/**/",
  "!wiki/",
  "!wiki/**/",
  "!memory/",
  "!memory/**/",
  "!proposals/",
  "!proposals/**/",
  "!ssot/",
  "!ssot/resolutions/",
  "!ssot/resolutions/**/",
  "!agents/",
  "!agents/*/",
  "",
  "# Whitelist ONLY *.md, *.json, *.csv inside permitted folders",
  "!.gitignore",
  "!sources/**/*.md",
  "!sources/**/*.json",
  "!sources/**/*.csv",
  "!wiki/**/*.md",
  "!wiki/**/*.json",
  "!wiki/**/*.csv",
  "!memory/**/*.md",
  "!memory/**/*.json",
  "!memory/**/*.csv",
  "!proposals/**/*.md",
  "!proposals/**/*.json",
  "!proposals/**/*.csv",
  "!ssot/resolutions/**/*.md",
  "!agents/*/playbook.md",
  "!agents/*/tracker.csv",
  "",
  "# Hard-block binary media, build outputs, locks, staged uploads, and run logs",
  ".brain-git/",
  "dist/",
  "campaigns/",
  "campaigns/staged-media/",
  "agents/*/runs*",
  "agents/*/.history/",
  "memory/.curator.lock",
  "*.png",
  "*.jpg",
  "*.jpeg",
  "*.gif",
  "*.webp",
  "*.mp4",
  "*.mov",
  "*.avi",
  "*.mkv",
  "*.mp3",
  "*.wav",
  "*.zip",
  "*.pdf",
  ""
].join("\n");

function gitEnv(): NodeJS.ProcessEnv {
  return {
    ...process.env,
    LC_ALL: "C",
    LANG: "C",
    LANGUAGE: "C",
    GIT_TERMINAL_PROMPT: "0"
  };
}

export async function runBrainGit(
  ref: ResolvedBrandRef,
  args: string[]
): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  // Guard: NEVER allow push or remote addition on isolated local brain git!
  const subCmd = args[0]?.toLowerCase() ?? "";
  if (subCmd === "push" || (subCmd === "remote" && args[1] && args[1] !== "-v")) {
    throw new Error("BRAIN_GIT_LOCAL_ONLY: .brain-git forbids remote configuration and git push.");
  }
  if (subCmd === "add" && args.some((a) => a === "-A" || a === "--all" || a === ".")) {
    throw new Error(
      "BRAIN_GIT_EXPLICIT_ADD_ONLY: Cấm dùng 'git add -A / --all / .'; phải chỉ định đúng danh sách file cần commit."
    );
  }

  const brandRoot = path.dirname(safeBrandPath(ref, ".gitignore"));
  try {
    const { stdout, stderr } = await execFileAsync(
      "git",
      ["--git-dir=.brain-git", "--work-tree=.", ...args],
      {
        cwd: brandRoot,
        env: gitEnv(),
        windowsHide: true,
        maxBuffer: 10 * 1024 * 1024
      }
    );
    return { stdout: String(stdout), stderr: String(stderr), exitCode: 0 };
  } catch (err) {
    const e = err as { code?: number; stdout?: string; stderr?: string; message?: string };
    return {
      stdout: String(e.stdout ?? ""),
      stderr: String(e.stderr ?? e.message ?? ""),
      exitCode: typeof e.code === "number" ? e.code : 1
    };
  }
}

export async function initBrainGitForBrand(brand: BrandMemoryRef): Promise<void> {
  const ref = parseBrandMemoryRef(brand);
  const gitignorePath = safeBrandPath(ref, ".gitignore");
  await fs.writeFile(gitignorePath, BRAIN_GITIGNORE_CONTENT, "utf8");

  const memoryIndexPath = safeBrandPath(ref, "memory/MEMORY.md");
  try {
    await fs.access(memoryIndexPath);
  } catch {
    await rebuildMemoryIndex(ref);
  }

  const headCheck = await runBrainGit(ref, ["rev-parse", "--verify", "HEAD"]);
  if (headCheck.exitCode === 0) {
    return;
  }

  await runBrainGit(ref, ["init"]);
  await runBrainGit(ref, ["config", "user.name", "VanPhongAI Brain"]);
  await runBrainGit(ref, ["config", "user.email", "brain@vanphongai.local"]);
  await runBrainGit(ref, ["config", "commit.gpgsign", "false"]);
  await runBrainGit(ref, ["config", "core.autocrlf", "false"]);

  await runBrainGit(ref, ["add", "--", ".gitignore", "memory/MEMORY.md"]);
  await runBrainGit(ref, [
    "commit",
    "--allow-empty",
    "-m",
    "chore: init isolated brand brain vault"
  ]);
}

function normalizeExplicitFiles(ref: ResolvedBrandRef, files: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of files) {
    const clean = String(raw ?? "")
      .replace(/\\/g, "/")
      .replace(/^\/+/, "")
      .trim();
    if (!clean) continue;
    // Verify containment inside brand root via safeBrandPath
    safeBrandPath(ref, clean);
    if (!seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

/**
 * Commits ONLY the explicitly listed relative paths under one of the 3 prefixes:
 * - `learn:` (automatic curation of facts / wiki / open questions — NEVER `revoked-ledger.json`)
 * - `owner:` (human owner approvals, rejections, `revoked-ledger.json`, resolutions, overrides)
 * - `data:` (closed-period `memory/data-cache/{source}_{YYYY-MM}.md` snapshots)
 */
export async function commitBrainFiles(
  brand: BrandMemoryRef,
  opts: {
    prefix: BrainCommitPrefix;
    summary: string;
    files: string[];
  }
): Promise<string | null> {
  const ref = parseBrandMemoryRef(brand);
  await initBrainGitForBrand(ref);

  const normalizedFiles = normalizeExplicitFiles(ref, opts.files);
  if (normalizedFiles.length === 0) {
    return null;
  }

  if (
    opts.prefix === "learn" &&
    normalizedFiles.some((f) => f === "memory/revoked-ledger.json" || f.endsWith("/revoked-ledger.json"))
  ) {
    throw new Error(
      "LEARN_COMMIT_FORBIDS_REVOKED_LEDGER: Commit 'learn:' tuyệt đối không được chứa memory/revoked-ledger.json."
    );
  }

  // Filter to files that exist on disk or are already tracked in git index
  const stageableFiles: string[] = [];
  for (const rel of normalizedFiles) {
    try {
      await fs.access(safeBrandPath(ref, rel));
      stageableFiles.push(rel);
    } catch {
      const ls = await runBrainGit(ref, ["ls-files", "--error-unmatch", "--", rel]);
      if (ls.exitCode === 0) {
        stageableFiles.push(rel);
      }
    }
  }

  if (stageableFiles.length === 0) {
    return null;
  }

  const addRes = await runBrainGit(ref, ["add", "--", ...stageableFiles]);
  if (addRes.exitCode !== 0) {
    throw new Error(`Failed to stage explicit brain files: ${addRes.stderr}`);
  }

  const stagedDiff = await runBrainGit(ref, ["diff", "--cached", "--quiet"]);
  if (stagedDiff.exitCode === 0) {
    return null;
  }

  const msg = `${opts.prefix}: ${opts.summary.trim()}`;
  const commitRes = await runBrainGit(ref, ["commit", "-m", msg]);
  if (commitRes.exitCode !== 0) {
    throw new Error(`Failed to commit brain ${opts.prefix} pass: ${commitRes.stderr}`);
  }

  const headRes = await runBrainGit(ref, ["rev-parse", "HEAD"]);
  return headRes.stdout.trim() || null;
}

export async function commitBrainLearnPass(
  ref: ResolvedBrandRef,
  counts: { factsAdded: number; wikiAdded: number; questionsAdded: number },
  files: string[]
): Promise<string | null> {
  const safeLearnFiles = files.filter(
    (f) => f !== "memory/revoked-ledger.json" && !f.endsWith("/revoked-ledger.json")
  );
  return commitBrainFiles(ref, {
    prefix: "learn",
    summary: `+${counts.factsAdded} fact +${counts.wikiAdded} wiki +${counts.questionsAdded} question`,
    files: safeLearnFiles
  });
}

export async function commitBrainOwnerPass(
  brand: BrandMemoryRef,
  summary: string,
  files: string[]
): Promise<string | null> {
  return commitBrainFiles(brand, {
    prefix: "owner",
    summary,
    files
  });
}

export async function commitBrainDataPass(
  brand: BrandMemoryRef,
  summary: string,
  files: string[]
): Promise<string | null> {
  return commitBrainFiles(brand, {
    prefix: "data",
    summary,
    files
  });
}

export interface BrainCommitInfo {
  hash: string;
  subject: string;
  committedAt: string;
}

export async function listBrainLearnCommits(
  brand: BrandMemoryRef,
  limit = 20
): Promise<BrainCommitInfo[]> {
  const ref = parseBrandMemoryRef(brand);
  await initBrainGitForBrand(ref);

  const logRes = await runBrainGit(ref, [
    "log",
    "--grep=^learn:",
    `-n`,
    String(limit),
    "--format=%H%x09%s%x09%cI"
  ]);
  if (logRes.exitCode !== 0 || !logRes.stdout.trim()) {
    return [];
  }

  return logRes.stdout
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [hash = "", subject = "", committedAt = ""] = line.split("\t");
      return { hash, subject, committedAt };
    });
}

export interface UndoLearnResult {
  undoneCommitHash: string;
  undoneSubject: string;
  revertCommitHash: string;
  activeFactCount: number;
}

/**
 * Step 3 — `undoLastLearn(brand)`
 * Reverts ONLY the latest un-reverted `learn:` commit in `.brain-git` (skipping `owner:` and `data:`),
 * refuses if that commit touches `memory/revoked-ledger.json`, and rebuilds `memory/MEMORY.md`.
 */
export async function undoLastLearn(brand: BrandMemoryRef): Promise<UndoLearnResult> {
  const ref = parseBrandMemoryRef(brand);
  await initBrainGitForBrand(ref);

  const fullLog = await runBrainGit(ref, [
    "log",
    "-n",
    "100",
    "--format=%H%x1f%s%x1f%b%x1e"
  ]);
  if (fullLog.exitCode !== 0) {
    throw new Error(`Cannot read .brain-git log: ${fullLog.stderr}`);
  }

  const revertedSet = new Set<string>();
  const entries = fullLog.stdout
    .split("\x1e")
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk) => {
      const [hash = "", subject = "", body = ""] = chunk.split("\x1f");
      const revertMatch = /This reverts commit ([0-9a-f]{40})\./i.exec(body);
      if (revertMatch?.[1]) {
        revertedSet.add(revertMatch[1].toLowerCase());
      }
      return { hash: hash.trim(), subject: subject.trim() };
    });

  // Strictly match ONLY `learn:` commits (never `owner:` or `data:`)
  const targetLearn = entries.find(
    (e) => e.subject.startsWith("learn:") && !revertedSet.has(e.hash.toLowerCase())
  );

  if (!targetLearn) {
    throw new Error("NO_LEARN_COMMIT_TO_UNDO: Chưa có lượt học (commit learn:) nào để hoàn tác.");
  }

  // Hard guard: Refuse if the target `learn:` commit touches `memory/revoked-ledger.json`!
  const showFiles = await runBrainGit(ref, [
    "show",
    "--name-only",
    "--pretty=format:",
    targetLearn.hash
  ]);
  const touchedInCommit = showFiles.stdout
    .split(/\r?\n/)
    .map((s) => s.trim().replace(/\\/g, "/"))
    .filter(Boolean);
  if (
    touchedInCommit.some(
      (f) => f === "memory/revoked-ledger.json" || f.endsWith("/revoked-ledger.json")
    )
  ) {
    throw new Error(
      `UNDO_TOUCHES_REVOKED_LEDGER: Từ chối hoàn tác commit ${targetLearn.hash} vì có chạm tới memory/revoked-ledger.json.`
    );
  }

  const revertRes = await runBrainGit(ref, ["revert", "--no-edit", targetLearn.hash]);
  if (revertRes.exitCode !== 0) {
    await runBrainGit(ref, ["revert", "--abort"]);
    throw new Error(
      `GIT_REVERT_FAILED: Không thể hoàn tác commit ${targetLearn.hash}: ${revertRes.stderr}`
    );
  }

  const rebuilt = await rebuildMemoryIndex(ref);
  await runBrainGit(ref, ["add", "--", "memory/MEMORY.md"]);
  const postRebuildDiff = await runBrainGit(ref, ["diff", "--cached", "--quiet"]);
  if (postRebuildDiff.exitCode !== 0) {
    await runBrainGit(ref, ["commit", "--amend", "--no-edit"]);
  }

  const newHead = await runBrainGit(ref, ["rev-parse", "HEAD"]);
  return {
    undoneCommitHash: targetLearn.hash,
    undoneSubject: targetLearn.subject,
    revertCommitHash: newHead.stdout.trim(),
    activeFactCount: rebuilt.activeFactCount
  };
}
