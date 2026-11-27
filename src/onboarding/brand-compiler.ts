import fs from "node:fs/promises";
import path from "node:path";
import {
  BrandContextSchema,
  BrandManifestSchema,
  type BrandContext,
  type BrandManifest,
  type BusinessModel,
  type EconomicMetricOrigin,
  type EconomicMetricOrigins,
  type IndustryPack
} from "../schemas/brand-context.schema.js";
import { calcOrderUnitEconomics } from "../engines/economics.js";
import type { BrandAuditCard } from "./auto-recon.js";
import {
  SUGGESTED_INDUSTRY_PACK_BY_BUSINESS_MODEL,
  buildFunnelBlueprintForHint,
  buildFunnelBlueprintForIndustryPack
} from "./funnel-selector.js";

export interface BusinessModelCostProfile {
  businessModel: BusinessModel;
  labelVi: string;
  rateLabelVi: string;
  defaultCogsRatio: number;
  defaultReturnOrCancelRate: number;
  packagingCostVnd: number;
  returnShippingFeeVnd: number;
  boxDamageCostVnd: number;
  taxRatio: number;
  defaultReplenishmentDays: number | null;
  suggestedIndustryPack: IndustryPack;
}

export const BUSINESS_MODEL_COST_PROFILES: Record<BusinessModel, BusinessModelCostProfile> = {
  PHYSICAL_COD: {
    businessModel: "PHYSICAL_COD",
    labelVi: "Hàng vật lý giao COD",
    rateLabelVi: "Tỷ lệ hoàn COD",
    defaultCogsRatio: 0.35,
    defaultReturnOrCancelRate: 0.1,
    packagingCostVnd: 5_000,
    returnShippingFeeVnd: 20_000,
    boxDamageCostVnd: 5_000,
    taxRatio: 0.015,
    defaultReplenishmentDays: null,
    suggestedIndustryPack: SUGGESTED_INDUSTRY_PACK_BY_BUSINESS_MODEL.PHYSICAL_COD
  },
  PHYSICAL_PREPAID: {
    businessModel: "PHYSICAL_PREPAID",
    labelVi: "Hàng vật lý thanh toán trước",
    rateLabelVi: "Tỷ lệ đổi/hoàn đơn trả trước",
    defaultCogsRatio: 0.35,
    defaultReturnOrCancelRate: 0.03,
    packagingCostVnd: 5_000,
    returnShippingFeeVnd: 0,
    boxDamageCostVnd: 0,
    taxRatio: 0.015,
    defaultReplenishmentDays: 30,
    suggestedIndustryPack: SUGGESTED_INDUSTRY_PACK_BY_BUSINESS_MODEL.PHYSICAL_PREPAID
  },
  DIGITAL_INSTANT: {
    businessModel: "DIGITAL_INSTANT",
    labelVi: "Sản phẩm số giao ngay",
    rateLabelVi: "Tỷ lệ hoàn tiền sản phẩm số",
    defaultCogsRatio: 0.25,
    defaultReturnOrCancelRate: 0.02,
    packagingCostVnd: 0,
    returnShippingFeeVnd: 0,
    boxDamageCostVnd: 0,
    taxRatio: 0.015,
    defaultReplenishmentDays: null,
    suggestedIndustryPack: SUGGESTED_INDUSTRY_PACK_BY_BUSINESS_MODEL.DIGITAL_INSTANT
  },
  SERVICE_BOOKING: {
    businessModel: "SERVICE_BOOKING",
    labelVi: "Dịch vụ đặt lịch",
    rateLabelVi: "Tỷ lệ hủy lịch / vắng mặt",
    defaultCogsRatio: 0.3,
    defaultReturnOrCancelRate: 0.15,
    packagingCostVnd: 0,
    returnShippingFeeVnd: 0,
    boxDamageCostVnd: 0,
    taxRatio: 0.015,
    defaultReplenishmentDays: null,
    suggestedIndustryPack: SUGGESTED_INDUSTRY_PACK_BY_BUSINESS_MODEL.SERVICE_BOOKING
  },
  SUBSCRIPTION: {
    businessModel: "SUBSCRIPTION",
    labelVi: "Gói thuê bao định kỳ",
    rateLabelVi: "Tỷ lệ hủy / hoàn kỳ đầu",
    defaultCogsRatio: 0.2,
    defaultReturnOrCancelRate: 0.05,
    packagingCostVnd: 0,
    returnShippingFeeVnd: 0,
    boxDamageCostVnd: 0,
    taxRatio: 0.015,
    defaultReplenishmentDays: 30,
    suggestedIndustryPack: SUGGESTED_INDUSTRY_PACK_BY_BUSINESS_MODEL.SUBSCRIPTION
  },
  B2B: {
    businessModel: "B2B",
    labelVi: "Bán sỉ / Hợp đồng B2B",
    rateLabelVi: "Tỷ lệ hủy / đổi trả đơn B2B",
    defaultCogsRatio: 0.55,
    defaultReturnOrCancelRate: 0.02,
    packagingCostVnd: 0,
    returnShippingFeeVnd: 0,
    boxDamageCostVnd: 0,
    taxRatio: 0.015,
    defaultReplenishmentDays: 45,
    suggestedIndustryPack: SUGGESTED_INDUSTRY_PACK_BY_BUSINESS_MODEL.B2B
  }
};

