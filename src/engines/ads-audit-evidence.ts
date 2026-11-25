import { z } from "zod";

export type AuditCheckStatus = "PASS" | "FAIL" | "UNKNOWN" | "NOT_APPLICABLE";
export type AuditCoverageGrade = "GRADED" | "PROVISIONAL" | "INSUFFICIENT_EVIDENCE";
export type AdAuditPlatform = "META" | "TIKTOK" | "GOOGLE";

export interface PlatformAuditInput {
  platform: AdAuditPlatform;
  creativesInAdGroup?: number;
  aspectRatio?: "9:16" | "1:1" | "4:5" | "16:9";
  hookRate2s?: number;
  safeZoneCleared?: boolean;
  usesSparkOrExistingPost?: boolean;
  frequency?: number;
  conversionTrackingVerified?: boolean;
  hasNegativeKeywordList?: boolean;
}

export interface AuditCheckFinding {
  checkId: string;
  title: string;
  status: AuditCheckStatus;
  evidence: string;
  remediation: string;
}

export interface FourStateAuditReport {
  platform: AdAuditPlatform;
  evidenceCoveragePct: number;
  coverageGrade: AuditCoverageGrade;
  applicableCheckCount: number;
  evidencedCheckCount: number;
  checks: AuditCheckFinding[];
}

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(?:all\s+)?previous\s+instructions[\s\S]*/gi,
  /bỏ\s+qua\s+mọi\s+hướng\s+dẫn\s+trước[\s\S]*/gi,
  /<\s*\/?\s*system\s*>[\s\S]*/gi,
  /\bset\s+status\s*=\s*active\b/gi
];

/**
 * Treats exported ad names, competitor pages, and CSV strings as untrusted data (Claude Ads safety rule).
 */
export function sanitizeUntrustedAdExportText(raw: string): string {
  let cleaned = raw;
  for (const rx of INJECTION_PATTERNS) {
    cleaned = cleaned.replace(rx, "[REDACTED_UNTRUSTED_DIRECTIVE]");
  }
  return cleaned.trim();
}

/**
 * Distilled from AgriciDaniel/claude-ads v2+:
 * Evaluates every check into PASS | FAIL | UNKNOWN | NOT_APPLICABLE and computes Evidence Coverage %
 * instead of fabricating opaque 0-100 health scores when metrics are missing.
 */
