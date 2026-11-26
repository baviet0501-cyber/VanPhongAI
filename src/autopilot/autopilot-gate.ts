import fs from "node:fs/promises";
import path from "node:path";
import { BrandContextSchema } from "../schemas/brand-context.schema.js";
import { lintMarketingCopy } from "../engines/compliance-gates.js";
import { runBrainLint } from "../brain/brain-lint.js";
import {
  enqueueOwnerEscalation,
  type OwnerEscalationItem
} from "./owner-inbox.js";
import type { OptionalTelegramAdapter } from "./telegram-adapter.js";

export interface AutopilotGateReceipt {
  cellId: string;
  verifiedAt: string;
  crossReviewScore: number;
  brainLintClean: true;
  floorViolationsCount: 0;
}

export interface AutopilotCandidateInput {
  cellId: string;
  content: string;
  firstCommentFaq: string;
  crossReviewScore: number;
}

export interface AutopilotGateVerdict {
  autoApproved: boolean;
  receipt: AutopilotGateReceipt | null;
  escalation: OwnerEscalationItem | null;
}

export function isValidAutopilotReceipt(
  receipt: AutopilotGateReceipt | undefined | null
): receipt is AutopilotGateReceipt {
  if (!receipt) return false;
  return (
    receipt.brainLintClean === true &&
    receipt.floorViolationsCount === 0 &&
    typeof receipt.crossReviewScore === "number" &&
    receipt.crossReviewScore >= 8.0
  );
}

export async function evaluateAutopilotPublishGate(
  brandRoot: string,
  candidate: AutopilotCandidateInput,
  telegramAdapter?: OptionalTelegramAdapter,
  opts?: { suppressEscalationOnFirstAttempt?: boolean }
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

  if (!copyLint.passed || candidate.crossReviewScore < 8.0) {
    const reasons: string[] = [];
    if (!copyLint.passed) {
      reasons.push(
        `Vi phạm cổng cơ học: ${copyLint.floorViolations.map((v) => v.code).join(", ")}`
      );
    }
    if (candidate.crossReviewScore < 8.0) {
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

    const esc = await enqueueOwnerEscalation(brandRoot, {
      type: "QUALITY_GATE_FAILED_TWICE",
      title: `Bài [${candidate.cellId}] chưa qua Cổng Tự Quyết 3 Lớp`,
      summary: reasons.join(" | "),
      dedupeKey: `QUALITY_GATE_FAILED_TWICE:${candidate.cellId}:${new Date().toISOString().slice(0, 10)}`
    });
    if (telegramAdapter && !esc.wasDeduplicated) {
      await telegramAdapter.notifyEscalationIfEnabled(esc);
    }
    return { autoApproved: false, receipt: null, escalation: esc, failureReasons: reasons };
  }

  return {
    autoApproved: true,
    receipt: {
      cellId: candidate.cellId,
      verifiedAt: new Date().toISOString(),
      crossReviewScore: candidate.crossReviewScore,
      brainLintClean: true,
      floorViolationsCount: 0
    },
    escalation: null,
    failureReasons: []
  };
}
