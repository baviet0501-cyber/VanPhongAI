import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { initBrandVault, setActiveBrand } from "../src/brain/vault.js";
import {
  handleBrandSetupStatus,
  handleBrandSetupSubmit
} from "../src/mcp/claude-brain-tools.js";
import { extractSkusFromText, runBrandAutoRecon } from "../src/onboarding/auto-recon.js";
import { updateAutonomyByOwner } from "../src/autopilot/brand-autonomy.js";
import { runVpDoctor } from "../src/onboarding/vp-doctor.js";

describe("Package 2 — Preserving Structured Product Names Across Setup, Auto-Recon & Doctor", () => {
  let tmpRoot = "";

  beforeEach(async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-pkg2-prodnames-"));
  });

  afterEach(async () => {
    if (tmpRoot) {
      await fs.rm(tmpRoot, { recursive: true, force: true }).catch(() => undefined);
    }
  });

  it("1. round-trips N products (both with and without explicit sku) into SSOT 02 and brand_context.json verbatim without losing names", async () => {
    const paths = await initBrandVault(tmpRoot, "multi-product-brand");
    await setActiveBrand(tmpRoot, "multi-product-brand");

    const submittedProducts = [
      { sku: "GOI-NHANH-01", name: "Gói Khởi Động Nhanh — Hỗ Trợ 30 Ngày (24/7)", priceVnd: 199_000 },
      { name: "Bộ Tài Liệu Quy Trình Chuẩn Cho Đội Sales", priceVnd: 450_000 },
      { sku: "VIP-YEARLY", name: "Gói Doanh Nghiệp Trọn Năm (Kèm Đào Tạo 1:1)", priceVnd: 4_990_000 }
    ];

    const res = await handleBrandSetupSubmit(tmpRoot, {
      brandName: "Công Ty Giải Pháp Số Minh Bạch",
      uspStatement: "Triển khai trong 15 phút với bảng giá niêm yết công khai",
      products: submittedProducts
    });
    expect(res.status).toBe("COMPILED_FIRST_TIME");

    const ssot02 = await fs.readFile(
      path.join(paths.ssotDir, "02-products-pricing-margins.md"),
      "utf8"
    );
    const compiledCtx = JSON.parse(
      await fs.readFile(path.join(paths.distDir, "brand_context.json"), "utf8")
    ) as { products: Array<{ sku: string; name: string; sellingPriceVnd: number }> };

    expect(compiledCtx.products).toHaveLength(3);
    expect(compiledCtx.products[0]).toMatchObject({
      sku: "GOI-NHANH-01",
      name: "Gói Khởi Động Nhanh — Hỗ Trợ 30 Ngày (24/7)",
      sellingPriceVnd: 199_000
    });
    expect(compiledCtx.products[1]).toMatchObject({
      sku: "SKU-02",
      name: "Bộ Tài Liệu Quy Trình Chuẩn Cho Đội Sales",
      sellingPriceVnd: 450_000
    });
    expect(compiledCtx.products[2]).toMatchObject({
      sku: "VIP-YEARLY",
      name: "Gói Doanh Nghiệp Trọn Năm (Kèm Đào Tạo 1:1)",
      sellingPriceVnd: 4_990_000
    });

    for (const p of submittedProducts) {
      expect(ssot02).toContain(p.name);
    }

    const status = await handleBrandSetupStatus(tmpRoot);
    expect(status.productWarnings).toEqual([]);
  });

  it("2. defensively parses pipe-delimited and owner-written input files without dropping product names", async () => {
    const rawText = [
      "- SKU: CB-100 | Tên: Cà Phê Rang Mộc Nguyên Hạt 500g | Giá bán: 165.000 VND",
      "- SKU: `TEA-200` — Name: Trà Ô Long Cao Sơn Hộp Thiếc | Price: 280,000",
      "- Tên: Combo Quà Tặng Doanh Nghiệp Tết | Giá: 690.000"
    ].join("\n");

    const parsed = extractSkusFromText(rawText, "input_file");
    expect(parsed).toEqual([
      {
        sku: "CB-100",
        name: "Cà Phê Rang Mộc Nguyên Hạt 500g",
        priceVnd: 165_000,
        source: "input_file"
      },
      {
        sku: "TEA-200",
        name: "Trà Ô Long Cao Sơn Hộp Thiếc",
        priceVnd: 280_000,
        source: "input_file"
      },
      {
        sku: "SKU-03",
        name: "Combo Quà Tặng Doanh Nghiệp Tết",
        priceVnd: 690_000,
        source: "input_file"
      }
    ]);

    const paths = await initBrandVault(tmpRoot, "handwritten-brand");
    await fs.writeFile(path.join(paths.inputDir, "notes.md"), rawText, "utf8");
    const recon = await runBrandAutoRecon(paths.brandRoot);
    expect(recon.scannedSkus.map((s) => s.name)).toEqual([
      "Cà Phê Rang Mộc Nguyên Hạt 500g",
      "Trà Ô Long Cao Sơn Hộp Thiếc",
      "Combo Quà Tặng Doanh Nghiệp Tết"
    ]);
  });

  it("3. warns in both brand_setup_status and vp doctor when a product name equals its SKU code or is empty", async () => {
    const paths = await initBrandVault(tmpRoot, "warn-sku-brand");
    await setActiveBrand(tmpRoot, "warn-sku-brand");

    await handleBrandSetupSubmit(tmpRoot, {
      brandName: "Shop Thử Cảnh Báo",
      uspStatement: " Giao nhanh trong ngày nội thành ",
      products: [
        { sku: "MA-TRUNG-01", name: "MA-TRUNG-01", priceVnd: 250_000 },
        { sku: "SP-TOT-02", name: "Áo Sơ Mi Linen Trắng", priceVnd: 350_000 }
      ]
    });

    await updateAutonomyByOwner(paths.brandRoot, "SETUP", {
      autoPublish: { enabled: false, maxPostsPerDay: 1 },
      autoAds: { enabled: false }
    });

    // Inject an additional empty-name entry into brand_context.json to verify empty-name detection too
    const ctxPath = path.join(paths.distDir, "brand_context.json");
    const rawCtx = JSON.parse(await fs.readFile(ctxPath, "utf8")) as {
      products: Array<{ sku: string; name: string; sellingPriceVnd: number; cogsVnd: number; expectedGrossMarginVnd: number; codReturnRate: number }>;
    };
    rawCtx.products.push({
      sku: "MA-RONG-03",
      name: "   ",
      sellingPriceVnd: 100_000,
      cogsVnd: 30_000,
      expectedGrossMarginVnd: 60_000,
      codReturnRate: 0.1
    });
    await fs.writeFile(ctxPath, JSON.stringify(rawCtx, null, 2), "utf8");

    const status = await handleBrandSetupStatus(tmpRoot);
    expect(status.productWarnings.length).toBe(2);
    expect(status.productWarnings.join(" | ")).toContain("MA-TRUNG-01");
    expect(status.productWarnings.join(" | ")).toContain("MA-RONG-03");

    const doc = await runVpDoctor({
      rootDir: tmpRoot,
      skipClaude: true,
      timezoneOffsetMinutes: 420,
      fetchFn: (async () => new Response("offline", { status: 503 })) as unknown as typeof fetch
    });
    const row4 = doc.rows.find((r) => r.id === "4_BRAND_SSOT_AUTONOMY");
    expect(row4?.status).toBe("CẢNH BÁO");
    expect(row4?.detail).toContain("MA-TRUNG-01");
    expect(row4?.detail).toContain("MA-RONG-03");
  });
});
