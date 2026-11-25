---
name: hook-18-tactics-and-5-variants
description: "Động cơ thiết kế câu mở đầu 3 giây theo 18 chiến thuật thực chiến, nhân bản mặc định 5 biến thể Hook cho mỗi kịch bản gốc và kiểm định cứng Luật Không Trùng Lặp 3 Kênh (Hình ≠ Tiếng ≠ Chữ)."
---

# Skill: `hook-18-tactics-and-5-variants`

- **Nhân sự sở hữu (`Owner`):** `agent_03_content_matrix`
- **Người chấm chéo (`Reviewer`):** `cao`
- **Khóa an toàn (`Red-Line Locks`):** `NO_UNAPPROVED_PUBLISH`

## Bước 0 — Kiểm Tra Ngữ Cảnh Bộ Não Thương Hiệu (`workspace/brands/<slug>/`)

1. Đọc `dist/brand_context.json`, `memory/winning-priors.json` và `memory/gold-samples/` để bắt đúng gu câu mở đầu của Chủ doanh nghiệp.

## Quy Trình Thực Thi Chuẩn (`SOP`)

1. Chọn 5 chiến thuật khác biệt trong 18 chiến thuật Hook (VD: `Con số chi phí lỗ ngầm`, `Phản trực giác có cơ sở`, `Mốc thời gian cụ thể`, `Sai lầm phổ biến`, `Tình huống điểm mặt đúng cảnh đời thực`).
2. Thiết kế đồng bộ 3 lớp cho mỗi biến thể Hook 0–3s theo `Luật Không Trùng Lặp 3 Kênh`: Hành động hình ảnh (`visualOpen`), Câu nói lồng tiếng (`ttsOpen`) và Chữ nổi (`onscreenOpen`) bổ sung thông tin cho nhau chứ không đọc lại y nguyên chữ trên màn hình.
3. Viết đoạn cầu nối `On-Ramp (3–15s)` nối mượt từ Hook vào cơ chế sản phẩm để chống tụt người xem sau giây thứ 3.

## Công Thức Định Lượng & Quy Luật Nghiệp Vụ Cốt Lõi

- Độ trùng lặp từ vựng giữa cặp bất kỳ trong (`visualOpen`, `ttsOpen`, `onscreenOpen`) bắt buộc `<= 60%`.
- Tuyệt đối cấm chào hỏi mở đầu ('Xin chào các bạn, hôm nay mình sẽ...').

## Floor Gate (Điều Kiện Liệt — Vi Phạm Là Trượt Ngay Lập Tức)

- **[LIỆT]** Trượt ngay nếu sinh dưới 5 biến thể Hook hoặc lặp cùng 1 chiến thuật.
- **[LIỆT]** Trượt ngay nếu dính từ cấm pháp lý hoặc nhịp câu 'Không phải X mà là Y'.

## Rubric 10 Điểm (`Đạt >= 8/10 Mới Chuyển Bước Kế Tiếp`)

1. Đủ 5 biến thể thuộc 5 góc tâm lý khác nhau để test Meta Ads (2đ).
2. Đạt chuẩn Luật Không Trùng Lặp 3 Kênh (`<= 60%` từ trùng) (2đ).
3. Câu đọc tự nhiên dưới 15 chữ cho 3 giây đầu, dễ đọc thành tiếng (2đ).
4. Đoạn `On-Ramp 3–15s` giữ đúng lời hứa của Hook, không giật tít lừa người xem (2đ).
5. Sạch 100% qua cổng `lint_copy_gates` (2đ).

## Nâng Cấp Tùy Chọn (`Optional Power-Up`)

- Đẩy thẳng 5 biến thể Hook vào `workflow-storyboard-packager` để `ALL1 WorkFlow` xuất hàng loạt 5 video test.
