import fs from "node:fs/promises";
import path from "node:path";
import { parse } from "csv-parse/sync";
import { BrandContextSchema } from "../schemas/brand-context.schema.js";
import {
  evaluateAdAction,
  type AdDecision,
  type AdPerformanceRow
} from "../engines/ads-math.js";
import { recordPerformancePriors, type PriorDataOrigin } from "../brain/evolution.js";
import { RedLineSecurityError } from "./all1-browser-client.js";
import { sanitizeUntrustedAdExportText } from "../engines/ads-audit-evidence.js";

const CELL_ID_REGEX = /\b(MA-H[1-5]-[A-D])\b/i;

export function parseLocalizedNumber(raw: unknown): number {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : 0;
  if (typeof raw !== "string") return 0;
  const trimmed = raw.trim().replace(/[^\d.,-]/g, "");
  if (!trimmed) return 0;

  const hasDot = trimmed.includes(".");
  const hasComma = trimmed.includes(",");

  if (hasDot && hasComma) {
    const lastDot = trimmed.lastIndexOf(".");
    const lastComma = trimmed.lastIndexOf(",");
    if (lastComma > lastDot) {
      // Vietnamese format: 1.250.000,50
      return Number(trimmed.replace(/\./g, "").replace(",", ".")) || 0;
    }
    // English format: 1,250,000.50
    return Number(trimmed.replace(/,/g, "")) || 0;
  }

  if (hasComma) {
    if (/^\d{1,3}(,\d{3})+$/.test(trimmed)) {
      return Number(trimmed.replace(/,/g, "")) || 0;
    }
    return Number(trimmed.replace(",", ".")) || 0;
  }

  if (hasDot) {
    if (/^\d{1,3}(\.\d{3})+$/.test(trimmed)) {
      return Number(trimmed.replace(/\./g, "")) || 0;
    }
    return Number(trimmed) || 0;
  }

  return Number(trimmed) || 0;
}

function pickField(record: Record<string, string>, candidates: string[]): string {
  for (const key of Object.keys(record)) {
    const normalizedKey = key.replace(/^\uFEFF/, "").trim().toLowerCase();
    if (candidates.some((c) => normalizedKey.includes(c.toLowerCase()))) {
      return record[key] ?? "";
    }
  }
  return "";
}

export function parseMetaAdsCsv(
  csvContent: string,
  defaults?: { dailySetBudget?: number; activeAdsInSet?: number }
): AdPerformanceRow[] {
  const cleanCsv = csvContent.replace(/^\uFEFF/, "");
  const records = parse(cleanCsv, {
    columns: true,
    skip_empty_lines: true,
    trim: true
  }) as Array<Record<string, string>>;

  return records.map((rec, index) => {
    const rawAdName = pickField(rec, ["tên quảng cáo", "ad name", "ad_name"]) || `ad-${index + 1}`;
    const adName = sanitizeUntrustedAdExportText(rawAdName);
    const cellMatch = CELL_ID_REGEX.exec(adName);
    const spend = parseLocalizedNumber(
      pickField(rec, ["số tiền đã chi tiêu", "amount spent", "spend"])
    );
    const impressions = parseLocalizedNumber(
      pickField(rec, ["lượt hiển thị", "impressions"])
    );
    const outboundClicks = parseLocalizedNumber(
      pickField(rec, ["nhấp liên kết ra bên ngoài", "outbound clicks", "link clicks"])
    );
    const video3sViews = parseLocalizedNumber(
      pickField(rec, ["phát video trong tối thiểu 3 giây", "3-second video", "video_3s"])
    );
    const leads = parseLocalizedNumber(pickField(rec, ["kết quả", "results", "leads"]));
    const qualifiedRaw = pickField(rec, ["đạt chuẩn", "qualified"]);
    const qualifiedLeads = qualifiedRaw ? parseLocalizedNumber(qualifiedRaw) : leads;
    const frequency = parseLocalizedNumber(pickField(rec, ["tần suất", "frequency"])) || 1;
    const daysRunning = parseLocalizedNumber(pickField(rec, ["số ngày chạy", "days"])) || 7;

    return {
      adId: `csv-ad-${index + 1}`,
      adName,
      cellId: cellMatch?.[1]?.toUpperCase() ?? null,
      daysRunning,
      spend,
      dailySetBudget: defaults?.dailySetBudget ?? 400_000,
      activeAdsInSet: defaults?.activeAdsInSet ?? Math.max(1, records.length),
      impressions,
      outboundClicks,
      video3sViews,
      leads,
      qualifiedLeads,
      recent7dQualifiedLeads: qualifiedLeads > 0 ? Math.max(1, Math.ceil(qualifiedLeads / 2)) : 0,
      frequency
    };
  });
}

