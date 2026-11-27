import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { getActiveBrand, getBrandPaths } from "../brain/vault.js";
import { BrandContextSchema } from "../schemas/brand-context.schema.js";
import { HookVariantSchema } from "../schemas/workflow-and-chat.schema.js";
import {
  enqueueOwnerEscalation,
  readOwnerInbox,
  saveOwnerInbox
} from "./owner-inbox.js";
import { OptionalTelegramAdapter } from "./telegram-adapter.js";
import { reconcileDraftWaitingEscalations } from "./draft-escalation-sync.js";
import {
  evaluateAndTriggerVpChayRateLimitRetry,
  type RateLimitRetryDecision,
  type VpChayRetryRunner
} from "./vp-chay-run-tracker.js";
import { NineRouterClient } from "./llm-9router-client.js";
import { evaluateAutopilotPublishGate } from "./autopilot-gate.js";
import { readBrandAutonomy } from "./brand-autonomy.js";
import {
  computeDraftContentHash,
  evaluateIndependentReviewerScore,
  readTrustLadder,
  saveDraftToQueue,
  type DraftQueueItem,
  type DraftStatus
} from "./draft-queue-and-trust.js";
import { exportWorkflowBatch } from "../bridges/workflow-bridge.js";
import { All1BrowserClient } from "../bridges/all1-browser-client.js";
import { diagnoseBrandMetaAdsFromCsv } from "../bridges/meta-ads-connector.js";
import { checkAndEnforceMetaAdsStatus } from "../bridges/meta-ads-writer.js";
import "../brain/competitors-registry.js";
import "../brain/news-briefs.js";
import { formatCompactPriorsForPrompt } from "../brain/evolution.js";
import { loadVoiceProfilePromptBlock } from "../brain/voice-profile.js";
import {
  buildWorkspaceLlmProvider,
  readBrandConnections,
  readGlobalConnections
} from "../office-server/connections-manager.js";
import { publishWebDraftViaBrowser } from "../office-server/live-web-composer.js";

// P0-4: Writer schema NEVER includes crossReviewScore — writer cannot self-grade!
const GeneratedCyclePackageSchema = z.object({
  cellId: z.string().regex(/^MA-H[1-5]-[A-D]$/),
  postCaption: z.string().min(1),
  firstCommentFaq: z.string().min(1),
  hookVariants: z.array(HookVariantSchema).min(5),
  bodyTtsLine: z.string().min(1),
  bodyVisualAction: z.string().min(1),
  bodyOnscreenText: z.string().min(1),
  ctaText: z.string().min(1)
});

export interface AutopilotCycleOptions {
  browserMcpUrl?: string;
  browserApiKey?: string;
  browserProfileId?: string;
  targetPageUrl?: string;
  mediaPaths?: string[];
  tcplOverrideVnd?: number;
  telegramApiBaseUrl?: string;
  forceContentGeneration?: boolean;
}

export interface AutopilotCycleSummary {
  activeBrand: string;
  draftId: string;
  draftStatus: DraftStatus;
  consumedOwnerCommands: number;
  workflowExported: boolean;
  publishedPostUrl: string | null;
  adsEscalationsTriggered: number;
  skippedContentGeneration?: boolean;
}

export interface LightweightGuardOptions {
  telegramApiBaseUrl?: string;
  tcplOverrideVnd?: number;
  now?: Date;
  timezoneOffsetMinutes?: number;
  vpChayRetryRunner?: VpChayRetryRunner;
}

export interface LightweightGuardSummary {
  skippedOverlap: boolean;
  activeBrand: string | null;
  telegramPolled: boolean;
  adsChecked: boolean;
  capOrExpiryTriggered: boolean;
  autoPausedIds: string[];
  rateLimitRetryAction?: RateLimitRetryDecision["action"];
}

export const DEFAULT_LIGHTWEIGHT_GUARD_INTERVAL_MS = 120_000;

const inFlightLightweightGuardRoots = new Set<string>();

/**
 * Lightweight 2-minute Watchdog / Guard (`vp guard` + Office Server background timer):
 * 1. Polls Owner Telegram commands (`/dung`, `/batdang`, `/batads`, inline approvals).
 * 2. If the active brand has Meta Ads credentials configured, runs `checkAndEnforceMetaAdsStatus`
 *    (pausing `COST_KILL` ads, enforcing `totalCapVnd` & `endDate`).
 * 3. NEVER invokes Claude CLI or 9Router (0 LLM calls), and protects against overlapping ticks per `rootDir`.
 */
