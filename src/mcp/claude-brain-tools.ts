import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import {
  BrandIsolationError,
  getActiveBrand,
  getBrandPaths,
  resolveBrandPath
} from "../brain/vault.js";
import {
  BrandContextSchema,
  BusinessModelEnum,
  EconomicMetricOriginEnum,
  IndustryPackEnum,
  type BrandContext
} from "../schemas/brand-context.schema.js";
import {
  HookVariantSchema,
  VideoSceneSpecSchema,
  type StoryboardBatch
} from "../schemas/workflow-and-chat.schema.js";
import { runBrandAutoRecon } from "../onboarding/auto-recon.js";
import {
  compileBrandBrain,
  inspectBrandProductNameWarnings,
  inspectUnconfirmedEconomicAssumptions
} from "../onboarding/brand-compiler.js";
import { exportAll1ChatKnowledgeBase } from "../bridges/chat-bridge.js";
import { exportWorkflowBatch } from "../bridges/workflow-bridge.js";
import {
  readPublicPage,
  type PublicPageReaderOptions
} from "../bridges/public-page-reader.js";
import {
  lintMarketingCopy,
  lintVideoSceneNoDuplication
} from "../engines/compliance-gates.js";
import { loadVoiceProfilePromptBlock } from "../brain/voice-profile.js";
import {
  proposeMemoryUpdates,
  recallMemory
} from "../brain/memory/index.js";
import {
  computeDraftContentHash,
  evaluateIndependentReviewerScore,
  getDraftByIdOrLatest,
  listBrandDraftQueue,
  saveDraftToQueue,
  type DraftQueueItem
} from "../autopilot/draft-queue-and-trust.js";
import { evaluateAutopilotPublishGate } from "../autopilot/autopilot-gate.js";
import { enqueueOwnerEscalation } from "../autopilot/owner-inbox.js";
import { OptionalTelegramAdapter } from "../autopilot/telegram-adapter.js";
import {
  executeEmergencyStopForBrand,
  readBrandAutonomy,
  submitAutonomyViaMcp
} from "../autopilot/brand-autonomy.js";
import { readAdsLedger } from "../bridges/meta-ads-writer.js";
import { readClaudeDailyUsage } from "../llm/claude-cli-provider.js";
import { summarizeUsageLast7Days } from "../llm/usage-ledger.js";
import {
  addManualCompetitorTarget,
  checkCompetitorsDiscoveryDue,
  excludeCompetitorByOwner,
  readBrandCompetitors,
  submitCompetitorDiscoveryCandidates
} from "../brain/competitors-registry.js";
import {
  checkNewsBriefDue,
  excludeNewsSourceByOwner,
  readBrandNewsSources,
  readLatestUsableNewsBriefForContent,
  submitDailyNewsBrief,
  todayYmdUtc7
} from "../brain/news-briefs.js";
import {
  AGENT_REGISTRY_SPECS,
  type AgentScheduleState,
  type SpecialistAgentId
} from "../agents/agent-workspace.js";

void excludeCompetitorByOwner; // Loaded to ensure Telegram /bodoithu hook is registered
void excludeNewsSourceByOwner; // Loaded to ensure Telegram /bonguon hook is registered
import {
  buildWorkspaceLlmProvider,
  getMaskedConnectionsView,
  readBrandConnections,
  readGlobalConnections
} from "../office-server/connections-manager.js";
import { publishWebDraftViaBrowser } from "../office-server/live-web-composer.js";

let pageReaderOptionsForTests: PublicPageReaderOptions | undefined;

export function setMcpPageReaderOptionsForTests(opts?: PublicPageReaderOptions): void {
  pageReaderOptionsForTests = opts;
}

export function isDryRunEnabled(): boolean {
  const v = (process.env.VP_DRY_RUN ?? "").trim().toLowerCase();
  return v === "1" || v === "true";
}

// ============================================================================
// ZOD INPUT SCHEMAS FOR ALL PART 2 MCP TOOLS
// ============================================================================

export const BrandSetupStatusInputSchema = z.object({}).strict().optional().default({});

export const BrandSetupSubmitInputSchema = z.object({
  brandName: z.string().min(1),
  uspStatement: z.string().min(5),
  websiteUrl: z.url().optional(),
  primaryHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  businessModel: BusinessModelEnum.optional(),
  industryPack: IndustryPackEnum.optional(),
  products: z
    .array(
      z.object({
        sku: z.string().min(1).optional(),
        name: z.string().min(1),
        priceVnd: z.number().positive()
      })
    )
    .min(1),
  cogsRatio: z.number().min(0.01).max(0.95).optional(),
  codReturnRate: z.number().min(0).max(0.8).optional(),
  returnOrCancelRate: z.number().min(0).max(0.8).optional(),
  replenishmentCycleDays: z.number().int().min(1).max(365).nullable().optional(),
  economicOrigins: z
    .object({
      cogsRatio: EconomicMetricOriginEnum.optional(),
      returnOrCancelRate: EconomicMetricOriginEnum.optional(),
      replenishmentCycleDays: EconomicMetricOriginEnum.optional()
    })
    .optional(),
  ahaMomentMilestone: z.string().optional(),
  primaryConversionChannels: z
    .array(z.enum(["ALL1_CHAT", "SHOPEE_TIKTOK", "WEB_CHECKOUT", "B2B_PROPOSAL"]))
    .optional(),
  bannedWords: z.array(z.string()).optional(),
  approvedProofSnippets: z.array(z.string()).optional(),
  rawNotes: z.string().optional(),
  teamReviewerMode: z.enum(["SOLO_FOUNDER", "SMALL_TEAM", "FULL_TEAM"]).optional()
});

export const CompetitorFetchPageInputSchema = z.object({
  url: z.url()
});

export const CompetitorSubmitFindingsInputSchema = z.object({
  sourcePath: z.string().min(1),
  findings: z
    .array(
      z.object({
        insight: z.string().min(3),
        quote: z.string().min(1),
        counterAngle: z.string().min(3)
      })
    )
    .min(1)
});

export const ContentMatrixItemInputSchema = z.object({
  scriptId: z.string().min(1).optional(),
  cellId: z.string().regex(/^MA-H[1-5]-[A-D]$/),
  funnelStage: z.enum(["TOFU", "MOFU", "BOFU", "SEE", "THINK", "DO", "CARE"]),
  persuasionModel: z.enum(["AIDA", "AISDALSLove", "DAGMAR", "ACCA", "PAS"]),
  totalDurationSec: z.number().int().min(5).max(180).default(35),
  hookVariants: z.array(HookVariantSchema).min(5),
  postCaption: z.string().min(10),
  firstCommentFaq: z.string().min(3),
  bodyScenes: z.array(VideoSceneSpecSchema).min(1),
  ctaText: z.string().min(3)
});

export const ContentSubmitMatrixInputSchema = z.object({
  batchId: z.string().min(1).optional(),
  items: z.array(ContentMatrixItemInputSchema).min(1)
});

export const PostSubmitDraftInputSchema = z.object({
  cellId: z.string().regex(/^MA-H[1-5]-[A-D]$/),
  caption: z.string().min(1),
  firstCommentFaq: z.string().min(1),
  hookVariants: z.array(HookVariantSchema).optional()
});

// Strict: NO `humanApproved` field in PostPublishDraftInputSchema (and ignored if passed in raw args)!
export const PostPublishDraftInputSchema = z.object({
  draftId: z.string().min(1)
});