export interface StructuredProductSetupItem {
  sku?: string;
  name: string;
  priceVnd: number;
}

export interface QuizAnswers {
  brandSlug: string;
  brandNameOverride?: string;
  uspOverride?: string;
  productsOverride?: StructuredProductSetupItem[];
  businessModel?: BusinessModel;
  industryPackOverride?: IndustryPack;
  cogsRatio?: number;
  codReturnRate?: number;
  returnOrCancelRate?: number;
  replenishmentCycleDays?: number | null;
  economicOrigins?: Partial<EconomicMetricOrigins>;
  trackEconomicOrigins?: boolean;
  ahaMomentMilestone?: string | null;
  primaryConversionChannels?: Array<"ALL1_CHAT" | "SHOPEE_TIKTOK" | "WEB_CHECKOUT" | "B2B_PROPOSAL">;
  bannedWords?: string[];
  teamReviewerMode?: "SOLO_FOUNDER" | "SMALL_TEAM" | "FULL_TEAM";
}

export async function inspectUnconfirmedEconomicAssumptions(brandRoot: string): Promise<{
  count: number;
  fields: string[];
  summaryVi: string | null;
}> {
  try {
    const raw = JSON.parse(
      await fs.readFile(path.join(brandRoot, "dist", "brand_context.json"), "utf8")
    ) as {
      businessModel?: BusinessModel;
      economicMetricOrigins?: Partial<EconomicMetricOrigins>;
    };
    const origins = raw.economicMetricOrigins;
    if (!origins) {
      return { count: 0, fields: [], summaryVi: null };
    }
    const model: BusinessModel =
      raw.businessModel && raw.businessModel in BUSINESS_MODEL_COST_PROFILES
        ? raw.businessModel
        : "PHYSICAL_COD";
    const profile = BUSINESS_MODEL_COST_PROFILES[model];
    const fields: string[] = [];
    if (origins.cogsRatio === "GIA_DINH") fields.push("Giá vốn");
    if (origins.returnOrCancelRate === "GIA_DINH") fields.push(profile.rateLabelVi);
    if (origins.replenishmentCycleDays === "GIA_DINH") fields.push("Chu kỳ mua lại");
    if (fields.length === 0) {
      return { count: 0, fields: [], summaryVi: null };
    }
    return {
      count: fields.length,
      fields,
      summaryVi: `còn ${fields.length} số giả định chưa xác nhận (${fields.join(", ")}) — các số này quyết định trần CPA của Ads`
    };
  } catch {
    return { count: 0, fields: [], summaryVi: null };
  }
}

