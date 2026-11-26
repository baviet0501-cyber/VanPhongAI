import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { getBrandPaths, resolveBrandPath } from "./vault.js";
import { BrandContextSchema } from "../schemas/brand-context.schema.js";
import {
  readPublicPage,
  type PublicPageReaderOptions
} from "../bridges/public-page-reader.js";
import {
  OptionalTelegramAdapter,
  registerTelegramCompetitorExcludeHook
} from "../autopilot/telegram-adapter.js";
import {
  readBrandConnections,
  readGlobalConnections
} from "../office-server/connections-manager.js";

export const MAX_COMPETITOR_TARGETS = 5;
export const MIN_HEALTHY_COMPETITOR_TARGETS = 3;
export const COMPETITOR_DISCOVERY_TTL_DAYS = 7;

export const DEFAULT_EXCLUDED_COMPETITOR_DOMAINS: string[] = [
  // E-commerce marketplaces
  "shopee.vn",
  "shopee.com",
  "lazada.vn",
  "lazada.com",
  "tiki.vn",
  "sendo.vn",
  "amazon.com",
  "alibaba.com",
  // Social networks & chat platforms
  "facebook.com",
  "fb.com",
  "messenger.com",
  "instagram.com",
  "threads.net",
  "zalo.me",
  "tiktok.com",
  "tiktokshop.com",
  "youtube.com",
  "youtu.be",
  "twitter.com",
  "x.com",
  "linkedin.com",
  "pinterest.com",
  // Search engines, encyclopedias, directories & review aggregators
  "google.com",
  "google.com.vn",
  "bing.com",
  "wikipedia.org",
  "foody.vn",
  "pasgo.vn",
  "tripadvisor.com",
  "tripadvisor.com.vn",
  "trangvangvietnam.com",
  "yellowpages.vn",
  "topcv.vn",
  "itviec.com",
  // Major Vietnamese online news portals
  "vnexpress.net",
  "tuoitre.vn",
  "thanhnien.vn",
  "dantri.com.vn",
  "vietnamnet.vn",
  "cafef.vn",
  "cafebiz.vn",
  "kenh14.vn",
  "soha.vn",
  "24h.com.vn",
  "zingnews.vn",
  "znews.vn",
  "laodong.vn",
  "nld.com.vn",
  "tienphong.vn",
  "vtv.vn",
  "vov.vn",
  "baochinhphu.vn",
  "suckhoedoisong.vn"
];

export const CompetitorAddedViaSchema = z.enum([
  "AUTO_DISCOVERY",
  "OWNER_UI",
  "SETUP",
  "MANUAL_CMD"
]);

export const CompetitorTargetSchema = z.object({
  url: z.string().url(),
  domain: z.string().min(1),
  label: z.string().min(1),
  addedAt: z.string(),
  addedVia: CompetitorAddedViaSchema,
  query: z.string().optional(),
  reason: z.string().optional(),
  quote: z.string().optional(),
  sourcePath: z.string().optional()
});

export type CompetitorTarget = z.infer<typeof CompetitorTargetSchema>;

export const CompetitorExcludedEntrySchema = z.object({
  domain: z.string().min(1),
  url: z.string().optional(),
  excludedAt: z.string(),
  via: z.enum(["OWNER_UI", "TELEGRAM_OWNER"])
});

export type CompetitorExcludedEntry = z.infer<typeof CompetitorExcludedEntrySchema>;

export const BrandCompetitorsFileSchema = z.object({
  targets: z.array(CompetitorTargetSchema).max(MAX_COMPETITOR_TARGETS),
  excluded: z.array(CompetitorExcludedEntrySchema),
  lastDiscoveryAt: z.string().nullable()
});

export type BrandCompetitorsFile = z.infer<typeof BrandCompetitorsFileSchema>;

export const DiscoveryCandidateInputSchema = z.object({
  url: z.string().min(1),
  label: z.string().min(1),
  query: z.string().min(1),
  reason: z.string().min(3),
  quote: z.string().min(1)
});

export const CompetitorsDiscoverySubmitInputSchema = z.object({
  candidates: z.array(DiscoveryCandidateInputSchema).min(1).max(15)
});

export const CompetitorAddManualInputSchema = z.object({
  url: z.string().min(1),
  label: z.string().min(1).optional(),
  reason: z.string().optional(),
  quote: z.string().optional()
});

