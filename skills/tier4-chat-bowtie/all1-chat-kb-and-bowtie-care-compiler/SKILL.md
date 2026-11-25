---
name: all1-chat-kb-and-bowtie-care-compiler
description: "Biên dịch gói tri thức huấn luyện Tầng 4 ALL1 Chat (Agent 07 Chốt đơn & Agent 08 Chăm khách cũ theo Phễu Hình Nơ): bảng giá cứng chống bịa, gộp tin 3-5s, chuyển người thật 3 dòng và lịch chăm tuân thủ cửa sổ 24h FB / 48h Zalo OA."
---

# Skill: `all1-chat-kb-and-bowtie-care-compiler`

- **Nhân sự sở hữu (`Owner`):** `agent_01_brand_architect`
- **Người chấm chéo (`Reviewer`):** `cao`
- **Khóa an toàn (`Red-Line Locks`):** `NO_UNAUTHORIZED_DISCOUNT`, `NO_SSOT_DIRECT_MUTATION`

## Bước 0 — Kiểm Tra Ngữ Cảnh Bộ Não Thương Hiệu (`workspace/brands/<slug>/`)

1. Đọc `dist/brand_context.json`, `ssot/02-products-pricing-margins.md` và `ssot/05-approved-faq-and-proof.md`.

## Quy Trình Thực Thi Chuẩn (`SOP`)

1. Xuất bảng giá cấu trúc cứng `pricing-skus.json` tách biệt khỏi văn bản tự do để `Agent 07` trên `ALL1 Chat` tra giá chính xác 100% từng đồng.
2. Thiết lập quy tắc gộp tin nhắn `3–5 giây` (xử lý thói quen gõ tách nhiều câu ngắn trên Zalo), bộ từ khóa bức xúc/đơn sỉ lớn bật còi chuyển Sale người thật kèm bản tóm tắt đúng 3 dòng.
3. Biên dịch chuỗi chăm sóc tự động theo **Phễu Hình Nơ (`Bowtie`)**: bám đuổi khách im lặng ở `2h` & `20h`; chăm sau mua ở `Ngày 0` -> `Ngày 2 (42h)` -> `Ngày 7 (xin đánh giá thật Advocate)` -> `Ngày [replenishment_cycle_days - 5]` nhắc mua lại khi sắp dùng hết.

## Công Thức Định Lượng & Quy Luật Nghiệp Vụ Cốt Lõi

- Tuân thủ cứng giới hạn cửa sổ nhắn tin nền tảng: quá `24h` trên Facebook Messenger và quá `48h` trên Zalo OA bắt buộc chuyển kênh sang `ZNS` đã duyệt hoặc `Email` / nhắc nhân viên CSKH, tuyệt đối không bắn tin thường trái chính sách gây khóa Page/OA.

## Floor Gate (Điều Kiện Liệt — Vi Phạm Là Trượt Ngay Lập Tức)

- **[LIỆT]** Cấm để lệch dù chỉ 1 đồng giữa `pricing-skus.json` và `ssot/02-products-pricing-margins.md`.
- **[LIỆT]** Cấm xếp lịch gửi tin tự động thường vượt cửa sổ `24h` Messenger hoặc `48h` Zalo OA.

## Rubric 10 Điểm (`Đạt >= 8/10 Mới Chuyển Bước Kế Tiếp`)

1. Bảng giá `pricing-skus.json` khớp tuyệt đối với SSOT qua `Brain Lint` (2đ).
2. Đủ 8 kịch bản cô lập từ chối theo đúng xưng hô thương hiệu (2đ).
3. Cấu hình rõ ngưỡng chuyển người thật và khuôn tóm tắt 3 dòng (2đ).
4. Định tuyến đúng luật cửa sổ 24h FB / 48h Zalo OA / ZNS ở từng điểm chạm Hình Nơ (2đ).
5. Khép kín vòng thu thập đánh giá thật ở Ngày 7 đổ ngược về Bộ Não Tầng 1 (2đ).

## Nâng Cấp Tùy Chọn (`Optional Power-Up`)

- Hỗ trợ đẩy đồng bộ tự động qua REST API ngay khi cổng tích hợp của `ALL1 Chat` sẵn sàng.
