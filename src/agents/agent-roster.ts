import type { SpecialistAgentId } from "./agent-workspace.js";

/**
 * Exact 7 runtime role IDs defined in docs/tasks/2026-11-26-song-song-00-dieu-phoi.md.
 */
export const REAL_ROLE_IDS = [
  "orchestrator",
  "doi-thu",
  "tin-tuc",
  "noi-dung",
  "dang-bai",
  "quang-cao",
  "reviewer"
] as const;

export type RealRoleId = (typeof REAL_ROLE_IDS)[number];

export type RobotTrangThai =
  | "CHAY_THAT"
  | "CHI_LUC_SETUP"
  | "CHO_TANG_2"
  | "CHO_TANG_4";

export interface AgentRosterEntry {
  robotId: string;
  roleId: RealRoleId | null;
  tenHienThi: string;
  trangThai: RobotTrangThai;
  trangThaiLabel: string;
  tang: 0 | 1 | 2 | 3 | 4;
  moTaViec: string;
  /** Mapping to legacy `AGENT_REGISTRY_SPECS` / `tools.json` `agentOwner` key, if applicable. */
  legacyAgentId: SpecialistAgentId | null;
  hasLegacyWorkspace: boolean;
}

export const TRANG_THAI_LABELS: Record<RobotTrangThai, string> = {
  CHAY_THAT: "Đang chạy thật trong chuỗi /vp-chay",
  CHI_LUC_SETUP: "Chỉ chạy lúc thiết lập (/vp-setup)",
  CHO_TANG_2: "Chờ Tầng 2 (ALL1 WorkFlow Studio)",
  CHO_TANG_4: "Chờ Tầng 4 (ALL1 Chat Hình Nơ)"
};

