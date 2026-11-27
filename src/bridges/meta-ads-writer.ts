import fs from "node:fs/promises";
import path from "node:path";
import { BrandContextSchema } from "../schemas/brand-context.schema.js";
import { evaluateAdAction, type AdDecision, type AdPerformanceRow } from "../engines/ads-math.js";
import { sanitizeUntrustedAdExportText } from "../engines/ads-audit-evidence.js";
import { recordPerformancePriors, type PriorDataOrigin } from "../brain/evolution.js";
import { getDraftByIdOrLatest } from "../autopilot/draft-queue-and-trust.js";
import {
  readBrandAutonomy,
  registerEmergencyAdsStopHook
} from "../autopilot/brand-autonomy.js";
import { enqueueOwnerEscalation } from "../autopilot/owner-inbox.js";
import { OptionalTelegramAdapter } from "../autopilot/telegram-adapter.js";
import {
  normalizePublishTargetType,
  readBrandConnections,
  readGlobalConnections
} from "../office-server/connections-manager.js";
import { parseLocalizedNumber } from "./meta-ads-connector.js";

/**
 * Meta Marketing API official currency subunit offsets (ISO-4217 / Meta Ads API).
 * Zero-decimal currencies (VND, JPY, KRW, etc.) have offset = 1.
 * Two-decimal currencies (USD, EUR, SGD, etc.) have offset = 100.
 * Three-decimal currencies have offset = 1000.
 * Unknown currencies are rejected — NEVER guessed.
 */
export const META_CURRENCY_SUBUNIT_OFFSETS: Record<string, number> = {
  // Zero-decimal currencies on Meta Ads API
  VND: 1,
  JPY: 1,
  KRW: 1,
  CLP: 1,
  PYG: 1,
  ISK: 1,
  HUF: 1,
  TWD: 1,
  IDR: 1,
  UGX: 1,
  RWF: 1,
  XAF: 1,
  XOF: 1,
  // Two-decimal currencies on Meta Ads API
  USD: 100,
  EUR: 100,
  GBP: 100,
  SGD: 100,
  AUD: 100,
  CAD: 100,
  THB: 100,
  MYR: 100,
  PHP: 100,
  INR: 100,
  HKD: 100,
  CNY: 100,
  NZD: 100,
  CHF: 100,
  BRL: 100,
  MXN: 100,
  AED: 100,
  SAR: 100,
  // Three-decimal currencies
  BHD: 1000,
  JOD: 1000,
  KWD: 1000,
  OMR: 1000,
  TND: 1000
};

export function convertCurrencyToMetaSubunits(amountMajor: number, currencyCode: string): number {
  const norm = currencyCode.trim().toUpperCase();
  const offset = META_CURRENCY_SUBUNIT_OFFSETS[norm];
  if (!offset) {
    throw new Error(
      `UNSUPPORTED_AD_ACCOUNT_CURRENCY: Không nhận diện được đơn vị tiền tệ "${currencyCode}" của tài khoản quảng cáo Meta (từ chối đoán tỷ lệ quy đổi).`
    );
  }
  return Math.round(amountMajor * offset);
}

