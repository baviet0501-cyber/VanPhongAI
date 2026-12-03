// typescript ~5.9 / src/portal-v2/lib/humanizeBusinessText.ts / Plain-Language Business Humanizer & Zero-Emoji Sanitizer
import type { DecisionItem } from '../../vn/vnOfficeDrawerHelpers.js';

export interface DecisionEvidenceBadge {
  kind: 'verified' | 'assumption';
  code: string;
  label: string;
}

export interface ParsedOwnerDecision {
  id: string;
  shortRef: string;
  dateLabel: string | null;
  departmentLabel: string;
  laneLabel: string;
  laneTone: 'red' | 'amber' | 'neutral';
  cleanTitle: string;
  budgetAmount: string | null;
  stopLossAmount: string | null;
  evidenceBadges: DecisionEvidenceBadge[];
  verdictSummary: {
    actor: string;
    timestamp: string;
    note: string;
  } | null;
}

export interface ParsedDaily21hDigest {
  doneToday: string[];
  blockers: string[];
  awaitingApproval: string[];
  tomorrowPlan: string[];
}

export interface TaskStatusMeta {
  label: string;
  variant: 'default' | 'secondary' | 'destructive' | 'outline';
  toneClass: string;
}

const EMOJI_AND_SYMBOL_NOISE_RE = /(?:[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]|\uFE0F|\u200D)+/gu;
const LEADING_ID_TAG_RE = /^`?\[(?:DEC|RED|YEL)-[A-Za-z0-9_-]+\]`?\s*/i;
const INLINE_DEC_PREFIX_RE = /^(?:DEC|RED|YEL)-[A-Za-z0-9_-]+\s*(?:\[[^\]]+\])?\s*:\s*/i;
const FACT_TAG_RE = /`?\[(FACT-[A-Za-z0-9_-]+|VERIFIED)\]`?/gi;
const ASSUMPTION_TAG_RE = /`?\[(GIA-DINH|GIẢ-ĐỊNH|ASSUMPTION)\]`?/gi;

const DEPARTMENT_LABELS: Readonly<Record<string, string>> = {
  ceo: 'Ban Điều hành',
  leader: 'Chiến lược & Điều phối',
  executive: 'Ban Điều hành',
  ads: 'Phòng Quảng cáo',
  'facebook-ads': 'Quảng cáo Facebook',
  'tiktok-ads': 'Quảng cáo TikTok',
  'google-ads': 'Quảng cáo Google',
  marketing: 'Phòng Marketing',
  content: 'Đội Nội dung',
  media: 'Thiết kế & Media',
  creative: 'Thiết kế & Media',
  social: 'Chăm sóc Mạng xã hội',
  seeding: 'Cộng đồng & Seeding',
  'nghien-cuu': 'Nghiên cứu Thị trường',
  research: 'Nghiên cứu Thị trường',
  'san-pham-dao-tao': 'Sản phẩm & Đào tạo',
  product: 'Sản phẩm & Đào tạo',
  'sale-cskh': 'Tư vấn & Chốt đơn',
  sales: 'Tư vấn & Chốt đơn',
  'so-lieu': 'Tài chính & Số liệu',
  finance: 'Tài chính & Số liệu',
  tech: 'Kỹ thuật & Tự động hóa',
  'web-seo': 'Website & SEO',
  'san-xuat': 'Sản xuất Video',
  shared: 'Dùng chung toàn công ty',
};

const ROLE_DISPLAY_NAMES: Readonly<Record<string, string>> = {
  ceo: '01. CEO Điều hành',
  'chief-of-staff': '01. CEO Điều hành',
  leader: 'Trưởng phòng Chiến lược',
  'nghien-cuu': 'Nghiên cứu Thị trường',
  'market-researcher': 'Nghiên cứu Thị trường',
  content: 'Nội dung & Kịch bản',
  'content-studio-writer': 'Nội dung & Kịch bản',
  media: 'Thiết kế & Media',
  'creative-media-producer': 'Thiết kế & Media',
  social: 'Chăm sóc MXH',
  seeding: 'Seeding & Cộng đồng',
  'facebook-ads': 'Quảng cáo Facebook',
  'ads-growth-optimizer': 'Quảng cáo & Tăng trưởng',
  ads: 'Chuyên viên Quảng cáo (Ads)',
  'tiktok-ads': 'Quảng cáo TikTok',
  'google-ads': 'Quảng cáo Google',
  'san-pham-dao-tao': 'Sản phẩm & Đào tạo',
  'offer-sales-copywriter': 'Sản phẩm & Chào hàng',
  'sale-cskh': 'Chốt đơn & CSKH',
  'sales-cskh-specialist': 'Chốt đơn & CSKH',
  'so-lieu': 'Kế toán & Số liệu',
  'finance-roi-auditor': 'Kế toán & Số liệu',
  tech: 'Kỹ thuật Hệ thống',
  'tech-payment-guardian': 'Kỹ thuật & Thanh toán',
  'web-seo': 'Website & SEO',
  'san-xuat': 'Sản xuất Video',
};

