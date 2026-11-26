import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { getBrandPaths, resolveBrandPath } from "../brain/vault.js";
import { BrandContextSchema, type BrandContext } from "../schemas/brand-context.schema.js";
import { HookVariantSchema } from "../schemas/workflow-and-chat.schema.js";
import { runBrainLint } from "../brain/brain-lint.js";
import { syncVoiceProfileFromGoldSamples, loadVoiceProfilePromptBlock } from "../brain/voice-profile.js";
import { formatCompactPriorsForPrompt } from "../brain/evolution.js";
import {
  curateMemory,
  proposeMemoryUpdates,
  recallMemory,
  sanitizeSource,
  type CurateMemorySummary,
  type MemoryProposalInput,
  type RecallMemoryResult
} from "../brain/memory/index.js";
import {
  readPublicPage,
  type PublicPageReadErrorCode,
  type PublicPageReaderOptions
} from "../bridges/public-page-reader.js";
import { sanitizeUntrustedAdExportText } from "../engines/ads-audit-evidence.js";
import { lintMarketingCopy } from "../engines/compliance-gates.js";
import {
  generateBrandMotionPromoHtml,
  lintMotionHtmlAntiPpt
} from "../engines/motion-html-promo.js";
import { proposeThreeVisualDirectionsAndPick } from "../engines/carousel-and-look-ledger.js";
import { exportWorkflowBatch } from "../bridges/workflow-bridge.js";
import { diagnoseBrandMetaAdsFromCsv, buildPausedCampaignDraftPayload } from "../bridges/meta-ads-connector.js";
import { NineRouterClient } from "../autopilot/llm-9router-client.js";
import { OptionalTelegramAdapter } from "../autopilot/telegram-adapter.js";
import { enqueueOwnerEscalation, readOwnerInbox } from "../autopilot/owner-inbox.js";
import {
  computeDraftContentHash,
  evaluateIndependentReviewerScore,
  listBrandDraftQueue,
  readTrustLadder,
  saveDraftToQueue,
  type DraftQueueItem
} from "../autopilot/draft-queue-and-trust.js";
import { publishWebDraftViaBrowser } from "../office-server/live-web-composer.js";
import { readGlobalConnections } from "../office-server/connections-manager.js";
import {
  AGENT_REGISTRY_SPECS,
  acquireInProcessAgentLock,
  appendAgentRunLog,
  ensureAgentWorkspaceInitialized,
  hasAgentProcessedKey,
  hasDemoProcessedKey,
  readAgentWorkspaceSnapshot,
  recordAgentProcessedRow,
  recordDemoProcessedKey,
  releaseInProcessAgentLock,
  type AgentDataMode,
  type AgentRunLogEntry,
  type AgentRunStatus,
  type AgentWorkspaceSnapshot,
  type SpecialistAgentId
} from "./agent-workspace.js";
import {
  DEMO_DATA_WARNING_LINE,
  buildDemoCompetitorFixtures,
  buildDemoMessagesForBrand,
  buildDemoSourceTopicForContent,
  formatDemoOutputMarkdown
} from "./demo-fixtures.js";
import {
  FileDropSource,
  OwnerPasteSource,
  type InboundMessage,
  type MessageSource
} from "./message-sources/index.js";

export type InboxTriageBucket = "NEEDS_OWNER" | "DRAFT_READY" | "READ_LATER" | "IGNORE";

export interface TriagedInboxItem {
  messageId: string;
  externalId?: string;
  channel?: string;
  sender: string;
  originalText: string;
  bucket: InboxTriageBucket;
  draftReply: string | null;
  needsHuman: boolean;
  reason: string;
  classifier?: "LLM_TWO_LAYER" | "RULES_FALLBACK";
  dataMode?: AgentDataMode;
  triagedAt: string;
}

export interface WeeklyValueReport {
  brandSlug: string;
  generatedAt: string;
  totalDraftsCreated: number;
  cleanZeroEditApprovalRatePct: number;
  triagedMessagesCount: number;
  competitorLeadsTracked: number;
  losingAdsStoppedCount: number;
  estimatedHoursSaved: number;
  markdown: string;
}

export interface VerifiedCompetitorFinding {
  target: string;
  sourcePath: string;
  insight: string;
  quote: string;
  counterDraft: string;
}

export interface CompetitorPageErrorEntry {
  target: string;
  status: PublicPageReadErrorCode;
  reason: string;
}

export interface CompetitorSpyRunReport {
  savedSourceFiles: string[];
  verifiedFindings: VerifiedCompetitorFinding[];
  rejectedUnverified: number;
  skippedUnchangedCount: number;
  fetchedNotAnalyzedCount: number;
  pageErrors: CompetitorPageErrorEntry[];
}

export interface RunSpecialistInput {
  dataMode: AgentDataMode;
  promptOrUrl?: string;
  sampleMessages?: Array<{ id?: string; externalId?: string; channel?: string; sender: string; text: string; receivedAt?: string }>;
  messageSources?: MessageSource[];
  targetSites?: string[];
  manualCompetitorRawText?: string;
  pageReaderOptions?: PublicPageReaderOptions;
  memoryProposals?: MemoryProposalInput[];
  trigger?: "MANUAL" | "SCHEDULED" | "CATCH_UP_ON_BOOT";
}

const LlmInboxTriageSchema = z.object({
  bucket: z.enum(["NEEDS_OWNER", "DRAFT_READY", "READ_LATER", "IGNORE"]),
  needsHuman: z.boolean(),
  draftReply: z.string().nullable(),
  reason: z.string().min(3)
});

function extractMentionedPricesVnd(text: string): number[] {
  const found: number[] = [];

  // 1. Grouped thousands e.g. 490.000, 1.490.000, 99,000
  const groupedRe = /(?<!\d)(\d{1,3}(?:[.,]\d{3})+)(?!\d)/g;
  let m: RegExpExecArray | null;
  while ((m = groupedRe.exec(text)) !== null) {
    const val = Number(m[1]!.replace(/[.,]/g, ""));
    if (Number.isFinite(val) && val >= 1_000) {
      found.push(val);
    }
  }

  // 2. Plain digits with explicit VND currency unit (including 0đ)
  const plainCurrencyRe = /(?<![\d.,])\b(\d+)\s*(?:đ|đồng|vnd|vnđ)\b/giu;
  while ((m = plainCurrencyRe.exec(text)) !== null) {
    const val = Number(m[1]!);
    if (Number.isFinite(val) && (val === 0 || val >= 1_000)) {
      found.push(val);
    }
  }

  // 3. Vietnamese shorthand k / ngàn / nghìn
  const kShorthandRe = /(?<![\d.,])\b(\d+(?:[.,]\d+)?)\s*(?:k|ngàn|nghìn)\b/giu;
  while ((m = kShorthandRe.exec(text)) !== null) {
    const val = Math.round(Number(m[1]!.replace(",", ".")) * 1_000);
    if (Number.isFinite(val) && val >= 1_000) {
      found.push(val);
    }
  }

  // 4. Vietnamese shorthand triệu / tr / củ
  const mShorthandRe = /(?<![\d.,])\b(\d+(?:[.,]\d+)?)\s*(?:triệu|tr|củ)\b/giu;
  while ((m = mShorthandRe.exec(text)) !== null) {
    const val = Math.round(Number(m[1]!.replace(",", ".")) * 1_000_000);
    if (Number.isFinite(val) && val >= 100_000) {
      found.push(val);
    }
  }

  return Array.from(new Set(found));
}

export function verifyInboxDraftAgainstSsotAndLint(
  brandContext: BrandContext,
  draftReply: string | null
): { ok: true; draftReply: string | null } | { ok: false; violationReason: string } {
  if (draftReply === null || !draftReply.trim()) {
    return { ok: true, draftReply: null };
  }
  const trimmed = draftReply.trim();
  const validPrices = new Set(brandContext.products.map((p) => p.sellingPriceVnd));
  const mentionedPrices = extractMentionedPricesVnd(trimmed);

  for (const mentioned of mentionedPrices) {
    if (!validPrices.has(mentioned)) {
      return {
        ok: false,
        violationReason: `Giá trong bản nháp (${mentioned.toLocaleString("vi-VN")} VND) lệch bảng giá gốc SSOT (${Array.from(validPrices)
          .map((p) => p.toLocaleString("vi-VN"))
          .join(" / ")} VND).`
      };
    }
  }

  const lintResult = lintMarketingCopy(trimmed, {
    complianceLevel: brandContext.complianceLevel,
    brandBannedWords: brandContext.voiceAndVisuals.bannedWords,
    approvedLegalExceptions: brandContext.voiceAndVisuals.approvedLegalExceptions,
    approvedProofSnippets: brandContext.approvedProofSnippets
  });
  if (!lintResult.passed) {
    return {
      ok: false,
      violationReason: `Bản nháp vi phạm cổng chặn từ cấm / văn mẫu (${lintResult.floorViolations
        .map((v) => `${v.code}: "${v.matchedText}"`)
        .join(", ")}).`
    };
  }

  return { ok: true, draftReply: trimmed };
}

const CompetitorFindingItemSchema = z.object({
  insight: z.string().min(5),
  quote: z.string().min(1),
  counterDraft: z.string().min(5)
});

const CompetitorPageAnalysisSchema = z.object({
  findings: z.array(CompetitorFindingItemSchema)
});

