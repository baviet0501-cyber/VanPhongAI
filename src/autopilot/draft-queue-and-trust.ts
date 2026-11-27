import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { BrandContext } from "../schemas/brand-context.schema.js";
import type { HookVariant } from "../schemas/workflow-and-chat.schema.js";
import { lintMarketingCopy } from "../engines/compliance-gates.js";
import { recordOwnerTasteSample } from "../brain/evolution.js";
import type { NineRouterClient } from "./llm-9router-client.js";
import {
  ClaudeCliProvider,
  type StructuredLlmProvider
} from "../llm/claude-cli-provider.js";
import { resolveDraftWaitingEscalations } from "./owner-inbox.js";

export type DraftStatus =
  | "READY_FOR_BROWSER_PUBLISH"
  | "APPROVED"
  | "PUBLISHING"
  | "PUBLISHING_UNCONFIRMED"
  | "PUBLISHED_UNCONFIRMED"
  | "PUBLISHED_ON_BROWSER"
  | "REJECTED"
  | "BLOCKED_BY_GATE"
  | "HALTED_SECURITY_CHECKPOINT";

export interface DraftQueueItem {
  draftId: string;
  brandSlug: string;
  agentId: string;
  dataMode?: "REAL" | "DEMO";
  directive: string;
  createdAt: string;
  updatedAt: string;
  publishMethod: "ALL1_BROWSER_NATIVE_UI_ONLY";
  status: DraftStatus;
  cellId: string;
  originalCaption: string;
  postCaption: string;
  firstCommentFaq: string;
  zaloOaBroadcast?: string;
  factCheckFlags: string[];
  contentHash: string;
  approvedContentHash: string | null;
  crossReviewScore: number | null;
  reviewerCritique: string;
  gatePassed: boolean;
  gateFailureReasons: string[];
  workflowBatchId: string | null;
  hookVariants: HookVariant[];
  postUrl: string | null;
  lastPublishRunId?: string | null;
  rejectionReason: string | null;
  boundBrowserProfileName: string;
  boundTargetPageUrl: string;
}

export interface TrustLadderState {
  brandSlug: string;
  consecutiveCleanApprovals: number;
  trustThreshold: number;
  totalApprovedClean: number;
  totalEdited: number;
  totalRejected: number;
  autoPublishUnlocked: boolean;
  updatedAt: string;
}

export function computeDraftContentHash(postCaption: string, firstCommentFaq: string): string {
  return crypto
    .createHash("sha256")
    .update(`${postCaption.trim()}\n---\n${firstCommentFaq.trim()}`, "utf8")
    .digest("hex");
}

function draftsDirFor(brandRoot: string): string {
  return path.join(brandRoot, "campaigns", "drafts");
}

function legacyLatestDraftPath(brandRoot: string): string {
  return path.join(brandRoot, "campaigns", "latest-web-draft.json");
}

function trustLadderPathFor(brandRoot: string): string {
  return path.join(brandRoot, "memory", "trust-ladder.json");
}

export async function readTrustLadder(brandRoot: string): Promise<TrustLadderState> {
  const brandSlug = path.basename(brandRoot);
  const filePath = trustLadderPathFor(brandRoot);
  try {
    const raw = JSON.parse(await fs.readFile(filePath, "utf8")) as Partial<TrustLadderState>;
    const threshold = Math.max(1, Number(raw.trustThreshold ?? 10));
    const streak = Math.max(0, Number(raw.consecutiveCleanApprovals ?? 0));
    return {
      brandSlug,
      consecutiveCleanApprovals: streak,
      trustThreshold: threshold,
      totalApprovedClean: Math.max(0, Number(raw.totalApprovedClean ?? 0)),
      totalEdited: Math.max(0, Number(raw.totalEdited ?? 0)),
      totalRejected: Math.max(0, Number(raw.totalRejected ?? 0)),
      autoPublishUnlocked: streak >= threshold,
      updatedAt: raw.updatedAt ?? new Date().toISOString()
    };
  } catch {
    return {
      brandSlug,
      consecutiveCleanApprovals: 0,
      trustThreshold: 10,
      totalApprovedClean: 0,
      totalEdited: 0,
      totalRejected: 0,
      autoPublishUnlocked: false,
      updatedAt: new Date().toISOString()
    };
  }
}

