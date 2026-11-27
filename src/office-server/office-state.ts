import { EventEmitter } from "node:events";
import fs from "node:fs/promises";
import path from "node:path";
import {
  BrandIsolationError,
  assertValidBrandSlug,
  getActiveBrand,
  getBrandPaths,
  initBrandVault,
  setActiveBrand,
  snapshotSsotFile
} from "../brain/vault.js";
import { runBrainLint, type BrainLintReport } from "../brain/brain-lint.js";
import { runBrandAutoRecon } from "../onboarding/auto-recon.js";
import { compileBrandBrain } from "../onboarding/brand-compiler.js";
import { exportAll1ChatKnowledgeBase } from "../bridges/chat-bridge.js";
import { exportWorkflowBatch } from "../bridges/workflow-bridge.js";
import {
  buildPausedCampaignDraftPayload,
  diagnoseBrandMetaAdsFromCsv
} from "../bridges/meta-ads-connector.js";
import {
  enqueueOwnerEscalation,
  readOwnerInbox,
  type OwnerInboxData
} from "../autopilot/owner-inbox.js";
import {
  BrandContextSchema,
  BrandManifestSchema,
  type BrandContext,
  type BrandManifest
} from "../schemas/brand-context.schema.js";
import type { StoryboardBatch } from "../schemas/workflow-and-chat.schema.js";
import {
  readBrandDraftQueue,
  readLatestWebDraft,
  type WebCampaignDraft
} from "./live-web-composer.js";
import { getMaskedConnectionsView, type MaskedConnectionsView } from "./connections-manager.js";
import {
  readTrustLadder,
  type TrustLadderState
} from "../autopilot/draft-queue-and-trust.js";
import {
  readBrandAutonomy,
  type BrandAutonomy
} from "../autopilot/brand-autonomy.js";
import {
  listMemoryReviewQueue,
  type MemoryQueueSnapshot
} from "../brain/memory/index.js";
import type { TriagedInboxItem, WeeklyValueReport } from "../agents/specialist-runners.js";

export interface OfficeLiveEvent {
  type:
    | "connected"
    | "brand_switched"
    | "brand_created"
    | "inbox_updated"
    | "command_routed"
    | "ssot_updated"
    | "ads_diagnosed"
    | "autopilot_cycle"
    | "daemon_restored"
    | "demo_step"
    | "demo_completed"
    | "agent_activity"
    | "vp_chay_run";
  timestamp: string;
  brandSlug: string;
  payload: Record<string, unknown>;
}

export class OfficeEventBus {
  private readonly emitter = new EventEmitter();
  private readonly recentEvents: OfficeLiveEvent[] = [];

  constructor() {
    this.emitter.setMaxListeners(100);
  }

  emitEvent(
    type: OfficeLiveEvent["type"],
    brandSlug: string,
    payload: Record<string, unknown>
  ): OfficeLiveEvent {
    const evt: OfficeLiveEvent = {
      type,
      timestamp: new Date().toISOString(),
      brandSlug,
      payload
    };
    this.recentEvents.unshift(evt);
    if (this.recentEvents.length > 40) {
      this.recentEvents.length = 40;
    }
    this.emitter.emit("office-event", evt);
    return evt;
  }

  subscribe(listener: (evt: OfficeLiveEvent) => void): () => void {
    this.emitter.on("office-event", listener);
    return () => {
      this.emitter.off("office-event", listener);
    };
  }

  getRecentEvents(): OfficeLiveEvent[] {
    return [...this.recentEvents];
  }
}

export interface BrandSummaryItem {
  brandSlug: string;
  brandName: string;
  primaryHex: string;
  accentHex: string;
  industryPack: string;
  skuCount: number;
  activeAgentCount: number;
  pendingEscalations: number;
}

