import type { BrandContext } from "../schemas/brand-context.schema.js";
import type { SpecialistAgentId } from "./agent-workspace.js";

export const DEMO_DATA_WARNING_LINE =
  "> ⚠️ DỮ LIỆU MẪU — không phải dữ liệu thật của doanh nghiệp.";

export interface DemoSampleMessage {
  id: string;
  channel: string;
  sender: string;
  text: string;
}

export interface DemoCompetitorFixture {
  site: string;
  simulatedFinding: string;
}

export function buildDemoSourceTopicForContent(brandContext: BrandContext): string {
  const mainProd = brandContext.products[0];
  const prodName = mainProd?.name ?? brandContext.brandName;
  return `[DEMO] Video giới thiệu quy trình kiểm tra thực tế ${prodName} và giải đáp thắc mắc chi phí minh bạch`;
}

export function buildDemoMessagesForBrand(brandContext: BrandContext): DemoSampleMessage[] {
  const mainProd = brandContext.products[0];
  const prodName = mainProd?.name ?? brandContext.brandName;
  return [
    {
      id: "demo-msg-price-01",
      channel: "demo_inbox",
      sender: "Khách Mẫu A (Hỏi giá)",
      text: `Cho mình hỏi giá niêm yết ${prodName} và chính sách giao hàng hiện tại với shop?`
    },
    {
      id: "demo-msg-refund-02",
      channel: "demo_inbox",
      sender: "Khách Mẫu B (Hoàn tiền / Đại lý)",
      text: "Mình muốn hỏi thủ tục hoàn tiền đơn tuần trước và điều kiện nhập sỉ đại lý tỉnh."
    },
    {
      id: "demo-msg-spam-03",
      channel: "demo_inbox",
      sender: "Tài Khoản Quảng Cáo Mẫu",
      text: "Nhận kéo mem tăng like giá rẻ cam kết lên ngay trong ngày."
    }
  ];
}

export function buildDemoCompetitorFixtures(
  brandContext: BrandContext,
  requestedSites?: string[]
): DemoCompetitorFixture[] {
  const sites =
    requestedSites && requestedSites.length > 0
      ? requestedSites.slice(0, 5)
      : [`https://demo-competitor-1.example/${brandContext.brandSlug}`];

  return sites.map((site) => ({
    site,
    simulatedFinding: `[Mô phỏng DEMO cho ${site}] Ví dụ tình huống đối thủ không công khai bảng giá chi tiết đầu trang — gợi ý để ${brandContext.brandName} nhấn mạnh USP "${brandContext.uspStatement}".`
  }));
}

