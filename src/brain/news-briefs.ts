import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { resolveBrandPath } from "./vault.js";
import { domainMatchesRule, normalizeDomain } from "./competitors-registry.js";
import {
  readPublicPage,
  type PublicPageReaderOptions
} from "../bridges/public-page-reader.js";
import {
  OptionalTelegramAdapter,
  registerTelegramNewsSourceExcludeHook
} from "../autopilot/telegram-adapter.js";
import { readGlobalConnections } from "../office-server/connections-manager.js";

export const NEWS_MAX_AGE_DAYS = 7;
export const NEWS_MAX_FIELD_CHARS = 300;

export const DEFAULT_NEWS_SENSITIVE_KEYWORDS: string[] = [
  "tai nạn",
  "tử vong",
  "qua đời",
  "thiệt mạng",
  "thương vong",
  "thiên tai",
  "bão lũ",
  "lũ quét",
  "sạt lở",
  "động đất",
  "hỏa hoạn",
  "cháy nổ",
  "chiến tranh",
  "xung đột vũ trang",
  "bầu cử",
  "chính trị",
  "biểu tình",
  "khủng bố",
  "án mạng"
];

export const DEFAULT_TRUSTED_MEDICAL_DOMAINS: string[] = [
  "*.gov.vn",
  "gov.vn",
  "*.who.int",
  "who.int"
];

export const NewsSourceExcludedEntrySchema = z.object({
  domain: z.string().min(1),
  url: z.string().optional(),
  excludedAt: z.string(),
  via: z.enum(["OWNER_UI", "TELEGRAM_OWNER"])
});

export type NewsSourceExcludedEntry = z.infer<typeof NewsSourceExcludedEntrySchema>;

export const BrandNewsSourcesFileSchema = z.object({
  excluded: z.array(NewsSourceExcludedEntrySchema)
});

export type BrandNewsSourcesFile = z.infer<typeof BrandNewsSourcesFileSchema>;

export const NewsSubmitBriefCandidateSchema = z.object({
  url: z.string().min(1),
  title: z.string().min(1),
  publishedAt: z.string().min(1),
  quote: z.string().min(1),
  summary: z.string().min(1),
  angle: z.string().min(1)
});

export const NewsSubmitBriefInputSchema = z.object({
  items: z.array(NewsSubmitBriefCandidateSchema).min(1).max(15)
});

export const VerifiedNewsBriefItemSchema = z.object({
  url: z.string().url(),
  domain: z.string().min(1),
  title: z.string().min(1),
  publishedAt: z.string().min(1),
  quote: z.string().min(20).max(NEWS_MAX_FIELD_CHARS),
  summary: z.string().min(1).max(NEWS_MAX_FIELD_CHARS),
  angle: z.string().min(1),
  usableForContent: z.boolean(),
  usableForNumbers: z.boolean(),
  sensitiveMatchedKeyword: z.string().optional(),
  medicalNumbersRestricted: z.boolean().optional(),
  sha256: z.string().min(8)
});

export type VerifiedNewsBriefItem = z.infer<typeof VerifiedNewsBriefItemSchema>;

export const DailyNewsBriefFileSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  generatedAt: z.string(),
  sourceSnapshotPath: z.string(),
  items: z.array(VerifiedNewsBriefItemSchema),
  rejected: z.array(
    z.object({
      url: z.string(),
      reasonCode: z.string(),
      detail: z.string()
    })
  )
});

export type DailyNewsBriefFile = z.infer<typeof DailyNewsBriefFileSchema>;

/**
 * Formats `YYYY-MM-DD` strictly in `UTC+07:00` (Bangkok/Hanoi/Jakarta) regardless of host OS timezone.
 */
export function todayYmdUtc7(now = new Date()): string {
  return new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
}

function normalizeWhitespace(s: string): string {
  return s.normalize("NFC").replace(/\s+/g, " ").trim();
}

function domainMatchesWildcardOrBase(candidateDomain: string, pattern: string): boolean {
  const cleanPattern = pattern.trim().toLowerCase().replace(/^\*\./, "");
  return domainMatchesRule(candidateDomain, cleanPattern);
}

