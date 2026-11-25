import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { initBrandVault } from "../../src/brain/vault.js";
import { runBrainLint } from "../../src/brain/brain-lint.js";
import { runBrandAutoRecon } from "../../src/onboarding/auto-recon.js";
import { selectFunnelAndDeltaQuiz } from "../../src/onboarding/funnel-selector.js";
import { compileBrandBrain } from "../../src/onboarding/brand-compiler.js";

describe("Onboarding <5-Min Aha Moment: Auto-Recon -> 5-Pack Funnel Selector -> Delta Quiz -> Brain Compiler", () => {
  let tempRoot: string;

  beforeEach(async () => {
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-onboard-test-"));
  });

  afterEach(async () => {
    await fs.rm(tempRoot, { recursive: true, force: true });
  });

  it("scans input files + website, flags price conflict, picks PACK_03_REPEAT_ECOM with <=5 Delta Quiz questions, and compiles clean SSOT + brand_context.json", async () => {
    const paths = await initBrandVault(tempRoot, "serum-acne");
    await fs.writeFile(
      path.join(paths.inputDir, "product-brief.md"),
      [
        "# Thương hiệu: DermaCalm Lab",
        "Ngành hàng: Mỹ phẩm chăm sóc da dầu mụn mua lặp lại hàng tháng",
        "USP: Công thức BHA bọc phân tử không gây bong tróc da nhạy cảm",
        "- SKU: SRM-BHA30 | Tên: Serum DermaCalm 30ml | Giá bán: 290000",
        "Màu chủ đạo: #1B4332",
        "Bằng chứng: Kiểm nghiệm lâm sàng trên 45 tình nguyện viên da nhạy cảm"
      ].join("\n"),
      "utf8"
    );

    const audit = await runBrandAutoRecon(paths.brandRoot, {
      websiteUrl: "https://dermacalm.example.vn",
      crawler: async () => "Serum DermaCalm 30ml SKU: SRM-BHA30 Giá bán: 320000 VND"
    });

    expect(audit.isZeroData).toBe(false);
    expect(audit.detectedIndustryHint).toBe("REPEAT_ECOM_COSMETICS_HEALTH");
    expect(audit.conflicts.length).toBeGreaterThan(0);

    const selection = selectFunnelAndDeltaQuiz(audit);
    expect(selection.funnelBlueprint.industryPack).toBe("PACK_03_REPEAT_ECOM");
    expect(selection.funnelBlueprint.contentAllocationModel).toBe("SEE_THINK_DO_CARE");
    expect(selection.funnelBlueprint.lifecycleFramework).toBe("KOTLER_5A_AND_FLYWHEEL");
    expect(selection.deltaQuestions.length).toBeGreaterThanOrEqual(3);
    expect(selection.deltaQuestions.length).toBeLessThanOrEqual(5);
    expect(selection.deltaQuestions.some((q) => q.id === "replenishment_cycle_days")).toBe(true);

    const compiled = await compileBrandBrain(paths.brandRoot, audit, {
      brandSlug: "serum-acne",
      cogsRatio: 0.3,
      codReturnRate: 0.15,
      replenishmentCycleDays: 30,
      primaryConversionChannels: ["ALL1_CHAT", "SHOPEE_TIKTOK"],
      bannedWords: ["trị dứt điểm"],
      teamReviewerMode: "SOLO_FOUNDER"
    });

    expect(compiled.activeAgents.length).toBeGreaterThanOrEqual(4);
    expect(compiled.activeAgents.length).toBeLessThanOrEqual(6);

    const lintReport = await runBrainLint(paths.brandRoot);
    expect(lintReport.clean).toBe(true);
  });

  it("supports CUSTOM_HYBRID for businesses combining D2C Repeat E-Com and B2B Wholesale Dealers", async () => {
    const paths = await initBrandVault(tempRoot, "factory-skin");
    await fs.writeFile(
      path.join(paths.inputDir, "overview.txt"),
      "Nhà xưởng gia công OEM mỹ phẩm phân phối đại lý sỉ MOQ 100 hộp và bán lẻ TMĐT cho người tiêu dùng.",
      "utf8"
    );

    const audit = await runBrandAutoRecon(paths.brandRoot);
    const selection = selectFunnelAndDeltaQuiz(audit);

    expect(selection.funnelBlueprint.industryPack).toBe("CUSTOM_HYBRID");
    expect(selection.funnelBlueprint.secondaryPack).not.toBeNull();
    expect(selection.funnelBlueprint.persuasionFrameworks).toContain("ACCA");
    expect(selection.funnelBlueprint.persuasionFrameworks).toContain("PAS");
  });

  it("expands to the full 12-question 5-Axis Modular Quiz when a brand has zero input files and no website", async () => {
    const paths = await initBrandVault(tempRoot, "brand-new-zero");
    const audit = await runBrandAutoRecon(paths.brandRoot);

    expect(audit.isZeroData).toBe(true);
    const selection = selectFunnelAndDeltaQuiz(audit);
    expect(selection.deltaQuestions).toHaveLength(12);
  });
});
