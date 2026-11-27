import type {
  BusinessModel,
  FunnelBlueprint,
  IndustryPack
} from "../schemas/brand-context.schema.js";
import type { BrandAuditCard } from "./auto-recon.js";

export interface QuizQuestion {
  id: string;
  axis: 1 | 2 | 3 | 4 | 5;
  question: string;
  required: boolean;
}

const FULL_12_MODULAR_QUESTIONS: QuizQuestion[] = [
  { id: "q01_product_nature", axis: 1, question: "Bạn đang bán loại sản phẩm/dịch vụ nào (COD, SaaS, Đặt lịch, B2B)?", required: true },
  { id: "q02_gross_margin_and_cod", axis: 1, question: "Biên lợi nhuận gộp trước Ads và tỉ lệ hoàn/hủy đơn trung bình là bao nhiêu?", required: true },
  { id: "q03_repeat_or_replenishment", axis: 1, question: "Khách mua 1 lần hay mua lặp lại (chu kỳ dùng hết bao nhiêu ngày)?", required: true },
  { id: "q04_conversion_paths", axis: 2, question: "Khách chốt đơn qua kênh nào (ALL1 Chat, Web Checkout, Báo giá B2B, Sàn TMĐT)?", required: true },
  { id: "q05_aov_bracket", axis: 2, question: "Giá trị đơn hàng đầu tiên trung bình (AOV) nằm ở mức nào?", required: true },
  { id: "q06_traffic_sources", axis: 3, question: "Nguồn kéo khách chủ lực sẽ chạy (ALL1 WorkFlow, Meta Ads, SEO, Chăm khách cũ)?", required: true },
  { id: "q07_ready_connections", axis: 3, question: "Bạn đã sẵn sàng kết nối dữ liệu nào hôm nay (Meta Ads Token/CSV, All1 Browser, SePay)?", required: true },
  { id: "q08_compliance_sensitivity", axis: 4, question: "Sản phẩm có thuộc nhóm kiểm duyệt gắt (Y tế, Mỹ phẩm, TPCN, Tài chính, BĐS) không?", required: true },
  { id: "q09_brand_banned_words", axis: 4, question: "Những từ vựng hoặc cam kết nào thương hiệu TUYỆT ĐỐI CẤM dùng?", required: false },
  { id: "q10_first_14d_goal", axis: 5, question: "Đâu là mục tiêu số 1 cần thấy kết quả trong 14 ngày đầu?", required: true },
  { id: "q11_reviewer_bandwidth", axis: 5, question: "Quy mô người duyệt bài hàng ngày (1 người <30p hay đội vận hành)?", required: true },
  { id: "q12_ai_host_environment", axis: 5, question: "Bạn đang chạy Văn Phòng AI trên nền tảng nào (Claude, Antigravity, Codex, ALL1)?", required: true }
];

export const SUGGESTED_INDUSTRY_PACK_BY_BUSINESS_MODEL: Record<BusinessModel, IndustryPack> = {
  PHYSICAL_COD: "PACK_01_FAST_RETAIL",
  PHYSICAL_PREPAID: "PACK_03_REPEAT_ECOM",
  DIGITAL_INSTANT: "PACK_03_REPEAT_ECOM",
  SERVICE_BOOKING: "PACK_02_HIGH_TICKET_SERVICE",
  SUBSCRIPTION: "PACK_05_SAAS_TECH",
  B2B: "PACK_04_B2B_WHOLESALE"
};

