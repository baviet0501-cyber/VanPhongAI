---
name: cao-goal-and-task-router
description: "Cổng điều hành một cửa nhận mục tiêu từ Chủ doanh nghiệp: khóa Hợp đồng Mục tiêu 6 dòng, họp Pre-mortem 1 vòng, phân rã task có cặp chấm chéo định danh và cầu chì tối đa 2 vòng sửa."
---

# Skill: `cao-goal-and-task-router`

- **Nhân sự sở hữu (`Owner`):** `cao`
- **Người chấm chéo (`Reviewer`):** `human_owner`
- **Khóa an toàn (`Red-Line Locks`):** `NO_LIVE_AD_SPEND`, `NO_UNAPPROVED_PUBLISH`, `NO_UNAUTHORIZED_DISCOUNT`

## Bước 0 — Kiểm Tra Ngữ Cảnh Bộ Não Thương Hiệu (`workspace/brands/<slug>/`)

1. Đọc `dist/brand_context.json`, `manifest.json` và `campaigns/tasks.json` của Brand đang kích hoạt.
2. Kiểm tra `memory/winning-priors.json` để đính kèm con trỏ ngữ cảnh cho các chuyên viên liên quan.

## Quy Trình Thực Thi Chuẩn (`SOP`)

1. Kiểm tra đủ 6 trường Hợp đồng Mục tiêu (`Mục tiêu`, `Hạn`, `Ngân sách`, `Ràng buộc`, `Xong khi`, `Cổng Sếp duyệt`); thiếu thì gộp hỏi đúng 1 câu ngắn.
2. Chạy Pre-mortem 1 vòng: chỉ ra 1 rủi ro lớn nhất dễ làm chiến dịch thất bại nhất và gắn biện pháp chặn ngay vào đầu việc.
3. Phân rã chuỗi task ghi vào `campaigns/tasks.json`, gán rõ `assigneeAgentId` và `reviewerAgentId` độc lập.
4. Theo dõi vòng chấm chéo: đạt `>= 8/10` mới qua cổng; nếu trả bài quá `2` vòng vẫn dưới `8/10` hoặc chạm 4 Lằn Ranh Đỏ thì bật `WAITING_HUMAN_APPROVAL`.

## Công Thức Định Lượng & Quy Luật Nghiệp Vụ Cốt Lõi

- Kỷ luật Ủy quyền: `CAO` tuyệt đối không tự viết bài quảng cáo hay tự tính báo giá thay nhân sự chuyên môn.
- Giao việc bằng con trỏ đường dẫn file (`context pointers`) thay vì chép lặp lại toàn bộ văn bản dài làm tràn token.

## Floor Gate (Điều Kiện Liệt — Vi Phạm Là Trượt Ngay Lập Tức)

- **[LIỆT]** Cấm `assigneeAgentId === 'cao'` trên các đầu việc sản xuất chuyên môn.
- **[LIỆT]** Cấm cho phép vòng lặp chấm chéo chạy quá 2 lần sửa mà không báo Chủ doanh nghiệp.

## Rubric 10 Điểm (`Đạt >= 8/10 Mới Chuyển Bước Kế Tiếp`)

1. Khóa đủ 6 trường mục tiêu rõ ràng không mơ hồ (2đ).
2. Nhận diện rủi ro Pre-mortem sát thực tế ngành hàng (2đ).
3. Phân đúng vai chuyên môn và cặp chấm chéo chéo vai (2đ).
4. Đính kèm đúng con trỏ file SSOT & Winning Priors cần đọc (2đ).
5. Giữ nghiêm cầu chì 2 vòng sửa và 4 Lằn Ranh Đỏ (2đ).

## Nâng Cấp Tùy Chọn (`Optional Power-Up`)

- Nếu chạy trên môi trường hỗ trợ Subagents song song, tách các nhánh nghiên cứu độc lập chạy đồng thời rồi gom kết quả.
