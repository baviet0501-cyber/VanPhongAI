---
description: Điều phối trọn chuỗi Tầng 1 -> Đăng bài chữ -> Meta Ads bằng 5 subagent chuyên biệt (doi-thu -> tin-tuc -> noi-dung -> dang-bai -> quang-cao), có dừng sớm tiết kiệm lượt gói Max khi không có dữ liệu mới.
argument-hint: [url-doi-thu... | chu-de-uu-tien]
allowed-tools: Agent, mcp__vanphongai-mcp__brand_setup_status, mcp__vanphongai-mcp__autonomy_get, mcp__vanphongai-mcp__ads_status, mcp__vanphongai-mcp__owner_inbox_manage
---

Thực hiện **Chuỗi Tự Hành Tầng 1 → Đăng Bài Chữ → Meta Ads (`/vp-chay`)** cho thương hiệu đang mở trong `workspace/brands/active.json`.

## Nguyên tắc vận hành bắt buộc
- Chỉ điều phối qua **5 subagent chuyên trách theo đúng thứ tự**: **`doi-thu` → `tin-tuc` → `noi-dung` → `dang-bai` → `quang-cao`** và các tool MCP của `vanphongai-mcp`.
- **Bộ điều phối tuyệt đối KHÔNG tự tìm kiếm (`WebSearch`)**: mọi truy vấn tìm kiếm trên web chỉ được giao cho `doi-thu` (tối đa 1 lần / 7 ngày hoặc khi < 3 đối thủ) và `tin-tuc` (tối đa 1 lần / ngày). Các subagent `noi-dung`, `dang-bai`, `quang-cao` không có quyền `WebSearch`.
- Nếu `doi-thu` hoặc `tin-tuc` báo `WebSearch` không khả dụng (do gói hoặc khu vực bị chặn), **ghi rõ nguyên nhân vào báo cáo cuối chu kỳ** và không tự ý chuyển sang cách tìm kiếm khác.
- Tuyệt đối không gọi trực tiếp All1 Browser MCP (`47860`), không gọi trực tiếp `graph.facebook.com`, không làm seeding hay tương tác giả.
- Tham số đầu vào tùy chọn từ câu lệnh: `$ARGUMENTS` (có thể chứa danh sách URL đối thủ hoặc chủ đề ưu tiên của Chủ).

## Quy trình 6 bước theo thứ tự cứng (`doi-thu` → `tin-tuc` → `noi-dung` → `dang-bai` → `quang-cao`)

### Bước 0 — Kiểm tra trạng thái thương hiệu, dữ liệu Ads hiện tại & Lệnh mới của Chủ
1. Gọi `mcp__vanphongai-mcp__brand_setup_status`, `mcp__vanphongai-mcp__autonomy_get`, `mcp__vanphongai-mcp__ads_status({})` (tự tắt ngay quảng cáo lỗ `COST_KILL` / chạm trần ngân sách và ghi nhận có phát sinh dữ liệu Ads mới hay không) và `mcp__vanphongai-mcp__owner_inbox_manage({ action: "list" })`.
2. Nếu thương hiệu chưa có `ssot/` (`hasSsot: false`), dừng ngay và hướng dẫn Chủ chạy `/vp-setup` trước.

### Bước 1 — Subagent `doi-thu` (Tự tìm đối thủ nếu đến hạn & Kiểm tra thay đổi `sha256`)
Giao việc cho subagent **`doi-thu`** (truyền kèm URL trong `$ARGUMENTS` nếu có):
- Tự kiểm `competitors_discovery_due`: nếu `due === true`, tìm 3–5 website đối thủ cùng ngành + khu vực và nộp `competitors_discovery_submit`;
- Đọc lại các trang đối thủ đang theo dõi, chỉ phân tích khi `sha256` thay đổi (`unchanged: false`).

### Bước 2 — Subagent `tin-tuc` (Bản tin ngành mỗi ngày & Kiểm tra dừng sớm)
1. Giao việc cho subagent **`tin-tuc`**:
   - Kiểm `news_brief_due`: nếu hôm nay (`UTC+07:00`) chưa có bản tin (`due === true`), tìm 3–7 tin ngành trong 7 ngày gần nhất và nộp `news_submit_brief`; nếu đã có (`due === false`) thì báo đã có sẵn.
