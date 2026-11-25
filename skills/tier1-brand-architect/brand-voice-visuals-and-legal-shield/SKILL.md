---
name: brand-voice-visuals-and-legal-shield
description: "Thiết lập Quy chuẩn Giọng văn Thương hiệu, Bảng mã màu/Giọng đọc cho ALL1 WorkFlow và Khiên chặn từ cấm pháp lý Việt Nam (Nghị định 38/2021/NĐ-CP & Chính sách Meta/TikTok)."
---

# Skill: `brand-voice-visuals-and-legal-shield`

- **Nhân sự sở hữu (`Owner`):** `agent_01_brand_architect`
- **Người chấm chéo (`Reviewer`):** `cao`
- **Khóa an toàn (`Red-Line Locks`):** `NO_SSOT_DIRECT_MUTATION`, `NO_UNAPPROVED_PUBLISH`

## Bước 0 — Kiểm Tra Ngữ Cảnh Bộ Não Thương Hiệu (`workspace/brands/<slug>/`)

1. Đọc `ssot/04-brand-voice-and-visuals.md` và `ssot/05-approved-faq-and-proof.md`.

## Quy Trình Thực Thi Chuẩn (`SOP`)

1. Khóa cặp đại từ xưng hô nhất quán trên mọi điểm chạm (Bài đăng Fanpage, Video `ALL1 WorkFlow`, Tư vấn `ALL1 Chat`).
2. Khóa 3 mã màu Hex (`primary`, `accent`, `background`) đạt độ tương phản chữ `>= 4.5:1` trên màn hình dọc điện thoại và mã giọng đọc TTS.
3. Kích hoạt mức khiên pháp lý (`R1_STRICT` cho Mỹ phẩm/Y tế/TPCN/Tài chính/BĐS hoặc `R2_STANDARD`) kèm bảng cách viết chuyển đổi thay thế cho từng nhóm từ cấm `Nghị định 38`.

## Công Thức Định Lượng & Quy Luật Nghiệp Vụ Cốt Lõi

- Mọi khẳng định so sánh nhất ('số 1', 'tốt nhất') hoặc cam kết y tế ('trị dứt điểm', 'đặc trị', 'khỏi 100%') đều bị chặn tự động trừ khi có số giấy phép lưu trong `approvedLegalExceptions`.

## Floor Gate (Điều Kiện Liệt — Vi Phạm Là Trượt Ngay Lập Tức)

- **[LIỆT]** Cấm để lọt câu mẫu minh họa của chính thương hiệu bị trượt `lint_copy_gates`.
- **[LIỆT]** Cấm chọn cặp màu chữ và nền không đọc nổi trên màn hình di động.

## Rubric 10 Điểm (`Đạt >= 8/10 Mới Chuyển Bước Kế Tiếp`)

1. Xưng hô & tông giọng tách biệt rõ cá tính thương hiệu (2đ).
2. Bảng màu Hex & quy tắc chữ nổi video 9:16 rõ ràng cho `ALL1 WorkFlow` (2đ).
3. Danh sách từ cấm phủ kín rủi ro khóa tài khoản quảng cáo ngành đó (2đ).
4. Cung cấp cụm từ thay thế hợp pháp mà vẫn giữ lực thuyết phục (2đ).
5. Vượt qua 100% phép thử `lint_copy_gates` (2đ).

## Nâng Cấp Tùy Chọn (`Optional Power-Up`)

- Tự động xuất cấu hình màu và giọng đọc vào khối `brandVisualOverlay` khi đẩy lô kịch bản sang `ALL1 WorkFlow`.