function detectSensitiveKeyword(
  combinedText: string,
  keywords: string[]
): string | undefined {
  const haystack = normalizeWhitespace(combinedText).toLowerCase();
  for (const kw of keywords) {
    const cleanKw = normalizeWhitespace(kw).toLowerCase();
    if (cleanKw && haystack.includes(cleanKw)) {
      return cleanKw;
    }
  }
  return undefined;
}

const MEDICAL_TOPIC_REGEX =
  /(y tế|sức khỏe|bệnh|viêm|mụn|da liễu|dị ứng|kháng sinh|điều trị|lâm sàng|dịch bệnh|vaccine|vắc[\s-]?xin|thuốc|bác sĩ|bệnh viện|ung thư|tiểu đường|tim mạch|nhiễm trùng|ca mắc|biến chứng)/i;

function hasHealthOrMedicalNumbers(text: string): boolean {
  if (!/\d/.test(text)) return false;
  return MEDICAL_TOPIC_REGEX.test(text);
}

export async function readBrandNewsSources(
  rootDir: string,
  brandSlug: string
): Promise<{ exists: boolean; data: BrandNewsSourcesFile }> {
  const filePath = resolveBrandPath(rootDir, brandSlug, "news-sources.json");
  try {
    const raw = await fs.readFile(filePath, "utf8");
    const parsed = BrandNewsSourcesFileSchema.parse(JSON.parse(raw));
    return { exists: true, data: parsed };
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === "ENOENT") {
      return { exists: false, data: { excluded: [] } };
    }
    throw err;
  }
}

export async function excludeNewsSourceByOwner(
  rootDir: string,
  brandSlug: string,
  rawDomainOrUrl: string,
  via: "OWNER_UI" | "TELEGRAM_OWNER"
): Promise<{ excludedDomain: string; newsSources: BrandNewsSourcesFile }> {
  const domain = normalizeDomain(rawDomainOrUrl);
  if (!domain || !domain.includes(".")) {
    throw new Error(
      `INVALID_NEWS_SOURCE_DOMAIN: Giá trị "${rawDomainOrUrl}" không phải tên miền hoặc URL hợp lệ.`
    );
  }
  const { data: current } = await readBrandNewsSources(rootDir, brandSlug);
  const alreadyExcluded = current.excluded.some((ex) => domainMatchesRule(ex.domain, domain));
  const next: BrandNewsSourcesFile = {
    excluded: alreadyExcluded
      ? current.excluded
      : [
          ...current.excluded,
          {
            domain,
            ...(rawDomainOrUrl.trim().includes("://") ? { url: rawDomainOrUrl.trim() } : {}),
            excludedAt: new Date().toISOString(),
            via
          }
        ]
  };
  const filePath = resolveBrandPath(rootDir, brandSlug, "news-sources.json");
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(next, null, 2) + "\n", "utf8");
  return { excludedDomain: domain, newsSources: next };
}

export async function checkNewsBriefDue(
  rootDir: string,
  brandSlug: string,
  now = new Date()
): Promise<{
  activeBrand: string;
  due: boolean;
  dateYmd: string;
  timezone: "UTC+07:00";
  briefPath: string | null;
}> {
  const dateYmd = todayYmdUtc7(now);
  const relPath = `campaigns/news-briefs/${dateYmd}.json`;
  const absPath = resolveBrandPath(rootDir, brandSlug, relPath);
  const exists = await fs
    .access(absPath)
    .then(() => true)
    .catch(() => false);
  return {
    activeBrand: brandSlug,
    due: !exists,
    dateYmd,
    timezone: "UTC+07:00",
    briefPath: exists ? relPath : null
  };
}

function isNewsSourceExcludedByOwner(
  url: string,
  domain: string,
  excluded: NewsSourceExcludedEntry[]
): boolean {
  const cleanUrl = url.trim().replace(/\/+$/, "").toLowerCase();
  return excluded.some((ex) => {
    if (ex.url && ex.url.trim().replace(/\/+$/, "").toLowerCase() === cleanUrl) {
      return true;
    }
    return domainMatchesRule(domain, ex.domain);
  });
}

