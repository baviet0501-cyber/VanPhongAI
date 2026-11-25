---
name: cao-audit-lessons-and-roi
description: "Kiểm toán định kỳ, họp Retro 1/5 và vệ sinh Bộ Não Brand: tổng hợp báo cáo 1 màn hình, kết tinh bài học mới, đánh dấu [ĐÃ THAY THẾ] giữ lịch sử số liệu và nén ký ức tiết kiệm token."
---

# Skill: `cao-audit-lessons-and-roi`

- **Nhân sự sở hữu (`Owner`):** `cao`
- **Người chấm chéo (`Reviewer`):** `human_owner`
- **Khóa an toàn (`Red-Line Locks`):** `NO_SSOT_DIRECT_MUTATION`, `NO_LIVE_AD_SPEND`

## Bước 0 — Kiểm Tra Ngữ Cảnh Bộ Não Thương Hiệu (`workspace/brands/<slug>/`)

1. Đọc `campaigns/tasks.json`, `campaigns/pending-approvals/`, `memory/winning-priors.json` và `memory/lessons-and-checks.md`.

## Quy Trình Thực Thi Chuẩn (`SOP`)

1. Lập Báo cáo Điều hành gọn 1 màn hình gồm đúng 4 khối: `Xong hôm nay (<=5 dòng)` · `Đang kẹt` · `Chờ Chủ duyệt` · `Ưu tiên tiếp theo`.
2. Họp `Retro 1/5`: Tách các lỗi lặp lại thành 2 nhóm — lỗi cơ học chuyển vào script kiểm tra tự động; lỗi phán đoán lặp đủ 3 lần đề xuất qua `cao-skill-factory`.
3. Vệ sinh lịch sử chính sách/giá cũ: lưu bản sao vào `.history/YYYY-MM-DD/` và gắn nhãn `[ĐÃ THAY THẾ YYYY-MM-DD]` mà không xóa con số hay đường dẫn gốc.

## Công Thức Định Lượng & Quy Luật Nghiệp Vụ Cốt Lõi

- Đo hiệu quả theo `Chi phí / Đầu việc hoàn thành đạt chuẩn` và số giờ nhân sự tiết kiệm thực tế, không tính theo số dòng chữ sinh ra.

## Floor Gate (Điều Kiện Liệt — Vi Phạm Là Trượt Ngay Lập Tức)

- **[LIỆT]** Cấm tự xóa số liệu lịch sử hoặc URL bằng chứng khi nén bộ nhớ.
- **[LIỆT]** Cấm tự duyệt các đề xuất đang nằm trong `campaigns/pending-approvals/`.

## Rubric 10 Điểm (`Đạt >= 8/10 Mới Chuyển Bước Kế Tiếp`)

1. Báo cáo đúng khuôn 4 mục ngắn gọn dễ quyết định trong 60 giây (2đ).
2. Phân loại chính xác lỗi cơ học vs lỗi phán đoán (2đ).
3. Bảo toàn 100% con số, SKU và link nguồn khi gắn nhãn `[ĐÃ THAY THẾ]` (2đ).
4. Gom gọn danh mục chờ Chủ duyệt không bỏ sót (2đ).
5. Đề xuất đúng trọng tâm khai thác 70% góc thắng tuần tới (2đ).

## Nâng Cấp Tùy Chọn (`Optional Power-Up`)

- Kết hợp dữ liệu đối soát từ `real-cash-sepay-and-roi-reconciler` để gắn doanh thu tiền thật vào báo cáo tuần.
