---
name: brand-positioning-and-unit-economics
description: "Định vị điểm khác biệt độc nhất (April Dunford Positioning) kết hợp giải phẫu toán học biên lợi nhuận gộp thực tế tại Việt Nam (trừ phí sàn Shopee/TikTok, thuế 1.5% và tổn thất đơn hoàn COD)."
---

# Skill: `brand-positioning-and-unit-economics`

- **Nhân sự sở hữu (`Owner`):** `agent_01_brand_architect`
- **Người chấm chéo (`Reviewer`):** `cao`
- **Khóa an toàn (`Red-Line Locks`):** `NO_UNAUTHORIZED_DISCOUNT`, `NO_SSOT_DIRECT_MUTATION`

## Bước 0 — Kiểm Tra Ngữ Cảnh Bộ Não Thương Hiệu (`workspace/brands/<slug>/`)

1. Đọc `ssot/01-business-and-usp.md` và `ssot/02-products-pricing-margins.md` của Brand đang mở.

## Quy Trình Thực Thi Chuẩn (`SOP`)

1. Xác định Giải pháp thay thế thực sự mà khách hàng đang dùng nếu không mua của bạn (không chỉ đối thủ cùng ngành mà cả thói quen cũ).
2. Cô lập thuộc tính khác biệt có cơ chế chứng minh được và chuyển thành tuyên bố `USP` gắn với kết quả đo lường cụ thể.
3. Gọi công cụ `calc_unit_economics` tính chính xác `Lãi gộp kỳ vọng / đơn đặt` cho từng mã SKU sau khi trừ phí sàn, thuế `1.5%`, đóng gói và tỉ lệ hoàn COD.
4. Khóa trần `TCPL` an toàn cho từng dòng sản phẩm để truyền sang `Agent 06`.

## Công Thức Định Lượng & Quy Luật Nghiệp Vụ Cốt Lõi

- Công thức bắt buộc: `ExpectedGM = (1 - r_hoàn) * (Giá_thu - Vốn - Phí_sàn - Thuế - Đóng_gói) - r_hoàn * (Cước_hoàn + Hư_hộp)`.
- Cấm tính lãi gộp ngây thơ bằng `Giá bán - Giá vốn` đối với hàng giao vận COD hoặc bán trên sàn TMĐT.

## Floor Gate (Điều Kiện Liệt — Vi Phạm Là Trượt Ngay Lập Tức)

- **[LIỆT]** Cấm dùng từ sáo rỗng ('chất lượng hàng đầu', 'uy tín số 1') làm USP.
- **[LIỆT]** Cấm tự ý đề xuất giảm giá bán làm âm biên lợi nhuận sau hoàn COD.

## Rubric 10 Điểm (`Đạt >= 8/10 Mới Chuyển Bước Kế Tiếp`)

1. Chỉ rõ giải pháp thay thế thực tế khách đang dùng (2đ).
2. Tuyên bố USP nêu rõ cơ chế tạo kết quả cụ thể (2đ).
3. Tính đúng 100% biên lãi gộp kỳ vọng sau hoàn COD & phí sàn (2đ).
4. Khóa đúng gói Phễu ngành (`PACK #01..#05` / `CUSTOM_HYBRID`) (2đ).
5. Xác định ngưỡng `TCPL` khả thi bảo vệ dòng tiền mặt (2đ).

## Nâng Cấp Tùy Chọn (`Optional Power-Up`)

- Đồng bộ kết quả vào `dist/brand_context.json` ngay sau khi Chủ doanh nghiệp xác nhận bảng giá.