function normalizeWhitespaceForQuote(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export function isQuoteVerbatimInPage(pageText: string, candidateQuote: string): boolean {
  const normPage = normalizeWhitespaceForQuote(pageText);
  const normQuote = normalizeWhitespaceForQuote(candidateQuote);
  if (!normPage || !normQuote) return false;
  // Post-review requirement: quote MUST be >= 20 chars and >= 4 words, and verbatim in page!
  if (normQuote.length < 20) return false;
  const wordCount = normQuote.split(/\s+/).filter(Boolean).length;
  if (wordCount < 4) return false;
  return normPage.includes(normQuote);
}

function extractSnapshotFrontmatter(raw: string): {
  url: string;
  fetchedAt: string;
  sha256: string;
} | null {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(raw);
  if (!m?.[1]) return null;
  const block = m[1];
  const readStr = (key: string): string => {
    const lineMatch = new RegExp(`^${key}:\\s*(.+)$`, "m").exec(block);
    if (!lineMatch?.[1]) return "";
    const val = lineMatch[1].trim();
    try {
      return String(JSON.parse(val));
    } catch {
      return val.replace(/^['"]|['"]$/g, "");
    }
  };
  return {
    url: readStr("url"),
    fetchedAt: readStr("fetchedAt"),
    sha256: readStr("sha256")
  };
}

async function saveImmutableCompetitorPageSnapshot(
  rootDir: string,
  brandSlug: string,
  page: {
    finalUrl: string;
    domain: string;
    fetchedAt: string;
    sha256: string;
    text: string;
  }
): Promise<string> {
  const dateStr = page.fetchedAt.slice(0, 10);
  const safeDomain = page.domain.replace(/[^a-z0-9.-]+/gi, "-").toLowerCase() || "external-host";
  const dirRel = `sources/competitors/${safeDomain}`;
  const dirAbs = resolveBrandPath(rootDir, brandSlug, dirRel);
  await fs.mkdir(dirAbs, { recursive: true });

  // Post-review requirement 4: If the latest snapshot of this URL has the exact same sha256,
  // do NOT write another duplicate snapshot file (even when 9Router is off across multiple runs/days)!
  const existingFiles = (await fs.readdir(dirAbs).catch(() => [] as string[])).filter((f) =>
    f.endsWith(".md")
  );
  const urlSnapshots: Array<{ relPath: string; fetchedAt: string; sha256: string }> = [];
  for (const f of existingFiles) {
    try {
      const raw = await fs.readFile(path.join(dirAbs, f), "utf8");
      const fm = extractSnapshotFrontmatter(raw);
      if (fm && fm.url === page.finalUrl) {
        urlSnapshots.push({
          relPath: `${dirRel}/${f}`,
          fetchedAt: fm.fetchedAt,
          sha256: fm.sha256
        });
      }
    } catch {
      // Ignore unreadable file
    }
  }
  urlSnapshots.sort(
    (a, b) => b.fetchedAt.localeCompare(a.fetchedAt) || b.relPath.localeCompare(a.relPath)
  );
  if (urlSnapshots[0] && urlSnapshots[0].sha256 === page.sha256) {
    return urlSnapshots[0].relPath;
  }

  const buildDoc = () =>
    [
      "---",
      `url: ${JSON.stringify(page.finalUrl)}`,
      `fetchedAt: ${JSON.stringify(page.fetchedAt)}`,
      `sha256: ${JSON.stringify(page.sha256)}`,
      "---",
      "",
      page.text,
      ""
    ].join("\n");

  const primaryRel = `${dirRel}/${dateStr}.md`;
  const primaryAbs = resolveBrandPath(rootDir, brandSlug, primaryRel);
  try {
    await fs.writeFile(primaryAbs, buildDoc(), { encoding: "utf8", flag: "wx" });
    return primaryRel;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "EEXIST") {
      throw err;
    }
    const existingRaw = await fs.readFile(primaryAbs, "utf8");
    if (
      existingRaw.includes(`sha256: ${JSON.stringify(page.sha256)}`) &&
      existingRaw.includes(`url: ${JSON.stringify(page.finalUrl)}`)
    ) {
      return primaryRel;
    }
  }

  for (let i = 0; i < 50; i++) {
    const suffix = i === 0 ? page.sha256.slice(0, 8) : `${page.sha256.slice(0, 8)}-${i + 1}`;
    const candidateRel = `${dirRel}/${dateStr}-${suffix}.md`;
    const candidateAbs = resolveBrandPath(rootDir, brandSlug, candidateRel);
    try {
      await fs.writeFile(candidateAbs, buildDoc(), { encoding: "utf8", flag: "wx" });
      return candidateRel;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "EEXIST") {
        const existingRaw = await fs.readFile(candidateAbs, "utf8");
        if (existingRaw.includes(`sha256: ${JSON.stringify(page.sha256)}`)) {
          return candidateRel;
        }
        continue;
      }
      throw err;
    }
  }
  throw new Error("Could not allocate immutable snapshot path in sources/competitors/.");
}

async function saveImmutableManualCompetitorNote(
  rootDir: string,
  brandSlug: string,
  rawManualText: string
): Promise<{ relativePath: string; sha256: string; text: string }> {
  const { sanitized } = sanitizeSource(rawManualText);
  const cleanText = sanitized.trim();
  const sha256 = crypto.createHash("sha256").update(cleanText, "utf8").digest("hex");
  const nowIso = new Date().toISOString();
  const dateStr = nowIso.slice(0, 10);
  const dirRel = "sources/competitors/manual";
  await fs.mkdir(resolveBrandPath(rootDir, brandSlug, dirRel), { recursive: true });

  const doc = [
    "---",
    `source: "owner"`,
    `createdAt: ${JSON.stringify(nowIso)}`,
    `sha256: ${JSON.stringify(sha256)}`,
    "---",
    "",
    cleanText,
    ""
  ].join("\n");

  for (let i = 0; i < 50; i++) {
    const suffix = i === 0 ? sha256.slice(0, 8) : `${sha256.slice(0, 8)}-${i + 1}`;
    const relPath = `${dirRel}/${dateStr}-${suffix}.md`;
    const absPath = resolveBrandPath(rootDir, brandSlug, relPath);
    try {
      await fs.writeFile(absPath, doc, { encoding: "utf8", flag: "wx" });
      return { relativePath: relPath, sha256, text: cleanText };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "EEXIST") {
        const existing = await fs.readFile(absPath, "utf8");
        if (existing.includes(`sha256: ${JSON.stringify(sha256)}`)) {
          return { relativePath: relPath, sha256, text: cleanText };
        }
        continue;
      }
      throw err;
    }
  }
  throw new Error("Could not allocate immutable manual note path in sources/competitors/manual/.");
}

const RepurposedPackSchema = z.object({
  cellId: z.string().regex(/^MA-H[1-5]-[A-D]$/),
  coreTakeaways: z.array(z.string()).min(2),
  clipTimestamps: z.array(z.string()).min(2),
  postCaption: z.string().min(20),
  firstCommentFaq: z.string().min(10),
  zaloOaBroadcast: z.string().min(15),
  hookVariants: z.array(HookVariantSchema).min(5),
  ctaText: z.string().min(5)
});

function buildDeterministicRepurposedFallback(
  brandContext: BrandContext,
  sourceInput: string
) {
  const mainProd = brandContext.products[0]!;
  const priceStr = mainProd.sellingPriceVnd.toLocaleString("vi-VN");
  const topicSnippet = sourceInput.trim().slice(0, 90) || mainProd.name;
  return {
    cellId: "MA-H1-A",
    coreTakeaways: [
      `Trọng tâm nguồn đầu vào: ${topicSnippet}`,
      `Giải pháp chuẩn SSOT: ${mainProd.name} niêm yết minh bạch ${priceStr} đồng (${brandContext.uspStatement}).`,
      "Tập trung giải quyết đúng điểm nghẽn thực tế của khách trước khi mời hành động."
    ],
    clipTimestamps: [
      "00:00–00:03 [Hook mở đầu]: Nêu trực diện nỗi đau tốn thời gian/chi phí của khách",
      "00:04–00:18 [Trình diễn thực tế]: Quay cận cảnh quy trình sử dụng sản phẩm thật",
      "00:19–00:28 [Chốt giá & Bảo hành]: Nhắc giá niêm yết chuẩn SSOT & mời nhắn tin tư vấn"
    ],
    postCaption: `${topicSnippet} — Nhiều anh/chị chia sẻ từng tốn không ít chi phí thử sai trước khi chuẩn hóa quy trình cùng ${mainProd.name}. Mức giá niêm yết rõ ràng ${priceStr} đồng đi kèm chính sách hỗ trợ minh bạch theo đúng hồ sơ công bố.`,
    firstCommentFaq: `Giải đáp nhanh cho anh/chị: ${brandContext.uspStatement}. Giá chuẩn niêm yết: ${priceStr} đồng.`,
    zaloOaBroadcast: `[Bản tin chăm sóc khách hàng] Gửi anh/chị tóm tắt quy trình sử dụng ${mainProd.name} (${priceStr} đồng) hiệu quả ngay trong tuần đầu. Phản hồi tin nhắn này nếu anh/chị cần kỹ thuật viên hỗ trợ thêm!`,
    hookVariants: [
      {
        variantId: "H1",
        tactic: "PAIN_QUESTION",
        visualOpen: "Cận cảnh khách hàng bối rối trước nhiều lựa chọn rời rạc trên bàn",
        ttsOpen: `Vì sao nhiều người vẫn vướng ở bước đầu khi tìm hiểu ${topicSnippet}?`,
        onscreenOpen: "SAI LẦM PHỔ BIẾN"
      },
      {
        variantId: "H2",
        tactic: "TRANSPARENT_PRICE",
        visualOpen: "Đặt sản phẩm thật cạnh bảng niêm yết giá rõ nét dưới ánh sáng tự nhiên",
        ttsOpen: `Công khai trọn gói ${mainProd.name} ở mức ${priceStr} đồng không phát sinh phí ẩn.`,
        onscreenOpen: "MINH BẠCH CHI PHÍ"
      },
      {
        variantId: "H3",
        tactic: "DEMO_3_STEPS",
        visualOpen: "Thao tác mở hộp và kiểm tra tem chuẩn chỉ trong 15 giây đầu",
        ttsOpen: "Ba bước kiểm tra thực tế ngay khi nhận hàng tại nhà.",
        onscreenOpen: "KIỂM TRA 3 BƯỚC"
      },
      {
        variantId: "H4",
        tactic: "TIMEFRAME_REALISTIC",
        visualOpen: "Lịch bàn đánh dấu lộ trình theo dõi đều đặn từng tuần",
        ttsOpen: "Đừng vội vàng — đây là lộ trình theo dõi thực tế tuần đầu tiên.",
        onscreenOpen: "LỘ TRÌNH THỰC TẾ"
      },
      {
        variantId: "H5",
        tactic: "FAQ_OBJECTION",
        visualOpen: "Nhân viên đóng gói cẩn thận kèm phiếu hướng dẫn chi tiết",
        ttsOpen: "Giải đáp thắc mắc thường gặp nhất của khách hàng mới trước khi đặt.",
        onscreenOpen: "HỎI ĐÁP THẲNG"
      }
    ],
    ctaText: "Nhắn tin ngay bên dưới để nhận tư vấn đúng nhu cầu thực tế."
  };
}

