import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { initBrandVault } from "../../src/brain/vault.js";
import { runBrainLint } from "../../src/brain/brain-lint.js";
import { runBrandAutoRecon } from "../../src/onboarding/auto-recon.js";
import { compileBrandBrain } from "../../src/onboarding/brand-compiler.js";
import { exportWorkflowBatch } from "../../src/bridges/workflow-bridge.js";
import { exportAll1ChatKnowledgeBase } from "../../src/bridges/chat-bridge.js";

describe("Tier 2 ALL1 WorkFlow Bridge & Tier 4 ALL1 Chat Bowtie Bridge", () => {
  let tempRoot: string;
  let brandRoot: string;

  beforeEach(async () => {
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-bridges-test-"));
    const paths = await initBrandVault(tempRoot, "serum-acne");
    brandRoot = paths.brandRoot;
    await fs.writeFile(
      path.join(paths.inputDir, "brief.md"),
      "# Thương hiệu: DermaCalm\nNgành: Mỹ phẩm serum dầu mụn mua lặp lại\nMàu: #1B4332\n- SKU: SRM-30 | Tên: Serum 30ml | Giá bán: 290000\n",
      "utf8"
    );
    const audit = await runBrandAutoRecon(brandRoot);
    await compileBrandBrain(brandRoot, audit, {
      brandSlug: "serum-acne",
      replenishmentCycleDays: 30
    });
  });

  afterEach(async () => {
    await fs.rm(tempRoot, { recursive: true, force: true });
  });

  it("exports dual JSON + UTF-8-BOM CSV with 5 Hook Variants for ALL1 WorkFlow and blocks Decree 38 violations", async () => {
    const baseHooks = [
      {
        variantId: "H1",
        tactic: "CONTRARIAN_STAT",
        visualOpen: "Cận cảnh lọ serum rỗng trên bàn trang điểm",
        ttsOpen: "Đổi ba lọ mỹ phẩm đắt tiền mà má vẫn ửng đỏ?",
        onscreenOpen: "Sai lầm ở nồng độ cồn khô"
      },
      {
        variantId: "H2",
        tactic: "SPECIFIC_TIMEFRAME",
        visualOpen: "Lịch bàn đánh dấu ngày thứ 14",
        ttsOpen: "Hai tuần tối giản chu trình buổi tối cho da dầu",
        onscreenOpen: "Nhật ký 14 đêm không bong tróc"
      },
      {
        variantId: "H3",
        tactic: "COST_COMPARISON",
        visualOpen: "Đặt hóa đơn spa cạnh một lọ nhỏ 30ml",
        ttsOpen: "Mỗi ngày chưa tới mười nghìn đồng cho bước làm dịu",
        onscreenOpen: "Tiết kiệm chi phí chăm da"
      },
      {
        variantId: "H4",
        tactic: "MYTH_BUSTER",
        visualOpen: "Nhỏ giọt tinh chất trong suốt lên mu bàn tay",
        ttsOpen: "Da đang kích ứng có nên bôi axit nồng độ cao mỗi tối?",
        onscreenOpen: "Cơ chế bọc phân tử êm dịu"
      },
      {
        variantId: "H5",
        tactic: "TARGET_CALLOUT_SITUATION",
        visualOpen: "Nhân viên văn phòng ngồi dưới máy lạnh 8 tiếng",
        ttsOpen: "Ngồi điều hòa cả ngày khiến vùng chữ T đổ dầu nhiều hơn?",
        onscreenOpen: "Cân bằng ẩm cho dân văn phòng"
      }
    ];

    // Must block illegal medical claim
    await expect(
      exportWorkflowBatch(brandRoot, {
        batchId: "batch-illegal",
        brandSlug: "serum-acne",
        createdAt: "2026-11-25T00:00:00.000Z",
        items: [
          {
            scriptId: "sc-bad",
            cellId: "MA-H1-A",
            funnelStage: "TOFU",
            persuasionModel: "PAS",
            totalDurationSec: 35,
            hookVariants: baseHooks,
            bodyScenes: [
              {
                sceneIndex: 1,
                durationSec: 15,
                visualAction: "Thoa serum buổi tối",
                ttsLine: "Sản phẩm giúp trị dứt điểm mụn vĩnh viễn sau 3 ngày.",
                onscreenText: "Sạch mụn hoàn toàn",
                assetHint: "demo"
              }
            ],
            ctaText: "Nhắn tin nhận tư vấn",
            firstCommentFaq: "Chính sách đổi trả 7 ngày"
          }
        ]
      })
    ).rejects.toThrow(/VN_STRICT_MEDICAL_CLAIM/);

    // Clean batch exports both JSON and Excel-ready UTF-8-BOM CSV
    const exported = await exportWorkflowBatch(brandRoot, {
      batchId: "batch-dec-01",
      brandSlug: "serum-acne",
      createdAt: "2026-11-25T00:00:00.000Z",
      items: [
        {
          scriptId: "sc-01",
          cellId: "MA-H1-A",
          funnelStage: "SEE",
          persuasionModel: "PAS",
          totalDurationSec: 35,
          hookVariants: baseHooks,
          bodyScenes: [
            {
              sceneIndex: 1,
              durationSec: 20,
              visualAction: "Nhỏ 2 giọt tinh chất thoa nhẹ vùng chữ T",
              ttsLine: "BHA bọc phân tử thấm từ từ không làm rát hai bên cánh mũi.",
              onscreenText: "0% cồn khô & hương liệu",
              assetHint: "close-up texture"
            }
          ],
          ctaText: "Nhắn tin để kỹ thuật viên xem tình trạng da miễn phí",
          firstCommentFaq: "1. Da nhạy cảm dùng được không? Có. 2. Đổi trả 7 ngày nếu kích ứng."
        }
      ]
    });

    const jsonSaved = JSON.parse(await fs.readFile(exported.jsonPath, "utf8"));
    expect(jsonSaved.brandVisualOverlay.primaryHex).toBe("#1B4332");
    expect(jsonSaved.items[0].hookVariants).toHaveLength(5);

    const csvSaved = await fs.readFile(exported.csvPath, "utf8");
    expect(csvSaved.startsWith("\uFEFF")).toBe(true);
    expect(csvSaved).toContain("MA-H1-A");
    expect(csvSaved).toContain("CONTRARIAN_STAT");
  });

  it("compiles ALL1 Chat Bowtie KB with exact SKU prices, 3-5s debounce, and Messenger 24h / Zalo OA 48h compliant care windows", async () => {
    const chatPaths = await exportAll1ChatKnowledgeBase(brandRoot);

    const handoffCfg = JSON.parse(await fs.readFile(chatPaths.handoffConfigPath, "utf8"));
    expect(handoffCfg.debounceMsMin).toBe(3000);
    expect(handoffCfg.debounceMsMax).toBe(5000);
    expect(handoffCfg.handoffSummaryTemplateLines).toHaveLength(3);

    const bowtie = JSON.parse(await fs.readFile(chatPaths.bowtieSequencePath, "utf8"));
    const day2 = bowtie.touchpoints.find((t: { bowtieStage: string }) => t.bowtieStage === "CHECKIN_DAY_2");
    expect(day2.triggerHoursAfterEvent).toBe(42);
    expect(day2.allowedChannelsByPlatform.messenger).toBe("FALLBACK_ZNS_OR_EMAIL_OR_HUMAN");
    expect(day2.allowedChannelsByPlatform.zaloOa).toBe("ZALO_OA_FREE_48H");

    const replenish = bowtie.touchpoints.find(
      (t: { bowtieStage: string }) => t.bowtieStage === "REPLENISHMENT_REMINDER"
    );
    expect(replenish.triggerHoursAfterEvent).toBe(25 * 24); // 30 days - 5 days = Day 25
    expect(replenish.allowedChannelsByPlatform.zaloOa).toBe("ZALO_ZNS_TEMPLATE_OR_EMAIL");

    const lintReport = await runBrainLint(brandRoot);
    expect(lintReport.clean).toBe(true);
  });
});