export function redactMetaSecrets(raw: string, secrets: Array<string | undefined>): string {
  let out = raw;
  for (const s of secrets) {
    const clean = (s ?? "").trim();
    if (clean.length >= 6) {
      out = out.split(clean).join("[REDACTED_META_TOKEN]");
    }
  }
  // Also scrub any stray access_token=... query parameter or EAA... bearer token
  out = out.replace(/access_token=[^&\s"']+/gi, "access_token=[REDACTED_META_TOKEN]");
  out = out.replace(/\bEAA[A-Za-z0-9]{12,}\b/g, "[REDACTED_META_TOKEN]");
  return out;
}

export interface AdsLedgerEntry {
  draftId: string;
  cellId: string;
  postUrl: string;
  objectStoryId: string;
  campaignId: string;
  adSetId: string;
  adCreativeId: string;
  adId: string;
  currency: string;
  dailyBudgetVnd: number;
  durationDays: number;
  allocatedCapVnd: number;
  spendCapSubunits: number;
  endTimeIso: string;
  status: "ACTIVE" | "PAUSED";
  adSetStatus: "ACTIVE" | "PAUSED";
  adStatus: "ACTIVE" | "PAUSED";
  actualSpendVnd: number;
  createdAt: string;
  pausedAt?: string;
  pauseReason?: string;
}

export interface AdsLedgerFile {
  brandSlug: string;
  updatedAt: string;
  entries: AdsLedgerEntry[];
}

export interface MetaAdsWriterOptions {
  fetchFn?: typeof fetch;
  graphBaseUrl?: string;
  nowDateFn?: () => Date;
  telegramApiBaseUrl?: string;
  minCampaignSpendCapVnd?: number;
}

let defaultMetaWriterOptionsForTests: MetaAdsWriterOptions | undefined;

export function setDefaultMetaAdsWriterOptionsForTests(opts?: MetaAdsWriterOptions): void {
  defaultMetaWriterOptionsForTests = opts;
}

function adsLedgerPath(brandRoot: string): string {
  return path.join(brandRoot, "campaigns", "ads-ledger.json");
}

export async function readAdsLedger(brandRoot: string): Promise<AdsLedgerFile> {
  const brandSlug = path.basename(brandRoot);
  try {
    const raw = JSON.parse(await fs.readFile(adsLedgerPath(brandRoot), "utf8")) as Partial<AdsLedgerFile>;
    return {
      brandSlug: raw.brandSlug ?? brandSlug,
      updatedAt: raw.updatedAt ?? new Date().toISOString(),
      entries: Array.isArray(raw.entries) ? (raw.entries as AdsLedgerEntry[]) : []
    };
  } catch {
    return {
      brandSlug,
      updatedAt: new Date().toISOString(),
      entries: []
    };
  }
}

export async function saveAdsLedger(brandRoot: string, ledger: AdsLedgerFile): Promise<void> {
  const filePath = adsLedgerPath(brandRoot);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  ledger.updatedAt = new Date().toISOString();
  await fs.writeFile(filePath, JSON.stringify(ledger, null, 2) + "\n", "utf8");
}

function normalizeAdAccountId(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error("MISSING_AD_ACCOUNT_ID: Chưa cấu hình adAccountId cho thương hiệu này.");
  }
  return trimmed.startsWith("act_") ? trimmed : `act_${trimmed}`;
}

function normalizeApiVersion(rawVersion: string, fallback: string): string {
  const v = (rawVersion || fallback).trim();
  if (!/^v\d+\.\d+$/.test(v)) {
    throw new Error(
      `INVALID_META_API_VERSION: Phiên bản Meta API "${v}" không hợp lệ (định dạng chuẩn ví dụ: v25.0).`
    );
  }
  return v;
}

async function callMetaJson<T>(params: {
  url: string;
  method: "GET" | "POST";
  accessToken: string;
  body?: Record<string, unknown>;
  fetchFn: typeof fetch;
}): Promise<T> {
  let res: Response;
  try {
    res = await params.fetchFn(params.url, {
      method: params.method,
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        "Content-Type": "application/json"
      },
      ...(params.body ? { body: JSON.stringify(params.body) } : {})
    });
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    throw new Error(
      `META_NETWORK_ERROR: ${redactMetaSecrets(rawMsg, [params.accessToken])}`
    );
  }

  const rawText = await res.text();
  const safeText = redactMetaSecrets(rawText, [params.accessToken]);
  if (!res.ok) {
    throw new Error(`META_API_HTTP_${res.status}: ${safeText.slice(0, 400)}`);
  }

  try {
    return JSON.parse(rawText) as T;
  } catch {
    throw new Error(`META_INVALID_JSON: ${safeText.slice(0, 240)}`);
  }
}

/**
 * Resolves `<pageId>_<postId>` (`object_story_id`) WITHOUT guessing:
 * 1. If `postUrl` already embeds an explicit `<digits>_<digits>` story identifier, uses it.
 * 2. Else extracts numeric `postId` from `postUrl` (`/posts/<digits>`, `/videos/<digits>`, `/reel/<digits>`, `story_fbid=<digits>`)
 *    and combines with numeric `pageId` (either from `brandConnections.pageId` or looked up via Graph API `metaGraphApiVersion` on the page handle).
 * 3. Verifies or resolves via Graph API `metaGraphApiVersion` if needed; throws `CANNOT_RESOLVE_OBJECT_STORY_ID` if ambiguous/missing!
 */
