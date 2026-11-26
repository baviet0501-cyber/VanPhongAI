import fs from "node:fs/promises";
import path from "node:path";

export class BrandIsolationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BrandIsolationError";
  }
}

const VALID_SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export interface BrandPaths {
  brandSlug: string;
  brandRoot: string;
  inputDir: string;
  ssotDir: string;
  sourcesDir: string;
  wikiDir: string;
  memoryDir: string;
  factsDir: string;
  dataCacheDir: string;
  goldSamplesDir: string;
  proposalsDir: string;
  campaignsDir: string;
  pendingApprovalsDir: string;
  historyDir: string;
  distDir: string;
  all1ChatKbDir: string;
  workflowBatchesDir: string;
}

export function assertValidBrandSlug(brandSlug: string): void {
  if (!VALID_SLUG_REGEX.test(brandSlug)) {
    throw new BrandIsolationError(
      `Invalid brand slug "${brandSlug}". Must match lowercase kebab-case /^[a-z0-9]+(?:-[a-z0-9]+)*$/.`
    );
  }
}

export function getBrandPaths(rootDir: string, brandSlug: string): BrandPaths {
  assertValidBrandSlug(brandSlug);
  const brandsBase = path.resolve(rootDir, "workspace", "brands");
  const brandRoot = path.resolve(brandsBase, brandSlug);

  const rel = path.relative(brandsBase, brandRoot);
  if (rel.startsWith("..") || path.isAbsolute(rel) || rel !== brandSlug) {
    throw new BrandIsolationError(`Brand root escaped workspace/brands: ${brandRoot}`);
  }

  return {
    brandSlug,
    brandRoot,
    inputDir: path.join(brandRoot, "input"),
    ssotDir: path.join(brandRoot, "ssot"),
    sourcesDir: path.join(brandRoot, "sources"),
    wikiDir: path.join(brandRoot, "wiki"),
    memoryDir: path.join(brandRoot, "memory"),
    factsDir: path.join(brandRoot, "memory", "facts"),
    dataCacheDir: path.join(brandRoot, "memory", "data-cache"),
    goldSamplesDir: path.join(brandRoot, "memory", "gold-samples"),
    proposalsDir: path.join(brandRoot, "proposals"),
    campaignsDir: path.join(brandRoot, "campaigns"),
    pendingApprovalsDir: path.join(brandRoot, "campaigns", "pending-approvals"),
    historyDir: path.join(brandRoot, ".history"),
    distDir: path.join(brandRoot, "dist"),
    all1ChatKbDir: path.join(brandRoot, "dist", "all1-chat-kb"),
    workflowBatchesDir: path.join(brandRoot, "dist", "workflow-batches")
  };
}

export async function initBrandVault(rootDir: string, brandSlug: string): Promise<BrandPaths> {
  const paths = getBrandPaths(rootDir, brandSlug);
  // Note: ssot/resolutions/ is intentionally NOT created here — only created after Owner approves a conflict resolution!
  const dirsToCreate = [
    paths.inputDir,
    paths.ssotDir,
    paths.sourcesDir,
    paths.wikiDir,
    paths.memoryDir,
    paths.factsDir,
    paths.dataCacheDir,
    paths.goldSamplesDir,
    paths.proposalsDir,
    paths.campaignsDir,
    paths.pendingApprovalsDir,
    paths.historyDir,
    paths.distDir,
    paths.all1ChatKbDir,
    paths.workflowBatchesDir
  ];

  await Promise.all(dirsToCreate.map((dir) => fs.mkdir(dir, { recursive: true })));
  const { initBrainGitForBrand } = await import("./memory/brain-git.js");
  await initBrainGitForBrand({ rootDir, brandSlug });
  return paths;
}

export async function setActiveBrand(rootDir: string, brandSlug: string): Promise<void> {
  assertValidBrandSlug(brandSlug);
  const brandsDir = path.resolve(rootDir, "workspace", "brands");
  const brandRoot = path.join(brandsDir, brandSlug);
  try {
    const stat = await fs.stat(brandRoot);
    if (!stat.isDirectory()) {
      throw new BrandIsolationError(`Brand folder does not exist: ${brandSlug}`);
    }
  } catch (err) {
    if (err instanceof BrandIsolationError) throw err;
    throw new BrandIsolationError(`Brand folder does not exist: ${brandSlug}`);
  }

  const activeFile = path.join(brandsDir, "active.json");
  await fs.writeFile(
    activeFile,
    JSON.stringify({ activeBrand: brandSlug, updatedAt: new Date().toISOString() }, null, 2),
    "utf8"
  );
}

export async function getActiveBrand(rootDir: string): Promise<string> {
  const activeFile = path.resolve(rootDir, "workspace", "brands", "active.json");
  let raw: string;
  try {
    raw = await fs.readFile(activeFile, "utf8");
  } catch {
    throw new BrandIsolationError("No activeBrand configured in workspace/brands/active.json.");
  }
  const parsed = JSON.parse(raw) as { activeBrand?: unknown };
  if (typeof parsed.activeBrand !== "string") {
    throw new BrandIsolationError("Malformed workspace/brands/active.json.");
  }
  assertValidBrandSlug(parsed.activeBrand);
  return parsed.activeBrand;
}

export function resolveBrandPath(
  rootDir: string,
  activeBrand: string,
  relativeTarget: string
): string {
  const { brandRoot } = getBrandPaths(rootDir, activeBrand);
  if (path.isAbsolute(relativeTarget)) {
    throw new BrandIsolationError(
      `Absolute target path "${relativeTarget}" is forbidden inside Brand Vault.`
    );
  }

  const resolved = path.resolve(brandRoot, relativeTarget);
  const rel = path.relative(brandRoot, resolved);
  if (rel === "" || rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new BrandIsolationError(
      `Cross-brand or parent traversal blocked: "${relativeTarget}" escapes brand "${activeBrand}".`
    );
  }
  return resolved;
}

export async function snapshotSsotFile(
  brandRoot: string,
  ssotRelPath: string,
  reason: string
): Promise<string> {
  const normalizedRel = ssotRelPath.replace(/\\/g, "/");
  if (!normalizedRel.startsWith("ssot/") || normalizedRel.includes("..")) {
    throw new BrandIsolationError(`snapshotSsotFile only accepts files inside ssot/: ${ssotRelPath}`);
  }

  const sourceAbs = path.resolve(brandRoot, normalizedRel);
  const content = await fs.readFile(sourceAbs, "utf8");
  const dateFolder = new Date().toISOString().slice(0, 10);
  const safeReason = reason.replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 40) || "snapshot";
  const destDir = path.join(brandRoot, ".history", dateFolder);
  await fs.mkdir(destDir, { recursive: true });

  const baseName = path.basename(sourceAbs);
  const backupPath = path.join(destDir, `${Date.now()}-${safeReason}-${baseName}`);
  await fs.writeFile(backupPath, content, "utf8");
  return backupPath;
}