export function normalizeDomain(rawHostOrUrl: string): string {
  const trimmed = rawHostOrUrl.trim().toLowerCase();
  if (!trimmed) return "";
  let host = trimmed;
  if (trimmed.includes("://")) {
    try {
      host = new URL(trimmed).hostname.toLowerCase();
    } catch {
      host = trimmed;
    }
  } else {
    host = trimmed.split("/")[0]!.split(":")[0]!;
  }
  return host.replace(/^\[|\]$/g, "").replace(/\.$/, "").replace(/^www\./, "");
}

export function domainMatchesRule(candidateDomain: string, ruleDomain: string): boolean {
  const c = normalizeDomain(candidateDomain);
  const r = normalizeDomain(ruleDomain);
  if (!c || !r) return false;
  return c === r || c.endsWith(`.${r}`);
}

function normalizeWhitespace(s: string): string {
  return s.normalize("NFC").replace(/\s+/g, " ").trim();
}

function verifyVerbatimQuoteInPage(pageText: string, rawQuote: string): {
  ok: boolean;
  code?: string;
  detail?: string;
} {
  const q = rawQuote.trim();
  if (q.length < 20) {
    return {
      ok: false,
      code: "QUOTE_TOO_SHORT",
      detail: "Trích dẫn (quote) phải có tối thiểu 20 ký tự."
    };
  }
  if (q.split(/\s+/).filter(Boolean).length < 4) {
    return {
      ok: false,
      code: "QUOTE_TOO_FEW_WORDS",
      detail: "Trích dẫn (quote) phải có tối thiểu 4 từ."
    };
  }
  if (!normalizeWhitespace(pageText).includes(normalizeWhitespace(q))) {
    return {
      ok: false,
      code: "QUOTE_NOT_VERBATIM",
      detail: "Trích dẫn không nằm nguyên văn trong nội dung trang web đã đọc."
    };
  }
  return { ok: true };
}

function competitorsFilePath(rootDir: string, brandSlug: string): string {
  return resolveBrandPath(rootDir, brandSlug, "competitors.json");
}

export async function readBrandCompetitors(
  rootDir: string,
  brandSlug: string
): Promise<{ exists: boolean; data: BrandCompetitorsFile }> {
  const filePath = competitorsFilePath(rootDir, brandSlug);
  try {
    const raw = await fs.readFile(filePath, "utf8");
    const parsed = BrandCompetitorsFileSchema.parse(JSON.parse(raw));
    return { exists: true, data: parsed };
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === "ENOENT") {
      return {
        exists: false,
        data: {
          targets: [],
          excluded: [],
          lastDiscoveryAt: null
        }
      };
    }
    throw err;
  }
}

export async function saveBrandCompetitors(
  rootDir: string,
  brandSlug: string,
  data: BrandCompetitorsFile
): Promise<BrandCompetitorsFile> {
  const validated = BrandCompetitorsFileSchema.parse(data);
  const filePath = competitorsFilePath(rootDir, brandSlug);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(validated, null, 2) + "\n", "utf8");
  return validated;
}

export function checkCompetitorsDiscoveryDue(
  state: BrandCompetitorsFile,
  now = new Date()
): {
  due: boolean;
  reasons: string[];
  validTargetsCount: number;
  lastDiscoveryAt: string | null;
} {
  const reasons: string[] = [];
  const validCount = state.targets.length;

  if (!state.lastDiscoveryAt) {
    reasons.push("NEVER_DISCOVERED");
  } else {
    const elapsedMs = now.getTime() - Date.parse(state.lastDiscoveryAt);
    if (!Number.isFinite(elapsedMs) || elapsedMs > COMPETITOR_DISCOVERY_TTL_DAYS * 86_400_000) {
      reasons.push("DISCOVERY_OLDER_THAN_7_DAYS");
    }
  }

  if (validCount < MIN_HEALTHY_COMPETITOR_TARGETS) {
    reasons.push(`FEWER_THAN_${MIN_HEALTHY_COMPETITOR_TARGETS}_VALID_TARGETS`);
  }

  return {
    due: reasons.length > 0,
    reasons,
    validTargetsCount: validCount,
    lastDiscoveryAt: state.lastDiscoveryAt
  };
}