export async function saveTrustLadder(
  brandRoot: string,
  state: TrustLadderState
): Promise<TrustLadderState> {
  const filePath = trustLadderPathFor(brandRoot);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  state.autoPublishUnlocked = state.consecutiveCleanApprovals >= state.trustThreshold;
  state.updatedAt = new Date().toISOString();
  await fs.writeFile(filePath, JSON.stringify(state, null, 2) + "\n", "utf8");
  return state;
}

export async function saveDraftToQueue(
  brandRoot: string,
  draft: DraftQueueItem
): Promise<DraftQueueItem> {
  const dir = draftsDirFor(brandRoot);
  await fs.mkdir(dir, { recursive: true });
  draft.contentHash = computeDraftContentHash(draft.postCaption, draft.firstCommentFaq);
  draft.updatedAt = new Date().toISOString();

  const itemPath = path.join(dir, `${draft.draftId}.json`);
  await fs.writeFile(itemPath, JSON.stringify(draft, null, 2) + "\n", "utf8");
  // Keep latest-web-draft.json synced ONLY for REAL drafts (DEMO drafts never enter live latest pointer)
  if (draft.dataMode !== "DEMO") {
    await fs.writeFile(legacyLatestDraftPath(brandRoot), JSON.stringify(draft, null, 2) + "\n", "utf8");
  }
  return draft;
}

export async function listBrandDraftQueue(
  brandRoot: string,
  limit = 30
): Promise<DraftQueueItem[]> {
  const dir = draftsDirFor(brandRoot);
  const items: DraftQueueItem[] = [];
  try {
    const files = await fs.readdir(dir);
    for (const f of files) {
      if (!f.endsWith(".json")) continue;
      try {
        const parsed = JSON.parse(await fs.readFile(path.join(dir, f), "utf8")) as DraftQueueItem;
        items.push(parsed);
      } catch {
        // Ignore corrupt file
      }
    }
  } catch {
    // Fallback to legacy single file if drafts/ not created yet
  }

  if (items.length === 0) {
    try {
      const legacy = JSON.parse(
        await fs.readFile(legacyLatestDraftPath(brandRoot), "utf8")
      ) as DraftQueueItem;
      if (legacy?.draftId) {
        legacy.originalCaption = legacy.originalCaption ?? legacy.postCaption;
        legacy.factCheckFlags = legacy.factCheckFlags ?? [];
        legacy.contentHash =
          legacy.contentHash ?? computeDraftContentHash(legacy.postCaption, legacy.firstCommentFaq);
        items.push(legacy);
      }
    } catch {
      // Empty queue
    }
  }

  items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return items.slice(0, limit);
}

export async function getDraftByIdOrLatest(
  brandRoot: string,
  draftId?: string
): Promise<DraftQueueItem | null> {
  if (draftId !== undefined) {
    const cleanId = draftId.trim();
    if (!cleanId || !/^[a-zA-Z0-9._-]+$/.test(cleanId)) {
      throw new Error(`Không tìm thấy bản nháp có mã draftId="${draftId}".`);
    }
    try {
      const raw = await fs.readFile(path.join(draftsDirFor(brandRoot), `${cleanId}.json`), "utf8");
      return JSON.parse(raw) as DraftQueueItem;
    } catch {
      throw new Error(`Không tìm thấy bản nháp có mã draftId="${cleanId}".`);
    }
  }
  // Without explicit draftId, ALWAYS skip DEMO drafts!
  const queue = await listBrandDraftQueue(brandRoot, 50);
  return queue.find((d) => d.dataMode !== "DEMO") ?? null;
}

/**
 * Atomic Publish Guard (P0-5):
 * Prevents double-click duplicate publishing, wrong-draft race conditions, DEMO leaks, and duplicate content hashes.
 */
