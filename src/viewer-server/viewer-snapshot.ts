import fs from "node:fs/promises";
import path from "node:path";
import { readBrandAutonomy } from "../autopilot/brand-autonomy.js";
import { listBrandDraftQueue } from "../autopilot/draft-queue-and-trust.js";
import { readOwnerInbox } from "../autopilot/owner-inbox.js";
import {
  LastVpChayRunSchema,
  VP_CHAY_LOCK_STALE_MS,
  redactVpChayLogSecrets,
  type LastVpChayRun
} from "../autopilot/vp-chay-run-tracker.js";
import { readBrandCompetitors } from "../brain/competitors-registry.js";
import {
  readLatestUsableNewsBriefForContent,
  todayYmdUtc7
} from "../brain/news-briefs.js";
import { getActiveBrand, getBrandPaths } from "../brain/vault.js";
import { readAdsLedger } from "../bridges/meta-ads-writer.js";
import {
  readViewerConfig,
  type ViewerHiddenSections
} from "./viewer-config.js";

export type ViewerRoleId =
  | "orchestrator"
  | "doi-thu"
  | "tin-tuc"
  | "noi-dung"
  | "dang-bai"
  | "quang-cao"
  | "reviewer";

export type ViewerRoleStatusCode = "IDLE" | "RUNNING" | "COMPLETED" | "ERROR";

export interface ViewerRoleItem {
  roleId: ViewerRoleId;
  label: string;
  status: ViewerRoleStatusCode;
  currentStep: string;
  lastRunAt: string | null;
}

export interface ViewerTimelineEvent {
  title: string;
  timestamp: string;
}

export interface ViewerPublishedPost {
  title: string;
  publishedAt: string;
  postUrl: string | null;
}

export interface ViewerPostsSummary {
  published: ViewerPublishedPost[];
  pendingDraftsCount: number;
}

export interface ViewerAdsSummary {
  totalSpendVnd: number;
  dailyCapVnd: number | null;
  totalCapVnd: number | null;
  activeCampaignsCount: number;
}

export interface ViewerNewsSummary {
  dateUtc7: string;
  items: Array<{ title: string; url: string }>;
}

export interface ViewerBrandSummary {
  slug: string;
  name: string;
  primaryHex: string;
  industryPack: string;
  skuCount: number;
  complianceLevel: string;
}

export interface ViewerSnapshot {
  generatedAt: string;
  activeBrand: ViewerBrandSummary | null;
  hiddenSections: ViewerHiddenSections;
  roles: ViewerRoleItem[] | null;
  timeline: ViewerTimelineEvent[] | null;
  posts: ViewerPostsSummary | null;
  ads: ViewerAdsSummary | null;
  competitors: string[] | null;
  news: ViewerNewsSummary | null;
}

const ROLE_META: Array<{ roleId: ViewerRoleId; label: string }> = [
  { roleId: "orchestrator", label: "Điều phối chính (/vp-chay)" },
  { roleId: "doi-thu", label: "Đối thủ (Tìm & Đọc web)" },
  { roleId: "tin-tuc", label: "Tin tức ngành" },
  { roleId: "noi-dung", label: "Nội dung & Kịch bản" },
  { roleId: "dang-bai", label: "Đăng bài Fanpage" },
  { roleId: "quang-cao", label: "Quảng cáo Meta Ads" },
  { roleId: "reviewer", label: "Chấm duyệt độc lập" }
];

const MAX_TIMELINE_EVENTS = 100;

async function readJsonSafe<T>(filePath: string): Promise<T | null> {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function redactAllStringsDeep<T>(value: T): T {
  if (typeof value === "string") {
    return redactVpChayLogSecrets(value) as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactAllStringsDeep(item)) as T;
  }
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = redactAllStringsDeep(v);
    }
    return out as T;
  }
  return value;
}