export const AdsLaunchForPostInputSchema = z.object({
  draftId: z.string().min(1),
  dailyBudgetVnd: z.number().positive(),
  durationDays: z.number().int().min(1).max(90),
  objective: z.string().min(3).optional()
});

export const AdsStatusInputSchema = z.object({
  datePreset: z.string().optional(),
  tcplOverride: z.number().positive().optional()
});

export const AdsPauseInputSchema = z.object({
  targetType: z.enum(["campaign", "adset", "ad", "all_system"]).default("campaign"),
  targetId: z.string().optional(),
  reason: z.string().optional()
});

export const ReportSummaryInputSchema = z.object({}).strict().optional().default({});

export const EmergencyStopInputSchema = z
  .object({
    reason: z.string().optional()
  })
  .optional()
  .default({});

// ============================================================================
// HELPERS
// ============================================================================

async function listSsotMarkdownFiles(ssotDir: string): Promise<string[]> {
  const entries = await fs.readdir(ssotDir).catch(() => [] as string[]);
  return entries.filter((f) => f.endsWith(".md")).sort();
}

function normalizeWhitespaceForVerbatim(text: string): string {
  return text.normalize("NFC").replace(/\s+/g, " ").trim();
}

export function isValidVerbatimCompetitorQuote(pageBody: string, rawQuote: string): {
  valid: boolean;
  reason?: string;
} {
  const trimmed = rawQuote.trim();
  if (trimmed.length < 20) {
    return { valid: false, reason: "QUOTE_TOO_SHORT: Trích dẫn phải dài tối thiểu 20 ký tự." };
  }
  const wordCount = trimmed.split(/\s+/).filter(Boolean).length;
  if (wordCount < 4) {
    return { valid: false, reason: "QUOTE_TOO_FEW_WORDS: Trích dẫn phải có tối thiểu 4 từ." };
  }
  const normPage = normalizeWhitespaceForVerbatim(pageBody);
  const normQuote = normalizeWhitespaceForVerbatim(trimmed);
  if (!normPage.includes(normQuote)) {
    return {
      valid: false,
      reason: "QUOTE_NOT_VERBATIM: Trích dẫn không khớp nguyên văn với nội dung file nguồn."
    };
  }
  return { valid: true };
}

function stripCompetitorFrontmatter(rawFile: string): string {
  const fmMatch = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/.exec(rawFile);
  return fmMatch ? rawFile.slice(fmMatch[0].length) : rawFile;
}

async function countPublishedPostsToday(brandRoot: string, ymd: string): Promise<number> {
  const drafts = await listBrandDraftQueue(brandRoot, 100);
  return drafts.filter((d) => {
    if (d.dataMode === "DEMO") return false;
    const isPublishedState =
      d.status === "PUBLISHED_ON_BROWSER" ||
      d.status === "PUBLISHED_UNCONFIRMED" ||
      d.status === "PUBLISHING_UNCONFIRMED";
    if (!isPublishedState) return false;
    return (d.updatedAt ?? d.createdAt).slice(0, 10) === ymd;
  }).length;
}

function checkSsotPriceMismatches(brandContext: BrandContext, captionText: string): string[] {
  const flags: string[] = [];
  const validPrices = new Set(brandContext.products.map((p) => p.sellingPriceVnd));
  const priceRegex = /(\d{1,3}(?:[.,]\d{3})+)\s*(?:đ|đồng|vnd)/gi;
  let m: RegExpExecArray | null;
  while ((m = priceRegex.exec(captionText)) !== null) {
    const numeric = Number(m[1]!.replace(/[.,]/g, ""));
    if (numeric >= 10_000 && !validPrices.has(numeric)) {
      flags.push(
        `Cần kiểm chứng con số "${m[0]}" — không trùng khớp giá niêm yết SSOT (${Array.from(validPrices)
          .map((p) => p.toLocaleString("vi-VN"))
          .join(" / ")} VND).`
      );
    }
  }
  return flags;
}

// ============================================================================
// TOOL HANDLERS
// ============================================================================

export async function handleBrandSetupStatus(rootDir: string) {
  const activeBrand = await getActiveBrand(rootDir);
  const paths = getBrandPaths(rootDir, activeBrand);
  const ssotFiles = await listSsotMarkdownFiles(paths.ssotDir);
  const hasSsot = ssotFiles.length > 0;

  let hasCompiledContext = false;
  let skuCount = 0;
  try {
    const ctx = BrandContextSchema.parse(
      JSON.parse(await fs.readFile(path.join(paths.distDir, "brand_context.json"), "utf8"))
    );
    hasCompiledContext = true;
    skuCount = ctx.products.length;
  } catch {
    hasCompiledContext = false;
  }

  const [autonomyState, maskedConn, productWarnings] = await Promise.all([
    readBrandAutonomy(paths.brandRoot),
    getMaskedConnectionsView(rootDir, activeBrand),
    inspectBrandProductNameWarnings(paths.brandRoot)
  ]);

  const missingBrandBible: string[] = [];
  if (!hasSsot) missingBrandBible.push("ssot/01..05*.md");
  if (!hasCompiledContext) missingBrandBible.push("dist/brand_context.json");
  if (skuCount === 0) missingBrandBible.push("products_and_pricing");

  const missingAutonomy: string[] = [];
  if (!autonomyState.exists) {
    missingAutonomy.push("autonomy.json (chưa chốt quyền tự đăng bài & tự chạy Ads)");
  }

  return {
    activeBrand,
    hasSsot,
    ssotFiles,
    hasCompiledContext,
    skuCount,
    productWarnings,
    missingBrandBible,
    autonomyConfigured: autonomyState.exists,
    autonomy: autonomyState.autonomy,
    missingAutonomy,
    connections: maskedConn.brand
  };
}

