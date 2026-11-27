import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { BrandContextSchema } from "../schemas/brand-context.schema.js";
import { lintMarketingCopy } from "../engines/compliance-gates.js";
import { runBrainLint } from "../brain/brain-lint.js";
import { computeDraftContentHash } from "./draft-queue-and-trust.js";
import {
  enqueueOwnerEscalation,
  type OwnerEscalationItem
} from "./owner-inbox.js";
import type { OptionalTelegramAdapter } from "./telegram-adapter.js";

export const MAX_AUTOPILOT_RECEIPT_TTL_MS = 15 * 60 * 1000; // Hard cap: 15 minutes

// Process-ephemeral random HMAC key — held strictly in memory, NEVER written to disk or exported.
const PROCESS_RECEIPT_HMAC_KEY = crypto.randomBytes(32);
const consumedReceiptIds = new Set<string>();

export interface AutopilotGateReceipt {
  receiptId: string;
  draftId: string;
  cellId: string;
  contentHash: string;
  issuedAt: string;
  expiresAt: string;
  verifiedAt: string;
  crossReviewScore: number;
  brainLintClean: true;
  floorViolationsCount: 0;
  hmacSignature: string;
}

export interface AutopilotCandidateInput {
  draftId?: string;
  cellId: string;
  content: string;
  firstCommentFaq: string;
  crossReviewScore: number | null;
}

export interface AutopilotGateVerdict {
  autoApproved: boolean;
  receipt: AutopilotGateReceipt | null;
  escalation: OwnerEscalationItem | null;
}

export interface AutopilotReceiptVerifyContext {
  content: string;
  firstCommentFaq: string;
  draftId?: string;
  nowMs?: number;
}

function computeReceiptHmac(fields: {
  receiptId: string;
  draftId: string;
  cellId: string;
  contentHash: string;
  issuedAt: string;
  expiresAt: string;
  crossReviewScore: number;
}): string {
  const canonical = [
    fields.receiptId,
    fields.draftId,
    fields.cellId,
    fields.contentHash,
    fields.issuedAt,
    fields.expiresAt,
    fields.crossReviewScore.toFixed(4),
    "brainLintClean=1",
    "floorViolationsCount=0"
  ].join("|");
  return crypto
    .createHmac("sha256", PROCESS_RECEIPT_HMAC_KEY)
    .update(canonical, "utf8")
    .digest("hex");
}

/**
 * Verifies an Autopilot 3-Layer Receipt and consumes it atomically (single-use).
 * Rejects forged/unsigned receipts, expired receipts (>15m or past expiresAt),
 * contentHash mismatches against the payload about to be published, draftId mismatches,
 * and replayed receipts.
 */
export function isValidAutopilotReceipt(
  receipt: AutopilotGateReceipt | undefined | null,
  verifyContext?: AutopilotReceiptVerifyContext
): receipt is AutopilotGateReceipt {
  if (!receipt || !verifyContext) return false;
  if (
    receipt.brainLintClean !== true ||
    receipt.floorViolationsCount !== 0 ||
    typeof receipt.crossReviewScore !== "number" ||
    !Number.isFinite(receipt.crossReviewScore) ||
    receipt.crossReviewScore < 8.0
  ) {
    return false;
  }

  if (
    typeof receipt.receiptId !== "string" ||
    !receipt.receiptId.trim() ||
    typeof receipt.draftId !== "string" ||
    !receipt.draftId.trim() ||
    typeof receipt.cellId !== "string" ||
    !receipt.cellId.trim() ||
    typeof receipt.contentHash !== "string" ||
    !receipt.contentHash.trim() ||
    typeof receipt.issuedAt !== "string" ||
    typeof receipt.expiresAt !== "string" ||
    typeof receipt.hmacSignature !== "string" ||
    !/^[0-9a-f]{64}$/i.test(receipt.hmacSignature)
  ) {
    return false;
  }

  if (verifyContext.draftId && receipt.draftId !== verifyContext.draftId) {
    return false;
  }

  const actualContentHash = computeDraftContentHash(
    verifyContext.content,
    verifyContext.firstCommentFaq
  );
  if (receipt.contentHash !== actualContentHash) {
    return false;
  }

  const issuedMs = Date.parse(receipt.issuedAt);
  const expiresMs = Date.parse(receipt.expiresAt);
  if (!Number.isFinite(issuedMs) || !Number.isFinite(expiresMs)) {
    return false;
  }
  if (expiresMs <= issuedMs || expiresMs - issuedMs > MAX_AUTOPILOT_RECEIPT_TTL_MS) {
    return false;
  }

  const nowMs = verifyContext.nowMs ?? Date.now();
  if (nowMs > expiresMs) {
    return false;
  }

  const expectedSigHex = computeReceiptHmac({
    receiptId: receipt.receiptId,
    draftId: receipt.draftId,
    cellId: receipt.cellId,
    contentHash: receipt.contentHash,
    issuedAt: receipt.issuedAt,
    expiresAt: receipt.expiresAt,
    crossReviewScore: receipt.crossReviewScore
  });

  const sigBuf = Buffer.from(receipt.hmacSignature.toLowerCase(), "hex");
  const expectedBuf = Buffer.from(expectedSigHex, "hex");
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return false;
  }

  if (consumedReceiptIds.has(receipt.receiptId)) {
    return false;
  }
  consumedReceiptIds.add(receipt.receiptId);
  return true;
}

