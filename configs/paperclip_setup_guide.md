# Hướng Dẫn Tích Hợp Bộ Khung Này Vào Paperclip AI (`paperclipai/paperclip`)

Nếu bạn muốn quản lý Văn phòng AI qua giao diện Web Dashboard (Sơ đồ tổ chức, Giao chuỗi `Mission -> Goal -> Issue`, Hàng đợi phê duyệt) của **Paperclip AI** trên gói **Claude Ultra (20x)**, hãy tuân thủ chính xác 5 bước sau để tránh các lỗi ngầm trong mã nguồn Paperclip:

## 1. Xác thực gói Claude 20x ĐÚNG CÁCH (Tránh lỗi `503` trên Web UI)
- Trong mã nguồn Paperclip (`setup-token-transport-binding.ts`), nút đăng nhập `claude setup-token` trên giao diện Web bị chặn cứng lỗi HTTP `503` khi chạy trên máy `local` hoặc `ssh` VPS không có cloud sandbox.
- **Cách chuẩn nhất:** Mở terminal trực tiếp trên máy/VPS chạy Paperclip, đảm bảo không có biến `ANTHROPIC_API_KEY` chiếm quyền (`unset ANTHROPIC_API_KEY`), sau đó chạy:
  ```bash
  claude login
  ```
  *(Ưu tiên `claude login` hơn `claude setup-token` vì `claude login` lưu refresh token tự động gia hạn vào `~/.claude/.credentials.json`, trong khi `setup-token` hết hạn cứng sau 365 ngày).*

## 2. Khởi chạy Paperclip & Trỏ Chung Một Thư Mục Workspace (`cwd`)
```bash
npx paperclipai onboard --yes
```
- Khi tạo Project và 6 vị trí Agent (`chief-of-staff`, `market-researcher`, `marketing-strategist`, `content-studio-writer`, `brand-qa-guardian`, `analytics-optimizer`) với adapter **`claude_local`**:
  - Trỏ `cwd` (Working Directory) của **TẤT CẢ 6 Agents** vào cùng thư mục `ai-office-starter-kit` này!
  - **TẮT** chế độ tách `git_worktree` cô lập cho các phòng ban Marketing/Content/Research (để mọi phòng cùng đọc/ghi kho `ops/`, `wiki/` và SQLite `.memory/office_brain.db`).

## 3. Tắt Nhịp Tim Định Kỳ (`timer`) Trên Chuyên Viên Để Bảo Vệ Hạn Mức Tuần
- Chỉ bật `heartbeat.intervalSec = 14400` (4 giờ/lần) cho `chief-of-staff`.
- Với 5 chuyên viên còn lại: đặt `intervalSec = 0` và chỉ bật đánh thức theo sự kiện (`wakeOnAssignment: true`, `wakeOnMention: true`), giới hạn `maxConcurrentRuns = 2` hoặc `3`.

## 4. Tránh Bẫy `unpricedUsagePolicy = "block"`
- Khi chạy trên gói thuê bao Claude 20x, `claude_local` báo cáo `billed_cents = 0`. Nếu bạn tạo chính sách ngân sách USD (`budget_policies`), hãy đổi `unpricedUsagePolicy` sang `"allow"` và kiểm soát chi phí thông qua `maxTurnsPerRun` (15–25 lượt) thay vì trần USD.
