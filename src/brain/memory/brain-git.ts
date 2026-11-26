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

  await runBrainGit(ref, ["add", "-A"]);
  await runBrainGit(ref, [
    "commit",
    "--allow-empty",
    "-m",
    "chore: init isolated brand brain vault"
  ]);
}

export async function commitBrainLearnPass(
  ref: ResolvedBrandRef,
  counts: { factsAdded: number; wikiAdded: number; questionsAdded: number }
): Promise<string | null> {
  await initBrainGitForBrand(ref);

  await runBrainGit(ref, ["add", "-A"]);
  const stagedDiff = await runBrainGit(ref, ["diff", "--cached", "--quiet"]);
  if (stagedDiff.exitCode === 0) {
    // Nothing changed on disk -> no empty learn commit
    return null;
  }

  const msg = `learn: +${counts.factsAdded} fact +${counts.wikiAdded} wiki +${counts.questionsAdded} question`;
  const commitRes = await runBrainGit(ref, ["commit", "-m", msg]);
  if (commitRes.exitCode !== 0) {
    throw new Error(`Failed to commit brain learn pass: ${commitRes.stderr}`);
  }

  const headRes = await runBrainGit(ref, ["rev-parse", "HEAD"]);
  return headRes.stdout.trim() || null;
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
 * Runs `git revert` on the latest un-reverted `learn:` commit in `.brain-git`,
 * then rebuilds `memory/MEMORY.md` via `rebuildMemoryIndex`.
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

  const targetLearn = entries.find(
    (e) => e.subject.startsWith("learn:") && !revertedSet.has(e.hash.toLowerCase())
  );

  if (!targetLearn) {
    throw new Error("NO_LEARN_COMMIT_TO_UNDO: Chưa có lượt học (commit learn:) nào để hoàn tác.");
  }

  const revertRes = await runBrainGit(ref, ["revert", "--no-edit", targetLearn.hash]);
  if (revertRes.exitCode !== 0) {
    await runBrainGit(ref, ["revert", "--abort"]);
    throw new Error(`GIT_REVERT_FAILED: Không thể hoàn tác commit ${targetLearn.hash}: ${revertRes.stderr}`);
  }

  const rebuilt = await rebuildMemoryIndex(ref);
  await runBrainGit(ref, ["add", "memory/MEMORY.md"]);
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
