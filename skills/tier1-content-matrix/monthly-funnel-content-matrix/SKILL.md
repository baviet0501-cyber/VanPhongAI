---
name: monthly-funnel-content-matrix
description: "Lập ma trận lịch nội dung 30 ngày tự động điều phối theo 12 Mô Hình Phễu của ngành (TOFU-MOFU-BOFU, See-Think-Do-Care, RARRA, PAS/ACCA/DAGMAR) và quy tắc 70% góc thắng / 30% thử nghiệm."
---

# Skill: `monthly-funnel-content-matrix`

- **Nhân sự sở hữu (`Owner`):** `agent_03_content_matrix`
- **Người chấm chéo (`Reviewer`):** `cao`
- **Khóa an toàn (`Red-Line Locks`):** `NO_UNAPPROVED_PUBLISH`, `NO_SSOT_DIRECT_MUTATION`

## Bước 0 — Kiểm Tra Ngữ Cảnh Bộ Não Thương Hiệu (`workspace/brands/<slug>/`)

1. Đọc `dist/brand_context.json` (`funnelBlueprint`), `campaigns/winning_angles.json` và `memory/winning-priors.json`.

## Quy Trình Thực Thi Chuẩn (`SOP`)

1. Áp đúng tỷ trọng tầng phễu trong `funnelBlueprint.stageWeights` (VD: `40% TOFU - 35% MOFU - 25% BOFU` hoặc `35% See - 30% Think - 20% Do - 15% Care`).
2. Áp quy tắc tự học `70/30`: nếu `winning-priors.json` đã có mẫu thắng, dành 70% lịch khai thác biến thể từ quy luật thắng đó và 30% thử góc mới.
3. Bố trí xen kẽ tuyến bài giải quyết bước `ASK` (5A Kotler): `FAQ Card`, `Bảng so sánh cơ chế`, `Hướng dẫn dùng thực tế` để khách vào tường Fanpage thấy ngay bằng chứng uy tín.

## Công Thức Định Lượng & Quy Luật Nghiệp Vụ Cốt Lõi

- Không xếp quá 2 bài bán hàng trực diện (`BOFU / Do`) liên tiếp nhau làm tụt tương tác tự nhiên của Page.

## Floor Gate (Điều Kiện Liệt — Vi Phạm Là Trượt Ngay Lập Tức)

- **[LIỆT]** Cấm lập lịch trái với mô hình phễu ngành đã khóa trong `brand_context.json`.
- **[LIỆT]** Cấm đưa các tiêu đề dính văn mẫu AI hoặc từ cấm `Nghị định 38` vào lịch.

## Rubric 10 Điểm (`Đạt >= 8/10 Mới Chuyển Bước Kế Tiếp`)

1. Khớp chính xác tỷ lệ phân bổ các tầng phễu của ngành (2đ).
2. Mỗi bài đều gắn rõ 1 mã nỗi đau `VOC-*` và 1 khung thuyết phục (`PAS/ACCA/DAGMAR/AIDA`) (2đ).
3. Áp dụng đúng tỷ lệ 70% khai thác góc thắng / 30% khám phá mới (2đ).
4. Có đủ tuyến bài nuôi dưỡng bước `ASK` và hậu mãi `Care` (2đ).
5. 100% tiêu đề cụ thể, không sáo rỗng văn mẫu AI (2đ).

## Nâng Cấp Tùy Chọn (`Optional Power-Up`)

- Chuyển trực tiếp danh mục bài video sang `hook-18-tactics-and-5-variants` và `workflow-storyboard-packager`.