export const AGENT_ROSTER: readonly AgentRosterEntry[] = [
  {
    robotId: "cao",
    roleId: "orchestrator",
    tenHienThi: "Tổng Quản Điều Hành CAO",
    trangThai: "CHAY_THAT",
    trangThaiLabel: TRANG_THAI_LABELS.CHAY_THAT,
    tang: 0,
    moTaViec:
      "Điều phối phiên chính /vp-chay, họp bàn tròn, giao việc cho 5 chuyên viên và tổng hợp báo cáo cho Chủ.",
    legacyAgentId: "cao",
    hasLegacyWorkspace: true
  },
  {
    robotId: "reviewer",
    roleId: "reviewer",
    tenHienThi: "Giám Khảo Độc Lập",
    trangThai: "CHAY_THAT",
    trangThaiLabel: TRANG_THAI_LABELS.CHAY_THAT,
    tang: 0,
    moTaViec:
      "Chấm điểm độc lập trong code (ClaudeCliProvider, không có tool): bài viết phải đạt từ 8.0/10 mới được phép đăng.",
    legacyAgentId: null,
    hasLegacyWorkspace: false
  },
  {
    robotId: "agent_01_brand_architect",
    roleId: null,
    tenHienThi: "Kiến Trúc Thương Hiệu & Bảng Giá",
    trangThai: "CHI_LUC_SETUP",
    trangThaiLabel: TRANG_THAI_LABELS.CHI_LUC_SETUP,
    tang: 1,
    moTaViec:
      "Phỏng vấn Chủ trong buổi thiết lập (/vp-setup) để khóa 5 hồ sơ gốc SSOT, bảng giá chuẩn và quyền tự động.",
    legacyAgentId: "agent_01_brand_architect",
    hasLegacyWorkspace: true
  },
  {
    robotId: "agent_02_competitor_spy",
    roleId: "doi-thu",
    tenHienThi: "Trinh Sát Đối Thủ",
    trangThai: "CHAY_THAT",
    trangThaiLabel: TRANG_THAI_LABELS.CHAY_THAT,
    tang: 1,
    moTaViec:
      "Tự tìm 3–5 website đối thủ cùng ngành, theo dõi thay đổi mỗi ngày và rút góc phản công kèm trích dẫn nguyên văn.",
    legacyAgentId: "agent_02_competitor_spy",
    hasLegacyWorkspace: true
  },
  {
    robotId: "agent_tin_tuc",
    roleId: "tin-tuc",
    tenHienThi: "Biên Tập Bản Tin Ngành",
    trangThai: "CHAY_THAT",
    trangThaiLabel: TRANG_THAI_LABELS.CHAY_THAT,
    tang: 1,
    moTaViec:
      "Mỗi ngày chọn 3–7 tin ngành trong 7 ngày gần nhất, đối chiếu trích dẫn nguyên văn và loại tin nhạy cảm.",
    legacyAgentId: null,
    hasLegacyWorkspace: false
  },
  {
    robotId: "agent_03_content_matrix",
    roleId: "noi-dung",
    tenHienThi: "Chuyên Gia Nội Dung 5-Hook",
    trangThai: "CHAY_THAT",
    trangThaiLabel: TRANG_THAI_LABELS.CHAY_THAT,
    tang: 1,
    moTaViec:
      "Lập ma trận nội dung 70/30, viết bài chuẩn giọng thương hiệu, kiểm cổng chặn văn mẫu và xuất gói kịch bản 5-Hook.",
    legacyAgentId: "agent_03_content_matrix",
    hasLegacyWorkspace: true
  },
  {
    robotId: "agent_04_workflow_packager",
    roleId: null,
    tenHienThi: "Đạo Diễn Studio 9:16",
    trangThai: "CHO_TANG_2",
    trangThaiLabel: TRANG_THAI_LABELS.CHO_TANG_2,
    tang: 2,
    moTaViec:
      "Đóng gói lô kịch bản video dọc 9:16 và ảnh cuộn 3:4 chuẩn màu thương hiệu (chờ đấu nối Tầng 2 ALL1 WorkFlow).",
    legacyAgentId: "agent_04_workflow_packager",
    hasLegacyWorkspace: true
  },
  {
    robotId: "agent_05_browser_publisher",
    roleId: "dang-bai",
    tenHienThi: "Chuyên Viên Đăng Bài Fanpage",
    trangThai: "CHAY_THAT",
    trangThaiLabel: TRANG_THAI_LABELS.CHAY_THAT,
    tang: 3,
    moTaViec:
      "Nộp nháp qua cổng kiểm duyệt và đăng bài chữ lên Fanpage qua cửa sổ Chrome thật trên All1 Browser (0% API).",
    legacyAgentId: "agent_05_browser_publisher",
    hasLegacyWorkspace: true
  },
  {
    robotId: "agent_06_ads_performance",
    roleId: "quang-cao",
    tenHienThi: "Bác Sĩ Meta Ads & Trần Ngân Sách",
    trangThai: "CHAY_THAT",
    trangThaiLabel: TRANG_THAI_LABELS.CHAY_THAT,
    tang: 3,
    moTaViec:
      "Đọc số liệu Meta Ads, tự ngắt quảng cáo lỗ, khóa cứng trần chi tiêu và lập chiến dịch cho bài đã đăng.",
    legacyAgentId: "agent_06_ads_performance",
    hasLegacyWorkspace: true
  },
  {
    robotId: "agent_07_chat_closer",
    roleId: null,
    tenHienThi: "Trợ Lý Hộp Thư & Chốt Đơn",
    trangThai: "CHO_TANG_4",
    trangThaiLabel: TRANG_THAI_LABELS.CHO_TANG_4,
    tang: 4,
    moTaViec:
      "Phân loại hộp thư 4 nhãn và soạn tư vấn đúng bảng giá gốc SSOT (chờ đấu nối Tầng 4 ALL1 Chat).",
    legacyAgentId: "agent_07_chat_closer",
    hasLegacyWorkspace: true
  },
  {
    robotId: "agent_08_care_bowtie",
    roleId: null,
    tenHienThi: "Chuyên Viên Chăm Sóc Hình Nơ",
    trangThai: "CHO_TANG_4",
    trangThaiLabel: TRANG_THAI_LABELS.CHO_TANG_4,
    tang: 4,
    moTaViec:
      "Chăm sóc hậu mãi theo phễu Hình Nơ và nhắc mua lặp lại đúng chu kỳ (chờ đấu nối Tầng 4 ALL1 Chat).",
    legacyAgentId: "agent_08_care_bowtie",
    hasLegacyWorkspace: true
  }
];

export function getRosterByRobotId(robotId: string): AgentRosterEntry | undefined {
  return AGENT_ROSTER.find((r) => r.robotId === robotId);
}

export function getRosterByRoleId(roleId: RealRoleId): AgentRosterEntry | undefined {
  return AGENT_ROSTER.find((r) => r.roleId === roleId);
}

export function getRosterByLegacyAgentId(agentOwner: string): AgentRosterEntry | undefined {
  return AGENT_ROSTER.find(
    (r) => r.legacyAgentId === agentOwner || r.robotId === agentOwner
  );
}