export async function handleBrandSetupSubmit(rootDir: string, rawArgs: unknown) {
  const activeBrand = await getActiveBrand(rootDir);
  const paths = getBrandPaths(rootDir, activeBrand);
  const input = BrandSetupSubmitInputSchema.parse(rawArgs);

  const existingSsotFiles = await listSsotMarkdownFiles(paths.ssotDir);
  if (existingSsotFiles.length > 0) {
    // Brand ALREADY has ssot/ -> NEVER overwrite! Stage proposal for Owner approval on Web UI.
    await fs.mkdir(paths.pendingApprovalsDir, { recursive: true });
    const proposalFileName = `ssot-setup-proposal-${Date.now()}.json`;
    const proposalRelPath = `campaigns/pending-approvals/${proposalFileName}`;
    await fs.writeFile(
      path.join(paths.brandRoot, proposalRelPath),
      JSON.stringify(
        {
          proposedAt: new Date().toISOString(),
          brandSlug: activeBrand,
          origin: "MCP_BRAND_SETUP_SUBMIT",
          proposedSetup: input
        },
        null,
        2
      ) + "\n",
      "utf8"
    );

    const esc = await enqueueOwnerEscalation(paths.brandRoot, {
      type: "SSOT_PRICE_OR_POLICY_CHANGE",
      title: `Đề xuất cập nhật Brand Bible cho "${activeBrand}" đang chờ Chủ duyệt`,
      summary: `Brand "${activeBrand}" đã có bộ SSOT gốc (${existingSsotFiles.length} file). Hệ thống giữ nguyên SSOT hiện tại và lưu bản đề xuất tại ${proposalRelPath} chờ Chủ duyệt trên Web UI.`,
      dedupeKey: `SSOT_SETUP_PROPOSAL:${activeBrand}:${new Date().toISOString().slice(0, 10)}`
    });

    return {
      status: "PENDING_OWNER_APPROVAL" as const,
      activeBrand,
      ssotOverwritten: false,
      proposalPath: proposalRelPath,
      escalationId: esc.id
    };
  }

  // First-time setup (no ssot/*.md files yet): write structured brief & compile SSOT directly
  const briefLines: string[] = [
    `# ${input.brandName}`,
    `- USP: ${input.uspStatement}`
  ];
  if (input.primaryHex) {
    briefLines.push(`- Màu thương hiệu: ${input.primaryHex}`);
  }
  input.products.forEach((p, idx) => {
    const skuCode = p.sku?.trim() || `SKU-${String(idx + 1).padStart(2, "0")}`;
    briefLines.push(`- SKU: ${skuCode} | Tên: ${p.name.trim()} | Giá bán: ${Math.round(p.priceVnd)} VND`);
  });
  for (const proof of input.approvedProofSnippets ?? []) {
    if (proof.trim()) briefLines.push(`- Bằng chứng: ${proof.trim()}`);
  }
  if (input.rawNotes?.trim()) {
    briefLines.push(input.rawNotes.trim());
  }

  await fs.mkdir(paths.inputDir, { recursive: true });
  await fs.writeFile(
    path.join(paths.inputDir, "00-claude-setup-interview.md"),
    briefLines.join("\n") + "\n",
    "utf8"
  );

  const audit = await runBrandAutoRecon(paths.brandRoot, {
    websiteUrl: input.websiteUrl
  });
  if (input.primaryHex) {
    audit.primaryHexCandidate = input.primaryHex;
  }

  const compiled = await compileBrandBrain(paths.brandRoot, audit, {
    brandSlug: activeBrand,
    brandNameOverride: input.brandName,
    uspOverride: input.uspStatement,
    productsOverride: input.products,
    businessModel: input.businessModel,
    industryPackOverride: input.industryPack,
    cogsRatio: input.cogsRatio,
    codReturnRate: input.codReturnRate,
    returnOrCancelRate: input.returnOrCancelRate,
    replenishmentCycleDays: input.replenishmentCycleDays,
    economicOrigins: input.economicOrigins,
    trackEconomicOrigins: true,
    ahaMomentMilestone: input.ahaMomentMilestone,
    primaryConversionChannels: input.primaryConversionChannels,
    bannedWords: input.bannedWords,
    teamReviewerMode: input.teamReviewerMode ?? "SMALL_TEAM"
  });
  const chatKb = await exportAll1ChatKnowledgeBase(paths.brandRoot);

  return {
    status: "COMPILED_FIRST_TIME" as const,
    activeBrand,
    ssotOverwritten: true,
    ssotFiles: await listSsotMarkdownFiles(paths.ssotDir),
    brandContextPath: compiled.brandContextPath,
    all1ChatKbDir: path.dirname(chatKb.pricingSkusJsonPath)
  };
}

export async function handleAutonomyGet(rootDir: string) {
  const activeBrand = await getActiveBrand(rootDir);
  const { brandRoot } = getBrandPaths(rootDir, activeBrand);
  const state = await readBrandAutonomy(brandRoot);
  return {
    activeBrand,
    ...state
  };
}

export async function handleAutonomySetupSubmit(rootDir: string, rawArgs: unknown) {
  const activeBrand = await getActiveBrand(rootDir);
  const { brandRoot } = getBrandPaths(rootDir, activeBrand);
  const result = await submitAutonomyViaMcp(brandRoot, rawArgs);
  return {
    activeBrand,
    ...result
  };
}

export async function handleCompetitorsList(rootDir: string) {
  const activeBrand = await getActiveBrand(rootDir);
  const { exists, data } = await readBrandCompetitors(rootDir, activeBrand);
  return {
    activeBrand,
    exists,
    validCount: data.targets.length,
    targets: data.targets,
    excluded: data.excluded,
    lastDiscoveryAt: data.lastDiscoveryAt
  };
}

export async function handleCompetitorsDiscoveryDue(rootDir: string, now?: Date) {
  const activeBrand = await getActiveBrand(rootDir);
  const { data } = await readBrandCompetitors(rootDir, activeBrand);
  return {
    activeBrand,
    ...checkCompetitorsDiscoveryDue(data, now)
  };
}

export async function handleCompetitorsDiscoverySubmit(rootDir: string, rawArgs: unknown) {
  const activeBrand = await getActiveBrand(rootDir);
  return submitCompetitorDiscoveryCandidates(rootDir, activeBrand, rawArgs, {
    pageReaderOptions: pageReaderOptionsForTests
  });
}

export async function handleCompetitorsAdd(rootDir: string, rawArgs: unknown) {
  const activeBrand = await getActiveBrand(rootDir);
  return addManualCompetitorTarget(rootDir, activeBrand, rawArgs, {
    pageReaderOptions: pageReaderOptionsForTests
  });
}

export async function handleNewsBriefDue(rootDir: string, now?: Date) {
  const activeBrand = await getActiveBrand(rootDir);
  return checkNewsBriefDue(rootDir, activeBrand, now);
}

export async function handleNewsSubmitBrief(
  rootDir: string,
  rawArgs: unknown,
  opts?: { nowDateFn?: () => Date; telegramApiBaseUrl?: string }
) {
  const activeBrand = await getActiveBrand(rootDir);
  return submitDailyNewsBrief(rootDir, activeBrand, rawArgs, {
    pageReaderOptions: pageReaderOptionsForTests,
    nowDateFn: opts?.nowDateFn,
    telegramApiBaseUrl: opts?.telegramApiBaseUrl
  });
}

export async function handleCompetitorFetchPage(rootDir: string, rawArgs: unknown) {
  const activeBrand = await getActiveBrand(rootDir);
  const { url } = CompetitorFetchPageInputSchema.parse(rawArgs);

  const readRes = await readPublicPage(url, pageReaderOptionsForTests);
  if (!readRes.ok) {
    return {
      ok: false,
      status: readRes.status,
      requestedUrl: readRes.requestedUrl,
      reason: readRes.reason
    };
  }

  const compDirRel = "sources/competitors";
  const compDirAbs = resolveBrandPath(rootDir, activeBrand, compDirRel);
  await fs.mkdir(compDirAbs, { recursive: true });

  const sha8 = readRes.sha256.slice(0, 8);
  const existingFiles = await fs.readdir(compDirAbs).catch(() => [] as string[]);
  const existingSameHash = existingFiles.find((f) => f.endsWith(`_${sha8}.md`));
  if (existingSameHash) {
    const relPath = `${compDirRel}/${existingSameHash}`;
    return {
      ok: true,
      status: "OK" as const,
      unchanged: true,
      sourcePath: relPath,
      finalUrl: readRes.finalUrl,
      sha256: readRes.sha256,
      sanitizedText: readRes.text.slice(0, 30_000),
      truncated: readRes.text.length > 30_000
    };
  }

  const ymd = readRes.fetchedAt.slice(0, 10);
  const domainSlug =
    readRes.domain
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "competitor";
  const fileName = `${ymd}_${domainSlug}_${sha8}.md`;
  const relPath = `${compDirRel}/${fileName}`;
  const absPath = resolveBrandPath(rootDir, activeBrand, relPath);

  const docContent = [
    "---",
    `url: ${JSON.stringify(readRes.finalUrl)}`,
    `requestedUrl: ${JSON.stringify(readRes.requestedUrl)}`,
    `domain: ${JSON.stringify(readRes.domain)}`,
    `fetchedAt: ${JSON.stringify(readRes.fetchedAt)}`,
    `sha256: ${JSON.stringify(readRes.sha256)}`,
    `hadPromptInjectionDefanged: ${readRes.hadInjection ? "true" : "false"}`,
    "---",
    "",
    readRes.text.trim(),
    ""
  ].join("\n");
  await fs.writeFile(absPath, docContent, "utf8");

  return {
    ok: true,
    status: "OK" as const,
    unchanged: false,
    sourcePath: relPath,
    finalUrl: readRes.finalUrl,
    sha256: readRes.sha256,
    sanitizedText: readRes.text.slice(0, 30_000),
    truncated: readRes.text.length > 30_000
  };
}

