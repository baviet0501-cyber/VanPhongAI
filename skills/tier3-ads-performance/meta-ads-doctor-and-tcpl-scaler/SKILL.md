---
name: meta-ads-doctor-and-tcpl-scaler
description: "Đọc dữ liệu thực tế từ tài khoản Meta Ads (CSV hoặc Marketing API Read-Only), bắt bệnh đa biến bằng Ads Doctor, chạy cây quyết định cắt lỗ/tốt nghiệp 2 giai đoạn theo TCPL và tạo nháp chiến dịch khóa cứng PAUSED."
---

# Skill: `meta-ads-doctor-and-tcpl-scaler`

- **Nhân sự sở hữu (`Owner`):** `agent_06_ads_performance`
- **Người chấm chéo (`Reviewer`):** `cao`
- **Khóa an toàn (`Red-Line Locks`):** `NO_LIVE_AD_SPEND`, `NO_SSOT_DIRECT_MUTATION`

## Bước 0 — Kiểm Tra Ngữ Cảnh Bộ Não Thương Hiệu (`workspace/brands/<slug>/`)

1. Đọc `dist/brand_context.json` để lấy `expectedGrossMarginVnd` và đọc `campaigns/ad-matrix.json`.

## Quy Trình Thực Thi Chuẩn (`SOP`)

1. Nạp dữ liệu từ file CSV xuất trên Meta Ads Manager (hỗ trợ cả cột tiếng Việt & tiếng Anh) hoặc gọi Graph API ở chế độ `Read-Only`.
2. Chẩn đoán từng mẫu bằng `Ads Doctor` (`WEAK_3S_HOOK`, `HOOK_CLICKBAIT_BODY_MISMATCH`, `OFFER_OR_LP_BOTTLENECK`, `AUDIENCE_SATURATION_FATIGUE`, `HIGH_CPM`).
3. Áp cây quyết định 2 giai đoạn: kiểm tra kẹt phân phối Ngày 7 -> cổng thống kê `3x TCPL` -> tỷ lệ Lead đạt chuẩn `>= 40%` -> ngưỡng cắt lỗ `1.5x TCPL` -> 5 tiêu chí tốt nghiệp sang `Scaling CBO`.
4. Tự động ghi kết quả thắng/thua về `memory/winning-priors.json` để `Agent 03` thông minh hơn ngay ở lô kịch bản kế tiếp.

## Công Thức Định Lượng & Quy Luật Nghiệp Vụ Cốt Lõi

- Luật bảo vệ sống còn: Không bao giờ tắt mẫu đang mang về đơn khi chưa có mẫu thay thế chờ sẵn (`HOLD_NO_REPLACEMENT_YET`); không sửa trực tiếp vào mẫu đang chạy tốt; tốc độ tăng ngân sách tối đa `+20% mỗi 5 ngày`.
- Mọi báo cáo bắt buộc tách 3 mục: `[DỮ KIỆN CÓ NGUỒN]` · `[GIẢ THUYẾT ĐỀ XUẤT]` · `[DỮ LIỆU ĐANG THIẾU]`.

## Floor Gate (Điều Kiện Liệt — Vi Phạm Là Trượt Ngay Lập Tức)

- **[LIỆT]** Cấm tuyệt đối tạo hoặc chỉnh sửa chiến dịch sang trạng thái `ACTIVE` (chỉ được phép xuất bản nháp `status: 'PAUSED'`).
- **[LIỆT]** Cấm sinh giá trị `NaN` hoặc kết luận cắt lỗ vội vàng khi chi tiêu chưa đủ `3x TCPL` (trừ lỗi kẹt phân phối Ngày 7).

## Rubric 10 Điểm (`Đạt >= 8/10 Mới Chuyển Bước Kế Tiếp`)

1. Đọc chuẩn xác số liệu CSV/API không sai lệch đơn vị tiền tệ (2đ).
2. Bắt đúng nguyên nhân gốc rễ theo tỷ lệ Hook 3s, CTR, CVR và Frequency (2đ).
3. Áp đúng cây quyết định `TCPL` và luật giữ mẫu khi chưa có thay thế (2đ).
4. Cập nhật chính xác bài học định lượng vào `winning-priors.json` (2đ).
5. Giữ nghiêm khóa an toàn `status: 'PAUSED'` và cổng chờ Chủ duyệt (2đ).

## Nâng Cấp Tùy Chọn (`Optional Power-Up`)

- Kết nối trực tiếp `META_ADS_ACCESS_TOKEN` quyền chỉ đọc `ads_read` trong `workspace/brands/<slug>/.env`.