async function collectBrandOwnDomains(rootDir: string, brandSlug: string): Promise<string[]> {
  const paths = getBrandPaths(rootDir, brandSlug);
  const domains = new Set<string>();

  try {
    const brandCfg = await readBrandConnections(rootDir, brandSlug);
    if (brandCfg.targetPageUrl) {
      const d = normalizeDomain(brandCfg.targetPageUrl);
      if (d && d !== "facebook.com" && d !== "fb.com") {
        domains.add(d);
      }
    }
  } catch {
    // Ignore
  }

  try {
    const ctx = BrandContextSchema.parse(
      JSON.parse(await fs.readFile(path.join(paths.distDir, "brand_context.json"), "utf8"))
    );
    for (const p of ctx.officialPages ?? []) {
      const d = normalizeDomain(p.targetUrl);
      if (d && d !== "facebook.com" && d !== "fb.com" && d !== "zalo.me") {
        domains.add(d);
      }
    }
  } catch {
    // Ignore
  }

  // Also scan all .md files in ssot/ and input/ for explicit brand website URLs
  for (const dir of [paths.ssotDir, paths.inputDir]) {
    const names = await fs.readdir(dir).catch(() => [] as string[]);
    for (const fn of names) {
      if (!fn.endsWith(".md")) continue;
      try {
        const txt = await fs.readFile(path.join(dir, fn), "utf8");
        const matches = txt.match(/https?:\/\/[^\s)"'>]+/gi) ?? [];
        for (const u of matches) {
          const d = normalizeDomain(u);
          if (d && d !== "facebook.com" && d !== "fb.com" && d !== "zalo.me") {
            domains.add(d);
          }
        }
      } catch {
        // Ignore unreadable file
      }
    }
  }

  return [...domains];
}

async function saveCompetitorSnapshotFile(
  rootDir: string,
  brandSlug: string,
  page: Extract<Awaited<ReturnType<typeof readPublicPage>>, { ok: true }>
): Promise<string> {
  const compDirRel = "sources/competitors";
  const compDirAbs = resolveBrandPath(rootDir, brandSlug, compDirRel);
  await fs.mkdir(compDirAbs, { recursive: true });

  const sha8 = page.sha256.slice(0, 8);
  const existing = await fs.readdir(compDirAbs).catch(() => [] as string[]);
  const matchedExisting = existing.find((f) => f.endsWith(`_${sha8}.md`));
  if (matchedExisting) {
    return `${compDirRel}/${matchedExisting}`;
  }

  const ymd = page.fetchedAt.slice(0, 10);
  const slug =
    page.domain
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "competitor";
  const relPath = `${compDirRel}/${ymd}_${slug}_${sha8}.md`;
  const absPath = resolveBrandPath(rootDir, brandSlug, relPath);
  const content = [
    "---",
    `url: ${JSON.stringify(page.finalUrl)}`,
    `requestedUrl: ${JSON.stringify(page.requestedUrl)}`,
    `domain: ${JSON.stringify(page.domain)}`,
    `fetchedAt: ${JSON.stringify(page.fetchedAt)}`,
    `sha256: ${JSON.stringify(page.sha256)}`,
    `hadPromptInjectionDefanged: ${page.hadInjection ? "true" : "false"}`,
    "---",
    "",
    page.text.trim(),
    ""
  ].join("\n");
  await fs.writeFile(absPath, content, "utf8");
  return relPath;
}

function isExcludedByOwner(
  candidateUrl: string,
  candidateDomain: string,
  excludedList: CompetitorExcludedEntry[]
): boolean {
  const cleanUrl = candidateUrl.trim().replace(/\/+$/, "").toLowerCase();
  return excludedList.some((ex) => {
    if (ex.url && ex.url.trim().replace(/\/+$/, "").toLowerCase() === cleanUrl) {
      return true;
    }
    return domainMatchesRule(candidateDomain, ex.domain);
  });
}

export async function submitCompetitorDiscoveryCandidates(
  rootDir: string,
  brandSlug: string,
  rawInput: unknown,
  opts?: {
    pageReaderOptions?: PublicPageReaderOptions;
    nowDateFn?: () => Date;
    telegramApiBaseUrl?: string;
  }
) {
  const parsed = CompetitorsDiscoverySubmitInputSchema.parse(rawInput);
  const now = (opts?.nowDateFn ?? (() => new Date()))();
  const nowIso = now.toISOString();

  const [{ data: current }, globalCfg, ownDomains] = await Promise.all([
    readBrandCompetitors(rootDir, brandSlug),
    readGlobalConnections(rootDir),
    collectBrandOwnDomains(rootDir, brandSlug)
  ]);

  const systemExcludedDomains =
    globalCfg.competitorExcludedDomains && globalCfg.competitorExcludedDomains.length > 0
      ? globalCfg.competitorExcludedDomains
      : DEFAULT_EXCLUDED_COMPETITOR_DOMAINS;

  const accepted: CompetitorTarget[] = [];
  const rejected: Array<{ url: string; reasonCode: string; detail: string }> = [];
  const seenDomains = new Set<string>(current.targets.map((t) => normalizeDomain(t.domain)));

  for (const cand of parsed.candidates) {
    const rawUrl = cand.url.trim();
    if (current.targets.length + accepted.length >= MAX_COMPETITOR_TARGETS) {
      rejected.push({
        url: rawUrl,
        reasonCode: "MAX_TARGETS_REACHED",
        detail: `Đã đủ tối đa ${MAX_COMPETITOR_TARGETS} đối thủ đang theo dõi.`
      });
      continue;
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      rejected.push({
        url: rawUrl,
        reasonCode: "SSRF_BLOCKED",
        detail: "URL không hợp lệ."
      });
      continue;
    }

    if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
      rejected.push({
        url: rawUrl,
        reasonCode: "SSRF_BLOCKED",
        detail: `Giao thức "${parsedUrl.protocol}" bị chặn (chỉ nhận http/https).`
      });
      continue;
    }

    const effectivePort = parsedUrl.port
      ? Number(parsedUrl.port)
      : parsedUrl.protocol === "https:"
        ? 443
        : 80;
    if (effectivePort !== 80 && effectivePort !== 443) {
      rejected.push({
        url: rawUrl,
        reasonCode: "SSRF_BLOCKED",
        detail: `Cổng ${effectivePort} bị chặn (chỉ nhận 80/443).`
      });
      continue;
    }

    const initialDomain = normalizeDomain(parsedUrl.hostname);

    // 1. Owner-excluded check FIRST (so Owner-excluded domains always report EXCLUDED_BY_OWNER)
    if (isExcludedByOwner(rawUrl, initialDomain, current.excluded)) {
      rejected.push({
        url: rawUrl,
        reasonCode: "EXCLUDED_BY_OWNER",
        detail: `Tên miền "${initialDomain}" nằm trong danh sách Chủ đã gạch bỏ.`
      });
      continue;
    }

    // 2. Brand's own domain check
    if (ownDomains.some((od) => domainMatchesRule(initialDomain, od))) {
      rejected.push({
        url: rawUrl,
        reasonCode: "OWN_BRAND_DOMAIN",
        detail: `Tên miền "${initialDomain}" thuộc về chính thương hiệu đang chạy.`
      });
      continue;
    }

    // 3. System excluded domains (marketplaces, social networks, news portals, aggregators)
    if (systemExcludedDomains.some((sd) => domainMatchesRule(initialDomain, sd))) {
      rejected.push({
        url: rawUrl,
        reasonCode: "EXCLUDED_PLATFORM_OR_MEDIA_DOMAIN",
        detail: `Tên miền "${initialDomain}" là sàn TMĐT / mạng xã hội / báo chí / trang tổng hợp, không phải website đối thủ trực tiếp.`
      });
      continue;
    }

    // 4. Max 1 target per domain
    if (seenDomains.has(initialDomain)) {
      rejected.push({
        url: rawUrl,
        reasonCode: "DUPLICATE_DOMAIN",
        detail: `Tên miền "${initialDomain}" đã có trong danh sách theo dõi.`
      });
      continue;
    }

    // 5. Safe SSRF + robots.txt + HTML fetch via `readPublicPage`
    const readRes = await readPublicPage(rawUrl, opts?.pageReaderOptions);
    if (!readRes.ok) {
      rejected.push({
        url: rawUrl,
        reasonCode: readRes.status,
        detail: readRes.reason
      });
      continue;
    }

    const finalDomain = normalizeDomain(readRes.finalUrl);
    if (isExcludedByOwner(readRes.finalUrl, finalDomain, current.excluded)) {
      rejected.push({
        url: rawUrl,
        reasonCode: "EXCLUDED_BY_OWNER",
        detail: `Trang đích sau chuyển hướng "${finalDomain}" nằm trong danh sách Chủ đã gạch.`
      });
      continue;
    }
    if (ownDomains.some((od) => domainMatchesRule(finalDomain, od))) {
      rejected.push({
        url: rawUrl,
        reasonCode: "OWN_BRAND_DOMAIN",
        detail: `Trang đích "${finalDomain}" là domain của chính thương hiệu.`
      });
      continue;
    }
    if (systemExcludedDomains.some((sd) => domainMatchesRule(finalDomain, sd))) {
      rejected.push({
        url: rawUrl,
        reasonCode: "EXCLUDED_PLATFORM_OR_MEDIA_DOMAIN",
        detail: `Trang đích "${finalDomain}" thuộc danh sách sàn/MXH/báo chí loại trừ.`
      });
      continue;
    }
    if (seenDomains.has(finalDomain)) {
      rejected.push({
        url: rawUrl,
        reasonCode: "DUPLICATE_DOMAIN",
        detail: `Tên miền đích "${finalDomain}" bị trùng lặp.`
      });
      continue;
    }

    // 6. Verbatim quote check (>= 20 chars, >= 4 words, exact match in fetched page)
    const quoteCheck = verifyVerbatimQuoteInPage(readRes.text, cand.quote);
    if (!quoteCheck.ok) {
      rejected.push({
        url: rawUrl,
        reasonCode: quoteCheck.code ?? "QUOTE_NOT_VERBATIM",
        detail: quoteCheck.detail ?? "Quote không khớp nguyên văn."
      });
      continue;
    }

    const sourcePath = await saveCompetitorSnapshotFile(rootDir, brandSlug, readRes);
    const entry: CompetitorTarget = {
      url: readRes.finalUrl,
      domain: finalDomain,
      label: cand.label.trim(),
      addedAt: nowIso,
      addedVia: "AUTO_DISCOVERY",
      query: cand.query.trim(),
      reason: cand.reason.trim(),
      quote: cand.quote.trim(),
      sourcePath
    };
    seenDomains.add(finalDomain);
    accepted.push(entry);
  }

  const updated: BrandCompetitorsFile = {
    targets: [...current.targets, ...accepted].slice(0, MAX_COMPETITOR_TARGETS),
    excluded: current.excluded,
    lastDiscoveryAt: nowIso
  };
  await saveBrandCompetitors(rootDir, brandSlug, updated);

  if (accepted.length > 0) {
    const telegram = new OptionalTelegramAdapter(globalCfg.telegram, {
      apiBaseUrl: opts?.telegramApiBaseUrl
    });
    const digest = [
      `🔍 [${brandSlug}] Agent doi-thu vừa cập nhật danh sách đối thủ (${accepted.length} mới, tổng ${updated.targets.length}/${MAX_COMPETITOR_TARGETS}):`,
      ...accepted.map((a, idx) => `${idx + 1}. ${a.label} (${a.domain}) — ${a.url}`),
      `Nếu đối thủ nào không phù hợp, gõ: /bodoithu <ten-mien>`
    ].join("\n");
    await telegram.sendPlainDigestIfEnabled(digest).catch(() => undefined);
  }

  return {
    activeBrand: brandSlug,
    acceptedCount: accepted.length,
    rejectedCount: rejected.length,
    accepted,
    rejected,
    totalTargetsCount: updated.targets.length,
    lastDiscoveryAt: updated.lastDiscoveryAt
  };
}