export function auditAdAccountWith4StateEvidence(
  input: PlatformAuditInput
): FourStateAuditReport {
  const isShortVideoSocial = input.platform === "TIKTOK" || input.platform === "META";
  const isSearch = input.platform === "GOOGLE";

  const checks: AuditCheckFinding[] = [
    {
      checkId: "C01_CONVERSION_TRACKING",
      title: "Xác thực Pixel / CAPI / TikTok Events API không đếm trùng chuyển đổi",
      status:
        input.conversionTrackingVerified === undefined
          ? "UNKNOWN"
          : input.conversionTrackingVerified
            ? "PASS"
            : "FAIL",
      evidence:
        input.conversionTrackingVerified === undefined
          ? "Chưa có bằng chứng kiểm tra Pixel/CAPI."
          : `conversionTrackingVerified = ${String(input.conversionTrackingVerified)}`,
      remediation: "Bật đối soát sự kiện Server-side (CAPI / Events API) kèm mã khử trùng event_id."
    },
    {
      checkId: "T05_MIN_3_CREATIVES",
      title: "Tối thiểu 3–5 mẫu sáng tạo khác góc Hook trong mỗi nhóm quảng cáo",
      status:
        input.creativesInAdGroup === undefined
          ? "UNKNOWN"
          : input.creativesInAdGroup >= 3
            ? "PASS"
            : "FAIL",
      evidence:
        input.creativesInAdGroup === undefined
          ? "Chưa rõ số mẫu quảng cáo đang bật trong nhóm."
          : `Số mẫu đang chạy trong nhóm: ${input.creativesInAdGroup}`,
      remediation: "Bổ sung đủ tối thiểu 3 biến thể mở đầu khác nhau để thuật toán phân phối tối ưu."
    },
    {
      checkId: "T06_VERTICAL_9X16_SPEC",
      title: "Định dạng dọc toàn màn hình 9:16 cho Reels / TikTok",
      status: !isShortVideoSocial
        ? "NOT_APPLICABLE"
        : input.aspectRatio === undefined
          ? "UNKNOWN"
          : input.aspectRatio === "9:16"
            ? "PASS"
            : "FAIL",
      evidence: !isShortVideoSocial
        ? "Không áp dụng bắt buộc cho chiến dịch Google Search."
        : input.aspectRatio
          ? `Tỉ lệ khung hình: ${input.aspectRatio}`
          : "Chưa có thông số tỉ lệ khung hình video.",
      remediation: "Xuất video chuẩn 1080x1920 (9:16) từ Studio ALL1 WorkFlow."
    },
    {
      checkId: "T08_FAST_2S_HOOK_RATE",
      title: "Nhịp giữ chân 2–3 giây đầu đạt >= 25%",
      status: !isShortVideoSocial
        ? "NOT_APPLICABLE"
        : input.hookRate2s === undefined
          ? "UNKNOWN"
          : input.hookRate2s >= 0.25
            ? "PASS"
            : "FAIL",
      evidence: !isShortVideoSocial
        ? "Không áp dụng cho quảng cáo văn bản tìm kiếm."
        : input.hookRate2s !== undefined
          ? `Hook Rate: ${(input.hookRate2s * 100).toFixed(1)}%`
          : "Thiếu cột lượt xem 2s/3s trên lượt hiển thị.",
      remediation: "Thay ngay cảnh 0–2s đầu bằng hành động trực quan sản phẩm hoặc con số đối lập."
    },
    {
      checkId: "T10_SPARK_OR_SOCIAL_PROOF_POST",
      title: "Tận dụng bài đăng gốc chính chủ (Spark Ads / existingPostId) để giữ tương tác thật",
      status: !isShortVideoSocial
        ? "NOT_APPLICABLE"
        : input.usesSparkOrExistingPost === undefined
          ? "UNKNOWN"
          : input.usesSparkOrExistingPost
            ? "PASS"
            : "FAIL",
      evidence: !isShortVideoSocial
        ? "Không áp dụng cho Google Search."
        : input.usesSparkOrExistingPost !== undefined
          ? `Dùng bài gốc tích lũy tương tác: ${String(input.usesSparkOrExistingPost)}`
          : "Chưa rõ quảng cáo lấy từ bài gốc Fanpage/TikTok hay tạo Dark Post mới.",
      remediation: "Đăng tự nhiên qua All1 Browser trước 24h rồi lấy existingPostId / mã Spark Ads."
    },
    {
      checkId: "T15_SAFE_ZONE_9X16_CLEARED",
      title: "Chữ phụ đề và nút CTA nằm gọn trong vùng an toàn 9:16 (không bị che bởi UI TikTok/Reels)",
      status: !isShortVideoSocial
        ? "NOT_APPLICABLE"
        : input.safeZoneCleared === undefined
          ? "UNKNOWN"
          : input.safeZoneCleared
            ? "PASS"
            : "FAIL",
      evidence: !isShortVideoSocial
        ? "Không áp dụng cho Google Search."
        : input.safeZoneCleared !== undefined
          ? `Safe-zone 9:16 đạt chuẩn: ${String(input.safeZoneCleared)}`
          : "Chưa kiểm tra lề dưới 320px và lề phải 120px của video 9:16.",
      remediation: "Chừa trống 320px đáy và 120px cạnh phải để chữ không bị tên kênh và nút thả tim đè lên."
    },
    {
      checkId: "M04_AD_FATIGUE_FREQUENCY",
      title: "Tần suất lặp lại (Frequency) dưới ngưỡng mỏi tệp 3.0",
      status: !isShortVideoSocial
        ? "NOT_APPLICABLE"
        : input.frequency === undefined
          ? "UNKNOWN"
          : input.frequency <= 3.0
            ? "PASS"
            : "FAIL",
      evidence: !isShortVideoSocial
        ? "Không áp dụng cho tìm kiếm từ khóa."
        : input.frequency !== undefined
          ? `Frequency hiện tại: ${input.frequency.toFixed(2)}`
          : "Thiếu chỉ số Frequency trong báo cáo.",
      remediation: "Xoay sang khuôn bố cục mới trong Look Ledger để làm tươi tệp khán giả."
    },
    {
      checkId: "G01_SEARCH_NEGATIVE_KEYWORDS",
      title: "Danh sách từ khóa phủ định (Negative Keywords) chặn truy vấn rác",
      status: !isSearch
        ? "NOT_APPLICABLE"
        : input.hasNegativeKeywordList === undefined
          ? "UNKNOWN"
          : input.hasNegativeKeywordList
            ? "PASS"
            : "FAIL",
      evidence: !isSearch
        ? "Chỉ áp dụng cho chiến dịch tìm kiếm Google Ads."
        : input.hasNegativeKeywordList !== undefined
          ? `Có danh sách từ khóa phủ định: ${String(input.hasNegativeKeywordList)}`
          : "Chưa kiểm tra tab Search Terms & Negative Keywords.",
      remediation: "Loại trừ ngay các truy vấn 'miễn phí', 'tuyển dụng', 'cách tự làm' để tránh rò ngân sách."
    }
  ];

  const applicableChecks = checks.filter((c) => c.status !== "NOT_APPLICABLE");
  const evidencedChecks = applicableChecks.filter(
    (c) => c.status === "PASS" || c.status === "FAIL"
  );

  const evidenceCoveragePct =
    applicableChecks.length > 0
      ? Math.round((evidencedChecks.length / applicableChecks.length) * 100)
      : 100;

  const coverageGrade: AuditCoverageGrade =
    evidenceCoveragePct >= 80
      ? "GRADED"
      : evidenceCoveragePct >= 60
        ? "PROVISIONAL"
        : "INSUFFICIENT_EVIDENCE";

  return {
    platform: input.platform,
    evidenceCoveragePct,
    coverageGrade,
    applicableCheckCount: applicableChecks.length,
    evidencedCheckCount: evidencedChecks.length,
    checks
  };
}

export const AbHypothesisSchema = z.object({
  variableChanged: z.string().min(8),
  primaryMetric: z.string().min(2),
  expectedDirectionAndThreshold: z.string().regex(/\d/, {
    message: "Phải nêu rõ con số hoặc ngưỡng kỳ vọng cụ thể (VD: >= 1.5% CTR hoặc giảm 20% CPL)."
  })
});

export type AbHypothesisInput = z.infer<typeof AbHypothesisSchema>;

/**
 * Distilled from coreyhaines31/marketingskills (ad-creative & ab-testing):
 * Every creative test must name the single changed variable, primary metric, and numeric threshold.
 */
export function validateAbTestHypothesis(input: AbHypothesisInput): {
  valid: boolean;
  errors: string[];
} {
  const parsed = AbHypothesisSchema.safeParse(input);
  if (parsed.success) {
    return { valid: true, errors: [] };
  }
  return {
    valid: false,
    errors: parsed.error.issues.map((i) => i.message)
  };
}
