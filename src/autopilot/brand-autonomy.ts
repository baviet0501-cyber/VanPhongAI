import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { readTrustLadder, saveTrustLadder } from "./draft-queue-and-trust.js";

export const AutonomyGrantedViaSchema = z.enum([
  "SETUP",
  "OWNER_UI",
  "TELEGRAM_OWNER",
  "OWNER_CLAUDE"
]);
export type AutonomyGrantedVia = z.infer<typeof AutonomyGrantedViaSchema>;

export const AutoPublishPermissionSchema = z.object({
  enabled: z.boolean(),
  maxPostsPerDay: z.number().int().min(1).max(10).default(3)
});

export const AutoAdsPermissionSchema = z.object({
  enabled: z.boolean(),
  dailyCapVnd: z.number().optional(),
  totalCapVnd: z.number().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  maxActiveCampaigns: z.number().int().min(1).max(50).default(3)
});

export const AutonomyHistoryEntrySchema = z.object({
  at: z.string(),
  via: z.string(),
  change: z.string()
});

export const BrandAutonomySchema = z
  .object({
    autoPublish: AutoPublishPermissionSchema,
    autoAds: AutoAdsPermissionSchema,
    grantedAt: z.string(),
    grantedVia: AutonomyGrantedViaSchema,
    history: z.array(AutonomyHistoryEntrySchema)
  })
  .superRefine((val, ctx) => {
    if (val.autoAds.enabled) {
      if (
        typeof val.autoAds.dailyCapVnd !== "number" ||
        !Number.isFinite(val.autoAds.dailyCapVnd) ||
        val.autoAds.dailyCapVnd <= 0
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["autoAds", "dailyCapVnd"],
          message:
            "MISSING_DAILY_CAP: Khi autoAds.enabled=true bắt buộc nhập trần chi tiêu ngày dailyCapVnd > 0 (không có giá trị mặc định)."
        });
      }
      if (
        typeof val.autoAds.totalCapVnd !== "number" ||
        !Number.isFinite(val.autoAds.totalCapVnd) ||
        val.autoAds.totalCapVnd <= 0
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["autoAds", "totalCapVnd"],
          message:
            "MISSING_TOTAL_CAP: Khi autoAds.enabled=true bắt buộc nhập trần chi tiêu cả đợt totalCapVnd > 0 (không có giá trị mặc định)."
        });
      }
      if (!val.autoAds.startDate || !/^\d{4}-\d{2}-\d{2}$/.test(val.autoAds.startDate)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["autoAds", "startDate"],
          message:
            "MISSING_START_DATE: Khi autoAds.enabled=true bắt buộc nhập ngày bắt đầu startDate (YYYY-MM-DD)."
        });
      }
      if (!val.autoAds.endDate || !/^\d{4}-\d{2}-\d{2}$/.test(val.autoAds.endDate)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["autoAds", "endDate"],
          message:
            "MISSING_END_DATE: Khi autoAds.enabled=true bắt buộc nhập ngày kết thúc endDate (YYYY-MM-DD)."
        });
      }
      if (
        val.autoAds.startDate &&
        val.autoAds.endDate &&
        /^\d{4}-\d{2}-\d{2}$/.test(val.autoAds.startDate) &&
        /^\d{4}-\d{2}-\d{2}$/.test(val.autoAds.endDate) &&
        val.autoAds.endDate < val.autoAds.startDate
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["autoAds", "endDate"],
          message: "INVALID_DATE_RANGE: endDate phải lớn hơn hoặc bằng startDate."
        });
      }
      if (
        typeof val.autoAds.dailyCapVnd === "number" &&
        typeof val.autoAds.totalCapVnd === "number" &&
        val.autoAds.dailyCapVnd > val.autoAds.totalCapVnd
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["autoAds", "totalCapVnd"],
          message: "INVALID_CAP_RANGE: totalCapVnd phải lớn hơn hoặc bằng dailyCapVnd."
        });
      }
    }
  });

export type BrandAutonomy = z.infer<typeof BrandAutonomySchema>;

export const AutonomySubmitInputSchema = z.object({
  autoPublish: z
    .object({
      enabled: z.boolean(),
      maxPostsPerDay: z.number().int().min(1).max(10).optional()
    })
    .optional(),
  autoAds: z
    .object({
      enabled: z.boolean(),
      dailyCapVnd: z.number().optional(),
      totalCapVnd: z.number().optional(),
      startDate: z.string().optional(),
      endDate: z.string().optional(),
      maxActiveCampaigns: z.number().int().min(1).max(50).optional()
    })
    .optional()
});

