import fs from "node:fs/promises";
import path from "node:path";
import { BrandContextSchema } from "../schemas/brand-context.schema.js";

export interface BrainLintIssue {
  code:
    | "INVALID_BRAND_CONTEXT_SCHEMA"
    | "SKU_PRICE_MISMATCH"
    | "MISSING_SKU_IN_SSOT"
    | "CHAT_KB_PRICE_MISMATCH";
  message: string;
  filePath: string;
}

export interface BrainLintReport {
  clean: boolean;
  issues: BrainLintIssue[];
}

function parseSsotPrices(markdown: string): Map<string, number> {
  const map = new Map<string, number>();
  const lines = markdown.split(/\r?\n/);
  const skuLineRegex = /SKU:\s*`?([A-Za-z0-9_-]+)`?.*?(?:Giá bán|Price):\s*`?([\d.,]+)`?/i;

  for (const line of lines) {
    const match = skuLineRegex.exec(line);
    if (match && match[1] && match[2]) {
      const numeric = Number(match[2].replace(/[.,]/g, ""));
      if (!Number.isNaN(numeric)) {
        map.set(match[1], numeric);
      }
    }
  }
  return map;
}

export async function runBrainLint(brandRoot: string): Promise<BrainLintReport> {
  const issues: BrainLintIssue[] = [];
  const contextPath = path.join(brandRoot, "dist", "brand_context.json");
  const ssotPricingPath = path.join(brandRoot, "ssot", "02-products-pricing-margins.md");
  const chatPricingPath = path.join(brandRoot, "dist", "all1-chat-kb", "pricing-skus.json");

  let contextRaw: string;
  try {
    contextRaw = await fs.readFile(contextPath, "utf8");
  } catch {
    return { clean: true, issues: [] };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(contextRaw);
  } catch {
    issues.push({
      code: "INVALID_BRAND_CONTEXT_SCHEMA",
      message: "dist/brand_context.json is not valid JSON.",
      filePath: contextPath
    });
    return { clean: false, issues };
  }

  const validated = BrandContextSchema.safeParse(parsedJson);
  if (!validated.success) {
    issues.push({
      code: "INVALID_BRAND_CONTEXT_SCHEMA",
      message: validated.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
      filePath: contextPath
    });
    return { clean: false, issues };
  }

  const context = validated.data;

  try {
    const ssotMd = await fs.readFile(ssotPricingPath, "utf8");
    const ssotPrices = parseSsotPrices(ssotMd);

    for (const product of context.products) {
      const ssotPrice = ssotPrices.get(product.sku);
      if (ssotPrice === undefined) {
        issues.push({
          code: "MISSING_SKU_IN_SSOT",
          message: `SKU "${product.sku}" exists in brand_context.json (${product.sellingPriceVnd}) but not found in 02-products-pricing-margins.md.`,
          filePath: ssotPricingPath
        });
      } else if (ssotPrice !== product.sellingPriceVnd) {
        issues.push({
          code: "SKU_PRICE_MISMATCH",
          message: `SKU "${product.sku}" price mismatch: SSOT has ${ssotPrice} VND vs brand_context.json has ${product.sellingPriceVnd} VND.`,
          filePath: ssotPricingPath
        });
      }
    }
  } catch {
    // SSOT file optional until compiled
  }

  try {
    const chatRaw = await fs.readFile(chatPricingPath, "utf8");
    const chatSkus = JSON.parse(chatRaw) as Array<{ sku: string; sellingPriceVnd: number }>;
    for (const chatSku of chatSkus) {
      const ctxSku = context.products.find((p) => p.sku === chatSku.sku);
      if (ctxSku && ctxSku.sellingPriceVnd !== chatSku.sellingPriceVnd) {
        issues.push({
          code: "CHAT_KB_PRICE_MISMATCH",
          message: `SKU "${chatSku.sku}" mismatch between ALL1 Chat KB (${chatSku.sellingPriceVnd}) and brand_context.json (${ctxSku.sellingPriceVnd}).`,
          filePath: chatPricingPath
        });
      }
    }
  } catch {
    // Chat KB optional until exported
  }

  return {
    clean: issues.length === 0,
    issues
  };
}