2. **Quy tắc Dừng Sớm (`Early Exit` — Tiết kiệm lượt gói Max):**
   - Nếu **đối thủ không đổi** (`allUnchanged: true` và không vừa thêm đối thủ mới), **VÀ** **đã có sẵn bản tin hôm nay từ trước lượt chạy này** (`tin-tuc` báo `due === false`), **VÀ** **không có dữ liệu Ads mới** so với kỳ trước, **VÀ** **không có lệnh chỉ đạo mới của Chủ** trong `Owner Inbox` hay `$ARGUMENTS`:
   - **Dừng sớm ngay tại đây** (không gọi `noi-dung`, `dang-bai`, `quang-cao` tạo bài mới); ghi nhận tóm tắt qua `mcp__vanphongai-mcp__owner_inbox_manage({ action: "command", text: "[/vp-chay] Dừng sớm (đối thủ không đổi, đã có bản tin hôm nay, không có dữ liệu Ads/lệnh mới)" })` rồi kết thúc chu kỳ.

### Bước 3 — Subagent `noi-dung` (Ma trận Content đa phễu & Kịch bản bán hàng `70/30`)
Giao việc cho subagent **`noi-dung`**:
- Đọc `content_context` (SSOT, giá SKU, giọng văn, `winning-priors.json` + `voc-bank.json` + `lessons-and-checks.md`, báo cáo đối thủ mới nhất và bản tin ngành `latestNewsBrief` chỉ gồm tin `usableForContent: true`);
- Áp dụng tỷ lệ 70% góc thắng thực chứng / 30% góc phản công đối thủ hoặc bối cảnh thời sự hữu ích (tuyệt đối không dẫn con số từ tin có `usableForNumbers: false`);
- Kiểm tra `lint_copy_gates` và nộp qua `content_submit_matrix` để lưu ma trận + xuất `storyboard_batch`;
- Chọn bài chữ đạt chuẩn cao nhất chuyển sang Bước 4.

### Bước 4 — Subagent `dang-bai` (Reviewer độc lập & Đăng bài chữ lên trang đích)
Giao việc cho subagent **`dang-bai`** với `{ cellId, caption, firstCommentFaq, hookVariants }` từ Bước 3:
- Gọi `post_submit_draft` để chạy lint + đối chiếu giá SSOT + chấm điểm bằng Reviewer Claude độc lập;
- Nếu bài qua cổng (`gatePassed: true`), gọi `post_publish_draft({ draftId })`:
  - Nếu `autoPublish.enabled = true` và chưa vượt `maxPostsPerDay`: bài được đăng thật lên trang đích qua profile Chrome `live` và trả `postUrl`.
  - Nếu `autoPublish.enabled = false` hoặc thiếu điều kiện: nhận trạng thái `WAITING_OWNER_APPROVAL` và giữ nguyên trong hàng nháp chờ Chủ duyệt.

### Bước 5 — Subagent `quang-cao` (Meta Ads có trần cứng & Tóm tắt kết quả)
1. Giao việc cho subagent **`quang-cao`**:
   - Nếu Bước 4 vừa đăng bài thành công (`PUBLISHED` / `PUBLISHED_ON_BROWSER`) và có `postUrl`: tính `dailyBudgetVnd` và `durationDays` trong hạn mức `autonomy.autoAds` còn lại rồi gọi `ads_launch_for_post` (`ACTIVE` kèm `spend_cap` + `end_time` khi `autoAds.enabled = true`, `PAUSED` khi `autoAds.enabled = false`, hoặc nhận `ADS_SKIPPED_NOT_A_PAGE` nếu trang đích là trang cá nhân / nhóm).
   - Kiểm tra lại `ads_status` để chắc chắn mọi chiến dịch nằm trong trần chi tiêu và không dính `COST_KILL`.
2. Tổng hợp báo cáo cuối chu kỳ vào hộp thư điều hành qua `mcp__vanphongai-mcp__owner_inbox_manage({ action: "command", text: "[/vp-chay] ..." })` gồm: trạng thái đối thủ & bản tin ngành (kèm lý do nếu `WebSearch` báo lỗi), bài đăng / nháp chờ duyệt, chi tiêu & trạng thái chiến dịch Meta Ads.
