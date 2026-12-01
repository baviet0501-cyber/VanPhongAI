---
name: chot-ca-ban-giao
description: Chốt ca làm việc, vượt qua Phép thử Mất trí nhớ (Amnesia Test) và cập nhật bảng trạng thái Blackboard trước khi đóng phiên hoặc chạy /compact.
---

# Quy Trình Chốt Ca & Bàn Giao Chống Quên (`/chot-ca-ban-giao`)

Thực hiện 4 bước sau trước khi kết thúc phiên làm việc hoặc khi hội thoại đã kéo dài:
1. **Phép thử Mất trí nhớ (The Amnesia Test):** Tự hỏi *"Nếu ngày mai một Agent mới hoàn toàn mở dự án này lên mà không đọc được lịch sử chat hôm nay, nó có biết chính xác việc đang dừng ở đâu, con số nào đã chốt và bước tiếp theo là gì không?"*
2. **Lưu Sự thật & Quyết định Mới:** Với mọi thông số, quyết định hoặc insight mới phát sinh trong ca, gọi `memory_remember(...)` (kèm `subject_key` nếu là cập nhật thay thế thông tin cũ).
3. **Cập nhật Bảng Trạng thái Chung:** Gọi `save_handoff(department=..., working_on=..., completed=..., blocked_by=..., next_steps=...)` để đồng bộ ra `ops/STATE.md`.
4. **Lưu Phiên bản Git An toàn:** Chỉ commit đúng các tệp thuộc phạm vi nhiệm vụ vừa làm (`git commit <danh-sach-file>`).
