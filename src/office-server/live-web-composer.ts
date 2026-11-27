import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { getBrandPaths } from "../brain/vault.js";
import { BrandContextSchema } from "../schemas/brand-context.schema.js";
import { HookVariantSchema, type HookVariant } from "../schemas/workflow-and-chat.schema.js";
import { NineRouterClient } from "../autopilot/llm-9router-client.js";
import { evaluateAutopilotPublishGate } from "../autopilot/autopilot-gate.js";
import { readBrandAutonomy } from "../autopilot/brand-autonomy.js";
import { OptionalTelegramAdapter } from "../autopilot/telegram-adapter.js";
import { enqueueOwnerEscalation, resolveDraftWaitingEscalations } from "../autopilot/owner-inbox.js";
import { exportWorkflowBatch } from "../bridges/workflow-bridge.js";
import {
  All1BrowserClient,
  type PublishPageResult
} from "../bridges/all1-browser-client.js";
import {
  fetchMetaAdsInsightsReadOnly,
  parseLocalizedNumber
} from "../bridges/meta-ads-connector.js";
import { evaluateAdAction, type AdDecision, type AdPerformanceRow } from "../engines/ads-math.js";
import { sanitizeUntrustedAdExportText } from "../engines/ads-audit-evidence.js";
import {
  formatCompactPriorsForPrompt,
  recordPerformancePriors,
  type PriorDataOrigin
} from "../brain/evolution.js";
import {
  acquireDraftPublishLock,
  computeDraftContentHash,
  evaluateIndependentReviewerScore,
  getDraftByIdOrLatest,
  listBrandDraftQueue,
  markDraftAsUnpublished,
  readTrustLadder,
  saveDraftToQueue,
  type DraftQueueItem
} from "../autopilot/draft-queue-and-trust.js";
import { loadVoiceProfilePromptBlock } from "../brain/voice-profile.js";
import {
  buildWorkspaceLlmProvider,
  normalizePublishTargetType,
  readBrandConnections,
  readGlobalConnections,
  type PublishTargetType
} from "./connections-manager.js";

const LiveSynthesizedPackageSchema = z.object({
  cellId: z.string().regex(/^MA-H[1-5]-[A-D]$/),
  postCaption: z.string().min(1),
  firstCommentFaq: z.string().min(1),
  hookVariants: z.array(HookVariantSchema).min(5),
  bodyVisualAction: z.string().min(1),
  bodyTtsLine: z.string().min(1),
  bodyOnscreenText: z.string().min(1),
  ctaText: z.string().min(1)
});

export type WebCampaignDraft = DraftQueueItem;

export async function readLatestWebDraft(brandRoot: string): Promise<WebCampaignDraft | null> {
  return getDraftByIdOrLatest(brandRoot);
}

export async function readBrandDraftQueue(brandRoot: string): Promise<WebCampaignDraft[]> {
  const all = await listBrandDraftQueue(brandRoot, 50);
  return all.filter((d) => d.dataMode !== "DEMO").slice(0, 30);
}