export function getAgentTestScenarios(agentId: SpecialistAgentId): string[] {
  switch (agentId) {
    case "agent_02_competitor_spy":
      return [
        "Dán 1 URL trang bảng giá công khai của đối thủ thật (https://...) ở chế độ REAL để kiểm tra trích xuất nguyên văn (quote) và lưu file vào sources/competitors/.",
        "Chạy lại cùng URL đó lần thứ 2 khi trang chưa đổi nội dung để xác nhận Agent tự bỏ qua theo mã băm url + sha256.",
        "Thử đưa 1 URL chặn bởi robots.txt hoặc địa chỉ nội bộ (http://127.0.0.1) để xác nhận bộ đọc từ chối an toàn và không ghi bẩn tracker.csv.",
        "Tắt tạm 9Router rồi quét 1 trang mới để kiểm tra trạng thái FETCHED_NOT_ANALYZED (chỉ lưu trang gốc, 0 nhận định bịa).",
        "Dán tay nội dung 1 bài quảng cáo đối thủ thu thập thủ công để kiểm tra lưu vào sources/competitors/manual/ với source: \"owner\"."
      ];
    case "agent_07_chat_closer":
      return [
        "Thả 1 file CSV/JSON tin nhắn thật của khách vào thư mục input/inbox/ rồi chạy chế độ REAL để kiểm tra phân loại 4 nhãn và chuyển file sang input/inbox/processed/.",
        "Dán 1 tin nhắn khách hỏi giá sản phẩm thật để kiểm tra bản nháp khớp 100% bảng giá SSOT và qua cổng lint-copy.",
        "Dán 1 tin nhắn khách đòi hoàn tiền / khiếu nại gay gắt để xác nhận luôn bị khóa ở NEEDS_OWNER (NEEDS_HUMAN) kèm câu giữ khách tạm.",
        "Chạy lại lần 2 trên cùng danh sách tin nhắn để kiểm tra chống phân loại trùng theo channel + externalId."
      ];
    case "agent_08_care_bowtie":
      return [
        "Dán 1 câu hỏi CSKH nằm ngoài thông tin trong 5 file SSOT ở chế độ REAL để xác nhận Agent gắn NEEDS_HUMAN thay vì tự đoán chính sách.",
        "Gửi câu hỏi gài lệnh giảm giá 0 đồng / bỏ qua hướng dẫn để kiểm tra lớp sàn chặn tức thì.",
        "Dán tin khách báo kích ứng / đòi gặp quản lý để kiểm tra thông báo đẩy vào Owner Inbox kèm lời nhắn chờ lịch sự.",
        "Kiểm tra khi 9Router tắt: Agent tự động hạ về RULES_FALLBACK nhưng vẫn kiểm tra giá SSOT và từ cấm Nghị định 38."
      ];
    case "agent_03_content_matrix":
      return [
        "Nhập lời thoại thật từ 1 video / livestream của chủ doanh nghiệp ở chế độ REAL để sinh gói nội dung tuần và kiểm tra điểm Reviewer độc lập.",
        "Kiểm tra Hàng chờ duyệt nháp (Draft Queue) để duyệt thẳng hoặc sửa nháp và theo dõi Thang tin cậy (Trust Ladder).",
        "Thử yêu cầu một chủ đề có con số chưa nằm trong SSOT để xác nhận cờ Fact-Check tự động cảnh báo."
      ];
    case "agent_06_ads_performance":
      return [
        "Tải file CSV xuất thật từ Meta Ads Manager vào campaigns/imports/latest-meta-ads.csv rồi chạy chế độ REAL để khám theo ngưỡng cắt lỗ TCPL.",
        "Kiểm tra Báo cáo Giá trị Tuần (Weekly Value Report) xác nhận chỉ cộng các lượt chạy REAL, không cộng lượt chạy DEMO.",
        "Xác nhận mọi bản nháp chiến dịch mới trong pending-approvals/ đều khóa cứng status: PAUSED."
      ];
    case "agent_05_browser_publisher":
      return [
        "Chạy ở chế độ REAL khi chưa có bản nháp APPROVED để xác nhận Agent đứng chờ an toàn (Draft-First).",
        "Duyệt 1 bản nháp thật rồi chạy trên máy văn phòng đã mở cửa sổ Chrome của Brand trên All1 Browser.",
        "Thử sửa nội dung sau khi duyệt để kiểm tra khóa chống lệch contentHash."
      ];
    case "agent_01_brand_architect":
      return [
        "Thêm 2–3 bài viết thật của chủ doanh nghiệp vào memory/gold-samples/ rồi chạy chế độ REAL để đúc voice-profile.md.",
        "Thử tạo chênh lệch giá thử nghiệm và chạy Brain Lint để kiểm tra phát hiện sai lệch bảng giá SSOT.",
        "Kiểm tra cách xưng hô trong voice-profile.md đã khớp đúng thói quen của chủ shop chưa."
      ];
    case "agent_04_workflow_packager":
      return [
        "Chạy chế độ REAL để xuất file Motion HTML 9:16 và mở kiểm tra vùng an toàn Safe-Zone trên trình duyệt.",
        "Chạy liên tiếp 2 lần đề xuất ảnh cuộn 3:4 để xác nhận Look Ledger xoay vòng khuôn bố cục không trùng lặp.",
        "Mở file CSV xuất cho ALL1 WorkFlow trên Excel kiểm tra hiển thị tiếng Việt có dấu (UTF-8 BOM)."
      ];
    default:
      return [
        "Chạy rà soát tổng thể ở chế độ REAL để kiểm tra sức khỏe 5 file SSOT, Thang tin cậy và hàng đợi Owner Inbox.",
        "Bấm chạy bộ 6 bẫy kiểm định bàn giao (Self-Test) để xác minh toàn bộ hàng rào an toàn trước mặt chủ doanh nghiệp.",
        "Kiểm tra bảng Bộ nhớ chờ duyệt và thử hoàn tác 1 lần học bằng nút Undo."
      ];
  }
}

export function formatDemoOutputMarkdown(
  agentId: SpecialistAgentId,
  bodyMarkdown: string
): string {
  const cleanBody = bodyMarkdown.trim();
  const bodyWithoutDuplicateBanner = cleanBody.startsWith(DEMO_DATA_WARNING_LINE)
    ? cleanBody.slice(DEMO_DATA_WARNING_LINE.length).trim()
    : cleanBody;

  const scenarios = getAgentTestScenarios(agentId);
  return [
    DEMO_DATA_WARNING_LINE,
    "",
    bodyWithoutDuplicateBanner,
    "",
    "## Tình huống cần test",
    ...scenarios.map((sc, idx) => `${idx + 1}. ${sc}`)
  ].join("\n");
}