export interface BrandOfficeSnapshot {
  brandContext: BrandContext;
  manifest: BrandManifest;
  ssotFiles: Array<{ fileName: string; content: string }>;
  historySnapshotCount: number;
  brainLint: BrainLintReport;
  ownerInbox: OwnerInboxData;
  latestWorkflowBatch: StoryboardBatch | null;
  latestWorkflowCsvFile: string | null;
  latestAdsDiagnostics: Record<string, unknown> | null;
  pausedDrafts: Array<Record<string, unknown>>;
  routedGoalPlan: Record<string, unknown> | null;
  chatKbSummary: {
    touchpointCount: number;
    replenishmentCycleDays: number | null;
  } | null;
  winningPriors: Record<string, unknown> | null;
  latestWebDraft: WebCampaignDraft | null;
  draftQueue: WebCampaignDraft[];
  trustLadder: TrustLadderState;
  autonomy: BrandAutonomy;
  autonomyConfigured: boolean;
  triagedInboxItems: TriagedInboxItem[];
  weeklyValueReport: WeeklyValueReport | null;
  memoryQueue: MemoryQueueSnapshot;
  connectionsSummary: MaskedConnectionsView;
}

export async function createDefaultStarterBatchForBrand(
  brandRoot: string,
  brandContext: BrandContext
): Promise<void> {
  const mainProduct = brandContext.products[0]!;
  await exportWorkflowBatch(brandRoot, {
    batchId: `wf-starter-${brandContext.brandSlug}`,
    brandSlug: brandContext.brandSlug,
    createdAt: new Date().toISOString(),
    items: [
      {
        scriptId: `sc-${brandContext.brandSlug}-01`,
        cellId: "MA-H1-A",
        funnelStage: "SEE",
        persuasionModel: "PAS",
        totalDurationSec: 32,
        hookVariants: [
          {
            variantId: "H1",
            tactic: "PAIN_CONTRAST_VISUAL",
            visualOpen: "Cận cảnh bàn làm việc ngổn ngang giấy tờ lúc 23 giờ đêm dưới ánh đèn bàn",
            ttsOpen: "Mỗi tối bạn vẫn mất hàng tiếng ngồi rà từng tin nhắn rời rạc của khách?",
            onscreenOpen: "MẤT 3 GIỜ/ĐÊM?"
          },
          {
            variantId: "H2",
            tactic: "COST_MISTAKE_WARNING",
            visualOpen: "Tay gạch chéo bảng báo cáo chi phí quảng cáo đỏ rực trên màn hình máy tính",
            ttsOpen: "Đừng đốt thêm ngân sách khi chưa khóa chặt ngưỡng chi phí trên mỗi đơn thực nhận.",
            onscreenOpen: "CHẶN LỖ QUẢNG CÁO"
          },
          {
            variantId: "H3",
            tactic: "PRODUCT_DEMO_FIRST_3S",
            visualOpen: "Mở hộp thực tế sản phẩm trên mặt bàn gỗ sáng với tem niêm phong rõ nét",
            ttsOpen: `Xem cách ${mainProduct.name} chuẩn hóa quy trình sử dụng ngay từ lần đầu mở hộp.`,
            onscreenOpen: "TRẢI NGHIỆM THẬT"
          },
          {
            variantId: "H4",
            tactic: "SPECIFIC_TIMEFRAME_QUESTION",
            visualOpen: "Đồng hồ đếm ngược 60 giây đặt cạnh điện thoại hiển thị thông báo hoàn tất",
            ttsOpen: "Chỉ cần vài phút thiết lập ban đầu để đội ngũ vận hành trơn tru cả tuần.",
            onscreenOpen: "THIẾT LẬP 5 PHÚT"
          },
          {
            variantId: "H5",
            tactic: "FAQ_OBJECTION_FLIP",
            visualOpen: "Chuyên viên kho đóng gói hộp chống sốc 3 lớp trước ống kính góc rộng",
            ttsOpen: "Nhiều anh chị lo hàng giao xa dễ móp méo nên bên mình áp dụng quy chuẩn đóng gói riêng.",
            onscreenOpen: "ĐÓNG GÓI 3 LỚP"
          }
        ],
        bodyScenes: [
          {
            sceneIndex: 1,
            durationSec: 18,
            visualAction: "Trình diễn chi tiết từng bước vận hành thực tế tại văn phòng sáng rõ",
            ttsLine: `${mainProduct.name} niêm yết minh bạch ở mức ${mainProduct.sellingPriceVnd.toLocaleString("vi-VN")} đồng kèm chính sách đồng kiểm rõ ràng.`,
            onscreenText: `GIÁ NIÊM YẾT: ${mainProduct.sellingPriceVnd.toLocaleString("vi-VN")}Đ`,
            assetHint: "product-closeup-01"
          }
        ],
        ctaText: "Nhắn tin ngay bên dưới để nhận bảng tư vấn phù hợp đúng nhu cầu thực tế.",
        firstCommentFaq:
          "Giải đáp nhanh: Toàn bộ thông số và chính sách đổi trả được áp dụng đúng theo hồ sơ chuẩn tại quầy."
      }
    ]
  });
}