export function buildFunnelBlueprintForIndustryPack(pack: IndustryPack): FunnelBlueprint {
  switch (pack) {
    case "PACK_02_HIGH_TICKET_SERVICE":
      return buildFunnelBlueprintForHint({
        isZeroData: false,
        brandNameCandidate: null,
        uspCandidate: null,
        detectedIndustryHint: "HIGH_TICKET_SERVICE",
        complianceLevel: "R2_STANDARD",
        primaryHexCandidate: null,
        scannedSkus: [],
        proofCandidates: [],
        conflicts: [],
        weakPositioningWarnings: []
      });
    case "PACK_03_REPEAT_ECOM":
      return buildFunnelBlueprintForHint({
        isZeroData: false,
        brandNameCandidate: null,
        uspCandidate: null,
        detectedIndustryHint: "REPEAT_ECOM_COSMETICS_HEALTH",
        complianceLevel: "R2_STANDARD",
        primaryHexCandidate: null,
        scannedSkus: [],
        proofCandidates: [],
        conflicts: [],
        weakPositioningWarnings: []
      });
    case "PACK_04_B2B_WHOLESALE":
      return buildFunnelBlueprintForHint({
        isZeroData: false,
        brandNameCandidate: null,
        uspCandidate: null,
        detectedIndustryHint: "B2B_WHOLESALE_FACTORY",
        complianceLevel: "R2_STANDARD",
        primaryHexCandidate: null,
        scannedSkus: [],
        proofCandidates: [],
        conflicts: [],
        weakPositioningWarnings: []
      });
    case "PACK_05_SAAS_TECH":
      return buildFunnelBlueprintForHint({
        isZeroData: false,
        brandNameCandidate: null,
        uspCandidate: null,
        detectedIndustryHint: "SAAS_TECH",
        complianceLevel: "R2_STANDARD",
        primaryHexCandidate: null,
        scannedSkus: [],
        proofCandidates: [],
        conflicts: [],
        weakPositioningWarnings: []
      });
    case "CUSTOM_HYBRID":
      return buildFunnelBlueprintForHint({
        isZeroData: false,
        brandNameCandidate: null,
        uspCandidate: null,
        detectedIndustryHint: "HYBRID_ECOM_AND_B2B",
        complianceLevel: "R2_STANDARD",
        primaryHexCandidate: null,
        scannedSkus: [],
        proofCandidates: [],
        conflicts: [],
        weakPositioningWarnings: []
      });
    case "PACK_01_FAST_RETAIL":
    default:
      return buildFunnelBlueprintForHint({
        isZeroData: false,
        brandNameCandidate: null,
        uspCandidate: null,
        detectedIndustryHint: "FAST_RETAIL",
        complianceLevel: "R2_STANDARD",
        primaryHexCandidate: null,
        scannedSkus: [],
        proofCandidates: [],
        conflicts: [],
        weakPositioningWarnings: []
      });
  }
}

export function buildFunnelBlueprintForHint(audit: BrandAuditCard): FunnelBlueprint {
  switch (audit.detectedIndustryHint) {
    case "HIGH_TICKET_SERVICE":
      return {
        industryPack: "PACK_02_HIGH_TICKET_SERVICE",
        secondaryPack: null,
        persuasionFrameworks: ["ACCA", "DAGMAR"],
        contentAllocationModel: "TOFU_MOFU_BOFU",
        stageWeights: { tofu: 0.4, mofu: 0.35, bofu: 0.25 },
        lifecycleFramework: "KOTLER_5A",
        replenishmentCycleDays: null,
        ahaMomentMilestone: null,
        northStarKpis: ["qualified_leads", "cost_per_qualified_lead", "appointment_show_up_rate"]
      };

    case "REPEAT_ECOM_COSMETICS_HEALTH":
      return {
        industryPack: "PACK_03_REPEAT_ECOM",
        secondaryPack: null,
        persuasionFrameworks: ["PAS", "AIDA"],
        contentAllocationModel: "SEE_THINK_DO_CARE",
        stageWeights: { see: 0.35, think: 0.3, do: 0.2, care: 0.15 },
        lifecycleFramework: "KOTLER_5A_AND_FLYWHEEL",
        replenishmentCycleDays: 30,
        ahaMomentMilestone: null,
        northStarKpis: ["outbound_ctr", "net_roas_after_cod_return", "repeat_purchase_rate"]
      };

    case "B2B_WHOLESALE_FACTORY":
      return {
        industryPack: "PACK_04_B2B_WHOLESALE",
        secondaryPack: null,
        persuasionFrameworks: ["ACCA"],
        contentAllocationModel: "TOFU_MOFU_BOFU",
        stageWeights: { tofu: 0.3, mofu: 0.45, bofu: 0.25 },
        lifecycleFramework: "BOWTIE",
        replenishmentCycleDays: 45,
        ahaMomentMilestone: null,
        northStarKpis: ["activated_dealers", "dealer_reorder_rate", "upsell_cross_sell_revenue"]
      };

    case "SAAS_TECH":
      return {
        industryPack: "PACK_05_SAAS_TECH",
        secondaryPack: null,
        persuasionFrameworks: ["PAS", "ACCA"],
        contentAllocationModel: "RARRA",
        stageWeights: { retention_activation: 0.45, referral: 0.2, acquisition: 0.35 },
        lifecycleFramework: "AARRR_HEART",
        replenishmentCycleDays: 30,
        ahaMomentMilestone: "Hoàn thành tác vụ cốt lõi đầu tiên trong 5 phút",
        northStarKpis: ["aha_activation_rate", "d7_retention", "monthly_churn_rate"]
      };

    case "HYBRID_ECOM_AND_B2B":
      return {
        industryPack: "CUSTOM_HYBRID",
        secondaryPack: "PACK_04_B2B_WHOLESALE",
        persuasionFrameworks: ["PAS", "ACCA", "AIDA"],
        contentAllocationModel: "SEE_THINK_DO_CARE",
        stageWeights: { see: 0.3, think: 0.3, do: 0.25, care: 0.15 },
        lifecycleFramework: "BOWTIE",
        replenishmentCycleDays: 30,
        ahaMomentMilestone: null,
        northStarKpis: ["net_roas_after_cod_return", "dealer_reorder_rate", "upsell_cross_sell_revenue"]
      };

    case "FAST_RETAIL":
    case "UNKNOWN":
    default:
      return {
        industryPack: "PACK_01_FAST_RETAIL",
        secondaryPack: null,
        persuasionFrameworks: ["PAS", "AISDALSLove"],
        contentAllocationModel: "TOFU_MOFU_BOFU",
        stageWeights: { tofu: 0.4, mofu: 0.35, bofu: 0.25 },
        lifecycleFramework: "KOTLER_5A",
        replenishmentCycleDays: null,
        ahaMomentMilestone: null,
        northStarKpis: ["outbound_ctr", "inbox_close_rate", "delivered_order_rate"]
      };
  }
}

