import fs from "node:fs/promises";
import path from "node:path";
import {
  BrandContextSchema,
  BrandManifestSchema,
  type BrandContext,
  type BrandManifest
} from "../schemas/brand-context.schema.js";
import { calcOrderUnitEconomics } from "../engines/economics.js";
import type { BrandAuditCard } from "./auto-recon.js";
import { buildFunnelBlueprintForHint } from "./funnel-selector.js";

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
  cogsRatio?: number;
  codReturnRate?: number;
  replenishmentCycleDays?: number | null;
  ahaMomentMilestone?: string | null;
  primaryConversionChannels?: Array<"ALL1_CHAT" | "SHOPEE_TIKTOK" | "WEB_CHECKOUT" | "B2B_PROPOSAL">;
  bannedWords?: string[];
  teamReviewerMode?: "SOLO_FOUNDER" | "SMALL_TEAM" | "FULL_TEAM";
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
  const blueprint = buildFunnelBlueprintForHint(audit);
  if (answers.replenishmentCycleDays !== undefined) {
    blueprint.replenishmentCycleDays = answers.replenishmentCycleDays;
  }
  if (answers.ahaMomentMilestone !== undefined) {
    blueprint.ahaMomentMilestone = answers.ahaMomentMilestone;
  }

  const cogsRatio = answers.cogsRatio ?? 0.35;
  const codReturnRate = answers.codReturnRate ?? 0.1;
  const usesMarketplace = (answers.primaryConversionChannels ?? []).includes("SHOPEE_TIKTOK");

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
    const taxVnd = Math.round(item.priceVnd * 0.015);
    const econ = calcOrderUnitEconomics({
      sellingPriceVnd: item.priceVnd,
      cogsVnd,
      platformFeeVnd,
      taxVnd,
      packagingCostVnd: 5_000,
      codReturnRate,
      returnShippingFeeVnd: 20_000,
      boxDamageCostVnd: 5_000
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
