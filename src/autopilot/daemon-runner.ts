import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { BrandIsolationError, getActiveBrand, getBrandPaths } from "../brain/vault.js";
import { BrandContextSchema } from "../schemas/brand-context.schema.js";
import { HookVariantSchema } from "../schemas/workflow-and-chat.schema.js";
import { readAutopilotConfig } from "../cli/setup-wizard.js";
import {
  enqueueOwnerEscalation,
  readOwnerInbox,
  saveOwnerInbox
} from "./owner-inbox.js";
import { OptionalTelegramAdapter } from "./telegram-adapter.js";
import { NineRouterClient } from "./llm-9router-client.js";
import { evaluateAutopilotPublishGate } from "./autopilot-gate.js";
import { exportWorkflowBatch } from "../bridges/workflow-bridge.js";
import { All1BrowserClient } from "../bridges/all1-browser-client.js";
import { diagnoseBrandMetaAdsFromCsv } from "../bridges/meta-ads-connector.js";
import { formatCompactPriorsForPrompt } from "../brain/evolution.js";
import { readBrandConnections } from "../office-server/connections-manager.js";

const GeneratedCyclePackageSchema = z.object({
  cellId: z.string().regex(/^MA-H[1-5]-[A-D]$/),
  postCaption: z.string().min(1),
  firstCommentFaq: z.string().min(1),
  crossReviewScore: z.number().min(0).max(10),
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
}

export interface AutopilotCycleSummary {
  activeBrand: string;
  consumedOwnerCommands: number;
  workflowExported: boolean;
  publishedPostUrl: string | null;
  adsEscalationsTriggered: number;
}

export async function runAutopilotCycleOnce(
  rootDir: string,
  opts?: AutopilotCycleOptions
): Promise<AutopilotCycleSummary> {
  const activeBrand = await getActiveBrand(rootDir);
  const { brandRoot } = getBrandPaths(rootDir, activeBrand);
  const cfg = await readAutopilotConfig(rootDir);

  const telegram = new OptionalTelegramAdapter(cfg.telegram, {
    apiBaseUrl: opts?.telegramApiBaseUrl
  });
  await telegram.pollTelegramUpdatesOnce(brandRoot).catch(() => undefined);

  // 1. Read pending remote Owner commands (P1-6: DO NOT mark processed until cycle succeeds!)
  const inbox = await readOwnerInbox(brandRoot);
  const pendingCommandIds = new Set(
    inbox.ownerCommands.filter((c) => !c.processed).map((c) => c.id)
  );
  const ownerDirectives = inbox.ownerCommands
    .filter((c) => pendingCommandIds.has(c.id))
    .map((c) => c.text)
    .join(" | ");

  // 2. Load Brand Context + Bounded Verified Priors (70/30 rule, P0-1)
  const brandContext = BrandContextSchema.parse(
    JSON.parse(await fs.readFile(path.join(brandRoot, "dist", "brand_context.json"), "utf8"))
  );
  const brandCfg = await readBrandConnections(rootDir, activeBrand);
  const priorsText = await formatCompactPriorsForPrompt(brandRoot);

  // 3. Call 9Router to synthesize next content & 5-hook video package
  const router = new NineRouterClient(cfg.nineRouter);
  const pkg = await router.completeStructured({
    systemInstruction:
      "Bạn là Tổng Quản CAO điều phối Agent 03 trong chế độ Tự Hành 24/7. Tuân thủ tuyệt đối bảng giá SSOT, Nghị định 38, không dùng 'Không phải X mà là Y', và áp dụng 70% quy luật thắng trong winning-priors.",
    userPrompt: JSON.stringify({
      brandName: brandContext.brandName,
      usp: brandContext.uspStatement,
      products: brandContext.products,
      bannedWords: brandContext.voiceAndVisuals.bannedWords,
      ownerDirectives: ownerDirectives || "Vận hành chu kỳ chuẩn 24/7",
      winningPriors: priorsText
    }),
    outputSchema: GeneratedCyclePackageSchema
  });

  // 4. Evaluate 3-Layer Autopilot Policy Gate
  const verdict = await evaluateAutopilotPublishGate(
    brandRoot,
    {
      cellId: pkg.cellId,
      content: pkg.postCaption,
      firstCommentFaq: pkg.firstCommentFaq,
      crossReviewScore: pkg.crossReviewScore
    },
    telegram
  );

  let workflowExported = false;
  let publishedPostUrl: string | null = null;

  if (verdict.autoApproved && verdict.receipt) {
    // 5A. Auto-export dual JSON + CSV 5-Hook batch for ALL1 WorkFlow
    await exportWorkflowBatch(brandRoot, {
      batchId: `auto-${Date.now()}`,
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

    // 5B. Auto-publish to official Fanpage strictly via Brand-Isolated Chrome Profile (P0-3: NEVER blindly use profiles[0] across brands!)
    const pageUrl =
      opts?.targetPageUrl ??
      (brandCfg.targetPageUrl || brandContext.officialPages[0]?.targetUrl);
    if (pageUrl) {
      const browser = new All1BrowserClient({
        endpointUrl: opts?.browserMcpUrl,
        apiKey: opts?.browserApiKey
      });
      const profiles = await browser.listEligiblePageProfiles();
      const boundProfileId = (opts?.browserProfileId ?? brandCfg.browserProfileId).trim();

      let chosenProfile = boundProfileId
        ? profiles.find((p) => p.id === boundProfileId)
        : undefined;

      if (!boundProfileId) {
        const brandsDir = path.resolve(rootDir, "workspace", "brands");
        const dirEntries = await fs.readdir(brandsDir, { withFileTypes: true }).catch(() => []);
        const brandFoldersCount = dirEntries.filter((d) => d.isDirectory()).length;
        if (brandFoldersCount > 1 || profiles.length > 1) {
          throw new BrandIsolationError(
            `BRAND_PROFILE_ISOLATION_LOCK: Thương hiệu "${activeBrand}" chưa khóa riêng browserProfileId trong khi máy có nhiều Brand hoặc nhiều cửa sổ Chrome đang mở. Từ chối lấy đại profiles[0] để chống đăng nhầm Fanpage.`
          );
        }
        if (opts?.targetPageUrl && profiles.length === 1) {
          chosenProfile = profiles[0];
        }
      }

      if (chosenProfile) {
        const pubRes = await browser.publishApprovedPagePost(brandRoot, {
          autopilotGateReceipt: verdict.receipt,
          profileId: chosenProfile.id,
          targetUrl: pageUrl,
          cellId: pkg.cellId,
          content: pkg.postCaption,
          imagePaths: opts?.mediaPaths ?? [],
          firstCommentFaq: pkg.firstCommentFaq
        });

        if (pubRes.status === "HALTED_SECURITY_CHECKPOINT") {
          const esc = await enqueueOwnerEscalation(brandRoot, {
            type: "BROWSER_SECURITY_CHECKPOINT",
            title: `Hồ sơ ${chosenProfile.name} gặp cổng bảo mật khi đăng tự động`,
            summary: pubRes.haltReason ?? "Cần mở All1 Browser kiểm tra trực tiếp."
          });
          await telegram.notifyEscalationIfEnabled(esc);
        } else {
          publishedPostUrl = pubRes.postUrl;
        }
      }
    }
  }

  // 6. Check latest Meta Ads CSV drop (if present) and escalate ONLY >1.5x TCPL / dead ad breaches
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

  // 7. Commit pending Owner commands as processed ONLY AFTER cycle completed without throwing (P1-6)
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
