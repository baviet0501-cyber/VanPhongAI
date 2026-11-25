---
name: kotler-5a-ask-first-comment-and-proof
description: "Giải quyết chính thống khâu ASK (Khách tra cứu bình luận & đánh giá theo mô hình 5A Kotler): soạn Bình luận đầu tiên chính chủ (First-Comment FAQ + Link-in-reply) và thẻ bằng chứng từ khách hàng thật."
---

# Skill: `kotler-5a-ask-first-comment-and-proof`

- **Nhân sự sở hữu (`Owner`):** `agent_05_browser_publisher`
- **Người chấm chéo (`Reviewer`):** `cao`
- **Khóa an toàn (`Red-Line Locks`):** `NO_FAKE_CROWD_SEEDING`, `NO_UNAPPROVED_PUBLISH`

## Bước 0 — Kiểm Tra Ngữ Cảnh Bộ Não Thương Hiệu (`workspace/brands/<slug>/`)

1. Đọc `ssot/05-approved-faq-and-proof.md` và top câu hỏi khách hay lăn tăn nhất trong `memory/voc-bank.json` (`VOC-O*`).

## Quy Trình Thực Thi Chuẩn (`SOP`)

1. Chọn đúng 3 băn khoăn lớn nhất mà người mua Việt thường vào phần bình luận để dò hỏi (VD: đối tượng nhạy cảm dùng được không, đổi trả thế nào, giá công khai bao nhiêu).
2. Soạn Bình luận đầu tiên dưới tư cách chính thức của Fanpage giải đáp ngắn gọn minh bạch 3 câu đó kèm link tra cứu/đặt hàng (`Link-in-reply`).
3. Trích dẫn bằng chứng kiểm định hoặc phản hồi khách hàng thật đã được phép công bố từ nửa phải Hình Nơ (`ADVOCATE`) để củng cố niềm tin tự nhiên.

## Công Thức Định Lượng & Quy Luật Nghiệp Vụ Cốt Lõi

- Đưa link xuống bình luận đầu tiên giúp bảo toàn `30%–50%` lượt hiển thị tự nhiên so với gắn link ngoài trên caption chính.

## Floor Gate (Điều Kiện Liệt — Vi Phạm Là Trượt Ngay Lập Tức)

- **[LIỆT]** Tuyệt đối cấm giả danh nhiều tài khoản khách hàng lạ để tự hỏi tự khen (`NO_FAKE_CROWD_SEEDING`).
- **[LIỆT]** Cấm trích dẫn chứng nhận hoặc đánh giá chưa có thật trong `ssot/05-approved-faq-and-proof.md`.

## Rubric 10 Điểm (`Đạt >= 8/10 Mới Chuyển Bước Kế Tiếp`)

1. Giải đáp trúng 3 nghi vấn sát sườn nhất của khách ở bước `ASK` (2đ).
2. Trình bày gọn gàng, minh bạch dưới danh nghĩa chính thức của thương hiệu (2đ).
3. Áp dụng chuẩn kỹ thuật `Link-in-reply` tối ưu phân phối (2đ).
4. 100% bằng chứng trích dẫn đều xác thực từ SSOT (2đ).
5. Không vi phạm từ cấm pháp lý ngành (2đ).

## Nâng Cấp Tùy Chọn (`Optional Power-Up`)

- Tự động đính kèm vào mọi lệnh xuất bản của `authorized-multipage-publisher`.
