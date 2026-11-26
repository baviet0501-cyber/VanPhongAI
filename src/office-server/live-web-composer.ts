import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { getBrandPaths } from "../brain/vault.js";
import { BrandContextSchema } from "../schemas/brand-context.schema.js";
import { HookVariantSchema, type HookVariant } from "../schemas/workflow-and-chat.schema.js";
import { NineRouterClient } from "../autopilot/llm-9router-client.js";
import { evaluateAutopilotPublishGate } from "../autopilot/autopilot-gate.js";
import { OptionalTelegramAdapter } from "../autopilot/telegram-adapter.js";
import { enqueueOwnerEscalation } from "../autopilot/owner-inbox.js";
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
import { recordPerformancePriors } from "../brain/evolution.js";
import {
  readBrandConnections,
  readGlobalConnections
} from "./connections-manager.js";

const LiveSynthesizedPackageSchema = z.object({
  cellId: z.string().regex(/^MA-H[1-5]-[A-D]$/),
  postCaption: z.string().min(1),
  firstCommentFaq: z.string().min(1),
  crossReviewScore: z.number().min(0).max(10),
  hookVariants: z.array(HookVariantSchema).min(5),
  bodyVisualAction: z.string().min(1),
  bodyTtsLine: z.string().min(1),
  bodyOnscreenText: z.string().min(1),
  ctaText: z.string().min(1)
});

export interface WebCampaignDraft {
  draftId: string;
  brandSlug: string;
  directive: string;
  createdAt: string;
  publishMethod: "ALL1_BROWSER_NATIVE_UI_ONLY";
  status:
    | "READY_FOR_BROWSER_PUBLISH"
    | "BLOCKED_BY_GATE"
    | "PUBLISHED_ON_BROWSER"
    | "HALTED_SECURITY_CHECKPOINT";
  cellId: string;
  postCaption: string;
  firstCommentFaq: string;
  crossReviewScore: number;
  gatePassed: boolean;
  gateFailureReasons: string[];
  workflowBatchId: string | null;
  hookVariants: HookVariant[];
  postUrl: string | null;
  boundBrowserProfileName: string;
  boundTargetPageUrl: string;
}

function webDraftFilePath(brandRoot: string): string {
  return path.join(brandRoot, "campaigns", "latest-web-draft.json");
}