export async function runLightweightGuardOnce(
  rootDir: string,
  opts?: LightweightGuardOptions
): Promise<LightweightGuardSummary> {
  const normalizedRoot = path.resolve(rootDir);
  if (inFlightLightweightGuardRoots.has(normalizedRoot)) {
    return {
      skippedOverlap: true,
      activeBrand: null,
      telegramPolled: false,
      adsChecked: false,
      capOrExpiryTriggered: false,
      autoPausedIds: []
    };
  }

  inFlightLightweightGuardRoots.add(normalizedRoot);
  try {
    let activeBrand: string;
    try {
      activeBrand = await getActiveBrand(normalizedRoot);
    } catch {
      return {
        skippedOverlap: false,
        activeBrand: null,
        telegramPolled: false,
        adsChecked: false,
        capOrExpiryTriggered: false,
        autoPausedIds: []
      };
    }

    const { brandRoot } = getBrandPaths(normalizedRoot, activeBrand);
    const [globalCfg, brandCfg] = await Promise.all([
      readGlobalConnections(normalizedRoot),
      readBrandConnections(normalizedRoot, activeBrand)
    ]);

    let telegramPolled = false;
    if (globalCfg.telegram.enabled && globalCfg.telegram.botToken && globalCfg.telegram.ownerChatId) {
      const telegram = new OptionalTelegramAdapter(globalCfg.telegram, {
        apiBaseUrl: opts?.telegramApiBaseUrl
      });
      await telegram.pollTelegramUpdatesOnce(brandRoot).catch(() => undefined);
      telegramPolled = true;
    }

    let adsChecked = false;
    let capOrExpiryTriggered = false;
    let autoPausedIds: string[] = [];

    if (brandCfg.metaAdsReadOnly.adAccountId && brandCfg.metaAdsReadOnly.accessToken) {
      try {
        const liveAdsRes = await checkAndEnforceMetaAdsStatus(
          normalizedRoot,
          activeBrand,
          { tcplOverride: opts?.tcplOverrideVnd },
          { telegramApiBaseUrl: opts?.telegramApiBaseUrl }
        );
        adsChecked = true;
        capOrExpiryTriggered = liveAdsRes.capOrExpiryTriggered;
        autoPausedIds = liveAdsRes.autoPausedIds;
      } catch {
        // Fault-isolated when Meta API is unreachable or brand_context.json is not compiled yet
      }
    }

    // Reconcile and auto-close waiting inbox notifications for drafts already decided by Owner
    await reconcileDraftWaitingEscalations(brandRoot).catch(() => 0);

    // Package 8: Retry `/vp-chay` at most ONCE at (retryAfter + 5m) if last run exited 75 (429), unless >= 22:00
    let rateLimitRetryAction: RateLimitRetryDecision["action"] = "NONE";
    try {
      const retryRes = await evaluateAndTriggerVpChayRateLimitRetry(normalizedRoot, brandRoot, {
        now: opts?.now,
        timezoneOffsetMinutes: opts?.timezoneOffsetMinutes,
        telegramApiBaseUrl: opts?.telegramApiBaseUrl,
        retryRunner: opts?.vpChayRetryRunner
      });
      rateLimitRetryAction = retryRes.action;
    } catch {
      // Fault-isolated retry check
    }

    // Record lightweight guard heartbeat timestamp for `/vp-baocao` (`report_summary`)
    try {
      const statusPath = path.join(brandRoot, "campaigns", "runtime-status.json");
      let prevStatus: Record<string, unknown> = {};
      try {
        prevStatus = JSON.parse(await fs.readFile(statusPath, "utf8")) as Record<string, unknown>;
      } catch {
        prevStatus = {};
      }
      prevStatus.lastGuardRunAt = new Date().toISOString();
      await fs.mkdir(path.dirname(statusPath), { recursive: true });
      await fs.writeFile(statusPath, JSON.stringify(prevStatus, null, 2) + "\n", "utf8");
    } catch {
      // Non-fatal status recording
    }

    return {
      skippedOverlap: false,
      activeBrand,
      telegramPolled,
      adsChecked,
      capOrExpiryTriggered,
      autoPausedIds,
      rateLimitRetryAction
    };
  } finally {
    inFlightLightweightGuardRoots.delete(normalizedRoot);
  }
}

export async function startLightweightGuardDaemon(
  rootDir: string,
  intervalMs = DEFAULT_LIGHTWEIGHT_GUARD_INTERVAL_MS,
  signal?: AbortSignal
): Promise<void> {
  const safeInterval = Math.max(500, intervalMs);
  while (!signal?.aborted) {
    try {
      await runLightweightGuardOnce(rootDir);
    } catch {
      // Fault-isolated guard tick
    }
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, safeInterval);
      signal?.addEventListener(
        "abort",
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true }
      );
    });
  }
}