export async function addManualCompetitorTarget(
  rootDir: string,
  brandSlug: string,
  rawInput: unknown,
  opts?: {
    pageReaderOptions?: PublicPageReaderOptions;
    nowDateFn?: () => Date;
  }
) {
  const parsed = CompetitorAddManualInputSchema.parse(rawInput);
  const nowIso = (opts?.nowDateFn ?? (() => new Date()))().toISOString();

  const [{ data: current }, globalCfg, ownDomains] = await Promise.all([
    readBrandCompetitors(rootDir, brandSlug),
    readGlobalConnections(rootDir),
    collectBrandOwnDomains(rootDir, brandSlug)
  ]);

  if (current.targets.length >= MAX_COMPETITOR_TARGETS) {
    throw new Error(
      `MAX_TARGETS_REACHED: Danh sách đã đủ tối đa ${MAX_COMPETITOR_TARGETS} đối thủ.`
    );
  }

  const systemExcludedDomains =
    globalCfg.competitorExcludedDomains && globalCfg.competitorExcludedDomains.length > 0
      ? globalCfg.competitorExcludedDomains
      : DEFAULT_EXCLUDED_COMPETITOR_DOMAINS;

  const initialDomain = normalizeDomain(parsed.url);
  if (isExcludedByOwner(parsed.url, initialDomain, current.excluded)) {
    throw new Error(
      `EXCLUDED_BY_OWNER: Tên miền "${initialDomain}" đã bị Chủ gạch bỏ, không thể thêm lại.`
    );
  }
  if (ownDomains.some((od) => domainMatchesRule(initialDomain, od))) {
    throw new Error(`OWN_BRAND_DOMAIN: "${initialDomain}" là domain của chính thương hiệu.`);
  }
  if (systemExcludedDomains.some((sd) => domainMatchesRule(initialDomain, sd))) {
    throw new Error(
      `EXCLUDED_PLATFORM_OR_MEDIA_DOMAIN: "${initialDomain}" thuộc danh sách sàn TMĐT / MXH / báo chí loại trừ.`
    );
  }

  const readRes = await readPublicPage(parsed.url, opts?.pageReaderOptions);
  if (!readRes.ok) {
    throw new Error(`${readRes.status}: ${readRes.reason}`);
  }
  const finalDomain = normalizeDomain(readRes.finalUrl);
  if (current.targets.some((t) => domainMatchesRule(finalDomain, t.domain))) {
    throw new Error(`DUPLICATE_DOMAIN: "${finalDomain}" đã có trong danh sách đối thủ.`);
  }

  if (parsed.quote) {
    const qc = verifyVerbatimQuoteInPage(readRes.text, parsed.quote);
    if (!qc.ok) {
      throw new Error(`${qc.code}: ${qc.detail}`);
    }
  }

  const sourcePath = await saveCompetitorSnapshotFile(rootDir, brandSlug, readRes);
  const entry: CompetitorTarget = {
    url: readRes.finalUrl,
    domain: finalDomain,
    label: parsed.label?.trim() || finalDomain,
    addedAt: nowIso,
    addedVia: "MANUAL_CMD",
    ...(parsed.reason ? { reason: parsed.reason.trim() } : {}),
    ...(parsed.quote ? { quote: parsed.quote.trim() } : {}),
    sourcePath
  };

  const updated: BrandCompetitorsFile = {
    targets: [...current.targets, entry],
    excluded: current.excluded,
    lastDiscoveryAt: current.lastDiscoveryAt
  };
  await saveBrandCompetitors(rootDir, brandSlug, updated);
  return {
    activeBrand: brandSlug,
    added: entry,
    totalTargetsCount: updated.targets.length
  };
}