export async function listCompiledBrandSlugs(rootDir: string): Promise<string[]> {
  const brandsDir = path.resolve(rootDir, "workspace", "brands");
  await fs.mkdir(brandsDir, { recursive: true });
  const entries = await fs.readdir(brandsDir, { withFileTypes: true });
  const validSlugs: string[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    try {
      assertValidBrandSlug(entry.name);
      await fs.access(path.join(brandsDir, entry.name, "dist", "brand_context.json"));
      validSlugs.push(entry.name);
    } catch {
      // Skip uncompiled folders
    }
  }
  return validSlugs.sort();
}

/**
 * Clean First-Run Resolution:
 * Returns null if no compiled brand exists yet on the client machine (triggers Guided Setup Wizard without demo clutter).
 */
export async function resolveActiveBrandOrNull(rootDir: string): Promise<string | null> {
  const validSlugs = await listCompiledBrandSlugs(rootDir);
  if (validSlugs.length === 0) {
    return null;
  }

  try {
    const active = await getActiveBrand(rootDir);
    if (validSlugs.includes(active)) {
      return active;
    }
  } catch {
    // Fallback to first valid brand below
  }

  const fallback = validSlugs[0]!;
  await setActiveBrand(rootDir, fallback);
  return fallback;
}

/**
 * Explicit Sales Demo Bootstrap: Only invoked when the user clicks "Mở Bản Demo Mẫu".
 */
