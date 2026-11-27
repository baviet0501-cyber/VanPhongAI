import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { ComplianceLevel } from "../schemas/brand-context.schema.js";

const execFileAsync = promisify(execFile);

export type DetectedIndustryHint =
  | "FAST_RETAIL"
  | "HIGH_TICKET_SERVICE"
  | "REPEAT_ECOM_COSMETICS_HEALTH"
  | "B2B_WHOLESALE_FACTORY"
  | "SAAS_TECH"
  | "HYBRID_ECOM_AND_B2B"
  | "UNKNOWN";

export interface ScannedSkuCandidate {
  sku: string;
  name: string;
  priceVnd: number;
  source: "input_file" | "website";
}

export interface BrandAuditCard {
  isZeroData: boolean;
  brandNameCandidate: string | null;
  uspCandidate: string | null;
  detectedIndustryHint: DetectedIndustryHint;
  complianceLevel: ComplianceLevel;
  primaryHexCandidate: string | null;
  scannedSkus: ScannedSkuCandidate[];
  proofCandidates: string[];
  conflicts: string[];
  weakPositioningWarnings: string[];
}

function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function defaultFetchRawHtml(url: string): Promise<string> {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return "";
    }
  } catch {
    return "";
  }

  // Optional Firecrawl Cloud/Local endpoint if configured by power users
  if (process.env.FIRECRAWL_API_KEY) {
    try {
      const fcUrl = process.env.FIRECRAWL_BASE_URL ?? "https://api.firecrawl.dev/v1/scrape";
      const fcRes = await fetch(fcUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${process.env.FIRECRAWL_API_KEY}`
        },
        body: JSON.stringify({ url, formats: ["html"] }),
        signal: AbortSignal.timeout(9000)
      });
      if (fcRes.ok) {
        const fcJson = (await fcRes.json()) as { data?: { html?: string } };
        if (fcJson.data?.html) return fcJson.data.html;
      }
    } catch {
      // Fallback to Lightpanda / HTTP below
    }
  }

  try {
    const { stdout } = await execFileAsync(
      "wsl",
      [
        "-d",
        "kali-linux",
        "--",
        "env",
        "LIGHTPANDA_DISABLE_TELEMETRY=true",
        "/root/.local/bin/lightpanda",
        "fetch",
        "--dump",
        url
      ],
      { timeout: 10000 }
    );
    if (stdout && stdout.trim().length > 0) {
      return stdout;
    }
  } catch {
    // Fallback to standard HTTP fetch if WSL Lightpanda is unavailable on client machine
  }

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    return await res.text();
  } catch {
    return "";
  }
}

async function defaultCrawlWebsite(url: string): Promise<string> {
  const raw = await defaultFetchRawHtml(url);
  return stripHtmlTags(raw);
}

/**
 * Distilled from Firecrawl `map` concept running zero-cost over Lightpanda/HTML:
 * Discovers up to 3 high-signal internal money pages (pricing, products, policies) from root HTML.
 */
export function discoverPriorityBrandSubpages(baseUrl: string, rawHtml: string): string[] {
  let rootOrigin: string;
  try {
    rootOrigin = new URL(baseUrl).origin;
  } catch {
    return [];
  }

  const priorityRx =
    /(?:bang-gia|gia-dich-vu|pricing|san-pham|products|cua-hang|shop|dich-vu|chinh-sach|policy|doi-tra|bao-hanh|gioi-thieu|about)/i;
  const hrefRegex = /href=["']([^"'#]+)["']/gi;
  const found = new Set<string>();
  let match: RegExpExecArray | null;

  while ((match = hrefRegex.exec(rawHtml)) !== null) {
    const href = match[1]?.trim();
    if (!href || href.startsWith("mailto:") || href.startsWith("tel:") || href.startsWith("javascript:")) {
      continue;
    }
    try {
      const resolved = new URL(href, baseUrl);
      if (resolved.origin !== rootOrigin) continue;
      if (resolved.href.replace(/\/$/, "") === baseUrl.replace(/\/$/, "")) continue;
      if (priorityRx.test(resolved.pathname)) {
        found.add(resolved.href);
        if (found.size >= 3) break;
      }
    } catch {
      // Ignore malformed href
    }
  }

  return Array.from(found);
}

export function extractSkusFromText(
  text: string,
  source: "input_file" | "website"
): ScannedSkuCandidate[] {
  const results: ScannedSkuCandidate[] = [];
  const lines = text.split(/\r?\n/);
  const withSkuRegex =
    /SKU:\s*`?([A-Za-z0-9_-]+)`?(?:[^\n]*?(?:Tên|Name):\s*([^|\n]+))?[^\n]*?(?:Giá bán|Giá|Price):\s*`?([\d.,]+)`?/i;
  const nameOnlyRegex =
    /(?:^|[-*•|])\s*(?:Tên|Name):\s*(.+?)\s*(?:\||—|–|,|;)\s*(?:Giá bán|Giá|Price):\s*`?([\d.,]+)`?/i;

  for (const line of lines) {
    const skuMatch = withSkuRegex.exec(line);
    if (skuMatch) {
      const sku = skuMatch[1]?.trim();
      const cleanedName = skuMatch[2]?.trim().replace(/^`+|`+$/g, "");
      const name = cleanedName || sku || "Sản phẩm";
      const priceRaw = skuMatch[3]?.replace(/[.,]/g, "") ?? "0";
      const priceVnd = Number(priceRaw);
      if (sku && !Number.isNaN(priceVnd) && priceVnd > 0) {
        results.push({ sku, name, priceVnd, source });
      }
      continue;
    }

    const nameMatch = nameOnlyRegex.exec(line);
    if (nameMatch) {
      const cleanedName = nameMatch[1]?.trim().replace(/^`+|`+$/g, "");
      const priceRaw = nameMatch[2]?.replace(/[.,]/g, "") ?? "0";
      const priceVnd = Number(priceRaw);
      if (cleanedName && !Number.isNaN(priceVnd) && priceVnd > 0) {
        const autoSku = `SKU-${String(results.length + 1).padStart(2, "0")}`;
        results.push({ sku: autoSku, name: cleanedName, priceVnd, source });
      }
    }
  }
  return results;
}

function classifyIndustryAndCompliance(combinedText: string): {
  hint: DetectedIndustryHint;
  compliance: ComplianceLevel;
} {
  const lower = combinedText.toLowerCase();

  const isB2B = /(nhà xưởng|gia công|oem|odm|bán sỉ|đại lý|moq|phân phối sỉ)/i.test(lower);
  const isRepeatEcom = /(mỹ phẩm|serum|kem dưỡng|dầu mụn|thực phẩm sức khỏe|tpcn|mua lặp lại)/i.test(lower);
  const isHighTicket = /(nha khoa|spa|thẩm mỹ|bất động sản|bđs|nội thất|du học|khóa học chuyên sâu)/i.test(lower);
  const isSaas = /(saas|phần mềm|ứng dụng|app công nghệ|thuê bao hàng tháng|cloud)/i.test(lower);
  const isFastRetail = /(thời trang|áo|quần|giày|gia dụng|phụ kiện|túi xách)/i.test(lower);

  const isStrictCompliance =
    /(mỹ phẩm|serum|mụn|da liễu|nha khoa|spa|thẩm mỹ|tpcn|thực phẩm sức khỏe|giảm cân|tài chính|bất động sản)/i.test(
      lower
    );

  let hint: DetectedIndustryHint = "UNKNOWN";
  if (isB2B && (isRepeatEcom || isFastRetail)) {
    hint = "HYBRID_ECOM_AND_B2B";
  } else if (isB2B) {
    hint = "B2B_WHOLESALE_FACTORY";
  } else if (isRepeatEcom) {
    hint = "REPEAT_ECOM_COSMETICS_HEALTH";
  } else if (isHighTicket) {
    hint = "HIGH_TICKET_SERVICE";
  } else if (isSaas) {
    hint = "SAAS_TECH";
  } else if (isFastRetail) {
    hint = "FAST_RETAIL";
  }

  return {
    hint,
    compliance: isStrictCompliance ? "R1_STRICT" : "R2_STANDARD"
  };
}

export async function runBrandAutoRecon(
  brandRoot: string,
  opts?: {
    websiteUrl?: string;
    crawler?: (url: string) => Promise<string>;
    rawHtmlCrawler?: (url: string) => Promise<string>;
  }
): Promise<BrandAuditCard> {
  const inputDir = path.join(brandRoot, "input");
  let entries: string[] = [];
  try {
    entries = await fs.readdir(inputDir);
  } catch {
    entries = [];
  }

  const allowedExt = new Set([".md", ".txt", ".json", ".csv"]);
  const fileTexts: string[] = [];
  for (const name of entries) {
    const ext = path.extname(name).toLowerCase();
    if (allowedExt.has(ext)) {
      const content = await fs.readFile(path.join(inputDir, name), "utf8");
      if (content.trim().length > 0) {
        fileTexts.push(content);
      }
    }
  }

  let webText = "";
  if (opts?.websiteUrl) {
    if (opts.crawler) {
      webText = await opts.crawler(opts.websiteUrl);
    } else {
      const fetchHtml = opts.rawHtmlCrawler ?? defaultFetchRawHtml;
      const rootHtml = await fetchHtml(opts.websiteUrl);
      const subUrls = discoverPriorityBrandSubpages(opts.websiteUrl, rootHtml);
      const subHtmls = await Promise.all(subUrls.map((u) => fetchHtml(u)));
      webText = [rootHtml, ...subHtmls].map(stripHtmlTags).filter(Boolean).join("\n");
    }
  }

  const combinedInputText = fileTexts.join("\n");
  const allText = `${combinedInputText}\n${webText}`.trim();

  if (allText.length === 0) {
    return {
      isZeroData: true,
      brandNameCandidate: null,
      uspCandidate: null,
      detectedIndustryHint: "UNKNOWN",
      complianceLevel: "R2_STANDARD",
      primaryHexCandidate: null,
      scannedSkus: [],
      proofCandidates: [],
      conflicts: [],
      weakPositioningWarnings: ["Chưa có tài liệu sản phẩm hoặc website để khảo sát trước."]
    };
  }

  const brandMatch = /(?:Thương hiệu|Brand):\s*([^\r\n]+)/i.exec(allText);
  const uspMatch = /USP:\s*([^\r\n]+)/i.exec(allText);
  const hexMatch = /(#[0-9A-Fa-f]{6})\b/.exec(allText);
  const proofMatches = Array.from(allText.matchAll(/(?:Bằng chứng|Proof):\s*([^\r\n]+)/gi)).map(
    (m) => m[1]!.trim()
  );

  const fileSkus = extractSkusFromText(combinedInputText, "input_file");
  const webSkus = extractSkusFromText(webText, "website");

  const conflicts: string[] = [];
  for (const fSku of fileSkus) {
    const wSku = webSkus.find((w) => w.sku === fSku.sku);
    if (wSku && wSku.priceVnd !== fSku.priceVnd) {
      conflicts.push(
        `Mâu thuẫn giá SKU ${fSku.sku}: File nội bộ ghi ${fSku.priceVnd} VND nhưng Website ghi ${wSku.priceVnd} VND.`
      );
    }
  }

  const mergedSkusMap = new Map<string, ScannedSkuCandidate>();
  for (const w of webSkus) mergedSkusMap.set(w.sku, w);
  for (const f of fileSkus) mergedSkusMap.set(f.sku, f); // internal file takes precedence

  const weakPositioningWarnings: string[] = [];
  if (!uspMatch) {
    weakPositioningWarnings.push(
      "Chưa tìm thấy tuyên bố điểm khác biệt độc nhất (USP) sắc nét — gợi ý dùng phương án chuẩn hóa của AI."
    );
  }

  const { hint, compliance } = classifyIndustryAndCompliance(allText);

  return {
    isZeroData: false,
    brandNameCandidate: brandMatch?.[1]?.trim() ?? null,
    uspCandidate: uspMatch?.[1]?.trim() ?? null,
    detectedIndustryHint: hint,
    complianceLevel: compliance,
    primaryHexCandidate: hexMatch?.[1] ?? null,
    scannedSkus: Array.from(mergedSkusMap.values()),
    proofCandidates: proofMatches,
    conflicts,
    weakPositioningWarnings
  };
}
