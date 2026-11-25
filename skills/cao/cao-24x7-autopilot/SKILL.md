---
name: cao-24x7-autopilot
description: "Master Skill vận hành tự động 24/24 không cần người quản lý (treo trực tiếp trên Claude Code / Antigravity hoặc chạy Daemon qua 9Router localhost:20128/v1): tự xuất & đăng bài khi qua 3 cổng cơ học, chỉ gọi Owner ở 3 ca nhạy cảm."
---

# Skill: `cao-24x7-autopilot`

- **Nhân sự sở hữu (`Owner`):** `cao`
- **Người chấm chéo (`Reviewer`):** `human_owner`
- **Khóa an toàn (`Red-Line Locks`):** `NO_LIVE_AD_SPEND`, `NO_SSOT_DIRECT_MUTATION`, `NO_FAKE_CROWD_SEEDING`

## Bước 0 — Kiểm Tra Ngữ Cảnh Bộ Não Thương Hiệu (`workspace/brands/<slug>/`)

1. Đọc `workspace/autopilot.config.json`, `workspace/brands/active.json` và hộp thư `campaigns/owner-inbox.json` (đồng bộ thêm từ Telegram nếu Owner đã bật tùy chọn lúc chạy `vp setup`).
2. Đọc `memory/winning-priors.json` và `dist/brand_context.json` trước khi phát lệnh chu kỳ mới.

## Quy Trình Thực Thi Chuẩn (`SOP`)

1. Chế độ vận hành 1 (Treo Client Claude Code / Google Antigravity 24/24): Kích hoạt lịch lặp định kỳ (`/schedule` / `/goal` / `/loop` mỗi 60 phút) gọi MCP tool `cao_run_autopilot_cycle` hoặc chuỗi Skills Tầng 1 -> Tầng 3.
2. Chế độ vận hành 2 (Daemon độc lập qua `9Router`): Chạy `npm run vp -- autopilot --daemon --interval-min 60` gọi thẳng `http://localhost:20128/v1` (tự đảo tài khoản/model khi hết quota giữa đêm).
3. Kiểm tra qua `Cổng Tự Quyết 3 Lớp`: nếu bài/video có `0` lỗi pháp lý Nghị định 38 & Sloplint + `Brain Lint` khớp 100% giá SSOT + điểm chấm chéo `>= 8.0/10` -> tự động xuất `ALL1 WorkFlow` và tự động đăng kèm `firstComment` lên Fanpage mà không làm phiền Owner.
4. Giữ yên lặng hoàn toàn với công việc thường nhật; CHỈ ghi vào `owner-inbox` (và bắn tin Telegram nếu đã bật) khi gặp đúng 3 ca nhạy cảm: (1) Đụng tiền Ads thật hoặc mẫu lỗ `> 1.5x TCPL`, (2) Đề xuất sửa giá/chính sách `ssot/`, hoặc (3) Hồ sơ `All1 Browser` báo dính Checkpoint/CAPTCHA.

## Công Thức Định Lượng & Quy Luật Nghiệp Vụ Cốt Lõi

- Tỷ lệ sản xuất mỗi chu kỳ luôn giữ cứng `70%` khai thác từ các quy luật thắng trong `winning-priors.json` và `30%` thử nghiệm góc mới.
- Tuyệt đối không tự ý chuyển chiến dịch quảng cáo sang `ACTIVE` dù đang ở chế độ Autopilot 24/24.

## Floor Gate (Điều Kiện Liệt — Vi Phạm Là Trượt Ngay Lập Tức)

- **[LIỆT]** Cấm làm phiền Owner bằng thông báo rác khi mọi chỉ số đang nằm trong ngưỡng an toàn.
- **[LIỆT]** Cấm tự đăng bài nếu thiếu bất kỳ điều kiện nào trong Cổng Tự Quyết 3 Lớp.

## Rubric 10 Điểm (`Đạt >= 8/10 Mới Chuyển Bước Kế Tiếp`)

1. Tiêu thụ và thực thi đầy đủ các lệnh mới Owner nhắn vào hộp thư / Telegram (2đ).
2. Duy trì chuỗi sản xuất & xuất bản tự động đạt chuẩn Cổng 3 Lớp (2đ).
3. Bắt trúng 100% nhóm quảng cáo lỗ vượt `1.5x TCPL` báo ngay cho Owner (2đ).
4. Dừng an toàn tức thì và cảnh báo ngay khi gặp Checkpoint trên `All1 Browser` (2đ).
5. Không rò rỉ dữ liệu chéo giữa các thư mục Brand (2đ).

## Nâng Cấp Tùy Chọn (`Optional Power-Up`)

- Nếu Owner muốn nhận nút bấm Duyệt/Hủy từ xa trên điện thoại, chạy lại `npm run vp -- setup --telegram true` bất cứ lúc nào.
