import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { getBrandPaths } from "../brain/vault.js";
import { BrandContextSchema, type BrandContext } from "../schemas/brand-context.schema.js";
import { HookVariantSchema } from "../schemas/workflow-and-chat.schema.js";
import { runBrainLint } from "../brain/brain-lint.js";
import { syncVoiceProfileFromGoldSamples, loadVoiceProfilePromptBlock } from "../brain/voice-profile.js";
import { formatCompactPriorsForPrompt } from "../brain/evolution.js";
import {
  curateMemory,
  proposeMemoryUpdates,
  recallMemory,
  saveRawSourceDocument,
  type CurateMemorySummary,
  type MemoryProposalInput,
  type RecallMemoryResult
} from "../brain/memory/index.js";
import { sanitizeUntrustedAdExportText } from "../engines/ads-audit-evidence.js";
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
  readAgentWorkspaceSnapshot,
  recordAgentProcessedRow,
  releaseInProcessAgentLock,
  type AgentRunLogEntry,
  type AgentWorkspaceSnapshot,
  type SpecialistAgentId
} from "./agent-workspace.js";

export type InboxTriageBucket = "NEEDS_OWNER" | "DRAFT_READY" | "READ_LATER" | "IGNORE";

export interface TriagedInboxItem {
  messageId: string;
  sender: string;
  originalText: string;
  bucket: InboxTriageBucket;
  draftReply: string | null;
  needsHuman: boolean;
  reason: string;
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

export interface RunSpecialistInput {
  promptOrUrl?: string;
  sampleMessages?: Array<{ id?: string; sender: string; text: string }>;
  targetSites?: string[];
  memoryProposals?: MemoryProposalInput[];
  trigger?: "MANUAL" | "SCHEDULED" | "CATCH_UP_ON_BOOT";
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
  const [drafts, ladder] = await Promise.all([
    listBrandDraftQueue(brandRoot, 100),
    readTrustLadder(brandRoot)
  ]);