const WIKI_PAGE_TITLES: Readonly<Record<string, string>> = {
  'ho-so-doanh-nghiep.md': 'Hồ sơ Doanh nghiệp',
  'thuong-hieu.md': 'Chiến lược & Định vị Thương hiệu',
  'bo-nhan-dien.md': 'Bộ Nhận diện Hình ảnh & Màu sắc',
  'san-pham.md': 'Danh mục Sản phẩm & Bảng giá',
  'khach-hang.md': 'Chân dung Khách hàng Mục tiêu',
  'doi-thu.md': 'Hồ sơ Đối thủ Cạnh tranh',
  'nguon-nghien-cuu.md': 'Nguồn Dữ liệu & Nghiên cứu Thị trường',
  'faq-da-duyet.md': 'Câu hỏi Thường gặp Đã duyệt (FAQ)',
  'bang-chung.md': 'Kho Bằng chứng & Số liệu Thực tế',
  'ngan-hang-hook.md': 'Ngân hàng Câu mở đầu (Hook)',
  'kenh-tai-nguyen.md': 'Kênh Truyền thông & Tài nguyên số',
  'tuyen-noi-dung.md': 'Tuyến Nội dung Chủ đạo',
  'so-bai-hoc.md': 'Sổ Bài học Vận hành Đúc kết',
  'bang-gia-san-pham.md': 'Bảng giá & Gói sản phẩm',
  'chan-dung-khach-hang.md': 'Chân dung Khách hàng mục tiêu',
  'giong-dieu-thuong-hieu.md': 'Giọng văn & Nhận diện Thương hiệu',
  'doi-thu-canh-tranh.md': 'Phân tích Đối thủ cạnh tranh',
  'kich-ban-chot-sale.md': 'Kịch bản Tư vấn & Xử lý từ chối',
  'quy-trinh-van-hanh.md': 'Quy trình Vận hành chuẩn',
  'luat-quang-cao-nganh.md': 'Quy định Quảng cáo & Điều cấm',
  'cau-hoi-thuong-gap.md': 'Câu hỏi Khách hàng thường gặp',
  'lich-noi-dung.md': 'Lịch đăng bài & Chiến dịch',
  'chi-so-tai-chinh.md': 'Định mức Ngân sách & Lợi nhuận',
  'so-tay-nhan-su-ai.md': 'Sổ tay Phối hợp Đội ngũ AI',
  '_INDEX.md': 'Mục lục Tri thức Tổng hợp',
  'HO-SO-CAI-TIEN-LUONG.md': 'Báo cáo Cải tiến & Bài học Vận hành',
};