export async function evaluateAutopilotPublishGate(
  brandRoot: string,
  candidate: AutopilotCandidateInput,
  telegramAdapter?: OptionalTelegramAdapter,
  opts?: {
    suppressEscalationOnFirstAttempt?: boolean;
    issuedAtMs?: number;
    ttlMs?: number;
  }
): Promise<AutopilotGateVerdict & { failureReasons: string[] }> {
  const brainLint = await runBrainLint(brandRoot);
  if (!brainLint.clean) {
    const esc = await enqueueOwnerEscalation(brandRoot, {
      type: "SSOT_PRICE_OR_POLICY_CHANGE",
      title: `Phát hiện lệch dữ liệu giá/SSOT khi chuẩn bị đăng [${candidate.cellId}]`,
      summary: brainLint.issues.map((i) => i.message).join(" | "),
      dedupeKey: `SSOT_PRICE_OR_POLICY_CHANGE:${candidate.cellId}:${new Date().toISOString().slice(0, 10)}`
    });
    if (telegramAdapter && !esc.wasDeduplicated) {
      await telegramAdapter.notifyEscalationIfEnabled(esc);
    }
    return {
      autoApproved: false,
      receipt: null,
      escalation: esc,
      failureReasons: [esc.summary]
    };
  }

  const contextPath = path.join(brandRoot, "dist", "brand_context.json");
  const brandContext = BrandContextSchema.parse(
    JSON.parse(await fs.readFile(contextPath, "utf8"))
  );

  const copyLint = lintMarketingCopy(`${candidate.content}\n${candidate.firstCommentFaq}`, {
    complianceLevel: brandContext.complianceLevel,
    brandBannedWords: brandContext.voiceAndVisuals.bannedWords,
    approvedLegalExceptions: brandContext.voiceAndVisuals.approvedLegalExceptions,
    approvedProofSnippets: brandContext.approvedProofSnippets
  });

  const scoreMissingOrLow =
    candidate.crossReviewScore === null ||
    !Number.isFinite(candidate.crossReviewScore) ||
    candidate.crossReviewScore < 8.0;

  if (!copyLint.passed || scoreMissingOrLow) {
    const reasons: string[] = [];
    if (!copyLint.passed) {
      reasons.push(
        `Vi phạm cổng cơ học: ${copyLint.floorViolations.map((v) => v.code).join(", ")}`
      );
    }
    if (candidate.crossReviewScore === null || !Number.isFinite(candidate.crossReviewScore)) {
      reasons.push("Reviewer độc lập chưa chấm được điểm (independentScore = null — đóng an toàn)");
    } else if (candidate.crossReviewScore < 8.0) {
      reasons.push(`Điểm chấm chéo ${candidate.crossReviewScore}/10 < 8.0`);
    }

    // P1-7: Allow caller to run 1 self-revision attempt first before firing QUALITY_GATE_FAILED_TWICE!
    if (opts?.suppressEscalationOnFirstAttempt) {
      return {
        autoApproved: false,
        receipt: null,
        escalation: null,
        failureReasons: reasons
      };
    }

    const cleanDraftId = candidate.draftId?.trim();
    const esc = await enqueueOwnerEscalation(brandRoot, {
      type: "QUALITY_GATE_FAILED_TWICE",
      title: cleanDraftId
        ? `Bài [${candidate.cellId}] [${cleanDraftId}] chưa qua Cổng Tự Quyết 3 Lớp`
        : `Bài [${candidate.cellId}] chưa qua Cổng Tự Quyết 3 Lớp`,
      summary: reasons.join(" | "),
      dedupeKey: cleanDraftId
        ? `QUALITY_GATE_FAILED_TWICE:${cleanDraftId}:${new Date().toISOString().slice(0, 10)}`
        : `QUALITY_GATE_FAILED_TWICE:${candidate.cellId}:${new Date().toISOString().slice(0, 10)}`,
      ...(cleanDraftId ? { draftId: cleanDraftId } : {})
    });
    if (telegramAdapter && !esc.wasDeduplicated) {
      await telegramAdapter.notifyEscalationIfEnabled(esc);
    }
    return { autoApproved: false, receipt: null, escalation: esc, failureReasons: reasons };
  }

  const verifiedNumericScore = candidate.crossReviewScore as number;
  const issuedAtMs = opts?.issuedAtMs ?? Date.now();
  const boundedTtlMs = Math.min(
    MAX_AUTOPILOT_RECEIPT_TTL_MS,
    Math.max(1, Math.floor(opts?.ttlMs ?? MAX_AUTOPILOT_RECEIPT_TTL_MS))
  );
  const issuedAt = new Date(issuedAtMs).toISOString();
  const expiresAt = new Date(issuedAtMs + boundedTtlMs).toISOString();
  const receiptId = `rcpt-${crypto.randomUUID()}`;
  const draftId =
    candidate.draftId?.trim() || `draft-gate-${crypto.randomBytes(4).toString("hex")}`;
  const contentHash = computeDraftContentHash(candidate.content, candidate.firstCommentFaq);
  const hmacSignature = computeReceiptHmac({
    receiptId,
    draftId,
    cellId: candidate.cellId,
    contentHash,
    issuedAt,
    expiresAt,
    crossReviewScore: verifiedNumericScore
  });

  return {
    autoApproved: true,
    receipt: {
      receiptId,
      draftId,
      cellId: candidate.cellId,
      contentHash,
      issuedAt,
      expiresAt,
      verifiedAt: issuedAt,
      crossReviewScore: verifiedNumericScore,
      brainLintClean: true,
      floorViolationsCount: 0,
      hmacSignature
    },
    escalation: null,
    failureReasons: []
  };
}
