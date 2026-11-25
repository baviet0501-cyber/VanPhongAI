---
name: carousel-and-static-ad-architect
description: "Thiết kế bộ ảnh cuộn 3:4 (8 khuôn bán hàng thực chiến) và tiêu đề ảnh tĩnh theo 5 cấp nhận thức Schwartz; bắt buộc đề xuất 3 hướng và tra sổ Look Ledger để không lặp lại bố cục cũ."
---

# Skill: `carousel-and-static-ad-architect`

- **Nhân sự sở hữu (`Owner`):** `agent_03_content_matrix`
- **Người chấm chéo (`Reviewer`):** `cao`
- **Khóa an toàn (`Red-Line Locks`):** `NO_UNAPPROVED_PUBLISH`, `NO_LIVE_AD_SPEND`

## Bước 0 — Kiểm Tra Ngữ Cảnh Bộ Não Thương Hiệu (`workspace/brands/<slug>/`)

1. Đọc `dist/brand_context.json` để lấy mã màu `primaryHex`, giọng thương hiệu và bảng giá SKU niêm yết.
2. Đọc `memory/look-ledger.json` để loại trừ tối thiểu 3 khuôn bố cục vừa xuất gần nhất của thương hiệu này.

## Quy Trình Thực Thi Chuẩn (`SOP`)

1. Xác định đúng cấp độ nhận thức hiện tại của tệp người đọc (`UNAWARE` -> `MOST_AWARE`) để viết tiêu đề trang bìa trúng tâm lý.
2. Áp dụng Luật 3 Hướng (`3-Direction Rule`): chọn ra 3 khuôn khác nhau từ 8 khuôn chuẩn (`AREA_COMPARISON_INFOGRAPHIC`, `SPECIMEN_JOURNAL`, `PRODUCT_NOTEBOOK`, `INDEX_SPEC_GRID`...) chưa nằm trong 3 mục đầu của `look-ledger.json`.
3. Triển khai bộ 5 trang tỉ lệ dọc `3:4` (`1080x1440`) tối ưu diện tích hiển thị trên điện thoại khi đăng qua `All1 Browser`.
4. Chạy kiểm duyệt `lintMarketingCopy` toàn bộ chữ trên các trang ảnh và ghi khuôn vừa chọn vào `memory/look-ledger.json`.

## Công Thức Định Lượng & Quy Luật Nghiệp Vụ Cốt Lõi

- Tỉ lệ ảnh cuộn chuẩn di động `3:4` (`1080x1440`) chiếm diện tích màn hình lớn hơn `25%` so với ảnh vuông `1:1`.
- Không dùng biểu tượng cảm xúc (Emoji) thay thế cho hệ thống icon/đường dẫn đồ họa chuyên nghiệp.

## Floor Gate (Điều Kiện Liệt — Vi Phạm Là Trượt Ngay Lập Tức)

- **[LIỆT]** Cấm lặp lại khuôn bố cục vừa dùng ở chiến dịch liền trước trong `memory/look-ledger.json`.
- **[LIỆT]** Cấm dùng khung xám giả lập hoặc bịa con số chứng thực ngoài `ssot/05-approved-faq-and-proof.md`.

## Rubric 10 Điểm (`Đạt >= 8/10 Mới Chuyển Bước Kế Tiếp`)

1. (2đ) Trang bìa khớp chính xác cấp độ nhận thức Schwartz của tệp khách hàng.
2. (2đ) Đề xuất đủ 3 hướng thị giác khác biệt và tránh trùng `look-ledger.json`.
3. (2đ) Nhịp lật 5 trang có lực kéo tự nhiên dẫn tới trang chốt hành động cuối.
4. (2đ) Chữ trên mỗi trang gọn súc tích, đọc rõ ngay trên màn hình điện thoại.
5. (2đ) Vượt qua 100% bộ lọc chống văn mẫu AI và Nghị định 38.

## Nâng Cấp Tùy Chọn (`Optional Power-Up`)

- Kết hợp trường `productLockSpecs` để giữ nguyên hình dáng bao bì sản phẩm thật xuyên suốt 5 trang.