export function detectProductNameWarnings(
  products: ReadonlyArray<{ sku?: string; name?: string }>
): string[] {
  const warnings: string[] = [];
  for (let i = 0; i < products.length; i++) {
    const p = products[i]!;
    const sku = String(p.sku ?? "").trim();
    const name = String(p.name ?? "").trim();
    const label = sku || `#${i + 1}`;
    if (!name) {
      warnings.push(`Sản phẩm "${label}" đang để trống tên (EMPTY_PRODUCT_NAME).`);
    } else if (sku && name.toLowerCase() === sku.toLowerCase()) {
      warnings.push(
        `Sản phẩm "${sku}" có tên trùng hệt mã SKU ("${name}") — cần ghi tên đầy đủ để bài viết không bị gắn cờ kiểm chứng.`
      );
    }
  }
  return warnings;
}

export async function inspectBrandProductNameWarnings(brandRoot: string): Promise<string[]> {
  try {
    const rawJson = JSON.parse(
      await fs.readFile(path.join(brandRoot, "dist", "brand_context.json"), "utf8")
    ) as { products?: Array<{ sku?: string; name?: string }> };
    if (Array.isArray(rawJson.products)) {
      return detectProductNameWarnings(rawJson.products);
    }
  } catch {
    // Fallback to scanning ssot/02-products-pricing-margins.md if dist/brand_context.json is unreadable
  }

  try {
    const ssot02 = await fs.readFile(
      path.join(brandRoot, "ssot", "02-products-pricing-margins.md"),
      "utf8"
    );
    const items: Array<{ sku?: string; name?: string }> = [];
    for (const line of ssot02.split(/\r?\n/)) {
      if (!line.includes("SKU:")) continue;
      const skuMatch = /SKU:\s*`?([^|`\n]+)`?/i.exec(line);
      const nameMatch = /Tên:\s*([^|\n]*)/i.exec(line);
      if (skuMatch) {
        items.push({
          sku: skuMatch[1]?.trim() ?? "",
          name: nameMatch?.[1]?.trim() ?? ""
        });
      }
    }
    return detectProductNameWarnings(items);
  } catch {
    return [];
  }
}

function buildAgentManifest(
  brandSlug: string,
  industryPack: BrandContext["funnelBlueprint"]["industryPack"],
  mode: "SOLO_FOUNDER" | "SMALL_TEAM" | "FULL_TEAM"
): BrandManifest {
  const baseAgents = [
    "cao",
    "agent_01_brand_architect",
    "agent_02_competitor_spy",
    "agent_03_content_matrix",
    "agent_06_ads_performance"
  ];

  if (mode !== "SOLO_FOUNDER") {
    baseAgents.push("agent_05_browser_publisher");
  }
  if (mode === "FULL_TEAM") {
    baseAgents.push("agent_04_workflow_packager", "agent_07_08_chat_bowtie");
  }

  const permissions: BrandManifest["agentPermissions"] = {
    cao: {
      allowedSkills: [
        "cao-quiz-and-onboarding",
        "cao-skill-factory",
        "cao-goal-and-task-router",
        "cao-gatekeeper-3-tests",
        "cao-audit-lessons-and-roi"
      ],
      allowedTools: ["brand_switch", "brand_auto_recon", "brand_compile_context", "cao_route_goal", "cao_gatekeeper_check"],
      reviewerAgentId: "human_owner"
    },
    agent_01_brand_architect: {
      allowedSkills: [
        "brand-positioning-and-unit-economics",
        "icp-psychographics-and-jtbd",
        "brand-voice-visuals-and-legal-shield"
      ],
      allowedTools: ["brand_compile_context", "calc_unit_economics", "all1_chat_export_kb"],
      reviewerAgentId: "cao"
    },
    agent_02_competitor_spy: {
      allowedSkills: ["competitor-ad-and-funnel-teardown", "voc-pain-point-and-counter-angles"],
      allowedTools: ["competitor_recon"],
      reviewerAgentId: "agent_03_content_matrix"
    },
    agent_03_content_matrix: {
      allowedSkills: [
        "monthly-funnel-content-matrix",
        "hook-18-tactics-and-5-variants",
        "multi-channel-and-page-persona-adapter",
        "offer-b2b-proposal-and-sales-page-9",
        "workflow-storyboard-packager",
        "carousel-and-static-ad-architect"
      ],
      allowedTools: ["lint_copy_gates", "workflow_export_batch"],
      reviewerAgentId: "cao"
    },
    agent_04_workflow_packager: {
      allowedSkills: ["brand-motion-html-promo"],
      allowedTools: ["lint_copy_gates", "workflow_export_batch"],
      reviewerAgentId: "cao"
    },
    agent_05_browser_publisher: {
      allowedSkills: [
        "authorized-multipage-publisher",
        "kotler-5a-ask-first-comment-and-proof",
        "author-comment-reply-6-tier"
      ],
      allowedTools: ["lint_copy_gates", "all1_browser_publish"],
      reviewerAgentId: "cao"
    },
    agent_06_ads_performance: {
      allowedSkills: [
        "ad-creative-matrix-builder",
        "meta-ads-doctor-and-tcpl-scaler",
        "multi-platform-ads-audit-and-tiktok",
        "real-cash-sepay-and-roi-reconciler"
      ],
      allowedTools: ["calc_unit_economics", "meta_ads_diagnose", "brain_record_learning"],
      reviewerAgentId: "cao"
    }
  };

  return BrandManifestSchema.parse({
    brandSlug,
    createdAt: new Date().toISOString(),
    industryPack,
    activeAgents: baseAgents,
    agentPermissions: permissions
  });
}

export async function compileBrandBrain(
  brandRoot: string,
  audit: BrandAuditCard,
  answers: QuizAnswers
): Promise<{
  brandContextPath: string;
  manifestPath: string;
  activeAgents: string[];
  brandContext: BrandContext;
}> {
  const effectiveBusinessModel: BusinessModel = answers.businessModel ?? "PHYSICAL_COD";
  const costProfile = BUSINESS_MODEL_COST_PROFILES[effectiveBusinessModel];

  const blueprint = answers.industryPackOverride
    ? buildFunnelBlueprintForIndustryPack(answers.industryPackOverride)
    : answers.businessModel
      ? buildFunnelBlueprintForIndustryPack(costProfile.suggestedIndustryPack)
      : buildFunnelBlueprintForHint(audit);

  if (answers.replenishmentCycleDays !== undefined) {
    blueprint.replenishmentCycleDays = answers.replenishmentCycleDays;
  } else if (answers.businessModel && costProfile.defaultReplenishmentDays !== null) {
    blueprint.replenishmentCycleDays = costProfile.defaultReplenishmentDays;
  }
  if (answers.ahaMomentMilestone !== undefined) {
    blueprint.ahaMomentMilestone = answers.ahaMomentMilestone;
  }

  const explicitRate = answers.returnOrCancelRate ?? answers.codReturnRate;
  const cogsRatio = answers.cogsRatio ?? costProfile.defaultCogsRatio;
  const codReturnRate = explicitRate ?? costProfile.defaultReturnOrCancelRate;
  const usesMarketplace = (answers.primaryConversionChannels ?? []).includes("SHOPEE_TIKTOK");

  const shouldTrackOrigins = Boolean(
    answers.trackEconomicOrigins || answers.businessModel || answers.economicOrigins
  );
  const resolvedOrigins: EconomicMetricOrigins | undefined = shouldTrackOrigins
    ? {
        cogsRatio:
          answers.economicOrigins?.cogsRatio ??
          (answers.cogsRatio !== undefined ? "DU_KIEN" : "GIA_DINH"),
        returnOrCancelRate:
          answers.economicOrigins?.returnOrCancelRate ??
          (explicitRate !== undefined ? "DU_KIEN" : "GIA_DINH"),
        replenishmentCycleDays:
          answers.economicOrigins?.replenishmentCycleDays ??
          (answers.replenishmentCycleDays !== undefined ? "DU_KIEN" : "GIA_DINH")
      }
    : undefined;

  const rawSkus =
    answers.productsOverride && answers.productsOverride.length > 0
      ? answers.productsOverride.map((p, idx) => ({
          sku: p.sku?.trim() || `SKU-${String(idx + 1).padStart(2, "0")}`,
          name: p.name.trim(),
          priceVnd: Math.round(p.priceVnd),
          source: "input_file" as const
        }))
      : audit.scannedSkus.length > 0
        ? audit.scannedSkus
        : [{ sku: "SKU-MAIN-01", name: "Sản phẩm chủ lực", priceVnd: 299_000, source: "input_file" as const }];

  const products = rawSkus.map((item) => {
    const cogsVnd = Math.round(item.priceVnd * cogsRatio);
    const platformFeeVnd = usesMarketplace ? Math.round(item.priceVnd * 0.16) : 0;
    const taxVnd = Math.round(item.priceVnd * costProfile.taxRatio);
    const econ = calcOrderUnitEconomics({
      sellingPriceVnd: item.priceVnd,
      cogsVnd,
      platformFeeVnd,
      taxVnd,
      packagingCostVnd: costProfile.packagingCostVnd,
      codReturnRate,
      returnShippingFeeVnd: costProfile.returnShippingFeeVnd,
      boxDamageCostVnd: costProfile.boxDamageCostVnd
    });

    return {
      sku: item.sku,
      name: item.name,
      sellingPriceVnd: item.priceVnd,
      cogsVnd,
      expectedGrossMarginVnd: Math.round(econ.expectedGrossMarginPerPlacedOrderVnd),
      codReturnRate
    };
  });

  const brandName = answers.brandNameOverride ?? audit.brandNameCandidate ?? answers.brandSlug;
  const uspStatement =
    answers.uspOverride ??
    audit.uspCandidate ??
    `${brandName} giải quyết trực diện nhu cầu cốt lõi với chính sách bảo vệ rủi ro minh bạch.`;

  const brandContext = BrandContextSchema.parse({
    brandSlug: answers.brandSlug,
    brandName,
    updatedAt: new Date().toISOString(),
    uspStatement,
    businessModel: effectiveBusinessModel,
    ...(resolvedOrigins ? { economicMetricOrigins: resolvedOrigins } : {}),
    complianceLevel: audit.complianceLevel,
    funnelBlueprint: blueprint,
    products,
    icpSegments: [
      {
        name: "Khách hàng mục tiêu cốt lõi",
        corePains: ["Tốn thời gian và chi phí thử sai giải pháp cũ không hiệu quả"],
        buyingTriggers: ["Cần giải quyết dứt khoát vấn đề trong 14-30 ngày tới"],
        topObjections: ["Ngại chất lượng thực tế không giống quảng cáo", "So sánh giá với hàng đại trà"]
      }
    ],
    voiceAndVisuals: {
      pronouns: { brand: "Mình / Shop", customer: "Bạn" },
      toneKeywords: ["Thực tế", "Rõ ràng", "Tôn trọng sự thật"],
      bannedWords: answers.bannedWords ?? [],
      approvedLegalExceptions: [],
      hexColors: {
        primary: audit.primaryHexCandidate ?? "#0F172A",
        accent: "#2563EB",
        background: "#FFFFFF"
      },
      ttsVoicePreset: "vi-VN-Neural2-A",
      logoAssetPath: null
    },
    approvedProofSnippets: audit.proofCandidates,
    faqItems: [
      {
        question: "Chính sách đổi trả và bảo hành như thế nào?",
        answer: "Áp dụng theo đúng quy định niêm yết trong hồ sơ SSOT của thương hiệu."
      }
    ],
    officialPages: []
  });

  const ssotDir = path.join(brandRoot, "ssot");
  await fs.mkdir(ssotDir, { recursive: true });

  await Promise.all([
    fs.writeFile(
      path.join(ssotDir, "01-business-and-usp.md"),
      `# 01. Định Vị Thương Hiệu & Phễu Chủ Đạo\n- Thương hiệu: ${brandName}\n- USP: ${uspStatement}\n- Gói Phễu: ${blueprint.industryPack}\n`,
      "utf8"
    ),
    fs.writeFile(
      path.join(ssotDir, "02-products-pricing-margins.md"),
      [
        "# 02. Danh Mục Sản Phẩm, Bảng Giá & Biên Lãi Thực Tế",
        `- Loại hình kinh doanh: \`${effectiveBusinessModel}\` (${costProfile.labelVi}) | Gói phễu: \`${blueprint.industryPack}\``,
        `- Giá vốn bình quân: \`${Math.round(cogsRatio * 100)}%\`${resolvedOrigins ? ` [\`${resolvedOrigins.cogsRatio}\`]` : ""}`,
        `- ${costProfile.rateLabelVi}: \`${Math.round(codReturnRate * 100)}%\`${resolvedOrigins ? ` [\`${resolvedOrigins.returnOrCancelRate}\`]` : ""} (Đóng gói: \`${costProfile.packagingCostVnd}\` VND | Ship hoàn: \`${costProfile.returnShippingFeeVnd}\` VND | Hư hỏng hoàn: \`${costProfile.boxDamageCostVnd}\` VND)`,
        `- Chu kỳ mua lại / gia hạn: \`${blueprint.replenishmentCycleDays !== null ? `${blueprint.replenishmentCycleDays} ngày` : "Không cố định"}\`${resolvedOrigins ? ` [\`${resolvedOrigins.replenishmentCycleDays}\`]` : ""}`,
        "",
        ...products.map(
          (p) =>
            `- SKU: \`${p.sku}\` | Tên: ${p.name} | Giá bán: \`${p.sellingPriceVnd}\` VND | Lãi gộp kỳ vọng/đơn đặt: \`${p.expectedGrossMarginVnd}\` VND`
        )
      ].join("\n") + "\n",
      "utf8"
    ),
    fs.writeFile(
      path.join(ssotDir, "03-icp-and-segments.md"),
      `# 03. Chân Dung Khách Hàng Mục Tiêu (ICP)\n- Phân khúc chính: ${brandContext.icpSegments[0]!.name}\n`,
      "utf8"
    ),
    fs.writeFile(
      path.join(ssotDir, "04-brand-voice-and-visuals.md"),
      `# 04. Giọng Văn, Nhận Diện & Từ Cấm\n- Cấp kiểm duyệt: ${brandContext.complianceLevel}\n- Màu chính: ${brandContext.voiceAndVisuals.hexColors.primary}\n- Từ cấm riêng: ${brandContext.voiceAndVisuals.bannedWords.join(", ") || "(Không)"}\n`,
      "utf8"
    ),
    fs.writeFile(
      path.join(ssotDir, "05-approved-faq-and-proof.md"),
      [
        "# 05. Bằng Chứng Đã Xác Thực & FAQ Chuẩn",
        ...brandContext.approvedProofSnippets.map((pr) => `- Proof: ${pr}`),
        ...brandContext.faqItems.map((fq) => `- Q: ${fq.question}\n  A: ${fq.answer}`)
      ].join("\n") + "\n",
      "utf8"
    )
  ]);

  const manifest = buildAgentManifest(
    answers.brandSlug,
    blueprint.industryPack,
    answers.teamReviewerMode ?? "SOLO_FOUNDER"
  );
  const manifestPath = path.join(brandRoot, "manifest.json");
  await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2), "utf8");

  const distDir = path.join(brandRoot, "dist");
  await fs.mkdir(distDir, { recursive: true });
  const brandContextPath = path.join(distDir, "brand_context.json");
  await fs.writeFile(brandContextPath, JSON.stringify(brandContext, null, 2), "utf8");

  return {
    brandContextPath,
    manifestPath,
    activeAgents: manifest.activeAgents,
    brandContext
  };
}