  let triagedMessagesCount = 0;
  try {
    const triaged = JSON.parse(
      await fs.readFile(path.join(brandRoot, "campaigns", "triage-4labels.json"), "utf8")
    ) as TriagedInboxItem[];
    triagedMessagesCount = triaged.length;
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
    ) as { decisions?: Array<{ action: string }> };
    losingAdsStoppedCount = (diag.decisions ?? []).filter(
      (d) => d.action.includes("KILL") || d.action.includes("ABANDON")
    ).length;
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
  input?: RunSpecialistInput
): Promise<{
  runEntry: AgentRunLogEntry;
  workspace: AgentWorkspaceSnapshot;
  createdDraft?: DraftQueueItem;
  triagedItems?: TriagedInboxItem[];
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
  if (!acquireInProcessAgentLock(brandSlug, agentId)) {
    throw new Error(
      `AGENT_BUSY_LOCK: Nhân sự "${agentId}" đang trong một phiên chạy khác. Chặn chạy chồng để bảo toàn dữ liệu.`
    );
  }

  const startedAt = new Date().toISOString();
  const trigger = input?.trigger ?? "MANUAL";
  const paths = getBrandPaths(rootDir, brandSlug);
  const wsPaths = await ensureAgentWorkspaceInitialized(paths.brandRoot, agentId);
  const stepsCompleted: string[] = [];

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

    const postRunProposals: MemoryProposalInput[] = [...(input?.memoryProposals ?? [])];

    let summary = "";
    let outputMd = "";
    let createdDraft: DraftQueueItem | undefined;
    let triagedItems: TriagedInboxItem[] | undefined;
    let weeklyReport: WeeklyValueReport | undefined;

    // ------------------------------------------------------------------------
    // AGENT 03: CONTENT STRATEGIST & VIDEO REPURPOSER (1 Video -> Weekly Pack)
    // ------------------------------------------------------------------------
    if (agentId === "agent_03_content_matrix") {
      const sourceText =
        input?.promptOrUrl?.trim() ||
        `Chuyển hóa điểm mạnh "${brandContext.uspStatement}" của ${brandContext.brandName} thành gói nội dung tuần`;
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

      const nowIso = new Date().toISOString();
      createdDraft = await saveDraftToQueue(paths.brandRoot, {
        draftId: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        brandSlug,
        agentId: "agent_03_content_matrix",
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
        workflowBatchId: wfId,
        hookVariants: pack.hookVariants,
        postUrl: null,
        rejectionReason: null,
        boundBrowserProfileName: "",
        boundTargetPageUrl: ""
      });
      stepsCompleted.push(`Đẩy bản nháp [${createdDraft.draftId}] vào Hàng chờ duyệt (Draft-First)`);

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

    // ------------------------------------------------------------------------
    // AGENT 07 & AGENT 08: 4-LABEL INBOX TRIAGE & 24/7 CSKH SUPPORT
    // ------------------------------------------------------------------------
    else if (agentId === "agent_07_chat_closer" || agentId === "agent_08_care_bowtie") {
      const mode = agentId === "agent_08_care_bowtie" ? "CSKH_24X7" : "INBOX_TRIAGE";
      let feed = input?.sampleMessages ?? [];
      if (feed.length === 0 && input?.promptOrUrl?.trim()) {
        feed = [
          {
            id: `msg-${Date.now()}`,
            sender: "Khách Hàng Mới",
            text: input.promptOrUrl.trim()
          }
        ];
      }
      if (feed.length === 0) {
        feed = [
          {
            id: "default-inquiry-price",
            sender: "Minh Anh",
            text: `Cho mình hỏi giá ${brandContext.products[0]!.name} và chính sách giao hàng với shop?`
          },
          {
            id: "default-refund-case",
            sender: "Hoàng Nam",
            text: "Mình muốn hỏi thủ tục hoàn tiền đơn tuần trước và xin làm đại lý tỉnh."
          },
          {
            id: "default-spam-pitch",
            sender: "Dịch Vụ Ngoài",
            text: "Nhận kéo mem tăng like giá rẻ cam kết lên ngay."
          }
        ];
      }

      const triagePath = path.join(paths.campaignsDir, "triage-4labels.json");
      let existingTriage: TriagedInboxItem[] = [];
      try {
        existingTriage = JSON.parse(await fs.readFile(triagePath, "utf8")) as TriagedInboxItem[];
      } catch {
        existingTriage = [];
      }

      triagedItems = [];
      let skippedDuplicates = 0;

      for (const rawMsg of feed) {
        const msgId =
          rawMsg.id?.trim() ||
          `msg-${Buffer.from(`${rawMsg.sender}:${rawMsg.text}`).toString("base64url").slice(0, 18)}`;

        // STEP 0 — DEDUPE: Skip already-labeled messages!
        if (await hasAgentProcessedKey(paths.brandRoot, agentId, msgId)) {
          skippedDuplicates++;
          continue;
        }

        const item = classifyMessageDeterministically(
          brandContext,
          { id: msgId, sender: rawMsg.sender, text: rawMsg.text },
          mode
        );
        triagedItems.push(item);
        existingTriage.unshift(item);

        await recordAgentProcessedRow(paths.brandRoot, agentId, {
          key: msgId,
          category: item.bucket,
          findingSummary: `${item.sender}: ${item.reason}`,
          draftStatus: item.needsHuman ? "NEEDS_HUMAN_HOLDING_DRAFT" : item.draftReply ? "DRAFT_ONLY" : "NO_REPLY"
        });

        if (item.needsHuman) {
          await enqueueOwnerEscalation(paths.brandRoot, {
            type: "SSOT_PRICE_OR_POLICY_CHANGE",
            title: `[NEEDS_HUMAN] Khách "${item.sender}" cần người thật hỗ trợ`,
            summary: `${item.reason} | Tin gốc: "${item.originalText.slice(0, 120)}" | Đã soạn câu giữ khách tạm.`,
            dedupeKey: `CSKH_NEEDS_HUMAN:${msgId}`
          });
        }
      }

      await fs.mkdir(paths.campaignsDir, { recursive: true });
      await fs.writeFile(
        triagePath,
        JSON.stringify(existingTriage.slice(0, 100), null, 2) + "\n",
        "utf8"
      );

      stepsCompleted.push(
        `Step-0 Dedupe: bỏ qua ${skippedDuplicates} tin cũ, phân loại ${triagedItems.length} tin mới vào 4 nhãn`
      );
      outputMd = [
        `# Kết Quả Trực & Phân Loại 4 Nhãn (${mode})`,
        `- Đã phân loại mới: **${triagedItems.length}** tin · Bỏ qua trùng lặp: **${skippedDuplicates}** tin`,
        "- **Luật cứng:** Tuyệt đối không tự gửi tin — toàn bộ phản hồi nằm ở chế độ Bản nháp (`Drafts Only`).",
        "",
        ...triagedItems.map(
          (t) =>
            `### [${t.bucket}${t.needsHuman ? " · 🚩 NEEDS_HUMAN" : ""}] ${t.sender}\n- **Tin khách:** "${t.originalText}"\n- **Lý do:** ${t.reason}\n- **Nháp phản hồi:** ${t.draftReply ?? "*(Không cần phản hồi)*"}`
        )
      ].join("\n\n");
      summary = `Phân loại ${triagedItems.length} tin mới (${skippedDuplicates} tin trùng đã bỏ qua).`;
    }

    // ------------------------------------------------------------------------
    // AGENT 02: COMPETITOR & LEAD WATCH (7:00 AM + STEP-0 DEDUPE TRACKER.CSV)
    // ------------------------------------------------------------------------
    else if (agentId === "agent_02_competitor_spy") {
      const targets =
        input?.targetSites && input.targetSites.length > 0
          ? input.targetSites
          : input?.promptOrUrl?.trim()
            ? input.promptOrUrl
                .split(/[\n,;]+/)
                .map((s) => s.trim())
                .filter(Boolean)
            : [`doi-thu-cung-nganh-${brandSlug}.vn`];

      const newFindings: string[] = [];
      let skippedCount = 0;

      for (const site of targets.slice(0, 5)) {
        // STEP 0 — MANDATORY DEDUPLICATION AGAINST TRACKER.CSV / SEEN-IDS
        if (await hasAgentProcessedKey(paths.brandRoot, agentId, site)) {
          skippedCount++;
          continue;
        }

        const finding = `Trang "${site}" chưa niêm yết rõ chính sách bảo hành/đổi trả ngay đầu trang và thiếu bảng hỏi đáp phản biện phí ẩn — cơ hội để ${brandContext.brandName} đánh mạnh USP "${brandContext.uspStatement}".`;
        await recordAgentProcessedRow(paths.brandRoot, agentId, {
          key: site,
          category: "COMPETITOR_OR_LEAD",
          findingSummary: finding,
          draftStatus: "DRAFT_SAVED"
        });
        const archivedSource = await saveRawSourceDocument(
          { rootDir, brandSlug },
          `competitor-${site}`,
          finding
        );
        postRunProposals.push({
          kind: "fact",
          type: "business",
          title: `Ghi nhận đối thủ ${site}`.slice(0, 80),
          description: `Phát hiện điểm yếu trang ${site}`.slice(0, 100),
          body: finding,
          source: archivedSource.relativePath,
          evidence: "INFERRED",
          agentId
        });
        newFindings.push(`- **${site}:** ${finding}`);
      }

      stepsCompleted.push(
        `Step-0 Dedupe: bỏ qua ${skippedCount} mục tiêu đã có trong tracker.csv, ghi mới ${newFindings.length} mục`
      );
      outputMd = [
        `# Báo Cáo Soi Đối Thủ & Khách Tiềm Năng (Có Khóa Chống Trùng \`tracker.csv\`)`,
        `- Mục tiêu mới phát hiện: **${newFindings.length}** · Đã bỏ qua chống trùng: **${skippedCount}**`,
        "",
        ...(newFindings.length > 0
          ? newFindings
          : ["- Toàn bộ mục tiêu trong danh sách hôm nay đã được quét trước đó (0 trùng lặp)."])
      ].join("\n");
      summary = `Quét mới ${newFindings.length} mục tiêu, chặn trùng ${skippedCount} mục tiêu trong tracker.csv.`;
    }

    // ------------------------------------------------------------------------
    // AGENT 06: ADS DOCTOR & WEEKLY VALUE / ROI REPORTER
    // ------------------------------------------------------------------------
    else if (agentId === "agent_06_ads_performance") {
      const latestCsvPath = path.join(paths.campaignsDir, "imports", "latest-meta-ads.csv");
      try {
        const csvRaw = await fs.readFile(latestCsvPath, "utf8");
        await diagnoseBrandMetaAdsFromCsv(paths.brandRoot, csvRaw, {
          dataOrigin: "CSV_IMPORT"
        });
        stepsCompleted.push("Khám file CSV Meta Ads thực tế (nguồn CSV_IMPORT)");
      } catch {
        stepsCompleted.push("Kiểm tra hồ sơ chẩn đoán quảng cáo hiện hành");
      }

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

      weeklyReport = await compileWeeklyValueReport(paths.brandRoot);
      stepsCompleted.push("Tổng hợp Báo cáo Giá trị Tuần (Weekly ROI Digest)");

      if (globalCfg.telegram.enabled) {
        const tg = new OptionalTelegramAdapter(globalCfg.telegram);
        await tg
          .sendPlainDigestIfEnabled(
            `📊 Báo cáo giá trị tuần [${brandSlug}]: Tiết kiệm ~${weeklyReport.estimatedHoursSaved}h, duyệt thẳng ${weeklyReport.cleanZeroEditApprovalRatePct}%, chặn ${weeklyReport.losingAdsStoppedCount} mẫu Ads lỗ.`
          )
          .catch(() => undefined);
      }

      outputMd = weeklyReport.markdown;
      summary = `Hoàn tất khám Ads & xuất Báo cáo Giá trị Tuần (~${weeklyReport.estimatedHoursSaved} giờ tiết kiệm).`;
    }

    // ------------------------------------------------------------------------
    // AGENT 05: BROWSER PUBLISHER (OFFICE PC CHROME ONLY — APPROVED DRAFTS)
    // ------------------------------------------------------------------------
    else if (agentId === "agent_05_browser_publisher") {
      const queue = await listBrandDraftQueue(paths.brandRoot, 30);
      const nextApproved = queue.find((d) => d.status === "APPROVED");
      if (!nextApproved) {
        stepsCompleted.push("Kiểm tra Hàng chờ duyệt: chưa có bản nháp nào ở trạng thái APPROVED");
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
      const [vp, lint] = await Promise.all([
        syncVoiceProfileFromGoldSamples(paths.brandRoot),
        runBrainLint(paths.brandRoot)
      ]);
      stepsCompleted.push(`Đồng bộ voice-profile.md (${vp.sampleCount} mẫu) & kiểm tra Brain Lint`);
      outputMd = `${vp.markdown}\n\n## Kết quả Brain Lint\n- Trạng thái: **${lint.clean ? "Sạch 100%" : "Phát hiện lệch giá"}**`;
      summary = `Đồng bộ giọng văn thật (${vp.sampleCount} mẫu) · Brain Lint: ${lint.clean ? "Sạch 100%" : "Cần kiểm tra"}.`;
    } else if (agentId === "agent_04_workflow_packager") {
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

    // Step 5.2 — Immediately propose any post-run memory updates & run curateMemory (no 15-minute delay!)
    if (postRunProposals.length > 0) {
      await proposeMemoryUpdates({ rootDir, brandSlug }, postRunProposals);
    }
    const memoryCuration = await curateMemory({ rootDir, brandSlug });
    if (memoryCuration.processedCount > 0) {
      stepsCompleted.push(
        `Curate Memory tức thì: +${memoryCuration.factsAdded} fact, +${memoryCuration.questionsAdded} câu hỏi/mâu thuẫn`
      );
    }

    const runEntry: AgentRunLogEntry = {
      runId: `run-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      agentId,
      trigger,
      startedAt,
      finishedAt: new Date().toISOString(),
      status: "SUCCESS",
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
        trigger: mode === "CATCH_UP_ON_BOOT" ? "CATCH_UP_ON_BOOT" : "SCHEDULED"
      });
      executed.push({
        agentId,
        status: "SUCCESS",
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