export async function submitDailyNewsBrief(
  rootDir: string,
  brandSlug: string,
  rawInput: unknown,
  opts?: {
    pageReaderOptions?: PublicPageReaderOptions;
    nowDateFn?: () => Date;
    telegramApiBaseUrl?: string;
  }
) {
  const parsed = NewsSubmitBriefInputSchema.parse(rawInput);
  const now = (opts?.nowDateFn ?? (() => new Date()))();
  const nowIso = now.toISOString();
  const dateYmd = todayYmdUtc7(now);

  const [{ data: newsSources }, globalCfg] = await Promise.all([
    readBrandNewsSources(rootDir, brandSlug),
    readGlobalConnections(rootDir)
  ]);

  const sensitiveKeywords =
    globalCfg.newsSensitiveKeywords && globalCfg.newsSensitiveKeywords.length > 0
      ? globalCfg.newsSensitiveKeywords
      : DEFAULT_NEWS_SENSITIVE_KEYWORDS;

  const trustedMedicalDomains =
    globalCfg.newsTrustedMedicalDomains && globalCfg.newsTrustedMedicalDomains.length > 0
      ? globalCfg.newsTrustedMedicalDomains
      : DEFAULT_TRUSTED_MEDICAL_DOMAINS;

  const accepted: VerifiedNewsBriefItem[] = [];
  const rejected: Array<{ url: string; reasonCode: string; detail: string }> = [];
  const snapshotsMarkdownSections: string[] = [];

  for (const item of parsed.items) {
    const rawUrl = item.url.trim();
    const trimmedQuote = item.quote.trim();
    const trimmedSummary = item.summary.trim();
    const trimmedTitle = item.title.trim();
    const trimmedAngle = item.angle.trim();

    // 1. Strict length gate (<= 300 chars — prevent copying articles)
    if (trimmedSummary.length > NEWS_MAX_FIELD_CHARS) {
      rejected.push({
        url: rawUrl,
        reasonCode: "SUMMARY_EXCEEDS_300_CHARS",
        detail: `Tóm tắt (${trimmedSummary.length} ký tự) vượt quá giới hạn ${NEWS_MAX_FIELD_CHARS} ký tự.`
      });
      continue;
    }
    if (trimmedQuote.length > NEWS_MAX_FIELD_CHARS) {
      rejected.push({
        url: rawUrl,
        reasonCode: "QUOTE_EXCEEDS_300_CHARS",
        detail: `Trích dẫn (${trimmedQuote.length} ký tự) vượt quá giới hạn ${NEWS_MAX_FIELD_CHARS} ký tự.`
      });
      continue;
    }

    // 2. Published date within last 7 days
    const publishedMs = Date.parse(item.publishedAt.trim());
    if (!Number.isFinite(publishedMs)) {
      rejected.push({
        url: rawUrl,
        reasonCode: "INVALID_PUBLISHED_DATE",
        detail: `Ngày đăng "${item.publishedAt}" không đúng định dạng ISO.`
      });
      continue;
    }
    const ageMs = now.getTime() - publishedMs;
    if (ageMs > NEWS_MAX_AGE_DAYS * 86_400_000 || ageMs < -36 * 3600_000) {
      rejected.push({
        url: rawUrl,
        reasonCode: "PUBLISHED_OLDER_THAN_7_DAYS",
        detail: `Tin đăng ngày "${item.publishedAt}" nằm ngoài cửa sổ ${NEWS_MAX_AGE_DAYS} ngày gần nhất.`
      });
      continue;
    }

    // 3. URL & Owner-excluded news source check
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      rejected.push({
        url: rawUrl,
        reasonCode: "SSRF_BLOCKED",
        detail: "URL bản tin không hợp lệ."
      });
      continue;
    }
    if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
      rejected.push({
        url: rawUrl,
        reasonCode: "SSRF_BLOCKED",
        detail: `Giao thức "${parsedUrl.protocol}" bị chặn.`
      });
      continue;
    }
    const initialDomain = normalizeDomain(parsedUrl.hostname);
    if (isNewsSourceExcludedByOwner(rawUrl, initialDomain, newsSources.excluded)) {
      rejected.push({
        url: rawUrl,
        reasonCode: "EXCLUDED_NEWS_SOURCE",
        detail: `Nguồn tin "${initialDomain}" nằm trong danh sách Chủ đã gạch (/bonguon).`
      });
      continue;
    }

    // 4. Read public page & check post-redirect domain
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
    if (isNewsSourceExcludedByOwner(readRes.finalUrl, finalDomain, newsSources.excluded)) {
      rejected.push({
        url: rawUrl,
        reasonCode: "EXCLUDED_NEWS_SOURCE",
        detail: `Nguồn đích "${finalDomain}" nằm trong danh sách Chủ đã gạch (/bonguon).`
      });
      continue;
    }

    // 5. Verbatim quote check (>= 20 chars, >= 4 words, exact match in fetched page)
    if (trimmedQuote.length < 20) {
      rejected.push({
        url: rawUrl,
        reasonCode: "QUOTE_TOO_SHORT",
        detail: "Trích dẫn (quote) phải có tối thiểu 20 ký tự."
      });
      continue;
    }
    if (trimmedQuote.split(/\s+/).filter(Boolean).length < 4) {
      rejected.push({
        url: rawUrl,
        reasonCode: "QUOTE_TOO_FEW_WORDS",
        detail: "Trích dẫn (quote) phải có tối thiểu 4 từ."
      });
      continue;
    }
    if (!normalizeWhitespace(readRes.text).includes(normalizeWhitespace(trimmedQuote))) {
      rejected.push({
        url: rawUrl,
        reasonCode: "QUOTE_NOT_VERBATIM",
        detail: "Trích dẫn không nằm nguyên văn trong trang nguồn."
      });
      continue;
    }

    // 6. Content & medical-statistics flags
    const combinedForSensitive = `${trimmedTitle} ${trimmedSummary} ${trimmedQuote} ${trimmedAngle}`;
    const matchedSensitive = detectSensitiveKeyword(combinedForSensitive, sensitiveKeywords);
    const usableForContent = !matchedSensitive;

    const combinedForMedical = `${trimmedTitle} ${trimmedSummary} ${trimmedQuote}`;
    const hasMedStats = hasHealthOrMedicalNumbers(combinedForMedical);
    const isTrustedMedDomain = trustedMedicalDomains.some((pat) =>
      domainMatchesWildcardOrBase(finalDomain, pat)
    );
    const usableForNumbers = hasMedStats ? isTrustedMedDomain : true;

    const verifiedItem: VerifiedNewsBriefItem = {
      url: readRes.finalUrl,
      domain: finalDomain,
      title: trimmedTitle,
      publishedAt: item.publishedAt.trim(),
      quote: trimmedQuote,
      summary: trimmedSummary,
      angle: trimmedAngle,
      usableForContent,
      usableForNumbers,
      ...(matchedSensitive ? { sensitiveMatchedKeyword: matchedSensitive } : {}),
      ...(hasMedStats && !isTrustedMedDomain ? { medicalNumbersRestricted: true } : {}),
      sha256: readRes.sha256
    };
    accepted.push(verifiedItem);

    snapshotsMarkdownSections.push(
      [
        `## ${accepted.length}. ${trimmedTitle}`,
        `- URL: ${readRes.finalUrl}`,
        `- Domain: \`${finalDomain}\``,
        `- PublishedAt: ${item.publishedAt.trim()}`,
        `- FetchedAt: ${readRes.fetchedAt}`,
        `- SHA256: \`${readRes.sha256}\``,
        `- UsableForContent: \`${usableForContent}\` · UsableForNumbers: \`${usableForNumbers}\``,
        "",
        "### Bản chụp nội dung đã làm sạch",
        readRes.text.slice(0, 8_000).trim(),
        ""
      ].join("\n")
    );
  }

  let sourceSnapshotPath: string | null = null;
  let briefPath: string | null = null;

  if (accepted.length > 0) {
    sourceSnapshotPath = `sources/news/${dateYmd}.md`;
    briefPath = `campaigns/news-briefs/${dateYmd}.json`;

    const sourceAbs = resolveBrandPath(rootDir, brandSlug, sourceSnapshotPath);
    const briefAbs = resolveBrandPath(rootDir, brandSlug, briefPath);
    await Promise.all([
      fs.mkdir(path.dirname(sourceAbs), { recursive: true }),
      fs.mkdir(path.dirname(briefAbs), { recursive: true })
    ]);

    const snapshotDoc = [
      `# Bản Chụp Nguồn Tin Ngành (${dateYmd}) — ${brandSlug}`,
      "",
      ...snapshotsMarkdownSections
    ].join("\n");

    const briefDoc: DailyNewsBriefFile = {
      date: dateYmd,
      generatedAt: nowIso,
      sourceSnapshotPath,
      items: accepted,
      rejected
    };

    await Promise.all([
      fs.writeFile(sourceAbs, snapshotDoc, "utf8"),
      fs.writeFile(briefAbs, JSON.stringify(briefDoc, null, 2) + "\n", "utf8")
    ]);

    const telegram = new OptionalTelegramAdapter(globalCfg.telegram, {
      apiBaseUrl: opts?.telegramApiBaseUrl
    });
    const usableCount = accepted.filter((i) => i.usableForContent).length;
    const digest = [
      `📰 [${brandSlug}] Bản tin ngành ngày ${dateYmd} (${accepted.length} tin đạt kiểm, ${usableCount} tin dùng được cho content):`,
      ...accepted.map(
        (it, idx) =>
          `${idx + 1}. [${it.usableForContent ? "OK" : "NHẠY CẢM - KHÔNG VIẾT BÀI"}] ${it.title} (${it.domain}) — ${it.url}`
      ),
      `Nếu nguồn tin nào không phù hợp, gõ: /bonguon <ten-mien>`
    ].join("\n");
    await telegram.sendPlainDigestIfEnabled(digest).catch(() => undefined);
  }

  return {
    activeBrand: brandSlug,
    date: dateYmd,
    acceptedCount: accepted.length,
    usableForContentCount: accepted.filter((i) => i.usableForContent).length,
    rejectedCount: rejected.length,
    sourceSnapshotPath,
    briefPath,
    items: accepted,
    rejected
  };
}

