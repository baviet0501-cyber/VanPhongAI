import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { getActiveBrand, getBrandPaths } from "../brain/vault.js";
import { listBrandDraftQueue, type DraftQueueItem } from "../autopilot/draft-queue-and-trust.js";
import { BrandContextSchema } from "../schemas/brand-context.schema.js";
import {
  ALLOWED_CODEX_MODELS,
  readAgentRuntime
} from "../agents/agent-runtime-config.js";
import {
  ClaudeCliProvider,
  type ClaudeCliRunner
} from "./claude-cli-provider.js";
import {
  CodexCliProvider,
  type CodexCliRunner
} from "./codex-cli-provider.js";
import { parseClaudeJsonUsage, parseCodexJsonlUsage } from "./usage-ledger.js";

const ReviewerComparisonResultSchema = z.object({
  score: z.number().min(0).max(10),
  factCheckFlags: z.array(z.string()),
  critique: z.string().min(1)
});

export interface ReviewerSideSampleResult {
  score: number | null;
  passed: boolean;
  factCheckFlags: string[];
  critique: string;
  durationMs: number;
  inputTokens: number;
  outputTokens: number;
  error: string | null;
}

export interface ReviewerCompareSampleRow {
  draftId: string;
  cellId: string;
  claude: ReviewerSideSampleResult;
  codex: ReviewerSideSampleResult;
  verdictMatch: boolean;
  scoreDiff: number | null;
}

export interface ReviewerCompareReport {
  role: "reviewer";
  readOnly: true;
  activeBrand: string;
  sampleCount: number;
  claudeModel: string;
  codexModel: string;
  agreementRatePct: number;
  avgAbsScoreDiff: number | null;
  avgSignedScoreDiff: number | null;
  claudeTotalDurationMs: number;
  codexTotalDurationMs: number;
  claudeTokens: { input: number; output: number };
  codexTokens: { input: number; output: number };
  samples: ReviewerCompareSampleRow[];
}