export type AutonomySubmitInput = z.infer<typeof AutonomySubmitInputSchema>;

export type EmergencyAdsStopHook = (
  brandRoot: string,
  reason: string
) => Promise<{ pausedCampaignIds: string[]; pausedCount: number }>;

let registeredEmergencyAdsStopHook: EmergencyAdsStopHook | null = null;

export function registerEmergencyAdsStopHook(hook: EmergencyAdsStopHook | null): void {
  registeredEmergencyAdsStopHook = hook;
}

export function autonomyFilePath(brandRoot: string): string {
  return path.join(brandRoot, "autonomy.json");
}

export async function hasBrandAutonomyFile(brandRoot: string): Promise<boolean> {
  try {
    await fs.access(autonomyFilePath(brandRoot));
    return true;
  } catch {
    return false;
  }
}

export function buildDefaultLockedAutonomy(): BrandAutonomy {
  return {
    autoPublish: {
      enabled: false,
      maxPostsPerDay: 3
    },
    autoAds: {
      enabled: false,
      maxActiveCampaigns: 3
    },
    grantedAt: new Date(0).toISOString(),
    grantedVia: "SETUP",
    history: []
  };
}

export async function readBrandAutonomy(brandRoot: string): Promise<{
  exists: boolean;
  autonomy: BrandAutonomy;
}> {
  const filePath = autonomyFilePath(brandRoot);
  try {
    const raw = await fs.readFile(filePath, "utf8");
    const parsed = BrandAutonomySchema.parse(JSON.parse(raw));
    return { exists: true, autonomy: parsed };
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === "ENOENT") {
      return { exists: false, autonomy: buildDefaultLockedAutonomy() };
    }
    throw err;
  }
}

async function resetTrustLadderWhenAutoPublishDisabled(brandRoot: string): Promise<void> {
  const ladder = await readTrustLadder(brandRoot);
  if (ladder.consecutiveCleanApprovals > 0 || ladder.autoPublishUnlocked) {
    ladder.consecutiveCleanApprovals = 0;
    ladder.autoPublishUnlocked = false;
    await saveTrustLadder(brandRoot, ladder);
  }
}

/**
 * Owner-authorized update (ONLY callable from Setup Wizard, Session-Authenticated Web UI, or Verified Owner Telegram).
 * Records full audit trail in `autonomy.history`.
 * Disabling `autoPublish` via ANY path resets `trustLadder` streak to 0, identical to `/dung`.
 */
export async function updateAutonomyByOwner(
  brandRoot: string,
  via: AutonomyGrantedVia,
  rawInput: unknown,
  changeSummary?: string
): Promise<BrandAutonomy> {
  const input = AutonomySubmitInputSchema.parse(rawInput);
  const nowIso = new Date().toISOString();
  const prev = await readBrandAutonomy(brandRoot);

  const mergedAutoPublish = {
    enabled: input.autoPublish?.enabled ?? prev.autonomy.autoPublish.enabled,
    maxPostsPerDay: input.autoPublish?.maxPostsPerDay ?? prev.autonomy.autoPublish.maxPostsPerDay
  };

  const nextAdsEnabled = input.autoAds?.enabled ?? prev.autonomy.autoAds.enabled;
  const mergedAutoAds = {
    enabled: nextAdsEnabled,
    dailyCapVnd: input.autoAds?.dailyCapVnd ?? prev.autonomy.autoAds.dailyCapVnd,
    totalCapVnd: input.autoAds?.totalCapVnd ?? prev.autonomy.autoAds.totalCapVnd,
    startDate: input.autoAds?.startDate ?? prev.autonomy.autoAds.startDate,
    endDate: input.autoAds?.endDate ?? prev.autonomy.autoAds.endDate,
    maxActiveCampaigns:
      input.autoAds?.maxActiveCampaigns ?? prev.autonomy.autoAds.maxActiveCampaigns
  };

  const defaultDesc = `Cập nhật quyền (${via}): autoPublish=${mergedAutoPublish.enabled} (max=${mergedAutoPublish.maxPostsPerDay}/ngày), autoAds=${mergedAutoAds.enabled}${
    mergedAutoAds.enabled
      ? ` (dailyCap=${mergedAutoAds.dailyCapVnd}, totalCap=${mergedAutoAds.totalCapVnd}, end=${mergedAutoAds.endDate})`
      : ""
  }`;

  const candidate = BrandAutonomySchema.parse({
    autoPublish: mergedAutoPublish,
    autoAds: mergedAutoAds,
    grantedAt: nowIso,
    grantedVia: via,
    history: [
      ...prev.autonomy.history,
      {
        at: nowIso,
        via,
        change: changeSummary?.trim() || defaultDesc
      }
    ]
  });

  await fs.mkdir(brandRoot, { recursive: true });
  await fs.writeFile(autonomyFilePath(brandRoot), JSON.stringify(candidate, null, 2) + "\n", "utf8");

  if (input.autoPublish?.enabled === false || !candidate.autoPublish.enabled) {
    await resetTrustLadderWhenAutoPublishDisabled(brandRoot);
  }

  return candidate;
}

