---
name: authorized-multipage-publisher
description: "Điều khiển xuất bản và hẹn lịch đăng bài hợp pháp lên hệ thống Fanpage/kênh chính chủ đã đăng nhập qua All1 Browser MCP (127.0.0.1:47860/mcp), tự mã hóa ảnh dataBase64 và thu thập postUrl thật."
---

# Skill: `authorized-multipage-publisher`

- **Nhân sự sở hữu (`Owner`):** `agent_05_browser_publisher`
- **Người chấm chéo (`Reviewer`):** `cao`
- **Khóa an toàn (`Red-Line Locks`):** `NO_UNAPPROVED_PUBLISH`, `NO_FAKE_CROWD_SEEDING`

## Bước 0 — Kiểm Tra Ngữ Cảnh Bộ Não Thương Hiệu (`workspace/brands/<slug>/`)

1. Đọc `dist/brand_context.json` và xác nhận `humanApproved === true` trước khi gửi lệnh sang trình duyệt.

## Quy Trình Thực Thi Chuẩn (`SOP`)

1. Gọi `all1_list_profiles` trên cổng `All1 Browser MCP` (`127.0.0.1:47860/mcp`), chỉ lọc các hồ sơ chính chủ có `browserType === 'chrome'` và `health === 'live'` (bỏ qua Firefox).
2. Kiểm tra dung lượng ảnh (`<= 10MB/ảnh`, tối đa 10 ảnh) và chuyển đổi sang `dataBase64` đẩy qua `POST /api/v1/automation/media` (không bao giờ truyền đường dẫn đĩa `path` để tránh lỗi bảo mật `403`).
3. Xác thực kịch bản `facebook-post` (`targetType: 'page'`) rồi kích hoạt đăng hoặc hẹn lịch `scheduledAt`.
4. Thu thập `postUrl` trả về ghi vào `campaigns/ad-matrix.json` để phục vụ bước đo tự nhiên 24–48h trước khi chạy Ads.

## Công Thức Định Lượng & Quy Luật Nghiệp Vụ Cốt Lõi

- Nếu trình duyệt báo bất kỳ tín hiệu bảo mật nào (`checkpoint_956`, `282`, `captcha`, `2fa`, `login_required`), hệ thống dừng kịch bản tức thì (`HALTED_SECURITY_CHECKPOINT`) và báo người thật mở trình duyệt kiểm tra — tuyệt đối không tự thử vượt cổng bảo mật.

## Floor Gate (Điều Kiện Liệt — Vi Phạm Là Trượt Ngay Lập Tức)

- **[LIỆT]** Cấm đăng bài khi `humanApproved !== true`.
- **[LIỆT]** Cấm sử dụng cho mục đích điều khiển nick ảo mạo danh người lạ.

## Rubric 10 Điểm (`Đạt >= 8/10 Mới Chuyển Bước Kế Tiếp`)

1. Chỉ chọn đúng profile nhân Chrome đang live của kênh chính chủ (2đ).
2. Tải media chuẩn xác qua `dataBase64` và qua bước validate kịch bản (2đ).
3. Nội dung sạch 100% qua cổng `lint_copy_gates` trước khi đăng (2đ).
4. Lưu chính xác `postUrl` vào đúng mã ô `MA-H*` trong `ad-matrix.json` (2đ).
5. Tuân thủ cơ chế dừng an toàn tuyệt đối khi gặp Checkpoint/CAPTCHA (2đ).

## Nâng Cấp Tùy Chọn (`Optional Power-Up`)

- Ngoài `All1 Browser MCP`, có thể chạy tương đương qua công cụ trình duyệt chính chủ của Claude hoặc Google Antigravity.