export async function bootstrapDemoBrand(rootDir: string): Promise<string> {
  const demoSlug = "all1-flagship-demo";
  const paths = await initBrandVault(rootDir, demoSlug);

  await fs.writeFile(
    path.join(paths.inputDir, "00-flagship-product-brief.md"),
    [
      "# ALL1 Studio Pro — Giải Pháp Vận Hành Đa Kênh Chuẩn Hóa",
      "- Màu thương hiệu: #2563EB",
      "- USP: Đồng bộ kịch bản nội dung, trình duyệt đăng bài chính chủ và chăm sóc khách hàng khép kín.",
      "- SKU: ALL1-STARTER | Tên: Gói Khởi Động ALL1 Studio | Giá bán: 1.490.000 VND",
      "- SKU: ALL1-GROWTH | Tên: Gói Tăng Trưởng Đa Kênh | Giá bán: 3.490.000 VND",
      "- Bằng chứng: Rút ngắn thời gian phối hợp thủ công giữa đội nội dung, quảng cáo và trực tin nhắn."
    ].join("\n"),
    "utf8"
  );

  const audit = await runBrandAutoRecon(paths.brandRoot, {});
  const compiled = await compileBrandBrain(paths.brandRoot, audit, {
    brandSlug: demoSlug,
    brandNameOverride: "ALL1 Flagship Studio",
    primaryConversionChannels: ["ALL1_CHAT", "WEB_CHECKOUT"],
    cogsRatio: 0.28,
    codReturnRate: 0.05,
    replenishmentCycleDays: 30,
    teamReviewerMode: "FULL_TEAM"
  });

  await exportAll1ChatKnowledgeBase(paths.brandRoot);
  await createDefaultStarterBatchForBrand(paths.brandRoot, compiled.brandContext);

  const sampleCsv = [
    "Tên quảng cáo,Số tiền đã chi tiêu (VND),Lượt hiển thị,Nhấp liên kết ra bên ngoài,Phát video trong tối thiểu 3 giây,Kết quả,Tần suất,Số ngày chạy",
    "Video MA-H1-A Góc Đau Thực Tế,1200000,32000,720,12800,8,1.35,7",
    "Video MA-H2-B Cảnh Báo Chi Phí,850000,21000,390,7400,4,1.60,7",
    "Video MA-H4-C Thử Nghiệm Chậm,1650000,14000,85,2100,1,2.85,8"
  ].join("\n");

  await diagnoseBrandMetaAdsFromCsv(paths.brandRoot, sampleCsv, {
    tcplOverride: 250_000,
    dataOrigin: "DEMO"
  });

  const draft = buildPausedCampaignDraftPayload({
    campaignName: "Scale Winner MA-H1-A",
    dailyBudgetVnd: 500_000,
    existingPostId: "1220987654321_998877"
  });
  await fs.writeFile(
    path.join(paths.pendingApprovalsDir, "draft-ma-h1-a.json"),
    JSON.stringify(draft, null, 2),
    "utf8"
  );

  await enqueueOwnerEscalation(paths.brandRoot, {
    type: "LIVE_AD_BUDGET_OR_LOSS_BREACH",
    title: "Mẫu [MA-H4-C] vượt trần 1.5x TCPL (1.650.000đ / 1 kết quả) — Chờ lệnh ngắt",
    summary:
      "Agent 06 (Bác Sĩ Meta Ads) phát hiện mẫu MA-H4-C có CTR ra ngoài thấp (0.61%) và CPL gấp 6.6 lần trần TCPL. Đồng thời đã chuẩn bị sẵn bản nháp Scale cho mẫu thắng MA-H1-A ở trạng thái PAUSED."
  });

  await setActiveBrand(rootDir, demoSlug);
  return demoSlug;
}

export async function deleteBrandSafely(
  rootDir: string,
  brandSlug: string
): Promise<{ remainingActiveBrand: string | null; needsFirstTimeSetup: boolean }> {
  const paths = getBrandPaths(rootDir, brandSlug);
  await fs.rm(paths.brandRoot, { recursive: true, force: true });

  const remaining = await listCompiledBrandSlugs(rootDir);
  const activeFile = path.resolve(rootDir, "workspace", "brands", "active.json");
  if (remaining.length === 0) {
    await fs.rm(activeFile, { force: true });
    return { remainingActiveBrand: null, needsFirstTimeSetup: true };
  }

  await setActiveBrand(rootDir, remaining[0]!);
  return { remainingActiveBrand: remaining[0]!, needsFirstTimeSetup: false };
}

export async function resetAllBrandsClean(rootDir: string): Promise<void> {
  const brandsDir = path.resolve(rootDir, "workspace", "brands");
  await fs.mkdir(brandsDir, { recursive: true });
  const entries = await fs.readdir(brandsDir, { withFileTypes: true });
  for (const e of entries) {
    if (e.name === ".gitkeep") continue;
    await fs.rm(path.join(brandsDir, e.name), { recursive: true, force: true });
  }
}

