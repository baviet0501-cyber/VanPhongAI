import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import {
  BrandIsolationError,
  initBrandVault,
  setActiveBrand,
  getActiveBrand,
  resolveBrandPath,
  snapshotSsotFile
} from "../../src/brain/vault.js";
import { runBrainLint } from "../../src/brain/brain-lint.js";
import { BrandContextSchema } from "../../src/schemas/brand-context.schema.js";

describe("Per-Brand Isolated Vault & Brain Lint", () => {
  let tempRoot: string;

  beforeEach(async () => {
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-vault-test-"));
  });

  afterEach(async () => {
    await fs.rm(tempRoot, { recursive: true, force: true });
  });

  it("initializes two isolated brand vaults and tracks activeBrand cleanly", async () => {
    const b1 = await initBrandVault(tempRoot, "serum-acne");
    const b2 = await initBrandVault(tempRoot, "nha-khoa-smile");

    expect(b1.brandRoot).not.toBe(b2.brandRoot);
    await setActiveBrand(tempRoot, "serum-acne");
    expect(await getActiveBrand(tempRoot)).toBe("serum-acne");

    const statSsot = await fs.stat(path.join(b1.brandRoot, "ssot"));
    const statMem = await fs.stat(path.join(b1.brandRoot, "memory", "gold-samples"));
    const statDist = await fs.stat(path.join(b1.brandRoot, "dist", "all1-chat-kb"));
    expect(statSsot.isDirectory()).toBe(true);
    expect(statMem.isDirectory()).toBe(true);
    expect(statDist.isDirectory()).toBe(true);
  });

  it("blocks invalid brand slugs and cross-brand path traversal with BrandIsolationError", async () => {
    await initBrandVault(tempRoot, "serum-acne");
    await initBrandVault(tempRoot, "nha-khoa-smile");

    await expect(initBrandVault(tempRoot, "../escape")).rejects.toThrow(BrandIsolationError);
    await expect(initBrandVault(tempRoot, "Upper_Case")).rejects.toThrow(BrandIsolationError);

    expect(() =>
      resolveBrandPath(tempRoot, "serum-acne", "../nha-khoa-smile/ssot/02-products-pricing-margins.md")
    ).toThrow(BrandIsolationError);

    expect(() =>
      resolveBrandPath(tempRoot, "serum-acne", path.resolve(tempRoot, "outside.txt"))
    ).toThrow(BrandIsolationError);
  });

  it("creates dated .history backup snapshots before modifying SSOT files", async () => {
    const b1 = await initBrandVault(tempRoot, "serum-acne");
    const ssotRel = "ssot/02-products-pricing-margins.md";
    const ssotAbs = resolveBrandPath(tempRoot, "serum-acne", ssotRel);
    await fs.writeFile(ssotAbs, "# Giá cũ: 290000\n", "utf8");

    const backupPath = await snapshotSsotFile(b1.brandRoot, ssotRel, "cap-nhat-gia-thang-12");
    const backupContent = await fs.readFile(backupPath, "utf8");
    expect(backupContent).toContain("290000");
    expect(backupPath).toContain(".history");
  });

  it("detects SKU price discrepancy between SSOT markdown and dist/brand_context.json", async () => {
    const b1 = await initBrandVault(tempRoot, "serum-acne");
    await fs.writeFile(
      path.join(b1.brandRoot, "ssot", "02-products-pricing-margins.md"),
      "# Bảng giá\n- SKU: `SRM-30ML` | Giá bán: `290000` VND\n",
      "utf8"
    );

    const validContext = BrandContextSchema.parse({
      brandSlug: "serum-acne",
      brandName: "Serum Acne Lab",
      updatedAt: "2026-11-25T00:00:00.000Z",
      uspStatement: "Làm dịu mụn viêm sau 14 ngày có kiểm định da liễu",
      complianceLevel: "R1_STRICT",
      funnelBlueprint: {
        industryPack: "PACK_03_REPEAT_ECOM",
        secondaryPack: null,
        persuasionFrameworks: ["PAS", "AIDA"],
        contentAllocationModel: "SEE_THINK_DO_CARE",
        stageWeights: { see: 0.35, think: 0.3, do: 0.2, care: 0.15 },
        lifecycleFramework: "KOTLER_5A_AND_FLYWHEEL",
        replenishmentCycleDays: 30,
        ahaMomentMilestone: null,
        northStarKpis: ["outbound_ctr", "net_roas_after_cod_return", "repeat_purchase_rate_45d"]
      },
      products: [
        {
          sku: "SRM-30ML",
          name: "Serum Mụn 30ml",
          sellingPriceVnd: 350000,
          cogsVnd: 85000,
          expectedGrossMarginVnd: 140000,
          codReturnRate: 0.15
        }
      ],
      icpSegments: [
        {
          name: "Sinh viên & NVVP da dầu mụn",
          corePains: ["Dùng nhiều loại bị bong tróc"],
          buyingTriggers: ["Sắp chụp ảnh / phỏng vấn"],
          topObjections: ["Sợ kích ứng da nhạy cảm"]
        }
      ],
      voiceAndVisuals: {
        pronouns: { brand: "Mình / Lab", customer: "Bạn" },
        toneKeywords: ["Khoa học", "Thẳng thắn", "Không thần thánh hóa"],
        bannedWords: ["trị dứt điểm", "khỏi 100%"],
        approvedLegalExceptions: [],
        hexColors: { primary: "#1B4332", accent: "#D8F3DC", background: "#FFFFFF" },
        ttsVoicePreset: "vi-VN-Standard-A",
        logoAssetPath: null
      },
      approvedProofSnippets: ["Kiểm nghiệm không gây nhân mụn trên 30 tình nguyện viên"],
      faqItems: [
        {
          question: "Da nhạy cảm có dùng được không?",
          answer: "Sản phẩm không cồn khô và không hương liệu tổng hợp."
        }
      ]
    });

    await fs.writeFile(
      path.join(b1.brandRoot, "dist", "brand_context.json"),
      JSON.stringify(validContext, null, 2),
      "utf8"
    );

    const mismatchReport = await runBrainLint(b1.brandRoot);
    expect(mismatchReport.clean).toBe(false);
    expect(mismatchReport.issues.some((i) => i.code === "SKU_PRICE_MISMATCH")).toBe(true);

    // Fix SSOT price to 350000 -> Brain Lint must pass cleanly
    await fs.writeFile(
      path.join(b1.brandRoot, "ssot", "02-products-pricing-margins.md"),
      "# Bảng giá\n- SKU: `SRM-30ML` | Giá bán: `350000` VND\n",
      "utf8"
    );
    const cleanReport = await runBrainLint(b1.brandRoot);
    expect(cleanReport.clean).toBe(true);
    expect(cleanReport.issues).toHaveLength(0);
  });
});
