---
name: workflow-storyboard-packager
description: "Đóng gói lô kịch bản đã duyệt thành định dạng kép storyboard_batch.json và file bảng Excel CSV (UTF-8 BOM) có đủ phân cảnh, 5 biến thể Hook và mã màu/giọng đọc đẩy sang Tầng 2 ALL1 WorkFlow."
---

# Skill: `workflow-storyboard-packager`

- **Nhân sự sở hữu (`Owner`):** `agent_03_content_matrix`
- **Người chấm chéo (`Reviewer`):** `cao`
- **Khóa an toàn (`Red-Line Locks`):** `NO_UNAPPROVED_PUBLISH`

## Bước 0 — Kiểm Tra Ngữ Cảnh Bộ Não Thương Hiệu (`workspace/brands/<slug>/`)

1. Đọc `dist/brand_context.json` để lấy tự động mã màu `primaryHex`, `accentHex`, `ttsVoicePreset` và `logoAssetPath`.

## Quy Trình Thực Thi Chuẩn (`SOP`)

1. Kiểm tra từng kịch bản đảm bảo có tối thiểu `5 hookVariants` mở đầu ghép chung với phần thân giải pháp & CTA.
2. Chia nhỏ phần thân thành các phân cảnh `bodyScenes[]` ngắn gọn, lời đọc ngắt nhịp tự nhiên dễ nghe khi lồng tiếng TTS.
3. Chạy trình xuất kép `exportWorkflowBatch` tạo đồng thời cả file `.json` lẫn file `.csv` gắn BOM UTF-8 sẵn sàng nạp vào `ALL1 WorkFlow`.

## Công Thức Định Lượng & Quy Luật Nghiệp Vụ Cốt Lõi

- Chừa vùng an toàn hiển thị phụ đề trên khung dọc `1080x1920` (không đặt chữ sát đáy hoặc mép phải bị giao diện Reels/TikTok che khuất).

## Floor Gate (Điều Kiện Liệt — Vi Phạm Là Trượt Ngay Lập Tức)

- **[LIỆT]** Tự động chặn xuất file nếu bất kỳ cảnh hay biến thể Hook nào vi phạm `lint_copy_gates` hoặc lặp chữ 3 kênh.

## Rubric 10 Điểm (`Đạt >= 8/10 Mới Chuyển Bước Kế Tiếp`)

1. Đủ 5 biến thể Hook chất lượng cao trên mỗi kịch bản gốc (2đ).
2. Tách phân cảnh hình ảnh, phụ đề và giọng đọc mạch lạc cho `ALL1 WorkFlow` (2đ).
3. Tự động nhúng chuẩn bộ nhận diện màu và giọng đọc của Brand (2đ).
4. Xuất thành công cả JSON lẫn CSV hiển thị đúng dấu tiếng Việt trên Excel (2đ).
5. Đính kèm sẵn `firstCommentFaq` cho khâu đăng bài Tầng 3 (2đ).

## Nâng Cấp Tùy Chọn (`Optional Power-Up`)

- Khi `ALL1 WorkFlow` mở cổng REST API trực tiếp, chuyển tham số `mode: 'api'` mà không cần đổi cấu trúc kịch bản.