export async function handleCompetitorSubmitFindings(rootDir: string, rawArgs: unknown) {
  const activeBrand = await getActiveBrand(rootDir);
  const input = CompetitorSubmitFindingsInputSchema.parse(rawArgs);

  const normSourceRel = input.sourcePath.replace(/\\/g, "/").replace(/^\/+/, "").trim();
  if (!normSourceRel.startsWith("sources/") || normSourceRel.includes("..")) {
    throw new BrandIsolationError(
      `INVALID_SOURCE_PATH: sourcePath "${input.sourcePath}" bắt buộc nằm trong thư mục sources/ của thương hiệu đang mở.`
    );
  }
  const sourceAbs = resolveBrandPath(rootDir, activeBrand, normSourceRel);
  const rawSourceFile = await fs.readFile(sourceAbs, "utf8");
  const sourceBody = stripCompetitorFrontmatter(rawSourceFile);

  const accepted: Array<{ insight: string; quote: string; counterAngle: string }> = [];
  const rejected: Array<{ quote: string; reason: string }> = [];

  for (const item of input.findings) {
    const check = isValidVerbatimCompetitorQuote(sourceBody, item.quote);
    if (!check.valid) {
      rejected.push({ quote: item.quote, reason: check.reason ?? "INVALID_QUOTE" });
      continue;
    }
    accepted.push({
      insight: item.insight.trim(),
      quote: item.quote.trim(),
      counterAngle: item.counterAngle.trim()
    });
  }

  let reportPath: string | null = null;
  let createdProposalsCount = 0;

  if (accepted.length > 0) {
    const todayYmd = new Date().toISOString().slice(0, 10);
    const reportsDirRel = "campaigns/competitor-reports";
    const reportsDirAbs = resolveBrandPath(rootDir, activeBrand, reportsDirRel);
    await fs.mkdir(reportsDirAbs, { recursive: true });

    reportPath = `${reportsDirRel}/${todayYmd}.md`;
    const reportAbs = resolveBrandPath(rootDir, activeBrand, reportPath);
    let prevReport = "";
    try {
      prevReport = await fs.readFile(reportAbs, "utf8");
    } catch {
      prevReport = `# Báo Cáo Nghiên Cứu Đối Thủ (${todayYmd}) — ${activeBrand}\n`;
    }

    const sectionMd = [
      "",
      `## Nguồn: \`${normSourceRel}\` (${new Date().toISOString()})`,
      ...accepted.map(
        (f, i) =>
          `${i + 1}. **Nhận định:** ${f.insight}\n   - **Trích nguyên văn:** "${f.quote}"\n   - **Góc phản công:** ${f.counterAngle}`
      ),
      ""
    ].join("\n");

    await fs.writeFile(reportAbs, prevReport.trimEnd() + "\n" + sectionMd, "utf8");

    const createdProposals = await proposeMemoryUpdates(
      { rootDir, brandSlug: activeBrand },
      accepted.map((f) => ({
        kind: "fact" as const,
        origin: "MCP" as const,
        type: "business" as const,
        title: `Đối thủ: ${f.insight.slice(0, 56)}`,
        description: f.insight.slice(0, 100),
        body: `Nhận định: ${f.insight}\nTrích nguyên văn: "${f.quote}"\nGóc phản công đề xuất: ${f.counterAngle}`,
        quote: f.quote,
        source: normSourceRel,
        evidence: "INFERRED" as const
      }))
    );
    createdProposalsCount = createdProposals.length;
  }

  return {
    activeBrand,
    sourcePath: normSourceRel,
    acceptedCount: accepted.length,
    rejectedCount: rejected.length,
    rejected,
    reportPath,
    createdProposalsCount
  };
}

export async function handleContentContext(rootDir: string) {
  const activeBrand = await getActiveBrand(rootDir);
  const paths = getBrandPaths(rootDir, activeBrand);

  const brandContext = BrandContextSchema.parse(
    JSON.parse(await fs.readFile(path.join(paths.distDir, "brand_context.json"), "utf8"))
  );

  const ssotNames = await listSsotMarkdownFiles(paths.ssotDir);
  const ssotSummary = await Promise.all(
    ssotNames.map(async (fileName) => ({
      fileName,
      content: await fs.readFile(path.join(paths.ssotDir, fileName), "utf8")
    }))
  );

  const [voiceProfile, memory, latestNewsBrief] = await Promise.all([
    loadVoiceProfilePromptBlock(paths.brandRoot),
    recallMemory({ rootDir, brandSlug: activeBrand }, "agent_03_content_matrix"),
    readLatestUsableNewsBriefForContent(rootDir, activeBrand)
  ]);

  let latestCompetitorReport: { fileName: string; content: string } | null = null;
  try {
    const compReportsDir = path.join(paths.campaignsDir, "competitor-reports");
    const files = (await fs.readdir(compReportsDir))
      .filter((f) => f.endsWith(".md"))
      .sort()
      .reverse();
    if (files[0]) {
      latestCompetitorReport = {
        fileName: files[0],
        content: await fs.readFile(path.join(compReportsDir, files[0]), "utf8")
      };
    }
  } catch {
    latestCompetitorReport = null;
  }

  return {
    activeBrand,
    brandName: brandContext.brandName,
    uspStatement: brandContext.uspStatement,
    complianceLevel: brandContext.complianceLevel,
    funnelBlueprint: brandContext.funnelBlueprint,
    products: brandContext.products,
    bannedWords: brandContext.voiceAndVisuals.bannedWords,
    approvedProofSnippets: brandContext.approvedProofSnippets,
    ssotSummary,
    voiceProfile,
    memory,
    latestCompetitorReport,
    latestNewsBrief
  };
}