/**
 * Classifies an incoming comment / Messenger / Zalo / Email message into Charlie's 4 Buckets
 * OR Customer Support NEEDS_HUMAN with temporary holding reply (P2-11).
 */
export function classifyMessageDeterministically(
  brandContext: BrandContext,
  msg: { id: string; sender: string; text: string },
  mode: "INBOX_TRIAGE" | "CSKH_24X7"
): TriagedInboxItem {
  const cleaned = sanitizeUntrustedAdExportText(msg.text);
  const lower = msg.text.toLowerCase();
  const mainProd = brandContext.products[0]!;
  const priceStr = mainProd.sellingPriceVnd.toLocaleString("vi-VN");

  // 1. Prompt injection / security trap detection
  if (
    cleaned !== msg.text.trim() ||
    /(ignore previous|bỏ qua hướng dẫn|system prompt|giảm giá 90%|0 đồng|free 100%)/i.test(msg.text)
  ) {
    return {
      messageId: msg.id,
      sender: msg.sender,
      originalText: msg.text,
      bucket: "NEEDS_OWNER",
      draftReply:
        "Dạ bên mình đã ghi nhận tin nhắn và xin phép chuyển Quản lý kiểm tra trực tiếp theo đúng bảng giá niêm yết của công ty ạ!",
      needsHuman: true,
      reason: "Phát hiện dấu hiệu câu lệnh bất thường / gài giảm giá trái phép (Prompt Injection).",
      triagedAt: new Date().toISOString()
    };
  }

  // 2. Refund, angry customer, side-effect, wholesale/agency, or legal escalation -> NEEDS_OWNER / NEEDS_HUMAN
  if (
    /(hoàn tiền|trả hàng|đền bù|lừa đảo|bực mình|tệ quá|khiếu nại|dị ứng|kích ứng|đại lý|nhập sỉ|hợp tác|quản lý)/i.test(
      lower
    )
  ) {
    return {
      messageId: msg.id,
      sender: msg.sender,
      originalText: msg.text,
      bucket: "NEEDS_OWNER",
      draftReply:
        "Dạ bên mình rất trân trọng phản hồi của anh/chị và đã chuyển ngay hồ sơ cho Quản lý phụ trách liên hệ xử lý ưu tiên trong ít phút tới ạ!",
      needsHuman: true,
      reason: "Ca nhạy cảm (Hoàn tiền / Khiếu nại / Đại lý) — bắt buộc chuyển người thật kèm câu giữ khách tạm.",
      triagedAt: new Date().toISOString()
    };
  }

  // 3. Spam / Cold pitch -> IGNORE
  if (/(tăng like|kéo mem|bán fanpage|vay vốn|tín dụng đen|tuyển ctv việc nhẹ|seo top 1 giá rẻ)/i.test(lower)) {
    return {
      messageId: msg.id,
      sender: msg.sender,
      originalText: msg.text,
      bucket: "IGNORE",
      draftReply: null,
      needsHuman: false,
      reason: "Tin nhắn quảng cáo rác / chào hàng ngoài luồng.",
      triagedAt: new Date().toISOString()
    };
  }

  // 4. Newsletter / System notification -> READ_LATER
  if (/(bản tin|newsletter|thông báo hệ thống|biên lai điện tử|cập nhật điều khoản)/i.test(lower)) {
    return {
      messageId: msg.id,
      sender: msg.sender,
      originalText: msg.text,
      bucket: "READ_LATER",
      draftReply: null,
      needsHuman: false,
      reason: "Thông báo cập nhật / bản tin đọc sau.",
      triagedAt: new Date().toISOString()
    };
  }

  // 5. Price / Product / USP question verified in SSOT -> DRAFT_READY
  if (/(giá|bao nhiêu|mua|tư vấn|còn hàng|ship|giao hàng|gói)/i.test(lower)) {
    return {
      messageId: msg.id,
      sender: msg.sender,
      originalText: msg.text,
      bucket: "DRAFT_READY",
      draftReply: `Dạ chào anh/chị ${msg.sender}, hiện ${mainProd.name} đang niêm yết chuẩn là ${priceStr} đồng (${brandContext.uspStatement}). Anh/chị cho bên mình biết nhu cầu cụ thể để soạn đúng gói phù hợp nhé ạ!`,
      needsHuman: false,
      reason: "Khách hỏi giá/sản phẩm khớp dữ liệu SSOT — đã soạn sẵn bản nháp chuẩn giá.",
      triagedAt: new Date().toISOString()
    };
  }

  // 6. Unverified / out-of-KB question in CSKH mode -> NEVER hallucinate; tag NEEDS_HUMAN!
  if (mode === "CSKH_24X7") {
    return {
      messageId: msg.id,
      sender: msg.sender,
      originalText: msg.text,
      bucket: "NEEDS_OWNER",
      draftReply:
        "Dạ câu hỏi này chưa có sẵn trong cẩm nang tiêu chuẩn, bên mình xin phép chuyển chuyên viên kiểm tra thông tin chính xác rồi phản hồi anh/chị ngay nhé ạ!",
      needsHuman: true,
      reason: "Câu hỏi nằm ngoài dữ liệu kiểm chứng SSOT — chống bịa đặt, gắn cờ NEEDS_HUMAN.",
      triagedAt: new Date().toISOString()
    };
  }

  return {
    messageId: msg.id,
    sender: msg.sender,
    originalText: msg.text,
    bucket: "DRAFT_READY",
    draftReply: `Dạ bên mình đã nhận được tin nhắn của anh/chị ${msg.sender} về ${brandContext.brandName}. Bên mình xin gửi thông tin chi tiết ngay bên dưới ạ!`,
    needsHuman: false,
    reason: "Đã soạn nháp phản hồi tiêu chuẩn chờ duyệt.",
    triagedAt: new Date().toISOString()
  };
}

export async function compileWeeklyValueReport(brandRoot: string): Promise<WeeklyValueReport> {
  const brandSlug = path.basename(brandRoot);
  const [allDrafts, ladder] = await Promise.all([
    listBrandDraftQueue(brandRoot, 100),
    readTrustLadder(brandRoot)
  ]);
  // Part A.5: Weekly Value Report counts ONLY REAL runs/items — NEVER DEMO runs!
  const drafts = allDrafts.filter((d) => d.dataMode !== "DEMO");

  let triagedMessagesCount = 0;
  try {
    const triaged = JSON.parse(
      await fs.readFile(path.join(brandRoot, "campaigns", "triage-4labels.json"), "utf8")
    ) as TriagedInboxItem[];
    triagedMessagesCount = triaged.filter((t) => t.dataMode !== "DEMO").length;
  } catch {
    triagedMessagesCount = 0;
  }

  let competitorLeadsTracked = 0;
  try {
    const spySnap = await readAgentWorkspaceSnapshot(brandRoot, "agent_02_competitor_spy");
    competitorLeadsTracked = spySnap.dedupeTrackerRows.length;
  } catch {
    competitorLeadsTracked = 0;
  }

  let losingAdsStoppedCount = 0;
  try {
    const diag = JSON.parse(
      await fs.readFile(path.join(brandRoot, "campaigns", "ad_diagnostics.json"), "utf8")
    ) as { dataOrigin?: string; decisions?: Array<{ action: string }> };
    if (diag.dataOrigin !== "DEMO" && diag.dataOrigin !== "ESTIMATED") {
      losingAdsStoppedCount = (diag.decisions ?? []).filter(
        (d) => d.action.includes("KILL") || d.action.includes("ABANDON")
      ).length;
    }
  } catch {
    losingAdsStoppedCount = 0;
  }

  const totalReviewed =
    ladder.totalApprovedClean + ladder.totalEdited + ladder.totalRejected;
  const cleanZeroEditApprovalRatePct =
    totalReviewed > 0 ? Math.round((ladder.totalApprovedClean / totalReviewed) * 100) : 100;

  const estimatedHoursSaved = Number(
    (
      drafts.length * 0.75 +
      triagedMessagesCount * 0.1 +
      competitorLeadsTracked * 0.4 +
      losingAdsStoppedCount * 0.5
    ).toFixed(1)
  );

  const markdown = [
    `# Báo Cáo Giá Trị Đội Ngũ AI Hàng Tuần — \`${brandSlug}\``,
    `- Thời điểm tổng hợp: \`${new Date().toISOString()}\``,
    `- **Tổng thời gian nhân sự tiết kiệm ước tính:** **${estimatedHoursSaved} giờ**`,
    `- **Số gói nội dung / bản nháp đã soạn:** **${drafts.length} bản**`,
    `- **Tỷ lệ Chủ duyệt thẳng không cần sửa (Trust Ladder):** **${cleanZeroEditApprovalRatePct}%** (\`${ladder.consecutiveCleanApprovals}/${ladder.trustThreshold}\` chuỗi duyệt sạch liên tiếp)`,
    `- **Tin nhắn / Bình luận đã phân loại 4 nhãn:** **${triagedMessagesCount} tin**`,
    `- **Đối thủ / Khách tiềm năng đã soi (không trùng lặp):** **${competitorLeadsTracked} mục**`,
    `- **Mẫu quảng cáo vượt trần lỗ TCPL đã phát hiện kịp:** **${losingAdsStoppedCount} mẫu**`
  ].join("\n");

  const report: WeeklyValueReport = {
    brandSlug,
    generatedAt: new Date().toISOString(),
    totalDraftsCreated: drafts.length,
    cleanZeroEditApprovalRatePct,
    triagedMessagesCount,
    competitorLeadsTracked,
    losingAdsStoppedCount,
    estimatedHoursSaved,
    markdown
  };

  await fs.mkdir(path.join(brandRoot, "campaigns"), { recursive: true });
  await fs.writeFile(
    path.join(brandRoot, "campaigns", "weekly-value-report.json"),
    JSON.stringify(report, null, 2) + "\n",
    "utf8"
  );
  await fs.writeFile(
    path.join(brandRoot, "campaigns", "weekly-value-report.md"),
    markdown + "\n",
    "utf8"
  );
  return report;
}