/**
 * Fallback local ledger pause when MetaAdsWriter hook isn't registered or offline,
 * ensuring `/dung` ALWAYS marks every system campaign/adset/ad PAUSED in `campaigns/ads-ledger.json`.
 */
async function fallbackPauseSystemAdsInLedger(
  brandRoot: string,
  reason: string
): Promise<{ pausedCampaignIds: string[]; pausedCount: number }> {
  const ledgerPath = path.join(brandRoot, "campaigns", "ads-ledger.json");
  try {
    const raw = JSON.parse(await fs.readFile(ledgerPath, "utf8")) as {
      entries?: Array<{
        campaignId: string;
        status: string;
        adSetStatus?: string;
        adStatus?: string;
        pausedAt?: string;
        pauseReason?: string;
      }>;
      updatedAt?: string;
    };
    const entries = Array.isArray(raw.entries) ? raw.entries : [];
    const pausedIds: string[] = [];
    const nowIso = new Date().toISOString();
    for (const entry of entries) {
      if (entry.status !== "PAUSED") {
        entry.status = "PAUSED";
        entry.adSetStatus = "PAUSED";
        entry.adStatus = "PAUSED";
        entry.pausedAt = nowIso;
        entry.pauseReason = reason;
        pausedIds.push(entry.campaignId);
      }
    }
    raw.updatedAt = nowIso;
    await fs.writeFile(ledgerPath, JSON.stringify(raw, null, 2) + "\n", "utf8");
    return { pausedCampaignIds: pausedIds, pausedCount: pausedIds.length };
  } catch {
    return { pausedCampaignIds: [], pausedCount: 0 };
  }
}

/**
 * Emergency Kill-Switch (`/dung` on Telegram or Red Stop Button on Web UI):
 * 1. Pauses ALL system-created Meta Ads campaigns/adsets/ads.
 * 2. Turns OFF both `autoPublish.enabled` and `autoAds.enabled` in `autonomy.json` (recording `history`).
 * 3. Resets `trustLadder` streak to 0 so `ladder.autoPublishUnlocked || autonomy.autoPublish.enabled` is strictly `false`.
 */
export async function executeEmergencyStopForBrand(
  brandRoot: string,
  via: "OWNER_UI" | "TELEGRAM_OWNER" | "OWNER_CLAUDE"
): Promise<{
  autonomy: BrandAutonomy;
  pausedCampaignIds: string[];
  pausedCount: number;
}> {
  const reason = `EMERGENCY_STOP_${via}`;
  const adsPauseRes = registeredEmergencyAdsStopHook
    ? await registeredEmergencyAdsStopHook(brandRoot, reason)
    : await fallbackPauseSystemAdsInLedger(brandRoot, reason);

  const nowIso = new Date().toISOString();
  const prev = await readBrandAutonomy(brandRoot);
  const nextAutonomy = BrandAutonomySchema.parse({
    autoPublish: {
      ...prev.autonomy.autoPublish,
      enabled: false
    },
    autoAds: {
      ...prev.autonomy.autoAds,
      enabled: false
    },
    grantedAt: nowIso,
    grantedVia: via,
    history: [
      ...prev.autonomy.history,
      {
        at: nowIso,
        via,
        change: `DỪNG KHẨN CẤP (/dung): Đã tắt ${adsPauseRes.pausedCount} chiến dịch Ads hệ thống và khóa cả autoPublish + autoAds.`
      }
    ]
  });

  await fs.mkdir(brandRoot, { recursive: true });
  await fs.writeFile(
    autonomyFilePath(brandRoot),
    JSON.stringify(nextAutonomy, null, 2) + "\n",
    "utf8"
  );

  const ladder = await readTrustLadder(brandRoot);
  if (ladder.consecutiveCleanApprovals > 0 || ladder.autoPublishUnlocked) {
    ladder.consecutiveCleanApprovals = 0;
    ladder.autoPublishUnlocked = false;
    await saveTrustLadder(brandRoot, ladder);
  }

  return {
    autonomy: nextAutonomy,
    pausedCampaignIds: adsPauseRes.pausedCampaignIds,
    pausedCount: adsPauseRes.pausedCount
  };
}

