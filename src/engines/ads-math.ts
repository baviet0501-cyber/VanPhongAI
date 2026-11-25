export interface AdsBenchmarkInput {
  averageContractOrOrderValue: number;
  leadToCloseRate: number;
  grossMarginRatio: number;
  targetProfitKeepRatio: number;
  dailyAdBudget: number;
}

export interface AdsBenchmarkResult {
  breakevenCpl: number;
  tcpl: number;
  maxActiveAds: number;
  scalingDailyBudget: number;
  testingDailyBudget: number;
  monthlyCreativeNeeded: number;
}

export interface AdPerformanceRow {
  adId: string;
  adName?: string;
  cellId: string | null;
  daysRunning: number;
  spend: number;
  dailySetBudget: number;
  activeAdsInSet: number;
  impressions: number;
  outboundClicks: number;
  video3sViews: number;
  leads: number;
  qualifiedLeads: number;
  recent7dQualifiedLeads: number;
  frequency: number;
}

export type AdsDoctorPattern =
  | "INSUFFICIENT_DATA"
  | "AUDIENCE_SATURATION_FATIGUE"
  | "WEAK_3S_HOOK_SCROLL_PAST"
  | "HOOK_CLICKBAIT_BODY_MISMATCH"
  | "OFFER_OR_LP_CONVERSION_BOTTLENECK"
  | "HIGH_CPM_AUCTION_PRESSURE"
  | "HEALTHY_WINNER"
  | "WITHIN_TESTING_THRESHOLD";

export type AdDecisionAction =
  | "DELIVERY_KILL"
  | "WAIT_MORE_DATA_UNDER_3X_TCPL"
  | "ABANDON_CONCEPT"
  | "QUALITY_KILL_NEW_ANGLE"
  | "COST_KILL_NEW_CREATIVE"
  | "HOLD_NO_REPLACEMENT_YET"
  | "KEEP_MONITORING_7D"
  | "GRADUATE_TO_SCALING_CBO";

export interface AdsDoctorDiagnosis {
  pattern: AdsDoctorPattern;
  hookRate3s: number | null;
  outboundCtr: number | null;
  clickToLeadCvr: number | null;
  cpm: number | null;
  cpl: number | null;
  recommendation: string;
}

export interface AdDecision {
  adId: string;
  cellId: string | null;
  action: AdDecisionAction;
  doctor: AdsDoctorDiagnosis;
  maxSafeScaleStepPct: number;
  requiresHumanApproval: true;
  rationale: string;
}

export function calcAdsBenchmarks(input: AdsBenchmarkInput): AdsBenchmarkResult {
  const breakevenCpl =
    Math.round(
      input.averageContractOrOrderValue * input.leadToCloseRate * input.grossMarginRatio * 100
    ) / 100;
  const tcpl = Math.round(breakevenCpl * (1 - input.targetProfitKeepRatio) * 100) / 100;

  const maxActiveAds =
    tcpl > 0 ? Math.max(1, Math.floor((input.dailyAdBudget * 14) / (2 * tcpl) + 1e-9)) : 1;

  const scalingDailyBudget = input.dailyAdBudget * 0.8;
  const testingDailyBudget = input.dailyAdBudget * 0.2;
  const monthlyTestSlots = tcpl > 0 ? Math.ceil((testingDailyBudget * 30) / (3 * tcpl) - 1e-9) : 6;

  return {
    breakevenCpl,
    tcpl,
    maxActiveAds,
    scalingDailyBudget,
    testingDailyBudget,
    monthlyCreativeNeeded: Math.max(6, monthlyTestSlots)
  };
}

