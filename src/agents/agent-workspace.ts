import fs from "node:fs/promises";
import path from "node:path";
import {
  MAX_AGENT_LESSONS_IN_PROMPT,
  isTextBlockedByRevokedMemory,
  recordRevokedMemoryEntry
} from "../brain/memory/index.js";

export type SpecialistAgentId =
  | "cao"
  | "agent_01_brand_architect"
  | "agent_02_competitor_spy"
  | "agent_03_content_matrix"
  | "agent_04_workflow_packager"
  | "agent_05_browser_publisher"
  | "agent_06_ads_performance"
  | "agent_07_chat_closer"
  | "agent_08_care_bowtie";

export interface AgentIntakeQuestion {
  id: string;
  question: string;
  options: string[];
  defaultAnswer: string;
}

export interface AgentDefinitionSpec {
  agentId: SpecialistAgentId;
  shortTitle: string;
  roleMission: string;
  singleResponsibility: string;
  defaultSchedule: {
    enabled: boolean;
    mode: "DAILY_CLOCK" | "INTERVAL_MINUTES" | "MANUAL_ONLY";
    dailyTimeHHMM?: string;
    intervalMinutes?: number;
    catchUpOnBoot: boolean;
  };
  connectedAccountKind: string;
  allowedActions: string[];
  hardRules: string[];
  intakeQuestions: AgentIntakeQuestion[];
  defaultPlaybookSections: string[];
}

export interface PlaybookDiffProposal {
  proposalId: string;
  agentId: SpecialistAgentId;
  feedbackText: string;
  proposedRuleLine: string;
  beforeMarkdown: string;
  afterMarkdown: string;
  status: "PENDING_OWNER_APPROVAL" | "ACCEPTED" | "REJECTED";
  createdAt: string;
  resolvedAt: string | null;
}

export type AgentDataMode = "REAL" | "DEMO";

export type AgentRunStatus = "SUCCESS" | "NO_INPUT" | "FETCHED_NOT_ANALYZED" | "ERROR";

export interface AgentScheduleState {
  agentId: SpecialistAgentId;
  enabled: boolean;
  mode: "DAILY_CLOCK" | "INTERVAL_MINUTES" | "MANUAL_ONLY";
  dailyTimeHHMM: string;
  intervalMinutes: number;
  catchUpOnBoot: boolean;
  lastRunAt: string | null;
  lastRunStatus: "IDLE" | "RUNNING" | AgentRunStatus;
  lastHeartbeatAt: string | null;
  nextRunAt: string | null;
}

export interface AgentRunLogEntry {
  runId: string;
  agentId: SpecialistAgentId;
  dataMode: AgentDataMode;
  trigger: "MANUAL" | "SCHEDULED" | "CATCH_UP_ON_BOOT";
  startedAt: string;
  finishedAt: string;
  status: AgentRunStatus;
  stepsCompleted: string[];
  summary: string;
  outputFile?: string;
}

export interface AgentWorkspaceSnapshot {
  spec: AgentDefinitionSpec;
  playbookMarkdown: string;
  playbookHistoryCount: number;
  pendingProposals: PlaybookDiffProposal[];
  intakeAnswers: Record<string, string>;
  schedule: AgentScheduleState;
  recentRuns: AgentRunLogEntry[];
  dedupeTrackerRows: Array<Record<string, string>>;
  latestOutputMarkdown: string;
  latestOutputDataMode: AgentDataMode | null;
}