export async function composeBrandDraftVia9Router(
  rootDir: string,
  brandSlug: string,
  input: {
    directive: string;
    autoPublishIfPassed?: boolean;
  }
): Promise<{
  draft: WebCampaignDraft;
  autoPublishedResult: PublishPageResult | null;
}> {
  const paths = getBrandPaths(rootDir, brandSlug);
  const [globalCfg, brandCfg] = await Promise.all([
    readGlobalConnections(rootDir),
    readBrandConnections(rootDir, brandSlug)
  ]);

  const brandContext = BrandContextSchema.parse(
    JSON.parse(await fs.readFile(path.join(paths.distDir, "brand_context.json"), "utf8"))
  );

  const [priorsText, voiceProfileMd, trustLadder, autonomyState] = await Promise.all([
    formatCompactPriorsForPrompt(paths.brandRoot),
    loadVoiceProfilePromptBlock(paths.brandRoot),
    readTrustLadder(paths.brandRoot),
    readBrandAutonomy(paths.brandRoot)
  ]);

  const router = buildWorkspaceLlmProvider(rootDir, globalCfg, {
    brandRoot: paths.brandRoot
  });

  const baseSystemInstruction = [
    "Bạn là Chuyên gia Nội dung (Agent 03) biên soạn bài đăng Fanpage thực chiến và kịch bản Video 9:16 5-Hook.",
    "LUẬT CỨNG:",
    "1. Tuân thủ đúng 100% tên sản phẩm và mức giá niêm yết trong SSOT.",
    "2. Cấm dùng nhịp phản đề 'Không phải X mà là Y', cấm từ so sánh nhất/tuyệt đối hóa theo Nghị định 38/2021/NĐ-CP.",
    "3. Trong mỗi HookVariant, visualOpen (hành động hình ảnh), ttsOpen (lời nói) và onscreenOpen (nhãn chữ ngắn <= 4 từ) KHÔNG được lặp quá 60% từ vựng của nhau.",
    "4. Bám sát Hồ sơ Giọng văn thật của chủ thương hiệu bên dưới:\n" + voiceProfileMd
  ].join("\n");

  let pkg = await router.completeStructured({
    systemInstruction: baseSystemInstruction,
    userPrompt: JSON.stringify({
      brandName: brandContext.brandName,
      usp: brandContext.uspStatement,
      products: brandContext.products,
      bannedWords: brandContext.voiceAndVisuals.bannedWords,
      ownerDirective: input.directive,
      winningPriors: priorsText
    }),
    outputSchema: LiveSynthesizedPackageSchema
  });

  // P0-4: Independent Reviewer pass (never trust writer's self-reported crossReviewScore alone!)
  let indRev = await evaluateIndependentReviewerScore(
    brandContext,
    {
      postCaption: pkg.postCaption,
      firstCommentFaq: pkg.firstCommentFaq,
      hookVariants: pkg.hookVariants
    },
    router
  );

  const nowIso = new Date().toISOString();
  const draftId = `draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const draft: DraftQueueItem = {
    draftId,
    brandSlug,
    agentId: "agent_03_content_matrix",
    dataMode: "REAL",
    directive: input.directive,
    createdAt: nowIso,
    updatedAt: nowIso,
    publishMethod: "ALL1_BROWSER_NATIVE_UI_ONLY",
    status: "READY_FOR_BROWSER_PUBLISH",
    cellId: pkg.cellId,
    originalCaption: pkg.postCaption,
    postCaption: pkg.postCaption,
    firstCommentFaq: pkg.firstCommentFaq,
    factCheckFlags: indRev.factCheckFlags,
    contentHash: computeDraftContentHash(pkg.postCaption, pkg.firstCommentFaq),
    approvedContentHash: null,
    crossReviewScore: indRev.independentScore,
    reviewerCritique: indRev.critique,
    gatePassed: false,
    gateFailureReasons: [],
    workflowBatchId: null,
    hookVariants: pkg.hookVariants,
    postUrl: null,
    rejectionReason: null,
    boundBrowserProfileName: brandCfg.browserProfileName,
    boundTargetPageUrl: brandCfg.targetPageUrl
  };
  await saveDraftToQueue(paths.brandRoot, draft);

  const telegram = new OptionalTelegramAdapter(globalCfg.telegram);
  let verdict = await evaluateAutopilotPublishGate(
    paths.brandRoot,
    {
      draftId: draft.draftId,
      cellId: pkg.cellId,
      content: pkg.postCaption,
      firstCommentFaq: pkg.firstCommentFaq,
      crossReviewScore: indRev.independentScore
    },
    telegram,
    { suppressEscalationOnFirstAttempt: true }
  );

  // P1-7: Give writer 1 automatic revision retry with exact failure reasons BEFORE escalating QUALITY_GATE_FAILED_TWICE!
  if (!verdict.autoApproved && verdict.failureReasons.length > 0) {
    try {
      pkg = await router.completeStructured({
        systemInstruction: baseSystemInstruction,
        userPrompt: JSON.stringify({
          brandName: brandContext.brandName,
          usp: brandContext.uspStatement,
          products: brandContext.products,
          bannedWords: brandContext.voiceAndVisuals.bannedWords,
          ownerDirective: input.directive,
          revisionRequiredBecause: verdict.failureReasons,
          reviewerCritique: indRev.critique
        }),
        outputSchema: LiveSynthesizedPackageSchema
      });
      indRev = await evaluateIndependentReviewerScore(
        brandContext,
        {
          postCaption: pkg.postCaption,
          firstCommentFaq: pkg.firstCommentFaq,
          hookVariants: pkg.hookVariants
        },
        router
      );
      draft.cellId = pkg.cellId;
      draft.originalCaption = pkg.postCaption;
      draft.postCaption = pkg.postCaption;
      draft.firstCommentFaq = pkg.firstCommentFaq;
      draft.factCheckFlags = indRev.factCheckFlags;
      draft.crossReviewScore = indRev.independentScore;
      draft.reviewerCritique = indRev.critique;
      draft.hookVariants = pkg.hookVariants;
    } catch {
      // Proceed to final gate evaluation below if retry network call failed
    }
    verdict = await evaluateAutopilotPublishGate(
      paths.brandRoot,
      {
        draftId: draft.draftId,
        cellId: pkg.cellId,
        content: pkg.postCaption,
        firstCommentFaq: pkg.firstCommentFaq,
        crossReviewScore: indRev.independentScore
      },
      telegram,
      { suppressEscalationOnFirstAttempt: false }
    );
  }

  let workflowBatchId: string | null = null;
  if (verdict.autoApproved) {
    workflowBatchId = `wf-live-${Date.now()}`;
    await exportWorkflowBatch(paths.brandRoot, {
      batchId: workflowBatchId,
      brandSlug,
      createdAt: new Date().toISOString(),
      safeZone9x16: { topPx: 150, bottomPx: 320, rightPx: 120 },
      items: [
        {
          scriptId: `sc-live-${Date.now()}`,
          cellId: pkg.cellId,
          funnelStage: "SEE",
          persuasionModel: "PAS",
          totalDurationSec: 32,
          hookVariants: pkg.hookVariants,
          bodyScenes: [
            {
              sceneIndex: 1,
              durationSec: 18,
              visualAction: pkg.bodyVisualAction,
              ttsLine: pkg.bodyTtsLine,
              onscreenText: pkg.bodyOnscreenText,
              assetHint: "live-9router"
            }
          ],
          ctaText: pkg.ctaText,
          firstCommentFaq: pkg.firstCommentFaq
        }
      ]
    });
  }

  draft.status = verdict.autoApproved ? "READY_FOR_BROWSER_PUBLISH" : "BLOCKED_BY_GATE";
  draft.gatePassed = verdict.autoApproved;
  draft.gateFailureReasons = verdict.failureReasons;
  draft.workflowBatchId = workflowBatchId;

  await saveDraftToQueue(paths.brandRoot, draft);

  // P0-4 & Part 3.5 Draft-First + Autonomy / Trust Ladder:
  // autoPublishUnlocked = ladder.autoPublishUnlocked || autonomy.autoPublish.enabled
  const effectiveAutoPublishUnlocked =
    trustLadder.autoPublishUnlocked || autonomyState.autonomy.autoPublish.enabled;
  const canAutoPublishWithoutHumanClick =
    Boolean(input.autoPublishIfPassed) ||
    (globalCfg.executionMode === "AUTOPILOT_24X7" && effectiveAutoPublishUnlocked);

  if (
    canAutoPublishWithoutHumanClick &&
    verdict.autoApproved &&
    verdict.receipt &&
    indRev.factCheckFlags.length === 0 &&
    brandCfg.browserProfileId &&
    brandCfg.targetPageUrl
  ) {
    const pub = await publishWebDraftViaBrowser(rootDir, brandSlug, {
      draftId: draft.draftId,
      expectedContentHash: draft.contentHash,
      autopilotReceiptOverride: verdict.receipt
    });
    return { draft: pub.draft, autoPublishedResult: pub.publishResult };
  }

  return { draft, autoPublishedResult: null };
}

export interface StagedMediaUpload {
  fileName: string;
  dataBase64: string;
}

/**
 * 100% Browser-Native UI Publishing via All1 Browser (Chrome CDP human typing & clicks).
 * NEVER uses Facebook/TikTok Graph API to publish posts, avoiding API/bot reach throttling.
 */
export async function publishWebDraftViaBrowser(
  rootDir: string,
  brandSlug: string,
  input?: {
    draftId?: string;
    expectedContentHash?: string;
    captionOverride?: string;
    firstCommentOverride?: string;
    mediaFiles?: StagedMediaUpload[];
    mediaPaths?: string[];
    browserMcpUrlOverride?: string;
    browserApiKeyOverride?: string;
    browserPollIntervalMsOverride?: number;
    browserMaxWaitMsOverride?: number;
    browserProfileIdOverride?: string;
    browserProfileNameOverride?: string;
    targetPageUrlOverride?: string;
    targetTypeOverride?: PublishTargetType;
    telegramApiBaseUrlOverride?: string;
    autopilotReceiptOverride?: Parameters<All1BrowserClient["publishApprovedPagePost"]>[1]["autopilotGateReceipt"];
  }
): Promise<{
  publishResult: PublishPageResult;
  draft: WebCampaignDraft;
}> {
  const paths = getBrandPaths(rootDir, brandSlug);
  const [globalCfg, brandCfg] = await Promise.all([
    readGlobalConnections(rootDir),
    readBrandConnections(rootDir, brandSlug)
  ]);

  const effectiveProfileId = (input?.browserProfileIdOverride ?? brandCfg.browserProfileId).trim();
  const effectiveProfileName =
    input?.browserProfileNameOverride ?? brandCfg.browserProfileName;
  const effectiveTargetPageUrl = (input?.targetPageUrlOverride ?? brandCfg.targetPageUrl).trim();

  if (!effectiveProfileId || !effectiveTargetPageUrl) {
    throw new Error(
      `Thương hiệu "${brandSlug}" chưa gắn Profile Chrome và Link Fanpage trong mục 🔌 Kết Nối.`
    );
  }

  const explicitDraftId = input?.draftId?.trim() ?? "";
  if (!explicitDraftId) {
    throw new Error("MISSING_DRAFT_ID: Bắt buộc truyền draftId khi xuất bản bản nháp.");
  }

  // P0-5: Atomic lock by draftId + contentHash (blocks duplicate clicks, DEMO leaks & wrong-draft race conditions!)
  const lockedDraft = await acquireDraftPublishLock(paths.brandRoot, {
    draftId: explicitDraftId,
    expectedContentHash: input?.expectedContentHash,
    captionOverride: input?.captionOverride,
    firstCommentOverride: input?.firstCommentOverride
  });

  // Stage any browser-uploaded images / MP4 Reels into isolated brand folder so All1BrowserClient reads & encodes safely
  const stagedMediaPaths: string[] = [...(input?.mediaPaths ?? [])];
  if (Array.isArray(input?.mediaFiles) && input.mediaFiles.length > 0) {
    const stageDir = path.join(paths.campaignsDir, "staged-media");
    await fs.mkdir(stageDir, { recursive: true });
    for (const mf of input.mediaFiles.slice(0, 10)) {
      const safeName = mf.fileName.replace(/[^a-zA-Z0-9._-]/g, "_") || `media-${Date.now()}.png`;
      const absMediaPath = path.join(stageDir, `${Date.now()}-${safeName}`);
      const rawBase64 = mf.dataBase64.includes(",")
        ? mf.dataBase64.split(",")[1]!
        : mf.dataBase64;
      await fs.writeFile(absMediaPath, Buffer.from(rawBase64, "base64"));
      stagedMediaPaths.push(absMediaPath);
    }
  }

  const browserClient = new All1BrowserClient({
    endpointUrl: input?.browserMcpUrlOverride ?? globalCfg.all1Browser.endpointUrl,
    apiKey: input?.browserApiKeyOverride ?? globalCfg.all1Browser.apiKey,
    pollIntervalMs: input?.browserPollIntervalMsOverride,
    maxWaitMs: input?.browserMaxWaitMsOverride
  });

  let publishResult: PublishPageResult;
  try {
    publishResult = await browserClient.publishApprovedPagePost(paths.brandRoot, {
      humanApproved: input?.autopilotReceiptOverride ? undefined : true,
      autopilotGateReceipt: input?.autopilotReceiptOverride,
      draftId: lockedDraft.draftId,
      profileId: effectiveProfileId,
      targetUrl: effectiveTargetPageUrl,
      targetType: normalizePublishTargetType(input?.targetTypeOverride ?? brandCfg.targetType),
      cellId: lockedDraft.cellId,
      content: lockedDraft.postCaption,
      imagePaths: stagedMediaPaths,
      firstCommentFaq: lockedDraft.firstCommentFaq
    });
  } catch (err) {
    lockedDraft.status = "READY_FOR_BROWSER_PUBLISH";
    await saveDraftToQueue(paths.brandRoot, lockedDraft);
    throw err;
  }

  lockedDraft.boundBrowserProfileName = effectiveProfileName;
  lockedDraft.boundTargetPageUrl = effectiveTargetPageUrl;
  lockedDraft.lastPublishRunId = publishResult.runId;

  if (publishResult.status === "HALTED_SECURITY_CHECKPOINT") {
    lockedDraft.status = "HALTED_SECURITY_CHECKPOINT";
    const esc = await enqueueOwnerEscalation(paths.brandRoot, {
      type: "BROWSER_SECURITY_CHECKPOINT",
      title: `Cửa sổ All1 Browser (${effectiveProfileName || effectiveProfileId}) gặp cổng bảo mật`,
      summary: publishResult.haltReason ?? "Cần mở trực tiếp All1 Browser để xác minh.",
      dedupeKey: `BROWSER_SECURITY_CHECKPOINT:${effectiveProfileId}:${new Date().toISOString().slice(0, 10)}`
    });
    if (!esc.wasDeduplicated) {
      const telegram = new OptionalTelegramAdapter(globalCfg.telegram, {
        apiBaseUrl: input?.telegramApiBaseUrlOverride
      });
      await telegram.notifyEscalationIfEnabled(esc);
    }
  } else if (publishResult.status === "RUN_STILL_IN_PROGRESS") {
    // 180s poll window expired while run is still active -> hold in PUBLISHING_UNCONFIRMED (NEVER revert to READY_FOR_BROWSER_PUBLISH!)
    lockedDraft.status = "PUBLISHING_UNCONFIRMED";
    lockedDraft.postUrl = null;
    const esc = await enqueueOwnerEscalation(paths.brandRoot, {
      type: "BROWSER_PUBLISH_UNCONFIRMED",
      title: `Bản nháp ${lockedDraft.draftId} hết thời gian chờ xác nhận All1 Browser (runId=${publishResult.runId ?? "unknown"})`,
      summary:
        "Tiến trình đăng trên All1 Browser vẫn đang chạy quá thời gian chờ. Bản nháp đã khóa ở trạng thái PUBLISHING_UNCONFIRMED — hãy bấm 'Kiểm tra lại' hoặc 'Đánh dấu chưa đăng' sau khi kiểm tra Fanpage.",
      dedupeKey: `RUN_STILL_IN_PROGRESS:${publishResult.runId ?? lockedDraft.draftId}`
    });
    if (!esc.wasDeduplicated) {
      const telegram = new OptionalTelegramAdapter(globalCfg.telegram, {
        apiBaseUrl: input?.telegramApiBaseUrlOverride
      });
      await telegram.notifyEscalationIfEnabled(esc);
    }
  } else if (publishResult.status === "PUBLISHED_UNCONFIRMED") {
    lockedDraft.status = "PUBLISHED_UNCONFIRMED";
    lockedDraft.postUrl = null;
  } else {
    lockedDraft.status = "PUBLISHED_ON_BROWSER";
    lockedDraft.postUrl = publishResult.postUrl;
  }

  await saveDraftToQueue(paths.brandRoot, lockedDraft);
  if (
    lockedDraft.status === "PUBLISHED_ON_BROWSER" ||
    lockedDraft.status === "PUBLISHED_UNCONFIRMED" ||
    lockedDraft.status === "PUBLISHING_UNCONFIRMED"
  ) {
    await resolveDraftWaitingEscalations(
      paths.brandRoot,
      lockedDraft.draftId,
      "APPROVED",
      "Tự đóng: Bản nháp đã được xuất bản"
    );
  }

  return {
    publishResult,
    draft: lockedDraft
  };
}

/**
 * Owner "Kiểm tra lại" action: queries `all1_get_run` by `runId` for a draft in `PUBLISHING_UNCONFIRMED`.
 * - If `all1_get_run` now succeeded with `postUrl`, transitions draft to `PUBLISHED_ON_BROWSER`.
 * - If `all1_get_run` succeeded without `postUrl`, transitions draft to `PUBLISHED_UNCONFIRMED`.
 * - If `all1_get_run` is still running, keeps draft in `PUBLISHING_UNCONFIRMED`.
 * - If `all1_get_run` definitively failed/cancelled/errored, unlocks draft back to `READY_FOR_BROWSER_PUBLISH`.
 */
export async function recheckUnconfirmedDraftRun(
  rootDir: string,
  brandSlug: string,
  input: {
    draftId: string;
    browserMcpUrlOverride?: string;
    browserApiKeyOverride?: string;
  }
): Promise<{
  publishResult: PublishPageResult | null;
  draft: WebCampaignDraft;
  runFailedError?: string;
}> {
  const paths = getBrandPaths(rootDir, brandSlug);
  const [globalCfg, brandCfg] = await Promise.all([
    readGlobalConnections(rootDir),
    readBrandConnections(rootDir, brandSlug)
  ]);

  const draftId = input.draftId.trim();
  if (!draftId) {
    throw new Error("MISSING_DRAFT_ID: Bắt buộc truyền draftId khi kiểm tra lại lượt đăng.");
  }
  const draft = await getDraftByIdOrLatest(paths.brandRoot, draftId);
  if (!draft) {
    throw new Error(`Không tìm thấy bản nháp "${draftId}".`);
  }
  if (!draft.lastPublishRunId) {
    throw new Error(
      `MISSING_RUN_ID: Bản nháp "${draftId}" không có mã runId để gọi all1_get_run. Bạn có thể bấm 'Đánh dấu chưa đăng' nếu đã kiểm tra Fanpage.`
    );
  }

  const browserClient = new All1BrowserClient({
    endpointUrl: input.browserMcpUrlOverride ?? globalCfg.all1Browser.endpointUrl,
    apiKey: input.browserApiKeyOverride ?? globalCfg.all1Browser.apiKey
  });

  try {
    const inspected = await browserClient.inspectPublishRun(paths.brandRoot, {
      runId: draft.lastPublishRunId,
      profileId: brandCfg.browserProfileId || undefined,
      cellId: draft.cellId,
      firstCommentFaq: draft.firstCommentFaq,
      draftId: draft.draftId
    });

    if (inspected.status === "PUBLISHED") {
      draft.status = "PUBLISHED_ON_BROWSER";
      draft.postUrl = inspected.postUrl;
    } else if (inspected.status === "PUBLISHED_UNCONFIRMED") {
      draft.status = "PUBLISHED_UNCONFIRMED";
      draft.postUrl = null;
    } else if (inspected.status === "HALTED_SECURITY_CHECKPOINT") {
      draft.status = "HALTED_SECURITY_CHECKPOINT";
      draft.postUrl = null;
    } else {
      draft.status = "PUBLISHING_UNCONFIRMED";
    }
    const saved = await saveDraftToQueue(paths.brandRoot, draft);
    return { publishResult: inspected, draft: saved };
  } catch (err) {
    // Run definitively ended in failed / cancelled / error on All1 -> safe to unlock back to READY_FOR_BROWSER_PUBLISH
    draft.status = "READY_FOR_BROWSER_PUBLISH";
    draft.lastPublishRunId = null;
    draft.postUrl = null;
    const saved = await saveDraftToQueue(paths.brandRoot, draft);
    return {
      publishResult: null,
      draft: saved,
      runFailedError: err instanceof Error ? err.message : String(err)
    };
  }
}

export { markDraftAsUnpublished };

/**
 * Optional Read-Only Meta Ads Insights pull (solely for reading spend/CTR/CPL metrics — NEVER publishes posts).
 */
export async function pullAndDiagnoseMetaAdsReadOnly(
  rootDir: string,
  brandSlug: string,
  opts?: { datePreset?: string; tcplOverride?: number }
): Promise<{
  tcplUsed: number;
  decisions: AdDecision[];
  escalationsTriggered: number;
}> {
  const paths = getBrandPaths(rootDir, brandSlug);
  const [globalCfg, brandCfg] = await Promise.all([
    readGlobalConnections(rootDir),
    readBrandConnections(rootDir, brandSlug)
  ]);
  if (!brandCfg.metaAdsReadOnly.adAccountId || !brandCfg.metaAdsReadOnly.accessToken) {
    throw new Error(
      `Thương hiệu "${brandSlug}" chưa điền Mã tài khoản Meta Ads (act_...) và Read-Only Token trong mục 🔌 Kết Nối.`
    );
  }

  const brandContext = BrandContextSchema.parse(
    JSON.parse(await fs.readFile(path.join(paths.distDir, "brand_context.json"), "utf8"))
  );
  const mainProduct = brandContext.products[0]!;
  const defaultTcpl = Math.max(20_000, Math.round(mainProduct.expectedGrossMarginVnd * 0.5));
  const tcplUsed = opts?.tcplOverride ?? defaultTcpl;

  const rawInsights = (await fetchMetaAdsInsightsReadOnly({
    adAccountId: brandCfg.metaAdsReadOnly.adAccountId,
    accessToken: brandCfg.metaAdsReadOnly.accessToken,
    datePreset: opts?.datePreset ?? "last_14d",
    apiVersion: globalCfg.metaMarketingApiVersion
  })) as { data?: Array<Record<string, unknown>> };

  const dataRows = Array.isArray(rawInsights.data) ? rawInsights.data : [];
  const cellRegex = /\b(MA-H[1-5]-[A-D])\b/i;

  let hadEstimatedFields = false;
  const perfRows: AdPerformanceRow[] = dataRows.map((r, idx) => {
    const adName = sanitizeUntrustedAdExportText(String(r.ad_name ?? `api-ad-${idx + 1}`));
    const cellMatch = cellRegex.exec(adName);
    const actionsArr = Array.isArray(r.actions)
      ? (r.actions as Array<{ action_type?: string; value?: string | number }>)
      : [];
    const leadObj = actionsArr.find((a) =>
      /(lead|onsite_conversion\.messaging_conversation_started)/i.test(a.action_type ?? "")
    );
    const leads = leadObj ? parseLocalizedNumber(leadObj.value) : 0;

    const videoArr = Array.isArray(r.video_p25_watched_actions)
      ? (r.video_p25_watched_actions as Array<{ value?: string | number }>)
      : [];
    const hasRealVideo3s = videoArr.length > 0 && videoArr[0]?.value !== undefined;
    const hasRealDaysRunning = r.days_running !== undefined;
    const hasRealDailyBudget = r.daily_budget !== undefined;
    if (!hasRealVideo3s || !hasRealDaysRunning || !hasRealDailyBudget) {
      hadEstimatedFields = true;
    }

    const impressions = parseLocalizedNumber(r.impressions);
    const video3sViews = hasRealVideo3s
      ? parseLocalizedNumber(videoArr[0]!.value)
      : Math.round(impressions * 0.28);

    return {
      adId: String(r.ad_id ?? `api-ad-${idx + 1}`),
      adName,
      cellId: cellMatch?.[1]?.toUpperCase() ?? null,
      daysRunning: hasRealDaysRunning ? Math.max(1, parseLocalizedNumber(r.days_running)) : 14,
      spend: parseLocalizedNumber(r.spend),
      dailySetBudget: hasRealDailyBudget ? Math.max(1, parseLocalizedNumber(r.daily_budget)) : 400_000,
      activeAdsInSet: Math.max(1, dataRows.length),
      impressions,
      outboundClicks: parseLocalizedNumber(r.outbound_clicks),
      video3sViews,
      leads,
      qualifiedLeads: leads,
      recent7dQualifiedLeads:
        r.recent_7d_leads !== undefined
          ? parseLocalizedNumber(r.recent_7d_leads)
          : leads > 0
            ? Math.max(1, Math.ceil(leads / 2))
            : 0,
      frequency: parseLocalizedNumber(r.frequency) || 1
    };
  });

  const dataOrigin: PriorDataOrigin = hadEstimatedFields ? "ESTIMATED" : "REAL_API";
  const decisions = perfRows.map((row) => evaluateAdAction(row, tcplUsed, true));
  await fs.writeFile(
    path.join(paths.campaignsDir, "ad_diagnostics.json"),
    JSON.stringify(
      {
        brandSlug,
        analyzedAt: new Date().toISOString(),
        source: "META_GRAPH_READ_ONLY",
        dataOrigin,
        tcplUsed,
        decisions
      },
      null,
      2
    ),
    "utf8"
  );

  const outcomesForPriors = perfRows
    .map((row, idx) => ({ row, dec: decisions[idx]! }))
    .filter((pair) => pair.row.cellId !== null)
    .map(({ row, dec }) => ({
      adId: row.adId,
      cellId: row.cellId!,
      action: dec.action,
      hookSummary: row.adName ?? row.cellId!,
      outboundCtr: dec.doctor.outboundCtr,
      cpl: dec.doctor.cpl,
      sampleSize: Math.max(1, row.leads || 1),
      spendVnd: row.spend
    }));
  if (outcomesForPriors.length > 0) {
    await recordPerformancePriors(paths.brandRoot, outcomesForPriors, { dataOrigin });
  }

  let escalationsTriggered = 0;
  for (const dec of decisions) {
    if (
      dec.action === "COST_KILL_NEW_CREATIVE" ||
      dec.action === "ABANDON_CONCEPT" ||
      dec.action === "HOLD_NO_REPLACEMENT_YET"
    ) {
      await enqueueOwnerEscalation(paths.brandRoot, {
        type: "LIVE_AD_BUDGET_OR_LOSS_BREACH",
        title: `Cảnh báo Ads [${dec.cellId ?? dec.adId}] cần duyệt (${dec.action})`,
        summary: dec.rationale
      });
      escalationsTriggered++;
    }
  }

  return { tcplUsed, decisions, escalationsTriggered };
}