/**
 * Owner-only exclusion (`OWNER_UI` via session token OR `TELEGRAM_OWNER` via `/bodoithu <domain>`).
 * NEVER exposed as an MCP tool!
 */
export async function excludeCompetitorByOwner(
  rootDir: string,
  brandSlug: string,
  rawDomainOrUrl: string,
  via: "OWNER_UI" | "TELEGRAM_OWNER"
): Promise<{
  removedCount: number;
  excludedDomain: string;
  competitors: BrandCompetitorsFile;
}> {
  const domain = normalizeDomain(rawDomainOrUrl);
  if (!domain || !domain.includes(".")) {
    throw new Error(
      `INVALID_COMPETITOR_DOMAIN: Giá trị "${rawDomainOrUrl}" không phải tên miền hoặc URL hợp lệ.`
    );
  }
  const { data: current } = await readBrandCompetitors(rootDir, brandSlug);
  const beforeLen = current.targets.length;
  const remainingTargets = current.targets.filter((t) => !domainMatchesRule(t.domain, domain));
  const removedCount = beforeLen - remainingTargets.length;

  const nowIso = new Date().toISOString();
  const alreadyExcluded = current.excluded.some((ex) => domainMatchesRule(ex.domain, domain));
  const nextExcluded = alreadyExcluded
    ? current.excluded
    : [
        ...current.excluded,
        {
          domain,
          ...(rawDomainOrUrl.trim().includes("://") ? { url: rawDomainOrUrl.trim() } : {}),
          excludedAt: nowIso,
          via
        }
      ];

  const saved = await saveBrandCompetitors(rootDir, brandSlug, {
    targets: remainingTargets,
    excluded: nextExcluded,
    lastDiscoveryAt: current.lastDiscoveryAt
  });
  void crypto;
  return {
    removedCount,
    excludedDomain: domain,
    competitors: saved
  };
}

registerTelegramCompetitorExcludeHook(async (rootDir, brandSlug, rawDomainOrUrl) =>
  excludeCompetitorByOwner(rootDir, brandSlug, rawDomainOrUrl, "TELEGRAM_OWNER")
);