export const AGENT_REGISTRY_SPECS: Record<SpecialistAgentId, AgentDefinitionSpec> = {
  cao: {
    agentId: "cao",
    shortTitle: "CAO · Tổng Quản Điều Phối & Thang Tin Cậy",
    roleMission: "Giám sát kỷ luật Draft-First, Thang tin cậy (Trust Ladder) và kiểm định bàn giao Self-Test.",
    singleResponsibility: "Điều phối mục tiêu, gác cổng 4 Lằn Ranh Đỏ và chạy bài kiểm tra bẫy Self-Test.",
    defaultSchedule: {
      enabled: false,
      mode: "MANUAL_ONLY",
      catchUpOnBoot: false
    },
    connectedAccountKind: "9Router + Owner Inbox + Telegram",
    allowedActions: ["compile_goal_contract", "run_selftest", "audit_trust_ladder"],
    hardRules: [
      "Không bao giờ tự làm thay việc chuyên môn của từng Agent.",
      "Mặc định khóa chế độ Draft-First cho đến khi đủ ngưỡng Thang tin cậy."
    ],
    intakeQuestions: [
      {
        id: "reporting_cadence",
        question: "Bạn muốn nhận báo cáo tổng hợp vào khung giờ nào?",
        options: ["Chiều Thứ Sáu 17:00 (Khuyến nghị)", "Mỗi sáng 08:00", "Chỉ khi có cảnh báo đỏ"],
        defaultAnswer: "Chiều Thứ Sáu 17:00 (Khuyến nghị)"
      }
    ],
    defaultPlaybookSections: [
      "Kiểm tra sức khỏe 5 file SSOT trước mọi chiến dịch.",
      "Chỉ đề xuất mở tự động đăng khi đạt đủ 10 bản nháp liên tiếp được duyệt không sửa."
    ]
  },

  agent_01_brand_architect: {
    agentId: "agent_01_brand_architect",
    shortTitle: "01 · Kiến Trúc Giọng Văn Thật & Tủ SSOT",
    roleMission: "Đúc kết Hồ sơ giọng văn thật (voice-profile.md) từ bài viết/tin nhắn cũ của chủ shop và canh gác bảng giá SSOT.",
    singleResponsibility: "Biên dịch mẫu bài thật trong memory/gold-samples/ thành voice-profile.md và rà lệch giá Brain Lint.",
    defaultSchedule: {
      enabled: false,
      mode: "MANUAL_ONLY",
      catchUpOnBoot: false
    },
    connectedAccountKind: "Kho SSOT & memory/gold-samples/",
    allowedActions: ["sync_voice_profile", "run_brain_lint"],
    hardRules: [
      "Không bao giờ tự ý sửa giá bán trong ssot/02-products-pricing-margins.md.",
      "Chỉ trích xuất nhịp câu và xưng hô từ các mẫu thật do chủ cung cấp."
    ],
    intakeQuestions: [
      {
        id: "pronoun_style",
        question: "Cách xưng hô chuẩn của thương hiệu với khách hàng là gì?",
        options: ["Bên mình - Anh/Chị (Khuyến nghị)", "Em - Anh/Chị", "Mình - Bạn", "Shop - Khách"],
        defaultAnswer: "Bên mình - Anh/Chị (Khuyến nghị)"
      }
    ],
    defaultPlaybookSections: [
      "Đọc toàn bộ mẫu trong memory/gold-samples/ để giữ độ dài câu và từ xưng hô đồng nhất.",
      "Cảnh báo ngay nếu phát hiện 2 mức giá lệch nhau cho cùng 1 mã SKU."
    ]
  },

  agent_02_competitor_spy: {
    agentId: "agent_02_competitor_spy",
    shortTitle: "02 · Soi Đối Thủ & Tìm Khách Tiềm Năng (7:00 Sáng)",
    roleMission: "Mỗi sáng 07:00 quét các trang đối thủ / khách hàng tiềm năng mới, đối chiếu tracker.csv chống trùng lặp và lập bản nháp phản đòn.",
    singleResponsibility: "Tìm khách hàng tiềm năng / phân tích điểm yếu đối thủ kèm bảng chống trùng Step-0 Dedupe.",
    defaultSchedule: {
      enabled: false,
      mode: "DAILY_CLOCK",
      dailyTimeHHMM: "07:00",
      catchUpOnBoot: true
    },
    connectedAccountKind: "Lightpanda Web Fetch + Bảng tracker.csv",
    allowedActions: ["check_dedupe_tracker", "audit_external_page", "create_draft_outreach"],
    hardRules: [
      "STEP 0 BẮT BUỘC: Đọc file tracker.csv trước khi quét; tuyệt đối không quét trùng hay soạn lại cho đơn vị đã có trong bảng.",
      "Chỉ lưu bản nháp phân tích & thư đề xuất (Drafts Only), không bao giờ tự động gửi thư ra ngoài."
    ],
    intakeQuestions: [
      {
        id: "watch_focus",
        question: "Mỗi sáng bạn muốn Agent này tập trung soi nhóm nào?",
        options: [
          "Đối thủ cùng ngành & điểm yếu trang đích (Khuyến nghị)",
          "Khách hàng B2B / đại lý tiềm năng",
          "Cả đối thủ lẫn đại lý mới"
        ],
        defaultAnswer: "Đối thủ cùng ngành & điểm yếu trang đích (Khuyến nghị)"
      },
      {
        id: "batch_size",
        question: "Số lượng mục tiêu tối đa mỗi lần quét buổi sáng?",
        options: ["3 mục tiêu kỹ lưỡng (Khuyến nghị)", "5 mục tiêu", "10 mục tiêu"],
        defaultAnswer: "3 mục tiêu kỹ lưỡng (Khuyến nghị)"
      }
    ],
    defaultPlaybookSections: [
      "Bước 0 (Dedupe): Kiểm tra cột URL/Tên trong tracker.csv để bỏ qua mọi mục tiêu đã xử lý.",
      "Bước 1: Đọc nội dung trang mục tiêu, chỉ ra 2–3 điểm yếu cụ thể (thiếu giá minh bạch, thiếu cam kết đổi trả, CTA yếu).",
      "Bước 2: Ghi dòng mới vào tracker.csv và tạo góc nội dung phản biện nháp."
    ]
  },

  agent_03_content_matrix: {
    agentId: "agent_03_content_matrix",
    shortTitle: "03 · Chuyên Gia Nhân Bản Nội Dung Cả Tuần (Content Strategist)",
    roleMission: "Biến 1 video/livestream/chủ đề của chủ shop thành trọn gói nội dung cả tuần (Reels + Fanpage + Zalo OA + Ảnh 3:4 + Cờ Fact-Check).",
    singleResponsibility: "Bóc tách 1 nguồn đầu vào thành gói đa kênh chuẩn giọng thật và đẩy vào Hàng chờ duyệt nháp.",
    defaultSchedule: {
      enabled: false,
      mode: "DAILY_CLOCK",
      dailyTimeHHMM: "08:30",
      catchUpOnBoot: true
    },
    connectedAccountKind: "9Router + SSOT + Voice Profile + Hàng Chờ Bản Nháp",
    allowedActions: ["repurpose_source_to_weekly_pack", "enqueue_campaign_draft"],
    hardRules: [
      "Chỉ tạo Bản nháp trong Hàng chờ duyệt (Draft-First); không tự đăng trực tiếp.",
      "Mọi con số giá cả hoặc cam kết chưa có trong SSOT bắt buộc phải gắn cờ [FACT-CHECK] trước khi đăng.",
      "Áp dụng đúng xưng hô trong voice-profile.md và cấm tuyệt đối từ cấm Nghị định 38."
    ],
    intakeQuestions: [
      {
        id: "output_scope",
        question: "Mỗi lần nhận 1 video/chủ đề, bạn muốn xuất gói cỡ nào?",
        options: [
          "Trọn gói (3 Reels + 1 bài Fanpage + 1 tin Zalo OA + FAQ bình luận) (Khuyến nghị)",
          "Tinh gọn (1 Reels 5-Hook + 1 bài Fanpage)",
          "Tối đa (5 Reels + 3 bài Fanpage + 1 tin Zalo OA)"
        ],
        defaultAnswer: "Trọn gói (3 Reels + 1 bài Fanpage + 1 tin Zalo OA + FAQ bình luận) (Khuyến nghị)"
      },
      {
        id: "clip_mode",
        question: "Với kịch bản Reels, bạn muốn cắt từ video gốc hay viết kịch bản quay mới?",
        options: [
          "Kết hợp: gợi ý mốc thời gian cắt clip + 1 kịch bản quay mới (Khuyến nghị)",
          "Chỉ viết kịch bản quay mới",
          "Chỉ cắt từ lời thoại video gốc"
        ],
        defaultAnswer: "Kết hợp: gợi ý mốc thời gian cắt clip + 1 kịch bản quay mới (Khuyến nghị)"
      }
    ],
    defaultPlaybookSections: [
      "Rút trích Ý chính & Câu trích dẫn đắt giá nhất từ video/livestream hoặc đề bài.",
      "Sinh kịch bản Reels (kèm Hook 3s đầu, chữ trên màn hình <= 4 từ), bài đăng Fanpage, tin nhắn Zalo OA và câu trả lời bình luận đầu.",
      "Chạy Reviewer độc lập chấm điểm chéo và liệt kê rõ mục Fact-Check trước khi đưa vào Hàng chờ duyệt."
    ]
  },

  agent_04_workflow_packager: {
    agentId: "agent_04_workflow_packager",
    shortTitle: "04 · Đạo Diễn Studio 9:16 & Ảnh Cuộn 3:4",
    roleMission: "Đóng gói file CSV 5-Hook sang ALL1 WorkFlow, dựng Motion HTML 9:16 và xoay vòng 8 khuôn ảnh cuộn 3:4 không trùng Look Ledger.",
    singleResponsibility: "Sản xuất gói kỹ thuật hình ảnh/chuyển động 9:16 & 3:4 bám màu thương hiệu.",
    defaultSchedule: {
      enabled: false,
      mode: "MANUAL_ONLY",
      catchUpOnBoot: false
    },
    connectedAccountKind: "ALL1 WorkFlow CSV + Look Ledger",
    allowedActions: ["export_workflow_csv", "generate_motion_9x16", "propose_carousel_3x4"],
    hardRules: [
      "Giữ vùng an toàn Safe-Zone 9:16 (trên 150px, dưới 320px, phải 120px).",
      "Kiểm tra memory/look-ledger.json để không lặp lại cùng 1 khuôn bố cục liên tiếp."
    ],
    intakeQuestions: [
      {
        id: "visual_density",
        question: "Phong cách bố cục hình ảnh bạn ưu tiên là gì?",
        options: ["Tối giản cao cấp nhiều khoảng thở (Khuyến nghị)", "Báo chí thông tin chi tiết", "Tương phản mạnh bắt mắt"],
        defaultAnswer: "Tối giản cao cấp nhiều khoảng thở (Khuyến nghị)"
      }
    ],
    defaultPlaybookSections: [
      "Luôn xuất kèm UTF-8 BOM cho file CSV để mở tiếng Việt trên Excel không lỗi font.",
      "Đề xuất 3 hướng mỹ thuật khác nhau trước khi chốt ghi vào Look Ledger."
    ]
  },

  agent_05_browser_publisher: {
    agentId: "agent_05_browser_publisher",
    shortTitle: "05 · Xuất Bản Trình Duyệt Thật (All1 Browser — 0% API)",
    roleMission: "Chỉ chạy trên máy tính văn phòng có All1 Browser để gõ đăng các bản nháp đã được Chủ bấm Duyệt (APPROVED).",
    singleResponsibility: "Thao tác trực tiếp trên cửa sổ Chrome đã khóa riêng cho Brand để đăng bài + bình luận đầu.",
    defaultSchedule: {
      enabled: false,
      mode: "INTERVAL_MINUTES",
      intervalMinutes: 60,
      catchUpOnBoot: false
    },
    connectedAccountKind: "All1 Browser Chrome Thật (Khóa riêng browserProfileId)",
    allowedActions: ["publish_approved_draft_on_chrome"],
    hardRules: [
      "TUYỆT ĐỐI KHÔNG dùng Graph API để đăng bài (chống cờ bot / bóp tương tác).",
      "Chỉ đăng bản nháp có status = APPROVED (hoặc đủ Thang tin cậy) và khớp đúng mã băm contentHash.",
      "Khóa cứng đúng browserProfileId của Brand này; dừng tức thì nếu gặp Checkpoint/CAPTCHA."
    ],
    intakeQuestions: [
      {
        id: "comment_delay",
        question: "Cách thả bình luận đầu tiên (First-Comment) sau khi đăng bài?",
        options: ["Thả ngay câu trả lời FAQ & chính sách đổi trả (Khuyến nghị)", "Chỉ đăng bài chính, không thả bình luận đầu"],
        defaultAnswer: "Thả ngay câu trả lời FAQ & chính sách đổi trả (Khuyến nghị)"
      }
    ],
    defaultPlaybookSections: [
      "Kiểm tra khóa chống đăng đúp (acquireDraftPublishLock) và xác nhận đúng Profile Chrome của Brand.",
      "Tải ảnh/video qua dataBase64, gõ bài tự nhiên và lưu đường dẫn bài đăng thật về hồ sơ."
    ]
  },

  agent_06_ads_performance: {
    agentId: "agent_06_ads_performance",
    shortTitle: "06 · Bác Sĩ Ads & Báo Cáo Giá Trị Tuần (4 Giờ/Lần)",
    roleMission: "Khám báo cáo quảng cáo theo trần cắt lỗ TCPL, tạo nháp chiến dịch PAUSED và tổng hợp Báo cáo Giá trị Tuần gửi Chủ doanh nghiệp.",
    singleResponsibility: "Kiểm toán chi phí quảng cáo sạch nguồn dữ liệu + xuất báo cáo ROI tiết kiệm hàng tuần.",
    defaultSchedule: {
      enabled: false,
      mode: "INTERVAL_MINUTES",
      intervalMinutes: 240,
      catchUpOnBoot: true
    },
    connectedAccountKind: "Meta Ads CSV / Read-Only Insights + Telegram Digest",
    allowedActions: ["diagnose_ads_clean_origin", "build_paused_draft", "compile_weekly_value_report"],
    hardRules: [
      "Mọi bản nháp chiến dịch quảng cáo mới bắt buộc khóa cứng status = PAUSED.",
      "Không bao giờ nạp dữ liệu DEMO hoặc số ước lượng (ESTIMATED) vào bộ nhớ winning-priors.json.",
      "Khử trùng lặp cảnh báo trong ngày để không làm phiền Chủ doanh nghiệp nhiều lần cùng 1 mã quảng cáo."
    ],
    intakeQuestions: [
      {
        id: "scale_aggression",
        question: "Khi gặp mẫu quảng cáo thắng chuẩn Tốt nghiệp, mức đề xuất nhân ngân sách nháp là?",
        options: ["An toàn +20% mỗi 5 ngày (Khuyến nghị)", "Thận trọng +10%", "Tăng tốc +30%"],
        defaultAnswer: "An toàn +20% mỗi 5 ngày (Khuyến nghị)"
      }
    ],
    defaultPlaybookSections: [
      "Phân biệt rõ nguồn dữ liệu (CSV_IMPORT, REAL_API, DEMO, ESTIMATED) trước khi ghi nhận bài học.",
      "Mỗi chiều Thứ Sáu tổng hợp số giờ làm việc tiết kiệm, tỷ lệ duyệt nháp thẳng và số tiền quảng cáo lỗ đã chặn kịp."
    ]
  },

  agent_07_chat_closer: {
    agentId: "agent_07_chat_closer",
    shortTitle: "07 · Trợ Lý Phân Loại Hộp Thư 4 Nhãn (8:00 Sáng)",
    roleMission: "Phân loại toàn bộ bình luận / tin nhắn / email mới vào đúng 4 nhãn chuẩn video: Cần Chủ Quyết, Đã Soạn Nháp, Đọc Sau, Bỏ Qua.",
    singleResponsibility: "Lọc hộp thư buổi sáng có chống trùng lặp và soạn nháp câu trả lời theo đúng giọng chủ.",
    defaultSchedule: {
      enabled: false,
      mode: "DAILY_CLOCK",
      dailyTimeHHMM: "08:00",
      catchUpOnBoot: true
    },
    connectedAccountKind: "Bình Luận Fanpage / Hộp Thư ALL1 Chat / Email",
    allowedActions: ["triage_4_labels", "create_reply_draft"],
    hardRules: [
      "CHỈ GẮN NHÃN VÀ TẠO BẢN NHÁP — Tuyệt đối không tự gửi tin nhắn chốt giá hay xóa/lưu trữ hộp thư của khách.",
      "Bỏ qua mọi hội thoại đã gắn nhãn trước đó (Step-0 Dedupe) trừ khi khách vừa nhắn thêm câu mới."
    ],
    intakeQuestions: [
      {
        id: "priority_escalation",
        question: "Loại tin nhắn nào phải đưa thẳng lên nhóm 1 (Cần Chủ Quyết)?",
        options: [
          "Hỏi giá sỉ/đại lý, khiếu nại/hoàn tiền, hợp tác truyền thông (Khuyến nghị)",
          "Mọi khách hàng để lại số điện thoại",
          "Chỉ các ca khiếu nại hoặc đòi hoàn tiền"
        ],
        defaultAnswer: "Hỏi giá sỉ/đại lý, khiếu nại/hoàn tiền, hợp tác truyền thông (Khuyến nghị)"
      }
    ],
    defaultPlaybookSections: [
      "Phân loại mọi tin mới vào đúng 4 nhóm: 1-NEEDS_OWNER (Cần Chủ Quyết), 2-DRAFT_READY (Đã Soạn Nháp), 3-READ_LATER (Đọc Sau), 4-IGNORE (Quảng cáo/Spam).",
      "Soạn sẵn câu trả lời nháp bám sát bảng giá cứng pricing-skus.json và giọng văn voice-profile.md."
    ]
  },

  agent_08_care_bowtie: {
    agentId: "agent_08_care_bowtie",
    shortTitle: "08 · Nhân Viên Trực CSKH 24/7 (Quét 15 Phút/Lần)",
    roleMission: "Trực giải đáp câu hỏi khách hàng mỗi 15 phút từ kho SSOT; gặp hoàn tiền, khách giận hoặc thông tin ngoài SSOT lập tức gắn cờ NEEDS_HUMAN kèm câu giữ khách tạm.",
    singleResponsibility: "Soạn phản hồi CSKH nhanh chuẩn SSOT 0% bịa đặt + bàn giao người thật an toàn.",
    defaultSchedule: {
      enabled: false,
      mode: "INTERVAL_MINUTES",
      intervalMinutes: 15,
      catchUpOnBoot: true
    },
    connectedAccountKind: "ALL1 Chat (Messenger 24h / Zalo OA 48h) + Owner Inbox",
    allowedActions: ["answer_from_ssot_only", "flag_needs_human_with_holding_reply"],
    hardRules: [
      "Chỉ sử dụng thông tin có thật trong 5 file SSOT & all1-chat-kb; cấm đoán mò chính sách chưa kiểm chứng.",
      "Gặp yêu cầu hoàn tiền, đổi trả phức tạp hoặc khách đang bức xúc: BẮT BUỘC gắn nhãn NEEDS_HUMAN, soạn 1 câu xin phép chuyển quản lý giữ khách dịu lại và báo Owner Inbox."
    ],
    intakeQuestions: [
      {
        id: "response_mode",
        question: "Chế độ phản hồi CSKH 24/7 bạn muốn áp dụng?",
        options: [
          "Chỉ tạo bản nháp phản hồi & gắn cờ NEEDS_HUMAN cho ca khó (Khuyến nghị an toàn)",
          "Tự trả lời câu hỏi giờ mở cửa/bảng giá chuẩn, tạo nháp cho các câu còn lại"
        ],
        defaultAnswer: "Chỉ tạo bản nháp phản hồi & gắn cờ NEEDS_HUMAN cho ca khó (Khuyến nghị an toàn)"
      }
    ],
    defaultPlaybookSections: [
      "Đối chiếu câu hỏi với pricing-skus.json và 05-approved-faq-and-proof.md.",
      "Nếu độ tin cậy < 100% hoặc khách nhắc 'hoàn tiền / lừa đảo / dị ứng / gặp quản lý': gắn nhãn NEEDS_HUMAN kèm lời nhắn tạm lịch sự."
    ]
  }
};