export async function compareReviewerModels(
  rootDir: string,
  opts?: {
    role?: string;
    sampleCount?: number;
    claudeModel?: string;
    codexModel?: string;
    claudeCliPath?: string;
    codexCliPath?: string;
    claudeRunner?: ClaudeCliRunner;
    codexRunner?: CodexCliRunner;
  }
): Promise<ReviewerCompareReport> {
  const role = (opts?.role ?? "reviewer").trim();
  if (role !== "reviewer") {
    throw new Error(
      `COMPARE_ROLE_UNSUPPORTED: Đợt này chỉ hỗ trợ so sánh vai 'reviewer' (CODEX chưa chạy chuỗi).`
    );
  }

  const limit = Math.max(1, Math.min(20, Math.floor(opts?.sampleCount ?? 3)));
  const activeBrand = await getActiveBrand(rootDir);
  const paths = getBrandPaths(rootDir, activeBrand);

  const [brandContextRaw, drafts, runtimeState] = await Promise.all([
    fs.readFile(path.join(paths.distDir, "brand_context.json"), "utf8"),
    listBrandDraftQueue(paths.brandRoot, 200),
    readAgentRuntime(rootDir)
  ]);
  const brandContext = BrandContextSchema.parse(JSON.parse(brandContextRaw));

  const realDrafts = drafts.filter((d) => d.dataMode !== "DEMO");
  const scoredFirst = [
    ...realDrafts.filter((d) => typeof d.crossReviewScore === "number"),
    ...realDrafts.filter((d) => typeof d.crossReviewScore !== "number")
  ];
  const selectedDrafts: DraftQueueItem[] = scoredFirst.slice(0, limit);
  if (selectedDrafts.length === 0) {
    throw new Error(
      `NO_DRAFTS_FOR_COMPARE: Thương hiệu '${activeBrand}' chưa có bản nháp thật nào trong campaigns/drafts/ để so sánh.`
    );
  }

  const reviewerCfg = runtimeState.config.roles.reviewer;
  const claudeModel =
    opts?.claudeModel?.trim() ||
    (reviewerCfg.provider === "CLAUDE_CODE" ? reviewerCfg.model : runtimeState.config.roles.orchestrator.model) ||
    "sonnet";
  const codexModel =
    opts?.codexModel?.trim() ||
    (reviewerCfg.provider === "CODEX" ? reviewerCfg.model : ALLOWED_CODEX_MODELS[0]);

  let claudeTokensIn = 0;
  let claudeTokensOut = 0;
  let codexTokensIn = 0;
  let codexTokensOut = 0;

  const wrappedClaudeRunner: ClaudeCliRunner | undefined = opts?.claudeRunner
    ? async (req) => {
        const res = await opts.claudeRunner!(req);
        const u = parseClaudeJsonUsage(res.stdout);
        claudeTokensIn += u.inputTokens;
        claudeTokensOut += u.outputTokens;
        return res;
      }
    : undefined;

  const wrappedCodexRunner: CodexCliRunner | undefined = opts?.codexRunner
    ? async (req) => {
        const res = await opts.codexRunner!(req);
        const u = parseCodexJsonlUsage(res.stdout);
        codexTokensIn += u.inputTokens;
        codexTokensOut += u.outputTokens;
        return res;
      }
    : undefined;

  const claudeProvider = new ClaudeCliProvider({
    rootDir,
    brandRoot: paths.brandRoot,
    claudeCliPath: opts?.claudeCliPath,
    model: claudeModel,
    disableRuntimeRoleOverride: true,
    skipQuotaTracking: true,
    ...(wrappedClaudeRunner ? { runner: wrappedClaudeRunner } : {})
  });

  const codexProvider = new CodexCliProvider({
    rootDir,
    brandRoot: paths.brandRoot,
    codexCliPath: opts?.codexCliPath,
    model: codexModel,
    skipQuotaTracking: true,
    ...(wrappedCodexRunner ? { runner: wrappedCodexRunner } : {})
  });

  const systemInstruction =
    "[INDEPENDENT_REVIEWER] Bạn là Giám khảo Độc lập (không có bất kỳ tool nào) kiểm tra chéo bản nháp Marketing đối chiếu hồ sơ SSOT và bảng giá gốc. Chấm điểm khắt khe 0-10 vào trường `score`, liệt kê mọi chi tiết chưa có bằng chứng vào `factCheckFlags`, và nêu nhận xét cụ thể vào `critique`.";

  const samples: ReviewerCompareSampleRow[] = [];
  let claudeTotalDurationMs = 0;
  let codexTotalDurationMs = 0;

  for (const draft of selectedDrafts) {
    const userPrompt = JSON.stringify({
      ssot: {
        brandName: brandContext.brandName,
        uspStatement: brandContext.uspStatement,
        complianceLevel: brandContext.complianceLevel,
        bannedWords: brandContext.voiceAndVisuals.bannedWords,
        approvedLegalExceptions: brandContext.voiceAndVisuals.approvedLegalExceptions,
        approvedProofSnippets: brandContext.approvedProofSnippets
      },
      pricingTable: brandContext.products,
      candidateToReview: {
        postCaption: draft.postCaption,
        firstCommentFaq: draft.firstCommentFaq,
        hookVariants: draft.hookVariants ?? []
      }
    });

    const prevClaudeIn = claudeTokensIn;
    const prevClaudeOut = claudeTokensOut;
    const claudeStart = Date.now();
    let claudeSide: ReviewerSideSampleResult;
    try {
      const res = await claudeProvider.completeStructured({
        purpose: "reviewer-compare",
        systemInstruction,
        userPrompt,
        outputSchema: ReviewerComparisonResultSchema
      });
      const dur = Date.now() - claudeStart;
      claudeTotalDurationMs += dur;
      claudeSide = {
        score: res.score,
        passed: res.score >= 8.0 && res.factCheckFlags.length === 0,
        factCheckFlags: res.factCheckFlags,
        critique: res.critique,
        durationMs: dur,
        inputTokens: claudeTokensIn - prevClaudeIn,
        outputTokens: claudeTokensOut - prevClaudeOut,
        error: null
      };
    } catch (err) {
      const dur = Date.now() - claudeStart;
      claudeTotalDurationMs += dur;
      claudeSide = {
        score: null,
        passed: false,
        factCheckFlags: [],
        critique: "",
        durationMs: dur,
        inputTokens: claudeTokensIn - prevClaudeIn,
        outputTokens: claudeTokensOut - prevClaudeOut,
        error: err instanceof Error ? err.message : String(err)
      };
    }

    const prevCodexIn = codexTokensIn;
    const prevCodexOut = codexTokensOut;
    const codexStart = Date.now();
    let codexSide: ReviewerSideSampleResult;
    try {
      const res = await codexProvider.completeStructured({
        purpose: "reviewer-compare",
        systemInstruction,
        userPrompt,
        outputSchema: ReviewerComparisonResultSchema
      });
      const dur = Date.now() - codexStart;
      codexTotalDurationMs += dur;
      codexSide = {
        score: res.score,
        passed: res.score >= 8.0 && res.factCheckFlags.length === 0,
        factCheckFlags: res.factCheckFlags,
        critique: res.critique,
        durationMs: dur,
        inputTokens: codexTokensIn - prevCodexIn,
        outputTokens: codexTokensOut - prevCodexOut,
        error: null
      };
    } catch (err) {
      const dur = Date.now() - codexStart;
      codexTotalDurationMs += dur;
      codexSide = {
        score: null,
        passed: false,
        factCheckFlags: [],
        critique: "",
        durationMs: dur,
        inputTokens: codexTokensIn - prevCodexIn,
        outputTokens: codexTokensOut - prevCodexOut,
        error: err instanceof Error ? err.message : String(err)
      };
    }

    const verdictMatch =
      claudeSide.error === null &&
      codexSide.error === null &&
      claudeSide.passed === codexSide.passed;
    const scoreDiff =
      claudeSide.score !== null && codexSide.score !== null
        ? Number((codexSide.score - claudeSide.score).toFixed(2))
        : null;

    samples.push({
      draftId: draft.draftId,
      cellId: draft.cellId,
      claude: claudeSide,
      codex: codexSide,
      verdictMatch,
      scoreDiff
    });
  }

  const matchedCount = samples.filter((s) => s.verdictMatch).length;
  const numericDiffs = samples
    .map((s) => s.scoreDiff)
    .filter((d): d is number => d !== null);
  const avgAbsScoreDiff =
    numericDiffs.length > 0
      ? Number(
          (numericDiffs.reduce((acc, d) => acc + Math.abs(d), 0) / numericDiffs.length).toFixed(2)
        )
      : null;
  const avgSignedScoreDiff =
    numericDiffs.length > 0
      ? Number((numericDiffs.reduce((acc, d) => acc + d, 0) / numericDiffs.length).toFixed(2))
      : null;

  return {
    role: "reviewer",
    readOnly: true,
    activeBrand,
    sampleCount: samples.length,
    claudeModel,
    codexModel,
    agreementRatePct: Number(((matchedCount / samples.length) * 100).toFixed(1)),
    avgAbsScoreDiff,
    avgSignedScoreDiff,
    claudeTotalDurationMs,
    codexTotalDurationMs,
    claudeTokens: { input: claudeTokensIn, output: claudeTokensOut },
    codexTokens: { input: codexTokensIn, output: codexTokensOut },
    samples
  };
}