export async function acquireDraftPublishLock(
  brandRoot: string,
  opts?: {
    draftId?: string;
    expectedContentHash?: string;
    captionOverride?: string;
    firstCommentOverride?: string;
  }
): Promise<DraftQueueItem> {
  const target = await getDraftByIdOrLatest(brandRoot, opts?.draftId);
  if (!target) {
    throw new Error("Chưa có bản nháp nào để đăng. Hãy tạo bản nháp trước.");
  }

  if (target.dataMode === "DEMO") {
    throw new Error(
      `DEMO_DRAFT_NOT_PUBLISHABLE: Bản nháp "${target.draftId}" là dữ liệu mẫu (DEMO), cấm xuất bản ra kênh thật.`
    );
  }

  if (target.status === "PUBLISHED_ON_BROWSER" || target.status === "PUBLISHING") {
    throw new Error(
      `DUPLICATE_PUBLISH_BLOCKED: Bản nháp "${target.draftId}" đã được đăng hoặc đang trong tiến trình đăng.`
    );
  }
  if (target.status === "PUBLISHING_UNCONFIRMED") {
    throw new Error(
      `PUBLISHING_UNCONFIRMED_LOCKED: Bản nháp "${target.draftId}" đang chờ xác nhận kết quả chạy trình duyệt (runId=${target.lastPublishRunId ?? "unknown"}). Chủ phải bấm "Kiểm tra lại" hoặc "Đánh dấu chưa đăng" thì mới mở lại được.`
    );
  }
  if (target.status === "PUBLISHED_UNCONFIRMED") {
    throw new Error(
      `PUBLISHED_UNCONFIRMED_LOCKED: Bản nháp "${target.draftId}" đã chạy xong nhưng thiếu postUrl xác nhận. Chủ phải kiểm tra tay hoặc bấm "Đánh dấu chưa đăng" nếu bài chưa lên.`
    );
  }
  if (target.status === "REJECTED" || target.status === "BLOCKED_BY_GATE") {
    throw new Error(
      `DRAFT_NOT_PUBLISHABLE: Bản nháp "${target.draftId}" đang ở trạng thái ${target.status}, không thể đăng.`
    );
  }

  if (
    opts?.expectedContentHash &&
    opts.expectedContentHash !== target.contentHash &&
    !opts.captionOverride
  ) {
    throw new Error(
      `DRAFT_CONTENT_MISMATCH: Nội dung bản nháp "${target.draftId}" đã thay đổi so với lúc bạn mở xem. Vui lòng tải lại hàng chờ duyệt.`
    );
  }

  const nextCaption = opts?.captionOverride?.trim() || target.postCaption;
  const nextComment = opts?.firstCommentOverride?.trim() ?? target.firstCommentFaq;
  const nextHash = computeDraftContentHash(nextCaption, nextComment);

  // Check if any OTHER draft in this brand already published the exact same contentHash!
  const allDrafts = await listBrandDraftQueue(brandRoot, 100);
  const alreadyPublishedSameHash = allDrafts.find(
    (d) =>
      d.draftId !== target.draftId &&
      d.status === "PUBLISHED_ON_BROWSER" &&
      d.contentHash === nextHash
  );
  if (alreadyPublishedSameHash) {
    throw new Error(
      `DUPLICATE_CONTENT_HASH_BLOCKED: Nội dung y hệt đã được đăng ở bản nháp "${alreadyPublishedSameHash.draftId}".`
    );
  }

  target.postCaption = nextCaption;
  target.firstCommentFaq = nextComment;
  target.contentHash = nextHash;
  target.status = "PUBLISHING";
  return saveDraftToQueue(brandRoot, target);
}

/**
 * Owner manual unlock ("Đánh dấu chưa đăng"):
 * Re-opens a draft stuck in `PUBLISHING_UNCONFIRMED`, `PUBLISHED_UNCONFIRMED`, or `HALTED_SECURITY_CHECKPOINT`
 * after the owner has manually verified on Fanpage that the post did not go live.
 */
export async function markDraftAsUnpublished(
  brandRoot: string,
  draftId: string
): Promise<DraftQueueItem> {
  const cleanId = draftId.trim();
  if (!cleanId) {
    throw new Error("MISSING_DRAFT_ID: Bắt buộc truyền draftId khi đánh dấu chưa đăng.");
  }
  const target = await getDraftByIdOrLatest(brandRoot, cleanId);
  if (!target) {
    throw new Error(`Không tìm thấy bản nháp "${cleanId}".`);
  }
  if (target.status === "PUBLISHED_ON_BROWSER") {
    throw new Error(
      `DRAFT_ALREADY_PUBLISHED: Bản nháp "${cleanId}" đã có postUrl xác nhận đăng thành công, không thể đánh dấu chưa đăng.`
    );
  }
  target.status = "READY_FOR_BROWSER_PUBLISH";
  target.lastPublishRunId = null;
  target.postUrl = null;
  return saveDraftToQueue(brandRoot, target);
}