// In-process per-agent execution mutex locks (P1-6: prevents overlapping runs!)
const activeAgentLocks = new Set<string>();

export function acquireInProcessAgentLock(brandSlug: string, agentId: SpecialistAgentId): boolean {
  const key = `${brandSlug}::${agentId}`;
  if (activeAgentLocks.has(key)) return false;
  activeAgentLocks.add(key);
  return true;
}

export function releaseInProcessAgentLock(brandSlug: string, agentId: SpecialistAgentId): void {
  activeAgentLocks.delete(`${brandSlug}::${agentId}`);
}

export function getAgentWorkspacePaths(brandRoot: string, agentId: SpecialistAgentId) {
  const agentDir = path.join(brandRoot, "agents", agentId);
  const demoOutputsDir = path.join(agentDir, "outputs", "demo");
  return {
    agentDir,
    playbookPath: path.join(agentDir, "playbook.md"),
    playbookHistoryDir: path.join(agentDir, ".history"),
    proposalsPath: path.join(agentDir, "playbook-proposals.json"),
    intakePath: path.join(agentDir, "intake-answers.json"),
    schedulePath: path.join(agentDir, "schedule.json"),
    runsLogPath: path.join(agentDir, "runs.jsonl"),
    trackerCsvPath: path.join(agentDir, "tracker.csv"),
    legacyDemoTrackerCsvPath: path.join(agentDir, "tracker.legacy-demo.csv"),
    seenIdsPath: path.join(agentDir, "seen-ids.json"),
    latestOutputPath: path.join(agentDir, "latest-output.md"),
    demoOutputsDir,
    demoLatestOutputPath: path.join(demoOutputsDir, "latest-demo.md"),
    demoSeenIdsPath: path.join(demoOutputsDir, "demo-seen-ids.json")
  };
}

