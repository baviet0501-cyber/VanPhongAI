import fs from "node:fs/promises";
import path from "node:path";
import { assertValidBrandSlug, getBrandPaths } from "../brain/vault.js";
import { todayYmdUtc7 } from "../brain/news-briefs.js";
import {
  LastVpChayRunSchema,
  VP_CHAY_LOCK_STALE_MS,
  redactVpChayLogSecrets,
  type LastVpChayRun
} from "../autopilot/vp-chay-run-tracker.js";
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
  spendTodayVnd: number;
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
  directive?: string;
}): string {
  const firstLine = (draft.postCaption ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find(Boolean);
  const raw = firstLine || draft.directive?.trim() || "Bài viết Fanpage";
  const prefix = draft.cellId ? `[${draft.cellId}] ` : "";
  const combined = `${prefix}${raw}`;
  return combined.length > 120 ? `${combined.slice(0, 117)}...` : combined;
}

async function resolveActiveBrandReadOnly(rootDir: string): Promise<string | null> {
  const activeFile = path.resolve(rootDir, "workspace", "brands", "active.json");
  const parsed = await readJsonSafe<{ activeBrand?: string }>(activeFile);
  const candidate = typeof parsed?.activeBrand === "string" ? parsed.activeBrand.trim() : "";
  if (!candidate) return null;
  try {
    assertValidBrandSlug(candidate);
    const paths = getBrandPaths(rootDir, candidate);
    await fs.access(paths.brandRoot);
    return candidate;
  } catch {
    return null;
  }
}

async function readLatestVpChayLogs(
  rootDir: string,
  limit = 5
): Promise<Array<{ name: string; mtimeIso: string; redactedText: string }>> {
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
      return { name, fullPath, mtimeMs: st?.mtimeMs ?? 0 };
    })
  );
  withStats.sort((a, b) => b.name.localeCompare(a.name) || b.mtimeMs - a.mtimeMs);
  const selected = withStats.slice(0, limit);

  const results: Array<{ name: string; mtimeIso: string; redactedText: string }> = [];
  for (const item of selected) {
    try {
      const raw = await fs.readFile(item.fullPath, "utf8");
      results.push({
        name: item.name,
        mtimeIso: new Date(item.mtimeMs || Date.now()).toISOString(),
        redactedText: redactVpChayLogSecrets(raw.slice(-24_000))
      });
    } catch {
      // Skip unreadable log
    }
  }
  return results;
}