function summarizePostTitle(draft: {
  cellId?: string;
  postCaption?: string;
}): string {
  const firstLine = (draft.postCaption ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find(Boolean);
  const raw = firstLine || "Bài viết Fanpage";
  const prefix = draft.cellId ? `[${draft.cellId}] ` : "";
  const combined = `${prefix}${raw}`;
  return combined.length > 120 ? `${combined.slice(0, 117)}...` : combined;
}

async function resolveActiveBrandReadOnly(rootDir: string): Promise<string | null> {
  try {
    const candidate = await getActiveBrand(rootDir);
    const paths = getBrandPaths(rootDir, candidate);
    await fs.access(paths.brandRoot);
    return candidate;
  } catch {
    return null;
  }
}

async function listLatestVpChayLogMeta(
  rootDir: string,
  limit = 5
): Promise<Array<{ name: string; mtimeIso: string }>> {
  const logsDir = path.resolve(rootDir, "workspace", "logs");
  let entries: string[];
  try {
    entries = await fs.readdir(logsDir);
  } catch {
    return [];
  }
  const logFiles = entries.filter((f) => /^vp-chay-.*\.log$/i.test(f));
  const withStats = await Promise.all(
    logFiles.map(async (name) => {
      const fullPath = path.join(logsDir, name);
      const st = await fs.stat(fullPath).catch(() => null);
      return { name, mtimeMs: st?.mtimeMs ?? 0 };
    })
  );
  withStats.sort((a, b) => b.name.localeCompare(a.name) || b.mtimeMs - a.mtimeMs);
  return withStats.slice(0, limit).map((item) => ({
    name: item.name,
    mtimeIso: new Date(item.mtimeMs || Date.now()).toISOString()
  }));
}

/**
 * Pure read-only snapshot builder for the remote viewer.
 * Enforces a strict allowlist of fields and scrubs every string via `redactVpChayLogSecrets`.
 * NEVER returns tokens, passwords, session tokens, connections, autonomy.json, raw ads ledger,
 * trust ladder, ad account ID, Telegram chat ID, raw SSOT, or SKILL.md content.
 */
export async function buildViewerSnapshot(
  rootDir: string,
  now = new Date()
): Promise<ViewerSnapshot> {
  const absRoot = path.resolve(rootDir);
  const { config: viewerCfg } = await readViewerConfig(absRoot);
  const hidden = viewerCfg.hiddenSections;
  const todayUtc7 = todayYmdUtc7(now);

  const [activeSlug, lockRaw, lastRunRaw, recentLogs] = await Promise.all([
    resolveActiveBrandReadOnly(absRoot),
    readJsonSafe<{ pid?: number; startedAt?: string }>(
      path.join(absRoot, "workspace", ".runs", "vp-chay.lock")
    ),
    readJsonSafe<unknown>(path.join(absRoot, "workspace", ".runs", "last-vp-chay.json")),
    listLatestVpChayLogMeta(absRoot, 5)
  ]);

  let isOrchestratorRunning = false;
  let runningStartedAt: string | null = null;
  try {
    const lockStat = await fs.stat(path.join(absRoot, "workspace", ".runs", "vp-chay.lock"));
    const ageMs = now.getTime() - lockStat.mtimeMs;
    if (ageMs >= -60_000 && ageMs <= VP_CHAY_LOCK_STALE_MS) {
      isOrchestratorRunning = true;
      runningStartedAt =
        typeof lockRaw?.startedAt === "string"
          ? lockRaw.startedAt
          : new Date(lockStat.mtimeMs).toISOString();
    }
  } catch {
    isOrchestratorRunning = false;
  }

  let lastVpChayRun: LastVpChayRun | null = null;
  if (lastRunRaw) {
    const parsed = LastVpChayRunSchema.safeParse(lastRunRaw);
    if (parsed.success) {
      lastVpChayRun = parsed.data;
    }
  }

  // Brand-scoped read-only reads
  let activeBrandSummary: ViewerBrandSummary | null = null;
  let competitorsList: string[] = [];
  let competitorsLastAt: string | null = null;
  let newsItems: Array<{ title: string; url: string }> = [];
  let newsGeneratedAt: string | null = null;
  let publishedPosts: ViewerPublishedPost[] = [];
  let pendingDraftsCount = 0;
  let realDraftsCount = 0;
  let hasPublishingDraft = false;
  let latestDraftAt: string | null = null;
  let latestReviewerAt: string | null = null;
  let latestPublishedAt: string | null = null;
  let runtimeLastVpChayAt: string | null = null;
  let adsSummary: ViewerAdsSummary = {
    totalSpendVnd: 0,
    dailyCapVnd: null,
    totalCapVnd: null,
    activeCampaignsCount: 0
  };
  let latestAdsAt: string | null = null;
  const timelineEvents: ViewerTimelineEvent[] = [];

  if (activeSlug) {
    const paths = getBrandPaths(absRoot, activeSlug);

    const [
      brandCtxRaw,
      competitorsState,
      latestNewsBrief,
      autonomyState,
      adsLedger,
      inboxData,
      runtimeRaw,
      draftQueue
    ] = await Promise.all([
      readJsonSafe<{
        brandSlug?: string;
        brandName?: string;
        complianceLevel?: string;
        products?: unknown[];
        voiceAndVisuals?: { hexColors?: { primary?: string } };
        funnelBlueprint?: { industryPack?: string };
      }>(path.join(paths.distDir, "brand_context.json")),
      readBrandCompetitors(absRoot, activeSlug).catch(() => null),
      readLatestUsableNewsBriefForContent(absRoot, activeSlug).catch(() => null),
      // Read autonomy.json ONLY internally via repo helper for numeric caps; NEVER expose the file or flags
      readBrandAutonomy(paths.brandRoot).catch(() => null),
      // Read ads-ledger.json ONLY internally via repo helper for aggregate spend & active count; NEVER expose IDs or entries
      readAdsLedger(paths.brandRoot).catch(() => null),
      readOwnerInbox(paths.brandRoot).catch(() => null),
      readJsonSafe<{
        lastGuardRunAt?: string | null;
        lastVpChayRunAt?: string | null;
      }>(path.join(paths.campaignsDir, "runtime-status.json")),
      listBrandDraftQueue(paths.brandRoot, 200).catch(() => [])
    ]);

    if (brandCtxRaw) {
      activeBrandSummary = {
        slug: brandCtxRaw.brandSlug ?? activeSlug,
        name: brandCtxRaw.brandName ?? activeSlug,
        primaryHex: brandCtxRaw.voiceAndVisuals?.hexColors?.primary ?? "#2563EB",
        industryPack: brandCtxRaw.funnelBlueprint?.industryPack ?? "CUSTOM",
        skuCount: Array.isArray(brandCtxRaw.products) ? brandCtxRaw.products.length : 0,
        complianceLevel: brandCtxRaw.complianceLevel ?? "R1_STRICT"
      };
    }

    // Competitors (strictly domains only, read via readBrandCompetitors -> <brandRoot>/competitors.json)
    if (competitorsState) {
      competitorsList = competitorsState.data.targets
        .map((t) => t.domain.trim())
        .filter(Boolean);
      if (typeof competitorsState.data.lastDiscoveryAt === "string") {
        competitorsLastAt = competitorsState.data.lastDiscoveryAt;
        timelineEvents.push({
          title: `Cập nhật danh sách đối thủ (${competitorsList.length} trang)`,
          timestamp: competitorsState.data.lastDiscoveryAt
        });
      } else if (competitorsState.data.targets.length > 0) {
        const latestAdded = competitorsState.data.targets
          .map((t) => t.addedAt)
          .filter(Boolean)
          .sort()
          .reverse()[0];
        if (latestAdded) {
          competitorsLastAt = latestAdded;
        }
      }
    }

    // Today's news brief (strictly title + url only, read via readLatestUsableNewsBriefForContent)
    if (latestNewsBrief) {
      newsGeneratedAt = latestNewsBrief.generatedAt || null;
      if (latestNewsBrief.date === todayUtc7) {
        newsItems = latestNewsBrief.items.map((i) => ({
          title: i.title.trim(),
          url: i.url.trim()
        }));
        if (newsGeneratedAt) {
          timelineEvents.push({
            title: `Bản tin ngành ngày ${todayUtc7} (${newsItems.length} tin)`,
            timestamp: newsGeneratedAt
          });
        }
      }
    }

    // Drafts & Published Posts (exclude DEMO drafts)
    const publishedStatuses = new Set([
      "PUBLISHED_ON_BROWSER",
      "PUBLISHED_UNCONFIRMED",
      "PUBLISHING_UNCONFIRMED"
    ]);
    const pendingStatuses = new Set([
      "READY_FOR_BROWSER_PUBLISH",
      "APPROVED",
      "BLOCKED_BY_GATE",
      "PUBLISHING_UNCONFIRMED",
      "PUBLISHED_UNCONFIRMED",
      "HALTED_SECURITY_CHECKPOINT"
    ]);

    const realDrafts = draftQueue.filter((d) => Boolean(d && d.dataMode !== "DEMO"));
    realDraftsCount = realDrafts.length;
    for (const d of realDrafts) {
      const createdAt = typeof d.createdAt === "string" ? d.createdAt : "";
      const updatedAt = typeof d.updatedAt === "string" ? d.updatedAt : createdAt;

      if (d.status === "PUBLISHING") {
        hasPublishingDraft = true;
      }
      if (createdAt && (!latestDraftAt || createdAt > latestDraftAt)) {
        latestDraftAt = createdAt;
      }
      if (typeof d.crossReviewScore === "number" && updatedAt && (!latestReviewerAt || updatedAt > latestReviewerAt)) {
        latestReviewerAt = updatedAt;
      }

      if (d.status && pendingStatuses.has(d.status)) {
        pendingDraftsCount++;
      }

      if (d.status && publishedStatuses.has(d.status)) {
        const title = summarizePostTitle(d);
        publishedPosts.push({
          title,
          publishedAt: updatedAt || createdAt,
          postUrl: typeof d.postUrl === "string" && d.postUrl.trim() ? d.postUrl.trim() : null
        });
        if (updatedAt && (!latestPublishedAt || updatedAt > latestPublishedAt)) {
          latestPublishedAt = updatedAt;
        }
        if (updatedAt) {
          timelineEvents.push({
            title: `Đã đăng bài: ${title}`,
            timestamp: updatedAt
          });
        }
      } else if (createdAt) {
        timelineEvents.push({
          title: `Tạo nháp: ${summarizePostTitle(d)}`,
          timestamp: createdAt
        });
      }
    }

    publishedPosts.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));

    // Ads summary (strictly numeric aggregates + caps only)
    const autoAdsCfg = autonomyState?.exists ? autonomyState.autonomy.autoAds : undefined;
    const dailyCapVnd =
      typeof autoAdsCfg?.dailyCapVnd === "number" && Number.isFinite(autoAdsCfg.dailyCapVnd)
        ? autoAdsCfg.dailyCapVnd
        : null;
    const totalCapVnd =
      typeof autoAdsCfg?.totalCapVnd === "number" && Number.isFinite(autoAdsCfg.totalCapVnd)
        ? autoAdsCfg.totalCapVnd
        : null;

    const entries = Array.isArray(adsLedger?.entries) ? adsLedger.entries : [];
    let totalSpendVnd = 0;
    let activeCampaignsCount = 0;

    for (const e of entries) {
      const spend = Math.max(0, Number(e.actualSpendVnd || 0));
      totalSpendVnd += spend;
      if (e.status === "ACTIVE") {
        activeCampaignsCount++;
      }
      if (typeof e.createdAt === "string" && (!latestAdsAt || e.createdAt > latestAdsAt)) {
        latestAdsAt = e.createdAt;
      }
      if (typeof e.pausedAt === "string" && (!latestAdsAt || e.pausedAt > latestAdsAt)) {
        latestAdsAt = e.pausedAt;
      }
    }
    if (!latestAdsAt && entries.length > 0 && typeof adsLedger?.updatedAt === "string") {
      latestAdsAt = adsLedger.updatedAt;
    }

    adsSummary = {
      totalSpendVnd,
      dailyCapVnd,
      totalCapVnd,
      activeCampaignsCount
    };

    // Timeline events from owner-inbox commands / escalations (NEVER expose ownerCommands[].text!)
    if (Array.isArray(inboxData?.ownerCommands)) {
      for (const cmd of inboxData.ownerCommands) {
        if (typeof cmd.receivedAt === "string" && cmd.receivedAt.trim()) {
          timelineEvents.push({
            title: "Chủ gửi lệnh",
            timestamp: cmd.receivedAt
          });
        }
      }
    }
    if (Array.isArray(inboxData?.escalations)) {
      for (const esc of inboxData.escalations) {
        if (typeof esc.title === "string" && typeof esc.createdAt === "string") {
          timelineEvents.push({
            title: `Chờ duyệt: ${esc.title.trim().slice(0, 140)}`,
            timestamp: esc.createdAt
          });
        }
      }
    }
    if (typeof runtimeRaw?.lastGuardRunAt === "string") {
      timelineEvents.push({
        title: "Kiểm tra trực gác hệ thống",
        timestamp: runtimeRaw.lastGuardRunAt
      });
    }
    if (typeof runtimeRaw?.lastVpChayRunAt === "string") {
      runtimeLastVpChayAt = runtimeRaw.lastVpChayRunAt;
    }
  }

  // Timeline events from vp-chay runs & log filenames (NEVER expose logPath or log contents!)
  if (isOrchestratorRunning && runningStartedAt) {
    timelineEvents.push({
      title: "Đang chạy chuỗi tự động /vp-chay",
      timestamp: runningStartedAt
    });
  }
  if (lastVpChayRun) {
    timelineEvents.push({
      title:
        lastVpChayRun.exitCode === 0
          ? `Chuỗi /vp-chay hoàn tất${lastVpChayRun.dryRun ? " (chạy thử)" : ""}`
          : `Chuỗi /vp-chay kết thúc với mã lỗi ${lastVpChayRun.exitCode}`,
      timestamp: lastVpChayRun.finishedAt
    });
  }
  for (const log of recentLogs) {
    timelineEvents.push({
      title: `Nhật ký chạy ${log.name}`,
      timestamp: log.mtimeIso
    });
  }

  timelineEvents.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  const boundedTimeline = timelineEvents.slice(0, MAX_TIMELINE_EVENTS);

  // Build 7 role statuses strictly from structured data (NEVER from raw log text!)
  const rolesList: ViewerRoleItem[] = ROLE_META.map(({ roleId, label }) => {
    if (roleId === "orchestrator") {
      if (isOrchestratorRunning) {
        return {
          roleId,
          label,
          status: "RUNNING",
          currentStep: "Đang điều phối chuỗi /vp-chay",
          lastRunAt: runningStartedAt
        };
      }
      if (lastVpChayRun) {
        return {
          roleId,
          label,
          status: lastVpChayRun.exitCode === 0 ? "COMPLETED" : "ERROR",
          currentStep:
            lastVpChayRun.exitCode === 0
              ? `Hoàn tất chu kỳ gần nhất${lastVpChayRun.dryRun ? " (chạy thử)" : ""}`
              : `Lỗi chu kỳ gần nhất (exit=${lastVpChayRun.exitCode})`,
          lastRunAt: lastVpChayRun.finishedAt
        };
      }
      if (runtimeLastVpChayAt) {
        return {
          roleId,
          label,
          status: "COMPLETED",
          currentStep: "Đã ghi nhận lượt chạy /vp-chay",
          lastRunAt: runtimeLastVpChayAt
        };
      }
      return {
        roleId,
        label,
        status: "IDLE",
        currentStep: "Đang chờ lịch chạy",
        lastRunAt: null
      };
    }

    if (roleId === "doi-thu") {
      return {
        roleId,
        label,
        status: competitorsLastAt ? "COMPLETED" : "IDLE",
        currentStep:
          competitorsList.length > 0
            ? `Theo dõi ${competitorsList.length} đối thủ`
            : "Chưa quét đối thủ",
        lastRunAt: competitorsLastAt
      };
    }

    if (roleId === "tin-tuc") {
      return {
        roleId,
        label,
        status: newsGeneratedAt ? "COMPLETED" : "IDLE",
        currentStep:
          newsItems.length > 0
            ? `Đã tổng hợp ${newsItems.length} tin ngày ${todayUtc7}`
            : "Chưa có bản tin hôm nay",
        lastRunAt: newsGeneratedAt
      };
    }

    if (roleId === "noi-dung") {
      return {
        roleId,
        label,
        status: latestDraftAt ? "COMPLETED" : "IDLE",
        currentStep:
          pendingDraftsCount > 0
            ? `${pendingDraftsCount} bài nháp đang chờ`
            : realDraftsCount > 0
              ? `Đã soạn ${realDraftsCount} bản nháp`
              : "Sẵn sàng soạn bài",
        lastRunAt: latestDraftAt
      };
    }

    if (roleId === "dang-bai") {
      return {
        roleId,
        label,
        status: hasPublishingDraft ? "RUNNING" : latestPublishedAt ? "COMPLETED" : "IDLE",
        currentStep: hasPublishingDraft
          ? "Đang đăng bài lên Fanpage"
          : publishedPosts.length > 0
            ? `Đã đăng ${publishedPosts.length} bài`
            : `${pendingDraftsCount} nháp chờ duyệt`,
        lastRunAt: latestPublishedAt
      };
    }

    if (roleId === "quang-cao") {
      return {
        roleId,
        label,
        status: adsSummary.activeCampaignsCount > 0 || latestAdsAt ? "COMPLETED" : "IDLE",
        currentStep:
          adsSummary.activeCampaignsCount > 0
            ? `${adsSummary.activeCampaignsCount} chiến dịch đang chạy`
            : "Chưa có chiến dịch đang chạy",
        lastRunAt: latestAdsAt
      };
    }

    // reviewer
    return {
      roleId,
      label,
      status: latestReviewerAt ? "COMPLETED" : "IDLE",
      currentStep: latestReviewerAt ? "Đã chấm điểm bài gần nhất" : "Chờ bài cần chấm",
      lastRunAt: latestReviewerAt
    };
  });

  const snapshot: ViewerSnapshot = {
    generatedAt: now.toISOString(),
    activeBrand: activeBrandSummary,
    hiddenSections: hidden,
    roles: hidden.roles ? null : rolesList,
    timeline: hidden.timeline ? null : boundedTimeline,
    posts: hidden.posts
      ? null
      : {
          published: publishedPosts,
          pendingDraftsCount
        },
    ads: hidden.ads ? null : adsSummary,
    competitors: hidden.competitors ? null : competitorsList,
    news: hidden.news
      ? null
      : {
          dateUtc7: todayUtc7,
          items: newsItems
        }
  };

  return redactAllStringsDeep(snapshot);
}