const TRACKER_CSV_HEADER =
  "\uFEFFNgày ghi nhận,Mã định danh / URL,Phân loại,Tóm tắt phát hiện,Trạng thái nháp\n";

export function isLegacyDemoTrackerKey(rawKey: string): boolean {
  const k = rawKey.trim().toLowerCase();
  if (!k) return false;
  return (
    k === "default-inquiry-price" ||
    k === "default-refund-case" ||
    k === "default-spam-pitch" ||
    k.startsWith("doi-thu-cung-nganh-") ||
    k.startsWith("nha-khoa-mau-")
  );
}

function parseCsvColumns(line: string): string[] {
  return line
    .split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/)
    .map((c) => c.replace(/^"|"$/g, "").replace(/""/g, '"'));
}

async function migrateLegacyDemoTrackerRows(
  paths: ReturnType<typeof getAgentWorkspacePaths>
): Promise<void> {
  let rawCsv = "";
  try {
    rawCsv = await fs.readFile(paths.trackerCsvPath, "utf8");
  } catch {
    return;
  }

  const normalized = rawCsv.replace(/^\uFEFF/, "");
  const lines = normalized.split(/\r?\n/).filter((ln) => ln.trim().length > 0);
  if (lines.length <= 1) {
    return;
  }

  const headerLine = lines[0]!;
  const dataLines = lines.slice(1);
  const cleanLines: string[] = [];
  const legacyLines: string[] = [];
  const migratedNormKeys = new Set<string>();

  for (const ln of dataLines) {
    const cols = parseCsvColumns(ln);
    const rowKey = cols[1] ?? "";
    if (isLegacyDemoTrackerKey(rowKey)) {
      legacyLines.push(ln);
      migratedNormKeys.add(rowKey.trim().toLowerCase());
    } else {
      cleanLines.push(ln);
    }
  }

  // Only touch files on disk when legacy demo rows actually exist!
  if (legacyLines.length === 0) {
    return;
  }

  let existingLegacyContent = "";
  try {
    existingLegacyContent = await fs.readFile(paths.legacyDemoTrackerCsvPath, "utf8");
  } catch {
    existingLegacyContent = "";
  }

  const nextLegacyContent = existingLegacyContent.trim()
    ? `${existingLegacyContent.trimEnd()}\n${legacyLines.join("\n")}\n`
    : `\uFEFF${headerLine}\n${legacyLines.join("\n")}\n`;
  await fs.writeFile(paths.legacyDemoTrackerCsvPath, nextLegacyContent, "utf8");

  const nextCleanContent =
    cleanLines.length > 0
      ? `\uFEFF${headerLine}\n${cleanLines.join("\n")}\n`
      : `\uFEFF${headerLine}\n`;
  await fs.writeFile(paths.trackerCsvPath, nextCleanContent, "utf8");

  // Also purge migrated legacy demo keys from seen-ids.json so real runs aren't poisoned
  try {
    const seen = JSON.parse(await fs.readFile(paths.seenIdsPath, "utf8")) as string[];
    const filteredSeen = seen.filter(
      (k) => !migratedNormKeys.has(k.trim().toLowerCase()) && !isLegacyDemoTrackerKey(k)
    );
    if (filteredSeen.length !== seen.length) {
      await fs.writeFile(paths.seenIdsPath, JSON.stringify(filteredSeen, null, 2) + "\n", "utf8");
    }
  } catch {
    // No seen-ids.json yet
  }
}

