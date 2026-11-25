---
name: author-comment-reply-6-tier
description: "Phân loại bình luận khách hàng thật dưới bài đăng/Ads theo 6 bậc ưu tiên và soạn câu trả lời dưới tư cách thương hiệu có chiều sâu chuyên môn, biến khu vực bình luận thành bằng chứng uy tín sống."
---

# Skill: `author-comment-reply-6-tier`

- **Nhân sự sở hữu (`Owner`):** `agent_05_browser_publisher`
- **Người chấm chéo (`Reviewer`):** `cao`
- **Khóa an toàn (`Red-Line Locks`):** `NO_UNAUTHORIZED_DISCOUNT`, `NO_FAKE_CROWD_SEEDING`

## Bước 0 — Kiểm Tra Ngữ Cảnh Bộ Não Thương Hiệu (`workspace/brands/<slug>/`)

1. Đọc `dist/brand_context.json` và `dist/all1-chat-kb/objection-and-faq-playbook.md`.

## Quy Trình Thực Thi Chuẩn (`SOP`)

1. Phân loại mỗi bình luận vào 6 bậc: (1) Để lại SĐT/Mua ngay -> bật `hideCommentForPrivacy: true` chống đối thủ cướp số, (2) Hỏi chuyên môn/cách dùng, (3) Băn khoăn giá/so sánh, (4) Khiếu nại/bức xúc -> bật `escalateToHuman: true`, (5) Khen ngợi thật, (6) Spam/rác.
2. Soạn câu trả lời công khai có giá trị thông tin thật cho người đọc sau cùng xem (tránh kiểu trả lời robot rập khuôn 'Check ib shop nhé' cho mọi câu hỏi chuyên môn).

## Công Thức Định Lượng & Quy Luật Nghiệp Vụ Cốt Lõi

- 100% bình luận chứa số điện thoại của khách trên Fanpage phải bật cờ ẩn tự động ngay lập tức để bảo vệ dữ liệu khách hàng.

## Floor Gate (Điều Kiện Liệt — Vi Phạm Là Trượt Ngay Lập Tức)

- **[LIỆT]** Cấm đôi co gay gắt công khai với khách hàng đang bức xúc; phải ghi nhận lịch sự và chuyển nhân sự thật xử lý.
- **[LIỆT]** Cấm tự hứa mức giảm giá ngoài bảng giá SSOT.

## Rubric 10 Điểm (`Đạt >= 8/10 Mới Chuyển Bước Kế Tiếp`)

1. Phân đúng bậc ưu tiên 1–6 cho từng bình luận (2đ).
2. Bảo vệ 100% bình luận lộ SĐT của khách hàng (2đ).
3. Câu trả lời công khai thể hiện rõ chuyên môn và giọng văn thương hiệu (2đ).
4. Bật cờ chuyển người thật chính xác với ca khiếu nại/đơn sỉ lớn (2đ).
5. Không lộ dấu vết trả lời tự động sáo rỗng (2đ).

## Nâng Cấp Tùy Chọn (`Optional Power-Up`)

- Đẩy các câu hỏi mới lặp lại nhiều dưới bài Ads về kho `voc-bank.json` của Tầng 1.
