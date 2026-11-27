import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { initBrandVault, setActiveBrand } from "../src/brain/vault.js";
import { BrandContextSchema, type BusinessModel } from "../src/schemas/brand-context.schema.js";
import {
  BUSINESS_MODEL_COST_PROFILES,
  compileBrandBrain
} from "../src/onboarding/brand-compiler.js";
import { runBrandAutoRecon } from "../src/onboarding/auto-recon.js";
import {
  handleBrandSetupSubmit,
  handleReportSummary
} from "../src/mcp/claude-brain-tools.js";
import { updateAutonomyByOwner } from "../src/autopilot/brand-autonomy.js";
import { runVpDoctor } from "../src/onboarding/vp-doctor.js";

describe("Package 3 — Business Model Cost Profiles (6 Models), Origin Labels (DU_KIEN / GIA_DINH) & Legacy Compatibility", () => {
  let tmpRoot = "";

  beforeEach(async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-pkg3-bizmodel-"));
  });

  afterEach(async () => {
    if (tmpRoot) {
      await fs.rm(tmpRoot, { recursive: true, force: true }).catch(() => undefined);
    }
  });

  it("1. computes distinct unit economics & suggested industryPack for all 6 businessModel values without charging COD packaging/return shipping on digital/service/subscription/B2B", async () => {
    const allModels: BusinessModel[] = [
      "PHYSICAL_COD",
      "PHYSICAL_PREPAID",
      "DIGITAL_INSTANT",
      "SERVICE_BOOKING",
      "SUBSCRIPTION",
      "B2B"
    ];

    const marginsByModel: Record<string, number> = {};
    const packsByModel: Record<string, string> = {};

    for (const model of allModels) {
      const slug = `bm-${model.toLowerCase().replace(/_/g, "-")}`;
      const paths = await initBrandVault(tmpRoot, slug);
      const audit = await runBrandAutoRecon(paths.brandRoot);

      // Fix cogsRatio = 0.25 and returnOrCancelRate = 0.10 across all 6 models on a 200,000 VND SKU
      // so differences reflect packagingCostVnd / returnShippingFeeVnd / boxDamageCostVnd accurately!
      const compiled = await compileBrandBrain(paths.brandRoot, audit, {
        brandSlug: slug,
        businessModel: model,
        productsOverride: [{ sku: "SP-200K", name: `Sản phẩm ${model}`, priceVnd: 200_000 }],
        cogsRatio: 0.25,
        returnOrCancelRate: 0.1
      });

      const margin = compiled.brandContext.products[0]!.expectedGrossMarginVnd;
      marginsByModel[model] = margin;
      packsByModel[model] = compiled.brandContext.funnelBlueprint.industryPack;
      expect(compiled.brandContext.businessModel).toBe(model);
      expect(packsByModel[model]).toBe(BUSINESS_MODEL_COST_PROFILES[model].suggestedIndustryPack);
    }

    // At 200k price, 25% COGS (50k), 1.5% tax (3k), 10% return/cancel:
    // - DIGITAL_INSTANT / SERVICE_BOOKING / SUBSCRIPTION / B2B: netDelivered = 147,000; expected = 0.9 * 147,000 - 0 = 132,300
    expect(marginsByModel.DIGITAL_INSTANT).toBe(132_300);
    expect(marginsByModel.SERVICE_BOOKING).toBe(132_300);
    expect(marginsByModel.SUBSCRIPTION).toBe(132_300);
    expect(marginsByModel.B2B).toBe(132_300);

    // - PHYSICAL_PREPAID: packaging = 5,000, returnShipping = 0, boxDamage = 0 -> netDelivered = 142,000; expected = 0.9 * 142,000 = 127,800
    expect(marginsByModel.PHYSICAL_PREPAID).toBe(127_800);

    // - PHYSICAL_COD: packaging = 5,000, returnShipping = 20,000, boxDamage = 5,000 -> netDelivered = 142,000; expected = 0.9 * 142,000 - 0.1 * 25,000 = 125,300
    expect(marginsByModel.PHYSICAL_COD).toBe(125_300);
  });

  it("2. stamps DU_KIEN vs GIA_DINH in SSOT 02 and surfaces 'còn N số giả định chưa xác nhận' in both vp doctor and /vp-baocao (report_summary)", async () => {
    const paths = await initBrandVault(tmpRoot, "digital-brand");
    await setActiveBrand(tmpRoot, "digital-brand");

    // Owner provides cogsRatio (DU_KIEN), leaves returnOrCancelRate & replenishmentCycleDays as recommended defaults (GIA_DINH -> 2 assumptions)
    await handleBrandSetupSubmit(tmpRoot, {
      brandName: "Kho Tài Liệu Số",
      uspStatement: "Giao mã kích hoạt tức thì sau thanh toán trực tuyến",
      businessModel: "DIGITAL_INSTANT",
      products: [{ sku: "COURSE-01", name: "Khóa Học Tự Động Hóa Văn Phòng", priceVnd: 500_000 }],
      cogsRatio: 0.2
    });

    await updateAutonomyByOwner(paths.brandRoot, "SETUP", {
      autoPublish: { enabled: false, maxPostsPerDay: 1 },
      autoAds: { enabled: false }
    });

    const ssot02 = await fs.readFile(
      path.join(paths.ssotDir, "02-products-pricing-margins.md"),
      "utf8"
    );
    expect(ssot02).toContain("`DIGITAL_INSTANT`");
    expect(ssot02).toContain("[`DU_KIEN`]");
    expect(ssot02).toContain("[`GIA_DINH`]");

    const doc = await runVpDoctor({
      rootDir: tmpRoot,
      skipClaude: true,
      timezoneOffsetMinutes: 420,
      fetchFn: (async () => new Response("offline", { status: 503 })) as unknown as typeof fetch
    });
    const row4d = doc.rows.find((r) => r.id === "4D_ECONOMIC_ASSUMPTIONS");
    expect(row4d?.status).toBe("CẢNH BÁO");
    expect(row4d?.detail).toContain("còn 2 số giả định chưa xác nhận");

    const summary = await handleReportSummary(tmpRoot);
    expect(summary.awaitingOwner.unconfirmedEconomicAssumptionsCount).toBe(2);
    expect(summary.awaitingOwner.unconfirmedEconomicAssumptionsNote).toContain(
      "còn 2 số giả định chưa xác nhận"
    );
  });

  it("3. reads legacy brand_context.json without businessModel or economicMetricOrigins as PHYSICAL_COD", async () => {
    const paths = await initBrandVault(tmpRoot, "legacy-cod-brand");
    const audit = await runBrandAutoRecon(paths.brandRoot);
    const compiled = await compileBrandBrain(paths.brandRoot, audit, {
      brandSlug: "legacy-cod-brand"
    });

    // Strip businessModel and economicMetricOrigins from disk JSON to simulate a pre-Round-2 brand
    const rawJson = JSON.parse(
      await fs.readFile(compiled.brandContextPath, "utf8")
    ) as Record<string, unknown>;
    delete rawJson.businessModel;
    delete rawJson.economicMetricOrigins;
    await fs.writeFile(compiled.brandContextPath, JSON.stringify(rawJson, null, 2), "utf8");

    const parsedLegacy = BrandContextSchema.parse(
      JSON.parse(await fs.readFile(compiled.brandContextPath, "utf8"))
    );
    expect(parsedLegacy.businessModel).toBe("PHYSICAL_COD");
    expect(parsedLegacy.economicMetricOrigins).toBeUndefined();
  });

  it("4. [S5] documents mandatory economicOrigins (GIA_DINH vs DU_KIEN) in /vp-setup and stamps [GIA_DINH] when cogsRatio=0.6 is submitted with economicOrigins.cogsRatio='GIA_DINH'", async () => {
    const vpSetupMd = await fs.readFile(
      path.resolve(process.cwd(), ".claude", "commands", "vp-setup.md"),
      "utf8"
    );
    expect(vpSetupMd).toContain("economicOrigins");
    expect(vpSetupMd).toContain("GIA_DINH");
    expect(vpSetupMd).toContain("DU_KIEN");
    // Preserves 6-question structure (Câu 1 .. Câu 6)
    for (let q = 1; q <= 6; q++) {
      expect(vpSetupMd).toContain(`**Câu ${q} —`);
    }

    const paths = await initBrandVault(tmpRoot, "sim3s-like-brand");
    await setActiveBrand(tmpRoot, "sim3s-like-brand");

    await handleBrandSetupSubmit(tmpRoot, {
      brandName: "Thương Hiệu Gói Số",
      uspStatement: "Kích hoạt mã dịch vụ ngay sau khi thanh toán",
      businessModel: "DIGITAL_INSTANT",
      products: [{ sku: "GOI-01", name: "Gói Dịch Vụ Tiêu Chuẩn", priceVnd: 300_000 }],
      cogsRatio: 0.6,
      economicOrigins: {
        cogsRatio: "GIA_DINH"
      }
    });

    await updateAutonomyByOwner(paths.brandRoot, "SETUP", {
      autoPublish: { enabled: false, maxPostsPerDay: 1 },
      autoAds: { enabled: false }
    });

    const ssot02 = await fs.readFile(
      path.join(paths.ssotDir, "02-products-pricing-margins.md"),
      "utf8"
    );
    expect(ssot02).toContain("[`GIA_DINH`]");
    expect(ssot02).not.toContain("[`DU_KIEN`]");

    const doc = await runVpDoctor({
      rootDir: tmpRoot,
      skipClaude: true,
      timezoneOffsetMinutes: 420,
      fetchFn: (async () => new Response("offline", { status: 503 })) as unknown as typeof fetch
    });
    const row4d = doc.rows.find((r) => r.id === "4D_ECONOMIC_ASSUMPTIONS");
    expect(row4d?.status).toBe("CẢNH BÁO");
    expect(row4d?.detail).toContain("còn 3 số giả định chưa xác nhận");
  });
});