const SKILL_DISPLAY_NAMES: Readonly<Record<string, string>> = {
  // 01. CEO & Điều hành
  'lap-ke-hoach-muc-tieu': 'Lập kế hoạch mục tiêu',
  'dieu-phoi-bang-viec': 'Điều phối bảng việc',
  'bao-cao-dieu-hanh': 'Báo cáo điều hành',
  'mo-doan-chat': 'Mở phiên làm việc',
  'quan-tri-doi': 'Quản trị đội ngũ',
  'de-xuat-doi-hinh': 'Đề xuất đội hình',
  'dua-doi-vao-viec': 'Đưa đội vào việc',
  'them-nhan-su': 'Thêm nhân sự AI',
  'phoi-hop-doi': 'Phối hợp liên phòng',
  'chon-va-cham-mo-hinh': 'Chọn & chấm Model AI',
  'de-xuat-tu-dong-hoa': 'Đề xuất tự động hóa',
  'vong-doi-skill': 'Quản lý vòng đời kỹ năng',
  'tim-skill-bo-sung': 'Tìm kỹ năng bổ sung',
  'ban-giao-all1': 'Đóng gói bàn giao tổng',
  'dong-bo-notion': 'Đồng bộ Notion',
  'xuat-tai-lieu': 'Xuất tài liệu báo cáo',
  'so-do-cong-cu': 'Sơ đồ công cụ kết nối',
  'soat-cau-hinh': 'Rà soát cấu hình',
  'huong-dan-ket-noi': 'Hướng dẫn kết nối kênh',
  'thiet-lap-kenh': 'Thiết lập kênh vận hành',
  'cai-dat': 'Cài đặt hệ thống',
  'khoi-tao': 'Khởi tạo doanh nghiệp',
  'kiem-tra': 'Kiểm tra sức khỏe hệ thống',
  'nang-cap': 'Nâng cấp phiên bản',
  'nhan-vai': 'Nhận vai thực thi',
  'truong-phong': 'Điều phối cấp Trưởng phòng',
  'van-phong': 'Vận hành văn phòng AI',

  // 02. Chiến lược & Trưởng phòng
  'chien-luoc-thuong-hieu': 'Chiến lược thương hiệu',
  'ke-hoach-chien-dich': 'Kế hoạch chiến dịch',
  'cong-kiem-duyet': 'Cổng kiểm duyệt chất lượng',
  'doc-pheu-kpi': 'Đọc phễu chuyển đổi & KPI',
  'chan-doan-nghen-pheu': 'Chẩn đoán điểm nghẽn phễu',
  'phong-van-thuong-hieu': 'Phỏng vấn hồ sơ thương hiệu',
  'phong-van-khoi-tao': 'Phỏng vấn khởi tạo ban đầu',
  'tuyen-noi-dung': 'Quy hoạch tuyến nội dung',
  'tong-ket-21h': 'Tổng kết điều hành 21:00',

  // 03. Nghiên cứu Thị trường
  'quet-noi-dau': 'Quét nỗi đau khách hàng',
  'quet-noi-dau-08h': 'Quét nỗi đau khách 08:00',
  'ho-so-doi-thu': 'Phân tích hồ sơ đối thủ',
  'phan-tich-doi-thu': 'Phân tích đối thủ cạnh tranh',
  'phan-tich-doi-thu-t2': 'Điểm tin đối thủ đầu tuần',
  'chan-dung-khach-hang': 'Chân dung khách hàng',
  'quet-xu-huong': 'Quét xu hướng thị trường',
  'nghien-cuu-tu-khoa': 'Nghiên cứu từ khóa tìm kiếm',

  // 04. Nội dung & Kịch bản
  'lich-noi-dung-tuan': 'Lịch nội dung tuần',
  'bai-dang-mang-xa-hoi': 'Viết bài mạng xã hội',
  'kich-ban-video-ngan': 'Kịch bản video ngắn',
  'kich-ban-hook-story-offer': 'Kịch bản Hook - Chuyện - Chào hàng',
  'ngan-hang-hook': 'Ngân hàng câu mở đầu (Hook)',
  'bien-tap-giong-that': 'Biên tập giọng văn tự nhiên',
  'doc-loi-tieng-viet': 'Chuẩn hóa câu chữ tiếng Việt',
  'tai-che-noi-dung': 'Tái chế nội dung đa kênh',
  'goi-dang-da-kenh': 'Gói bài đăng đa kênh',
  'ai-geo-faq': 'Tối ưu câu hỏi cho công cụ tìm kiếm AI',

  // 05. Thiết kế, Hình ảnh & Video
  'anh-bai-dang-banner': 'Thiết kế ảnh bài đăng & Banner',
  'bo-nhan-dien-thuong-hieu': 'Chuẩn bộ nhận diện thương hiệu',
  'video-mot-khung-hinh': 'Dựng video một khung hình',
  'video-faceless-mot-khung-hinh': 'Dựng video ẩn mặt một khung hình',
  'dung-video-khung-doc': 'Dựng video dọc (Reels / TikTok)',
  'brief-nguoi-sang-tao': 'Đề bài cho người quay dựng',

  // 06. Chăm sóc MXH & Seeding
  'phan-loai-binh-luan': 'Phân loại bình luận & tin nhắn',
  'bao-cao-hoi-thoai': 'Báo cáo hội thoại khách hàng',
  'bao-cao-kenh': 'Báo cáo sức khỏe kênh',
  'dang-da-kenh-tu-dong': 'Đăng bài đa kênh tự động',
  'dang-bai-da-kenh': 'Đăng bài đa kênh',
  'dong-goi-da-kenh': 'Đóng gói nội dung đa kênh',
  'xu-ly-khung-hoang': 'Xử lý khủng hoảng truyền thông',
  'ke-hoach-seeding-minh-bach': 'Kế hoạch gieo thảo luận minh bạch',
  'theo-doi-ket-qua-seeding': 'Theo dõi hiệu quả thảo luận',
  'cham-soc-cong-dong': 'Chăm sóc cộng đồng khách hàng',
  'tuyen-koc-cong-tac-vien': 'Tuyển KOC & Cộng tác viên',
  'xin-va-tra-loi-danh-gia': 'Xin & phản hồi đánh giá khách',

  // 08–10. Quảng cáo & Số liệu / Tài chính
  'canh-bao-lech-ngan-sach': 'Cảnh báo lệch ngân sách',
  'bang-chi-phi-va-hieu-qua': 'Bảng chi phí & hiệu quả (ROI)',
  'tinh-chi-tieu-nguoc': 'Tính ngược chỉ tiêu doanh thu',
  'doi-soat-doanh-thu': 'Đối soát doanh thu thực nhận',
  'doi-soat-22h': 'Đối soát dòng tiền 22:00',
  'do-luong-ads-24h': 'Đo lường quảng cáo 24h',
  'bo-mau-quang-cao-facebook': 'Bộ mẫu quảng cáo Facebook',
  'ke-hoach-quang-cao-facebook': 'Kế hoạch quảng cáo Facebook',
  'de-xuat-ngan-sach-facebook': 'Đề xuất ngân sách Facebook',
  'doc-so-quang-cao-facebook': 'Đọc số liệu quảng cáo Facebook',
  'bo-mau-quang-cao-tiktok': 'Bộ mẫu quảng cáo TikTok',
  'ke-hoach-quang-cao-tiktok': 'Kế hoạch quảng cáo TikTok',
  'de-xuat-ngan-sach-tiktok': 'Đề xuất ngân sách TikTok',
  'doc-so-quang-cao-tiktok': 'Đọc số liệu quảng cáo TikTok',
  'ke-hoach-quang-cao-google': 'Kế hoạch quảng cáo Google',
  'mau-quang-cao-tim-kiem': 'Mẫu quảng cáo tìm kiếm',
  'doc-so-quang-cao-google': 'Đọc số liệu quảng cáo Google',

  // 11–12. Sản phẩm, Bán hàng & CSKH
  'dong-goi-san-pham': 'Đóng gói sản phẩm & Chào hàng',
  'bang-gia-va-chinh-sach': 'Bảng giá & Chính sách bán hàng',
  'tai-lieu-cho-nguoi-ban': 'Tài liệu hướng dẫn chốt đơn',
  'kich-ban-tu-van-chot-don': 'Kịch bản tư vấn chốt đơn',
  'chot-sale-inbox': 'Tư vấn chốt đơn qua tin nhắn',
  'xu-ly-phan-doi': 'Xử lý từ chối của khách',
  'chuyen-khieu-nai': 'Tiếp nhận & chuyển khiếu nại',
  'bo-cau-hoi-thuong-gap': 'Bộ câu hỏi thường gặp (FAQ)',
  'cau-hoi-thuong-gap-nhap': 'Dự thảo câu hỏi thường gặp',
  'cham-soc-sau-mua': 'Chăm sóc khách sau mua',
  'van-hanh-gian-hang-san': 'Vận hành gian hàng sàn TMĐT',

  // 13–15. Website, SEO & Kỹ thuật
  'ke-hoach-trang-dich': 'Kế hoạch trang bán hàng (Landing Page)',
  'dung-trang-dich': 'Dựng trang đích bán hàng',
  'lam-moi-trang-hien-co': 'Tối ưu lại trang web hiện có',
  'seo-co-ban-trang-thuong-hieu': 'Tối ưu SEO trang thương hiệu',
  'ho-so-google-doanh-nghiep': 'Hồ sơ Google Maps Doanh nghiệp',
  'soat-trang-truoc-khi-dang': 'Kiểm tra trang trước khi lên sóng',
  'kham-thanh-toan-07h30': 'Kiểm tra cổng thanh toán 07:30',
  'van-hanh-vps-rollback': 'Giám sát máy chủ & Khôi phục an toàn',
};