function inferRoleStepFromLog(
  roleId: ViewerRoleId,
  latestLogText: string,
  isOrchestratorRunning: boolean
): { mentioned: boolean; stepText: string } {
  if (!latestLogText) return { mentioned: false, stepText: "" };
  const lines = latestLogText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const matching = lines.filter((l) => l.toLowerCase().includes(roleId));
  if (matching.length === 0) return { mentioned: false, stepText: "" };
  const lastLine = matching[matching.length - 1] ?? "";
  const clean = redactVpChayLogSecrets(lastLine).slice(0, 140);
  return {
    mentioned: true,
    stepText: isOrchestratorRunning ? clean : clean
  };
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
    readLatestVpChayLogs(absRoot, 5)
  ]);

  let isOrchestratorRunning = false;
  let runningStartedAt: string | null = null;
  try {
    const lockStat = await fs.stat(path.join(absRoot, "workspace", ".runs", "vp-chay.lock"));
    const ageMs = now.getTime() - lockStat.mtimeMs;
    if (ageMs >= 0 && ageMs <= VP_CHAY_LOCK_STALE_MS) {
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

  const latestLog = recentLogs[0] ?? null;

  // Brand-scoped read-only reads
  let activeBrandSummary: ViewerBrandSummary | null = null;
  let competitorsList: string[] = [];
  let competitorsLastAt: string | null = null;
  let newsItems: Array<{ title: string; url: string }> = [];
  let newsGeneratedAt: string | null = null;
  let publishedPosts: ViewerPublishedPost[] = [];
  let pendingDraftsCount = 0;
  let latestDraftAt: string | null = null;
  let latestReviewerAt: string | null = null;
  let latestPublishedAt: string | null = null;
  let adsSummary: ViewerAdsSummary = {
    spendTodayVnd: 0,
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
      competitorsRaw,
      newsBriefRaw,
      autonomyRaw,
      adsLedgerRaw,
      inboxRaw,
      runtimeRaw,
      draftFileNames
    ] = await Promise.all([
      readJsonSafe<{
        brandSlug?: string;
        brandName?: string;
        complianceLevel?: string;
        products?: unknown[];
        voiceAndVisuals?: { hexColors?: { primary?: string } };
        funnelBlueprint?: { industryPack?: string };
      }>(path.join(paths.distDir, "brand_context.json")),
      readJsonSafe<{
        targets?: Array<{ domain?: string }>;
        lastDiscoveryAt?: string | null;
      }>(path.join(paths.campaignsDir, "competitors.json")),
      readJsonSafe<{
        generatedAt?: string;
        items?: Array<{ title?: string; url?: string }>;
      }>(path.join(paths.campaignsDir, "news-briefs", `${todayUtc7}.json`)),
      // Read autonomy.json ONLY internally for numeric caps; NEVER expose the file or flags
      readJsonSafe<{
        autoAds?: { enabled?: boolean; dailyCapVnd?: number; totalCapVnd?: number };
      }>(path.join(paths.brandRoot, "autonomy.json")),
      // Read ads-ledger.json ONLY internally for aggregate spend & active count; NEVER expose IDs or entries
      readJsonSafe<{
        updatedAt?: string;
        entries?: Array<{
          status?: string;
          actualSpendVnd?: number;
          createdAt?: string;
          pausedAt?: string;
        }>;
      }>(path.join(paths.campaignsDir, "ads-ledger.json")),
      readJsonSafe<{
        escalations?: Array<{ title?: string; status?: string; createdAt?: string }>;
        ownerCommands?: Array<{ text?: string; source?: string; receivedAt?: string }>;
      }>(path.join(paths.campaignsDir, "owner-inbox.json")),
      readJsonSafe<{
        lastGuardRunAt?: string | null;
        lastVpChayRunAt?: string | null;
      }>(path.join(paths.campaignsDir, "runtime-status.json")),
      fs.readdir(path.join(paths.campaignsDir, "drafts")).catch(() => [] as string[])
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

    // Competitors (strictly domains only)
    if (Array.isArray(competitorsRaw?.targets)) {
      competitorsList = competitorsRaw.targets
        .map((t) => (typeof t.domain === "string" ? t.domain.trim() : ""))
        .filter(Boolean);
    }
    if (typeof competitorsRaw?.lastDiscoveryAt === "string") {
      competitorsLastAt = competitorsRaw.lastDiscoveryAt;
      timelineEvents.push({
        title: `Cập nhật danh sách đối thủ (${competitorsList.length} trang)`,
        timestamp: competitorsRaw.lastDiscoveryAt
      });
    }

    // Today's news brief (strictly title + url only)
    if (newsBriefRaw) {
      newsGeneratedAt =
        typeof newsBriefRaw.generatedAt === "string" ? newsBriefRaw.generatedAt : null;
      if (Array.isArray(newsBriefRaw.items)) {
        newsItems = newsBriefRaw.items
          .filter((i) => typeof i.title === "string" && typeof i.url === "string")
          .map((i) => ({ title: i.title!.trim(), url: i.url!.trim() }));
      }
      if (newsGeneratedAt) {
        timelineEvents.push({
          title: `Bản tin ngành ngày ${todayUtc7} (${newsItems.length} tin)`,
          timestamp: newsGeneratedAt
        });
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

    const draftItems = await Promise.all(
      draftFileNames
        .filter((f) => f.endsWith(".json"))
        .map((f) =>
          readJsonSafe<{
            dataMode?: string;
            status?: string;
            cellId?: string;
            postCaption?: string;
            directive?: string;
            postUrl?: string | null;
            crossReviewScore?: number | null;
            createdAt?: string;
            updatedAt?: string;
          }>(path.join(paths.campaignsDir, "drafts", f))
        )
    );

    const realDrafts = draftItems.filter((d): d is NonNullable<typeof d> => Boolean(d && d.dataMode !== "DEMO"));
    for (const d of realDrafts) {
      const createdAt = typeof d.createdAt === "string" ? d.createdAt : "";
      const updatedAt = typeof d.updatedAt === "string" ? d.updatedAt : createdAt;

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
    const dailyCapVnd =
      typeof autonomyRaw?.autoAds?.dailyCapVnd === "number" &&
      Number.isFinite(autonomyRaw.autoAds.dailyCapVnd)
        ? autonomyRaw.autoAds.dailyCapVnd
        : null;
    const totalCapVnd =
      typeof autonomyRaw?.autoAds?.totalCapVnd === "number" &&
      Number.isFinite(autonomyRaw.autoAds.totalCapVnd)
        ? autonomyRaw.autoAds.totalCapVnd
        : null;

    const entries = Array.isArray(adsLedgerRaw?.entries) ? adsLedgerRaw.entries : [];
    let spendTodayVnd = 0;
    let totalSpendVnd = 0;
    let activeCampaignsCount = 0;
    const ledgerUpdatedToday =
      typeof adsLedgerRaw?.updatedAt === "string" &&
      todayYmdUtc7(new Date(adsLedgerRaw.updatedAt)) === todayUtc7;

    for (const e of entries) {
      const spend = Math.max(0, Number(e.actualSpendVnd || 0));
      totalSpendVnd += spend;
      if (e.status === "ACTIVE") {
        activeCampaignsCount++;
      }
      const createdYmd =
        typeof e.createdAt === "string" && !Number.isNaN(Date.parse(e.createdAt))
          ? todayYmdUtc7(new Date(e.createdAt))
          : "";
      if (createdYmd === todayUtc7 || (ledgerUpdatedToday && e.status === "ACTIVE")) {
        spendTodayVnd += spend;
      }
      if (typeof e.createdAt === "string" && (!latestAdsAt || e.createdAt > latestAdsAt)) {
        latestAdsAt = e.createdAt;
      }
    }
    if (!latestAdsAt && typeof adsLedgerRaw?.updatedAt === "string") {
      latestAdsAt = adsLedgerRaw.updatedAt;
    }

    adsSummary = {
      spendTodayVnd,
      totalSpendVnd,
      dailyCapVnd,
      totalCapVnd,
      activeCampaignsCount
    };

    // Timeline events from owner-inbox commands / escalations (redacted, title + timestamp only)
    if (Array.isArray(inboxRaw?.ownerCommands)) {
      for (const cmd of inboxRaw.ownerCommands) {
        if (typeof cmd.text === "string" && typeof cmd.receivedAt === "string") {
          timelineEvents.push({
            title: cmd.text.trim().slice(0, 160),
            timestamp: cmd.receivedAt
          });
        }
      }
    }
    if (Array.isArray(inboxRaw?.escalations)) {
      for (const esc of inboxRaw.escalations) {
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
  }

  // Timeline events from vp-chay runs & logs (never expose logPath!)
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

  // Build 7 role statuses
  const latestLogText = latestLog?.redactedText ?? "";
  const rolesList: ViewerRoleItem[] = ROLE_META.map(({ roleId, label }) => {
    const logHint = inferRoleStepFromLog(roleId, latestLogText, isOrchestratorRunning);

    if (roleId === "orchestrator") {
      if (isOrchestratorRunning) {
        return {
          roleId,
          label,
          status: "RUNNING",
          currentStep: logHint.stepText || "Đang điều phối chuỗi /vp-chay",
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
      return {
        roleId,
        label,
        status: "IDLE",
        currentStep: "Đang chờ lịch chạy",
        lastRunAt: null
      };
    }

    if (roleId === "doi-thu") {
      const lastRunAt = competitorsLastAt ?? (logHint.mentioned ? latestLog?.mtimeIso ?? null : null);
      return {
        roleId,
        label,
        status: isOrchestratorRunning && logHint.mentioned ? "RUNNING" : lastRunAt ? "COMPLETED" : "IDLE",
        currentStep:
          logHint.stepText ||
          (competitorsList.length > 0
            ? `Theo dõi ${competitorsList.length} đối thủ`
            : "Chưa quét đối thủ"),
        lastRunAt
      };
    }

    if (roleId === "tin-tuc") {
      const lastRunAt = newsGeneratedAt ?? (logHint.mentioned ? latestLog?.mtimeIso ?? null : null);
      return {
        roleId,
        label,
        status: isOrchestratorRunning && logHint.mentioned ? "RUNNING" : lastRunAt ? "COMPLETED" : "IDLE",
        currentStep:
          logHint.stepText ||
          (newsItems.length > 0
            ? `Đã tổng hợp ${newsItems.length} tin ngày ${todayUtc7}`
            : "Chưa có bản tin hôm nay"),
        lastRunAt
      };
    }

    if (roleId === "noi-dung") {
      const lastRunAt = latestDraftAt ?? (logHint.mentioned ? latestLog?.mtimeIso ?? null : null);
      return {
        roleId,
        label,
        status: isOrchestratorRunning && logHint.mentioned ? "RUNNING" : lastRunAt ? "COMPLETED" : "IDLE",
        currentStep:
          logHint.stepText ||
          (pendingDraftsCount > 0 ? `${pendingDraftsCount} bài nháp đang chờ` : "Sẵn sàng soạn bài"),
        lastRunAt
      };
    }

    if (roleId === "dang-bai") {
      const lastRunAt = latestPublishedAt ?? (logHint.mentioned ? latestLog?.mtimeIso ?? null : null);
      return {
        roleId,
        label,
        status: isOrchestratorRunning && logHint.mentioned ? "RUNNING" : lastRunAt ? "COMPLETED" : "IDLE",
        currentStep:
          logHint.stepText ||
          (publishedPosts.length > 0
            ? `Đã đăng ${publishedPosts.length} bài`
            : `${pendingDraftsCount} nháp chờ duyệt`),
        lastRunAt
      };
    }

    if (roleId === "quang-cao") {
      const lastRunAt = latestAdsAt ?? (logHint.mentioned ? latestLog?.mtimeIso ?? null : null);
      return {
        roleId,
        label,
        status: isOrchestratorRunning && logHint.mentioned ? "RUNNING" : lastRunAt ? "COMPLETED" : "IDLE",
        currentStep:
          logHint.stepText ||
          (adsSummary.activeCampaignsCount > 0
            ? `${adsSummary.activeCampaignsCount} chiến dịch đang chạy`
            : "Chưa có chiến dịch đang chạy"),
        lastRunAt
      };
    }

    // reviewer
    const lastRunAt = latestReviewerAt ?? (logHint.mentioned ? latestLog?.mtimeIso ?? null : null);
    return {
      roleId,
      label,
      status: isOrchestratorRunning && logHint.mentioned ? "RUNNING" : lastRunAt ? "COMPLETED" : "IDLE",
      currentStep: logHint.stepText || (lastRunAt ? "Đã chấm điểm bài gần nhất" : "Chờ bài cần chấm"),
      lastRunAt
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