export async function handleContentSubmitMatrix(rootDir: string, rawArgs: unknown) {
  const activeBrand = await getActiveBrand(rootDir);
  const paths = getBrandPaths(rootDir, activeBrand);
  const input = ContentSubmitMatrixInputSchema.parse(rawArgs);

  const brandContext = BrandContextSchema.parse(
    JSON.parse(await fs.readFile(path.join(paths.distDir, "brand_context.json"), "utf8"))
  );

  const lintCtx = {
    complianceLevel: brandContext.complianceLevel,
    brandBannedWords: brandContext.voiceAndVisuals.bannedWords,
    approvedLegalExceptions: brandContext.voiceAndVisuals.approvedLegalExceptions,
    approvedProofSnippets: brandContext.approvedProofSnippets
  };

  const passedItems: z.infer<typeof ContentMatrixItemInputSchema>[] = [];
  const failedItems: Array<{ cellId: string; reasons: string[] }> = [];

  for (let idx = 0; idx < input.items.length; idx++) {
    const item = input.items[idx]!;
    const reasons: string[] = [];

    // 1. Copy lint on postCaption + firstCommentFaq + CTA
    const postLint = lintMarketingCopy(
      `${item.postCaption}\n${item.firstCommentFaq}\n${item.ctaText}`,
      lintCtx
    );
    if (!postLint.passed) {
      reasons.push(
        ...postLint.floorViolations.map((v) => `${v.code}: ${v.matchedText}`)
      );
    }

    // 2. Price mismatch check against SSOT
    reasons.push(...checkSsotPriceMismatches(brandContext, item.postCaption));

    // 3. Hook 3-channel duplication & copy lint
    for (const hv of item.hookVariants) {
      const dupCheck = lintVideoSceneNoDuplication({
        sceneIndex: 0,
        durationSec: 3,
        visualAction: hv.visualOpen,
        ttsLine: hv.ttsOpen,
        onscreenText: hv.onscreenOpen,
        assetHint: ""
      });
      if (!dupCheck.passed) {
        reasons.push(
          `3_CHANNEL_DUPLICATION (${hv.variantId}): lặp >60% từ vựng giữa hình ảnh / lời nói / chữ màn hình`
        );
      }
      const hookLint = lintMarketingCopy(`${hv.ttsOpen}\n${hv.onscreenOpen}`, lintCtx);
      if (!hookLint.passed) {
        reasons.push(
          ...hookLint.floorViolations.map((v) => `${hv.variantId} ${v.code}: ${v.matchedText}`)
        );
      }
    }

    // 4. Body scenes lint
    for (const sc of item.bodyScenes) {
      const scLint = lintMarketingCopy(`${sc.ttsLine}\n${sc.onscreenText}`, lintCtx);
      if (!scLint.passed) {
        reasons.push(
          ...scLint.floorViolations.map((v) => `scene_${sc.sceneIndex} ${v.code}: ${v.matchedText}`)
        );
      }
    }

    if (reasons.length > 0) {
      failedItems.push({ cellId: item.cellId, reasons });
    } else {
      passedItems.push(item);
    }
  }

  if (passedItems.length === 0) {
    return {
      status: "REJECTED_BY_LINT" as const,
      activeBrand,
      passedCount: 0,
      failedCount: failedItems.length,
      failedItems,
      matrixPath: null,
      workflowExport: null
    };
  }

  const todayYmd = new Date().toISOString().slice(0, 10);
  const batchId = input.batchId?.trim() || `wf-matrix-${todayYmd}-${Date.now()}`;
  const matrixDir = path.join(paths.campaignsDir, "content-matrix");
  await fs.mkdir(matrixDir, { recursive: true });
  const matrixRelPath = `campaigns/content-matrix/${batchId}.json`;
  await fs.writeFile(
    path.join(paths.brandRoot, matrixRelPath),
    JSON.stringify(
      {
        batchId,
        brandSlug: activeBrand,
        createdAt: new Date().toISOString(),
        items: passedItems
      },
      null,
      2
    ) + "\n",
    "utf8"
  );

  const storyboardPayload: StoryboardBatch = {
    batchId,
    brandSlug: activeBrand,
    createdAt: new Date().toISOString(),
    safeZone9x16: { topPx: 150, bottomPx: 320, rightPx: 120 },
    items: passedItems.map((it, idx) => ({
      scriptId: it.scriptId?.trim() || `sc-${it.cellId.toLowerCase()}-${idx + 1}`,
      cellId: it.cellId,
      funnelStage: it.funnelStage,
      persuasionModel: it.persuasionModel,
      totalDurationSec: it.totalDurationSec,
      hookVariants: it.hookVariants,
      bodyScenes: it.bodyScenes,
      ctaText: it.ctaText,
      firstCommentFaq: it.firstCommentFaq
    }))
  };

  const workflowExport = await exportWorkflowBatch(paths.brandRoot, storyboardPayload);

  return {
    status: failedItems.length > 0 ? ("PARTIAL_EXPORTED" as const) : ("EXPORTED" as const),
    activeBrand,
    passedCount: passedItems.length,
    failedCount: failedItems.length,
    failedItems,
    matrixPath: matrixRelPath,
    workflowExport
  };
}