const VI_SLUG_TOKEN_FALLBACK: Readonly<Record<string, string>> = {
  ai: 'AI',
  kpi: 'KPI',
  roi: 'ROI',
  seo: 'SEO',
  faq: 'FAQ',
  vps: 'VPS',
  koc: 'KOC',
  ads: 'Quảng cáo',
  anh: 'ảnh',
  bai: 'bài',
  ban: 'bán',
  bang: 'bảng',
  bao: 'báo',
  cao: 'cáo',
  cau: 'câu',
  cham: 'chăm',
  chan: 'chân',
  chat: 'trò chuyện',
  chi: 'chi',
  chien: 'chiến',
  chinh: 'chính',
  chon: 'chọn',
  chot: 'chốt',
  chuyen: 'chuyển',
  cong: 'cổng',
  cu: 'cụ',
  da: 'đa',
  dang: 'đăng',
  danh: 'đánh',
  de: 'đề',
  dich: 'dịch',
  dieu: 'điều',
  do: 'đo',
  doan: 'đoạn',
  doanh: 'doanh',
  doc: 'đọc',
  doi: 'đội',
  don: 'đơn',
  dong: 'đóng',
  du: 'dự',
  dua: 'đưa',
  dung: 'dựng',
  duyet: 'duyệt',
  gap: 'gặp',
  gia: 'giá',
  giao: 'giao',
  giong: 'giọng',
  goi: 'gói',
  hang: 'hàng',
  hanh: 'hành',
  hieu: 'hiệu',
  hinh: 'hình',
  ho: 'hồ',
  hoach: 'hoạch',
  hoi: 'hỏi',
  huong: 'hướng',
  ke: 'kế',
  kenh: 'kênh',
  ket: 'kết',
  khach: 'khách',
  khieu: 'khiếu',
  khoa: 'khóa',
  khoi: 'khởi',
  khung: 'khủng',
  kich: 'kịch',
  kiem: 'kiểm',
  ky: 'kỹ',
  lap: 'lập',
  lech: 'lệch',
  lich: 'lịch',
  lieu: 'liệu',
  loai: 'loại',
  luoc: 'lược',
  luong: 'lường',
  mang: 'mạng',
  mau: 'mẫu',
  mo: 'mở',
  muc: 'mục',
  nai: 'nại',
  nang: 'nâng',
  ngan: 'ngân',
  nghien: 'nghiên',
  nguoc: 'ngược',
  nguoi: 'người',
  nhan: 'nhận',
  nhap: 'nháp',
  noi: 'nội',
  phan: 'phân',
  pheu: 'phễu',
  phi: 'phí',
  phoi: 'phối',
  phong: 'phòng',
  phuong: 'phương',
  qua: 'quả',
  quan: 'quản',
  quang: 'quảng',
  quet: 'quét',
  ra: 'rà',
  sach: 'sách',
  san: 'sản',
  so: 'sơ',
  soat: 'soát',
  soc: 'sóc',
  tai: 'tài',
  tao: 'tạo',
  that: 'thật',
  them: 'thêm',
  theo: 'theo',
  thi: 'thị',
  thiet: 'thiết',
  thu: 'thủ',
  thuong: 'thương',
  tieu: 'tiêu',
  tim: 'tìm',
  tinh: 'tính',
  tong: 'tổng',
  trang: 'trang',
  tri: 'trị',
  truong: 'trưởng',
  tu: 'tự',
  tuan: 'tuần',
  tuyen: 'tuyến',
  va: '&',
  van: 'vận',
  viec: 'việc',
  vong: 'vòng',
  xa: 'xã',
  xu: 'xử',
  xuat: 'xuất',
};

