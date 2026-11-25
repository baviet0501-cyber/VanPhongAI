import type { ComplianceLevel } from "../schemas/brand-context.schema.js";
import type { VideoSceneSpec } from "../schemas/workflow-and-chat.schema.js";

export type ViolationCode =
  | "AI_SLOP_REBUTTAL"
  | "AI_SLOP_BUZZWORD"
  | "AI_SLOP_FILLER_OPENER"
  | "EM_DASH_SPAM"
  | "VN_LEGAL_SUPERLATIVE"
  | "VN_STRICT_MEDICAL_CLAIM"
  | "VN_STRICT_INCOME_CLAIM"
  | "META_PERSONAL_ATTRIBUTE"
  | "BRAND_BANNED_WORD"
  | "UNVERIFIED_SOCIAL_PROOF";

export interface CopyViolation {
  code: ViolationCode;
  matchedText: string;
  message: string;
}

export interface CopyLintContext {
  complianceLevel: ComplianceLevel;
  brandBannedWords: string[];
  approvedLegalExceptions: string[];
  approvedProofSnippets: string[];
}

export interface CopyLintResult {
  passed: boolean;
  floorViolations: CopyViolation[];
  warnings: CopyViolation[];
}

const REBUTTAL_PATTERNS: RegExp[] = [
  /không\s+phải\s+[^.!?\n]{2,80}\s*(?:—|-|,)?\s*mà\s+là/iu,
  /đây\s+không\s+chỉ\s+là\s+[^.!?\n]{2,80}\s*(?:—|-|,)?\s*đây\s+là/iu,
  /\bnot\s+(?:just\s+)?a\s+[^.!?\n]{2,50}[.,—-]\s*(?:it'?s\s+)?a\b/iu
];

const FILLER_OPENER_PATTERNS: RegExp[] = [
  /^\s*trong\s+bối\s+cảnh\b/iu,
  /^\s*giữa\s+thời\s+đại\s+4\.0\b/iu,
  /^\s*in\s+today'?s\s+fast-paced\b/iu
];

const AI_BUZZWORDS: string[] = [
  "giải pháp toàn diện",
  "kỷ nguyên mới",
  "khai phóng tiềm năng",
  "tối ưu hóa vượt trội",
  "giải pháp hoàn hảo",
  "nâng tầm trải nghiệm",
  "seamless",
  "unleash",
  "supercharge",
  "delve into",
  "world-class"
];

const VN_SUPERLATIVES: string[] = [
  "số 1 việt nam",
  "tốt nhất thị trường",
  "rẻ nhất thị trường",
  "duy nhất tại việt nam",
  "cam kết 100%",
  "hiệu quả 100%",
  "khỏi 100%",
  "tuyệt đối an toàn"
];

const VN_STRICT_MEDICAL_CLAIMS: string[] = [
  "trị dứt điểm",
  "đặc trị",
  "chữa khỏi hẳn",
  "vĩnh viễn không tái phát",
  "thay thế thuốc chữa bệnh",
  "thay thế thuốc",
  "bác sĩ khuyên dùng",
  "giảm cân cấp tốc"
];

const VN_STRICT_INCOME_CLAIMS: string[] = [
  "cam kết x3 doanh số",
  "kiếm trăm triệu dễ dàng",
  "làm giàu tự động không cần làm gì"
];

const META_PERSONAL_PATTERNS: RegExp[] = [
  /bạn\s+đang\s+(?:béo\s+phì|thừa\s+cân|mắc\s+bệnh|tự\s+ti|nợ\s+nần)/iu
];

const SOCIAL_PROOF_NUMBER_PATTERNS: RegExp[] = [
  /hơn\s+\d[\d.,]*\+?\s*khách\s+hàng\s+tin\s+dùng/iu,
  /\d[\d.,]*\+?\s*doanh\s+nghiệp\s+đã\s+sử\s+dụng/iu
];

function isWhitelisted(phrase: string, exceptions: string[]): boolean {
  const lower = phrase.toLowerCase();
  return exceptions.some((ex) => ex.toLowerCase().includes(lower) || lower.includes(ex.toLowerCase()));
}

export function lintMarketingCopy(text: string, ctx: CopyLintContext): CopyLintResult {
  const floorViolations: CopyViolation[] = [];
  const warnings: CopyViolation[] = [];
  const lowerText = text.toLowerCase();

  for (const regex of REBUTTAL_PATTERNS) {
    const m = regex.exec(text);
    if (m) {
      floorViolations.push({
        code: "AI_SLOP_REBUTTAL",
        matchedText: m[0],
        message: "Dính nhịp phản đề văn mẫu AI ('Không phải X mà là Y'). Hãy nêu trực tiếp lợi ích đo được."
      });
    }
  }

  for (const regex of FILLER_OPENER_PATTERNS) {
    const m = regex.exec(text);
    if (m) {
      floorViolations.push({
        code: "AI_SLOP_FILLER_OPENER",
        matchedText: m[0],
        message: "Câu mở đầu dẫn nhập sáo rỗng. Vào thẳng nỗi đau hoặc con số ở giây đầu tiên."
      });
    }
  }

  for (const buzz of AI_BUZZWORDS) {
    if (lowerText.includes(buzz)) {
      floorViolations.push({
        code: "AI_SLOP_BUZZWORD",
        matchedText: buzz,
        message: `Từ sáo rỗng bơm thổi "${buzz}". Đổi sang hành động và con số cụ thể.`
      });
    }
  }

  const emDashCount = (text.match(/—/g) ?? []).length;
  if (emDashCount >= 2) {
    warnings.push({
      code: "EM_DASH_SPAM",
      matchedText: "— (x" + emDashCount + ")",
      message: "Lạm dụng dấu gạch ngang dài (—) đặc trưng văn mẫu AI."
    });
  }

  for (const sup of VN_SUPERLATIVES) {
    if (lowerText.includes(sup) && !isWhitelisted(sup, ctx.approvedLegalExceptions)) {
      floorViolations.push({
        code: "VN_LEGAL_SUPERLATIVE",
        matchedText: sup,
        message: `Vi phạm từ so sánh nhất/tuyệt đối hóa theo Nghị định 38/2021/NĐ-CP ("${sup}").`
      });
    }
  }

  if (ctx.complianceLevel === "R1_STRICT") {
    for (const med of VN_STRICT_MEDICAL_CLAIMS) {
      if (lowerText.includes(med) && !isWhitelisted(med, ctx.approvedLegalExceptions)) {
        floorViolations.push({
          code: "VN_STRICT_MEDICAL_CLAIM",
          matchedText: med,
          message: `Từ cấm Y tế/Mỹ phẩm/TPCN dễ khóa tài khoản Meta Ads ("${med}").`
        });
      }
    }
    for (const inc of VN_STRICT_INCOME_CLAIMS) {
      if (lowerText.includes(inc) && !isWhitelisted(inc, ctx.approvedLegalExceptions)) {
        floorViolations.push({
          code: "VN_STRICT_INCOME_CLAIM",
          matchedText: inc,
          message: `Cam kết thu nhập/tài chính vi phạm chính sách quảng cáo ("${inc}").`
        });
      }
    }
  }

  for (const regex of META_PERSONAL_PATTERNS) {
    const m = regex.exec(text);
    if (m) {
      floorViolations.push({
        code: "META_PERSONAL_ATTRIBUTE",
        matchedText: m[0],
        message: "Câu hỏi xoáy trực diện đặc điểm cá nhân dễ bị Meta từ chối quảng cáo."
      });
    }
  }

  for (const banned of ctx.brandBannedWords) {
    const clean = banned.trim().toLowerCase();
    if (clean && lowerText.includes(clean)) {
      floorViolations.push({
        code: "BRAND_BANNED_WORD",
        matchedText: banned,
        message: `Chứa từ cấm riêng của thương hiệu ("${banned}").`
      });
    }
  }

  for (const regex of SOCIAL_PROOF_NUMBER_PATTERNS) {
    const m = regex.exec(text);
    if (m && !isWhitelisted(m[0], ctx.approvedProofSnippets)) {
      floorViolations.push({
        code: "UNVERIFIED_SOCIAL_PROOF",
        matchedText: m[0],
        message: `Con số chứng thực "${m[0]}" chưa có trong hồ sơ bằng chứng SSOT.`
      });
    }
  }

  return {
    passed: floorViolations.length === 0,
    floorViolations,
    warnings
  };
}

function tokenizeWords(input: string): Set<string> {
  const tokens = input
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1);
  return new Set(tokens);
}

function jaccardOverlap(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const item of a) {
    if (b.has(item)) intersection++;
  }
  const union = a.size + b.size - intersection;
  return union > 0 ? intersection / union : 0;
}

export function lintVideoSceneNoDuplication(scene: VideoSceneSpec): {
  passed: boolean;
  maxPairOverlap: number;
} {
  const vTokens = tokenizeWords(scene.visualAction);
  const tTokens = tokenizeWords(scene.ttsLine);
  const oTokens = tokenizeWords(scene.onscreenText);

  const vt = jaccardOverlap(vTokens, tTokens);
  const vo = jaccardOverlap(vTokens, oTokens);
  const to = jaccardOverlap(tTokens, oTokens);
  const maxPairOverlap = Math.max(vt, vo, to);

  return {
    passed: maxPairOverlap <= 0.6,
    maxPairOverlap
  };
}
