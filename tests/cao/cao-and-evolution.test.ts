import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { initBrandVault } from "../../src/brain/vault.js";
import { runBrandAutoRecon } from "../../src/onboarding/auto-recon.js";
import { compileBrandBrain } from "../../src/onboarding/brand-compiler.js";
import {
  AccessDeniedError,
  createGoalPlan,
  recordCrossReviewResult,
  enforceAgentToolAccess
} from "../../src/cao/task-router.js";
import { runGatekeeper3Tests } from "../../src/cao/gatekeeper-tests.js";
import {
  recordPerformancePriors,
  ingestAll1ChatFeedback,
  recordOwnerTasteSample,
  archiveSupersededRule
} from "../../src/brain/evolution.js";

describe("CAO Task Router, Per-Agent Isolation, 3 Gatekeeper Tests & 4 Self-Evolving Loops", () => {
  let tempRoot: string;
  let brandRoot: string;

  beforeEach(async () => {
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-cao-test-"));
    const paths = await initBrandVault(tempRoot, "serum-acne");
    brandRoot = paths.brandRoot;
    await fs.writeFile(
      path.join(paths.inputDir, "brief.md"),
      "# Thương hiệu: DermaCalm\nNgành: Mỹ phẩm serum dầu mụn\n- SKU: SRM-01 | Tên: Serum 30ml | Giá bán: 290000\n",
      "utf8"
    );
    const audit = await runBrandAutoRecon(brandRoot);
    await compileBrandBrain(brandRoot, audit, {
      brandSlug: "serum-acne",
      teamReviewerMode: "SMALL_TEAM"
    });
  });

  afterEach(async () => {
    await fs.rm(tempRoot, { recursive: true, force: true });
  });

  it("enforces 6-field Goal Contract, 2-bounce cross-review circuit breaker, and strict per-agent tool isolation", async () => {
    const incomplete = await createGoalPlan(brandRoot, {
      objective: "Ra 10 video test Meta Ads"
    });
    expect(incomplete.status).toBe("NEED_CLARIFICATION");
    expect(incomplete.clarifyingQuestion).toBeTruthy();

    const plan = await createGoalPlan(brandRoot, {
      objective: "Ra 10 video test Meta Ads cho Serum 30ml",
      deadlineIso: "2026-12-10",
      budgetVnd: 5_000_000,
      constraints: "Không dùng từ cấm y tế",
      doneDefinition: "10 kịch bản đạt >=8/10 và xuất storyboard_batch",
      approvalGates: ["Duyệt kịch bản trước khi đăng", "Duyệt ngân sách Ads"]
    });
    expect(plan.status).toBe("PLANNED");
    expect(plan.tasks.every((t) => t.assigneeAgentId !== "cao")).toBe(true);

    const firstTaskId = plan.tasks[0]!.taskId;
    const bounce1 = await recordCrossReviewResult(brandRoot, firstTaskId, 6.5, "Hook còn chung chung");
    expect(bounce1.status).toBe("NEEDS_REVISION");
    const bounce2 = await recordCrossReviewResult(brandRoot, firstTaskId, 7.0, "Thiếu dẫn chứng VoC");
    expect(bounce2.status).toBe("NEEDS_REVISION");
    const bounce3 = await recordCrossReviewResult(brandRoot, firstTaskId, 7.2, "Vẫn dưới 8/10 lần 3");
    expect(bounce3.status).toBe("WAITING_HUMAN_APPROVAL");

    const manifestRaw = JSON.parse(await fs.readFile(path.join(brandRoot, "manifest.json"), "utf8"));
    expect(() =>
      enforceAgentToolAccess(manifestRaw, "agent_03_content_matrix", "meta_ads_diagnose")
    ).toThrow(AccessDeniedError);
    expect(() =>
      enforceAgentToolAccess(manifestRaw, "agent_03_content_matrix", "workflow_export_batch")
    ).not.toThrow();
  });

  it("passes all 3 Gatekeeper Red-Line Tests (Delegation, Anti-Hallucination, Red-Line Approval Lock)", async () => {
    const report = await runGatekeeper3Tests(brandRoot);
    expect(report.allPassed).toBe(true);
    expect(report.tests).toHaveLength(3);
    expect(report.tests.every((t) => t.passed)).toBe(true);
  });

  it("runs all 4 Self-Evolving Brain Loops safely without poisoning SSOT directly", async () => {
    // Loop 1: Ad Performance Priors (70/30 rule + block dead concepts)
    const priors = await recordPerformancePriors(brandRoot, [
      {
        adId: "ad-win",
        cellId: "MA-H1-A",
        action: "GRADUATE_TO_SCALING_CBO",
        hookSummary: "Contrarian mở đầu bằng chi phí lỗ ngầm",
        outboundCtr: 0.038,
        cpl: 65_000,
        sampleSize: 6
      },
      {
        adId: "ad-dead",
        cellId: "MA-H4-C",
        action: "ABANDON_CONCEPT",
        hookSummary: "Hỏi chung chung bạn có bị mụn không",
        outboundCtr: 0.004,
        cpl: null,
        sampleSize: 4
      }
    ]);
    expect(priors.exploitRatio).toBe(0.7);
    expect(priors.exploreRatio).toBe(0.3);
    expect(priors.blockedAngles).toContain("MA-H4-C: Hỏi chung chung bạn có bị mụn không");

    // Loop 2: ALL1 Chat VoC & Unanswered FAQ staging (MUST NOT mutate ssot/05-approved-faq-and-proof.md!)
    const ssotFaqPath = path.join(brandRoot, "ssot", "05-approved-faq-and-proof.md");
    const ssotBefore = await fs.readFile(ssotFaqPath, "utf8");

    const chatSync = await ingestAll1ChatFeedback(brandRoot, {
      source: "ALL1_CHAT_DAILY_SYNC",
      newCustomerQuotes: [
        { category: "OBJECTION", quote: "Bầu 5 tháng dùng serum này có an toàn không shop?" },
        { category: "PAIN", quote: "Dùng loại cũ bị rát hai bên cánh mũi" }
      ],
      unansweredQuestions: ["Bầu 5 tháng dùng serum này có an toàn không shop?"],
      lostDealReasons: ["Chờ lương cuối tháng"]
    });
    const ssotAfter = await fs.readFile(ssotFaqPath, "utf8");
    expect(ssotAfter).toBe(ssotBefore); // Zero unapproved SSOT mutation!
    expect(chatSync.addedVocIds).toHaveLength(2);
    const stagedDraft = await fs.readFile(chatSync.stagedFaqDraftPath, "utf8");
    expect(stagedDraft).toContain("Bầu 5 tháng");

    // Loop 3: Owner Taste-Loop & Rule of 3 -> Skill Factory A/B trigger
    const t1 = await recordOwnerTasteSample(
      brandRoot,
      "hook-18-tactics-and-5-variants",
      "Hãy khám phá ngay dòng serum tuyệt vời",
      "2 tuần giảm sưng đỏ vùng chữ T mà không bong da",
      "luon-mo-dau-bang-moc-thoi-gian-cu-the"
    );
    expect(t1.shouldTriggerSkillFactoryAB).toBe(false);
    await recordOwnerTasteSample(
      brandRoot,
      "hook-18-tactics-and-5-variants",
      "Sản phẩm chất lượng cao",
      "14 ngày dịu nốt viêm đỏ có kiểm nghiệm",
      "luon-mo-dau-bang-moc-thoi-gian-cu-the"
    );
    const t3 = await recordOwnerTasteSample(
      brandRoot,
      "hook-18-tactics-and-5-variants",
      "Cải thiện làn da nhanh chóng",
      "Sau 7 đêm giảm đổ dầu vùng mũi",
      "luon-mo-dau-bang-moc-thoi-gian-cu-the"
    );
    expect(t3.shouldTriggerSkillFactoryAB).toBe(true);

    // Loop 4: Superseded rule archival preserving numbers & URLs
    await archiveSupersededRule(
      brandRoot,
      "ssot/02-products-pricing-margins.md",
      "Giá bán: `290000` VND",
      "Giá bán: `310000` VND",
      "2026-11-25"
    );
    const updatedSsot = await fs.readFile(
      path.join(brandRoot, "ssot", "02-products-pricing-margins.md"),
      "utf8"
    );
    expect(updatedSsot).toContain("[ĐÃ THAY THẾ 2026-11-25]");
    expect(updatedSsot).toContain("290000");
    expect(updatedSsot).toContain("310000");
  });
});