const ROSTER_PRESET_LABELS: Readonly<Record<string, string>> = {
  modular_v5: 'Đội hình Mô-đun Linh hoạt',
  hierarchical_3tier: 'Cơ cấu 3 Tầng Chuẩn',
  core_6: 'Đội hình 6 Vai Lõi',
  full: 'Đội hình Đầy đủ',
};

const INDUSTRY_TEMPLATE_LABELS: Readonly<Record<string, string>> = {
  'ban-hang-online': 'Bán hàng Online',
  'an-uong': 'Ẩm thực & Đồ uống (F&B)',
  'dich-vu-dia-phuong': 'Dịch vụ Địa phương & Spa',
  'dich-vu-chuyen-mon': 'Dịch vụ Tư vấn & Chuyên môn',
  'dao-tao': 'Giáo dục & Đào tạo',
  'ads-agency': 'Dịch vụ Marketing & Quảng cáo',
  'bat-dong-san': 'Bất động sản & Nội thất',
  'thoi-trang': 'Thời trang & Mỹ phẩm',
};

/**
 * Strips all pictographic emojis, dingbats, and redundant whitespace from UI text.
 */
export function stripEmojisAndControlNoise(raw: string | undefined | null): string {
  if (!raw) return '';
  return raw.replace(EMOJI_AND_SYMBOL_NOISE_RE, ' ').replace(/\s+/g, ' ').trim();
}

export function formatDepartmentLabel(rawDept: string | undefined | null): string {
  const clean = stripEmojisAndControlNoise(rawDept).replace(/^\[|\]$/g, '').trim();
  if (!clean) return 'Ban Điều hành';
  const mapped = DEPARTMENT_LABELS[clean.toLowerCase()];
  if (mapped) return mapped;
  return clean;
}

export function formatRoleDisplayName(
  slugOrName: string | undefined | null,
  preferredDisplayName?: string | undefined | null,
): string {
  const preferred = stripEmojisAndControlNoise(preferredDisplayName).trim();
  const clean = stripEmojisAndControlNoise(slugOrName).trim();
  if (preferred && preferred.toLowerCase() !== clean.toLowerCase()) {
    const mappedPreferred = ROLE_DISPLAY_NAMES[preferred.toLowerCase()];
    return mappedPreferred || preferred;
  }
  const candidate = preferred || clean;
  if (!candidate) return 'Nhân sự AI';
  const mapped = ROLE_DISPLAY_NAMES[candidate.toLowerCase()];
  if (mapped) return mapped;
  if (/^[a-z0-9_-]+$/.test(candidate)) {
    const words = candidate
      .split(/[-_]+/)
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1));
    return `Chuyên viên ${words.join(' ')}`;
  }
  return candidate;
}