async function isProfileClaimedByAnotherBrand(
  rootDir: string,
  activeBrand: string,
  profileId: string
): Promise<boolean> {
  const brandsDir = path.resolve(rootDir, "workspace", "brands");
  const entries = await fs.readdir(brandsDir, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name === activeBrand) continue;
    try {
      const otherCfg = await readBrandConnections(rootDir, entry.name);
      if (otherCfg.browserProfileId && otherCfg.browserProfileId.trim() === profileId) {
        return true;
      }
    } catch {
      // Ignore uninitialized folder
    }
  }
  return false;
}

export async function runAutopilotCycleOnce(
  rootDir: string,
  opts?: AutopilotCycleOptions
): Promise<AutopilotCycleSummary> {
  const activeBrand = await getActiveBrand(rootDir);
  const { brandRoot } = getBrandPaths(rootDir, activeBrand);
  const [globalCfg, brandCfg] = await Promise.all([
    readGlobalConnections(rootDir),
    readBrandConnections(rootDir, activeBrand)
  ]);

  const telegram = new OptionalTelegramAdapter(globalCfg.telegram, {
    apiBaseUrl: opts?.telegramApiBaseUrl
  });
  await telegram.pollTelegramUpdatesOnce(brandRoot).catch(() => undefined);

  // Review Fix 4: When `llmProvider = "CLAUDE_CODE"`, daemon MUST NOT auto-write or auto-publish content
  // unless `daemonContentEnabled: true` is explicitly configured (default false), avoiding Max quota drain & duplicate posts!
  if (
    globalCfg.llmProvider === "CLAUDE_CODE" &&
    globalCfg.daemonContentEnabled !== true &&
    opts?.forceContentGeneration !== true
  ) {
    let adsEscalationsTriggered = 0;
    if (brandCfg.metaAdsReadOnly.adAccountId && brandCfg.metaAdsReadOnly.accessToken) {
      try {
        const liveAdsRes = await checkAndEnforceMetaAdsStatus(
          rootDir,
          activeBrand,
          { tcplOverride: opts?.tcplOverrideVnd },
          { telegramApiBaseUrl: opts?.telegramApiBaseUrl }
        );
        if (liveAdsRes.capOrExpiryTriggered) {
          adsEscalationsTriggered++;
        }
      } catch {
        // Fault-isolated
      }
    }
    return {
      activeBrand,
      draftId: "",
      draftStatus: "READY_FOR_BROWSER_PUBLISH",
      consumedOwnerCommands: 0,
      workflowExported: false,
      publishedPostUrl: null,
      adsEscalationsTriggered,
      skippedContentGeneration: true
    };
  }

  // 1. Read pending remote Owner commands (P1-6: DO NOT mark processed until cycle succeeds!)
  const inbox = await readOwnerInbox(brandRoot);
  const pendingCommandIds = new Set(
    inbox.ownerCommands.filter((c) => !c.processed).map((c) => c.id)
  );
  const ownerDirectives = inbox.ownerCommands
    .filter((c) => pendingCommandIds.has(c.id))
    .map((c) => c.text)
    .join(" | ");

  // 2. Load Brand Context + Verified Priors + Voice Profile + Trust Ladder
  const brandContext = BrandContextSchema.parse(
    JSON.parse(await fs.readFile(path.join(brandRoot, "dist", "brand_context.json"), "utf8"))
  );
  const [priorsText, voiceProfileMd, trustLadder, autonomyState] = await Promise.all([
    formatCompactPriorsForPrompt(brandRoot),
    loadVoiceProfilePromptBlock(brandRoot),
    readTrustLadder(brandRoot),
    readBrandAutonomy(brandRoot)
  ]);

  // 3. Call configured LLM provider (ClaudeCliProvider when CLAUDE_CODE, NineRouterClient when NINEROUTER)
  const router = buildWorkspaceLlmProvider(rootDir, globalCfg, { brandRoot });
  const directiveText = ownerDirectives || "Vận hành chu kỳ chuẩn 24/7";
  const pkg = await router.completeStructured({
    systemInstruction: [
      "Bạn là Tổng Quản CAO điều phối Agent 03 trong chế độ Tự Hành 24/7.",
      "Tuân thủ tuyệt đối bảng giá SSOT, Nghị định 38, không dùng 'Không phải X mà là Y', và áp dụng 70% quy luật thắng trong winning-priors.",
      voiceProfileMd
    ].join("\n"),
    userPrompt: JSON.stringify({
      brandName: brandContext.brandName,
      usp: brandContext.uspStatement,
      products: brandContext.products,
      bannedWords: brandContext.voiceAndVisuals.bannedWords,
      ownerDirectives: directiveText,
      winningPriors: priorsText
    }),
    outputSchema: GeneratedCyclePackageSchema
  });

  // 4. Independent Reviewer Pass (never trust writer self-grading!)
  const indRev = await evaluateIndependentReviewerScore(
    brandContext,
    {
      postCaption: pkg.postCaption,
      firstCommentFaq: pkg.firstCommentFaq,
      hookVariants: pkg.hookVariants
    },
    router
  );

  // 5. Save draft into Draft Queue BEFORE doing anything else (gate / workflow / browser / ads)!
  const nowIso = new Date().toISOString();
  const draftId = `draft-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
  let draft: DraftQueueItem = {
    draftId,
    brandSlug: activeBrand,
    agentId: "agent_03_content_matrix",
    directive: directiveText,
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
    boundTargetPageUrl: opts?.targetPageUrl ?? brandCfg.targetPageUrl
  };
  draft = await saveDraftToQueue(brandRoot, draft);

  // 6. Evaluate 3-Layer Autopilot Policy Gate using Independent Reviewer score & draftId
  const verdict = await evaluateAutopilotPublishGate(
    brandRoot,
    {
      draftId: draft.draftId,
      cellId: pkg.cellId,
      content: pkg.postCaption,
      firstCommentFaq: pkg.firstCommentFaq,
      crossReviewScore: indRev.independentScore
    },
    telegram
  );

  let workflowExported = false;
  let publishedPostUrl: string | null = null;

  draft.gatePassed = verdict.autoApproved;
  draft.gateFailureReasons = verdict.failureReasons;
  draft.status = verdict.autoApproved ? "READY_FOR_BROWSER_PUBLISH" : "BLOCKED_BY_GATE";
  draft = await saveDraftToQueue(brandRoot, draft);

  if (verdict.autoApproved && verdict.receipt) {
    // 7A. Export dual JSON + CSV 5-Hook batch for ALL1 WorkFlow
    const batchId = `auto-${Date.now()}`;
    await exportWorkflowBatch(brandRoot, {
      batchId,
      brandSlug: activeBrand,
      createdAt: new Date().toISOString(),
      items: [
        {
          scriptId: `sc-${Date.now()}`,
          cellId: pkg.cellId,
          funnelStage: "SEE",
          persuasionModel: "PAS",
          totalDurationSec: 35,
          hookVariants: pkg.hookVariants,
          bodyScenes: [
            {
              sceneIndex: 1,
              durationSec: 20,
              visualAction: pkg.bodyVisualAction,
              ttsLine: pkg.bodyTtsLine,
              onscreenText: pkg.bodyOnscreenText,
              assetHint: "auto-24x7"
            }
          ],
          ctaText: pkg.ctaText,
          firstCommentFaq: pkg.firstCommentFaq
        }
      ]
    });
    workflowExported = true;
    draft.workflowBatchId = batchId;
    draft = await saveDraftToQueue(brandRoot, draft);

    // 7B. Auto-publish ONLY when ALL 4 conditions hold:
    //   (1) executionMode === "AUTOPILOT_24X7"
    //   (2) autoPublishUnlocked = trustLadder.autoPublishUnlocked || autonomy.autoPublish.enabled
    //   (3) indRev.factCheckFlags.length === 0
    //   (4) Verified Chrome profile explicitly bound to THIS brand (never profiles[0]!)
    const effectiveAutoPublishUnlocked =
      trustLadder.autoPublishUnlocked === true ||
      autonomyState.autonomy.autoPublish.enabled === true;
    const canAttemptAutoPublish =
      globalCfg.executionMode === "AUTOPILOT_24X7" &&
      effectiveAutoPublishUnlocked &&
      indRev.factCheckFlags.length === 0;

    if (canAttemptAutoPublish) {
      const boundProfileId = (opts?.browserProfileId ?? brandCfg.browserProfileId).trim();
      const pageUrl = (
        opts?.targetPageUrl ??
        (brandCfg.targetPageUrl || brandContext.officialPages[0]?.targetUrl || "")
      ).trim();

      if (boundProfileId && pageUrl) {
        const claimedElsewhere = await isProfileClaimedByAnotherBrand(
          rootDir,
          activeBrand,
          boundProfileId
        );
        if (!claimedElsewhere) {
          const browser = new All1BrowserClient({
            endpointUrl: opts?.browserMcpUrl ?? globalCfg.all1Browser.endpointUrl,
            apiKey: opts?.browserApiKey ?? globalCfg.all1Browser.apiKey
          });
          const liveProfiles = await browser.listEligiblePageProfiles();
          const matchedBrandProfile = liveProfiles.find((p) => p.id === boundProfileId);

          if (matchedBrandProfile) {
            const pub = await publishWebDraftViaBrowser(rootDir, activeBrand, {
              draftId: draft.draftId,
              expectedContentHash: draft.contentHash,
              mediaPaths: opts?.mediaPaths,
              browserMcpUrlOverride: opts?.browserMcpUrl,
              browserApiKeyOverride: opts?.browserApiKey,
              browserProfileIdOverride: matchedBrandProfile.id,
              browserProfileNameOverride:
                brandCfg.browserProfileName || matchedBrandProfile.name,
              targetPageUrlOverride: pageUrl,
              telegramApiBaseUrlOverride: opts?.telegramApiBaseUrl,
              autopilotReceiptOverride: verdict.receipt
            });
            draft = pub.draft;
            if (pub.publishResult.status !== "HALTED_SECURITY_CHECKPOINT") {
              publishedPostUrl = pub.publishResult.postUrl;
            }
          }
        }
      }
    }
  }

  // 8. Check latest Meta Ads CSV drop (if present) and escalate ONLY >1.5x TCPL / dead ad breaches
  let adsEscalationsTriggered = 0;
  const latestCsvPath = path.join(brandRoot, "campaigns", "imports", "latest-meta-ads.csv");
  try {
    const csvRaw = await fs.readFile(latestCsvPath, "utf8");
    const diag = await diagnoseBrandMetaAdsFromCsv(brandRoot, csvRaw, {
      tcplOverride: opts?.tcplOverrideVnd
    });

    for (const dec of diag.decisions) {
      if (
        dec.action === "COST_KILL_NEW_CREATIVE" ||
        dec.action === "ABANDON_CONCEPT" ||
        dec.action === "HOLD_NO_REPLACEMENT_YET"
      ) {
        const cellTag = dec.cellId ?? dec.adId;
        const esc = await enqueueOwnerEscalation(brandRoot, {
          type: "LIVE_AD_BUDGET_OR_LOSS_BREACH",
          title: `Cảnh báo Ads [${cellTag}] cần Owner quyết (${dec.action})`,
          summary: dec.rationale,
          dedupeKey: `LIVE_AD_BUDGET_OR_LOSS_BREACH:${cellTag}:${dec.action}:${new Date().toISOString().slice(0, 10)}`
        });
        if (!esc.wasDeduplicated) {
          await telegram.notifyEscalationIfEnabled(esc);
          adsEscalationsTriggered++;
        }
      }
    }
  } catch {
    // No Meta Ads CSV dropped yet in campaigns/imports/
  }

  // 8B. If live Meta Ads credentials are configured on this brand, enforce totalCapVnd / endDate / COST_KILL automatically
  if (brandCfg.metaAdsReadOnly.adAccountId && brandCfg.metaAdsReadOnly.accessToken) {
    try {
      const liveAdsRes = await checkAndEnforceMetaAdsStatus(
        rootDir,
        activeBrand,
        { tcplOverride: opts?.tcplOverrideVnd },
        { telegramApiBaseUrl: opts?.telegramApiBaseUrl }
      );
      if (liveAdsRes.capOrExpiryTriggered) {
        adsEscalationsTriggered++;
      }
    } catch {
      // Fault-isolated if Meta API is unreachable during offline/CSV-only runs
    }
  }

  // 9. Commit pending Owner commands as processed ONLY AFTER cycle completed without throwing (P1-6)
  if (pendingCommandIds.size > 0) {
    const latestInbox = await readOwnerInbox(brandRoot);
    for (const cmd of latestInbox.ownerCommands) {
      if (pendingCommandIds.has(cmd.id)) {
        cmd.processed = true;
      }
    }
    await saveOwnerInbox(brandRoot, latestInbox);
  }

  return {
    activeBrand,
    draftId: draft.draftId,
    draftStatus: draft.status,
    consumedOwnerCommands: pendingCommandIds.size,
    workflowExported,
    publishedPostUrl,
    adsEscalationsTriggered
  };
}

export async function startAutopilotDaemon(
  rootDir: string,
  intervalMs: number,
  signal?: AbortSignal
): Promise<void> {
  while (!signal?.aborted) {
    try {
      await runAutopilotCycleOnce(rootDir);
    } catch {
      // Fault-isolated cycle (P1-6): never crash the long-running daemon on a transient network error
    }
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, intervalMs);
      signal?.addEventListener(
        "abort",
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true }
      );
    });
  }
}
