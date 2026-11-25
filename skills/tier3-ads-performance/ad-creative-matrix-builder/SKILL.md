---
name: ad-creative-matrix-builder
description: "Thiết kế Ma trận Thử nghiệm Quảng cáo định danh chuẩn MA-H{1-5}-{A-D} (ghép các chiến thuật Hook với các góc tâm lý PAS/ACCA/Social Proof), tính trần số lượng Ad tối đa theo ngân sách ngày và TCPL."
---

# Skill: `ad-creative-matrix-builder`

- **Nhân sự sở hữu (`Owner`):** `agent_06_ads_performance`
- **Người chấm chéo (`Reviewer`):** `cao`
- **Khóa an toàn (`Red-Line Locks`):** `NO_LIVE_AD_SPEND`

## Bước 0 — Kiểm Tra Ngữ Cảnh Bộ Não Thương Hiệu (`workspace/brands/<slug>/`)

1. Đọc `dist/brand_context.json`, `campaigns/winning_angles.json` và `memory/winning-priors.json`.

## Quy Trình Thực Thi Chuẩn (`SOP`)

1. Tính trần số lượng mẫu quảng cáo tối đa được bật cùng lúc: `MaxActiveAds = floor((DailyBudget * 14) / (2 * TCPL))` để tránh chia nhỏ ngân sách làm kẹt giai đoạn máy học.
2. Phân bổ ngân sách theo chuẩn `80% Scaling CBO` (mẫu đã tốt nghiệp) và `20% Testing CBO` (mẫu thử nghiệm mới).
3. Gán mã định danh bất biến `MA-H{1-5}-{A-D}` vào tên từng mẫu quảng cáo để khi xuất CSV từ Meta Ads Manager có thể truy xuất tự động chính xác từng biến thể Hook.

## Công Thức Định Lượng & Quy Luật Nghiệp Vụ Cốt Lõi

- Ưu tiên lấy các bài đăng tự nhiên trên Fanpage (từ `postUrl` của `Agent 05`) có tỷ lệ giữ chân 24–48h tốt nhất đưa vào test Ads ('Đo trước, chi sau').

## Floor Gate (Điều Kiện Liệt — Vi Phạm Là Trượt Ngay Lập Tức)

- **[LIỆT]** Cấm đề xuất bật số lượng mẫu quảng cáo vượt quá `MaxActiveAds` của ngân sách hiện tại.
- **[LIỆT]** Cấm dùng lại các góc đã nằm trong danh sách `blockedAngles`.

## Rubric 10 Điểm (`Đạt >= 8/10 Mới Chuyển Bước Kế Tiếp`)

1. Tính chính xác trần số lượng Ad và phân bổ 80/20 theo `TCPL` (2đ).
2. Đặt mã định danh `MA-H{1-5}-{A-D}` nhất quán xuyên suốt từ kịch bản tới tên Ad (2đ).
3. Kết hợp đa dạng định dạng (Video ngắn 9:16 + Ảnh tĩnh giải quyết bước ASK) (2đ).
4. Khai thác đúng 70% từ quy luật thắng cũ và 30% góc thử nghiệm mới (2đ).
5. Mọi phương án xuất ra đều khóa trạng thái nháp chờ duyệt (2đ).

## Nâng Cấp Tùy Chọn (`Optional Power-Up`)

- Xuất trực tiếp cấu trúc chiến dịch nháp `status: 'PAUSED'` qua `meta-ads-doctor-and-tcpl-scaler`.
