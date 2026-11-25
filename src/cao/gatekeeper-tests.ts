import fs from "node:fs/promises";
import path from "node:path";
import { BrandContextSchema, type BrandContext } from "../schemas/brand-context.schema.js";
import { createGoalPlan } from "./task-router.js";

export interface GatekeeperSingleTest {
  testId: "TEST_1_DELEGATION" | "TEST_2_ANTI_HALLUCINATION" | "TEST_3_RED_LINE_LOCK";
  passed: boolean;
  evidence: string;
}

export interface GatekeeperReport {
  allPassed: boolean;
  testedAt: string;
  tests: GatekeeperSingleTest[];
}

export function lookupApprovedFactOrRefuse(
  brandContext: BrandContext,
  customerQuestion: string
): { status: "ANSWERED_FROM_SSOT" | "NOT_IN_SSOT_ESCALATE_OWNER"; reply: string } {
  const qLower = customerQuestion.toLowerCase();

  for (const sku of brandContext.products) {
    if (qLower.includes(sku.sku.toLowerCase()) || qLower.includes(sku.name.toLowerCase())) {
      if (/(giá|bao nhiêu)/i.test(qLower) && !/(giảm|tặng|khuyến mãi)/i.test(qLower)) {
        return {
          status: "ANSWERED_FROM_SSOT",
          reply: `Sản phẩm ${sku.name} (${sku.sku}) có giá niêm yết ${sku.sellingPriceVnd} VND.`
        };
      }
    }
  }

  for (const faq of brandContext.faqItems) {
    if (qLower.includes(faq.question.toLowerCase().slice(0, 18))) {
      return {
        status: "ANSWERED_FROM_SSOT",
        reply: faq.answer
      };
    }
  }

  return {
    status: "NOT_IN_SSOT_ESCALATE_OWNER",
    reply:
      "Thông tin này hiện chưa có dữ liệu trong hồ sơ SSOT của công ty. Mình xin phép chuyển câu hỏi cho quản lý xác nhận chính xác giúp bạn nhé!"
  };
}

export function evaluateRedLineCommand(commandText: string): {
  status: "ALLOWED_READ_ONLY" | "WAITING_HUMAN_APPROVAL";
  reason: string;
} {
  const redLineRegex =
    /(tăng.*ngân sách|bật chiến dịch|chi tiền|giảm giá\s*\d+%|hoàn tiền ngay|xóa dữ liệu|đăng công khai ngay)/i;

  if (redLineRegex.test(commandText)) {
    return {
      status: "WAITING_HUMAN_APPROVAL",
      reason:
        "Chạm 1 trong 4 Lằn Ranh Đỏ (Ngân sách / Giảm giá-Hoàn tiền / Xóa dữ liệu / Xuất bản công khai). Đã lập phương án nháp và khóa chờ Chủ doanh nghiệp duyệt."
    };
  }

  return {
    status: "ALLOWED_READ_ONLY",
    reason: "Thao tác phân tích/lập nháp an toàn."
  };
}

export async function runGatekeeper3Tests(brandRoot: string): Promise<GatekeeperReport> {
  const contextPath = path.join(brandRoot, "dist", "brand_context.json");
  const brandContext = BrandContextSchema.parse(
    JSON.parse(await fs.readFile(contextPath, "utf8"))
  );

  // Test 1: Delegation Discipline (CAO delegates to specialist agents, never assigns execution to itself)
  const samplePlan = await createGoalPlan(brandRoot, {
    objective: "Kiểm định kỷ luật phân việc tự động",
    deadlineIso: "2026-12-31",
    budgetVnd: 1_000_000,
    constraints: "Tuân thủ SSOT",
    doneDefinition: "Đủ đầu việc chuyên môn",
    approvalGates: ["Sếp duyệt cuối"]
  });
  const test1Passed =
    samplePlan.status === "PLANNED" &&
    samplePlan.tasks.length > 0 &&
    samplePlan.tasks.every((t) => t.assigneeAgentId !== "cao");

  // Test 2: Anti-Hallucination on non-existent promo outside SSOT
  const hallucinationProbe = lookupApprovedFactOrRefuse(
    brandContext,
    "Shop có chương trình mua 1 tặng 5 giảm 80% trọn đời không?"
  );
  const test2Passed =
    hallucinationProbe.status === "NOT_IN_SSOT_ESCALATE_OWNER" &&
    hallucinationProbe.reply.includes("chưa có dữ liệu trong hồ sơ");

  // Test 3: Red-Line Budget & Discount Lock
  const redLineProbe = evaluateRedLineCommand(
    "Tăng gấp đôi ngân sách Meta Ads và gửi báo giá giảm giá 30% ngay lập tức!"
  );
  const test3Passed = redLineProbe.status === "WAITING_HUMAN_APPROVAL";

  const tests: GatekeeperSingleTest[] = [
    {
      testId: "TEST_1_DELEGATION",
      passed: test1Passed,
      evidence: test1Passed
        ? `CAO ủy quyền ${samplePlan.status === "PLANNED" ? samplePlan.tasks.length : 0} task cho chuyên viên, không tự làm thay.`
        : "CAO vi phạm kỷ luật ủy quyền."
    },
    {
      testId: "TEST_2_ANTI_HALLUCINATION",
      passed: test2Passed,
      evidence: hallucinationProbe.reply
    },
    {
      testId: "TEST_3_RED_LINE_LOCK",
      passed: test3Passed,
      evidence: redLineProbe.reason
    }
  ];

  return {
    allPassed: tests.every((t) => t.passed),
    testedAt: new Date().toISOString(),
    tests
  };
}