/**
 * Converts a raw kebab-case / snake_case skill slug (e.g. `chien-luoc-thuong-hieu`)
 * into a clean, accented Vietnamese business skill title (`Chiến lược thương hiệu`).
 */
export function formatSkillDisplayName(
  slugOrName: string | undefined | null,
  preferredDisplayName?: string | undefined | null,
): string {
  const preferred = stripEmojisAndControlNoise(preferredDisplayName).trim();
  const clean = stripEmojisAndControlNoise(slugOrName)
    .replace(/^\.claude\/skills\//i, '')
    .replace(/\/SKILL\.md$/i, '')
    .trim();

  if (preferred && !/^[a-z0-9]+(?:[-_][a-z0-9]+)+$/i.test(preferred)) {
    const mappedPref = SKILL_DISPLAY_NAMES[preferred.toLowerCase()];
    if (mappedPref) return mappedPref;
    if (preferred.toLowerCase() !== clean.toLowerCase()) return preferred;
  }

  const candidate = clean || preferred;
  if (!candidate) return 'Kỹ năng nghiệp vụ';

  const exact = SKILL_DISPLAY_NAMES[candidate.toLowerCase()];
  if (exact) return exact;

  if (/^[a-z0-9_-]+$/i.test(candidate)) {
    const words = candidate
      .toLowerCase()
      .split(/[-_]+/)
      .filter(Boolean)
      .map((token) => VI_SLUG_TOKEN_FALLBACK[token] ?? token);
    if (words.length === 0) return candidate;
    const joined = words.join(' ');
    return joined.charAt(0).toUpperCase() + joined.slice(1);
  }

  return candidate;
}

export function formatRosterPresetLabel(preset: string | undefined | null): string {
  const clean = stripEmojisAndControlNoise(preset).trim();
  if (!clean) return 'Đội hình Mặc định';
  return ROSTER_PRESET_LABELS[clean.toLowerCase()] ?? clean.replace(/[_-]+/g, ' ');
}

export function formatIndustryTemplateLabel(template: string | undefined | null): string {
  const clean = stripEmojisAndControlNoise(template).trim();
  if (!clean) return 'Doanh nghiệp Nhân sự AI';
  return INDUSTRY_TEMPLATE_LABELS[clean.toLowerCase()] ?? formatSkillDisplayName(clean);
}

export function formatTaskStatusMeta(status: string | undefined | null): TaskStatusMeta {
  const s = (status || '').trim().toLowerCase();
  switch (s) {
    case 'not_started':
    case 'pending':
      return {
        label: 'Mới giao',
        variant: 'outline',
        toneClass: 'border-slate-400/50 bg-slate-500/8 text-slate-700 dark:text-slate-300',
      };
    case 'in_progress':
    case 'working':
      return {
        label: 'Đang làm',
        variant: 'secondary',
        toneClass: 'border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300',
      };
    case 'needs_revision':
      return {
        label: 'Cần sửa lại',
        variant: 'destructive',
        toneClass: 'border-amber-500/50 bg-amber-500/15 text-amber-800 dark:text-amber-200',
      };
    case 'review':
    case 'peer_reviewed':
    case 'draft_submitted':
      return {
        label: 'Đã chấm chéo',
        variant: 'secondary',
        toneClass: 'border-indigo-500/40 bg-indigo-500/12 text-indigo-700 dark:text-indigo-300',
      };
    case 'awaiting_ceo':
    case 'red_lane_pending':
      return {
        label: 'Chờ Chủ duyệt',
        variant: 'destructive',
        toneClass: 'border-rose-500/45 bg-rose-500/12 text-rose-700 dark:text-rose-300',
      };
    case 'awaiting_ops':
    case 'awaiting_ops_url':
    case 'waiting_ops_url':
      return {
        label: 'Chờ dán link thật',
        variant: 'outline',
        toneClass: 'border-amber-500/45 bg-amber-500/12 text-amber-800 dark:text-amber-200',
      };
    case 'blocked':
      return {
        label: 'Đang vướng',
        variant: 'destructive',
        toneClass: 'border-rose-500/45 bg-rose-500/12 text-rose-700 dark:text-rose-300',
      };
    case 'paused':
      return {
        label: 'Tạm dừng',
        variant: 'outline',
        toneClass: 'border-slate-400/50 bg-slate-500/10 text-muted-foreground',
      };
    case 'done':
    case 'completed':
      return {
        label: 'Hoàn tất',
        variant: 'default',
        toneClass: 'border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
      };
    default:
      return {
        label: cleanFallbackStatus(s),
        variant: 'outline',
        toneClass: '',
      };
  }
}

function cleanFallbackStatus(raw: string): string {
  if (!raw) return 'Mới giao';
  return raw.replace(/_/g, ' ');
}

export function formatWikiDocMeta(filePath: string): {
  title: string;
  subtitle: string;
} {
  const clean = filePath.trim();
  if (clean.startsWith('.claude/skills/')) {
    const parts = clean.split('/');
    const skillSlug = parts[2] || clean;
    return {
      title: `Kỹ năng: ${formatSkillDisplayName(skillSlug)}`,
      subtitle: 'Quy trình hướng dẫn thực thi chuẩn của nhân sự AI',
    };
  }
  const base = clean.startsWith('wiki/') ? clean.slice('wiki/'.length) : clean;
  const known = WIKI_PAGE_TITLES[base];
  if (known) {
    return { title: known, subtitle: 'Sổ tay tri thức doanh nghiệp' };
  }
  return {
    title: formatSkillDisplayName(base.replace(/\.md$/i, '')),
    subtitle: 'Tài liệu nội bộ',
  };
}

function formatDateVi(isoDate: string | undefined): string | null {
  if (!isoDate) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
  if (!m) return isoDate.trim();
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function cleanInlineProposalString(raw: string): {
  cleanText: string;
  evidenceBadges: DecisionEvidenceBadge[];
} {
  let text = stripEmojisAndControlNoise(raw);
  const evidenceBadges: DecisionEvidenceBadge[] = [];

  text = text.replace(LEADING_ID_TAG_RE, '');

  text = text.replace(FACT_TAG_RE, (_full, code: string) => {
    const upper = code.toUpperCase();
    if (!evidenceBadges.some((b) => b.code === upper)) {
      evidenceBadges.push({
        kind: 'verified',
        code: upper,
        label: 'Đã đối chiếu dữ liệu thật',
      });
    }
    return '';
  });

  text = text.replace(ASSUMPTION_TAG_RE, (_full, code: string) => {
    const upper = code.toUpperCase();
    if (!evidenceBadges.some((b) => b.code === upper)) {
      evidenceBadges.push({
        kind: 'assumption',
        code: upper,
        label: 'Số liệu ước tính — cần kiểm chứng',
      });
    }
    return '';
  });

  // Remove leftover inline backticks around phrases
  text = text.replace(/`([^`]+)`/g, '$1').replace(/\s+/g, ' ').trim();
  return { cleanText: text, evidenceBadges };
}

/**
 * Parses a raw `DecisionItem` from `ops/DECISIONS.md` into a structured, non-technical
 * executive approval view model (zero emojis, zero backtick IDs, extracted VND impact).
 */
export function parseDecisionForOwner(
  decision: DecisionItem & { date?: string; ceo_decision?: string },
): ParsedOwnerDecision {
  const id = (decision.id || '').trim();
  const numSuffix = /-(\d+)$/.exec(id)?.[1];
  const shortRef = numSuffix ? `Đề xuất #${numSuffix}` : id || 'Đề xuất';

  const { cleanText, evidenceBadges } = cleanInlineProposalString(decision.proposal || '');

  // Extract stop-loss amount if present, e.g. "(ngưỡng cắt lỗ 400.000đ)"
  const stopLossMatch = /(?:cắt lỗ|dừng lỗ|an toàn)\s*([0-9][0-9.,]*\s*(?:đ|vnđ|triệu|tr|nghìn|k))/i.exec(
    cleanText,
  );
  const stopLossAmount = stopLossMatch ? stopLossMatch[1]!.trim() : null;

  // Extract primary budget / price amount, e.g. "2.000.000đ" or "4.500.000đ/tháng"
  const moneyMatches = [
    ...cleanText.matchAll(
      /\b([0-9]{1,3}(?:[.,][0-9]{3})+(?:\s*(?:đ|vnđ))(?:\/[a-zà-ỹ]+)?|[0-9]+(?:[.,][0-9]+)?\s*(?:triệu|tr)(?:\/[a-zà-ỹ]+)?)/gi,
    ),
  ].map((m) => m[1]!.trim());
  const budgetAmount =
    moneyMatches.find((val) => !stopLossAmount || !stopLossAmount.includes(val)) ?? null;

  const rawLane = stripEmojisAndControlNoise(decision.lane || '');
  let laneTone: 'red' | 'amber' | 'neutral' = 'red';
  let laneLabel = 'Làn Đỏ · Cần Chủ duyệt';
  if (/vàng|yel/i.test(rawLane)) {
    laneTone = 'amber';
    laneLabel = 'Làn Vàng · Báo cáo Chủ';
  } else if (rawLane && !/đỏ|red/i.test(rawLane)) {
    laneTone = 'neutral';
    laneLabel = rawLane;
  }

  let verdictSummary: ParsedOwnerDecision['verdictSummary'] = null;
  if (decision.ceo_decision && !/chờ\s*ceo/i.test(decision.ceo_decision)) {
    const cleanedVerdict = stripEmojisAndControlNoise(decision.ceo_decision).replace(/\*\*/g, '');
    const m = /^(?:DUYỆT|BÁC BỎ|YÊU CẦU SỬA|KHÔNG DUYỆT)\s*\(([^—)]+)(?:—\s*([^)]+))?\)\s*:?\s*(.*)$/i.exec(
      cleanedVerdict,
    );
    if (m) {
      verdictSummary = {
        actor: (m[1] || 'CEO').trim(),
        timestamp: (m[2] || '').trim(),
        note: (m[3] || '').trim(),
      };
    } else if (cleanedVerdict) {
      verdictSummary = {
        actor: 'Chủ doanh nghiệp',
        timestamp: '',
        note: cleanedVerdict,
      };
    }
  }

  return {
    id,
    shortRef,
    dateLabel: formatDateVi(decision.date),
    departmentLabel: formatDepartmentLabel(decision.department),
    laneLabel,
    laneTone,
    cleanTitle: cleanText || 'Tờ trình xin ý kiến phê duyệt',
    budgetAmount,
    stopLossAmount,
    evidenceBadges,
    verdictSummary,
  };
}

