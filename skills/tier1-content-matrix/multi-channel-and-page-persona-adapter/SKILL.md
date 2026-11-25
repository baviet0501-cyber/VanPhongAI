---
name: multi-channel-and-page-persona-adapter
description: "Biến thiên ngữ nghĩa sâu sắc từ 1 nội dung gốc sang đa nền tảng (Facebook, TikTok, Zalo, LinkedIn/Web) và hệ thống Đa Fanpage Chuyên Đề / Chi Nhánh chính danh không trùng lặp."
---

# Skill: `multi-channel-and-page-persona-adapter`

- **Nhân sự sở hữu (`Owner`):** `agent_03_content_matrix`
- **Người chấm chéo (`Reviewer`):** `agent_05_browser_publisher`
- **Khóa an toàn (`Red-Line Locks`):** `NO_UNAPPROVED_PUBLISH`, `NO_FAKE_CROWD_SEEDING`

## Bước 0 — Kiểm Tra Ngữ Cảnh Bộ Não Thương Hiệu (`workspace/brands/<slug>/`)

1. Đọc `dist/brand_context.json` (`officialPages` và `voiceAndVisuals`).

## Quy Trình Thực Thi Chuẩn (`SOP`)

1. Với mỗi Fanpage chuyên đề/chi nhánh chính thức của doanh nghiệp, viết lại góc mở bài, ví dụ minh họa và cách dẫn dắt đúng `personaRole` của trang đó (không dùng cách đảo từ cơ học nông cạn).
2. Tách toàn bộ đường link bán hàng/trang đích ra khỏi thân bài chính và đưa xuống trường `firstCommentWithLinkAndFaq` (`Link-in-reply`) để tránh bị thuật toán bóp 30–50% lượt tiếp cận tự nhiên.

## Công Thức Định Lượng & Quy Luật Nghiệp Vụ Cốt Lõi

- Hai phiên bản đăng lên 2 Fanpage cùng hệ thống phải khác nhau về cấu trúc mở bài và góc ví dụ, giữ đồng nhất 100% bảng giá và chính sách bảo hành.

## Floor Gate (Điều Kiện Liệt — Vi Phạm Là Trượt Ngay Lập Tức)

- **[LIỆT]** Cấm để link ngoài trực tiếp trong thân bài đăng Facebook khi chưa có yêu cầu đặc biệt.
- **[LIỆT]** Cấm làm sai lệch giá hoặc điều khoản bảo hành khi biến thiên nội dung.

## Rubric 10 Điểm (`Đạt >= 8/10 Mới Chuyển Bước Kế Tiếp`)

1. Mỗi phiên bản mang đúng sắc thái của từng kênh / từng Fanpage chuyên đề (2đ).
2. Áp dụng chuẩn kỹ thuật tách link xuống bình luận đầu tiên (2đ).
3. Giữ chính xác 100% thông số sản phẩm & giá theo SSOT (2đ).
4. Câu chữ tự nhiên như biên tập viên thật viết riêng cho từng tệp (2đ).
5. Vượt qua kiểm tra chống văn mẫu AI và từ cấm pháp lý (2đ).

## Nâng Cấp Tùy Chọn (`Optional Power-Up`)

- Xuất thẳng gói nội dung sang `authorized-multipage-publisher` để hẹn lịch trên `All1 Browser`.
