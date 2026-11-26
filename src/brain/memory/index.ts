import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {
  BrandIsolationError,
  assertValidBrandSlug,
  getActiveBrand,
  resolveBrandPath
} from "../vault.js";
import type { SpecialistAgentId } from "../../agents/agent-workspace.js";
import {
  FactDocumentSchema,
  hasLearnLockInMarkdown,
  isValidFactSource,
  parseFactMarkdown,
  serializeFactMarkdown,
  type FactDocument,
  type FactEvidence,
  type FactType
} from "./fact-schema.js";
import {
  foldVietnameseText,
  isSimilarToRevokedText,
  sanitizeSource,
  scanMemorySecrets,
  slugifyMemoryKey
} from "./security-guards.js";

import { commitBrainDataPass, commitBrainLearnPass } from "./brain-git.js";
export * from "./fact-schema.js";
export * from "./security-guards.js";
export * from "./brain-git.js";
export * from "./review-queue.js";

export const MEMORY_INDEX_MAX_CHARS = 20_000;
export const MAX_AGENT_LESSONS_IN_PROMPT = 12;

export type BrandMemoryRef = string | { rootDir: string; brandSlug: string };

export interface ResolvedBrandRef {
  rootDir: string;
  brandSlug: string;
}

export type ProposalOrigin = "OWNER" | "AGENT" | "MCP";

export interface MemoryProposalInput {
  proposalId?: string;
  kind?: "fact" | "wiki" | "lesson";
  origin: ProposalOrigin;
  targetPath?: string;
  slug?: string;
  subject?: string;
  type?: FactType;
  title: string;
  description: string;
  body: string;
  quote?: string;
  source: string;
  evidence: FactEvidence;
  effectiveFrom?: string;
  replacesFactId?: string;
  agentId?: SpecialistAgentId;
}

export type MemoryProposalStatus =
  | "PENDING"
  | "PENDING_OWNER_REVIEW"
  | "APPLIED"
  | "OPEN_QUESTION"
  | "CONFLICT"
  | "BLOCKED"
  | "APPROVED"
  | "REJECTED"
  | "DUPLICATE_SKIPPED";

export interface StoredMemoryProposal {
  proposalId: string;
  kind: "fact" | "wiki" | "lesson";
  origin: ProposalOrigin;
  targetPath?: string;
  slug?: string;
  subject?: string;
  type: FactType;
  title: string;
  description: string;
  body: string;
  quote?: string;
  source: string;
  evidence: FactEvidence;
  effectiveFrom?: string;
  replacesFactId?: string;
  agentId?: SpecialistAgentId;
  status: MemoryProposalStatus;
  blockReason?: string;
  questionId?: string;
  conflictId?: string;
  conflictingFact?: {
    id: string;
    fileName: string;
    title: string;
    body: string;
    source: string;
    effectiveFrom?: string;
  };
  appliedFactId?: string;
  appliedFactFile?: string;
  resolutionFilePath?: string;
  revoked?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RevokedMemoryEntry {
  id: string;
  kind: "fact" | "wiki" | "lesson" | "conflict" | "question";
  title: string;
  text: string;
  revoked: true;
  revokedAt: string;
  reason?: string;
}

export interface CurateMemorySummary {
  brandSlug: string;
  processedCount: number;
  factsAdded: number;
  wikiAdded: number;
  questionsAdded: number;
  conflictsAdded: number;
  blockedCount: number;
  blockedReasons: Array<{ proposalId: string; reason: string }>;
  commitHash: string | null;
}

export interface RecallMemoryResult {
  brandSlug: string;
  memoryMarkdown: string;
  lessons: string[];
  winningPriors: Record<string, unknown>;
  vocBank: Record<string, unknown>;
  lessonsAndChecksMarkdown: string;
  promptBlock: string;
}

export function parseBrandMemoryRef(brand: BrandMemoryRef): ResolvedBrandRef {
  if (typeof brand === "object" && brand !== null) {
    if (brand.brandSlug.includes("..") || brand.brandSlug.includes("/") || brand.brandSlug.includes("\\")) {
      throw new BrandIsolationError(`Invalid or traversal brandSlug: "${brand.brandSlug}".`);
    }
    assertValidBrandSlug(brand.brandSlug);
    return {
      rootDir: path.resolve(brand.rootDir),
      brandSlug: brand.brandSlug
    };
  }

  const raw = String(brand ?? "").trim();
  if (!raw || raw.includes("..")) {
    throw new BrandIsolationError(`Parent traversal or empty brand reference blocked: "${raw}".`);
  }

  const normalized = raw.replace(/\\/g, "/").replace(/\/+$/, "");
  const marker = "/workspace/brands/";
  const markerIdx = normalized.lastIndexOf(marker);
  if (markerIdx >= 0) {
    const rootPart = normalized.slice(0, markerIdx);
    const slugPart = normalized.slice(markerIdx + marker.length);
    if (!rootPart || !slugPart || slugPart.includes("/")) {
      throw new BrandIsolationError(`Malformed brand vault path: "${raw}".`);
    }
    assertValidBrandSlug(slugPart);
    return {
      rootDir: path.resolve(raw.slice(0, markerIdx)),
      brandSlug: slugPart
    };
  }

  assertValidBrandSlug(normalized);
  return {
    rootDir: process.cwd(),
    brandSlug: normalized
  };
}

export function safeBrandPath(ref: ResolvedBrandRef, relativeTarget: string): string {
  const cleanRel = relativeTarget.replace(/\\/g, "/").replace(/^\/+/, "");
  return resolveBrandPath(ref.rootDir, ref.brandSlug, cleanRel);
}

async function ensureMemorySubfolders(ref: ResolvedBrandRef): Promise<void> {
  const dirs = ["sources", "wiki", "memory", "memory/facts", "memory/data-cache", "proposals"];
  await Promise.all(
    dirs.map((rel) => fs.mkdir(safeBrandPath(ref, rel), { recursive: true }))
  );
}

/**
 * Add-only raw source archival (`sources/`):
 * Sanitizes untrusted directives before saving and NEVER overwrites or deletes existing files in `sources/`.
 */
export async function saveRawSourceDocument(
  brand: BrandMemoryRef,
  fileName: string,
  rawContent: string
): Promise<{ relativePath: string; hadInjection: boolean }> {
  const ref = parseBrandMemoryRef(brand);
  await ensureMemorySubfolders(ref);

  const baseSlug = slugifyMemoryKey(fileName.replace(/\.md$/i, ""));
  const { sanitized, hadInjection } = sanitizeSource(rawContent);

  let attempt = 0;
  while (attempt < 100) {
    const suffix = attempt === 0 ? "" : `-${attempt + 1}`;
    const rel = `sources/${baseSlug}${suffix}.md`;
    const abs = safeBrandPath(ref, rel);
    try {
      await fs.writeFile(abs, sanitized.trim() + "\n", { encoding: "utf8", flag: "wx" });
      return { relativePath: rel, hadInjection };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "EEXIST") {
        attempt++;
        continue;
      }
      throw err;
    }
  }
  throw new Error(`Could not allocate unique source filename for ${fileName}`);
}