/**
 * Pure read-only helper for `content_context`:
 * Returns the latest daily news brief filtered strictly to `usableForContent: true`,
 * while preserving `usableForNumbers` flags so `noi-dung` never cites unverified medical numbers.
 */
export async function readLatestUsableNewsBriefForContent(
  rootDir: string,
  brandSlug: string
): Promise<{
  date: string;
  generatedAt: string;
  items: Array<
    VerifiedNewsBriefItem & {
      numbersPolicyNote?: string;
    }
  >;
} | null> {
  const briefsDirAbs = resolveBrandPath(rootDir, brandSlug, "campaigns/news-briefs");
  let files: string[];
  try {
    files = (await fs.readdir(briefsDirAbs))
      .filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f))
      .sort()
      .reverse();
  } catch {
    return null;
  }
  const latestFile = files[0];
  if (!latestFile) return null;

  try {
    const raw = await fs.readFile(path.join(briefsDirAbs, latestFile), "utf8");
    const parsed = DailyNewsBriefFileSchema.parse(JSON.parse(raw));
    const safeItems = parsed.items
      .filter((item) => item.usableForContent === true)
      .map((item) => ({
        ...item,
        ...(!item.usableForNumbers
          ? {
              numbersPolicyNote:
                "KHÔNG ĐƯỢC trích dẫn số liệu / phần trăm sức khỏe - y tế từ tin này (nguồn ngoài danh sách chính thống *.gov.vn / who.int)."
            }
          : {})
      }));
    return {
      date: parsed.date,
      generatedAt: parsed.generatedAt,
      items: safeItems
    };
  } catch {
    return null;
  }
}

registerTelegramNewsSourceExcludeHook(async (rootDir, brandSlug, rawDomainOrUrl) =>
  excludeNewsSourceByOwner(rootDir, brandSlug, rawDomainOrUrl, "TELEGRAM_OWNER")
);