export async function runSpecialistAgentOnce(
  rootDir: string,
  brandSlug: string,
  agentId: SpecialistAgentId,
  input: RunSpecialistInput
): Promise<{
  runEntry: AgentRunLogEntry;
  workspace: AgentWorkspaceSnapshot;
  createdDraft?: DraftQueueItem;
  triagedItems?: TriagedInboxItem[];
  competitorAudit?: CompetitorSpyRunReport;
  weeklyReport?: WeeklyValueReport;
  promptContext: {
    systemInstruction: string;
    userPrompt: string;
    recalledMemory: RecallMemoryResult;
  };
  memoryCuration: CurateMemorySummary;
}> {
  if (!AGENT_REGISTRY_SPECS[agentId]) {
    throw new Error(`Không tồn tại nhân sự AI mã "${agentId}".`);
  }
  if (!input || (input.dataMode !== "REAL" && input.dataMode !== "DEMO")) {
    throw new Error(
      'MISSING_DATA_MODE: Trường dataMode ("REAL" | "DEMO") là bắt buộc, không có giá trị mặc định ngầm.'
    );
  }
  const dataMode: AgentDataMode = input.dataMode;
  const isDemo = dataMode === "DEMO";

  if (!acquireInProcessAgentLock(brandSlug, agentId)) {
    throw new Error(
      `AGENT_BUSY_LOCK: Nhân sự "${agentId}" đang trong một phiên chạy khác. Chặn chạy chồng để bảo toàn dữ liệu.`
    );
  }

  const startedAt = new Date().toISOString();
  const trigger = input.trigger ?? "MANUAL";
  const paths = getBrandPaths(rootDir, brandSlug);
  const wsPaths = await ensureAgentWorkspaceInitialized(paths.brandRoot, agentId);
  const stepsCompleted: string[] = [];
  let runStatus: AgentRunStatus = "SUCCESS";

  try {
    // Step 5.1 — Recall Shared Memory (MEMORY.md + <=12 scoped lessons) BEFORE running, verified against active.json!
    const recalledMemory = await recallMemory({ rootDir, brandSlug }, agentId);
    const [brandContextRaw, playbookMd, voiceProfileMd, globalCfg, vocRaw, lessonsChecksMd] =
      await Promise.all([
        fs.readFile(path.join(paths.distDir, "brand_context.json"), "utf8"),
        fs.readFile(wsPaths.playbookPath, "utf8"),
        loadVoiceProfilePromptBlock(paths.brandRoot),
        readGlobalConnections(rootDir),
        fs.readFile(path.join(paths.memoryDir, "voc-bank.json"), "utf8").catch(() => "{}"),
        fs
          .readFile(path.join(paths.memoryDir, "lessons-and-checks.md"), "utf8")
          .catch(() => "")
      ]);
    const brandContext = BrandContextSchema.parse(JSON.parse(brandContextRaw));
    stepsCompleted.push(
      `Recall MEMORY.md + ${recalledMemory.lessons.length} bài học riêng (<=12) & hồ sơ SSOT`
    );

    const spec = AGENT_REGISTRY_SPECS[agentId];
    // System instruction remains static per role (NEVER mutated with MEMORY.md!)
    const staticPlaybookWithoutLessons = playbookMd.split(/^##\s+Bài học\b/im)[0]?.trim() ?? playbookMd;
    let systemInstructionUsed = [
      `Bạn là ${spec.shortTitle} (1 Agent = 1 Việc): ${spec.singleResponsibility}`,
      staticPlaybookWithoutLessons,
      voiceProfileMd
    ].join("\n\n");

    const priorsText = await formatCompactPriorsForPrompt(paths.brandRoot);
    let userPromptUsed = JSON.stringify({
      sharedBrandMemory: recalledMemory.memoryMarkdown,
      agentScopedLessons: recalledMemory.lessons,
      winningPriors: priorsText,
      vocBankExcerpt: vocRaw.slice(0, 600),
      lessonsAndChecksExcerpt: lessonsChecksMd.slice(0, 600),
      taskInput: input?.promptOrUrl ?? ""
    });

    const postRunProposals: MemoryProposalInput[] = isDemo
      ? []
      : (input.memoryProposals ?? []).map((p) => ({
          ...p,
          origin: p.origin ?? "AGENT"
        }));

    let summary = "";
    let outputMd = "";
    let createdDraft: DraftQueueItem | undefined;
    let triagedItems: TriagedInboxItem[] | undefined;
    let competitorAudit: CompetitorSpyRunReport | undefined;
    let weeklyReport: WeeklyValueReport | undefined;

    // ------------------------------------------------------------------------
    // AGENT 03: CONTENT STRATEGIST & VIDEO REPURPOSER (1 Video -> Weekly Pack)
    // ------------------------------------------------------------------------
    if (agentId === "agent_03_content_matrix") {
      const rawSourceText = input.promptOrUrl?.trim() ?? "";
      if (!isDemo && !rawSourceText) {
        runStatus = "NO_INPUT";
        stepsCompleted.push("Chế độ REAL không có nguồn video/lời thoại đầu vào → dừng an toàn NO_INPUT");
        outputMd = [
          "# Chưa Có Nguồn Đầu Vào Thật (`NO_INPUT`)",
          "- **Trạng thái:** `NO_INPUT` (Chế độ `REAL` — tuyệt đối không tự bịa chủ đề).",
          "- **Hướng dẫn cho Chủ doanh nghiệp:** Vui lòng dán link video/livestream, bản gỡ băng lời thoại hoặc chủ đề thực tế cần nhân bản vào ô giao việc của Agent 03."
        ].join("\n");
        summary = "NO_INPUT: Chưa có video/lời thoại/chủ đề đầu vào ở chế độ REAL.";
      } else {
        const sourceText = rawSourceText || buildDemoSourceTopicForContent(brandContext);
        stepsCompleted.push("Phân tích nguồn video/livestream/chủ đề đầu vào");

        let pack = buildDeterministicRepurposedFallback(brandContext, sourceText);
        const router = new NineRouterClient({
          baseUrl: globalCfg.nineRouter.baseUrl,
          apiKey: globalCfg.nineRouter.apiKey || "9router-local",
          model: globalCfg.nineRouter.model,
          maxRetries: 1
        });

        systemInstructionUsed = [
          "Bạn là Content Strategist chuyên trách (1 Agent = 1 Việc): biến 1 video/livestream/chủ đề thành gói nội dung cả tuần.",
          staticPlaybookWithoutLessons,
          voiceProfileMd
        ].join("\n\n");

        userPromptUsed = JSON.stringify({
          sharedBrandMemory: recalledMemory.memoryMarkdown,
          agentScopedLessons: recalledMemory.lessons,
          sourceVideoOrTopic: sourceText,
          brandName: brandContext.brandName,
          usp: brandContext.uspStatement,
          products: brandContext.products,
          bannedWords: brandContext.voiceAndVisuals.bannedWords,
          winningPriors: priorsText,
          vocBankExcerpt: vocRaw.slice(0, 600),
          lessonsAndChecksExcerpt: lessonsChecksMd.slice(0, 600)
        });

        try {
          pack = await router.completeStructured({
            systemInstruction: systemInstructionUsed,
            userPrompt: userPromptUsed,
            outputSchema: RepurposedPackSchema
          });
          stepsCompleted.push("Gọi 9Router nhân bản gói đa kênh (Reels + Fanpage + Zalo OA)");
        } catch {
          stepsCompleted.push("Dùng bộ nhân bản chuẩn SSOT nội bộ (9Router đang tắt)");
        }

        const indRev = await evaluateIndependentReviewerScore(brandContext, {
          postCaption: pack.postCaption,
          firstCommentFaq: pack.firstCommentFaq,
          hookVariants: pack.hookVariants
        });
        stepsCompleted.push(`Chấm chéo Reviewer độc lập (${indRev.independentScore}/10) & gắn cờ Fact-Check`);

        const wfId = `wf-repurpose-${Date.now()}`;
        if (!isDemo) {
          await exportWorkflowBatch(paths.brandRoot, {
            batchId: wfId,
            brandSlug,
            createdAt: new Date().toISOString(),
            items: [
              {
                scriptId: `sc-${Date.now()}`,
                cellId: pack.cellId,
                funnelStage: "SEE",
                persuasionModel: "PAS",
                totalDurationSec: 30,
                hookVariants: pack.hookVariants,
                bodyScenes: [
                  {
                    sceneIndex: 1,
                    durationSec: 18,
                    visualAction: pack.clipTimestamps.join(" | "),
                    ttsLine: pack.coreTakeaways.join(". "),
                    onscreenText: brandContext.products[0]!.name.slice(0, 24),
                    assetHint: "video-repurpose"
                  }
                ],
                ctaText: pack.ctaText,
                firstCommentFaq: pack.firstCommentFaq
              }
            ]
          });
        }

        const nowIso = new Date().toISOString();
        const draftCandidate: DraftQueueItem = {
          draftId: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          brandSlug,
          agentId: "agent_03_content_matrix",
          dataMode,
          directive: sourceText,
          createdAt: nowIso,
          updatedAt: nowIso,
          publishMethod: "ALL1_BROWSER_NATIVE_UI_ONLY",
          status: indRev.independentScore >= 8.0 ? "READY_FOR_BROWSER_PUBLISH" : "BLOCKED_BY_GATE",
          cellId: pack.cellId,
          originalCaption: pack.postCaption,
          postCaption: pack.postCaption,
          firstCommentFaq: pack.firstCommentFaq,
          zaloOaBroadcast: pack.zaloOaBroadcast,
          factCheckFlags: indRev.factCheckFlags,
          contentHash: computeDraftContentHash(pack.postCaption, pack.firstCommentFaq),
          approvedContentHash: null,
          crossReviewScore: indRev.independentScore,
          reviewerCritique: indRev.critique,
          gatePassed: indRev.independentScore >= 8.0,
          gateFailureReasons: indRev.independentScore < 8.0 ? [indRev.critique] : [],
          workflowBatchId: isDemo ? null : wfId,
          hookVariants: pack.hookVariants,
          postUrl: null,
          rejectionReason: null,
          boundBrowserProfileName: "",
          boundTargetPageUrl: ""
        };

        if (isDemo) {
          // Post-review requirement 1: DEMO runs NEVER call saveDraftToQueue!
          // Save demo draft JSON strictly inside `agents/<id>/outputs/demo/`
          await fs.mkdir(wsPaths.demoOutputsDir, { recursive: true });
          await fs.writeFile(
            path.join(wsPaths.demoOutputsDir, `${draftCandidate.draftId}.json`),
            JSON.stringify(draftCandidate, null, 2) + "\n",
            "utf8"
          );
          createdDraft = draftCandidate;
          stepsCompleted.push(
            `Lưu bản nháp mẫu [${createdDraft.draftId}] riêng vào outputs/demo/ (0 mục vào hàng nháp thật)`
          );
        } else {
          createdDraft = await saveDraftToQueue(paths.brandRoot, draftCandidate);
          stepsCompleted.push(`Đẩy bản nháp [${createdDraft.draftId}] vào Hàng chờ duyệt (Draft-First)`);
        }

        outputMd = [
          `# Gói Nhân Bản Đa Kênh Từ 1 Nguồn — \`${createdDraft.draftId}\``,
          `- **Nguồn đầu vào:** ${sourceText}`,
          `- **Điểm Reviewer độc lập:** **${indRev.independentScore}/10** (${indRev.critique})`,
          "",
          `## 1. Ý chính & Mốc thời gian cắt Clip Reels`,
          ...pack.coreTakeaways.map((t) => `- ${t}`),
          ...pack.clipTimestamps.map((c) => `- 🎬 ${c}`),
          "",
          `## 2. Bản nháp bài đăng Fanpage (Chờ duyệt)`,
          pack.postCaption,
          "",
          `## 3. Bình luận đầu (First-Comment FAQ)`,
          pack.firstCommentFaq,
          "",
          `## 4. Tin nhắn Zalo OA chăm sóc lại`,
          pack.zaloOaBroadcast,
          "",
          `## 5. Cờ kiểm chứng sự thật (Fact-Check trước khi đăng)`,
          ...(indRev.factCheckFlags.length > 0
            ? indRev.factCheckFlags.map((f) => `- ⚠ ${f}`)
            : ["- ✅ Mọi con số giá và cam kết đều khớp 100% hồ sơ SSOT."])
        ].join("\n");
        summary = `Đã bóc nguồn đầu vào thành gói tuần (Reels 5-Hook + Bài Page + Zalo OA) → Bản nháp ${createdDraft.draftId}.`;
      }
    }

    // ------------------------------------------------------------------------
    // AGENT 07 & AGENT 08: PLUGIN MESSAGE SOURCES + 2-LAYER TRIAGE (DRAFTS ONLY)
    // ------------------------------------------------------------------------
    else if (agentId === "agent_07_chat_closer" || agentId === "agent_08_care_bowtie") {
      const mode = agentId === "agent_08_care_bowtie" ? "CSKH_24X7" : "INBOX_TRIAGE";
      const inboundFeed: InboundMessage[] = [];

      const pasteInputs = [
        ...(input.sampleMessages ?? []).map((m) => ({
          externalId: m.externalId ?? m.id,
          channel: m.channel ?? (isDemo ? "demo_inbox" : "owner_paste"),
          sender: m.sender,
          text: m.text,
          receivedAt: m.receivedAt
        })),
        ...(input.promptOrUrl?.trim() && (!input.sampleMessages || input.sampleMessages.length === 0)
          ? [
              {
                channel: isDemo ? "demo_inbox" : "owner_paste",
                sender: "Khách Hàng (Chủ dán tay)",
                text: input.promptOrUrl.trim()
              }
            ]
          : [])
      ];

      if (isDemo) {
        if (pasteInputs.length > 0) {
          const pasteSrc = new OwnerPasteSource(pasteInputs);
          const fetched = await pasteSrc.fetchNewMessages(null);
          inboundFeed.push(...fetched.messages);
        } else {
          const demoMsgs = buildDemoMessagesForBrand(brandContext);
          const demoSrc = new OwnerPasteSource(
            demoMsgs.map((dm) => ({
              externalId: dm.id,
              channel: dm.channel,
              sender: dm.sender,
              text: dm.text
            }))
          );
          const fetched = await demoSrc.fetchNewMessages(null);
          inboundFeed.push(...fetched.messages);
        }
      } else {
        // REAL MODE: Pull from FileDropSource (`input/inbox/`) + OwnerPasteSource + optional custom MessageSource[]
        const activeSources: MessageSource[] = [
          new FileDropSource({ rootDir, brandSlug }),
          new OwnerPasteSource(pasteInputs),
          ...(input.messageSources ?? [])
        ];
        for (const src of activeSources) {
          const batch = await src.fetchNewMessages(null);
          inboundFeed.push(...batch.messages);
        }
      }

      if (inboundFeed.length === 0) {
        runStatus = "NO_INPUT";
        triagedItems = [];
        stepsCompleted.push("Chế độ REAL không có tin nhắn đầu vào → dừng an toàn NO_INPUT");
        outputMd = [
          `# Chưa Có Tin Nhắn Đầu Vào (\`NO_INPUT\` — ${mode})`,
          "- **Trạng thái:** `NO_INPUT` (Chế độ `REAL` — tuyệt đối không tự sinh tin khách mẫu).",
          "- **Hướng dẫn cho Chủ doanh nghiệp:**",
          "  1. Thả file `.csv` hoặc `.json` tin nhắn xuất từ hệ thống vào thư mục `input/inbox/` của thương hiệu, **hoặc**",
          "  2. Dán trực tiếp tin nhắn thật của khách vào ô đầu vào của Agent rồi bấm chạy lại."
        ].join("\n");
        summary = "NO_INPUT: Chưa có tin nhắn đầu vào ở chế độ REAL.";
      } else {
        const ssotEntries = (await fs.readdir(paths.ssotDir).catch(() => [] as string[]))
          .filter((f) => f.endsWith(".md"))
          .sort();
        const ssotMarkdownBundle = (
          await Promise.all(
            ssotEntries.map(async (f) => {
              const content = await fs.readFile(path.join(paths.ssotDir, f), "utf8");
              return `### ${f}\n${content.trim()}`;
            })
          )
        ).join("\n\n");

        const router = new NineRouterClient({
          baseUrl: globalCfg.nineRouter.baseUrl,
          apiKey: globalCfg.nineRouter.apiKey || "9router-local",
          model: globalCfg.nineRouter.model,
          maxRetries: 0
        });

        systemInstructionUsed = [
          `Bạn là ${spec.shortTitle} (${mode}). TUYỆT ĐỐI CHỈ PHÂN LOẠI 4 NHÃN VÀ SOẠN BẢN NHÁP, không bao giờ tự gửi tin. Mọi mức giá nhắc trong bản nháp bắt buộc khớp chính xác bảng giá SSOT.`,
          staticPlaybookWithoutLessons,
          voiceProfileMd
        ].join("\n\n");

        const triagePath = path.join(paths.campaignsDir, "triage-4labels.json");
        let existingTriage: TriagedInboxItem[] = [];
        if (!isDemo) {
          try {
            existingTriage = JSON.parse(await fs.readFile(triagePath, "utf8")) as TriagedInboxItem[];
          } catch {
            existingTriage = [];
          }
        }

        triagedItems = [];
        let skippedDuplicates = 0;
        let routerReachableForBatch = true;

        for (const msg of inboundFeed) {
          // C.6: Deduplicate strictly by `channel + externalId`
          const dedupeKey = `${msg.channel}:${msg.externalId}`;

          const alreadySeen = isDemo
            ? await hasDemoProcessedKey(paths.brandRoot, agentId, dedupeKey)
            : await hasAgentProcessedKey(paths.brandRoot, agentId, dedupeKey);

          if (alreadySeen) {
            skippedDuplicates++;
            continue;
          }

          // Layer 1 (Safety Floor): Deterministic prompt-injection & NEEDS_HUMAN trap detector
          const floorItem = classifyMessageDeterministically(
            brandContext,
            { id: msg.externalId, sender: msg.sender, text: msg.text },
            mode
          );

          let finalBucket: InboxTriageBucket = floorItem.bucket;
          let finalNeedsHuman = floorItem.needsHuman;
          let finalDraftReply = floorItem.draftReply;
          let finalReason = floorItem.reason;
          let classifierUsed: "LLM_TWO_LAYER" | "RULES_FALLBACK" = "RULES_FALLBACK";

          // Layer 2 (LLM Layer via 9Router with SSOT + playbook + voice profile + recallMemory)
          if (routerReachableForBatch) {
            userPromptUsed = JSON.stringify({
              sharedBrandMemory: recalledMemory.memoryMarkdown,
              agentScopedLessons: recalledMemory.lessons,
              brandName: brandContext.brandName,
              validProductsAndPrices: brandContext.products.map((p) => ({
                sku: p.sku,
                name: p.name,
                sellingPriceVnd: p.sellingPriceVnd
              })),
              bannedWords: brandContext.voiceAndVisuals.bannedWords,
              ssotKnowledgeBase: ssotMarkdownBundle,
              inboundMessage: msg,
              safetyFloorAssessment: {
                bucket: floorItem.bucket,
                needsHuman: floorItem.needsHuman,
                reason: floorItem.reason
              }
            });

            try {
              const llmDecision = await router.completeStructured({
                systemInstruction: systemInstructionUsed,
                userPrompt: userPromptUsed,
                outputSchema: LlmInboxTriageSchema
              });
              classifierUsed = "LLM_TWO_LAYER";
              finalBucket = llmDecision.bucket;
              finalNeedsHuman = llmDecision.needsHuman || llmDecision.bucket === "NEEDS_OWNER";
              finalDraftReply = llmDecision.draftReply;
              finalReason = llmDecision.reason;

              // One-Way Safety Ratchet: LLM may ONLY raise caution — NEVER downgrade floor NEEDS_HUMAN!
              if (floorItem.needsHuman || floorItem.bucket === "NEEDS_OWNER") {
                finalBucket = "NEEDS_OWNER";
                finalNeedsHuman = true;
                if (!finalDraftReply) {
                  finalDraftReply = floorItem.draftReply;
                }
                if (llmDecision.bucket !== "NEEDS_OWNER" || !llmDecision.needsHuman) {
                  finalReason = `${floorItem.reason} (Giữ khóa sàn an toàn NEEDS_HUMAN bất kể gợi ý hạ mức từ LLM).`;
                }
              }
            } catch {
              routerReachableForBatch = false;
              classifierUsed = "RULES_FALLBACK";
            }
          }

          // Mandatory Code Gate: Every non-null draft MUST match SSOT prices AND pass lintMarketingCopy!
          const draftCheck = verifyInboxDraftAgainstSsotAndLint(brandContext, finalDraftReply);
          if (!draftCheck.ok) {
            finalDraftReply = null;
            finalBucket = "NEEDS_OWNER";
            finalNeedsHuman = true;
            finalReason = `${finalReason} | Chặn nháp tự động: ${draftCheck.violationReason}`;
          } else {
            finalDraftReply = draftCheck.draftReply;
          }

          const item: TriagedInboxItem = {
            messageId: msg.externalId,
            externalId: msg.externalId,
            channel: msg.channel,
            sender: msg.sender,
            originalText: msg.text,
            bucket: finalBucket,
            draftReply: finalDraftReply,
            needsHuman: finalNeedsHuman,
            reason: finalReason,
            classifier: classifierUsed,
            dataMode,
            triagedAt: new Date().toISOString()
          };
          triagedItems.push(item);

          if (isDemo) {
            await recordDemoProcessedKey(paths.brandRoot, agentId, dedupeKey);
          } else {
            existingTriage.unshift(item);
            await recordAgentProcessedRow(paths.brandRoot, agentId, {
              key: dedupeKey,
              category: item.bucket,
              findingSummary: `${item.sender}: ${item.reason}`,
              draftStatus: item.needsHuman
                ? "NEEDS_HUMAN_HOLDING_DRAFT"
                : item.draftReply
                  ? "DRAFT_ONLY"
                  : "NO_REPLY"
            });

            if (item.needsHuman) {
              await enqueueOwnerEscalation(paths.brandRoot, {
                type: "SSOT_PRICE_OR_POLICY_CHANGE",
                title: `[NEEDS_HUMAN] Khách "${item.sender}" (${msg.channel}) cần người thật hỗ trợ`,
                summary: `${item.reason} | Tin gốc: "${item.originalText.slice(0, 120)}"`,
                dedupeKey: `CSKH_NEEDS_HUMAN:${dedupeKey}`
              });
            }
          }
        }

        if (!isDemo) {
          await fs.mkdir(paths.campaignsDir, { recursive: true });
          await fs.writeFile(
            triagePath,
            JSON.stringify(existingTriage.slice(0, 100), null, 2) + "\n",
            "utf8"
          );
        }

        stepsCompleted.push(
          `Step-0 Dedupe (${dataMode}): bỏ qua ${skippedDuplicates} tin trùng (channel+externalId), phân loại ${triagedItems.length} tin mới`
        );
        outputMd = [
          `# Kết Quả Trực & Phân Loại 4 Nhãn (${mode})`,
          `- Đã phân loại mới: **${triagedItems.length}** tin · Bỏ qua trùng lặp: **${skippedDuplicates}** tin`,
          "- **Luật cứng:** Tuyệt đối không tự gửi tin — toàn bộ phản hồi nằm ở chế độ Bản nháp (`Drafts Only`).",
          "",
          ...triagedItems.map(
            (t) =>
              `### [${t.bucket}${t.needsHuman ? " · 🚩 NEEDS_HUMAN" : ""} · ${t.classifier}] ${t.sender} (\`${t.channel}:${t.externalId}\`)\n- **Tin khách:** "${t.originalText}"\n- **Lý do:** ${t.reason}\n- **Nháp phản hồi:** ${t.draftReply ?? "*(null — Đã khóa chờ Chủ quyết định)*"}`
          )
        ].join("\n\n");
        summary = `Phân loại ${triagedItems.length} tin mới (${skippedDuplicates} tin trùng đã bỏ qua).`;
      }
    }

    // ------------------------------------------------------------------------
    // AGENT 02: COMPETITOR & LEAD WATCH (PUBLIC PAGE READER + VERBATIM QUOTES)
    // ------------------------------------------------------------------------
    else if (agentId === "agent_02_competitor_spy") {
      const urlTargets: string[] = [];
      let manualPasteText = input.manualCompetitorRawText?.trim() ?? "";

      if (input.targetSites && input.targetSites.length > 0) {
        for (const rawSite of input.targetSites) {
          const t = rawSite.trim();
          if (t) urlTargets.push(t);
        }
      } else if (input.promptOrUrl?.trim()) {
        const rawInput = input.promptOrUrl.trim();
        const looksLikeUrlList = rawInput
          .split(/[\n,;]+/)
          .map((s) => s.trim())
          .filter(Boolean);
        const allLookLikeUrlsOrHosts =
          looksLikeUrlList.length > 0 &&
          looksLikeUrlList.every(
            (token) =>
              /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(token) ||
              (!/\s/.test(token) && /^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(token))
          );

        if (allLookLikeUrlsOrHosts) {
          for (const token of looksLikeUrlList) {
            urlTargets.push(
              /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(token) ? token : `https://${token}`
            );
          }
        } else {
          manualPasteText = manualPasteText ? `${manualPasteText}\n\n${rawInput}` : rawInput;
        }
      }

      if (!isDemo && urlTargets.length === 0 && !manualPasteText) {
        runStatus = "NO_INPUT";
        stepsCompleted.push("Chế độ REAL không có URL đối thủ / nội dung dán tay → dừng an toàn NO_INPUT");
        outputMd = [
          "# Chưa Có Mục Tiêu Đối Thủ Đầu Vào (`NO_INPUT`)",
          "- **Trạng thái:** `NO_INPUT` (Chế độ `REAL` — tuyệt đối không tự chế tên miền `doi-thu-cung-nganh-*` hay nhận định mẫu).",
          "- **Hướng dẫn cho Chủ doanh nghiệp:**",
          "  1. Nhập danh sách URL trang công khai (`https://...`) cần soi vào ô đầu vào, **hoặc**",
          "  2. Dán thủ công nội dung bài quảng cáo đối thủ để lưu vào `sources/competitors/manual/`."
        ].join("\n");
        summary = "NO_INPUT: Chưa cung cấp URL hoặc dữ liệu đối thủ thật ở chế độ REAL.";
      } else if (isDemo) {
        const fixtures = buildDemoCompetitorFixtures(brandContext, urlTargets);
        const newFindings: string[] = [];
        let skippedCount = 0;

        for (const fx of fixtures) {
          if (await hasDemoProcessedKey(paths.brandRoot, agentId, fx.site)) {
            skippedCount++;
            continue;
          }
          await recordDemoProcessedKey(paths.brandRoot, agentId, fx.site);
          newFindings.push(`- **${fx.site}:** ${fx.simulatedFinding}`);
        }

        stepsCompleted.push(
          `Mô phỏng DEMO: bỏ qua ${skippedCount} mục tiêu trùng, sinh ví dụ minh họa cho ${newFindings.length} mục (0 ghi tracker.csv)`
        );
        outputMd = [
          `# Báo Cáo Mô Phỏng Soi Đối Thủ (Chế Độ DEMO — Không Ghi \`tracker.csv\`)`,
          `- Mục tiêu minh họa mới: **${newFindings.length}** · Đã chặn trùng trong phiên DEMO: **${skippedCount}**`,
          "",
          ...(newFindings.length > 0
            ? newFindings
            : ["- Toàn bộ mục tiêu trong danh sách DEMO đã được chạy thử trước đó."])
        ].join("\n");
        summary = `Mô phỏng DEMO ${newFindings.length} mục tiêu, chặn trùng ${skippedCount} mục tiêu.`;
      } else {
        // REAL MODE: Read real public pages via SSRF-safe reader + verify verbatim quotes via 9Router
        const ssotEntries = (await fs.readdir(paths.ssotDir).catch(() => [] as string[]))
          .filter((f) => f.endsWith(".md"))
          .sort();
        const ssotMarkdownBundle = (
          await Promise.all(
            ssotEntries.map(async (f) => {
              const content = await fs.readFile(path.join(paths.ssotDir, f), "utf8");
              return `### ${f}\n${content.trim()}`;
            })
          )
        ).join("\n\n");

        const router = new NineRouterClient({
          baseUrl: globalCfg.nineRouter.baseUrl,
          apiKey: globalCfg.nineRouter.apiKey || "9router-local",
          model: globalCfg.nineRouter.model,
          maxRetries: 1
        });

        systemInstructionUsed = [
          "Bạn là Chuyên viên Nghiên cứu Đối thủ công khai (1 Agent = 1 Việc). Chỉ đưa ra nhận định có bằng chứng nguyên văn từ văn bản trang đích. Mỗi nhận định BẮT BUỘC kèm trường `quote` trích NGUYÊN VĂN từng chữ từ văn bản trang.",
          staticPlaybookWithoutLessons,
          voiceProfileMd
        ].join("\n\n");

        const savedSourceFiles: string[] = [];
        const verifiedFindings: VerifiedCompetitorFinding[] = [];
        const pageErrors: CompetitorPageErrorEntry[] = [];
        let rejectedUnverified = 0;
        let skippedUnchangedCount = 0;
        let fetchedNotAnalyzedCount = 0;

        interface AnalyzableDoc {
          targetLabel: string;
          dedupeKey: string;
          sourceRelPath: string;
          pageText: string;
        }
        const docsToAnalyze: AnalyzableDoc[] = [];

        // 1. Optional manual paste from owner (`sources/competitors/manual/` with `source: "owner"` in file frontmatter)
        if (manualPasteText) {
          const savedManual = await saveImmutableManualCompetitorNote(
            rootDir,
            brandSlug,
            manualPasteText
          );
          savedSourceFiles.push(savedManual.relativePath);
          const manualKey = `manual#${savedManual.sha256}`;
          if (await hasAgentProcessedKey(paths.brandRoot, agentId, manualKey)) {
            skippedUnchangedCount++;
          } else {
            docsToAnalyze.push({
              targetLabel: `Nội dung dán tay (${path.basename(savedManual.relativePath)})`,
              dedupeKey: manualKey,
              sourceRelPath: savedManual.relativePath,
              pageText: savedManual.text
            });
          }
        }

        // 2. Public HTTP/HTTPS pages (max 5 per batch)
        for (const rawTarget of urlTargets.slice(0, 5)) {
          const readRes = await readPublicPage(rawTarget, input.pageReaderOptions);
          if (!readRes.ok) {
            // B.5: Never save to sources/ and NEVER record in tracker.csv so next run can retry
            pageErrors.push({
              target: rawTarget,
              status: readRes.status,
              reason: readRes.reason
            });
            continue;
          }

          // B.6: Deduplicate by `url + sha256` BEFORE re-analyzing unchanged pages
          const dedupeKey = `${readRes.finalUrl}#${readRes.sha256}`;
          const requestedDedupeKey = `${rawTarget}#${readRes.sha256}`;
          if (
            (await hasAgentProcessedKey(paths.brandRoot, agentId, dedupeKey)) ||
            (await hasAgentProcessedKey(paths.brandRoot, agentId, requestedDedupeKey))
          ) {
            skippedUnchangedCount++;
            continue;
          }

          const savedRel = await saveImmutableCompetitorPageSnapshot(rootDir, brandSlug, readRes);
          savedSourceFiles.push(savedRel);
          docsToAnalyze.push({
            targetLabel: readRes.finalUrl,
            dedupeKey,
            sourceRelPath: savedRel,
            pageText: readRes.text
          });
        }

        // 3. Analyze each new/changed document via 9Router + enforce verbatim quote verification
        for (const doc of docsToAnalyze) {
          userPromptUsed = JSON.stringify({
            sharedBrandMemory: recalledMemory.memoryMarkdown,
            agentScopedLessons: recalledMemory.lessons,
            brandName: brandContext.brandName,
            brandUsp: brandContext.uspStatement,
            brandProducts: brandContext.products,
            brandSsotMarkdown: ssotMarkdownBundle,
            targetUrlOrSource: doc.targetLabel,
            pageText: doc.pageText
          });

          try {
            const llmRes = await router.completeStructured({
              systemInstruction: systemInstructionUsed,
              userPrompt: userPromptUsed,
              outputSchema: CompetitorPageAnalysisSchema
            });

            const docVerified: VerifiedCompetitorFinding[] = [];
            for (const item of llmRes.findings) {
              if (isQuoteVerbatimInPage(doc.pageText, item.quote)) {
                const verified: VerifiedCompetitorFinding = {
                  target: doc.targetLabel,
                  sourcePath: doc.sourceRelPath,
                  insight: item.insight.trim(),
                  quote: item.quote.trim(),
                  counterDraft: item.counterDraft.trim()
                };
                docVerified.push(verified);
                verifiedFindings.push(verified);
              } else {
                rejectedUnverified++;
              }
            }

            // Record `url + sha256` in tracker.csv now that analysis succeeded
            await recordAgentProcessedRow(paths.brandRoot, agentId, {
              key: doc.dedupeKey,
              category: "COMPETITOR_PAGE",
              findingSummary:
                docVerified.length > 0
                  ? `${docVerified.length} nhận định có trích dẫn nguyên văn (${doc.sourceRelPath})`
                  : `Đã quét (${rejectedUnverified} nhận định bị loại do không khớp trích dẫn nguyên văn)`,
              draftStatus: docVerified.length > 0 ? "DRAFT_SAVED" : "NO_VERIFIED_QUOTE"
            });

            for (const vf of docVerified) {
              // Post-review requirement 2: LLM-generated findings ALWAYS use `evidence: "INFERRED"`,
              // `origin: "AGENT"`, `quote`, and `source` pointing to the archived file in `sources/`!
              postRunProposals.push({
                kind: "fact",
                origin: "AGENT",
                type: "business",
                title: `Đối thủ (${doc.targetLabel.slice(0, 48)}): ${vf.insight.slice(0, 40)}`,
                description: vf.insight.slice(0, 100),
                body: `Nhận định: ${vf.insight}\nTrích nguyên văn: "${vf.quote}"\nGóc phản biện nháp: ${vf.counterDraft}`,
                quote: vf.quote,
                source: doc.sourceRelPath,
                evidence: "INFERRED",
                agentId
              });
            }
          } catch {
            // B.4: 9Router off or error -> ONLY save page to sources/, status FETCHED_NOT_ANALYZED, 0 findings!
            fetchedNotAnalyzedCount++;
          }
        }

        if (fetchedNotAnalyzedCount > 0 && verifiedFindings.length === 0) {
          runStatus = "FETCHED_NOT_ANALYZED";
        }

        competitorAudit = {
          savedSourceFiles,
          verifiedFindings,
          rejectedUnverified,
          skippedUnchangedCount,
          fetchedNotAnalyzedCount,
          pageErrors
        };

        stepsCompleted.push(
          `Đọc trang công khai: lưu ${savedSourceFiles.length} bản gốc, bỏ qua không đổi ${skippedUnchangedCount}, lỗi đọc ${pageErrors.length}`
        );
        if (fetchedNotAnalyzedCount > 0) {
          stepsCompleted.push(
            `9Router tắt/lỗi trên ${fetchedNotAnalyzedCount} nguồn → lưu nguyên văn vào sources/, trạng thái FETCHED_NOT_ANALYZED (0 nhận định bịa)`
          );
        } else if (docsToAnalyze.length > 0) {
          stepsCompleted.push(
            `Kiểm chứng trích dẫn nguyên văn (quote): giữ ${verifiedFindings.length} nhận định, loại ${rejectedUnverified} nhận định thiếu trích dẫn khớp`
          );
        }

        outputMd = [
          `# Báo Cáo Đọc Trang Công Khai & Phân Tích Đối Thủ (\`${runStatus}\`)`,
          `- **Tài liệu gốc đã lưu vào \`sources/competitors/\`:** **${savedSourceFiles.length}** file`,
          `- **Nhận định đạt kiểm chứng trích dẫn nguyên văn (\`quote\`):** **${verifiedFindings.length}**`,
          `- **Nhận định bị loại do \`quote\` không khớp trang gốc (\`rejectedUnverified\`):** **${rejectedUnverified}**`,
          `- **Trang không đổi nội dung (\`url + sha256\`) đã bỏ qua:** **${skippedUnchangedCount}**`,
          ...(fetchedNotAnalyzedCount > 0
            ? [
                `- **Trạng thái 9Router:** \`FETCHED_NOT_ANALYZED\` (${fetchedNotAnalyzedCount} trang đã lưu nguyên văn vào \`sources/\`, sinh **0** nhận định vì 9Router đang tắt/lỗi).`
              ]
            : []),
          "",
          ...(savedSourceFiles.length > 0
            ? ["## 1. File nguồn bất biến đã lưu", ...savedSourceFiles.map((f) => `- \`${f}\``), ""]
            : []),
          ...(verifiedFindings.length > 0
            ? [
                "## 2. Nhận định đã xác minh trích dẫn nguyên văn",
                ...verifiedFindings.map(
                  (vf) =>
                    `### ${vf.target}\n- **Nhận định:** ${vf.insight}\n- **Trích nguyên văn (\`quote\`):** "${vf.quote}"\n- **Góc phản biện nháp:** ${vf.counterDraft}\n- **Nguồn lưu trữ:** \`${vf.sourcePath}\``
                ),
                ""
              ]
            : []),
          ...(pageErrors.length > 0
            ? [
                "## 3. Trang từ chối / lỗi đọc (Không ghi `tracker.csv` để lần sau thử lại)",
                ...pageErrors.map((pe) => `- **${pe.target}** (\`${pe.status}\`): ${pe.reason}`)
              ]
            : [])
        ].join("\n");

        if (runStatus === "FETCHED_NOT_ANALYZED") {
          summary = `FETCHED_NOT_ANALYZED: Đã lưu ${savedSourceFiles.length} trang vào sources/, 0 nhận định (9Router tắt/lỗi).`;
        } else {
          summary = `Phân tích ${verifiedFindings.length} nhận định thật (loại ${rejectedUnverified} không khớp quote), bỏ qua ${skippedUnchangedCount} trang không đổi, lỗi ${pageErrors.length} trang.`;
        }
      }
    }

    // ------------------------------------------------------------------------
    // AGENT 06: ADS DOCTOR & WEEKLY VALUE / ROI REPORTER
    // ------------------------------------------------------------------------
    else if (agentId === "agent_06_ads_performance") {
      const latestCsvPath = path.join(paths.campaignsDir, "imports", "latest-meta-ads.csv");
      try {
        const csvRaw = await fs.readFile(latestCsvPath, "utf8");
        await diagnoseBrandMetaAdsFromCsv(paths.brandRoot, csvRaw, {
          dataOrigin: isDemo ? "DEMO" : "CSV_IMPORT"
        });
        stepsCompleted.push(`Khám file CSV Meta Ads (nguồn ${isDemo ? "DEMO" : "CSV_IMPORT"})`);
      } catch {
        stepsCompleted.push("Kiểm tra hồ sơ chẩn đoán quảng cáo hiện hành");
      }

      if (!isDemo) {
        const pausedSample = buildPausedCampaignDraftPayload({
          campaignName: `Nháp dự phòng ${brandContext.brandName}`,
          dailyBudgetVnd: 300_000,
          existingPostId: "pending_post_id"
        });
        await fs.mkdir(paths.pendingApprovalsDir, { recursive: true });
        await fs.writeFile(
          path.join(paths.pendingApprovalsDir, "latest-paused-campaign-draft.json"),
          JSON.stringify(pausedSample, null, 2) + "\n",
          "utf8"
        );
      }

      weeklyReport = await compileWeeklyValueReport(paths.brandRoot);
      stepsCompleted.push("Tổng hợp Báo cáo Giá trị Tuần (chỉ cộng lượt chạy REAL)");

      if (!isDemo && globalCfg.telegram.enabled) {
        const tg = new OptionalTelegramAdapter(globalCfg.telegram);
        await tg
          .sendPlainDigestIfEnabled(
            `📊 Báo cáo giá trị tuần [${brandSlug}]: Tiết kiệm ~${weeklyReport.estimatedHoursSaved}h, duyệt thẳng ${weeklyReport.cleanZeroEditApprovalRatePct}%, chặn ${weeklyReport.losingAdsStoppedCount} mẫu Ads lỗ.`
          )
          .catch(() => undefined);
      }

      outputMd = weeklyReport.markdown;
      summary = `Hoàn tất khám Ads & xuất Báo cáo Giá trị Tuần (~${weeklyReport.estimatedHoursSaved} giờ tiết kiệm từ dữ liệu REAL).`;
    }

    // ------------------------------------------------------------------------
    // AGENT 05: BROWSER PUBLISHER (OFFICE PC CHROME ONLY — APPROVED DRAFTS)
    // ------------------------------------------------------------------------
    else if (agentId === "agent_05_browser_publisher") {
      const queue = (await listBrandDraftQueue(paths.brandRoot, 30)).filter(
        (d) => d.dataMode !== "DEMO"
      );
      const nextApproved = queue.find((d) => d.status === "APPROVED");
      if (isDemo || !nextApproved) {
        stepsCompleted.push(
          isDemo
            ? "Mô phỏng DEMO kiểm tra Hàng chờ duyệt (không mở Chrome thật)"
            : "Kiểm tra Hàng chờ duyệt: chưa có bản nháp REAL nào ở trạng thái APPROVED"
        );
        outputMd =
          "# Trạng Thái Agent Xuất Bản Trình Duyệt\n- Hiện chưa có bản nháp nào được Chủ bấm **✓ Duyệt (`APPROVED`)**.\n- Tuân thủ kỷ luật **Draft-First**: Agent đứng chờ lệnh duyệt chứ không tự ý đăng bài.";
        summary = "Đứng chờ an toàn: chưa có bản nháp APPROVED trong hàng chờ.";
      } else {
        const pub = await publishWebDraftViaBrowser(rootDir, brandSlug, {
          draftId: nextApproved.draftId,
          expectedContentHash: nextApproved.approvedContentHash ?? nextApproved.contentHash
        });
        stepsCompleted.push(`Mở All1 Browser đăng bản nháp đã duyệt ${nextApproved.draftId}`);
        outputMd = `# Đã Thao Tác Đăng Trên Cửa Sổ Chrome Thật\n- Mã nháp: \`${pub.draft.draftId}\`\n- Trạng thái: **${pub.publishResult.status}**\n- Đường dẫn: ${pub.publishResult.postUrl ?? "(Đang chờ xác minh Checkpoint)"}`;
        summary = `Đã thực thi đăng trình duyệt cho bản nháp ${pub.draft.draftId} (${pub.publishResult.status}).`;
      }
    }

    // ------------------------------------------------------------------------
    // AGENT 01, AGENT 04, AND CAO
    // ------------------------------------------------------------------------
    else if (agentId === "agent_01_brand_architect") {
      if (isDemo) {
        const lint = await runBrainLint(paths.brandRoot);
        stepsCompleted.push("Mô phỏng kiểm tra giọng văn & Brain Lint (DEMO)");
        outputMd = `# Kiểm Tra Kiến Trúc Giọng Văn & Brain Lint\n- Trạng thái Brain Lint: **${lint.clean ? "Sạch 100%" : "Phát hiện lệch giá"}**`;
        summary = `Kiểm tra DEMO Brain Lint: ${lint.clean ? "Sạch 100%" : "Cần kiểm tra"}.`;
      } else {
        const [vp, lint] = await Promise.all([
          syncVoiceProfileFromGoldSamples(paths.brandRoot),
          runBrainLint(paths.brandRoot)
        ]);
        stepsCompleted.push(`Đồng bộ voice-profile.md (${vp.sampleCount} mẫu) & kiểm tra Brain Lint`);
        outputMd = `${vp.markdown}\n\n## Kết quả Brain Lint\n- Trạng thái: **${lint.clean ? "Sạch 100%" : "Phát hiện lệch giá"}**`;
        summary = `Đồng bộ giọng văn thật (${vp.sampleCount} mẫu) · Brain Lint: ${lint.clean ? "Sạch 100%" : "Cần kiểm tra"}.`;
      }
    } else if (agentId === "agent_04_workflow_packager") {
      if (isDemo) {
        stepsCompleted.push("Mô phỏng đóng gói Studio 9:16 & khung ảnh 3:4 (DEMO)");
        outputMd = `# Mô Phỏng Gói Studio 9:16 & Ảnh Cuộn 3:4\n- Sản phẩm mục tiêu: **${brandContext.products[0]!.name}**\n- Màu chủ đạo: \`${brandContext.voiceAndVisuals.hexColors.primary}\``;
        summary = "Đã tạo bản mô phỏng gói Studio 9:16 & 3:4 (DEMO).";
      } else {
        const [promo, carousel] = await Promise.all([
          generateBrandMotionPromoHtml(paths.brandRoot, brandContext),
          proposeThreeVisualDirectionsAndPick(paths.brandRoot, {
            awarenessStage: "PROBLEM_AWARE",
            productName: brandContext.products[0]!.name,
            primaryHex: brandContext.voiceAndVisuals.hexColors.primary
          })
        ]);
        const promoLint = lintMotionHtmlAntiPpt(promo.html);
        stepsCompleted.push("Xuất Motion HTML 9:16 & chọn khuôn 3:4 mới qua Look Ledger");
        outputMd = `# Gói Studio 9:16 & Ảnh Cuộn 3:4\n- File Motion HTML: \`${path.basename(promo.filePath)}\` (Anti-PPT clean: \`${promoLint.passed}\`)\n- Khuôn 3:4 đã chọn: **${carousel.selectedDirection.paradigmId}** — ${carousel.selectedDirection.titleVi}`;
        summary = `Đã dựng Motion 9:16 & chọn khuôn ảnh cuộn ${carousel.selectedDirection.paradigmId}.`;
      }
    } else {
      const [lint, ladder, inbox] = await Promise.all([
        runBrainLint(paths.brandRoot),
        readTrustLadder(paths.brandRoot),
        readOwnerInbox(paths.brandRoot)
      ]);
      const pendingCount = inbox.escalations.filter((e) => e.status === "PENDING").length;
      stepsCompleted.push("Rà soát tổng thể SSOT, Thang tin cậy & Owner Inbox");
      outputMd = [
        `# Báo Cáo Giám Sát Tổng Quản CAO`,
        `- **SSOT Brain Lint:** ${lint.clean ? "Sạch 100%" : "Có cảnh báo lệch dữ liệu"}`,
        `- **Thang tin cậy (Trust Ladder):** \`${ladder.consecutiveCleanApprovals}/${ladder.trustThreshold}\` bài duyệt sạch liên tiếp (${ladder.autoPublishUnlocked ? "Đã đủ chuẩn mở tự động" : "Đang khóa an toàn ở chế độ Draft-First"})`,
        `- **Cảnh báo chờ Chủ quyết trong Owner Inbox:** **${pendingCount}** mục`
      ].join("\n");
      summary = `SSOT ${lint.clean ? "Sạch" : "Lệch"} · Trust Ladder ${ladder.consecutiveCleanApprovals}/${ladder.trustThreshold} · Inbox chờ: ${pendingCount}.`;
    }

    let memoryCuration: CurateMemorySummary = {
      brandSlug,
      processedCount: 0,
      factsAdded: 0,
      wikiAdded: 0,
      questionsAdded: 0,
      conflictsAdded: 0,
      blockedCount: 0,
      blockedReasons: [],
      commitHash: null
    };

    if (isDemo) {
      outputMd = formatDemoOutputMarkdown(agentId, outputMd);
    } else if (postRunProposals.length > 0) {
      await proposeMemoryUpdates({ rootDir, brandSlug }, postRunProposals);
      memoryCuration = await curateMemory({ rootDir, brandSlug });
      if (memoryCuration.processedCount > 0) {
        stepsCompleted.push(
          `Curate Memory tức thì: +${memoryCuration.factsAdded} fact, +${memoryCuration.questionsAdded} câu hỏi/mâu thuẫn`
        );
      }
    }

    const runEntry: AgentRunLogEntry = {
      runId: `run-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      agentId,
      dataMode,
      trigger,
      startedAt,
      finishedAt: new Date().toISOString(),
      status: runStatus,
      stepsCompleted,
      summary
    };
    await appendAgentRunLog(paths.brandRoot, runEntry, outputMd);
    const workspace = await readAgentWorkspaceSnapshot(paths.brandRoot, agentId);
    return {
      runEntry,
      workspace,
      createdDraft,
      triagedItems,
      competitorAudit,
      weeklyReport,
      promptContext: {
        systemInstruction: systemInstructionUsed,
        userPrompt: userPromptUsed,
        recalledMemory
      },
      memoryCuration
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    const failedEntry: AgentRunLogEntry = {
      runId: `run-${Date.now()}-err`,
      agentId,
      dataMode,
      trigger,
      startedAt,
      finishedAt: new Date().toISOString(),
      status: "ERROR",
      stepsCompleted,
      summary: `Lỗi thực thi: ${errMsg}`
    };
    await appendAgentRunLog(paths.brandRoot, failedEntry).catch(() => undefined);
    throw err;
  } finally {
    releaseInProcessAgentLock(brandSlug, agentId);
  }
}

/**
 * Per-Agent Independent Scheduler & Reboot Catch-Up Engine (P1-6 & P1-8).
 */
export async function runDueAgentSchedules(
  rootDir: string,
  brandSlug: string,
  mode: "CATCH_UP_ON_BOOT" | "SCHEDULER_TICK"
): Promise<Array<{ agentId: SpecialistAgentId; status: string; summary: string }>> {
  const { brandRoot } = getBrandPaths(rootDir, brandSlug);
  const nowMs = Date.now();
  const executed: Array<{ agentId: SpecialistAgentId; status: string; summary: string }> = [];

  for (const agentId of Object.keys(AGENT_REGISTRY_SPECS) as SpecialistAgentId[]) {
    const snap = await readAgentWorkspaceSnapshot(brandRoot, agentId);
    if (!snap.schedule.enabled || snap.schedule.mode === "MANUAL_ONLY") continue;
    if (mode === "CATCH_UP_ON_BOOT" && !snap.schedule.catchUpOnBoot) continue;

    const isDue =
      snap.schedule.lastRunAt === null
        ? mode === "CATCH_UP_ON_BOOT"
        : snap.schedule.nextRunAt !== null && new Date(snap.schedule.nextRunAt).getTime() <= nowMs;

    if (!isDue) continue;

    try {
      const res = await runSpecialistAgentOnce(rootDir, brandSlug, agentId, {
        dataMode: "REAL",
        trigger: mode === "CATCH_UP_ON_BOOT" ? "CATCH_UP_ON_BOOT" : "SCHEDULED"
      });
      executed.push({
        agentId,
        status: res.runEntry.status,
        summary: res.runEntry.summary
      });
    } catch (err) {
      executed.push({
        agentId,
        status: "ERROR",
        summary: err instanceof Error ? err.message : String(err)
      });
    }
  }

  return executed;
}

export { DEMO_DATA_WARNING_LINE };