/**
 * MCP `autonomy_setup_submit`:
 * - Writes initial autonomy ONLY when `autonomy.json` does NOT exist yet (first-time setup).
 * - Once `autonomy.json` exists, MCP is ONLY allowed to TURN OFF permissions (`enabled: false`),
 *   NEVER to enable or raise any cap!
 */
export async function submitAutonomyViaMcp(
  brandRoot: string,
  rawInput: unknown
): Promise<{
  createdFirstTime: boolean;
  autonomy: BrandAutonomy;
}> {
  const input = AutonomySubmitInputSchema.parse(rawInput);
  const nowIso = new Date().toISOString();
  const exists = await hasBrandAutonomyFile(brandRoot);

  if (!exists) {
    const candidate = BrandAutonomySchema.parse({
      autoPublish: {
        enabled: input.autoPublish?.enabled ?? false,
        maxPostsPerDay: input.autoPublish?.maxPostsPerDay ?? 3
      },
      autoAds: {
        enabled: input.autoAds?.enabled ?? false,
        ...(input.autoAds?.dailyCapVnd !== undefined
          ? { dailyCapVnd: input.autoAds.dailyCapVnd }
          : {}),
        ...(input.autoAds?.totalCapVnd !== undefined
          ? { totalCapVnd: input.autoAds.totalCapVnd }
          : {}),
        ...(input.autoAds?.startDate !== undefined ? { startDate: input.autoAds.startDate } : {}),
        ...(input.autoAds?.endDate !== undefined ? { endDate: input.autoAds.endDate } : {}),
        maxActiveCampaigns: input.autoAds?.maxActiveCampaigns ?? 3
      },
      grantedAt: nowIso,
      grantedVia: "SETUP",
      history: [
        {
          at: nowIso,
          via: "SETUP",
          change: `Thiết lập lần đầu: autoPublish=${Boolean(input.autoPublish?.enabled)}, autoAds=${Boolean(input.autoAds?.enabled)}`
        }
      ]
    });

    await fs.mkdir(brandRoot, { recursive: true });
    await fs.writeFile(autonomyFilePath(brandRoot), JSON.stringify(candidate, null, 2) + "\n", "utf8");
    if (!candidate.autoPublish.enabled) {
      await resetTrustLadderWhenAutoPublishDisabled(brandRoot);
    }
    return { createdFirstTime: true, autonomy: candidate };
  }

  // `autonomy.json` ALREADY exists -> MCP can ONLY disable permissions, NEVER enable!
  if (input.autoPublish?.enabled === true || input.autoAds?.enabled === true) {
    throw new Error(
      "AUTONOMY_MCP_ENABLE_FORBIDDEN: File autonomy.json đã tồn tại — công cụ MCP chỉ được phép TẮT quyền tự động (enabled: false), tuyệt đối không được tự bật quyền. Chủ doanh nghiệp bật quyền qua giao diện Web Office hoặc lệnh Telegram."
    );
  }

  const { autonomy: current } = await readBrandAutonomy(brandRoot);
  const changes: string[] = [];

  if (input.autoPublish?.enabled === false) {
    if (current.autoPublish.enabled) {
      current.autoPublish.enabled = false;
      changes.push("autoPublish -> false");
    }
    await resetTrustLadderWhenAutoPublishDisabled(brandRoot);
  }
  if (input.autoAds?.enabled === false && current.autoAds.enabled) {
    current.autoAds.enabled = false;
    changes.push("autoAds -> false");
  }

  current.history.push({
    at: nowIso,
    via: "MCP_DISABLE",
    change: changes.length > 0 ? `Tắt quyền qua MCP: ${changes.join(", ")}` : "Xác nhận giữ trạng thái tắt qua MCP"
  });

  const validated = BrandAutonomySchema.parse(current);
  await fs.writeFile(autonomyFilePath(brandRoot), JSON.stringify(validated, null, 2) + "\n", "utf8");
  return { createdFirstTime: false, autonomy: validated };
}