export async function resolveObjectStoryIdForPost(params: {
  postUrl: string;
  configuredPageId?: string;
  targetPageUrl?: string;
  accessToken: string;
  graphApiVersion: string;
  graphBaseUrl: string;
  fetchFn: typeof fetch;
}): Promise<string> {
  const urlStr = params.postUrl.trim();
  const directComposite = /\b(\d{5,}_\d{5,})\b/.exec(urlStr);
  if (directComposite?.[1]) {
    return directComposite[1];
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(urlStr);
  } catch {
    throw new Error(
      `CANNOT_RESOLVE_OBJECT_STORY_ID: postUrl "${urlStr}" không phải URL hợp lệ để xác định object_story_id.`
    );
  }

  const storyFbid = parsedUrl.searchParams.get("story_fbid");
  const queryPageId = parsedUrl.searchParams.get("id");
  if (storyFbid && /^\d+$/.test(storyFbid) && queryPageId && /^\d+$/.test(queryPageId)) {
    return `${queryPageId}_${storyFbid}`;
  }

  const numericPostMatch =
    /\/(?:posts|videos|reel|reels)\/(\d{3,})(?:[/?#]|$)/i.exec(parsedUrl.pathname) ??
    (storyFbid && /^\d+$/.test(storyFbid) ? [storyFbid, storyFbid] : null);
  const postId = numericPostMatch?.[1] ?? "";

  let pageId = (params.configuredPageId ?? "").trim();
  if (pageId && !/^\d+$/.test(pageId)) {
    pageId = "";
  }

  // If pageId is not numeric in config, look up numeric Page ID via Graph API (`metaGraphApiVersion`) from page handle — NEVER guess!
  if (!pageId) {
    const pageHandleMatch = /^\/([^/?#]+)\/(?:posts|videos|reel|reels)\//i.exec(parsedUrl.pathname);
    const candidateHandle = pageHandleMatch?.[1] ?? "";
    if (candidateHandle && candidateHandle.toLowerCase() !== "permalink.php") {
      const pageLookupUrl = `${params.graphBaseUrl}/${params.graphApiVersion}/${encodeURIComponent(
        candidateHandle
      )}?fields=id`;
      const pageInfo = await callMetaJson<{ id?: string }>({
        url: pageLookupUrl,
        method: "GET",
        accessToken: params.accessToken,
        fetchFn: params.fetchFn
      });
      if (pageInfo.id && /^\d+$/.test(pageInfo.id)) {
        pageId = pageInfo.id;
      }
    }
  }

  if (!pageId || !postId) {
    throw new Error(
      `CANNOT_RESOLVE_OBJECT_STORY_ID: Không xác định được <pageId>_<postId> chính xác từ postUrl="${urlStr}" (tuyệt đối không đoán mò). Hãy kiểm tra cấu hình pageId hoặc định dạng link bài đăng.`
    );
  }

  return `${pageId}_${postId}`;
}

export async function verifyMetaGraphApiVersionLive(params: {
  accessToken: string;
  apiVersion: string;
  graphBaseUrl?: string;
  fetchFn?: typeof fetch;
}): Promise<{ id: string; apiVersion: string }> {
  const version = normalizeApiVersion(params.apiVersion, "v25.0");
  const baseUrl = (params.graphBaseUrl ?? "https://graph.facebook.com").replace(/\/+$/, "");
  const fetchFn = params.fetchFn ?? fetch;
  const data = await callMetaJson<{ id?: string }>({
    url: `${baseUrl}/${version}/me?fields=id`,
    method: "GET",
    accessToken: params.accessToken,
    fetchFn
  });
  if (!data.id) {
    throw new Error(`META_LIVE_CHECK_INVALID_RESPONSE: Phiên bản ${version} không trả về id hợp lệ.`);
  }
  return { id: data.id, apiVersion: version };
}

/**
 * Launches a Meta Ads Campaign + AdSet + AdCreative + Ad for a published Fanpage post,
 * strictly enforcing `autonomy.json`, `spend_cap`, `end_time`, currency subunit offsets,
 * idempotency per `draftId`, and the 3 hard budget/campaign caps.
 */
export async function launchMetaAdsForPublishedPost(
  rootDir: string,
  brandSlug: string,
  input: {
    draftId: string;
    dailyBudgetVnd: number;
    durationDays: number;
    objective?: string;
  },
  opts?: MetaAdsWriterOptions
) {
  const effectiveOpts = { ...defaultMetaWriterOptionsForTests, ...opts };
  const fetchFn = effectiveOpts.fetchFn ?? fetch;
  const graphBaseUrl = (effectiveOpts.graphBaseUrl ?? "https://graph.facebook.com").replace(
    /\/+$/,
    ""
  );
  const now = (effectiveOpts.nowDateFn ?? (() => new Date()))();
  const todayYmd = now.toISOString().slice(0, 10);

  const brandRoot = path.resolve(rootDir, "workspace", "brands", brandSlug);
  const [globalCfg, brandCfg, autonomyState, draft, ledger] = await Promise.all([
    readGlobalConnections(rootDir),
    readBrandConnections(rootDir, brandSlug),
    readBrandAutonomy(brandRoot),
    getDraftByIdOrLatest(brandRoot, input.draftId),
    readAdsLedger(brandRoot)
  ]);

  const effectiveTargetType = normalizePublishTargetType(brandCfg.targetType);
  if (effectiveTargetType !== "page") {
    return {
      status: "ADS_SKIPPED_NOT_A_PAGE" as const,
      code: "ADS_SKIPPED_NOT_A_PAGE" as const,
      skipped: true,
      targetType: effectiveTargetType,
      draftId: input.draftId,
      reason: `ADS_SKIPPED_NOT_A_PAGE: Trang đích của thương hiệu đang đặt là "${effectiveTargetType}" (không phải Fanpage). Meta không hỗ trợ chạy quảng cáo cho bài đăng trang cá nhân / nhóm nên bỏ qua tạo chiến dịch.`
    };
  }

  if (!draft) {
    throw new Error(`DRAFT_NOT_FOUND: Không tìm thấy bản nháp "${input.draftId}".`);
  }
  if (draft.status !== "PUBLISHED_ON_BROWSER" || !draft.postUrl?.trim()) {
    throw new Error(
      `DRAFT_NOT_PUBLISHED_ON_BROWSER: Bản nháp "${input.draftId}" chưa có trạng thái PUBLISHED_ON_BROWSER kèm postUrl thật (status hiện tại: ${draft.status}).`
    );
  }

  // Idempotency rule: Each `draftId` may ONLY launch Ads ONCE!
  if (ledger.entries.some((e) => e.draftId === input.draftId)) {
    throw new Error(
      `DUPLICATE_ADS_LAUNCH_FOR_DRAFT: Bản nháp "${input.draftId}" đã từng được khởi tạo chiến dịch quảng cáo trước đó.`
    );
  }

  if (!Number.isFinite(input.dailyBudgetVnd) || input.dailyBudgetVnd <= 0) {
    throw new Error("INVALID_DAILY_BUDGET: dailyBudgetVnd phải > 0.");
  }
  if (!Number.isInteger(input.durationDays) || input.durationDays < 1) {
    throw new Error("INVALID_DURATION_DAYS: durationDays phải >= 1.");
  }

  const autoAds = autonomyState.autonomy.autoAds;
  const targetStatus: "ACTIVE" | "PAUSED" =
    autonomyState.exists && autoAds.enabled ? "ACTIVE" : "PAUSED";

  // Align `end_time = min(autoAds.endDate, today + durationDays - 1)` BEFORE computing projected spend & spend_cap!
  const todayUtcMs = Date.parse(`${todayYmd}T00:00:00.000Z`);
  const durationEndYmd = new Date(todayUtcMs + (input.durationDays - 1) * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const configuredEndDate = autoAds.endDate?.trim() || "";
  if (configuredEndDate && configuredEndDate < todayYmd) {
    throw new Error(
      `ADS_END_DATE_EXPIRED: Ngày kết thúc "${configuredEndDate}" đã qua so với hôm nay (${todayYmd}).`
    );
  }
  const effectiveEndDateYmd =
    configuredEndDate && configuredEndDate < durationEndYmd ? configuredEndDate : durationEndYmd;
  const daysUntilEndTime = Math.max(
    1,
    Math.floor((Date.parse(`${effectiveEndDateYmd}T00:00:00.000Z`) - todayUtcMs) / 86_400_000) + 1
  );
  const endTimeIso = `${effectiveEndDateYmd}T23:59:59+07:00`;

  // Pre-flight Hard Cap & Multi-Campaign Allocation Checks BEFORE making ANY HTTP request to Meta!
  const activeEntries = ledger.entries.filter((e) => e.status === "ACTIVE");
  const stoppedEntries = ledger.entries.filter((e) => e.status !== "ACTIVE");

  const stoppedActualSpendVnd = stoppedEntries.reduce(
    (sum, e) => sum + Math.max(0, Number(e.actualSpendVnd || 0)),
    0
  );
  // Each ACTIVE campaign has already spent `actualSpendVnd` and can spend up to `remainingAllocated` = `max(0, allocatedCapVnd - actualSpendVnd)` more;
  // total committed by ACTIVE campaigns (spent + remaining allocated) = sum(max(allocatedCapVnd, actualSpendVnd)).
  const activeActualSpendVnd = activeEntries.reduce(
    (sum, e) => sum + Math.max(0, Number(e.actualSpendVnd || 0)),
    0
  );
  const activeRemainingAllocatedVnd = activeEntries.reduce((sum, e) => {
    const entryAlloc = Math.max(
      0,
      Number(e.allocatedCapVnd ?? e.dailyBudgetVnd * Math.max(1, e.durationDays))
    );
    const entrySpent = Math.max(0, Number(e.actualSpendVnd || 0));
    return sum + Math.max(0, entryAlloc - entrySpent);
  }, 0);

  if (autoAds.dailyCapVnd !== undefined && autoAds.dailyCapVnd > 0) {
    const currentActiveDailySum = activeEntries.reduce((s, e) => s + e.dailyBudgetVnd, 0);
    if (currentActiveDailySum + input.dailyBudgetVnd > autoAds.dailyCapVnd) {
      throw new Error(
        `ADS_DAILY_CAP_EXCEEDED: Tổng ngân sách ngày (${(currentActiveDailySum + input.dailyBudgetVnd).toLocaleString("vi-VN")}đ) vượt trần ngày cho phép (${autoAds.dailyCapVnd.toLocaleString("vi-VN")}đ).`
      );
    }
  }

  const requestedCampaignCapVnd = input.dailyBudgetVnd * daysUntilEndTime;
  const minConfiguredCapVnd = Math.max(
    1,
    effectiveOpts.minCampaignSpendCapVnd ??
      globalCfg.minCampaignSpendCapVnd ??
      input.dailyBudgetVnd
  );

  let allocatedCapVnd = requestedCampaignCapVnd;
  if (autoAds.totalCapVnd !== undefined && autoAds.totalCapVnd > 0) {
    if (requestedCampaignCapVnd > autoAds.totalCapVnd) {
      throw new Error(
        `ADS_TOTAL_CAP_EXCEEDED: Ngân sách dự kiến của chiến dịch mới (${requestedCampaignCapVnd.toLocaleString("vi-VN")}đ trong ${daysUntilEndTime} ngày) vượt trần tổng cả đợt (${autoAds.totalCapVnd.toLocaleString("vi-VN")}đ).`
      );
    }

    const availableUnallocatedVnd =
      autoAds.totalCapVnd -
      stoppedActualSpendVnd -
      activeActualSpendVnd -
      activeRemainingAllocatedVnd;

    allocatedCapVnd = Math.min(requestedCampaignCapVnd, availableUnallocatedVnd);

    if (allocatedCapVnd <= 0 || allocatedCapVnd < minConfiguredCapVnd) {
      throw new Error(
        `ADS_TOTAL_CAP_EXCEEDED: Phần trần tổng còn chưa phân bổ (${availableUnallocatedVnd.toLocaleString("vi-VN")}đ) không đủ mức tối thiểu (${minConfiguredCapVnd.toLocaleString("vi-VN")}đ) trên tổng trần ${autoAds.totalCapVnd.toLocaleString("vi-VN")}đ.`
      );
    }
  }

  const maxActiveCampaigns = autoAds.maxActiveCampaigns ?? 3;
  if (targetStatus === "ACTIVE" && activeEntries.length >= maxActiveCampaigns) {
    throw new Error(
      `ADS_MAX_ACTIVE_CAMPAIGNS_EXCEEDED: Đang có ${activeEntries.length}/${maxActiveCampaigns} chiến dịch ACTIVE — từ chối tạo thêm.`
    );
  }

  const adAccountId = normalizeAdAccountId(brandCfg.metaAdsReadOnly.adAccountId);
  const accessToken = brandCfg.metaAdsReadOnly.accessToken.trim();
  if (!accessToken) {
    throw new Error(
      `MISSING_META_ACCESS_TOKEN: Thương hiệu "${brandSlug}" chưa cấu hình Meta Ads Access Token trong Kết Nối.`
    );
  }

  const marketingVersion = normalizeApiVersion(globalCfg.metaMarketingApiVersion, "v25.0");
  const graphVersion = normalizeApiVersion(globalCfg.metaGraphApiVersion, "v21.0");

  // 1. Read Ad Account currency via Marketing API (NEVER guess currency!)
  const acctInfo = await callMetaJson<{ id?: string; currency?: string }>({
    url: `${graphBaseUrl}/${marketingVersion}/${encodeURIComponent(adAccountId)}?fields=currency`,
    method: "GET",
    accessToken,
    fetchFn
  });
  const currency = (acctInfo.currency ?? "").trim().toUpperCase();
  if (!currency) {
    throw new Error("MISSING_ACCOUNT_CURRENCY: Meta API không trả về trường currency của tài khoản quảng cáo.");
  }

  // 2. Resolve `object_story_id` (`<pageId>_<postId>`) via URL / Graph API (`metaGraphApiVersion`) — NEVER guess!
  const objectStoryId = await resolveObjectStoryIdForPost({
    postUrl: draft.postUrl,
    configuredPageId: brandCfg.pageId,
    targetPageUrl: brandCfg.targetPageUrl,
    accessToken,
    graphApiVersion: graphVersion,
    graphBaseUrl,
    fetchFn
  });

  // 3. Convert allocated `spend_cap` and `daily_budget` according to account currency subunit offset
  const spendCapSubunits = convertCurrencyToMetaSubunits(allocatedCapVnd, currency);
  const dailyBudgetSubunits = convertCurrencyToMetaSubunits(input.dailyBudgetVnd, currency);

  const campaignPayload = {
    name: `[VP-${brandSlug}] [${draft.cellId}] ${draft.draftId}`,
    objective: input.objective?.trim() || "OUTCOME_ENGAGEMENT",
    special_ad_categories: [] as string[],
    spend_cap: spendCapSubunits,
    status: targetStatus
  };

  const createdCamp = await callMetaJson<{ id?: string }>({
    url: `${graphBaseUrl}/${marketingVersion}/${encodeURIComponent(adAccountId)}/campaigns`,
    method: "POST",
    accessToken,
    body: campaignPayload,
    fetchFn
  });
  if (!createdCamp.id) {
    throw new Error("META_CREATE_CAMPAIGN_FAILED: Không nhận được campaign id từ Meta API.");
  }

  const adSetPayload = {
    name: `[VP-SET] [${draft.cellId}] ${draft.draftId}`,
    campaign_id: createdCamp.id,
    daily_budget: dailyBudgetSubunits,
    billing_event: "IMPRESSIONS",
    optimization_goal: "POST_ENGAGEMENT",
    end_time: endTimeIso,
    targeting: { geo_locations: { countries: ["VN"] } },
    status: targetStatus
  };

  const createdAdSet = await callMetaJson<{ id?: string }>({
    url: `${graphBaseUrl}/${marketingVersion}/${encodeURIComponent(adAccountId)}/adsets`,
    method: "POST",
    accessToken,
    body: adSetPayload,
    fetchFn
  });
  if (!createdAdSet.id) {
    throw new Error("META_CREATE_ADSET_FAILED: Không nhận được adset id từ Meta API.");
  }

  const creativePayload = {
    name: `[VP-CREATIVE] [${draft.cellId}] ${draft.draftId}`,
    object_story_id: objectStoryId
  };

  const createdCreative = await callMetaJson<{ id?: string }>({
    url: `${graphBaseUrl}/${marketingVersion}/${encodeURIComponent(adAccountId)}/adcreatives`,
    method: "POST",
    accessToken,
    body: creativePayload,
    fetchFn
  });
  if (!createdCreative.id) {
    throw new Error("META_CREATE_CREATIVE_FAILED: Không nhận được adcreative id từ Meta API.");
  }

  const adPayload = {
    name: `[VP-AD] [${draft.cellId}] ${draft.draftId}`,
    adset_id: createdAdSet.id,
    creative: { creative_id: createdCreative.id },
    status: targetStatus
  };

  const createdAd = await callMetaJson<{ id?: string }>({
    url: `${graphBaseUrl}/${marketingVersion}/${encodeURIComponent(adAccountId)}/ads`,
    method: "POST",
    accessToken,
    body: adPayload,
    fetchFn
  });
  if (!createdAd.id) {
    throw new Error("META_CREATE_AD_FAILED: Không nhận được ad id từ Meta API.");
  }

  const ledgerEntry: AdsLedgerEntry = {
    draftId: draft.draftId,
    cellId: draft.cellId,
    postUrl: draft.postUrl,
    objectStoryId,
    campaignId: createdCamp.id,
    adSetId: createdAdSet.id,
    adCreativeId: createdCreative.id,
    adId: createdAd.id,
    currency,
    dailyBudgetVnd: input.dailyBudgetVnd,
    durationDays: daysUntilEndTime,
    allocatedCapVnd,
    spendCapSubunits,
    endTimeIso,
    status: targetStatus,
    adSetStatus: targetStatus,
    adStatus: targetStatus,
    actualSpendVnd: 0,
    createdAt: now.toISOString()
  };

  ledger.entries.push(ledgerEntry);
  await saveAdsLedger(brandRoot, ledger);

  return {
    activeBrand: brandSlug,
    draftId: draft.draftId,
    status: targetStatus,
    marketingApiVersion: marketingVersion,
    graphApiVersion: graphVersion,
    currency,
    objectStoryId,
    campaignId: createdCamp.id,
    adSetId: createdAdSet.id,
    adCreativeId: createdCreative.id,
    adId: createdAd.id,
    allocatedCapVnd,
    spendCapSubunits,
    dailyBudgetSubunits,
    endTime: endTimeIso
  };
}

/**
 * Pauses a specific system-created campaign/adset/ad OR all active system campaigns (`targetType === "all_system"`).
 * Strictly checks `campaigns/ads-ledger.json` so it NEVER modifies external campaigns not created by this system.
 */
export async function pauseSystemMetaAds(
  rootDir: string,
  brandSlug: string,
  input: {
    targetType: "campaign" | "adset" | "ad" | "all_system";
    targetId?: string;
    reason?: string;
  },
  opts?: MetaAdsWriterOptions
): Promise<{
  pausedIds: string[];
  pausedCount: number;
}> {
  const effectiveOpts = { ...defaultMetaWriterOptionsForTests, ...opts };
  const fetchFn = effectiveOpts.fetchFn ?? fetch;
  const graphBaseUrl = (effectiveOpts.graphBaseUrl ?? "https://graph.facebook.com").replace(
    /\/+$/,
    ""
  );
  const brandRoot = path.resolve(rootDir, "workspace", "brands", brandSlug);

  const [globalCfg, brandCfg, ledger] = await Promise.all([
    readGlobalConnections(rootDir),
    readBrandConnections(rootDir, brandSlug),
    readAdsLedger(brandRoot)
  ]);

  const marketingVersion = normalizeApiVersion(globalCfg.metaMarketingApiVersion, "v25.0");
  const accessToken = brandCfg.metaAdsReadOnly.accessToken.trim();
  const nowIso = new Date().toISOString();
  const reason = input.reason?.trim() || "MANUAL_OR_SAFETY_PAUSE";
  const pausedIds: string[] = [];

  if (input.targetType === "all_system") {
    for (const entry of ledger.entries) {
      if (entry.status !== "PAUSED" || entry.adSetStatus !== "PAUSED" || entry.adStatus !== "PAUSED") {
        if (accessToken) {
          await callMetaJson({
            url: `${graphBaseUrl}/${marketingVersion}/${encodeURIComponent(entry.campaignId)}`,
            method: "POST",
            accessToken,
            body: { status: "PAUSED" },
            fetchFn
          }).catch(() => undefined);
        }
        entry.status = "PAUSED";
        entry.adSetStatus = "PAUSED";
        entry.adStatus = "PAUSED";
        entry.pausedAt = nowIso;
        entry.pauseReason = reason;
        pausedIds.push(entry.campaignId);
      }
    }
    await saveAdsLedger(brandRoot, ledger);
    return { pausedIds, pausedCount: pausedIds.length };
  }

  const targetId = (input.targetId ?? "").trim();
  if (!targetId) {
    throw new Error("MISSING_TARGET_ID: Bắt buộc truyền targetId khi tắt campaign / adset / ad.");
  }

  const matched = ledger.entries.find(
    (e) =>
      (input.targetType === "campaign" && e.campaignId === targetId) ||
      (input.targetType === "adset" && e.adSetId === targetId) ||
      (input.targetType === "ad" && e.adId === targetId)
  );
  if (!matched) {
    throw new Error(
      `FOREIGN_AD_OBJECT_FORBIDDEN: Mã "${targetId}" không nằm trong sổ ads-ledger.json của thương hiệu "${brandSlug}".`
    );
  }

  if (accessToken) {
    await callMetaJson({
      url: `${graphBaseUrl}/${marketingVersion}/${encodeURIComponent(targetId)}`,
      method: "POST",
      accessToken,
      body: { status: "PAUSED" },
      fetchFn
    });
  }

  if (input.targetType === "campaign") {
    matched.status = "PAUSED";
    matched.adSetStatus = "PAUSED";
    matched.adStatus = "PAUSED";
  } else if (input.targetType === "adset") {
    matched.adSetStatus = "PAUSED";
    matched.adStatus = "PAUSED";
  } else {
    matched.adStatus = "PAUSED";
  }
  matched.pausedAt = nowIso;
  matched.pauseReason = reason;
  pausedIds.push(targetId);

  await saveAdsLedger(brandRoot, ledger);
  return { pausedIds, pausedCount: pausedIds.length };
}

/**
 * `ads_status` + Scheduler Guard:
 * 1. Pulls insights via `metaMarketingApiVersion` (default `v25.0`).
 * 2. Updates `actualSpendVnd` in `campaigns/ads-ledger.json`.
 * 3. If `actualSpend >= totalCapVnd` OR `todayYmd > endDate` -> pauses ALL system ads + notifies Owner Inbox & Telegram.
 * 4. Runs `evaluateAdAction` on every ad; automatically pauses any system ad hitting `COST_KILL_NEW_CREATIVE` / `ABANDON_CONCEPT` / `QUALITY_KILL_NEW_ANGLE`.
 * 5. Writes verified outcomes into `memory/winning-priors.json` with accurate `dataOrigin` (`REAL_API` vs `ESTIMATED`).
 */
export async function checkAndEnforceMetaAdsStatus(
  rootDir: string,
  brandSlug: string,
  input?: {
    datePreset?: string;
    tcplOverride?: number;
  },
  opts?: MetaAdsWriterOptions
): Promise<{
  activeBrand: string;
  marketingApiVersion: string;
  tcplUsed: number;
  dataOrigin: PriorDataOrigin;
  totalActualSpendVnd: number;
  capOrExpiryTriggered: boolean;
  autoPausedIds: string[];
  decisions: AdDecision[];
}> {
  const effectiveOpts = { ...defaultMetaWriterOptionsForTests, ...opts };
  const fetchFn = effectiveOpts.fetchFn ?? fetch;
  const graphBaseUrl = (effectiveOpts.graphBaseUrl ?? "https://graph.facebook.com").replace(
    /\/+$/,
    ""
  );
  const now = (effectiveOpts.nowDateFn ?? (() => new Date()))();
  const todayYmd = now.toISOString().slice(0, 10);
  const brandRoot = path.resolve(rootDir, "workspace", "brands", brandSlug);

  const [globalCfg, brandCfg, autonomyState, ledger, brandContextRaw] = await Promise.all([
    readGlobalConnections(rootDir),
    readBrandConnections(rootDir, brandSlug),
    readBrandAutonomy(brandRoot),
    readAdsLedger(brandRoot),
    fs.readFile(path.join(brandRoot, "dist", "brand_context.json"), "utf8")
  ]);
  const brandContext = BrandContextSchema.parse(JSON.parse(brandContextRaw));
  const mainProduct = brandContext.products[0]!;
  const defaultTcpl = Math.max(20_000, Math.round(mainProduct.expectedGrossMarginVnd * 0.5));
  const tcplUsed = input?.tcplOverride ?? defaultTcpl;

  const adAccountId = normalizeAdAccountId(brandCfg.metaAdsReadOnly.adAccountId);
  const accessToken = brandCfg.metaAdsReadOnly.accessToken.trim();
  if (!accessToken) {
    throw new Error(
      `MISSING_META_ACCESS_TOKEN: Thương hiệu "${brandSlug}" chưa cấu hình Meta Ads Access Token.`
    );
  }
  const marketingVersion = normalizeApiVersion(globalCfg.metaMarketingApiVersion, "v25.0");
  const preset = input?.datePreset ?? "maximum";
  const fields =
    "ad_id,ad_name,campaign_id,adset_id,spend,impressions,outbound_clicks,video_p25_watched_actions,actions,frequency";

  const insightsJson = await callMetaJson<{ data?: Array<Record<string, unknown>> }>({
    url: `${graphBaseUrl}/${marketingVersion}/${encodeURIComponent(
      adAccountId
    )}/insights?level=ad&date_preset=${encodeURIComponent(preset)}&fields=${encodeURIComponent(
      fields
    )}`,
    method: "GET",
    accessToken,
    fetchFn
  });

  const rowsRaw = Array.isArray(insightsJson.data) ? insightsJson.data : [];
  const cellRegex = /\b(MA-H[1-5]-[A-D])\b/i;

  let hadEstimatedFields = false;
  const perfRows: AdPerformanceRow[] = rowsRaw.map((r, idx) => {
    const adId = String(r.ad_id ?? `api-ad-${idx + 1}`);
    const ledgerMatch = ledger.entries.find(
      (e) => e.adId === adId || (r.campaign_id && e.campaignId === String(r.campaign_id))
    );
    const adName = sanitizeUntrustedAdExportText(String(r.ad_name ?? `api-ad-${idx + 1}`));
    const cellMatch = cellRegex.exec(adName);
    const spend = parseLocalizedNumber(r.spend);
    if (ledgerMatch) {
      ledgerMatch.actualSpendVnd = spend;
    }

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
    const hasRealDaysRunning = r.days_running !== undefined || Boolean(ledgerMatch);
    const hasRealDailyBudget = r.daily_budget !== undefined || Boolean(ledgerMatch);
    if (!hasRealVideo3s || !hasRealDaysRunning || !hasRealDailyBudget) {
      hadEstimatedFields = true;
    }

    const impressions = parseLocalizedNumber(r.impressions);
    const video3sViews = hasRealVideo3s
      ? parseLocalizedNumber(videoArr[0]!.value)
      : Math.round(impressions * 0.28);

    const daysRunning =
      r.days_running !== undefined
        ? Math.max(1, parseLocalizedNumber(r.days_running))
        : ledgerMatch
          ? Math.max(1, Math.ceil((now.getTime() - Date.parse(ledgerMatch.createdAt)) / 86_400_000))
          : 7;
    const dailySetBudget =
      r.daily_budget !== undefined
        ? Math.max(1, parseLocalizedNumber(r.daily_budget))
        : ledgerMatch?.dailyBudgetVnd ?? 400_000;

    return {
      adId,
      adName,
      cellId: ledgerMatch?.cellId ?? cellMatch?.[1]?.toUpperCase() ?? null,
      daysRunning,
      spend,
      dailySetBudget,
      activeAdsInSet: Math.max(1, rowsRaw.length),
      impressions,
      outboundClicks: parseLocalizedNumber(r.outbound_clicks),
      video3sViews,
      leads,
      qualifiedLeads: leads,
      recent7dQualifiedLeads:
        r.recent_7d_leads !== undefined
          ? parseLocalizedNumber(r.recent_7d_leads)
          : leads,
      frequency: parseLocalizedNumber(r.frequency) || 1
    };
  });

  await saveAdsLedger(brandRoot, ledger);

  const dataOrigin: PriorDataOrigin = hadEstimatedFields ? "ESTIMATED" : "REAL_API";
  const decisions = perfRows.map((row) => evaluateAdAction(row, tcplUsed, true));
  const autoPausedIds: string[] = [];

  // 1. Auto-pause individual losing system ads hitting COST_KILL / ABANDON_CONCEPT / QUALITY_KILL!
  for (let i = 0; i < perfRows.length; i++) {
    const row = perfRows[i]!;
    const dec = decisions[i]!;
    if (
      dec.action === "COST_KILL_NEW_CREATIVE" ||
      dec.action === "ABANDON_CONCEPT" ||
      dec.action === "QUALITY_KILL_NEW_ANGLE"
    ) {
      const ledgerMatch = ledger.entries.find((e) => e.adId === row.adId);
      if (ledgerMatch && ledgerMatch.adStatus === "ACTIVE") {
        const paused = await pauseSystemMetaAds(
          rootDir,
          brandSlug,
          {
            targetType: "ad",
            targetId: row.adId,
            reason: `AUTO_${dec.action}`
          },
          effectiveOpts
        );
        autoPausedIds.push(...paused.pausedIds);
      }
    }
  }

  // 2. Hard Total Spend Cap & End-Date Check -> pause ALL system ads + notify Telegram!
  const refreshedLedger = await readAdsLedger(brandRoot);
  const totalActualSpendVnd = refreshedLedger.entries.reduce(
    (sum, e) => sum + Math.max(0, Number(e.actualSpendVnd || 0)),
    0
  );
  const autoAds = autonomyState.autonomy.autoAds;
  const hitTotalCap =
    autoAds.totalCapVnd !== undefined &&
    autoAds.totalCapVnd > 0 &&
    totalActualSpendVnd >= autoAds.totalCapVnd;
  const pastEndDate = Boolean(autoAds.endDate && todayYmd > autoAds.endDate);
  const capOrExpiryTriggered = hitTotalCap || pastEndDate;

  if (capOrExpiryTriggered) {
    const pausedAll = await pauseSystemMetaAds(
      rootDir,
      brandSlug,
      {
        targetType: "all_system",
        reason: hitTotalCap ? "TOTAL_CAP_REACHED" : "END_DATE_EXPIRED"
      },
      effectiveOpts
    );
    for (const id of pausedAll.pausedIds) {
      if (!autoPausedIds.includes(id)) autoPausedIds.push(id);
    }

    const esc = await enqueueOwnerEscalation(brandRoot, {
      type: "LIVE_AD_BUDGET_OR_LOSS_BREACH",
      title: hitTotalCap
        ? `Đã chạm trần tổng ngân sách Ads (${totalActualSpendVnd.toLocaleString("vi-VN")}đ / ${(autoAds.totalCapVnd ?? 0).toLocaleString("vi-VN")}đ) — Đã tự tắt toàn bộ Ads`
        : `Đã qua ngày kết thúc đợt Ads (${autoAds.endDate}) — Đã tự tắt toàn bộ Ads`,
      summary: `Hệ thống đã tự động chuyển toàn bộ chiến dịch của "${brandSlug}" về trạng thái PAUSED để bảo vệ ngân sách.`,
      dedupeKey: `ADS_CAP_OR_END_STOP:${brandSlug}:${todayYmd}`
    });
    const telegram = new OptionalTelegramAdapter(globalCfg.telegram, {
      apiBaseUrl: effectiveOpts.telegramApiBaseUrl
    });
    if (!esc.wasDeduplicated) {
      await telegram.notifyEscalationIfEnabled(esc).catch(() => undefined);
    }
  }

  // 3. Persist diagnostics (zero secrets!) & update winning-priors with accurate dataOrigin
  await fs.writeFile(
    path.join(brandRoot, "campaigns", "ad_diagnostics.json"),
    JSON.stringify(
      {
        brandSlug,
        analyzedAt: now.toISOString(),
        source: "META_MARKETING_API",
        marketingApiVersion: marketingVersion,
        dataOrigin,
        tcplUsed,
        totalActualSpendVnd,
        autoPausedIds,
        decisions
      },
      null,
      2
    ) + "\n",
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
    await recordPerformancePriors(brandRoot, outcomesForPriors, { dataOrigin });
  }

  return {
    activeBrand: brandSlug,
    marketingApiVersion: marketingVersion,
    tcplUsed,
    dataOrigin,
    totalActualSpendVnd,
    capOrExpiryTriggered,
    autoPausedIds,
    decisions
  };
}

// Register live Meta API pause hook into `/dung` Emergency Stop!
registerEmergencyAdsStopHook(async (brandRoot: string, reason: string) => {
  const brandSlug = path.basename(brandRoot);
  const rootDir = path.resolve(brandRoot, "..", "..", "..");
  const res = await pauseSystemMetaAds(rootDir, brandSlug, {
    targetType: "all_system",
    reason
  });
  return {
    pausedCampaignIds: res.pausedIds,
    pausedCount: res.pausedCount
  };
});