export async function readLatestWebDraft(brandRoot: string): Promise<WebCampaignDraft | null> {
  try {
    const raw = await fs.readFile(webDraftFilePath(brandRoot), "utf8");
    return JSON.parse(raw) as WebCampaignDraft;
  } catch {
    return null;
  }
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

  let priorsText = "Chưa có dữ liệu thắng/thua trước đó.";
  try {
    priorsText = await fs.readFile(path.join(paths.memoryDir, "winning-priors.json"), "utf8");
  } catch {
    // Optional
  }

  const router = new NineRouterClient({
    baseUrl: globalCfg.nineRouter.baseUrl,
    apiKey: globalCfg.nineRouter.apiKey || "9router-local",
    model: globalCfg.nineRouter.model
  });

  const pkg = await router.completeStructured({
    systemInstruction: [
      "Bạn là Tổng Quản CAO điều phối Agent 03 biên soạn bài đăng Fanpage thực chiến và kịch bản Video 9:16 5-Hook.",
      "LUẬT CỨNG:",
      "1. Tuân thủ đúng 100% tên sản phẩm và mức giá niêm yết trong SSOT.",
      "2. Cấm dùng nhịp phản đề 'Không phải X mà là Y', cấm từ so sánh nhất/tuyệt đối hóa theo Nghị định 38/2021/NĐ-CP.",
      "3. Trong mỗi HookVariant, visualOpen (hành động hình ảnh), ttsOpen (lời nói) và onscreenOpen (nhãn chữ ngắn <= 4 từ) KHÔNG được lặp quá 60% từ vựng của nhau."
    ].join("\n"),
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

  const telegram = new OptionalTelegramAdapter(globalCfg.telegram);
  const verdict = await evaluateAutopilotPublishGate(
    paths.brandRoot,
    {
      cellId: pkg.cellId,
      content: pkg.postCaption,
      firstCommentFaq: pkg.firstCommentFaq,
      crossReviewScore: pkg.crossReviewScore
    },
    telegram
  );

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

  const draft: WebCampaignDraft = {
    draftId: `draft-${Date.now()}`,
    brandSlug,
    directive: input.directive,
    createdAt: new Date().toISOString(),
    publishMethod: "ALL1_BROWSER_NATIVE_UI_ONLY",
    status: verdict.autoApproved ? "READY_FOR_BROWSER_PUBLISH" : "BLOCKED_BY_GATE",
    cellId: pkg.cellId,
    postCaption: pkg.postCaption,
    firstCommentFaq: pkg.firstCommentFaq,
    crossReviewScore: pkg.crossReviewScore,
    gatePassed: verdict.autoApproved,
    gateFailureReasons: verdict.escalation ? [verdict.escalation.summary] : [],
    workflowBatchId,
    hookVariants: pkg.hookVariants,
    postUrl: null,
    boundBrowserProfileName: brandCfg.browserProfileName,
    boundTargetPageUrl: brandCfg.targetPageUrl
  };

  await fs.mkdir(paths.campaignsDir, { recursive: true });
  await fs.writeFile(webDraftFilePath(paths.brandRoot), JSON.stringify(draft, null, 2), "utf8");

  const shouldAutoPublish =
    Boolean(input.autoPublishIfPassed) || globalCfg.executionMode === "AUTOPILOT_24X7";

  if (
    shouldAutoPublish &&
    verdict.autoApproved &&
    verdict.receipt &&
    brandCfg.browserProfileId &&
    brandCfg.targetPageUrl
  ) {
    const pub = await publishWebDraftViaBrowser(rootDir, brandSlug, {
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
    captionOverride?: string;
    firstCommentOverride?: string;
    mediaFiles?: StagedMediaUpload[];
    autopilotReceiptOverride?: Parameters<All1BrowserClient["publishApprovedPagePost"]>[1]["autopilotGateReceipt"];
  }
): Promise<{
  publishResult: PublishPageResult;
  draft: WebCampaignDraft;
}> {
  const paths = getBrandPaths(rootDir, brandSlug);
  const [globalCfg, brandCfg, existingDraft] = await Promise.all([
    readGlobalConnections(rootDir),
    readBrandConnections(rootDir, brandSlug),
    readLatestWebDraft(paths.brandRoot)
  ]);

  if (!existingDraft) {
    throw new Error("Chưa có bản nháp nào để đăng. Hãy bấm Giao Lệnh cho CAO tạo bản nháp trước.");
  }
  if (!brandCfg.browserProfileId || !brandCfg.targetPageUrl) {
    throw new Error(
      `Thương hiệu "${brandSlug}" chưa gắn Profile Chrome và Link Fanpage trong mục 🔌 Kết Nối.`
    );
  }

  const finalCaption = input?.captionOverride?.trim() || existingDraft.postCaption;
  const finalComment = input?.firstCommentOverride?.trim() ?? existingDraft.firstCommentFaq;

  // Stage any browser-uploaded images / MP4 Reels into isolated brand folder so All1BrowserClient reads & encodes safely
  const stagedMediaPaths: string[] = [];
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
    endpointUrl: globalCfg.all1Browser.endpointUrl,
    apiKey: globalCfg.all1Browser.apiKey
  });

  const publishResult = await browserClient.publishApprovedPagePost(paths.brandRoot, {
    humanApproved: input?.autopilotReceiptOverride ? undefined : true,
    autopilotGateReceipt: input?.autopilotReceiptOverride,
    profileId: brandCfg.browserProfileId,
    targetUrl: brandCfg.targetPageUrl,
    cellId: existingDraft.cellId,
    content: finalCaption,
    imagePaths: stagedMediaPaths,
    firstCommentFaq: finalComment
  });

  existingDraft.postCaption = finalCaption;
  existingDraft.firstCommentFaq = finalComment;
  existingDraft.boundBrowserProfileName = brandCfg.browserProfileName;
  existingDraft.boundTargetPageUrl = brandCfg.targetPageUrl;

  if (publishResult.status === "HALTED_SECURITY_CHECKPOINT") {
    existingDraft.status = "HALTED_SECURITY_CHECKPOINT";
    await enqueueOwnerEscalation(paths.brandRoot, {
      type: "BROWSER_SECURITY_CHECKPOINT",
      title: `Cửa sổ All1 Browser (${brandCfg.browserProfileName || brandCfg.browserProfileId}) gặp cổng bảo mật`,
      summary: publishResult.haltReason ?? "Cần mở trực tiếp All1 Browser để xác minh."
    });
  } else {
    existingDraft.status = "PUBLISHED_ON_BROWSER";
    existingDraft.postUrl = publishResult.postUrl;
  }

  await fs.writeFile(
    webDraftFilePath(paths.brandRoot),
    JSON.stringify(existingDraft, null, 2),
    "utf8"
  );

  return {
    publishResult,
    draft: existingDraft
  };
}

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
  const brandCfg = await readBrandConnections(rootDir, brandSlug);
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
    datePreset: opts?.datePreset ?? "last_14d"
  })) as { data?: Array<Record<string, unknown>> };

  const dataRows = Array.isArray(rawInsights.data) ? rawInsights.data : [];
  const cellRegex = /\b(MA-H[1-5]-[A-D])\b/i;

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

    return {
      adId: String(r.ad_id ?? `api-ad-${idx + 1}`),
      adName,
      cellId: cellMatch?.[1]?.toUpperCase() ?? null,
      daysRunning: 14,
      spend: parseLocalizedNumber(r.spend),
      dailySetBudget: 400_000,
      activeAdsInSet: Math.max(1, dataRows.length),
      impressions: parseLocalizedNumber(r.impressions),
      outboundClicks: parseLocalizedNumber(r.outbound_clicks),
      video3sViews: Math.round(parseLocalizedNumber(r.impressions) * 0.28),
      leads,
      qualifiedLeads: leads,
      recent7dQualifiedLeads: leads > 0 ? Math.max(1, Math.ceil(leads / 2)) : 0,
      frequency: parseLocalizedNumber(r.frequency) || 1
    };
  });

  const decisions = perfRows.map((row) => evaluateAdAction(row, tcplUsed, true));
  await fs.writeFile(
    path.join(paths.campaignsDir, "ad_diagnostics.json"),
    JSON.stringify(
      {
        brandSlug,
        analyzedAt: new Date().toISOString(),
        source: "META_GRAPH_READ_ONLY",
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
      sampleSize: Math.max(1, row.leads || 1)
    }));
  if (outcomesForPriors.length > 0) {
    await recordPerformancePriors(paths.brandRoot, outcomesForPriors);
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
