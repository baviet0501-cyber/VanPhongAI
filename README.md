# AI Office Starter Kit (Ấn Bản Tiếng Việt Tối Ưu Cho Gói Claude 20x / Ultra)

Bộ khung khởi tạo hoàn chỉnh cho mô hình **"Văn Phòng AI Đa Đội Nhóm" (Ban Điều hành, Research, Chiến lược Marketing, Content Studio, Kiểm định QA & Phân tích Hiệu suất)**, được thiết kế để:
1. **Triệt tiêu 100% bệnh "hay quên"** (nhờ SQLite FTS5 khử dấu + khử chữ `đ/Đ`, cơ chế tự động đóng hiệu lực thông tin cũ `subject_key`, đồng bộ kho Wiki Obsidian chuẩn UTF-8 NFC, và Khiên Hook `PreCompact` + `SessionStart`).
2. **Khai thác hợp lệ & tối ưu 100% gói Claude 20x (nay là Claude Ultra \$200/tháng)** với phân tầng Opus / Sonnet, `subagentPromptCacheTtl: "1h"`, và **\$0 chi phí API bắt buộc bên ngoài**.
3. **"Train" nhân sự AI thực chiến** qua công cụ đối chiếu bản sửa của CEO (`learn_from_feedback` kèm Cổng tin cậy `N >= 2`), sổ cái sự thật `ops/FACT_LEDGER.md`, và bộ lọc chống văn mẫu AI tiếng Việt (`verify_vietnamese_copy`).

---

## Khởi Chạy Nhanh Trong 3 Bước

### Bước 1: Điền thông tin doanh nghiệp vào 1 trang duy nhất
Mở file `CURRENT_RULES.md` và điền mục tiêu 90 ngày, chân dung khách hàng (ICP), bảng giá hiện hành và xưng hô thương hiệu của bạn.

### Bước 2: Khởi tạo Git cục bộ (Bộ nhớ lịch sử an toàn)
```bash
git init
git add .
git commit -m "chore: khoi tao Van Phong AI"
```

### Bước 3: Mở Văn Phòng AI bằng Claude Code (hoặc gắn vào Paperclip AI)
- **Cách 1 — Chạy trực tiếp trên Claude Code (Gọn nhẹ, 100% chính chủ):**
  Mở terminal tại thư mục này, chạy `claude` (hoặc `claude agents` để mở bảng điều khiển đa phiên **Agent View** mới nhất), sau đó nhắn:
  > *"@agent-chief-of-staff Hãy đọc CURRENT_RULES.md và phỏng vấn tôi 3 câu để lập chiến dịch đầu tiên cho tháng tới."*
- **Cách 2 — Quản lý bằng giao diện công ty Web UI (`Paperclip AI`):**
  Xem hướng dẫn chi tiết tại `configs/paperclip_setup_guide.md`.
- **Cách 3 — Nếu tạm thời vẫn dùng `MausBot`:**
  Áp dụng cấu hình cứu thương tại `configs/mausbot_rescue_config.json` và trỏ Project Folder của mọi bot vào thư mục này.