export async function diagnoseBrandMetaAdsFromCsv(
  brandRoot: string,
  csvContent: string,
  opts?: {
    tcplOverride?: number;
    dailySetBudget?: number;
    activeAdsInSet?: number;
    hasReadyReplacement?: boolean;
    dataOrigin?: PriorDataOrigin;
  }
): Promise<{
  diagnosticsPath: string;
  tcplUsed: number;
  decisions: AdDecision[];
}> {
  const contextPath = path.join(brandRoot, "dist", "brand_context.json");
  const brandContext = BrandContextSchema.parse(
    JSON.parse(await fs.readFile(contextPath, "utf8"))
  );

  const mainProduct = brandContext.products[0]!;
  const defaultTcpl = Math.max(20_000, Math.round(mainProduct.expectedGrossMarginVnd * 0.5));
  const tcplUsed = opts?.tcplOverride ?? defaultTcpl;
  const dataOrigin: PriorDataOrigin = opts?.dataOrigin ?? "CSV_IMPORT";

  const rows = parseMetaAdsCsv(csvContent, {
    dailySetBudget: opts?.dailySetBudget,
    activeAdsInSet: opts?.activeAdsInSet
  });

  const decisions = rows.map((row) =>
    evaluateAdAction(row, tcplUsed, opts?.hasReadyReplacement ?? true)
  );

  const diagnosticsPayload = {
    brandSlug: brandContext.brandSlug,
    analyzedAt: new Date().toISOString(),
    dataOrigin,
    tcplUsed,
    decisions
  };

  const diagnosticsPath = path.join(brandRoot, "campaigns", "ad_diagnostics.json");
  await fs.mkdir(path.dirname(diagnosticsPath), { recursive: true });
  await fs.writeFile(diagnosticsPath, JSON.stringify(diagnosticsPayload, null, 2), "utf8");

  // Feed outcomes with valid MA-H cell IDs into Loop 1 ONLY if dataOrigin is real (DEMO/ESTIMATED blocked in evolution.ts)
  const outcomesForPriors = rows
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
    await recordPerformancePriors(brandRoot, outcomesForPriors, { dataOrigin });
  }

  return {
    diagnosticsPath,
    tcplUsed,
    decisions
  };
}

export async function fetchMetaAdsInsightsReadOnly(cfg: {
  adAccountId: string;
  accessToken: string;
  datePreset?: string;
  apiVersion?: string;
}): Promise<unknown> {
  const cleanAccount = cfg.adAccountId.startsWith("act_")
    ? cfg.adAccountId
    : `act_${cfg.adAccountId}`;
  const preset = cfg.datePreset ?? "last_14d";
  const apiVersion = (cfg.apiVersion ?? process.env.META_MARKETING_API_VERSION ?? "v25.0").trim();
  const fields =
    "ad_id,ad_name,spend,impressions,outbound_clicks,video_p25_watched_actions,actions,frequency";
  const url = `https://graph.facebook.com/${encodeURIComponent(
    apiVersion
  )}/${encodeURIComponent(
    cleanAccount
  )}/insights?level=ad&date_preset=${encodeURIComponent(preset)}&fields=${encodeURIComponent(
    fields
  )}`;

  const res = await fetch(url, {
    method: "GET",
    headers: { Authorization: `Bearer ${cfg.accessToken}` }
  });
  if (!res.ok) {
    const rawErr = (await res.text()).split(cfg.accessToken).join("[REDACTED_META_TOKEN]");
    throw new Error(`Meta Marketing API Read-Only query failed (${res.status}): ${rawErr}`);
  }
  return res.json();
}

export interface DraftCampaignInput {
  campaignName: string;
  dailyBudgetVnd: number;
  existingPostId: string;
  requestedStatus?: string;
}

export interface MetaPausedDraftPayload {
  campaign: { name: string; objective: string; status: "PAUSED" };
  adSet: { name: string; daily_budget: number; status: "PAUSED" };
  ad: { name: string; object_story_id: string; status: "PAUSED" };
}

/**
 * Hard-locked PAUSED draft builder: guarantees zero accidental live spend on test/client ad accounts.
 */
export function buildPausedCampaignDraftPayload(
  input: DraftCampaignInput
): MetaPausedDraftPayload {
  if (input.requestedStatus !== undefined && input.requestedStatus !== "PAUSED") {
    throw new RedLineSecurityError(
      `RED_LINE_VIOLATION: Cấm tạo chiến dịch ở trạng thái "${input.requestedStatus}". AI chỉ được phép tạo bản nháp status="PAUSED" (tốn 0đ) chờ người thật bật tay.`
    );
  }

  return {
    campaign: {
      name: `[DRAFT] ${input.campaignName}`,
      objective: "OUTCOME_ENGAGEMENT",
      status: "PAUSED"
    },
    adSet: {
      name: `[DRAFT-SET] ${input.campaignName}`,
      daily_budget: Math.round(input.dailyBudgetVnd),
      status: "PAUSED"
    },
    ad: {
      name: `[DRAFT-AD] ${input.campaignName}`,
      object_story_id: input.existingPostId,
      status: "PAUSED"
    }
  };
}
