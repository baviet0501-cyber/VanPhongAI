---
description: Điều phối trọn chuỗi Tầng 1 -> Đăng bài chữ -> Meta Ads bằng 4 subagent chuyên biệt (doi-thu -> noi-dung -> dang-bai -> quang-cao), có dừng sớm tiết kiệm lượt gói Max khi không có dữ liệu mới.
argument-hint: [url-doi-thu... | chu-de-uu-tien]
allowed-tools: Agent, mcp__vanphongai-mcp__brand_setup_status, mcp__vanphongai-mcp__autonomy_get, mcp__vanphongai-mcp__owner_inbox_manage
---

Thực hiện **Chuỗi Tự Hành Tầng 1 → Đăng Bài Chữ → Meta Ads (`/vp-chay`)** cho thương hiệu đang mở trong `workspace/brands/active.json`.

## Nguyên tắc vận hành bắt buộc
- Chỉ điều phối qua 4 subagent chuyên trách (`doi-thu`, `noi-dung`, `dang-bai`, `quang-cao`) và các tool MCP của `vanphongai-mcp`.
- Tuyệt đối không gọi trực tiếp All1 Browser MCP (`47860`), không gọi trực tiếp `graph.facebook.com`, không làm seeding hay tương tác giả.
- Tham số đầu vào tùy chọn từ câu lệnh: `$ARGUMENTS` (có thể chứa danh sách URL đối thủ hoặc chủ đề ưu tiên của Chủ).

## Quy trình 5 bước theo thứ tự cứng

### Bước 0 — Kiểm tra trạng thái thương hiệu & Lệnh mới của Chủ
1. Gọi `mcp__vanphongai-mcp__brand_setup_status`, `mcp__vanphongai-mcp__autonomy_get` và `mcp__vanphongai-mcp__owner_inbox_manage({ action: "list" })`.
2. Nếu thương hiệu chưa có `ssot/` (`hasSsot: false`), dừng ngay và hướng dẫn Chủ chạy `/vp-setup` trước.

### Bước 1 — Nghiên cứu đối thủ & Kiểm tra điều kiện dừng sớm (Tiết kiệm lượt gói Max)
1. Giao việc cho subagent **`doi-thu`** đọc các URL trang công khai của đối thủ (từ `$ARGUMENTS` hoặc danh sách đối thủ của brand).
2. Giao việc cho subagent **`quang-cao`** chạy `ads_status` trước để đọc kết quả Ads hiện tại, tự tắt ngay quảng cáo lỗ (`COST_KILL`) hoặc chạm trần ngân sách, và cập nhật `winning-priors.json`.
3. **Quy tắc Dừng Sớm (`Early Exit`):**
   - Nếu `doi-thu` báo **không có trang đối thủ nào đổi nội dung** (`sha256` không đổi / `allUnchanged: true`), **VÀ** `quang-cao` báo **không có dữ liệu Ads mới** phát sinh so với kỳ trước, **VÀ** không có lệnh chỉ đạo mới từ Chủ trong `Owner Inbox` hay `$ARGUMENTS`:
   - **Dừng sớm ngay tại đây** (không gọi `noi-dung` và `dang-bai`) để bảo toàn hạn mức lượt gọi gói Claude Max; ghi nhận tóm tắt ngắn gọn qua `mcp__vanphongai-mcp__owner_inbox_manage({ action: "command", text: "[/vp-chay] Dừng sớm (không có dữ liệu mới)" })` rồi kết thúc chu kỳ.

### Bước 2 — Lập Ma trận Content đa phễu & Kịch bản bán hàng (`70/30`)
Giao việc cho subagent **`noi-dung`**:
- Đọc `content_context` (SSOT, giá SKU, giọng văn, `winning-priors.json` + `voc-bank.json` + `lessons-and-checks.md`, báo cáo đối thủ vừa cập nhật);
- Áp dụng tỷ lệ 70% góc thắng thực chứng / 30% góc phản công mới;
- Kiểm tra `lint_copy_gates` và nộp qua `content_submit_matrix` để lưu ma trận + xuất `storyboard_batch` (dự trữ sẵn cho Tầng 2);
- Chọn bài chữ đạt chuẩn cao nhất chuyển sang Bước 3.

### Bước 3 — Chấm điểm Reviewer độc lập & Đăng bài chữ lên Fanpage
Giao việc cho subagent **`dang-bai`** với `{ cellId, caption, firstCommentFaq, hookVariants }` từ Bước 2:
- Gọi `post_submit_draft` để chạy lint + đối chiếu giá SSOT + chấm điểm bằng Reviewer Claude độc lập;
- Nếu bài qua cổng (`gatePassed: true`), gọi `post_publish_draft({ draftId })`:
  - Nếu `autoPublish.enabled = true` và chưa vượt `maxPostsPerDay`: bài được đăng thật lên Fanpage qua profile Chrome `live` và trả `postUrl`.
  - Nếu `autoPublish.enabled = false` hoặc thiếu điều kiện: nhận trạng thái `WAITING_OWNER_APPROVAL` và giữ nguyên trong hàng nháp chờ Chủ duyệt (không gọi All1).

### Bước 4 — Chạy Meta Ads có trần cứng cho bài vừa đăng
Nếu Bước 3 trả về bài đã đăng thành công (`PUBLISHED` / `PUBLISHED_ON_BROWSER`) và có `postUrl`:
- Giao việc cho subagent **`quang-cao`** tính mức `dailyBudgetVnd` và `durationDays` nằm gọn trong hạn mức `autonomy.autoAds` còn lại, rồi gọi `ads_launch_for_post`:
  - Khi `autoAds.enabled = true`: chiến dịch chạy `ACTIVE` kèm `spend_cap` bằng phần trần tổng được phân bổ và `end_time` cứng.
  - Khi `autoAds.enabled = false`: chiến dịch tạo ở trạng thái `PAUSED` chờ Chủ bật tay.

### Bước 5 — Tóm tắt kết quả gửi Owner Inbox / Telegram
Tổng hợp báo cáo ngắn gọn cuối chu kỳ gồm:
1. Số bài đã đăng thật (hoặc đang chờ Chủ duyệt) kèm `draftId` và đường dẫn `postUrl`;
2. Tổng chi tiêu Ads thực tế, ngân sách còn lại so với trần ngày / trần tổng, chiến dịch vừa tạo (`ACTIVE` hay `PAUSED`);
3. Danh sách quảng cáo bị tự động tắt do dính luật `COST_KILL` hoặc chạm trần ngân sách;
4. Ghi tóm tắt chu kỳ vào hộp thư điều hành qua `mcp__vanphongai-mcp__owner_inbox_manage({ action: "command", text: "[/vp-chay] ..." })` (các cảnh báo nhạy cảm đã được tool MCP tự đẩy sang Owner Inbox & Telegram của Chủ).