/**
 * Human Review Decision + Owner Taste-Loop + Trust Ladder Progression (P0-4 & P2-12).
 */
export async function reviewDraftInQueue(
  brandRoot: string,
  input: {
    draftId: string;
    decision: "APPROVE" | "EDIT_AND_APPROVE" | "REJECT";
    editedCaption?: string;
    editedFirstComment?: string;
    rejectionReason?: string;
  }
): Promise<{ draft: DraftQueueItem; trustLadder: TrustLadderState }> {
  const draft = await getDraftByIdOrLatest(brandRoot, input.draftId);
  if (!draft) {
    throw new Error(`Không tìm thấy bản nháp "${input.draftId}".`);
  }
  const ladder = await readTrustLadder(brandRoot);

  // Defense-in-depth: legacy DEMO drafts in queue NEVER mutate Trust Ladder or Owner Taste memory!
  if (draft.dataMode === "DEMO") {
    if (input.decision === "REJECT") {
      draft.status = "REJECTED";
      draft.rejectionReason = input.rejectionReason?.trim() || "Từ chối bản nháp mẫu DEMO.";
    } else {
      const afterCaption = input.editedCaption?.trim() || draft.postCaption;
      const afterComment = input.editedFirstComment?.trim() ?? draft.firstCommentFaq;
      draft.postCaption = afterCaption;
      draft.firstCommentFaq = afterComment;
      draft.contentHash = computeDraftContentHash(afterCaption, afterComment);
      draft.status = "APPROVED";
      draft.approvedContentHash = draft.contentHash;
    }
    const savedDemoDraft = await saveDraftToQueue(brandRoot, draft);
    await resolveDraftWaitingEscalations(
      brandRoot,
      savedDemoDraft.draftId,
      input.decision === "REJECT" ? "REJECTED" : "APPROVED",
      input.decision === "REJECT"
        ? "Tự đóng: Chủ đã từ chối bản nháp"
        : input.decision === "EDIT_AND_APPROVE"
          ? "Tự đóng: Chủ đã sửa và duyệt bản nháp"
          : "Tự đóng: Chủ đã duyệt bản nháp"
    );
    return { draft: savedDemoDraft, trustLadder: ladder };
  }

  if (input.decision === "APPROVE") {
    draft.status = "APPROVED";
    draft.approvedContentHash = draft.contentHash;
    ladder.consecutiveCleanApprovals += 1;
    ladder.totalApprovedClean += 1;
  } else if (input.decision === "EDIT_AND_APPROVE") {
    const beforeCaption = draft.postCaption;
    const afterCaption = input.editedCaption?.trim() || draft.postCaption;
    const afterComment = input.editedFirstComment?.trim() ?? draft.firstCommentFaq;
    draft.postCaption = afterCaption;
    draft.firstCommentFaq = afterComment;
    draft.contentHash = computeDraftContentHash(afterCaption, afterComment);
    draft.approvedContentHash = draft.contentHash;
    draft.status = "APPROVED";

    ladder.consecutiveCleanApprovals = 0;
    ladder.totalEdited += 1;
    if (beforeCaption !== afterCaption) {
      await recordOwnerTasteSample(
        brandRoot,
        draft.agentId || "content-strategist",
        beforeCaption,
        afterCaption,
        input.rejectionReason?.trim() || "owner-edited-before-approval"
      );
    }
  } else {
    draft.status = "REJECTED";
    draft.rejectionReason = input.rejectionReason?.trim() || "Chủ doanh nghiệp từ chối bản nháp.";
    ladder.consecutiveCleanApprovals = 0;
    ladder.totalRejected += 1;
    await recordOwnerTasteSample(
      brandRoot,
      draft.agentId || "content-strategist",
      draft.postCaption,
      "[REJECTED_BY_OWNER]",
      draft.rejectionReason
    );
  }

  const [savedDraft, savedLadder] = await Promise.all([
    saveDraftToQueue(brandRoot, draft),
    saveTrustLadder(brandRoot, ladder)
  ]);
  await resolveDraftWaitingEscalations(
    brandRoot,
    savedDraft.draftId,
    input.decision === "REJECT" ? "REJECTED" : "APPROVED",
    input.decision === "REJECT"
      ? "Tự đóng: Chủ đã từ chối bản nháp"
      : input.decision === "EDIT_AND_APPROVE"
        ? "Tự đóng: Chủ đã sửa và duyệt bản nháp"
        : "Tự đóng: Chủ đã duyệt bản nháp"
  );
  return { draft: savedDraft, trustLadder: savedLadder };
}