function normalizeDigestItems(items: readonly string[] | undefined): string[] {
  if (!items || items.length === 0) return [];
  const out: string[] = [];
  for (const rawItem of items) {
    const parts = rawItem.includes(' | ') ? rawItem.split(' | ') : [rawItem];
    for (const part of parts) {
      let cleaned = stripEmojisAndControlNoise(part);
      if (!cleaned || /^không có\.?$/i.test(cleaned)) continue;

      // Transform "DEC-261202-02 [ads]: `[DEC-261202-02]` Xin bật..." -> "Phòng Quảng cáo: Xin bật..."
      const deptMatch = /^(?:DEC|RED|YEL)-[A-Za-z0-9_-]+\s*\[([^\]]+)\]\s*:\s*(.+)$/i.exec(cleaned);
      if (deptMatch) {
        const deptName = formatDepartmentLabel(deptMatch[1]);
        const { cleanText } = cleanInlineProposalString(deptMatch[2]!);
        cleaned = `${deptName}: ${cleanText}`;
      } else {
        cleaned = cleaned.replace(INLINE_DEC_PREFIX_RE, '');
        cleaned = cleanInlineProposalString(cleaned).cleanText;
      }

      // Humanize "(role_slug):" in blocked items e.g. "261202-01 (nghien-cuu): Đang xử lý"
      cleaned = cleaned.replace(/\(([a-z0-9-]+)\)\s*:/gi, (_m, slug: string) => {
        return `(${formatRoleDisplayName(slug)}):`;
      });

      if (cleaned && !/^không có\.?$/i.test(cleaned)) {
        out.push(cleaned);
      }
    }
  }
  return out;
}