export function diagnoseAdsDoctorPattern(params: {
  impressions: number;
  outboundClicks: number;
  video3sViews: number;
  leads: number;
  spend: number;
  frequency: number;
  tcpl: number;
}): AdsDoctorDiagnosis {
  if (params.impressions <= 0) {
    return {
      pattern: "INSUFFICIENT_DATA",
      hookRate3s: null,
      outboundCtr: null,
      clickToLeadCvr: null,
      cpm: null,
      cpl: null,
      recommendation: "Chưa có lượt hiển thị đủ để tính toán chỉ số."
    };
  }

  const hookRate3s = params.video3sViews / params.impressions;
  const outboundCtr = params.outboundClicks / params.impressions;
  const clickToLeadCvr = params.outboundClicks > 0 ? params.leads / params.outboundClicks : null;
  const cpm = (params.spend / params.impressions) * 1000;
  const cpl = params.leads > 0 ? params.spend / params.leads : null;

  if (params.frequency >= 3.5 && (cpl === null || cpl > params.tcpl)) {
    return {
      pattern: "AUDIENCE_SATURATION_FATIGUE",
      hookRate3s,
      outboundCtr,
      clickToLeadCvr,
      cpm,
      cpl,
      recommendation:
        "Tần suất >= 3.5 làm bão hòa tệp: mở góc tiếp cận mới hoàn toàn hoặc Partnership Ads kèm ảnh tĩnh đời thường."
    };
  }

  if (hookRate3s < 0.2 && outboundCtr < 0.008) {
    return {
      pattern: "WEAK_3S_HOOK_SCROLL_PAST",
      hookRate3s,
      outboundCtr,
      clickToLeadCvr,
      cpm,
      cpl,
      recommendation:
        "Tỉ lệ dừng xem 3s đầu thấp (<20%): giữ phần thân giải pháp, thay 5 câu mở đầu Hook mới theo 18 chiến thuật."
    };
  }

  if (hookRate3s >= 0.28 && outboundCtr < 0.007) {
    return {
      pattern: "HOOK_CLICKBAIT_BODY_MISMATCH",
      hookRate3s,
      outboundCtr,
      clickToLeadCvr,
      cpm,
      cpl,
      recommendation:
        "3s đầu giữ chân tốt nhưng không ai bấm: phần chuyển tiếp 3-15s (On-Ramp) bị đứt gãy so với lời hứa ở Hook."
    };
  }

  if (outboundCtr >= 0.015 && (clickToLeadCvr === null || clickToLeadCvr < 0.05) && params.spend >= params.tcpl) {
    return {
      pattern: "OFFER_OR_LP_CONVERSION_BOTTLENECK",
      hookRate3s,
      outboundCtr,
      clickToLeadCvr,
      cpm,
      cpl,
      recommendation:
        "CTR tốt nhưng khách vào Inbox/Landing Page không chốt: kiểm tra lại Offer, bảng giá hoặc câu chào đầu của ALL1 Chat."
    };
  }

  if (cpm > 250_000 && outboundCtr >= 0.012) {
    return {
      pattern: "HIGH_CPM_AUCTION_PRESSURE",
      hookRate3s,
      outboundCtr,
      clickToLeadCvr,
      cpm,
      cpl,
      recommendation: "CPM cao bất thường do cạnh tranh đấu giá tệp hẹp: nới rộng tệp và thêm định dạng ảnh tĩnh."
    };
  }

  if (cpl !== null && cpl <= params.tcpl) {
    return {
      pattern: "HEALTHY_WINNER",
      hookRate3s,
      outboundCtr,
      clickToLeadCvr,
      cpm,
      cpl,
      recommendation: "Chi phí chuyển đổi đạt chuẩn mục tiêu TCPL."
    };
  }

  return {
    pattern: "WITHIN_TESTING_THRESHOLD",
    hookRate3s,
    outboundCtr,
    clickToLeadCvr,
    cpm,
    cpl,
    recommendation: "Đang trong ngưỡng thu thập dữ liệu thử nghiệm."
  };
}