const IndependentReviewerSchema = z.object({
  independentScore: z.number().min(0).max(10),
  factCheckFlags: z.array(z.string()),
  critique: z.string().min(1)
});

export const ClaudeIndependentReviewerSchema = z.object({
  score: z.number().min(0).max(10),
  factCheckFlags: z.array(z.string()),
  critique: z.string().min(1)
});

/**
 * Independent Cross-Reviewer (P0-4 & Part 1.3):
 * Accepts common StructuredLlmProvider (`ClaudeCliProvider` or `NineRouterClient`).
 * - When `ClaudeCliProvider` is used: sends SSOT, product pricing table, and candidate copy,
 *   expecting `{ score, factCheckFlags, critique }`. If `ClaudeCliProvider` fails for ANY reason,
 *   returns `independentScore = null` (fail-closed — draft CANNOT be auto-approved!).
 * - When `NineRouterClient` or offline deterministic rubric is used: preserves legacy behavior.
 */
export async function evaluateIndependentReviewerScore(
  brandContext: BrandContext,
  candidate: {
    postCaption: string;
    firstCommentFaq: string;
    hookVariants: HookVariant[];
    ssotSummary?: string;
  },
  reviewer?: StructuredLlmProvider | NineRouterClient
): Promise<{
  independentScore: number | null;
  factCheckFlags: string[];
  critique: string;
}> {
  let score = 9.2;
  const flags: string[] = [];
  const critiques: string[] = [];

  const copyLint = lintMarketingCopy(`${candidate.postCaption}\n${candidate.firstCommentFaq}`, {
    complianceLevel: brandContext.complianceLevel,
    brandBannedWords: brandContext.voiceAndVisuals.bannedWords,
    approvedLegalExceptions: brandContext.voiceAndVisuals.approvedLegalExceptions,
    approvedProofSnippets: brandContext.approvedProofSnippets
  });
  if (!copyLint.passed) {
    score -= 3.5;
    critiques.push(
      `Vi phạm từ cấm/văn mẫu: ${copyLint.floorViolations.map((v) => v.code).join(", ")}`
    );
  }

  // Fact-check any explicit VND numbers in postCaption against SSOT SKU prices
  const validPrices = new Set(brandContext.products.map((p) => p.sellingPriceVnd));
  const priceRegex = /(\d{1,3}(?:[.,]\d{3})+)\s*(?:đ|đồng|vnd)/gi;
  let m: RegExpExecArray | null;
  while ((m = priceRegex.exec(candidate.postCaption)) !== null) {
    const numeric = Number(m[1]!.replace(/[.,]/g, ""));
    if (numeric >= 10_000 && !validPrices.has(numeric)) {
      flags.push(
        `Cần kiểm chứng con số "${m[0]}" — không trùng khớp giá niêm yết SSOT (${Array.from(validPrices)
          .map((p) => p.toLocaleString("vi-VN"))
          .join(" / ")} VND).`
      );
      score -= 1.5;
    }
  }

  const distinctTactics = new Set(candidate.hookVariants.map((h) => h.tactic.trim().toUpperCase()));
  if (candidate.hookVariants.length > 0 && distinctTactics.size < Math.min(4, candidate.hookVariants.length)) {
    score -= 1.0;
    critiques.push("Các biến thể Hook còn trùng lặp chiến thuật mở đầu.");
  }

  if (candidate.postCaption.trim().length < 30) {
    score -= 1.5;
    critiques.push("Nội dung bài đăng quá ngắn, thiếu chi tiết giá trị thực tế.");
  }

  const isClaudeReviewer =
    reviewer instanceof ClaudeCliProvider ||
    (reviewer !== undefined &&
      "providerKind" in reviewer &&
      reviewer.providerKind === "CLAUDE_CODE");

  if (isClaudeReviewer && reviewer) {
    try {
      const claudeRev = await reviewer.completeStructured({
        purpose: "independent-reviewer",
        systemInstruction:
          "[INDEPENDENT_REVIEWER] Bạn là Giám khảo Độc lập (không có bất kỳ tool nào) kiểm tra chéo bản nháp Marketing đối chiếu hồ sơ SSOT và bảng giá gốc. Chấm điểm khắt khe 0-10 vào trường `score`, liệt kê mọi chi tiết chưa có bằng chứng vào `factCheckFlags`, và nêu nhận xét cụ thể vào `critique`.",
        userPrompt: JSON.stringify({
          ssot: {
            brandName: brandContext.brandName,
            uspStatement: brandContext.uspStatement,
            complianceLevel: brandContext.complianceLevel,
            bannedWords: brandContext.voiceAndVisuals.bannedWords,
            approvedLegalExceptions: brandContext.voiceAndVisuals.approvedLegalExceptions,
            approvedProofSnippets: brandContext.approvedProofSnippets,
            ...(candidate.ssotSummary ? { rawSsotSummary: candidate.ssotSummary } : {})
          },
          pricingTable: brandContext.products,
          candidateToReview: {
            postCaption: candidate.postCaption,
            firstCommentFaq: candidate.firstCommentFaq,
            hookVariants: candidate.hookVariants
          }
        }),
        outputSchema: ClaudeIndependentReviewerSchema
      });

      score = Math.min(score, claudeRev.score);
      for (const f of claudeRev.factCheckFlags) {
        if (!flags.includes(f)) flags.push(f);
      }
      if (claudeRev.critique) critiques.push(claudeRev.critique);

      const finalScore = Math.max(0, Math.min(10, Number(score.toFixed(1))));
      return {
        independentScore: finalScore,
        factCheckFlags: flags,
        critique: critiques.join(" | ") || "Đạt chuẩn đối chiếu SSOT & chống văn mẫu."
      };
    } catch (err) {
      // Fail-closed rule: Reviewer failure -> independentScore = null -> NEVER auto-approved!
      const errMsg = err instanceof Error ? err.message : String(err);
      flags.push(`REVIEWER_FAILED: ${errMsg}`);
      critiques.push(`Không chấm được qua Claude Reviewer độc lập (${errMsg})`);
      return {
        independentScore: null,
        factCheckFlags: flags,
        critique: critiques.join(" | ")
      };
    }
  }

  // Legacy NineRouter / offline rubric path
  if (reviewer) {
    try {
      const singleAttemptRouter = new (reviewer.constructor as new (opts: {
        baseUrl?: string;
        apiKey?: string;
        model?: string;
        maxRetries?: number;
      }) => NineRouterClient)({
        baseUrl: (reviewer as unknown as { baseUrl: string }).baseUrl,
        apiKey: (reviewer as unknown as { apiKey: string }).apiKey,
        model: (reviewer as unknown as { model: string }).model,
        maxRetries: 0
      });
      const llmRev = await singleAttemptRouter.completeStructured({
        systemInstruction:
          "[INDEPENDENT_REVIEWER] Bạn là Giám khảo Độc lập kiểm tra chéo bản nháp Marketing đối chiếu SSOT. Chấm điểm khắt khe 0-10 và liệt kê mọi chi tiết chưa có bằng chứng vào factCheckFlags.",
        userPrompt: JSON.stringify({
          brandName: brandContext.brandName,
          validProducts: brandContext.products,
          approvedProofs: brandContext.approvedProofSnippets,
          draftCaption: candidate.postCaption,
          draftFirstComment: candidate.firstCommentFaq
        }),
        outputSchema: IndependentReviewerSchema
      });
      score = Math.min(score, llmRev.independentScore);
      for (const f of llmRev.factCheckFlags) {
        if (!flags.includes(f)) flags.push(f);
      }
      if (llmRev.critique) critiques.push(llmRev.critique);
    } catch {
      // Deterministic rubric stands when endpoint is a single-schema mock
    }
  }

  const finalScore = Math.max(0, Math.min(10, Number(score.toFixed(1))));
  return {
    independentScore: finalScore,
    factCheckFlags: flags,
    critique: critiques.join(" | ") || "Đạt chuẩn đối chiếu SSOT & chống văn mẫu."
  };
}