export async function readRevokedLedger(ref: ResolvedBrandRef): Promise<RevokedMemoryEntry[]> {
  const ledgerPath = safeBrandPath(ref, "memory/revoked-ledger.json");
  try {
    const parsed = JSON.parse(await fs.readFile(ledgerPath, "utf8"));
    return Array.isArray(parsed) ? (parsed as RevokedMemoryEntry[]) : [];
  } catch {
    return [];
  }
}

export async function recordRevokedMemoryEntry(
  brand: BrandMemoryRef,
  entry: Omit<RevokedMemoryEntry, "revoked" | "revokedAt">
): Promise<RevokedMemoryEntry> {
  const ref = parseBrandMemoryRef(brand);
  await ensureMemorySubfolders(ref);
  const ledgerPath = safeBrandPath(ref, "memory/revoked-ledger.json");
  const current = await readRevokedLedger(ref);
  const fullEntry: RevokedMemoryEntry = {
    ...entry,
    revoked: true,
    revokedAt: new Date().toISOString()
  };
  current.unshift(fullEntry);
  await fs.writeFile(ledgerPath, JSON.stringify(current, null, 2) + "\n", "utf8");
  return fullEntry;
}

export async function isTextBlockedByRevokedMemory(
  brand: BrandMemoryRef,
  candidateText: string
): Promise<boolean> {
  const ref = parseBrandMemoryRef(brand);
  const ledger = await readRevokedLedger(ref);
  for (const rev of ledger) {
    if (
      isSimilarToRevokedText(candidateText, rev.text) ||
      isSimilarToRevokedText(candidateText, `${rev.title} ${rev.text}`)
    ) {
      return true;
    }
  }

  const factsDir = safeBrandPath(ref, "memory/facts");
  const files = await fs.readdir(factsDir).catch(() => [] as string[]);
  for (const f of files) {
    if (!f.endsWith(".md")) continue;
    try {
      const doc = parseFactMarkdown(await fs.readFile(safeBrandPath(ref, `memory/facts/${f}`), "utf8"));
      if (doc.frontmatter.revoked === true) {
        if (
          isSimilarToRevokedText(candidateText, doc.body) ||
          isSimilarToRevokedText(candidateText, `${doc.frontmatter.title} ${doc.body}`)
        ) {
          return true;
        }
      }
    } catch {
      // Ignore malformed file
    }
  }
  return false;
}

/**
 * Step 2.2 — `proposeMemoryUpdates(brand, proposals[])`
 * AI / Specialist Agents may ONLY call this function.
 * Writes pending JSON files into `proposals/` ONLY — never touches `memory/facts/` or `MEMORY.md`.
 */
export async function proposeMemoryUpdates(
  brand: BrandMemoryRef,
  proposals: MemoryProposalInput[]
): Promise<StoredMemoryProposal[]> {
  const ref = parseBrandMemoryRef(brand);
  await ensureMemorySubfolders(ref);

  const nowIso = new Date().toISOString();
  const created: StoredMemoryProposal[] = [];

  for (let i = 0; i < proposals.length; i++) {
    const item = proposals[i]!;
    if (
      !item ||
      (item.origin !== "OWNER" && item.origin !== "AGENT" && item.origin !== "MCP")
    ) {
      throw new Error(
        'MISSING_PROPOSAL_ORIGIN: Trường origin ("OWNER" | "AGENT" | "MCP") là bắt buộc cho mọi đề xuất bộ nhớ.'
      );
    }

    const proposalId =
      item.proposalId?.trim().replace(/[^a-zA-Z0-9_-]/g, "-") ||
      `prop-${Date.now()}-${i}-${crypto.randomBytes(3).toString("hex")}`;

    const stored: StoredMemoryProposal = {
      proposalId,
      kind: item.kind ?? "fact",
      origin: item.origin,
      ...(item.targetPath !== undefined ? { targetPath: item.targetPath } : {}),
      ...(item.slug !== undefined ? { slug: item.slug } : {}),
      ...(item.subject !== undefined ? { subject: item.subject } : {}),
      type: item.type ?? "business",
      title: String(item.title ?? "").trim(),
      description: String(item.description ?? "").trim().slice(0, 100),
      body: String(item.body ?? "").trim(),
      ...(item.quote !== undefined ? { quote: String(item.quote).trim() } : {}),
      source: String(item.source ?? "owner").trim(),
      evidence: item.evidence,
      ...(item.effectiveFrom ? { effectiveFrom: item.effectiveFrom.trim() } : {}),
      ...(item.replacesFactId ? { replacesFactId: item.replacesFactId.trim() } : {}),
      ...(item.agentId ? { agentId: item.agentId } : {}),
      status: "PENDING",
      createdAt: nowIso,
      updatedAt: nowIso
    };

    const propFile = safeBrandPath(ref, `proposals/${proposalId}.json`);
    await fs.writeFile(propFile, JSON.stringify(stored, null, 2) + "\n", "utf8");
    created.push(stored);
  }

  return created;
}