export function selectFunnelAndDeltaQuiz(audit: BrandAuditCard): {
  funnelBlueprint: FunnelBlueprint;
  deltaQuestions: QuizQuestion[];
} {
  const funnelBlueprint = buildFunnelBlueprintForHint(audit);

  if (audit.isZeroData) {
    return {
      funnelBlueprint,
      deltaQuestions: FULL_12_MODULAR_QUESTIONS
    };
  }

  // Dynamic Delta Quiz: ask ONLY 4-5 missing internal metrics not visible on public websites/files
  const deltaQuestions: QuizQuestion[] = [
    {
      id: "unit_economics_and_cod",
      axis: 1,
      question: "Giá vốn trung bình (%) và tỉ lệ hoàn/hủy đơn COD thực tế là bao nhiêu để khóa trần cắt lỗ Meta Ads (TCPL)?",
      required: true
    },
    {
      id: "conversion_channels",
      axis: 2,
      question: "Luồng chốt đơn chính (ALL1 Chat / Sàn Shopee-TikTok / Web / Báo giá sỉ) và mục tiêu 14 ngày đầu?",
      required: true
    },
    {
      id: "internal_banned_words",
      axis: 4,
      question: "Có từ vựng cấm kỵ nội bộ hoặc cam kết nào tuyệt đối không cho phép AI hứa với khách không?",
      required: false
    },
    {
      id: "reviewer_bandwidth",
      axis: 5,
      question: "Ai sẽ là người duyệt bài & chiến dịch hàng ngày (1 mình bạn <30p hay có đội ngũ phụ trách)?",
      required: true
    }
  ];

  if (
    funnelBlueprint.industryPack === "PACK_03_REPEAT_ECOM" ||
    funnelBlueprint.industryPack === "CUSTOM_HYBRID"
  ) {
    deltaQuestions.splice(1, 0, {
      id: "replenishment_cycle_days",
      axis: 1,
      question: "Trung bình khách dùng bao nhiêu ngày thì hết 1 sản phẩm để ALL1 Chat tự động nhắc mua lại đúng ngày?",
      required: true
    });
  } else if (funnelBlueprint.industryPack === "PACK_05_SAAS_TECH") {
    deltaQuestions.splice(1, 0, {
      id: "aha_moment_milestone",
      axis: 1,
      question: "Hành động đầu tiên nào trong phần mềm chứng tỏ người dùng mới đã chạm 'Aha Moment'?",
      required: true
    });
  }

  return {
    funnelBlueprint,
    deltaQuestions
  };
}