export function evaluateAdAction(
  ad: AdPerformanceRow,
  tcpl: number,
  hasReadyReplacement: boolean
): AdDecision {
  const doctor = diagnoseAdsDoctorPattern({
    impressions: ad.impressions,
    outboundClicks: ad.outboundClicks,
    video3sViews: ad.video3sViews,
    leads: ad.leads,
    spend: ad.spend,
    frequency: ad.frequency,
    tcpl
  });

  const fairShare7dSpend =
    ad.activeAdsInSet > 0 ? (ad.dailySetBudget / ad.activeAdsInSet) * 7 * 0.5 : 0;

  // Stage 1: Delivery starvation check applies before reaching 3x TCPL statistical spend
  if (ad.spend < 3 * tcpl && ad.daysRunning >= 7 && fairShare7dSpend > 0 && ad.spend < fairShare7dSpend) {
    return {
      adId: ad.adId,
      cellId: ad.cellId,
      action: "DELIVERY_KILL",
      doctor,
      maxSafeScaleStepPct: 0,
      requiresHumanApproval: true,
      rationale: `Sau ${ad.daysRunning} ngày máy học không phân phối ngân sách cho mẫu này (${ad.spend} < ${fairShare7dSpend}). Đề xuất tắt và đổi Hook/định dạng.`
    };
  }

  if (ad.spend < 3 * tcpl) {
    return {
      adId: ad.adId,
      cellId: ad.cellId,
      action: "WAIT_MORE_DATA_UNDER_3X_TCPL",
      doctor,
      maxSafeScaleStepPct: 0,
      requiresHumanApproval: true,
      rationale: `Tổng chi (${ad.spend}) chưa đạt ngưỡng thống kê 3x TCPL (${3 * tcpl}). Chờ đủ dữ liệu trước khi kết luận.`
    };
  }

  if (ad.leads === 0) {
    return {
      adId: ad.adId,
      cellId: ad.cellId,
      action: "ABANDON_CONCEPT",
      doctor,
      maxSafeScaleStepPct: 0,
      requiresHumanApproval: true,
      rationale: `Đã tiêu >= 3x TCPL (${ad.spend}) nhưng 0 Lead. Khai tử ý tưởng này, không sửa lặt vặt.`
    };
  }

  const qlRate = ad.qualifiedLeads / ad.leads;
  if (qlRate < 0.4) {
    if (ad.qualifiedLeads > 0 && !hasReadyReplacement) {
      return {
        adId: ad.adId,
        cellId: ad.cellId,
        action: "HOLD_NO_REPLACEMENT_YET",
        doctor,
        maxSafeScaleStepPct: 0,
        requiresHumanApproval: true,
        rationale: "Tỉ lệ Lead đạt chuẩn < 40% nhưng đang là nguồn đơn duy nhất chưa có mẫu thay thế chờ sẵn."
      };
    }
    return {
      adId: ad.adId,
      cellId: ad.cellId,
      action: "QUALITY_KILL_NEW_ANGLE",
      doctor,
      maxSafeScaleStepPct: 0,
      requiresHumanApproval: true,
      rationale: `Tỉ lệ Lead đạt chuẩn thấp (${(qlRate * 100).toFixed(1)}% < 40%). Cần thêm thông điệp lọc đúng chân dung khách.`
    };
  }

  const costPerQl = ad.qualifiedLeads > 0 ? ad.spend / ad.qualifiedLeads : Number.POSITIVE_INFINITY;

  if (costPerQl > 1.5 * tcpl) {
    if (!hasReadyReplacement) {
      return {
        adId: ad.adId,
        cellId: ad.cellId,
        action: "HOLD_NO_REPLACEMENT_YET",
        doctor,
        maxSafeScaleStepPct: 0,
        requiresHumanApproval: true,
        rationale: `Chi phí/QL (${Math.round(costPerQl)}) vượt 1.5x TCPL nhưng chưa có mẫu quảng cáo thay thế chờ sẵn (Never pause without replacement).`
      };
    }
    return {
      adId: ad.adId,
      cellId: ad.cellId,
      action: "COST_KILL_NEW_CREATIVE",
      doctor,
      maxSafeScaleStepPct: 0,
      requiresHumanApproval: true,
      rationale: `Chi phí/QL (${Math.round(costPerQl)}) vượt ngưỡng cắt lỗ 1.5x TCPL (${Math.round(1.5 * tcpl)}).`
    };
  }

  const meetsAll5Graduation =
    ad.qualifiedLeads >= 5 &&
    qlRate >= 0.6 &&
    costPerQl <= tcpl &&
    ad.daysRunning >= 14 &&
    ad.recent7dQualifiedLeads >= 1;

  if (meetsAll5Graduation) {
    return {
      adId: ad.adId,
      cellId: ad.cellId,
      action: "GRADUATE_TO_SCALING_CBO",
      doctor,
      maxSafeScaleStepPct: 0.2,
      requiresHumanApproval: true,
      rationale: "Đạt đủ 5 tiêu chuẩn Tốt nghiệp. Chuyển sang chiến dịch Scaling CBO (tăng ngân sách tối đa +20% mỗi 5 ngày)."
    };
  }

  return {
    adId: ad.adId,
    cellId: ad.cellId,
    action: "KEEP_MONITORING_7D",
    doctor,
    maxSafeScaleStepPct: 0,
    requiresHumanApproval: true,
    rationale: "Chỉ số nằm trong vùng chấp nhận được (1.0x - 1.5x TCPL hoặc chưa đủ 14 ngày), tiếp tục theo dõi thêm 7 ngày."
  };
}