function buildDefaultPlaybookMarkdown(
  spec: AgentDefinitionSpec,
  intakeAnswers: Record<string, string>
): string {
  const answerLines = spec.intakeQuestions.map(
    (q) => `- **${q.question}** → ${intakeAnswers[q.id] ?? q.defaultAnswer}`
  );
  return [
    `# Playbook Vận Hành — ${spec.shortTitle}`,
    "",
    `## 1. Sứ mệnh chuyên trách (1 Agent = 1 Việc)`,
    `${spec.roleMission}`,
    "",
    `## 2. Thiết lập chuẩn từ Chủ doanh nghiệp`,
    ...(answerLines.length > 0 ? answerLines : ["- Áp dụng cấu hình chuẩn mặc định."]),
    "",
    `## 3. Quy trình thực thi từng bước`,
    ...spec.defaultPlaybookSections.map((s, idx) => `${idx + 1}. ${s}`),
    "",
    `## 4. Luật cứng bất biến (HARD RULES)`,
    ...spec.hardRules.map((r) => `- ${r}`),
    "",
    `## 5. Quy tắc rút kinh nghiệm từ góp ý của Chủ doanh nghiệp`,
    `*(Mọi góp ý được Chủ bấm Chấp nhận sẽ tự động ghi bổ sung vào mục Bài học bên dưới và sao lưu bản cũ vào .history/)*`,
    "",
    `## Bài học`
  ].join("\n");
}