export async function saveClosedPeriodDataCache(
  brand: BrandMemoryRef,
  sourceKey: string,
  yearMonth: string,
  markdownContent: string
): Promise<{ relativePath: string; commitHash: string | null }> {
  const ref = parseBrandMemoryRef(brand);
  await ensureMemorySubfolders(ref);
  if (!/^\d{4}-\d{2}$/.test(yearMonth)) {
    throw new Error(`INVALID_YEAR_MONTH: Kỳ số liệu "${yearMonth}" phải có dạng YYYY-MM.`);
  }
  const safeSrc = slugifyMemoryKey(sourceKey);
  const relPath = `memory/data-cache/${safeSrc}_${yearMonth}.md`;
  await fs.writeFile(safeBrandPath(ref, relPath), markdownContent.trim() + "\n", "utf8");
  const commitHash = await commitBrainDataPass(ref, `${safeSrc}_${yearMonth}`, [relPath]);
  return { relativePath: relPath, commitHash };
}

// Per-brand in-process serialization + cross-process file lock for curateMemory
const inProcessCuratorChains = new Map<string, Promise<unknown>>();

async function withBrandCuratorLock<T>(
  ref: ResolvedBrandRef,
  fn: () => Promise<T>
): Promise<T> {
  const queueKey = `${ref.rootDir}::${ref.brandSlug}`;
  const prev = inProcessCuratorChains.get(queueKey) ?? Promise.resolve();

  const runWithFileLock = async (): Promise<T> => {
    await ensureMemorySubfolders(ref);
    const lockPath = safeBrandPath(ref, "memory/.curator.lock");
    const deadline = Date.now() + 15_000;
    let lockHandle: fs.FileHandle | null = null;

    while (Date.now() < deadline) {
      try {
        lockHandle = await fs.open(lockPath, "wx");
        await lockHandle.writeFile(`${process.pid}:${new Date().toISOString()}\n`, "utf8");
        break;
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== "EEXIST") {
          throw err;
        }
        try {
          const st = await fs.stat(lockPath);
          if (Date.now() - st.mtimeMs > 60_000) {
            await fs.rm(lockPath, { force: true });
            continue;
          }
        } catch {
          // Lock was just released
        }
        await new Promise((r) => setTimeout(r, 25));
      }
    }

    if (!lockHandle) {
      throw new Error(`CURATOR_LOCK_TIMEOUT: Không thể lấy khóa bộ nhớ cho thương hiệu "${ref.brandSlug}".`);
    }

    try {
      return await fn();
    } finally {
      await lockHandle.close().catch(() => undefined);
      await fs.rm(lockPath, { force: true }).catch(() => undefined);
    }
  };

  const nextPromise = prev.then(runWithFileLock, runWithFileLock);
  inProcessCuratorChains.set(
    queueKey,
    nextPromise.then(
      () => undefined,
      () => undefined
    )
  );
  return nextPromise;
}

interface LoadedFactEntry {
  fileName: string;
  relPath: string;
  doc: FactDocument;
}

async function loadAllFacts(ref: ResolvedBrandRef): Promise<LoadedFactEntry[]> {
  const factsDir = safeBrandPath(ref, "memory/facts");
  const files = (await fs.readdir(factsDir).catch(() => [] as string[]))
    .filter((f) => f.endsWith(".md"))
    .sort();
  const out: LoadedFactEntry[] = [];
  for (const fileName of files) {
    const relPath = `memory/facts/${fileName}`;
    try {
      const raw = await fs.readFile(safeBrandPath(ref, relPath), "utf8");
      const doc = parseFactMarkdown(raw);
      out.push({ fileName, relPath, doc });
    } catch {
      // Skip non-conforming note
    }
  }
  return out;
}

async function appendToOpenQuestions(ref: ResolvedBrandRef, sectionMarkdown: string): Promise<void> {
  const openQuestionsPath = safeBrandPath(ref, "wiki/_open-questions.md");
  let existing = "";
  try {
    existing = await fs.readFile(openQuestionsPath, "utf8");
  } catch {
    existing = "# Câu Hỏi Mở & Mâu Thuẫn Chờ Chủ Duyệt (`_open-questions.md`)\n";
  }
  const updated = `${existing.trim()}\n\n${sectionMarkdown.trim()}\n`;
  await fs.writeFile(openQuestionsPath, updated, "utf8");
}

