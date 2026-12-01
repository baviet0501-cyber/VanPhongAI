# Quy Trình Kỹ Năng Chuẩn: `SKILL-chot-sale-inbox-8-tu-choi.md` — 07. Chốt Sale & CSKH

1. **Đầu vào bắt buộc:** Đọc `CURRENT_RULES.md`, tra cứu dữ kiện `VERIFIED` trong `office_brain.db` và yêu cầu từ bảng `ops/TASKS_BOARD.md`.
2. **Thực thi chuyên môn:** Trực inbox 2 tầng theo 5 nguyên tắc, xử lý 8 câu từ chối tiếng Việt, nhắc lại tối đa 1 lần sau 24h và chuyển chủ 5 ca nhạy cảm.
3. **Tiêu chí Tự chấm Lớp 1:** Chạy `verify_vietnamese_copy` đạt >= 85/100, kiểm tra đủ nguồn `VERIFIED`, không vượt thẩm quyền Làn Đỏ.
4. **Bàn giao Chấm chéo Lớp 2:** Gửi sang `offer-sales-copywriter` chấm thang `5x2 = 10 điểm` (từ `8/10` mới qua).
