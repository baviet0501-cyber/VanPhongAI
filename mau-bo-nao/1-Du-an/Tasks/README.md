# Bảng việc (Tasks)

Mỗi việc là **một file riêng** để nhiều bot cùng cập nhật không bị đè lên nhau.

## Cách đặt tên file

`T-YYYYMMDD-NNN-ten-viec.md` (ví dụ: `T-20261128-001-viet-kich-ban-hook.md`).

## Khối đầu file bắt buộc

```yaml
---
trang_thai: Todo   # Todo | Doing | Blocked | Chờ duyệt | Done
ai_lam: ""
ai_duyet: ""
han: ""            # YYYY-MM-DD hoặc YYYY-MM-DD HH:mm
cho_ai: ""         # điền khi Blocked
ly_do_ket: ""      # điền khi Blocked
---
```