function appendLessonWithCap12(markdown: string, newBulletLine: string): string {
  const lines = markdown.trimEnd().split(/\r?\n/);
  const headerIdx = lines.findIndex((ln) => /^##\s+Bài học\s*$/i.test(ln.trim()));
  if (headerIdx < 0) {
    return `${lines.join("\n").trimEnd()}\n\n## Bài học\n${newBulletLine}\n`;
  }

  let endIdx = lines.length;
  for (let i = headerIdx + 1; i < lines.length; i++) {
    if (/^##\s+/.test(lines[i]!.trim())) {
      endIdx = i;
      break;
    }
  }

  const before = lines.slice(0, headerIdx + 1);
  const sectionLines = lines.slice(headerIdx + 1, endIdx);
  const after = lines.slice(endIdx);

  const existingBullets = sectionLines.filter((ln) => {
    const t = ln.trim();
    return t.startsWith("- ") || t.startsWith("* ");
  });
  if (!existingBullets.includes(newBulletLine)) {
    existingBullets.push(newBulletLine);
  }
  const cappedBullets = existingBullets.slice(-MAX_AGENT_LESSONS_IN_PROMPT);

  const rebuilt = [...before, ...cappedBullets, ...(after.length > 0 ? ["", ...after] : [])];
  return `${rebuilt.join("\n").trimEnd()}\n`;
}

export function computeNextRunIso(
  sched: Pick<AgentScheduleState, "enabled" | "mode" | "dailyTimeHHMM" | "intervalMinutes">,
  fromDate = new Date()
): string | null {
  if (!sched.enabled || sched.mode === "MANUAL_ONLY") return null;
  if (sched.mode === "INTERVAL_MINUTES") {
    const mins = Math.max(5, sched.intervalMinutes || 60);
    return new Date(fromDate.getTime() + mins * 60_000).toISOString();
  }
  const [hhStr, mmStr] = (sched.dailyTimeHHMM || "08:00").split(":");
  const hh = Math.min(23, Math.max(0, Number(hhStr ?? 8)));
  const mm = Math.min(59, Math.max(0, Number(mmStr ?? 0)));
  const candidate = new Date(fromDate);
  candidate.setHours(hh, mm, 0, 0);
  if (candidate.getTime() <= fromDate.getTime()) {
    candidate.setDate(candidate.getDate() + 1);
  }
  return candidate.toISOString();
}

export async function ensureAgentWorkspaceInitialized(
  brandRoot: string,
  agentId: SpecialistAgentId
): Promise<ReturnType<typeof getAgentWorkspacePaths>> {
  const spec = AGENT_REGISTRY_SPECS[agentId];
  if (!spec) {
    throw new Error(`Unknown SpecialistAgentId: ${agentId}`);
  }
  const paths = getAgentWorkspacePaths(brandRoot, agentId);
  await fs.mkdir(paths.playbookHistoryDir, { recursive: true });

  let intakeAnswers: Record<string, string> = {};
  for (const q of spec.intakeQuestions) {
    intakeAnswers[q.id] = q.defaultAnswer;
  }
  try {
    intakeAnswers = {
      ...intakeAnswers,
      ...(JSON.parse(await fs.readFile(paths.intakePath, "utf8")) as Record<string, string>)
    };
  } catch {
    await fs.writeFile(paths.intakePath, JSON.stringify(intakeAnswers, null, 2) + "\n", "utf8");
  }

  try {
    await fs.access(paths.playbookPath);
  } catch {
    const md = buildDefaultPlaybookMarkdown(spec, intakeAnswers);
    await fs.writeFile(paths.playbookPath, md + "\n", "utf8");
  }

  try {
    await fs.access(paths.schedulePath);
  } catch {
    const initSched: AgentScheduleState = {
      agentId,
      enabled: spec.defaultSchedule.enabled,
      mode: spec.defaultSchedule.mode,
      dailyTimeHHMM: spec.defaultSchedule.dailyTimeHHMM ?? "08:00",
      intervalMinutes: spec.defaultSchedule.intervalMinutes ?? 60,
      catchUpOnBoot: spec.defaultSchedule.catchUpOnBoot,
      lastRunAt: null,
      lastRunStatus: "IDLE",
      lastHeartbeatAt: null,
      nextRunAt: null
    };
    initSched.nextRunAt = computeNextRunIso(initSched);
    await fs.writeFile(paths.schedulePath, JSON.stringify(initSched, null, 2) + "\n", "utf8");
  }

  try {
    await fs.access(paths.trackerCsvPath);
    await migrateLegacyDemoTrackerRows(paths);
  } catch {
    await fs.writeFile(paths.trackerCsvPath, TRACKER_CSV_HEADER, "utf8");
  }

  return paths;
}

export async function saveAgentIntakeAnswers(
  brandRoot: string,
  agentId: SpecialistAgentId,
  answers: Record<string, string>
): Promise<AgentWorkspaceSnapshot> {
  const spec = AGENT_REGISTRY_SPECS[agentId];
  const paths = await ensureAgentWorkspaceInitialized(brandRoot, agentId);
  const current = JSON.parse(await fs.readFile(paths.intakePath, "utf8")) as Record<string, string>;
  const merged = { ...current, ...answers };
  await fs.writeFile(paths.intakePath, JSON.stringify(merged, null, 2) + "\n", "utf8");

  // Backup existing playbook into .history/ before regenerating header settings
  const oldPlaybook = await fs.readFile(paths.playbookPath, "utf8");
  await fs.writeFile(
    path.join(paths.playbookHistoryDir, `${Date.now()}-intake-update.md`),
    oldPlaybook,
    "utf8"
  );
  const customRulesIdx = oldPlaybook.indexOf("## 5. Quy tắc rút kinh nghiệm");
  const customTail = customRulesIdx >= 0 ? oldPlaybook.slice(customRulesIdx) : "";
  const freshBase = buildDefaultPlaybookMarkdown(spec, merged);
  const nextPlaybook = customTail
    ? freshBase.slice(0, freshBase.indexOf("## 5. Quy tắc rút kinh nghiệm")) + customTail
    : freshBase;
  await fs.writeFile(paths.playbookPath, nextPlaybook.trim() + "\n", "utf8");

  return readAgentWorkspaceSnapshot(brandRoot, agentId);
}

/**
 * Safe Self-Improving Playbook (Claude Review Refinement):
 * Feedback in chat creates a Playbook Diff Proposal (before vs after) instead of overwriting silently!
 * Applying the proposal requires explicit Owner acceptance and snapshots old playbook into .history/.
 */
export async function proposeAgentPlaybookUpdate(
  brandRoot: string,
  agentId: SpecialistAgentId,
  feedbackText: string
): Promise<PlaybookDiffProposal> {
  const paths = await ensureAgentWorkspaceInitialized(brandRoot, agentId);
  const cleanFeedback = feedbackText.trim();
  if (!cleanFeedback) {
    throw new Error("Vui lòng nhập nội dung góp ý cho Agent.");
  }

  if (await isTextBlockedByRevokedMemory(brandRoot, cleanFeedback)) {
    throw new Error(
      "RELEARN_BLOCKED: Bài học này trùng hoặc tương tự với bài học đã bị Chủ doanh nghiệp bác bỏ trước đó (revoked: true)."
    );
  }

  const beforeMarkdown = await fs.readFile(paths.playbookPath, "utf8");
  const dateTag = new Date().toISOString().slice(0, 10);
  const proposedRuleLine = `- [${dateTag}] Quy tắc từ góp ý của Chủ: ${cleanFeedback}`;
  const afterMarkdown = appendLessonWithCap12(beforeMarkdown, proposedRuleLine);

  let proposals: PlaybookDiffProposal[] = [];
  try {
    proposals = JSON.parse(await fs.readFile(paths.proposalsPath, "utf8")) as PlaybookDiffProposal[];
  } catch {
    proposals = [];
  }

  const proposal: PlaybookDiffProposal = {
    proposalId: `pb-diff-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    agentId,
    feedbackText: cleanFeedback,
    proposedRuleLine,
    beforeMarkdown,
    afterMarkdown,
    status: "PENDING_OWNER_APPROVAL",
    createdAt: new Date().toISOString(),
    resolvedAt: null
  };
  proposals.unshift(proposal);
  await fs.writeFile(paths.proposalsPath, JSON.stringify(proposals, null, 2) + "\n", "utf8");
  return proposal;
}

export async function resolveAgentPlaybookProposal(
  brandRoot: string,
  agentId: SpecialistAgentId,
  proposalId: string,
  decision: "ACCEPT" | "REJECT"
): Promise<AgentWorkspaceSnapshot> {
  const paths = await ensureAgentWorkspaceInitialized(brandRoot, agentId);
  const proposals = JSON.parse(
    await fs.readFile(paths.proposalsPath, "utf8")
  ) as PlaybookDiffProposal[];
  const target = proposals.find((p) => p.proposalId === proposalId);
  if (!target) {
    throw new Error(`Không tìm thấy đề xuất sửa Playbook "${proposalId}".`);
  }
  if (target.status !== "PENDING_OWNER_APPROVAL") {
    return readAgentWorkspaceSnapshot(brandRoot, agentId);
  }

  if (decision === "ACCEPT") {
    const currentPlaybook = await fs.readFile(paths.playbookPath, "utf8");
    await fs.writeFile(
      path.join(paths.playbookHistoryDir, `${Date.now()}-before-${proposalId}.md`),
      currentPlaybook,
      "utf8"
    );
    const updatedPlaybook = appendLessonWithCap12(currentPlaybook, target.proposedRuleLine);
    await fs.writeFile(paths.playbookPath, updatedPlaybook, "utf8");
    target.status = "ACCEPTED";
  } else {
    target.status = "REJECTED";
    await recordRevokedMemoryEntry(brandRoot, {
      id: proposalId,
      kind: "lesson",
      title: `${agentId} lesson`,
      text: target.feedbackText,
      reason: "Chủ doanh nghiệp bác bỏ đề xuất bài học Playbook."
    });
  }

  target.resolvedAt = new Date().toISOString();
  await fs.writeFile(paths.proposalsPath, JSON.stringify(proposals, null, 2) + "\n", "utf8");
  return readAgentWorkspaceSnapshot(brandRoot, agentId);
}

export async function updateAgentSchedule(
  brandRoot: string,
  agentId: SpecialistAgentId,
  patch: Partial<Pick<AgentScheduleState, "enabled" | "mode" | "dailyTimeHHMM" | "intervalMinutes" | "catchUpOnBoot">>
): Promise<AgentScheduleState> {
  const paths = await ensureAgentWorkspaceInitialized(brandRoot, agentId);
  const current = JSON.parse(await fs.readFile(paths.schedulePath, "utf8")) as AgentScheduleState;
  const updated: AgentScheduleState = {
    ...current,
    ...(patch.enabled !== undefined ? { enabled: Boolean(patch.enabled) } : {}),
    ...(patch.mode ? { mode: patch.mode } : {}),
    ...(patch.dailyTimeHHMM ? { dailyTimeHHMM: patch.dailyTimeHHMM } : {}),
    ...(patch.intervalMinutes !== undefined
      ? { intervalMinutes: Math.max(5, Number(patch.intervalMinutes)) }
      : {}),
    ...(patch.catchUpOnBoot !== undefined ? { catchUpOnBoot: Boolean(patch.catchUpOnBoot) } : {})
  };
  updated.nextRunAt = computeNextRunIso(updated);
  await fs.writeFile(paths.schedulePath, JSON.stringify(updated, null, 2) + "\n", "utf8");
  return updated;
}

/**
 * Step-0 Deduplication Helper (Modeled after Charlie's Video 13:37):
 * Checks if a target key (URL+sha256, channel+externalId) was already processed by this agent in REAL mode.
 * Strictly ignores `tracker.legacy-demo.csv` and `outputs/demo/`.
 */
export async function hasAgentProcessedKey(
  brandRoot: string,
  agentId: SpecialistAgentId,
  itemKey: string
): Promise<boolean> {
  const paths = await ensureAgentWorkspaceInitialized(brandRoot, agentId);
  const norm = itemKey.trim().toLowerCase();
  try {
    const seen = JSON.parse(await fs.readFile(paths.seenIdsPath, "utf8")) as string[];
    if (seen.includes(norm)) return true;
  } catch {
    // Fall through to tracker.csv check
  }

  try {
    const trackerRaw = await fs.readFile(paths.trackerCsvPath, "utf8");
    const dataLines = trackerRaw.replace(/^\uFEFF/, "").trim().split(/\r?\n/).slice(1);
    for (const ln of dataLines) {
      if (!ln.trim()) continue;
      const cols = parseCsvColumns(ln);
      if ((cols[1] ?? "").trim().toLowerCase() === norm) {
        return true;
      }
    }
  } catch {
    // Ignore
  }
  return false;
}

export async function hasDemoProcessedKey(
  brandRoot: string,
  agentId: SpecialistAgentId,
  itemKey: string
): Promise<boolean> {
  const paths = await ensureAgentWorkspaceInitialized(brandRoot, agentId);
  const norm = itemKey.trim().toLowerCase();
  try {
    const seen = JSON.parse(await fs.readFile(paths.demoSeenIdsPath, "utf8")) as string[];
    return seen.includes(norm);
  } catch {
    return false;
  }
}

export async function recordDemoProcessedKey(
  brandRoot: string,
  agentId: SpecialistAgentId,
  itemKey: string
): Promise<void> {
  const paths = await ensureAgentWorkspaceInitialized(brandRoot, agentId);
  await fs.mkdir(paths.demoOutputsDir, { recursive: true });
  const norm = itemKey.trim().toLowerCase();
  let seen: string[] = [];
  try {
    seen = JSON.parse(await fs.readFile(paths.demoSeenIdsPath, "utf8")) as string[];
  } catch {
    seen = [];
  }
  if (!seen.includes(norm)) {
    seen.push(norm);
    await fs.writeFile(paths.demoSeenIdsPath, JSON.stringify(seen, null, 2) + "\n", "utf8");
  }
}

export async function recordAgentProcessedRow(
  brandRoot: string,
  agentId: SpecialistAgentId,
  row: {
    key: string;
    category: string;
    findingSummary: string;
    draftStatus: string;
  }
): Promise<void> {
  const paths = await ensureAgentWorkspaceInitialized(brandRoot, agentId);
  const norm = row.key.trim().toLowerCase();
  let seen: string[] = [];
  try {
    seen = JSON.parse(await fs.readFile(paths.seenIdsPath, "utf8")) as string[];
  } catch {
    seen = [];
  }
  if (!seen.includes(norm)) {
    seen.push(norm);
    await fs.writeFile(paths.seenIdsPath, JSON.stringify(seen, null, 2) + "\n", "utf8");
  }

  const escCsv = (v: string) => `"${v.replace(/"/g, '""').replace(/\r?\n/g, " ")}"`;
  const csvLine =
    [
      escCsv(new Date().toISOString().slice(0, 19)),
      escCsv(row.key),
      escCsv(row.category),
      escCsv(row.findingSummary),
      escCsv(row.draftStatus)
    ].join(",") + "\n";
  await fs.appendFile(paths.trackerCsvPath, csvLine, "utf8");
}