export async function listBrandsSummary(rootDir: string): Promise<BrandSummaryItem[]> {
  const brandsDir = path.resolve(rootDir, "workspace", "brands");
  await fs.mkdir(brandsDir, { recursive: true });
  const entries = await fs.readdir(brandsDir, { withFileTypes: true });
  const items: BrandSummaryItem[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    try {
      assertValidBrandSlug(entry.name);
      const { brandRoot } = getBrandPaths(rootDir, entry.name);
      const ctx = BrandContextSchema.parse(
        JSON.parse(await fs.readFile(path.join(brandRoot, "dist", "brand_context.json"), "utf8"))
      );
      const manifest = BrandManifestSchema.parse(
        JSON.parse(await fs.readFile(path.join(brandRoot, "manifest.json"), "utf8"))
      );
      const inbox = await readOwnerInbox(brandRoot);
      const pendingEscalations = inbox.escalations.filter((e) => e.status === "PENDING").length;

      items.push({
        brandSlug: ctx.brandSlug,
        brandName: ctx.brandName,
        primaryHex: ctx.voiceAndVisuals.hexColors.primary,
        accentHex: ctx.voiceAndVisuals.hexColors.accent,
        industryPack: ctx.funnelBlueprint.industryPack,
        skuCount: ctx.products.length,
        activeAgentCount: manifest.activeAgents.length,
        pendingEscalations
      });
    } catch {
      // Skip folders without compiled context
    }
  }

  return items.sort((a, b) => a.brandSlug.localeCompare(b.brandSlug));
}

async function countHistorySnapshots(historyDir: string): Promise<number> {
  try {
    const dayDirs = await fs.readdir(historyDir, { withFileTypes: true });
    let count = 0;
    for (const d of dayDirs) {
      if (d.isDirectory()) {
        const files = await fs.readdir(path.join(historyDir, d.name));
        count += files.length;
      }
    }
    return count;
  } catch {
    return 0;
  }
}