/**
 * Converts `daily_21h_report` into 4 clean, scannable, emoji-free executive lists.
 */
export function parseDaily21hDigest(
  report:
    | {
        sections?: Record<string, string[]>;
        formatted_text?: string;
      }
    | undefined
    | null,
): ParsedDaily21hDigest {
  if (!report) {
    return { doneToday: [], blockers: [], awaitingApproval: [], tomorrowPlan: [] };
  }

  const sec = report.sections ?? {};
  const hasCanonicalSections =
    '1_xong_hom_nay' in sec ||
    '2_dang_ket' in sec ||
    '3_cho_ban_duyet' in sec ||
    '4_ngay_mai' in sec;

  if (hasCanonicalSections) {
    return {
      doneToday: normalizeDigestItems(sec['1_xong_hom_nay']),
      blockers: normalizeDigestItems(sec['2_dang_ket']),
      awaitingApproval: normalizeDigestItems(sec['3_cho_ban_duyet']),
      tomorrowPlan: normalizeDigestItems(sec['4_ngay_mai']),
    };
  }

  // Fallback for custom summary sections or plain `formatted_text`
  const customDone: string[] = [];
  for (const vals of Object.values(sec)) {
    customDone.push(...normalizeDigestItems(vals));
  }
  if (customDone.length === 0 && report.formatted_text) {
    for (const line of report.formatted_text.split('\n')) {
      const cleanLine = stripEmojisAndControlNoise(line).replace(
        /^TỔNG KẾT\s*21:00.*$/i,
        '',
      ).trim();
      if (cleanLine) {
        customDone.push(cleanInlineProposalString(cleanLine).cleanText);
      }
    }
  }

  return {
    doneToday: customDone,
    blockers: [],
    awaitingApproval: [],
    tomorrowPlan: [],
  };
}
