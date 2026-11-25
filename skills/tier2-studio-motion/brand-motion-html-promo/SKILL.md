---
name: brand-motion-html-promo
description: "Dựng video chuyển động quảng cáo 9:16 bằng 1 file index.html độc lập chạy mượt 60fps ngay trên trình duyệt kèm thanh duyệt ?debug=1; kiểm tra cơ học 4 luật chống kiểu lật slide PowerPoint."
---

# Skill: `brand-motion-html-promo`

- **Nhân sự sở hữu (`Owner`):** `agent_04_workflow_packager`
- **Người chấm chéo (`Reviewer`):** `cao`
- **Khóa an toàn (`Red-Line Locks`):** `NO_UNAPPROVED_PUBLISH`, `NO_LIVE_AD_SPEND`

## Bước 0 — Kiểm Tra Ngữ Cảnh Bộ Não Thương Hiệu (`workspace/brands/<slug>/`)

1. Đọc `dist/brand_context.json` để lấy bảng màu `primaryHex`/`accentHex`, tên SKU và tuyên bố USP thật.
2. Kiểm tra vùng an toàn khung hình dọc `9:16` (`top: 150px`, `bottom: 320px`, `right: 120px`).

## Quy Trình Thực Thi Chuẩn (`SOP`)

1. Thiết kế 1 không gian thế giới liên tục (`data-camera-rig="continuous-world"`) với chủ thể dẫn đường xuyên suốt thay vì chia `<section>` rời rạc.
2. Giới hạn tối đa 2 cấp chữ trên mỗi nhịp hình (`1` tuyên bố/con số lớn + `1` nhãn định danh gọn).
3. Tích hợp chế độ tự phát lặp mượt và thanh tua kiểm duyệt từng khung hình khi mở kèm tham số `?debug=1`.
4. Chạy kiểm định cơ học `lintMotionHtmlAntiPpt` đảm bảo `0` vi phạm trước khi xuất ra `dist/motion-promos/promo-motion-9x16.html`.

## Công Thức Định Lượng & Quy Luật Nghiệp Vụ Cốt Lõi

- Mỗi cảnh chuyển tiếp nhờ chuyển động không gian `translate3d` có gia tốc mượt (`easeInOutCubic`), tuyệt đối không chỉ phóng nhẹ ảnh tĩnh kiểu Ken Burns.
- File xuất ra phải mở xem được ngay trên mọi trình duyệt hiện đại mà không bắt người nhận chạy `npm install`.

## Floor Gate (Điều Kiện Liệt — Vi Phạm Là Trượt Ngay Lập Tức)

- **[LIỆT]** Cấm dùng từ 3 thẻ `<section>` bật/tắt `opacity` kiểu trình chiếu PowerPoint (`PPT_SECTION_FADE_DECK`).
- **[LIỆT]** Cấm nhồi 3 tầng chữ (`h1 + h2 + p`) vào cùng một khung hình (`TEXT_HIERARCHY_OVERLOAD`).
- **[LIỆT]** Cấm đặt chữ chính tràn vào vùng chết `320px` đáy hoặc `120px` cạnh phải của khung `9:16`.

## Rubric 10 Điểm (`Đạt >= 8/10 Mới Chuyển Bước Kế Tiếp`)

1. (2đ) Đạt 100% bài kiểm tra cơ học `lintMotionHtmlAntiPpt`.
2. (2đ) Màu sắc, tên thương hiệu và giá bán khớp tuyệt đối với `brand_context.json`.
3. (2đ) Chuyển động 60fps liền mạch có chủ thể xuyên suốt từ đầu tới cuối.
4. (2đ) Thanh kiểm tra `?debug=1` tua mượt phục vụ chủ doanh nghiệp nghiệm thu.
5. (2đ) Chữ nằm trọn trong vùng an toàn `9:16` trên giao diện Reels và TikTok.

## Nâng Cấp Tùy Chọn (`Optional Power-Up`)

- Kết hợp xuất khung hình sang MP4 để nạp thẳng vào công cụ `all1_publish_post` của `All1 Browser`.
