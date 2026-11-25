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

async function defaultCrawlWebsite(url: string): Promise<string> {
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
      return stripHtmlTags(stdout);
    }
  } catch {
    // Fallback to standard HTTP fetch if WSL Lightpanda is unavailable on client machine
  }

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    const html = await res.text();
    return stripHtmlTags(html);
  } catch {
    return "";
  }
}

function extractSkusFromText(text: string, source: "input_file" | "website"): ScannedSkuCandidate[] {
  const results: ScannedSkuCandidate[] = [];
  const regex =
    /SKU:\s*`?([A-Za-z0-9_-]+)`?(?:[^|\n]*?Tên:\s*([^|\n]+))?[^\n]*?(?:Giá bán|Price):\s*`?([\d.,]+)`?/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const sku = match[1]?.trim();
    const name = match[2]?.trim() || sku || "Sản phẩm";
    const priceRaw = match[3]?.replace(/[.,]/g, "") ?? "0";
    const priceVnd = Number(priceRaw);
    if (sku && !Number.isNaN(priceVnd) && priceVnd > 0) {
      results.push({ sku, name, priceVnd, source });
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
    const crawlFn = opts.crawler ?? defaultCrawlWebsite;
    webText = await crawlFn(opts.websiteUrl);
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