export async function appendAgentRunLog(
  brandRoot: string,
  entry: AgentRunLogEntry,
  outputMarkdown?: string
): Promise<void> {
  const paths = await ensureAgentWorkspaceInitialized(brandRoot, entry.agentId);
  if (outputMarkdown !== undefined) {
    if (entry.dataMode === "DEMO") {
      await fs.mkdir(paths.demoOutputsDir, { recursive: true });
      const demoRunFile = path.join(paths.demoOutputsDir, `${entry.runId}.md`);
      const formatted = outputMarkdown.trim() + "\n";
      await fs.writeFile(demoRunFile, formatted, "utf8");
      await fs.writeFile(paths.demoLatestOutputPath, formatted, "utf8");
      entry.outputFile = `outputs/demo/${entry.runId}.md`;
    } else {
      await fs.writeFile(paths.latestOutputPath, outputMarkdown.trim() + "\n", "utf8");
      entry.outputFile = "latest-output.md";
    }
  }
  await fs.appendFile(paths.runsLogPath, JSON.stringify(entry) + "\n", "utf8");

  const sched = JSON.parse(await fs.readFile(paths.schedulePath, "utf8")) as AgentScheduleState;
  sched.lastRunAt = entry.finishedAt;
  sched.lastRunStatus = entry.status;
  sched.lastHeartbeatAt = entry.finishedAt;
  sched.nextRunAt = computeNextRunIso(sched, new Date(entry.finishedAt));
  await fs.writeFile(paths.schedulePath, JSON.stringify(sched, null, 2) + "\n", "utf8");
}

