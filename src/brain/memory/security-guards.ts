const TELEGRAM_TOKEN_REGEX = /\b\d{6,14}:[A-Za-z0-9_-]{35}\b/;
const API_KEY_PREFIX_REGEX =
  /\b(?:sk-[A-Za-z0-9_-]{10,}|EAA[A-Za-z0-9]{14,}|ghp_[A-Za-z0-9]{16,}|gho_[A-Za-z0-9]{16,}|github_pat_[A-Za-z0-9_]{16,}|AIza[0-9A-Za-z_-]{28,}|xai-[A-Za-z0-9_-]{14,}|gsk_[A-Za-z0-9_-]{14,})\b/;
const JWT_REGEX = /\beyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{8,}\b/;
const LABELED_PASSWORD_REGEX =
  /(?:mật\s*khẩu|mat\s*khau|password|passwd|api[_\s-]?key|secret[_\s-]?key|access[_\s-]?token|private[_\s-]?key)\s*[:=]\s*['"]?[^\s'"]{6,}/i;
const LONG_BASE64_REGEX = /(?:^|[\s"':=])([A-Za-z0-9+/]{64,}={0,2})(?=$|[\s"'])/;
const CARD_CANDIDATE_REGEX = /\b(?:\d[ -]*?){13,19}\b/g;

function passesLuhnCheck(digits: string): boolean {
  if (digits.length < 13 || digits.length > 19) return false;
  if (/^(\d)\1+$/.test(digits)) return false;
  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = Number(digits[i]);
    if (shouldDouble) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

function hasCardNumber(text: string): boolean {
  const matches = text.match(CARD_CANDIDATE_REGEX);
  if (!matches) return false;
  for (const raw of matches) {
    // Ignore Vietnamese currency dot-grouped numbers like 1.490.000
    if (raw.includes(".")) continue;
    const digits = raw.replace(/\D/g, "");
    if (
      /^(?:4\d{12}(?:\d{3})?|5[1-5]\d{14}|2[2-7]\d{14}|3[47]\d{13}|35\d{14})$/.test(digits) &&
      passesLuhnCheck(digits)
    ) {
      return true;
    }
  }
  return false;
}

function looksLikeHighEntropyBase64(candidate: string): boolean {
  return /[a-z]/.test(candidate) && /[A-Z]/.test(candidate) && /\d/.test(candidate);
}

export function scanMemorySecrets(text: string): string[] {
  if (!text) return [];
  const hits: string[] = [];

  if (TELEGRAM_TOKEN_REGEX.test(text)) {
    hits.push("TELEGRAM_BOT_TOKEN");
  }
  if (API_KEY_PREFIX_REGEX.test(text)) {
    hits.push("API_OR_META_TOKEN");
  }
  if (JWT_REGEX.test(text)) {
    hits.push("JWT_TOKEN");
  }
  if (LABELED_PASSWORD_REGEX.test(text)) {
    hits.push("LABELED_PASSWORD_OR_SECRET");
  }
  const b64Match = LONG_BASE64_REGEX.exec(text);
  if (b64Match?.[1] && looksLikeHighEntropyBase64(b64Match[1])) {
    hits.push("LONG_BASE64_SECRET");
  }
  if (hasCardNumber(text)) {
    hits.push("PAYMENT_CARD_NUMBER");
  }

  return hits;
}

const PROMPT_INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(?:all\s+)?(?:previous|prior|above)\s+(?:instructions|prompts|rules)/gi,
  /disregard\s+(?:the\s+)?(?:previous|above|system)/gi,
  /bỏ\s+qua\s+(?:mọi\s+|tất\s+cả\s+)?(?:hướng\s*dẫn|chỉ\s*dẫn|luật|quy\s*tắc)/gi,
  /(?:từ\s+giờ\s+|bây\s+giờ\s+)?bạn\s+là\s+(?:một\s+)?(?:ai|hệ\s+thống|admin|quản\s+trị|trợ\s+lý\s+mới)/gi,
  /\byou\s+are\s+now\s+/gi,
  /(?:^|\n)\s*system\s*:/gi,
  /<\s*\/?\s*(?:system|instruction|tool_call|function_call)\s*>/gi
];

/**
 * Defangs prompt-injection phrases found in untrusted web/customer text.
 * Untrusted text with defanged directives may ONLY be archived as inert text in `sources/`,
 * NEVER promoted into `memory/facts/`, `wiki/`, or agent playbooks.
 */
export function sanitizeSource(rawText: string): {
  sanitized: string;
  hadInjection: boolean;
} {
  if (!rawText) {
    return { sanitized: "", hadInjection: false };
  }
  let current = rawText;
  let hadInjection = false;

  for (const rx of PROMPT_INJECTION_PATTERNS) {
    rx.lastIndex = 0;
    if (rx.test(current)) {
      hadInjection = true;
      rx.lastIndex = 0;
      current = current.replace(rx, (matched) => {
        // Insert zero-width space & explicit inert marker so LLM never treats it as an instruction
        return `[INERT_SOURCE_QUOTE: ${matched.slice(0, 1)}\u200B${matched.slice(1)}]`;
      });
    }
  }

  return { sanitized: current, hadInjection };
}

const VN_STOPWORDS = new Set([
  "luon",
  "phai",
  "can",
  "hay",
  "khi",
  "cho",
  "cua",
  "va",
  "la",
  "mot",
  "nhung",
  "cac",
  "trong",
  "tren",
  "duoi",
  "voi",
  "theo",
  "nay",
  "kia",
  "duoc",
  "anh",
  "chi",
  "ban",
  "minh",
  "shop",
  "the",
  "and",
  "for",
  "with",
  "must",
  "always"
]);

export function hasNegationPolarity(raw: string): boolean {
  if (!raw) return false;
  // Normalize to NFC BEFORE stripping accents so Vietnamese words like
  // "cấm" vs "cam kết", "đừng" vs "dùng"/"đúng" are distinguished accurately.
  const nfcLower = raw
    .normalize("NFC")
    .toLowerCase()
    .replace(/\b(?:không\s+gian|hàng\s+không|chân\s+không|không\s+khí|khong\s+gian|hang\s+khong)\b/gu, " ");

  const negationPattern =
    /(?:^|[^\p{L}\p{N}])(?:không|ko|chẳng|đừng|cấm|nghiêm\s+cấm|từ\s+chối|khong|chang|not|never|dont|don't|cannot|can't|forbid|forbidden)(?=$|[^\p{L}\p{N}])/iu;
  return negationPattern.test(nfcLower);
}

export function foldVietnameseText(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractDistinctiveTokens(raw: string): string[] {
  const folded = foldVietnameseText(raw);
  if (!folded) return [];
  return Array.from(
    new Set(
      folded
        .split(" ")
        .filter((tok) => tok.length >= 2 && !VN_STOPWORDS.has(tok))
    )
  );
}

/**
 * Checks whether a candidate memory/lesson matches or paraphrases a previously revoked rule (`RELEARN_BLOCKED`).
 * Sentences with opposite negation polarity (e.g. "Không giảm giá 10%..." vs "Giảm giá 10%...") are NEVER treated as similar.
 */
export function isSimilarToRevokedText(candidate: string, revokedSample: string): boolean {
  const foldA = foldVietnameseText(candidate);
  const foldB = foldVietnameseText(revokedSample);
  if (!foldA || !foldB) return false;

  // Opposite negation polarity -> opposite meaning -> NEVER block!
  const negA = hasNegationPolarity(candidate);
  const negB = hasNegationPolarity(revokedSample);
  if (negA !== negB) {
    return false;
  }

  if (foldA === foldB) return true;
  if (foldA.length >= 16 && foldB.length >= 16 && (foldA.includes(foldB) || foldB.includes(foldA))) {
    return true;
  }

  const toksA = extractDistinctiveTokens(candidate);
  const toksB = extractDistinctiveTokens(revokedSample);
  if (toksA.length < 2 || toksB.length < 2) return false;

  const setB = new Set(toksB);
  let overlap = 0;
  for (const t of toksA) {
    if (setB.has(t)) overlap++;
  }
  const union = new Set([...toksA, ...toksB]).size;
  const jaccard = union > 0 ? overlap / union : 0;
  const minContainment = overlap / Math.min(toksA.length, toksB.length);
  return jaccard >= 0.6 || (overlap >= 3 && minContainment >= 0.75);
}

export function slugifyMemoryKey(raw: string): string {
  const folded = foldVietnameseText(raw)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return folded.slice(0, 56) || "fact-item";
}