export async function readBrandFullSnapshot(
  rootDir: string,
  brandSlug: string
): Promise<BrandOfficeSnapshot> {
  const paths = getBrandPaths(rootDir, brandSlug);

  const brandContext = BrandContextSchema.parse(
    JSON.parse(await fs.readFile(path.join(paths.distDir, "brand_context.json"), "utf8"))
  );
  const manifest = BrandManifestSchema.parse(
    JSON.parse(await fs.readFile(path.join(paths.brandRoot, "manifest.json"), "utf8"))
  );

  const ssotEntries = await fs.readdir(paths.ssotDir).catch(() => [] as string[]);
  const mdFiles = ssotEntries.filter((f) => f.endsWith(".md")).sort();
  const ssotFiles = await Promise.all(
    mdFiles.map(async (fileName) => ({
      fileName,
      content: await fs.readFile(path.join(paths.ssotDir, fileName), "utf8")
    }))
  );

  const [historySnapshotCount, brainLint, ownerInbox] = await Promise.all([
    countHistorySnapshots(paths.historyDir),
    runBrainLint(paths.brandRoot),
    readOwnerInbox(paths.brandRoot)
  ]);

  let latestWorkflowBatch: StoryboardBatch | null = null;
  let latestWorkflowCsvFile: string | null = null;
  try {
    const wfFiles = (await fs.readdir(paths.workflowBatchesDir))
      .filter((f) => f.endsWith(".json"))
      .sort()
      .reverse();
    if (wfFiles[0]) {
      latestWorkflowBatch = JSON.parse(
        await fs.readFile(path.join(paths.workflowBatchesDir, wfFiles[0]), "utf8")
      ) as StoryboardBatch;
      const candidateCsv = wfFiles[0].replace(/\.json$/, ".csv");
      try {
        await fs.access(path.join(paths.workflowBatchesDir, candidateCsv));
        latestWorkflowCsvFile = candidateCsv;
      } catch {
        latestWorkflowCsvFile = null;
      }
    }
  } catch {
    latestWorkflowBatch = null;
  }

  let latestAdsDiagnostics: Record<string, unknown> | null = null;
  try {
    latestAdsDiagnostics = JSON.parse(
      await fs.readFile(path.join(paths.campaignsDir, "ad_diagnostics.json"), "utf8")
    ) as Record<string, unknown>;
  } catch {
    latestAdsDiagnostics = null;
  }

  const pausedDrafts: Array<Record<string, unknown>> = [];
  try {
    const draftFiles = (await fs.readdir(paths.pendingApprovalsDir))
      .filter((f) => f.endsWith(".json"))
      .sort();
    for (const df of draftFiles) {
      pausedDrafts.push(
        JSON.parse(await fs.readFile(path.join(paths.pendingApprovalsDir, df), "utf8")) as Record<
          string,
          unknown
        >
      );
    }
  } catch {
    // Optional
  }

  let routedGoalPlan: Record<string, unknown> | null = null;
  try {
    routedGoalPlan = JSON.parse(
      await fs.readFile(path.join(paths.campaignsDir, "tasks.json"), "utf8")
    ) as Record<string, unknown>;
  } catch {
    routedGoalPlan = null;
  }

  let chatKbSummary: BrandOfficeSnapshot["chatKbSummary"] = null;
  try {
    const bowtieRaw = JSON.parse(
      await fs.readFile(path.join(paths.all1ChatKbDir, "bowtie-care-sequence.json"), "utf8")
    ) as { touchpoints?: unknown[]; replenishmentCycleDays?: number | null };
    chatKbSummary = {
      touchpointCount: Array.isArray(bowtieRaw.touchpoints) ? bowtieRaw.touchpoints.length : 0,
      replenishmentCycleDays: bowtieRaw.replenishmentCycleDays ?? null
    };
  } catch {
    chatKbSummary = null;
  }

  let winningPriors: Record<string, unknown> | null = null;
  try {
    winningPriors = JSON.parse(
      await fs.readFile(path.join(paths.memoryDir, "winning-priors.json"), "utf8")
    ) as Record<string, unknown>;
  } catch {
    winningPriors = null;
  }

  let triagedInboxItems: TriagedInboxItem[] = [];
  try {
    triagedInboxItems = JSON.parse(
      await fs.readFile(path.join(paths.campaignsDir, "triage-4labels.json"), "utf8")
    ) as TriagedInboxItem[];
  } catch {
    triagedInboxItems = [];
  }

  let weeklyValueReport: WeeklyValueReport | null = null;
  try {
    weeklyValueReport = JSON.parse(
      await fs.readFile(path.join(paths.campaignsDir, "weekly-value-report.json"), "utf8")
    ) as WeeklyValueReport;
  } catch {
    weeklyValueReport = null;
  }

  const [latestWebDraft, draftQueue, trustLadder, autonomyState, memoryQueue, connectionsSummary] =
    await Promise.all([
      readLatestWebDraft(paths.brandRoot),
      readBrandDraftQueue(paths.brandRoot),
      readTrustLadder(paths.brandRoot),
      readBrandAutonomy(paths.brandRoot),
      listMemoryReviewQueue({ rootDir, brandSlug }),
      getMaskedConnectionsView(rootDir, brandSlug)
    ]);

  return {
    brandContext,
    manifest,
    ssotFiles,
    historySnapshotCount,
    brainLint,
    ownerInbox,
    latestWorkflowBatch,
    latestWorkflowCsvFile,
    latestAdsDiagnostics,
    pausedDrafts,
    routedGoalPlan,
    chatKbSummary,
    winningPriors,
    latestWebDraft,
    draftQueue,
    trustLadder,
    autonomy: autonomyState.autonomy,
    autonomyConfigured: autonomyState.exists,
    triagedInboxItems,
    weeklyValueReport,
    memoryQueue,
    connectionsSummary
  };
}

export async function updateBrandSsotFileSafely(
  rootDir: string,
  brandSlug: string,
  fileName: string,
  newContent: string
): Promise<{ backupPath: string; brainLint: BrainLintReport }> {
  if (!/^[a-zA-Z0-9._-]+\.md$/.test(fileName) || fileName.includes("..")) {
    throw new BrandIsolationError(`Invalid SSOT file name: "${fileName}".`);
  }
  const { brandRoot, ssotDir } = getBrandPaths(rootDir, brandSlug);
  const targetPath = path.join(ssotDir, fileName);

  // Snapshot previous file before overwriting
  const backupPath = await snapshotSsotFile(brandRoot, `ssot/${fileName}`, "web-office-edit");
  await fs.writeFile(targetPath, newContent, "utf8");
  const brainLint = await runBrainLint(brandRoot);
  return { backupPath, brainLint };
}