export async function readAgentWorkspaceSnapshot(
  brandRoot: string,
  agentId: SpecialistAgentId
): Promise<AgentWorkspaceSnapshot> {
  const spec = AGENT_REGISTRY_SPECS[agentId];
  const paths = await ensureAgentWorkspaceInitialized(brandRoot, agentId);

  const [
    playbookMarkdown,
    historyFiles,
    intakeRaw,
    scheduleRaw,
    runsRaw,
    trackerRaw,
    realOutputMarkdown,
    demoOutputMarkdown
  ] = await Promise.all([
    fs.readFile(paths.playbookPath, "utf8"),
    fs.readdir(paths.playbookHistoryDir).catch(() => []),
    fs.readFile(paths.intakePath, "utf8"),
    fs.readFile(paths.schedulePath, "utf8"),
    fs.readFile(paths.runsLogPath, "utf8").catch(() => ""),
    fs.readFile(paths.trackerCsvPath, "utf8").catch(() => ""),
    fs.readFile(paths.latestOutputPath, "utf8").catch(() => ""),
    fs.readFile(paths.demoLatestOutputPath, "utf8").catch(() => "")
  ]);

  let proposals: PlaybookDiffProposal[] = [];
  try {
    proposals = JSON.parse(await fs.readFile(paths.proposalsPath, "utf8")) as PlaybookDiffProposal[];
  } catch {
    proposals = [];
  }

  const recentRuns = runsRaw
    .split(/\r?\n/)
    .filter(Boolean)
    .slice(-15)
    .reverse()
    .map((line) => {
      try {
        const parsed = JSON.parse(line) as AgentRunLogEntry;
        return {
          ...parsed,
          dataMode: parsed.dataMode === "DEMO" ? "DEMO" : "REAL"
        } satisfies AgentRunLogEntry;
      } catch {
        return null;
      }
    })
    .filter((x): x is AgentRunLogEntry => x !== null);

  const trackerLines = trackerRaw.replace(/^\uFEFF/, "").trim().split(/\r?\n/).slice(1);
  const dedupeTrackerRows = trackerLines
    .slice(-20)
    .reverse()
    .map((ln) => {
      const cols = parseCsvColumns(ln);
      return {
        recordedAt: cols[0] ?? "",
        key: cols[1] ?? "",
        category: cols[2] ?? "",
        findingSummary: cols[3] ?? "",
        draftStatus: cols[4] ?? ""
      };
    })
    .filter((r) => r.key);

  const latestRun = recentRuns[0] ?? null;
  let latestOutputDataMode: AgentDataMode | null = latestRun ? latestRun.dataMode : null;
  let latestOutputMarkdown =
    "Chưa có lượt chạy nào. Chọn chế độ REAL/DEMO rồi bấm '▶ Chạy Ngay Việc Chuyên Trách Của Agent Này' để bắt đầu.";

  if (latestRun?.dataMode === "DEMO" && demoOutputMarkdown) {
    latestOutputMarkdown = demoOutputMarkdown;
    latestOutputDataMode = "DEMO";
  } else if (realOutputMarkdown) {
    latestOutputMarkdown = realOutputMarkdown;
    latestOutputDataMode = "REAL";
  } else if (demoOutputMarkdown) {
    latestOutputMarkdown = demoOutputMarkdown;
    latestOutputDataMode = "DEMO";
  }

  return {
    spec,
    playbookMarkdown,
    playbookHistoryCount: historyFiles.length,
    pendingProposals: proposals.filter((p) => p.status === "PENDING_OWNER_APPROVAL"),
    intakeAnswers: JSON.parse(intakeRaw) as Record<string, string>,
    schedule: JSON.parse(scheduleRaw) as AgentScheduleState,
    recentRuns,
    dedupeTrackerRows,
    latestOutputMarkdown,
    latestOutputDataMode
  };
}