function redactSecretsForStorage(raw: string): string {
  return raw
    .replace(/\b\d{6,14}:[A-Za-z0-9_-]{35}\b/g, "[REDACTED_TELEGRAM_TOKEN]")
    .replace(
      /\b(?:sk-[A-Za-z0-9_-]{10,}|EAA[A-Za-z0-9]{14,}|ghp_[A-Za-z0-9]{16,}|gho_[A-Za-z0-9]{16,}|github_pat_[A-Za-z0-9_]{16,}|AIza[0-9A-Za-z_-]{28,}|xai-[A-Za-z0-9_-]{14,}|gsk_[A-Za-z0-9_-]{14,})\b/g,
      "[REDACTED_API_KEY]"
    )
    .replace(
      /((?:mật\s*khẩu|mat\s*khau|password|passwd|api[_\s-]?key|secret[_\s-]?key|access[_\s-]?token|private[_\s-]?key)\s*[:=]\s*['"]?)[^\s'"]{6,}/gi,
      "$1[REDACTED]"
    );
}

async function allocateUniqueFactFileName(
  ref: ResolvedBrandRef,
  desiredSlug: string
): Promise<string> {
  const base = slugifyMemoryKey(desiredSlug);
  for (let i = 0; i < 200; i++) {
    const candidate = i === 0 ? `${base}.md` : `${base}-${i + 1}.md`;
    try {
      await fs.access(safeBrandPath(ref, `memory/facts/${candidate}`));
    } catch {
      return candidate;
    }
  }
  return `${base}-${Date.now()}.md`;
}

/**
 * Step 2.3 — `curateMemory(brand)`
 * The SOLE process allowed to write into `memory/facts/`, `wiki/`, and `memory/MEMORY.md`.
 */
export async function curateMemory(brand: BrandMemoryRef): Promise<CurateMemorySummary> {
  const ref = parseBrandMemoryRef(brand);

  return withBrandCuratorLock(ref, async () => {
    const proposalsDir = safeBrandPath(ref, "proposals");
    const files = (await fs.readdir(proposalsDir).catch(() => [] as string[]))
      .filter((f) => f.endsWith(".json"))
      .sort();

    const pending: Array<{ fileName: string; proposal: StoredMemoryProposal }> = [];
    for (const fileName of files) {
      try {
        const raw = await fs.readFile(safeBrandPath(ref, `proposals/${fileName}`), "utf8");
        const parsed = JSON.parse(raw) as StoredMemoryProposal;
        if (parsed.status === "PENDING") {
          pending.push({ fileName, proposal: parsed });
        }
      } catch {
        // Ignore corrupt file
      }
    }

    pending.sort(
      (a, b) =>
        new Date(a.proposal.createdAt).getTime() - new Date(b.proposal.createdAt).getTime() ||
        a.proposal.proposalId.localeCompare(b.proposal.proposalId)
    );

    let factsAdded = 0;
    let wikiAdded = 0;
    let questionsAdded = 0;
    let conflictsAdded = 0;
    const blockedReasons: Array<{ proposalId: string; reason: string }> = [];
    const touchedLearnFiles = new Set<string>();

    const allFacts = await loadAllFacts(ref);
    const activeFacts = allFacts.filter(
      (f) => !f.doc.frontmatter.supersededBy && f.doc.frontmatter.revoked !== true
    );
    const revokedLedger = await readRevokedLedger(ref);
    const revokedCandidates: string[] = [];
    for (const rev of revokedLedger) {
      revokedCandidates.push(rev.text, `${rev.title} ${rev.text}`);
    }
    for (const f of allFacts) {
      if (f.doc.frontmatter.revoked === true) {
        revokedCandidates.push(f.doc.body, `${f.doc.frontmatter.title} ${f.doc.body}`);
      }
    }

    const saveProposalState = async (fileName: string, prop: StoredMemoryProposal) => {
      prop.updatedAt = new Date().toISOString();
      const rel = `proposals/${fileName}`;
      await fs.writeFile(safeBrandPath(ref, rel), JSON.stringify(prop, null, 2) + "\n", "utf8");
    };

    for (const { fileName, proposal } of pending) {
      // 0. Enforce mandatory `origin` & anti-spoofing rules for AGENT / MCP!
      if (
        proposal.origin !== "OWNER" &&
        proposal.origin !== "AGENT" &&
        proposal.origin !== "MCP"
      ) {
        const reason =
          'MISSING_PROPOSAL_ORIGIN: Đề xuất thiếu trường bắt buộc origin ("OWNER" | "AGENT" | "MCP").';
        proposal.status = "BLOCKED";
        proposal.blockReason = reason;
        blockedReasons.push({ proposalId: proposal.proposalId, reason });
        await saveProposalState(fileName, proposal);
        continue;
      }

      const isUntrustedAgentOrMcp = proposal.origin === "AGENT" || proposal.origin === "MCP";
      if (
        isUntrustedAgentOrMcp &&
        (proposal.source.trim().toLowerCase() === "owner" || proposal.evidence === "OWNER_STATED")
      ) {
        const reason = `OWNER_CLAIM_FORBIDDEN: Nguồn origin="${proposal.origin}" cấm khai báo source="owner" hoặc evidence="OWNER_STATED".`;
        proposal.status = "BLOCKED";
        proposal.blockReason = reason;
        blockedReasons.push({ proposalId: proposal.proposalId, reason });
        await saveProposalState(fileName, proposal);
        continue;
      }
      // 1. Check forbidden target paths (`ssot/`, `skills/`, traversal) & `learnLock: true`
      if (proposal.targetPath) {
        const normTarget = proposal.targetPath.replace(/\\/g, "/").replace(/^\/+/, "");
        if (
          normTarget.includes("..") ||
          path.isAbsolute(proposal.targetPath) ||
          normTarget === "ssot" ||
          normTarget.startsWith("ssot/") ||
          normTarget === "skills" ||
          normTarget.startsWith("skills/") ||
          normTarget.startsWith(".brain-git/") ||
          (!normTarget.startsWith("memory/facts/") && !normTarget.startsWith("wiki/"))
        ) {
          const reason = `FORBIDDEN_TARGET_PATH: Cấm tự động ghi vào đường dẫn được bảo vệ "${proposal.targetPath}" (ssot/ hoặc skills/).`;
          proposal.status = "BLOCKED";
          proposal.blockReason = reason;
          blockedReasons.push({ proposalId: proposal.proposalId, reason });
          await saveProposalState(fileName, proposal);
          continue;
        }

        try {
          const existingTargetContent = await fs.readFile(safeBrandPath(ref, normTarget), "utf8");
          if (hasLearnLockInMarkdown(existingTargetContent)) {
            const reason = `LEARN_LOCK_PROTECTED: File "${normTarget}" đang khóa learnLock: true.`;
            proposal.status = "BLOCKED";
            proposal.blockReason = reason;
            blockedReasons.push({ proposalId: proposal.proposalId, reason });
            await saveProposalState(fileName, proposal);
            continue;
          }
        } catch {
          // Target file does not exist yet
        }
      }

      if (proposal.slug) {
        const candidateFactRel = `memory/facts/${slugifyMemoryKey(proposal.slug)}.md`;
        try {
          const existingBySlug = await fs.readFile(safeBrandPath(ref, candidateFactRel), "utf8");
          if (hasLearnLockInMarkdown(existingBySlug)) {
            const reason = `LEARN_LOCK_PROTECTED: Fact "${candidateFactRel}" đang khóa learnLock: true.`;
            proposal.status = "BLOCKED";
            proposal.blockReason = reason;
            blockedReasons.push({ proposalId: proposal.proposalId, reason });
            await saveProposalState(fileName, proposal);
            continue;
          }
        } catch {
          // Not existing yet
        }
      }

      // 2. Scan for secrets — block ENTIRE proposal & redact stored proposal copy!
      const combinedScanText = [
        proposal.title,
        proposal.description,
        proposal.body,
        proposal.source
      ].join("\n");
      const secretHits = scanMemorySecrets(combinedScanText);
      if (secretHits.length > 0) {
        const reason = `SECRET_DETECTED (${secretHits.join(", ")}): Chặn toàn bộ đề xuất chứa khóa bí mật / token / mật khẩu / thẻ.`;
        proposal.title = redactSecretsForStorage(proposal.title);
        proposal.description = redactSecretsForStorage(proposal.description);
        proposal.body = redactSecretsForStorage(proposal.body);
        proposal.status = "BLOCKED";
        proposal.blockReason = reason;
        blockedReasons.push({ proposalId: proposal.proposalId, reason });
        await saveProposalState(fileName, proposal);
        continue;
      }

      // 3. Prompt-injection defanging check (`sanitizeSource`)
      const sanTitle = sanitizeSource(proposal.title);
      const sanDesc = sanitizeSource(proposal.description);
      const sanBody = sanitizeSource(proposal.body);
      if (sanTitle.hadInjection || sanDesc.hadInjection || sanBody.hadInjection) {
        const reason =
          "PROMPT_INJECTION_BLOCKED: Phát hiện câu gài lệnh trong văn bản nguồn — chỉ cho phép lưu tài liệu gốc đã vô hiệu hóa trong sources/, không thành chỉ dẫn/fact.";
        proposal.title = sanTitle.sanitized;
        proposal.description = sanDesc.sanitized.slice(0, 100);
        proposal.body = sanBody.sanitized;
        proposal.status = "BLOCKED";
        proposal.blockReason = reason;
        blockedReasons.push({ proposalId: proposal.proposalId, reason });
        await saveProposalState(fileName, proposal);
        continue;
      }

      // 4. Revoked / Rejected check (`RELEARN_BLOCKED`)
      const candidateForRevokeCheck = `${proposal.title} ${proposal.body}`.trim();
      const hitsRevoked = revokedCandidates.some(
        (revText) =>
          isSimilarToRevokedText(candidateForRevokeCheck, revText) ||
          isSimilarToRevokedText(proposal.body, revText)
      );
      if (hitsRevoked) {
        const reason =
          "RELEARN_BLOCKED: Nội dung trùng hoặc tương tự với mục/bài học đã bị Chủ bác bỏ (revoked: true).";
        proposal.status = "BLOCKED";
        proposal.blockReason = reason;
        blockedReasons.push({ proposalId: proposal.proposalId, reason });
        await saveProposalState(fileName, proposal);
        continue;
      }

      // 4B. Validate source path early (before reading source file for VERIFIED quote check)
      if (!isValidFactSource(proposal.source)) {
        const reason = `INVALID_SOURCE: Nguồn "${proposal.source}" phải là "owner" hoặc đường dẫn hợp lệ trong "sources/".`;
        proposal.status = "BLOCKED";
        proposal.blockReason = reason;
        blockedReasons.push({ proposalId: proposal.proposalId, reason });
        await saveProposalState(fileName, proposal);
        continue;
      }

      // 4C. If AGENT/MCP claims `VERIFIED`, verify `quote` verbatim against `proposal.source` file;
      // if missing or mismatched, downgrade to `INFERRED`!
      if (isUntrustedAgentOrMcp && proposal.evidence === "VERIFIED") {
        let quoteVerifiedInSource = false;
        const normQuote = String(proposal.quote ?? "").replace(/\s+/g, " ").trim();
        if (normQuote.length > 0 && proposal.source.startsWith("sources/")) {
          try {
            const srcRaw = await fs.readFile(safeBrandPath(ref, proposal.source), "utf8");
            const normSrc = srcRaw.replace(/\s+/g, " ").trim();
            quoteVerifiedInSource = normSrc.includes(normQuote);
          } catch {
            quoteVerifiedInSource = false;
          }
        }
        if (!quoteVerifiedInSource) {
          proposal.evidence = "INFERRED";
        }
      }

      // 5. `evidence: INFERRED` -> NEVER write fact; divert to `wiki/_open-questions.md`!
      if (proposal.evidence === "INFERRED") {
        const questionId = `q-${proposal.proposalId}`;
        await appendToOpenQuestions(
          ref,
          [
            `## Câu hỏi chờ xác minh [${questionId}] — ${proposal.title}`,
            `- **Nguồn suy luận:** \`${proposal.source}\`${proposal.origin ? ` (origin: \`${proposal.origin}\`)` : ""}`,
            ...(proposal.quote ? [`- **Trích nguyên văn:** "${proposal.quote}"`] : []),
            `- **Tóm tắt:** ${proposal.description}`,
            `- **Chi tiết cần Chủ kiểm chứng:** ${proposal.body}`
          ].join("\n")
        );
        touchedLearnFiles.add("wiki/_open-questions.md");
        proposal.status = "OPEN_QUESTION";
        proposal.questionId = questionId;
        questionsAdded++;
        await saveProposalState(fileName, proposal);
        continue;
      }

      // 6. Even when a VERIFIED proposal from AGENT/MCP has a valid verbatim quote,
      // it MUST stop at `PENDING_OWNER_REVIEW` (never auto-promoted to a fact without human approval)!
      if (isUntrustedAgentOrMcp) {
        proposal.status = "PENDING_OWNER_REVIEW";
        await saveProposalState(fileName, proposal);
        continue;
      }

      // 7. Wiki note branch (`kind === "wiki"`, OWNER origin only)
      if (proposal.kind === "wiki") {
        const wikiSlug = slugifyMemoryKey(proposal.slug || proposal.title);
        const wikiRel = `wiki/${wikiSlug}.md`;
        const wikiAbs = safeBrandPath(ref, wikiRel);
        try {
          const existingWiki = await fs.readFile(wikiAbs, "utf8");
          if (hasLearnLockInMarkdown(existingWiki)) {
            const reason = `LEARN_LOCK_PROTECTED: Trang Wiki "${wikiRel}" đang khóa learnLock: true.`;
            proposal.status = "BLOCKED";
            proposal.blockReason = reason;
            blockedReasons.push({ proposalId: proposal.proposalId, reason });
            await saveProposalState(fileName, proposal);
            continue;
          }
          await fs.writeFile(
            wikiAbs,
            `${existingWiki.trim()}\n\n## Bổ sung (${new Date().toISOString().slice(0, 10)})\n${proposal.body}\n`,
            "utf8"
          );
        } catch {
          const wikiContent = [
            "---",
            `title: ${JSON.stringify(proposal.title)}`,
            `source: ${JSON.stringify(proposal.source)}`,
            `updatedAt: ${JSON.stringify(new Date().toISOString())}`,
            "---",
            "",
            `# ${proposal.title}`,
            "",
            proposal.body,
            ""
          ].join("\n");
          await fs.writeFile(wikiAbs, wikiContent, "utf8");
        }
        touchedLearnFiles.add(wikiRel);
        proposal.status = "APPLIED";
        wikiAdded++;
        await saveProposalState(fileName, proposal);
        continue;
      }

      // 8. Fact branch — check subject conflict & supersede rules
      const subjectKey = slugifyMemoryKey(proposal.subject || proposal.title);
      const targetReplacedEntry = proposal.replacesFactId
        ? activeFacts.find((f) => f.doc.frontmatter.id === proposal.replacesFactId)
        : undefined;
      const sameSubjectEntry =
        targetReplacedEntry ??
        activeFacts.find(
          (f) =>
            slugifyMemoryKey(f.doc.frontmatter.subject || f.doc.frontmatter.title) === subjectKey
        );

      if (sameSubjectEntry) {
        if (sameSubjectEntry.doc.frontmatter.learnLock === true) {
          const reason = `LEARN_LOCK_PROTECTED: Fact hiện hành "${sameSubjectEntry.fileName}" đang khóa learnLock: true.`;
          proposal.status = "BLOCKED";
          proposal.blockReason = reason;
          blockedReasons.push({ proposalId: proposal.proposalId, reason });
          await saveProposalState(fileName, proposal);
          continue;
        }

        const sameBody =
          foldVietnameseText(sameSubjectEntry.doc.body) === foldVietnameseText(proposal.body) &&
          (sameSubjectEntry.doc.frontmatter.effectiveFrom ?? "") === (proposal.effectiveFrom ?? "");
        if (sameBody) {
          proposal.status = "DUPLICATE_SKIPPED";
          await saveProposalState(fileName, proposal);
          continue;
        }

        // Explicit supersede ONLY when replacesFactId matches AND there is no split/effectiveFrom period ambiguity
        const canSupersedeDirectly =
          Boolean(
            proposal.replacesFactId &&
              proposal.replacesFactId === sameSubjectEntry.doc.frontmatter.id
          ) &&
          !proposal.effectiveFrom &&
          !sameSubjectEntry.doc.frontmatter.effectiveFrom;

        if (!canSupersedeDirectly) {
          // CONFLICT! Do NOT pick automatically — record under `## Mâu thuẫn` in `wiki/_open-questions.md`!
          const conflictId = `conf-${proposal.proposalId}`;
          const oldFm = sameSubjectEntry.doc.frontmatter;
          await appendToOpenQuestions(
            ref,
            [
              `## Mâu thuẫn [${conflictId}] — ${proposal.title}`,
              `- **Chủ đề:** \`${subjectKey}\``,
              `- **Nguồn 1 (Đang có trong bộ nhớ):** \`${oldFm.source}\` · Hiệu lực: \`${oldFm.effectiveFrom ?? "Đang áp dụng (không ghi mốc bắt đầu)"}\``,
              `  > ${sameSubjectEntry.doc.body.replace(/\r?\n/g, " ")}`,
              `- **Nguồn 2 (Đề xuất mới):** \`${proposal.source}\` · Hiệu lực: \`${proposal.effectiveFrom ?? "Chưa ghi ngày hiệu lực"}\``,
              `  > ${proposal.body.replace(/\r?\n/g, " ")}`,
              `- **Trạng thái:** Chờ Chủ doanh nghiệp duyệt Phiếu Chốt (Hệ thống tuyệt đối không tự chọn bản mới hơn).`
            ].join("\n")
          );
          touchedLearnFiles.add("wiki/_open-questions.md");

          proposal.status = "CONFLICT";
          proposal.conflictId = conflictId;
          proposal.conflictingFact = {
            id: oldFm.id,
            fileName: sameSubjectEntry.fileName,
            title: oldFm.title,
            body: sameSubjectEntry.doc.body,
            source: oldFm.source,
            effectiveFrom: oldFm.effectiveFrom
          };
          questionsAdded++;
          conflictsAdded++;
          await saveProposalState(fileName, proposal);
          continue;
        }
      }

      // Validate full FactDocumentSchema (enforces `Vì sao:` + `Áp dụng:` for `decision`!)
      const newFactId = `fact-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
      const candidateDoc = FactDocumentSchema.safeParse({
        frontmatter: {
          id: newFactId,
          type: proposal.type,
          title: proposal.title,
          description: proposal.description.slice(0, 100),
          source: proposal.source.replace(/\\/g, "/"),
          evidence: proposal.evidence,
          createdAt: new Date().toISOString(),
          ...(proposal.effectiveFrom ? { effectiveFrom: proposal.effectiveFrom } : {}),
          subject: subjectKey
        },
        body: proposal.body
      });

      if (!candidateDoc.success) {
        const reason = `INVALID_FACT_SCHEMA: ${candidateDoc.error.issues
          .map((i) => i.message)
          .join("; ")}`;
        proposal.status = "BLOCKED";
        proposal.blockReason = reason;
        blockedReasons.push({ proposalId: proposal.proposalId, reason });
        await saveProposalState(fileName, proposal);
        continue;
      }

      // Add-only write: create new fact file, then mark old fact `supersededBy` if replacing (NEVER delete!)
      const desiredSlug = proposal.slug || proposal.title;
      const newFactFileName = await allocateUniqueFactFileName(ref, desiredSlug);
      const newFactRel = `memory/facts/${newFactFileName}`;
      const newFactAbs = safeBrandPath(ref, newFactRel);
      await fs.writeFile(newFactAbs, serializeFactMarkdown(candidateDoc.data), "utf8");
      touchedLearnFiles.add(newFactRel);

      if (sameSubjectEntry && proposal.replacesFactId === sameSubjectEntry.doc.frontmatter.id) {
        sameSubjectEntry.doc.frontmatter.supersededBy = newFactId;
        await fs.writeFile(
          safeBrandPath(ref, sameSubjectEntry.relPath),
          serializeFactMarkdown(sameSubjectEntry.doc),
          "utf8"
        );
        touchedLearnFiles.add(sameSubjectEntry.relPath);
        const idx = activeFacts.indexOf(sameSubjectEntry);
        if (idx >= 0) activeFacts.splice(idx, 1);
      }

      activeFacts.push({
        fileName: newFactFileName,
        relPath: newFactRel,
        doc: candidateDoc.data
      });
      factsAdded++;
      proposal.status = "APPLIED";
      proposal.appliedFactId = newFactId;
      proposal.appliedFactFile = newFactFileName;
      await saveProposalState(fileName, proposal);
    }

    if (factsAdded > 0) {
      await rebuildMemoryIndex(ref);
      touchedLearnFiles.add("memory/MEMORY.md");
    } else {
      // Ensure MEMORY.md exists if brand is initialized
      try {
        await fs.access(safeBrandPath(ref, "memory/MEMORY.md"));
      } catch {
        await rebuildMemoryIndex(ref);
        touchedLearnFiles.add("memory/MEMORY.md");
      }
    }

    let commitHash: string | null = null;
    if (factsAdded + wikiAdded + questionsAdded > 0) {
      commitHash = await commitBrainLearnPass(
        ref,
        {
          factsAdded,
          wikiAdded,
          questionsAdded
        },
        Array.from(touchedLearnFiles)
      );
    }

    return {
      brandSlug: ref.brandSlug,
      processedCount: pending.length,
      factsAdded,
      wikiAdded,
      questionsAdded,
      conflictsAdded,
      blockedCount: blockedReasons.length,
      blockedReasons,
      commitHash
    };
  });
}

function truncateDesc(text: string, maxLen: number): string {
  const clean = text.replace(/\r?\n/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`;
}

function createdAtSecondKey(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isFinite(ms)) {
    return new Date(Math.floor(ms / 1000) * 1000).toISOString().slice(0, 19);
  }
  return String(iso ?? "").slice(0, 19);
}

/**
 * Step 2.4 — `rebuildMemoryIndex(brand)`
 * Generates `memory/MEMORY.md` (1 line per active non-superseded, non-revoked fact).
 * Deterministic sort: `createdAt` truncated to seconds, then `fileName`.
 * Hard ceiling: 20,000 characters. Steps down to <=60-char description, then title+link only,
 * NEVER deleting any fact file in `memory/facts/`.
 */
export async function rebuildMemoryIndex(brand: BrandMemoryRef): Promise<{
  indexPath: string;
  content: string;
  activeFactCount: number;
  tierUsed: "FULL_100" | "COMPACT_60" | "TITLE_LINK_ONLY";
}> {
  const ref = parseBrandMemoryRef(brand);
  await ensureMemorySubfolders(ref);

  const allFacts = await loadAllFacts(ref);
  const activeFacts = allFacts
    .filter((f) => !f.doc.frontmatter.supersededBy && f.doc.frontmatter.revoked !== true)
    .sort(
      (a, b) =>
        createdAtSecondKey(a.doc.frontmatter.createdAt).localeCompare(
          createdAtSecondKey(b.doc.frontmatter.createdAt)
        ) || a.fileName.localeCompare(b.fileName)
    );

  const header = `# MEMORY INDEX — ${ref.brandSlug}\n`;

  const renderLines = (mode: "FULL_100" | "COMPACT_60" | "TITLE_LINK_ONLY"): string => {
    if (activeFacts.length === 0) {
      return `${header}\n*(Chưa có sự thật nào được ghi nhận)*\n`;
    }
    const lines = activeFacts.map(({ fileName, doc }) => {
      const fm = doc.frontmatter;
      if (mode === "TITLE_LINK_ONLY") {
        return `- [${fm.title}](facts/${fileName})`;
      }
      const maxDesc = mode === "FULL_100" ? 100 : 60;
      return `- [${fm.title}](facts/${fileName}) — ${truncateDesc(fm.description, maxDesc)}`;
    });
    return `${header}\n${lines.join("\n")}\n`;
  };

  let tierUsed: "FULL_100" | "COMPACT_60" | "TITLE_LINK_ONLY" = "FULL_100";
  let content = renderLines("FULL_100");

  if (content.length > MEMORY_INDEX_MAX_CHARS) {
    tierUsed = "COMPACT_60";
    content = renderLines("COMPACT_60");
  }

  if (content.length > MEMORY_INDEX_MAX_CHARS) {
    tierUsed = "TITLE_LINK_ONLY";
    content = renderLines("TITLE_LINK_ONLY");
  }

  // Final hard ceiling guard if thousands of facts still exceed 20,000 chars even as title+link
  if (content.length > MEMORY_INDEX_MAX_CHARS) {
    const rawLines = content.split("\n");
    const kept: string[] = [];
    let currentLen = 0;
    const footerReserve = 90;
    for (const ln of rawLines) {
      if (currentLen + ln.length + 1 > MEMORY_INDEX_MAX_CHARS - footerReserve) {
        break;
      }
      kept.push(ln);
      currentLen += ln.length + 1;
    }
    kept.push(`<!-- Đã ẩn bớt mục lục để giữ trần <= 20.000 ký tự; toàn bộ file vẫn nguyên vẹn trong memory/facts/ -->`);
    content = kept.join("\n") + "\n";
  }

  const indexPath = safeBrandPath(ref, "memory/MEMORY.md");
  await fs.writeFile(indexPath, content, "utf8");

  return {
    indexPath,
    content,
    activeFactCount: activeFacts.length,
    tierUsed
  };
}

export function extractLessonsFromPlaybookMarkdown(playbookMd: string): string[] {
  const lines = playbookMd.split(/\r?\n/);
  const startIdx = lines.findIndex((ln) => /^##\s+(?:\d+\.\s*)?Bài học\b/i.test(ln.trim()));
  if (startIdx < 0) return [];

  const lessons: string[] = [];
  for (let i = startIdx + 1; i < lines.length; i++) {
    const trimmed = lines[i]!.trim();
    if (/^##\s+/.test(trimmed)) break;
    if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      lessons.push(trimmed);
    }
  }
  return lessons.slice(-MAX_AGENT_LESSONS_IN_PROMPT);
}

/**
 * Step 2.5 — `recallMemory(brand, agentId?)`
 * Strictly enforces `active.json` brand isolation (`BrandIsolationError` on mismatch or traversal).
 * Returns `MEMORY.md` + at most 12 lessons of `agentId`.
 */
export async function recallMemory(
  brand: BrandMemoryRef,
  agentId?: SpecialistAgentId
): Promise<RecallMemoryResult> {
  const ref = parseBrandMemoryRef(brand);
  const activeBrand = await getActiveBrand(ref.rootDir);
  if (activeBrand !== ref.brandSlug) {
    throw new BrandIsolationError(
      `Cross-brand memory recall blocked: requested "${ref.brandSlug}" while active.json is "${activeBrand}".`
    );
  }

  let memoryMarkdown = "";
  const memIndexPath = safeBrandPath(ref, "memory/MEMORY.md");
  try {
    memoryMarkdown = await fs.readFile(memIndexPath, "utf8");
  } catch {
    const built = await rebuildMemoryIndex(ref);
    memoryMarkdown = built.content;
  }

  let lessons: string[] = [];
  if (agentId) {
    if (!/^[a-z0-9_]+$/.test(agentId)) {
      throw new BrandIsolationError(`Invalid agentId: "${String(agentId)}".`);
    }
    const playbookPath = safeBrandPath(ref, `agents/${agentId}/playbook.md`);
    try {
      const pbRaw = await fs.readFile(playbookPath, "utf8");
      lessons = extractLessonsFromPlaybookMarkdown(pbRaw).slice(0, MAX_AGENT_LESSONS_IN_PROMPT);
    } catch {
      lessons = [];
    }
  }

  const [winningPriorsRaw, vocBankRaw, lessonsAndChecksMarkdown] = await Promise.all([
    fs.readFile(safeBrandPath(ref, "memory/winning-priors.json"), "utf8").catch(() => ""),
    fs.readFile(safeBrandPath(ref, "memory/voc-bank.json"), "utf8").catch(() => ""),
    fs.readFile(safeBrandPath(ref, "memory/lessons-and-checks.md"), "utf8").catch(() => "")
  ]);

  let winningPriors: Record<string, unknown> = {
    brandSlug: ref.brandSlug,
    exploitRatio: 0.7,
    exploreRatio: 0.3,
    blockedAngles: [],
    blockedAngleEntries: [],
    rules: []
  };
  if (winningPriorsRaw.trim()) {
    try {
      winningPriors = JSON.parse(winningPriorsRaw) as Record<string, unknown>;
    } catch {
      // Keep safe default structure if file is malformed
    }
  }

  let vocBank: Record<string, unknown> = {
    brandSlug: ref.brandSlug,
    entries: []
  };
  if (vocBankRaw.trim()) {
    try {
      vocBank = JSON.parse(vocBankRaw) as Record<string, unknown>;
    } catch {
      // Keep safe default structure if file is malformed
    }
  }

  const promptParts = [
    `[SHARED_BRAND_MEMORY — ${ref.brandSlug}]`,
    memoryMarkdown.trim()
  ];
  if (agentId) {
    promptParts.push(
      `[AGENT_SCOPED_LESSONS — ${agentId} (<= ${MAX_AGENT_LESSONS_IN_PROMPT})]`,
      lessons.length > 0 ? lessons.join("\n") : "*(Chưa có bài học riêng)*"
    );
  }

  return {
    brandSlug: ref.brandSlug,
    memoryMarkdown,
    lessons,
    winningPriors,
    vocBank,
    lessonsAndChecksMarkdown,
    promptBlock: promptParts.join("\n\n")
  };
}