export async function handlePostSubmitDraft(rootDir: string, rawArgs: unknown) {
  const activeBrand = await getActiveBrand(rootDir);
  const paths = getBrandPaths(rootDir, activeBrand);
  const input = PostSubmitDraftInputSchema.parse(rawArgs);

  const [globalCfg, brandCfg, brandContextRaw] = await Promise.all([
    readGlobalConnections(rootDir),
    readBrandConnections(rootDir, activeBrand),
    fs.readFile(path.join(paths.distDir, "brand_context.json"), "utf8")
  ]);
  const brandContext = BrandContextSchema.parse(JSON.parse(brandContextRaw));

  const copyLint = lintMarketingCopy(`${input.caption}\n${input.firstCommentFaq}`, {
    complianceLevel: brandContext.complianceLevel,
    brandBannedWords: brandContext.voiceAndVisuals.bannedWords,
    approvedLegalExceptions: brandContext.voiceAndVisuals.approvedLegalExceptions,
    approvedProofSnippets: brandContext.approvedProofSnippets
  });

  const reviewer = buildWorkspaceLlmProvider(rootDir, globalCfg, {
    brandRoot: paths.brandRoot
  });

  const indRev = await evaluateIndependentReviewerScore(
    brandContext,
    {
      postCaption: input.caption,
      firstCommentFaq: input.firstCommentFaq,
      hookVariants: input.hookVariants ?? []
    },
    reviewer
  );

  const gatePassed =
    copyLint.passed &&
    indRev.factCheckFlags.length === 0 &&
    indRev.independentScore !== null &&
    Number.isFinite(indRev.independentScore) &&
    indRev.independentScore >= 8.0;

  const failureReasons: string[] = [];
  if (!copyLint.passed) {
    failureReasons.push(
      `Vi phạm cổng cơ học: ${copyLint.floorViolations.map((v) => v.code).join(", ")}`
    );
  }
  if (indRev.factCheckFlags.length > 0) {
    failureReasons.push(...indRev.factCheckFlags);
  }
  if (indRev.independentScore === null) {
    failureReasons.push("Reviewer độc lập không chấm được điểm (đóng an toàn).");
  } else if (indRev.independentScore < 8.0) {
    failureReasons.push(`Điểm reviewer độc lập ${indRev.independentScore}/10 < 8.0`);
  }

  const nowIso = new Date().toISOString();
  const draftId = `draft-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
  const draft: DraftQueueItem = {
    draftId,
    brandSlug: activeBrand,
    agentId: "agent_03_content_matrix",
    dataMode: "REAL",
    directive: `[MCP post_submit_draft] ${input.cellId}`,
    createdAt: nowIso,
    updatedAt: nowIso,
    publishMethod: "ALL1_BROWSER_NATIVE_UI_ONLY",
    status: gatePassed ? "READY_FOR_BROWSER_PUBLISH" : "BLOCKED_BY_GATE",
    cellId: input.cellId,
    originalCaption: input.caption,
    postCaption: input.caption,
    firstCommentFaq: input.firstCommentFaq,
    factCheckFlags: indRev.factCheckFlags,
    contentHash: computeDraftContentHash(input.caption, input.firstCommentFaq),
    approvedContentHash: null,
    crossReviewScore: indRev.independentScore,
    reviewerCritique: indRev.critique,
    gatePassed,
    gateFailureReasons: failureReasons,
    workflowBatchId: null,
    hookVariants: input.hookVariants ?? [],
    postUrl: null,
    rejectionReason: null,
    boundBrowserProfileName: brandCfg.browserProfileName,
    boundTargetPageUrl: brandCfg.targetPageUrl
  };

  await saveDraftToQueue(paths.brandRoot, draft);

  return {
    activeBrand,
    draftId: draft.draftId,
    status: draft.status,
    score: indRev.independentScore,
    factCheckFlags: indRev.factCheckFlags,
    critique: indRev.critique,
    lintPassed: copyLint.passed,
    gatePassed
  };
}

/**
 * MCP `post_publish_draft`:
 * - NEVER accepts or honors `humanApproved` from MCP arguments!
 * - Only publishes when `autonomy.autoPublish.enabled` (or Trust Ladder unlocked ONLY when autonomy permits?
 *   Per spec Part 2: "Chỉ đăng khi `autonomy.autoPublish.enabled` + gate cấp chứng nhận (điểm ≥ 8, không có cờ, lint sạch) + chưa vượt `maxPostsPerDay`. Đăng qua `publishWebDraftViaBrowser`. Không đủ điều kiện → trả `WAITING_OWNER_APPROVAL` + báo Owner Inbox/Telegram. Không gọi All1.")
 */
export async function handlePostPublishDraft(rootDir: string, rawArgs: unknown) {
  const activeBrand = await getActiveBrand(rootDir);
  const paths = getBrandPaths(rootDir, activeBrand);

  // Strip any extra fields (such as spoofed `humanApproved: true`) — only `draftId` is read!
  const { draftId } = PostPublishDraftInputSchema.parse({
    draftId: (rawArgs as Record<string, unknown> | null | undefined)?.draftId
  });

  const draft = await getDraftByIdOrLatest(paths.brandRoot, draftId);
  if (!draft) {
    throw new Error(`DRAFT_NOT_FOUND: Không tìm thấy bản nháp "${draftId}".`);
  }
  if (draft.dataMode === "DEMO") {
    throw new Error(`DEMO_DRAFT_NOT_PUBLISHABLE: Bản nháp "${draftId}" là dữ liệu mẫu DEMO.`);
  }

  const [globalCfg, brandCfg, autonomyState] = await Promise.all([
    readGlobalConnections(rootDir),
    readBrandConnections(rootDir, activeBrand),
    readBrandAutonomy(paths.brandRoot)
  ]);

  if (isDryRunEnabled()) {
    return {
      status: "DRY_RUN" as const,
      dryRun: true,
      activeBrand,
      draftId: draft.draftId,
      wouldPublish: {
        profileId: brandCfg.browserProfileId,
        targetPageUrl: brandCfg.targetPageUrl,
        targetType: brandCfg.targetType ?? "page",
        cellId: draft.cellId,
        content: draft.postCaption,
        firstCommentFaq: draft.firstCommentFaq,
        autonomyAutoPublishEnabled: autonomyState.autonomy.autoPublish.enabled,
        crossReviewScore: draft.crossReviewScore
      }
    };
  }

  const telegram = new OptionalTelegramAdapter(globalCfg.telegram);

  // 1. For MCP `post_publish_draft`, `autonomy.autoPublish.enabled` is the SOLE authority (trustLadder NEVER overrides Owner disabling autoPublish!)
  const mcpAutoPublishAllowed =
    autonomyState.exists && autonomyState.autonomy.autoPublish.enabled === true;
  if (!mcpAutoPublishAllowed) {
    const esc = await enqueueOwnerEscalation(paths.brandRoot, {
      type: "QUALITY_GATE_FAILED_TWICE",
      title: `Nháp [${draft.draftId}] chờ Chủ duyệt đăng trên Web Office / Telegram`,
      summary: `Quyền tự động đăng bài (autonomy.autoPublish.enabled) đang tắt cho "${activeBrand}". Bản nháp được giữ an toàn trong hàng chờ chờ Chủ bấm duyệt.`,
      dedupeKey: `WAITING_OWNER_PUBLISH:${draft.draftId}`,
      draftId: draft.draftId
    });
    if (!esc.wasDeduplicated) {
      await telegram.notifyEscalationIfEnabled(esc);
    }
    return {
      status: "WAITING_OWNER_APPROVAL" as const,
      activeBrand,
      draftId: draft.draftId,
      reasons: ["AUTONOMY_AUTO_PUBLISH_DISABLED"],
      escalationId: esc.id
    };
  }

  // 2. Check `maxPostsPerDay` BEFORE calling gate or All1 Browser!
  const todayYmd = new Date().toISOString().slice(0, 10);
  const publishedToday = await countPublishedPostsToday(paths.brandRoot, todayYmd);
  const maxPerDay = autonomyState.autonomy.autoPublish.maxPostsPerDay;
  if (publishedToday >= maxPerDay) {
    throw new Error(
      `MAX_POSTS_PER_DAY_EXCEEDED: Thương hiệu "${activeBrand}" đã đăng ${publishedToday}/${maxPerDay} bài trong ngày ${todayYmd}.`
    );
  }

  // 3. Check factCheckFlags + 3-Layer Gate (lint + Brain Lint + score >= 8 -> signed HMAC receipt)
  if (draft.factCheckFlags.length > 0) {
    const esc = await enqueueOwnerEscalation(paths.brandRoot, {
      type: "QUALITY_GATE_FAILED_TWICE",
      title: `Nháp [${draft.draftId}] có cờ cần kiểm chứng số liệu`,
      summary: draft.factCheckFlags.join(" | "),
      dedupeKey: `FACT_CHECK_HOLD:${draft.draftId}`,
      draftId: draft.draftId
    });
    if (!esc.wasDeduplicated) {
      await telegram.notifyEscalationIfEnabled(esc);
    }
    return {
      status: "WAITING_OWNER_APPROVAL" as const,
      activeBrand,
      draftId: draft.draftId,
      reasons: draft.factCheckFlags,
      escalationId: esc.id
    };
  }

  const verdict = await evaluateAutopilotPublishGate(
    paths.brandRoot,
    {
      draftId: draft.draftId,
      cellId: draft.cellId,
      content: draft.postCaption,
      firstCommentFaq: draft.firstCommentFaq,
      crossReviewScore: draft.crossReviewScore
    },
    telegram
  );

  if (!verdict.autoApproved || !verdict.receipt) {
    return {
      status: "WAITING_OWNER_APPROVAL" as const,
      activeBrand,
      draftId: draft.draftId,
      reasons: verdict.failureReasons,
      escalationId: verdict.escalation?.id ?? null
    };
  }

  // 4. Publish via `publishWebDraftViaBrowser` using the single-use signed HMAC receipt (first post works with 0 prior approvals!)
  const pub = await publishWebDraftViaBrowser(rootDir, activeBrand, {
    draftId: draft.draftId,
    expectedContentHash: draft.contentHash,
    autopilotReceiptOverride: verdict.receipt
  });

  return {
    status: pub.publishResult.status,
    activeBrand,
    draftId: pub.draft.draftId,
    draftStatus: pub.draft.status,
    runId: pub.publishResult.runId,
    postUrl: pub.publishResult.postUrl
  };
}

function scrubAllKnownSecrets(rawText: string, secrets: Array<string | undefined>): string {
  let out = rawText;
  for (const s of secrets) {
    const clean = (s ?? "").trim();
    if (clean.length >= 4) {
      out = out.split(clean).join("[REDACTED_SECRET]");
    }
  }
  out = out.replace(/access_token=[^&\s"']+/gi, "access_token=[REDACTED_SECRET]");
  out = out.replace(/\bEAA[A-Za-z0-9]{12,}\b/g, "[REDACTED_SECRET]");
  out = out.replace(/\b\d{6,14}:[A-Za-z0-9_-]{20,}\b/g, "[REDACTED_SECRET]");
  return out;
}

/**
 * MCP `report_summary` (for `/vp-baocao`):
 * STRICTLY READ-ONLY — performs ZERO file writes, ZERO mkdirs, ZERO LLM calls, and NEVER leaks tokens/secrets.
 */
export async function handleReportSummary(rootDir: string, rawArgs?: unknown) {
  ReportSummaryInputSchema.parse(rawArgs ?? {});
  const activeBrand = await getActiveBrand(rootDir);
  const paths = getBrandPaths(rootDir, activeBrand);
  const now = new Date();
  const todayYmd = now.toISOString().slice(0, 10);
  const sevenDaysAgoMs = now.getTime() - 7 * 86_400_000;

  const [
    globalCfg,
    brandCfg,
    autonomyState,
    competitorsState,
    newsSourcesState,
    newsDueState,
    drafts,
    adsLedger,
    inboxRaw,
    runtimeRaw,
    lastVpChayRunRaw,
    proposalFileNames,
    sessionTokenRaw,
    economicAssumptions
  ] = await Promise.all([
    readGlobalConnections(rootDir),
    readBrandConnections(rootDir, activeBrand),
    readBrandAutonomy(paths.brandRoot),
    readBrandCompetitors(rootDir, activeBrand),
    readBrandNewsSources(rootDir, activeBrand),
    checkNewsBriefDue(rootDir, activeBrand, now),
    listBrandDraftQueue(paths.brandRoot, 200),
    readAdsLedger(paths.brandRoot),
    fs.readFile(path.join(paths.brandRoot, "campaigns", "owner-inbox.json"), "utf8").catch(() => null),
    fs.readFile(path.join(paths.brandRoot, "campaigns", "runtime-status.json"), "utf8").catch(() => null),
    fs.readFile(path.join(rootDir, "workspace", ".runs", "last-vp-chay.json"), "utf8").catch(() => null),
    fs.readdir(path.join(paths.brandRoot, "proposals")).catch(() => [] as string[]),
    fs.readFile(path.join(rootDir, "workspace", ".office-session.token"), "utf8").catch(() => null),
    inspectUnconfirmedEconomicAssumptions(paths.brandRoot)
  ]);

  const claudeUsage = await readClaudeDailyUsage(
    rootDir,
    todayYmd,
    globalCfg.maxClaudeCallsPerDay
  );
  const usageLast7Days = await summarizeUsageLast7Days(rootDir, {
    now,
    drafts
  });

  // 1. Drafts: published today / 7 days & drafts awaiting Owner decision
  const realDrafts = drafts.filter((d) => d.dataMode !== "DEMO");
  const publishedStatuses = new Set([
    "PUBLISHED_ON_BROWSER",
    "PUBLISHED_UNCONFIRMED",
    "PUBLISHING_UNCONFIRMED"
  ]);
  const pendingOwnerStatuses = new Set([
    "READY_FOR_BROWSER_PUBLISH",
    "BLOCKED_BY_GATE",
    "PUBLISHING_UNCONFIRMED",
    "PUBLISHED_UNCONFIRMED",
    "HALTED_SECURITY_CHECKPOINT"
  ]);

  const mapPublishedItem = (d: DraftQueueItem) => ({
    draftId: d.draftId,
    cellId: d.cellId,
    status: d.status,
    postUrl: d.postUrl,
    reviewerScore: d.crossReviewScore,
    updatedAt: d.updatedAt ?? d.createdAt
  });

  const publishedToday = realDrafts
    .filter(
      (d) =>
        publishedStatuses.has(d.status) &&
        (d.updatedAt ?? d.createdAt).slice(0, 10) === todayYmd
    )
    .map(mapPublishedItem);

  const publishedLast7Days = realDrafts
    .filter((d) => {
      if (!publishedStatuses.has(d.status)) return false;
      const ts = Date.parse(d.updatedAt ?? d.createdAt);
      return Number.isFinite(ts) && ts >= sevenDaysAgoMs;
    })
    .map(mapPublishedItem);

  const pendingOwnerDrafts = realDrafts
    .filter((d) => pendingOwnerStatuses.has(d.status))
    .map((d) => ({
      draftId: d.draftId,
      cellId: d.cellId,
      status: d.status,
      reviewerScore: d.crossReviewScore,
      factCheckFlags: d.factCheckFlags,
      createdAt: d.createdAt
    }));

  // 2. Owner Inbox escalations & `/vp-chay` fallback timestamp
  let pendingEscalations: Array<{ id: string; type: string; title: string; createdAt: string }> = [];
  let inboxVpChayLastAt: string | null = null;
  if (inboxRaw) {
    try {
      const parsedInbox = JSON.parse(inboxRaw) as {
        escalations?: Array<{ id: string; type: string; title: string; status: string; createdAt: string }>;
        ownerCommands?: Array<{ text?: string; createdAt?: string }>;
      };
      pendingEscalations = (parsedInbox.escalations ?? [])
        .filter((e) => e.status === "PENDING")
        .map((e) => ({
          id: e.id,
          type: e.type,
          title: e.title,
          createdAt: e.createdAt
        }));
      const vpChayCmds = (parsedInbox.ownerCommands ?? [])
        .filter((c) => typeof c.text === "string" && c.text.includes("[/vp-chay]"))
        .map((c) => c.createdAt ?? "")
        .filter(Boolean)
        .sort()
        .reverse();
      if (vpChayCmds[0]) {
        inboxVpChayLastAt = vpChayCmds[0];
      }
    } catch {
      // Ignore malformed file
    }
  }

  // 3. Runtime timestamps (Guard & `/vp-chay` including `workspace/.runs/last-vp-chay.json`)
  let lastGuardRunAt: string | null = null;
  let lastVpChayRunAt: string | null = inboxVpChayLastAt;
  let lastVpChayRun: {
    startedAt: string;
    finishedAt: string;
    exitCode: number;
    dryRun: boolean;
    logPath: string;
  } | null = null;
  if (runtimeRaw) {
    try {
      const parsedRt = JSON.parse(runtimeRaw) as {
        lastGuardRunAt?: string | null;
        lastVpChayRunAt?: string | null;
      };
      if (typeof parsedRt.lastGuardRunAt === "string") {
        lastGuardRunAt = parsedRt.lastGuardRunAt;
      }
      if (typeof parsedRt.lastVpChayRunAt === "string") {
        lastVpChayRunAt = parsedRt.lastVpChayRunAt;
      }
    } catch {
      // Ignore malformed runtime status
    }
  }
  if (lastVpChayRunRaw) {
    try {
      const parsedLast = JSON.parse(lastVpChayRunRaw) as {
        startedAt?: string;
        finishedAt?: string;
        exitCode?: number;
        dryRun?: boolean;
        logPath?: string;
      };
      if (typeof parsedLast.finishedAt === "string" && typeof parsedLast.exitCode === "number") {
        lastVpChayRunAt = parsedLast.finishedAt;
        lastVpChayRun = {
          startedAt: parsedLast.startedAt ?? parsedLast.finishedAt,
          finishedAt: parsedLast.finishedAt,
          exitCode: parsedLast.exitCode,
          dryRun: Boolean(parsedLast.dryRun),
          logPath: parsedLast.logPath ?? ""
        };
      }
    } catch {
      // Ignore malformed last-vp-chay.json
    }
  }

  // 4. Memory open questions & conflicts (pure read-only scan of proposals/*.json)
  let openQuestionsCount = 0;
  let conflictsCount = 0;
  let pendingMemoryProposalsCount = 0;
  const jsonPropFiles = proposalFileNames.filter((f) => f.endsWith(".json"));
  await Promise.all(
    jsonPropFiles.map(async (fileName) => {
      try {
        const raw = await fs.readFile(
          path.join(paths.brandRoot, "proposals", fileName),
          "utf8"
        );
        const p = JSON.parse(raw) as { status?: string };
        if (p.status === "OPEN_QUESTION") openQuestionsCount++;
        else if (p.status === "CONFLICT") conflictsCount++;
        else if (p.status === "PENDING" || p.status === "PENDING_OWNER_REVIEW") {
          pendingMemoryProposalsCount++;
        }
      } catch {
        // Ignore unreadable proposal
      }
    })
  );

  // 5. Legacy specialist agents with active schedules (`agents/<id>/schedule.json`, pure read-only)
  const agentIds = Object.keys(AGENT_REGISTRY_SPECS) as SpecialistAgentId[];
  const legacyScheduledAgents: Array<{
    agentId: SpecialistAgentId;
    shortTitle: string;
    mode: string;
    dailyTimeHHMM: string;
    intervalMinutes: number;
  }> = [];

  await Promise.all(
    agentIds.map(async (agentId) => {
      try {
        const schedRaw = await fs.readFile(
          path.join(paths.brandRoot, "agents", agentId, "schedule.json"),
          "utf8"
        );
        const sched = JSON.parse(schedRaw) as AgentScheduleState;
        if (sched.enabled && sched.mode !== "MANUAL_ONLY") {
          legacyScheduledAgents.push({
            agentId,
            shortTitle: AGENT_REGISTRY_SPECS[agentId].shortTitle,
            mode: sched.mode,
            dailyTimeHHMM: sched.dailyTimeHHMM,
            intervalMinutes: sched.intervalMinutes
          });
        }
      } catch {
        // Agent workspace not initialized yet — treated as not scheduled
      }
    })
  );
  legacyScheduledAgents.sort((a, b) => a.agentId.localeCompare(b.agentId));

  // 6. Meta Ads spend vs caps, active campaigns & paused campaigns with reasons
  const activeAds = adsLedger.entries.filter((e) => e.status === "ACTIVE");
  const pausedAds = adsLedger.entries.filter((e) => e.status === "PAUSED");
  const totalActualSpendVnd = adsLedger.entries.reduce(
    (sum, e) => sum + Math.max(0, Number(e.actualSpendVnd || 0)),
    0
  );
  const activeDailyBudgetSumVnd = activeAds.reduce((s, e) => s + e.dailyBudgetVnd, 0);
  const dailyCapVnd = autonomyState.autonomy.autoAds.dailyCapVnd ?? null;
  const totalCapVnd = autonomyState.autonomy.autoAds.totalCapVnd ?? null;

  const rawSummary = {
    activeBrand,
    generatedAt: now.toISOString(),
    awaitingOwner: {
      pendingDrafts: pendingOwnerDrafts,
      pendingEscalations,
      memoryOpenQuestionsCount: openQuestionsCount,
      memoryConflictsCount: conflictsCount,
      pendingMemoryProposalsCount,
      unconfirmedEconomicAssumptionsCount: economicAssumptions.count,
      unconfirmedEconomicAssumptionsFields: economicAssumptions.fields,
      unconfirmedEconomicAssumptionsNote: economicAssumptions.summaryVi,
      legacyScheduledAgents
    },
    posts: {
      publishedToday,
      publishedLast7Days
    },
    competitors: {
      validCount: competitorsState.data.targets.length,
      targets: competitorsState.data.targets.map((t) => ({
        domain: t.domain,
        url: t.url,
        label: t.label,
        addedVia: t.addedVia
      })),
      excludedDomains: competitorsState.data.excluded.map((e) => e.domain),
      lastDiscoveryAt: competitorsState.data.lastDiscoveryAt
    },
    news: {
      dateUtc7: todayYmdUtc7(now),
      hasTodayBrief: !newsDueState.due,
      todayBriefPath: newsDueState.briefPath,
      excludedDomains: newsSourcesState.data.excluded.map((e) => e.domain)
    },
    autonomy: {
      exists: autonomyState.exists,
      autoPublish: autonomyState.autonomy.autoPublish,
      autoAds: autonomyState.autonomy.autoAds,
      grantedAt: autonomyState.autonomy.grantedAt,
      grantedVia: autonomyState.autonomy.grantedVia
    },
    ads: {
      dailyCapVnd,
      totalCapVnd,
      activeDailyBudgetSumVnd,
      totalActualSpendVnd,
      remainingTotalCapVnd:
        totalCapVnd !== null ? Math.max(0, totalCapVnd - totalActualSpendVnd) : null,
      activeCampaignsCount: activeAds.length,
      activeCampaignIds: activeAds.map((e) => e.campaignId),
      pausedCampaigns: pausedAds.map((e) => ({
        campaignId: e.campaignId,
        draftId: e.draftId,
        cellId: e.cellId,
        actualSpendVnd: e.actualSpendVnd,
        pausedAt: e.pausedAt ?? null,
        reason: e.pauseReason ?? "PAUSED_ON_CREATE_OR_OWNER"
      }))
    },
    claudeUsageToday: {
      date: todayYmd,
      callsToday: claudeUsage.count,
      maxClaudeCallsPerDay: globalCfg.maxClaudeCallsPerDay,
      remainingCallsToday: Math.max(0, globalCfg.maxClaudeCallsPerDay - claudeUsage.count)
    },
    usageLast7Days,
    runtime: {
      llmProvider: globalCfg.llmProvider,
      lastGuardRunAt,
      lastVpChayRunAt,
      lastVpChayRun
    }
  };

  const secretsToScrub = [
    brandCfg.metaAdsReadOnly.accessToken,
    globalCfg.telegram.botToken,
    globalCfg.nineRouter.apiKey,
    globalCfg.all1Browser.apiKey,
    sessionTokenRaw?.trim()
  ];
  const safeJson = scrubAllKnownSecrets(JSON.stringify(rawSummary), secretsToScrub);
  return JSON.parse(safeJson) as typeof rawSummary;
}

/**
 * MCP `emergency_stop` (for `/vp-dung`):
 * One-way safety-only action: pauses all system Meta Ads, disables `autoPublish` and `autoAds`
 * with `via: "OWNER_CLAUDE"`, and resets Trust Ladder to 0.
 */
export async function handleEmergencyStop(rootDir: string, rawArgs?: unknown) {
  EmergencyStopInputSchema.parse(rawArgs ?? {});
  const activeBrand = await getActiveBrand(rootDir);
  const { brandRoot } = getBrandPaths(rootDir, activeBrand);
  const stopped = await executeEmergencyStopForBrand(brandRoot, "OWNER_CLAUDE");
  return {
    status: "EMERGENCY_STOPPED" as const,
    activeBrand,
    pausedCount: stopped.pausedCount,
    pausedCampaignIds: stopped.pausedCampaignIds,
    autoPublishEnabled: stopped.autonomy.autoPublish.enabled,
    autoAdsEnabled: stopped.autonomy.autoAds.enabled,
    trustLadderReset: true,
    grantedVia: stopped.autonomy.grantedVia,
    reEnableInstructions:
      "Để bật lại quyền tự động, Chủ doanh nghiệp thao tác trực tiếp trên Giao diện Web Văn Phòng (http://127.0.0.1:4173) hoặc gửi lệnh Telegram chính chủ (/batdang, /batads). Claude không được phép tự bật lại."
  };
}
