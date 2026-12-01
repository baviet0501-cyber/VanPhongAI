# Thiết Kế Tích Hợp `all1-company` Vào `VanPhongAI` (v5.0 — Kiến Trúc Vai Module, Đa Doanh Nghiệp Độc Lập & Vận Hành VPS Windows 24/7)

- **Ngày thiết kế:** 2026-12-01
- **Trạng thái:** Đã phê duyệt (2026-12-01) — Đang lập kế hoạch triển khai (`writing-plans`)
- **Repo đích (Engine):** `d:\Viet\VanPhongAI` (VN AI Office OS v4.1 → v5.0)
- **Repo nguồn nội bộ (Demo):** `tathanhan-ai/all1-company` (v0.12.0, ghim commit `22ebb7c` — cùng công ty, được phép port trực tiếp)

---

## 1. Mục Tiêu Nghiệp Vụ & Bối Cảnh (Intent & Why)

`VanPhongAI` v4.1 hiện mạnh về lõi kỹ thuật (bộ nhớ đa thời gian tiếng Việt `VN-FTS5` + `sqlite-vec` E5-Small INT8, động cơ vận hành `office_ops.py` với Thang Tin Cậy `Lv.1 → Lv.5` + Cầu chì hạ cấp, Văn phòng Sống 2D Pixel ↔ 3D Cozy Diorama, cầu nối SePay/Zalo/Lark/Telegram, 25 test Python + 1.508 test TypeScript), nhưng đang thiếu **chiều sâu nghiệp vụ thực chiến** (18 file `departments/*/SKILL-*.md` mới chỉ là khung 6 dòng), **thiếu pipeline sản xuất/QA video MP4 thật**, và **đang khóa cứng vào 1 doanh nghiệp duy nhất / 9 vai cố định / hạ tầng Linux**.

Ngược lại, `all1-company` v0.12.0 có sẵn **93 skill thực chiến** (85 skill vai trung bình 127 dòng/file, chuẩn 10 mục), **quy trình khởi tạo 10 bước + 6 mẫu ngành doanh nghiệp**, **bộ sản xuất video AI `autovideo`** (20+ script Python/FFmpeg + `remotion-kit` + `edge-tts` + 86 SFX + 15 công thức video), **cây đoạn chat trên app Claude Desktop (đã chạy thử trên Windows Server 2022)**, và **bộ cài portable Windows kiểm `SHA256`** — nhưng lại thiếu backend thực thi, bộ nhớ truy hồi tiếng Việt, văn phòng 2D/3D thật và bộ test tự động.

**Mục tiêu hợp nhất:** Tạo ra một hệ điều hành Văn phòng AI hoàn chỉnh để **đưa trực tiếp vào thí điểm trên các doanh nghiệp thật**, chạy **24/7 trên VPS Windows**:
1. **Ngày đầu triển khai:** Phỏng vấn chủ doanh nghiệp theo quy trình có cấu trúc → nạp bộ não riêng của doanh nghiệp → chỉ bật đúng các vai lõi + vai module khớp ngành.
2. **Giai đoạn lấy độ tin cậy:** Chủ doanh nghiệp kiểm duyệt trực tiếp các kết quả đầu tiên để từng vai / từng loại việc leo dần trên **Thang Tin Cậy `Lv.1 → Lv.5`** có sẵn của `VanPhongAI` (kèm chốt chặn chấm chéo `5×2=10`, cầu chì tự hạ cấp về `Lv.3` khi có lỗi, và khóa cứng Làn Đỏ).
3. **Vận hành & chuyển đổi linh hoạt giữa các doanh nghiệp:** Tạm thời mỗi VPS chạy 1 doanh nghiệp tại một thời điểm, nhưng **tách biệt tuyệt đối giữa Engine và Workspace của từng doanh nghiệp** để bất cứ lúc nào cũng có thể tạm dừng Công ty A và chuyển sang vận hành Công ty B sạch sẽ, không rò rỉ dữ liệu hay nhầm phiên chat.

---

## 2. Mục Tiêu, Ngoài Phạm Vi & Điều Cấm Để Xảy Ra (Goals, Non-Goals, Anti-Goals)

### Goals (Bắt buộc đạt)
1. **Tách rời hoàn toàn `Engine` vs `Company Workspace`:** Toàn bộ dữ liệu, SQLite `office_brain.db`, `wiki/`, `ops/`, `campaigns/`, `.claude/` (chỉ các vai/skill đang `BẬT`), `so-phien.md` và lịch sử duyệt của mỗi doanh nghiệp nằm gọn trong 1 thư mục độc lập (`AI_OFFICE_ROOT`), chuyển đổi qua lại bằng 1 lệnh (`switch-company.ps1` / `ai-office switch`) sau khi checkpoint WAL sạch.
2. **Đội hình Module bật/tắt động (Hướng 2):** Hỗ trợ đầy đủ danh mục **16 vai** của `all1-company` (**6 vai lõi** bật từ ngày đầu + **10 vai module** bật dần theo 6 mẫu ngành qua `/them-nhan-su`), mỗi vai giữ gọn 3–6 skill, đồng thời hiển thị động đúng các vai đang `BẬT` trên **Văn phòng 2D/3D `pixel-office`**.
3. **Lấp đầy toàn bộ Skill nghiệp vụ & Vá lõi quản trị:** Thay thế toàn bộ 18 khung skill 6 dòng bằng bộ skill đầy đủ chuẩn 10 mục (gắn thẳng với `office_brain.db` + MCP `ai-office-memory` thay vì Notion); vá 3 lỗ hổng trong `office_ops.py` (phủ quyết cứng `du_kien==0`/`trong_quyen_han==0`, trạng thái `awaiting_ops`, mở rộng Làn Đỏ); thêm bộ định tuyến chấm mù mô hình `Opus/Sonnet/Haiku` và tiến độ triển khai 10 bước gắn liền `Lv.1–Lv.5`.
4. **Pipeline Video AI thực chiến trên Windows VPS:** Tích hợp trọn vẹn `autovideo` (**giữ nguyên `remotion-kit`** render trực tiếp trên VPS và **giữ nguyên `edge-tts`** làm giọng đọc mặc định, kèm `ZeroTTS` tùy chọn cho vai `san-xuat`), bọc thành CLI `ai-office video ...` và MCP tool.
5. **Chạy mượt gốc trên Windows VPS 24/7 (song song giữ nguyên tương thích Linux VPS):** Sửa dứt điểm các chỗ gọi cứng `python3` / bash; hợp nhất `memory_shield_hook.py` + `ghi-phien.sh` thành **1 hook Python đa nền tảng** vừa chống quên `/compact`, vừa quản lý cây đoạn chat Claude Desktop (`so-phien.md`, `phien-tu-dong.jsonl`), vừa đẩy vũ đạo sống lên Văn phòng 2D/3D `:3100`; bổ sung bộ cài portable `cai-dat.ps1` kiểm `SHA256` và script chạy nền Windows Task Scheduler.
6. **An toàn nâng cấp & Bảo toàn kiểm thử:** Hỗ trợ `/nang-cap` 3-way diff so với bản gốc `luu-tru/khuon-goc/` để cập nhật engine/skill mới mà không ghi đè chỉnh sửa riêng của doanh nghiệp; giữ **100% pass** toàn bộ 25 test Python + 1.508 test TypeScript hiện có cùng bộ test mới cho mọi tính năng bổ sung.

### Non-Goals (Không làm trong phạm vi này)
- **Không** chạy đồng thời nhiều doanh nghiệp song song trên cùng 1 cặp cổng `:8080`/`:3100` (chỉ hỗ trợ 1 doanh nghiệp đang hoạt động tại 1 thời điểm trên mỗi VPS + chuyển đổi nóng sạch sẽ sang doanh nghiệp khác; cấu trúc tách rời vẫn sẵn sàng cho đa cổng sau này nếu cần).
- **Không** tích hợp API/MCP riêng của phần mềm bên ngoài (ALL1 Browser / WorkFlow / Chat API) ngoài chuẩn bàn giao bằng file `ban-giao/` và `/dang-da-kenh-tu-dong` qua Claude in Chrome.
- **Không** thay thế `office_brain.db` (VN-FTS5 + sqlite-vec) bằng Notion hay Markdown phẳng; giữ nguyên cam kết 100% self-hosted nội bộ (đồng bộ Notion nếu giữ chỉ là skill tùy chọn một chiều, tắt mặc định).
- **Không** xây dựng công cụ lách chống bot, nick seeding ảo, đánh giá giả, hay bỏ qua hộp hỏi duyệt của chủ doanh nghiệp.

### Anti-Goals (Thất bại ngay cả khi code chạy được)
- **Nhồi toàn bộ 85+ skill vào workspace của 1 doanh nghiệp ngay ngày đầu:** Làm loãng ngữ cảnh CEO và gây chọn sai skill (đi ngược nguyên lý 3–6 skill/vai).
- **Rò rỉ dữ liệu giữa 2 doanh nghiệp khi chuyển đổi:** Mở Công ty B mà `office_brain.db` vẫn đọc nhầm giá Công ty A, hoặc đoạn chat Claude Desktop nhắn nhầm vào phiên của Công ty A do trùng tên phòng.
- **Tự động sửa `.claude/`, `CLAUDE.md` hoặc xuất bản/chi tiền mà không có chữ duyệt đúng mã phiếu.**
- **Làm gãy bộ máy 2D/3D `pixel-office` hoặc bộ test v4.1 sẵn có** khi chuyển từ 9 vai cố định sang danh mục vai module động.

---

## 3. Ràng Buộc Kỹ Thuật & Vận Hành (Constraints)

| Hạng mục | Ràng buộc đã chốt |
|---|---|
| **Hệ điều hành mục tiêu chính** | **Windows Server / Windows VPS 24/7** chạy được cả **app Claude Desktop**, **Node.js 22**, **Python 3.12**, **FFmpeg**, **Chromium (Playwright/Remotion)** — đồng thời không phá vỡ bộ triển khai Linux VPS (`deploy/vps/`). |
| **Gói Claude** | Gói thuê bao **Claude Max 20x** (hoặc Pro cho doanh nghiệp nhỏ ít vai). Mọi tiến trình chạy ngầm/CLI phải cô lập không để `ANTHROPIC_API_KEY` âm thầm phát sinh phí API. |
| **Ngăn xếp Video** | **Giữ `remotion-kit`** (chạy đơn máy trên VPS, không vướng giới hạn >3 người), **giữ `edge-tts`** làm giọng đọc mặc định trong `tao_giong.py`, kèm đường `ZeroTTS` (MIT, CPU local) & `HyperFrames`/`FFmpeg` ở dạng tùy chọn trong vai `san-xuat`. |
| **Phân tách dữ liệu** | Mọi dữ liệu doanh nghiệp (DB, wiki, ops, phiếu việc, thành phẩm, ảnh/video, bản gốc khuôn `khuon-goc/`) nằm trọn trong thư mục Workspace của riêng doanh nghiệp đó, ngoài mã nguồn Engine. |
| **Chuẩn tiếng Việt & Bảo mật** | Chuẩn hóa Unicode **NFC** mọi file Markdown ghi xuống đĩa; tự động khử bí mật (`redact_secrets`) trước khi ghi DB; không lưu mật khẩu, cookie, OTP, số điện thoại thật của khách vào `wiki/` hay `ops/`. |
| **Tương thích ngược v4.1** | Chế độ `legacy_9_elite` (dùng trực tiếp repo root làm workspace với 9 nhân sự tinh nhuệ) phải hoạt động nguyên vẹn để toàn bộ `25/25` pytest, `1.508/1.508` Vitest và `ai-office verify-team` vẫn PASS. |

---

## 4. Các Phương Án Kiến Trúc Đã Cân Nhắc & Lý Do Chọn (Approaches)

| Phương án | Mô tả | Đánh đổi | Quyết định |
|---|---|---|---|
| **Hướng 1 — 9 nhân sự cố định + Gói Skill theo ngành** | Giữ cứng 9 vai & 9 ghế 2D/3D hiện có, chỉ nạp skill theo ngành vào 9 vai đó. | Nhanh nhất, ít sửa `pixel-office`, nhưng 1 vai phải kiêm nhiều mảng khác tính chất (ví dụ Tech kiêm SEO địa phương, Media kiêm chạy lệnh dựng video), không tách được thanh `Lv` và quyền hạn (`tools:`) rạch ròi theo từng vai. | **Loại** — không khớp bài toán thí điểm nhiều loại hình doanh nghiệp dài hạn. |
| **Hướng 2 — Kiến trúc Vai Module Động (`6 lõi + 10 module`) + Tách Engine/Workspace trên nền `VanPhongAI`** | Giữ nguyên lõi `office_brain.db` + `office_ops.py` + Văn phòng 2D/3D + cầu nối SePay/Zalo/Lark/Telegram, nhưng nâng cấp danh mục nhân sự thành **Module-on-Demand (16 vai)**, mở rộng ghế động cho `pixel-office`, tách riêng Workspace từng doanh nghiệp để tạm dừng/chuyển đổi nóng trên Windows VPS. | Cần mở rộng schema SQLite (`office_roster`, `skill_trust_levels`, `model_eval_ledger`, `onboarding_steps`), mở rộng layout 2D/3D thêm ghế module, và viết bộ quản lý workspace/Windows VPS. Đổi lại khớp 100% quy trình phỏng vấn → huấn luyện → leo `Lv.1–5` → tự vận hành 24/7 cho mọi ngành. | **CHỌN** (chủ dự án đã chốt). |
| **Hướng 3 — Đi 2 chặng (Hướng 1 trước, refactor sang Hướng 2 sau)** | Làm 9 vai cố định trước rồi mới đập đi tách module. | Phải di trú dữ liệu và sửa lại `office_ops.py` + `pixel-office` hai lần. | **Loại** — làm đúng ngay từ kiến trúc Hướng 2 sẽ sạch hơn. |

---

## 5. Thiết Kế Chi Tiết 7 Phân Hệ (Architecture Design)

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ ENGINE REPO (Cố định, nâng cấp qua git: d:\Viet\VanPhongAI)                  │
│ • src/ai_office/          (Memory VN-FTS5+Vec, Ops v5, Video CLI/MCP, Switch)│
│ • pixel-office/           (2D Pixel <-> 3D Cozy Diorama, 16 ghế lõi+module)  │
│ • templates/              (LUAT-CHUNG, 16 hồ sơ vai, 85+ skill, 6 mẫu ngành, │
│                            autovideo + remotion-kit + 86 SFX, dang-da-kenh)  │
│ • deploy/windows-vps/     (cai-dat.ps1 SHA256, start/stop/switch, Scheduler) │
│ • deploy/vps/             (Linux VPS systemd/tmux — giữ tương thích ngược)   │
└───────────────────────────────┬──────────────────────────────────────────────┘
                                │  AI_OFFICE_ROOT=<thư mục doanh nghiệp đang bật>
                                │  (Chuyển đổi nóng 1 lệnh, 1 công ty/lần)
          ┌─────────────────────┴──────────────────────┐
          ▼                                            ▼
┌──────────────────────────────┐     ┌──────────────────────────────┐
│ WORKSPACE CÔNG TY A (ACTIVE) │     │ WORKSPACE CÔNG TY B (PAUSED) │
│ D:\CongTyAI\nha-khoa-a\      │     │ D:\CongTyAI\quan-cafe-b\     │
│ • CLAUDE.md, CURRENT_RULES.md│     │ • CLAUDE.md, CURRENT_RULES.md│
│ • .mcp.json (trỏ Engine)     │     │ • .mcp.json (trỏ Engine)     │
│ • .claude/ (CHỈ vai/skill BẬT│     │ • .claude/ (CHỈ vai/skill BẬT│
│   + unified Python hook)     │     │   + unified Python hook)     │
│ • .memory/office_brain.db    │     │ • .memory/office_brain.db    │
│ • wiki/ (12+ trang chuẩn)    │     │ • wiki/ (12+ trang chuẩn)    │
│ • ops/ (so-phien, bots, ...) │     │ • ops/ (so-phien, bots, ...) │
│ • tasks/, thanh-pham/,       │     │ • tasks/, thanh-pham/,       │
│   ban-giao/, dau-vao/,       │     │   ban-giao/, dau-vao/,       │
│   luu-tru/khuon-goc/         │     │   luu-tru/khuon-goc/         │
└──────────────────────────────┘     └──────────────────────────────┘
```

### 5.1. Phân hệ 1 — Tách biệt Engine & Workspace từng Doanh nghiệp + Chuyển đổi nóng (`workspaces`)

- **Sổ đăng ký doanh nghiệp cấp máy:** `%LOCALAPPDATA%\ai-office\workspaces.json` (Linux/macOS: `~/.ai-office/workspaces.json`) lưu:
  - `engine_root`: đường dẫn tuyệt đối tới repo `VanPhongAI` (ví dụ `d:\Viet\VanPhongAI`).
  - `active_company`: `slug` doanh nghiệp đang chạy trên VPS (hoặc `null` khi tạm dừng hết).
  - `companies`: danh sách `{slug, display_name, workspace_path, industry_template, status: "active" | "paused", engine_version, created_at, last_switched_at}`.
- **Lưu trữ bí mật & thông tin kênh theo từng doanh nghiệp *(Quyết định kỹ thuật của nhóm thiết kế)*:**
  - Tách biệt hoàn toàn khỏi thư mục workspace tại `%LOCALAPPDATA%\ai-office\secrets\<slug>.env` (Linux: `~/.ai-office/secrets/<slug>.env`, quyền truy cập riêng user / `chmod 600`) và file dùng chung cấp máy `%LOCALAPPDATA%\ai-office\secrets\_runtime.env` (chứa `CLAUDE_CODE_OAUTH_TOKEN`).
  - Mỗi `<slug>.env` lưu riêng: `SEPAY_WEBHOOK_API_KEY`, thông tin ngân hàng nhận VietQR, `TELEGRAM_BOT_TOKEN` / `TELEGRAM_ALLOWED_USER_IDS`, khóa Zalo OA / Lark / WordPress / Postiz của đúng doanh nghiệp đó.
  - Agent chạy trong `<workspace>` **không thể đọc được thư mục bí mật**, backup/git workspace không bao giờ lộ khóa; khi `start-office.ps1` hoặc `switch-company.ps1` chạy, script chỉ nạp `<active_company>.env` vào tiến trình Python Core `:8080`.
- **Cấu trúc mỗi Company Workspace (`D:\CongTyAI\<slug>\`):**
  - `company.json`: metadata định danh thương hiệu (`slug`, `display_name`, `industry_template`, `roster_preset: "modular_v5" | "legacy_9_elite"`, `engine_root`, `schema_version`).
  - `CLAUDE.md` (sinh từ `templates/LUAT-CHUNG.md`, không đặt tên `CLAUDE.md` bên trong `templates/` để tránh nhiễm luật khi mở repo Engine).
  - `CURRENT_RULES.md` (1 trang quy tắc & bảng giá hiện hành, tự đồng bộ khi CEO duyệt `wiki/ho-so-doanh-nghiep.md` + `wiki/san-pham.md`).
  - `.mcp.json`: trỏ thẳng sang launcher Python đa nền tảng của Engine (`<engine_root>\bin\ai-office-python.cmd` trên Windows, `<engine_root>/bin/ai-office-python.sh` trên Linux/macOS + `<engine_root>/mcp/office_memory_mcp.py`) với `env: {"AI_OFFICE_ROOT": "<workspace_path>"}`.
  - `.claude/settings.json`: gắn **Unified Python Hook** qua cùng launcher Python (`<engine_root>/src/ai_office/hooks/office_hook.py`), khóa `ask` cho sửa `CLAUDE.md`, `.claude/hooks/**`, và cho phép ghi trong workspace (`wiki/`, `ops/`, `tasks/`, `thanh-pham/`, `campaigns/`).
  - `.claude/agents/` & `.claude/skills/`: **chỉ chứa hồ sơ và skill của các vai đang `BẬT`**, kèm `luu-tru/khuon-goc/` lưu bản chụp khuôn gốc tại thời điểm dựng/nâng cấp để phục vụ 3-way diff.
  - `.memory/office_brain.db`: SQLite WAL cô lập 100% cho doanh nghiệp đó.
  - `wiki/`, `ops/`, `tasks/`, `thanh-pham/`, `campaigns/`, `dau-vao/`, `ban-giao/`, `quyet-dinh/`, `de-xuat/`, `nhat-ky/`, `luu-tru/`.
  - **Phạm vi manifest Paperclip *(Quyết định kỹ thuật của nhóm thiết kế)*:** Kiểm định Paperclip (`COMPANY.md`, `.paperclip.yaml`, `agents/<slug>/AGENTS.md`) chỉ bắt buộc ở chế độ `legacy_9_elite` (hoặc khi workspace có sẵn `.paperclip.yaml`). Workspace `modular_v5` kiểm định theo `company.json` + `office_roster` + `.claude/agents/*.md`, tránh duy trì 2 hệ manifest trùng lặp khi `/them-nhan-su` hay `/nang-cap`.
- **Quy trình chuyển đổi doanh nghiệp 1 lệnh (`ai-office switch <slug>` / `switch-company.ps1 -Company <slug>`):**
  1. Dừng lịch Task Scheduler (cả việc nền Python lẫn Headless Runner `Lv.5`) của Công ty A; chờ tiến trình worker đang chạy kết thúc gọn (hoặc đợi khóa lockfile nhả).
  2. Gửi yêu cầu dừng êm tới `:3100` (`pixel-office`) và `:8080` (`ai-office-core`), ép SQLite chạy `PRAGMA wal_checkpoint(TRUNCATE)` để toàn bộ dữ liệu Công ty A nằm gọn trong `.memory/office_brain.db`.
  3. Đánh dấu Công ty A là `paused` trong `workspaces.json` (giữ nguyên toàn bộ file & lịch sử không xóa gì).
  4. Cập nhật `active_company = <slug_B>`, nạp bí mật `%LOCALAPPDATA%\ai-office\secrets\<slug_B>.env`, đặt `AI_OFFICE_ROOT = <workspace_B>`, khởi động lại `:8080` và `:3100` cho Công ty B, kích hoạt lại lịch Task Scheduler cho Công ty B, kiểm sức khỏe `/api/overview`.
  5. In ra đường dẫn thư mục Công ty B để mở trong app **Claude Desktop** (và nhắc kiểm `ops/so-phien.md` có dòng `Thương hiệu · Thư mục` khớp tuyệt đối nhằm chống nhắn nhầm phiên `local_...`).
- **Tạm dừng toàn bộ (`ai-office pause`):** Thực hiện bước 1–3, đặt `active_company = null`.

---

### 5.2. Phân hệ 2 — Danh mục 16 Vai Module & Ghế Động 2D/3D (`office_roster` + `pixel-office`)

#### A. Bảng 16 Vai chuẩn (6 Vai Lõi + 10 Vai Module) & Ánh xạ tương thích ngược v4.1

| STT | Slug chuẩn v5 (`all1`) | Tên hiển thị | Loại | Khối / Phòng mặc định | Model gợi ý | Ghế 2D/3D | Alias tương thích v4.1 |
|:-:|:---|:---|:-:|:---|:-:|:---|:---|
| 01 | `ceo` | 01. CEO / Trợ Lý Điều Hành | **Lõi** | Ban Điều Hành | `opus` | `seat-staff-01` | `chief-of-staff` |
| 02 | `leader` | 02. Trưởng Phòng Chiến Lược | **Lõi** | Chiến lược & Nội dung (Trưởng phòng) | `opus` | `seat-module-10` | *(mới)* |
| 03 | `nghien-cuu` | 03. Nghiên Cứu Thị Trường | **Lõi** | Chiến lược & Nội dung | `opus` | `seat-staff-02` | `market-researcher` |
| 04 | `content` | 04. Content & Kịch Bản | **Lõi** | Chiến lược & Nội dung | `sonnet` | `seat-staff-03` | `content-studio-writer` |
| 05 | `media` | 05. Thiết Kế & Media | **Lõi** | Hình ảnh & Video (Trưởng phòng) | `sonnet` | `seat-staff-04` | `creative-media-producer` |
| 06 | `social` | 06. Chăm Sóc Mạng Xã Hội | **Lõi** | Chiến lược & Nội dung | `haiku` | `seat-module-11` | *(tách từ content)* |
| 07 | `seeding` | 07. Seeding & Cộng Đồng | Module | Chiến lược & Nội dung | `sonnet` | `seat-module-12` | *(mới)* |
| 08 | `facebook-ads` | 08. Quảng Cáo Facebook | Module | Quảng cáo & Số liệu | `haiku` | `seat-staff-05` | `ads-growth-optimizer` |
| 09 | `tiktok-ads` | 09. Quảng Cáo TikTok | Module | Quảng cáo & Số liệu | `haiku` | `seat-module-13` | *(tách từ ads)* |
| 10 | `google-ads` | 10. Quảng Cáo Google | Module | Quảng cáo & Số liệu | `haiku` | `seat-module-14` | *(tách từ ads)* |
| 11 | `san-pham-dao-tao` | 11. Sản Phẩm & Đào Tạo | Module | Kinh doanh (Trưởng phòng) | `opus` | `seat-staff-06` | `offer-sales-copywriter` |
| 12 | `sale-cskh` | 12. Chốt Sale & CSKH | Module | Kinh doanh | `sonnet` | `seat-staff-07` | `sales-cskh-specialist` |
| 13 | `so-lieu` | 13. Kế Toán & Số Liệu ROI | Module | Quảng cáo & Số liệu (Trưởng phòng) | `opus` | `seat-staff-08` | `finance-roi-auditor` |
| 14 | `tech` | 14. Kỹ Thuật & Thanh Toán | Module | Kỹ thuật (Trưởng phòng) | `opus` | `seat-staff-09` | `tech-payment-guardian` |
| 15 | `web-seo` | 15. Web & SEO Địa Phương | Module | Kỹ thuật | `sonnet` | `seat-module-15` | *(mới)* |
| 16 | `san-xuat` | 16. Sản Xuất Video (MP4) | Module | Hình ảnh & Video | `sonnet` | `seat-module-16` | *(mới)* |

**Luật thiết kế danh mục vai:**
- **Hai chế độ khởi tạo (`roster_preset`):**
  - `modular_v5` *(mặc định cho doanh nghiệp mới qua `/khoi-tao`)*: Bắt đầu với **6 vai lõi** (`ceo`, `leader`, `nghien-cuu`, `content`, `media`, `social`), sau khi phỏng vấn chủ doanh nghiệp sẽ đề xuất bật tối đa **3 vai module** đầu tiên theo 1 trong 6 mẫu ngành (`ban-hang-online`, `dich-vu-dia-phuong`, `an-uong`, `giao-duc-chuyen-gia`, `b2b-dich-vu`, `phan-mem-ung-dung`), hoặc nhiều hơn nếu chủ yêu cầu rõ.
  - `legacy_9_elite` *(giữ cho repo gốc `d:\Viet\VanPhongAI` và toàn bộ test v4.1)*: Bật sẵn 9 vai tinh nhuệ v4.1 với đúng 9 slug cũ.
- **Ba tầng quyết định & Luật giao việc theo chế độ *(Quyết định kỹ thuật của nhóm thiết kế)*:**
  - Ở `legacy_9_elite`: giữ nguyên luật cứng 2 tầng (`delegated_by in ("chief-of-staff", "ceo")`) trong `create_delegated_task()` để toàn bộ `test_07` giữ nguyên 100%.
  - Ở `modular_v5`: áp dụng cấu trúc 3 tầng quyết định (`Chủ ⇄ CEO ⇄ Trưởng phòng ⇄ Thành viên`, tối đa **2 bước giao**): `ceo` tạo phiếu phòng (`ticket_type="phong"`) giao cho trưởng phòng (`is_department_head=True`) hoặc phiếu lẻ (`ticket_type="le"`); trưởng phòng tạo phiếu con (`ticket_type="con"`, gắn `parent_task_code`) giao cho **thành viên cùng phòng**; **cấm tuyệt đối** giao chéo phòng hoặc thành viên giao việc cho nhau (`PermissionError`).
  - **Người chấm mặc định động:** phiếu `con` do trưởng phòng của phòng đó chấm; phiếu `phong` (bản gộp phòng) hoặc việc trưởng phòng tự làm do `leader` chấm (riêng phòng của `leader`, `so-lieu`, `tech` do `ceo` chấm).
  - **Hành vi khi mục tiêu gọi tới vai module đang `TẮT` *(Quyết định kỹ thuật của nhóm thiết kế)*:** Bổ sung preset lõi `core_6_video_chain` (`nghien-cuu → content → media → social`) cho `submit_six_line_goal()`. Nếu một preset hoặc lệnh giao việc yêu cầu vai module đang `TẮT` (ví dụ `facebook-ads` hoặc `san-xuat`), hệ thống **từ chối rõ ràng ngay lập tức** kèm đúng lệnh bật vai (`ai-office enable-role <slug>` / `/them-nhan-su`), tuyệt đối không âm thầm đẩy việc sang vai khác.
- **Tách quyền hạn công cụ (`tools:`):** Giữ đúng nguyên tắc `all1-company`: mọi vai có đọc/ghi/tìm file trong workspace; chỉ `nghien-cuu`, `seeding`, `tech`, `web-seo` có quyền tìm/đọc web; chỉ `san-xuat` (tắt mặc định) có quyền chạy lệnh dựng video trên máy.
- **Hiển thị động trên Văn phòng 2D/3D (`pixel-office`):**
  - Mở rộng `default-layout-2.json` lên bản `layoutRevision: 3` (lưới mở rộng hợp lý, giữ nguyên tọa độ 9 ghế `seat-staff-01..09` và bố trí thêm 7 ghế `seat-module-10..16` trong các khu phòng ban tương ứng, qua kiểm tĩnh không đè vật thể / mọi ghế có đường đi và bàn máy).
  - Khi `pixel-office` khởi động hoặc nhận tín hiệu đổi workspace/bật thêm vai (`POST /api/internal/roster-sync`), `vnOfficeBridge.ts` đọc danh sách vai đang `active` từ Python Core (`GET /api/v4/roster`) và **chỉ dựng nhân vật cho các vai đang `BẬT`** vào đúng `seat_uid` của họ. Nếu Python Core chưa bật (chế độ standalone test), tự lùi về `NINE_ELITE_VN_STAFF_SEEDS` để không gãy 1.508 test TypeScript.

#### B. Hệ Thống Model Giao Diện 2D, 3D & Chân Dung Khi Mở Rộng Nhiều Agent (16+ Vai)
Hiện tại `pixel-office` mới khóa cứng ở 6 mẫu trang phục 2D (`defaultCharacterProfiles.ts`), 9 file `.glb` Kenney 3D (`ROLE_TO_GLB_FILE`), 9 bộ phụ kiện gắn xương (`characterModularSockets.ts` `case 1..9`), và cache chân dung 3D theo phép chia dư `% 9` (`characterPortraitBaker.ts`) — nếu thêm từ nhân sự thứ 10 trở lên sẽ bị **trùng ngoại hình, mất phụ kiện và sai ảnh chân dung trên thanh AgentCard**. Khi mở rộng sang kiến trúc nhiều agent (16 vai chuẩn + vai tự tạo mới), bắt buộc nâng cấp đồng bộ **5 lớp giao diện**:

1. **Hợp đồng `visual_profile` theo từng vai (thay cho chia dư `% 9` theo `agentId`):**
   - Mỗi dòng trong `office_roster` (và response `GET /api/v4/roster`) mang kèm khối `visual_profile`: `{avatar_2d_id, glb_file, outfit_tint_hex, accessory_preset, accent_color, seat_uid}`.
   - `characterAssetRegistry.ts`, `characterModularSockets.ts` và `characterPortraitBaker.ts` tra cứu theo **`roleSlug` / `visual_profile`** thay vì `(agentId - 1) % 9` (vẫn giữ tương thích ngược cho 9 ID cũ ở chế độ `legacy_9_elite`).
2. **Giao diện 2D Pixel & Voxel 3D (`GazPrash QUAD`):**
   - Mở rộng bảng hồ sơ nhân vật 2D từ 6 lên **16 tạo hình riêng biệt** khớp 16 vai (phối từ tủ đồ modular sẵn có: kiểu tóc, trang phục, tông màu riêng biệt theo phòng ban) trong `defaultCharacterProfiles.ts` / `vnOfficeBridge.ts`.
   - Do chế độ **GazPrash QUAD Voxel 3D** dựng khối trực tiếp từ sprite 2D, có đủ 16 tạo hình 2D riêng sẽ tự động tạo ra **16 nhân vật Voxel 3D khác nhau hoàn toàn** mà không cần vẽ tay thêm mesh voxel.
3. **Model 3D Rigged (Cozy Soft Clay GLB):**
   - Bổ sung các file `.glb` còn lại trong bộ **CC0 Kenney Mini Characters 2.0** (`character-female-a.glb`, `character-male-b.glb`, `character-male-c.glb`... — giấy phép CC0 1.0) vào `pixel-office/webview-ui/public/assets/models/characters/` để mở rộng kho model gốc từ 9 lên tối đa số hình thể khác nhau.
   - Với các vai vượt số lượng `.glb` gốc (từ 13–16 trở đi hoặc vai tự tạo mới #17+), bổ sung cơ chế **phối màu trang phục Cozy Soft Clay (`outfit_tint_hex`)** ngay trong `stylizeLoadedGlbToSoftClay()` (`cozyClayMaterials.ts`) để biến thể áo/tóc rõ nét nhưng vẫn giữ nguyên chất liệu đất sét mềm đồng bộ.
4. **Phụ kiện 3D nhận diện nghề nghiệp gắn xương (`characterModularSockets.ts`):**
   - Mở rộng `attachRoleAccessoriesToBones()` từ `1..9` lên **đủ 16 preset nghề nghiệp** (ví dụ: `leader` — ghim chiến lược vàng + kính; `social` — tai nghe chăm sóc kênh; `seeding` — ghim sao cộng đồng; `tiktok-ads` — tai nghe accent neon; `google-ads` — kính phân tích + thẻ xanh ngọc; `web-seo` — kính dev + thẻ cyan; `san-xuat` — mũ đạo diễn / tai nghe studio dựng phim).
   - Bổ sung preset dự phòng tự động (thẻ tên + ghim màu theo khối phòng ban) cho bất kỳ vai tùy biến mới nào (#17+).
5. **Chân dung 3D (`characterPortraitBaker.ts` & `Character3DMugShot.tsx`) + Cấp phát tự động khi thêm vai:**
   - Đổi khóa cache `getPortraitCacheKey()` sang `role-${roleSlug}` (hoặc hash `visual_profile`) để mỗi vai trong 16+ nhân sự đều có ảnh chân dung 96×96 riêng trên thanh `AgentCardBar` và `MobileAgentBar`.
   - Khi chạy `/them-nhan-su` (bật vai module hoặc tạo vai mới ngoài 16 vai chuẩn), hệ thống tự gán một bộ `visual_profile` chưa trùng lặp (tự chọn 2D profile + `.glb` + `outfit_tint_hex` + `accessory_preset` + ghế trống tiếp theo). Nếu doanh nghiệp bật vượt quá 16 bàn sẵn, layout hỗ trợ mở rộng thêm ghế dự phòng (hoặc báo rõ trần ghế trước khi thêm) — tuyệt đối không để 2 nhân vật ngồi chồng lên cùng một ô.

---

### 5.3. Phân hệ 3 — Nâng Cấp Lõi Quản Trị & Bộ Nhớ (`office_ops.py` + `memory_store.py`)

#### A. Vá 3 lỗ hổng nghiệp vụ trong `office_ops.py`
1. **Phủ quyết cứng trong chấm chéo `5×2=10` (`submit_peer_review`):**
   - Quy tắc mới bắt buộc: `passed = (total >= 8) and (du_kien > 0) and (trong_quyen_han > 0)`.
   - Nếu `du_kien == 0` (bịa số liệu / thiếu nguồn `VERIFIED` / còn `[GIẢ ĐỊNH]`) hoặc `trong_quyen_han == 0` (vượt Làn Đỏ / vi phạm giới hạn cứng), bài **trượt ngay lập tức** kể cả khi tổng điểm đạt `8/10`.
2. **Trạng thái `awaiting_ops` (`CHỜ VẬN HÀNH`) và vòng đời phiếu 3 loại *(Quyết định kỹ thuật của nhóm thiết kế)*:**
   - Mở rộng chuỗi trạng thái phiếu trong `office_tasks`: `new` → `in_progress` → `awaiting_review` → (`needs_revision` | `blocked`) → `awaiting_ceo` → **`awaiting_ops`** → `done` (hoặc `cancelled`).
   - **Phạm vi áp dụng `awaiting_ops`:** Thêm cờ `requires_ops_handoff` (boolean, mặc định `False` cho việc nội bộ trung gian như nghiên cứu, kịch bản chuyển tiếp cho `media`, đối soát số liệu; đặt `True` cho việc có bàn giao ra ngoài trong `ban-giao/` như đăng bài đa kênh, chạy ads, gửi khách, xuất bản trang đích).
     - Việc nội bộ (`requires_ops_handoff=False`): CEO duyệt (`POST /api/decisions/verdict` đồng bộ thẳng sang `office_tasks` thay vì chỉ ghi `DECISIONS.md` như v4.1) → chuyển thẳng `done` và mở khóa ngay phiếu phụ thuộc kế tiếp (`depends_on_code`).
     - Việc có bàn giao ngoài (`requires_ops_handoff=True`): sau khi CEO duyệt (hoặc qua cổng tự động nếu là việc không thuộc Làn Đỏ ở `Lv.4–5`), phiếu chuyển sang `awaiting_ops`. Chuỗi điểm tin cậy (`consecutive_pass_streak`) tăng ngay khi qua cổng chấm chất lượng; phiếu chỉ sang `done` và mở khóa phiếu phụ thuộc sau đăng (ví dụ báo cáo kênh) khi người vận hành hoặc công cụ đăng nộp `ops_evidence_url` / xác nhận qua `POST /api/v4/tasks/{code}/complete-ops` hoặc `ai-office complete-ops`.
   - Bổ sung các cột mới vào `office_tasks`: `ticket_type` (`phong` | `con` | `le`), `parent_task_code`, `skill_name`, `requires_ops_handoff`, `handoff_note` (mục **"Gửi vai kế tiếp"**: giữ nguyên gì / được đổi gì / câu hỏi ngược tối đa 2 vòng), `campaign_shared_brief_path` (đường dẫn file `ban-chung` của mục tiêu nhiều phòng), `ops_evidence_url`.
3. **Mở rộng `RED_LANE_HARD_CAPPED_ACTIONS` (từ 6 lên 8 cổng khóa cứng không bao giờ lên `Lv.5`):**
   - Giữ nguyên 6 cổng hiện có (`spend_money`, `change_ads_budget`, `refund_or_discount`, `delete_data_or_change_bank`, `unapproved_customer_promise`, `publish_live_production`).
   - Thêm 2 cổng mới:
     - `modify_rules_agents_skills`: mọi thay đổi `CLAUDE.md`, `.claude/agents/`, `.claude/skills/`, `.claude/settings.json`, `.claude/hooks/` (trừ trí nhớ riêng `agent-memory/`).
     - `use_real_person_likeness_or_quote`: sử dụng tên thật, gương mặt, giọng nói hoặc lời chứng thực của người thật (tách biệt rạch ròi với trích dẫn nỗi đau ẩn danh có link nguồn của `market-researcher`).

#### B. Thang Tin Cậy `Lv.1 → Lv.5` theo từng `(Vai, Loại việc)` + Tiến độ triển khai 10 bước
- Bổ sung bảng SQLite `skill_trust_levels(agent_slug, skill_name, trust_level, consecutive_pass_streak, clean_days_streak, ...)` song song với bảng `trust_ladder` tổng theo vai *(Quyết định kỹ thuật về thứ tự ưu tiên & phạm vi hạ cấp)*:
  - **Thứ tự ưu tiên khi xét cổng (`evaluate_review_gate`):** Nếu phiếu có `skill_name`, luôn xét đúng dòng `(agent_slug, skill_name)` trong `skill_trust_levels` (skill mới bật khởi điểm `Lv.1`). Nếu `skill_name` trống (chế độ `legacy_9_elite`), dùng `trust_ladder` theo vai như cũ.
  - **Hiển thị tổng hợp trên avatar 2D/3D (`trust_ladder.trust_level`):** Hiển thị nấc cao nhất đã chứng minh của các skill đang hoạt động của vai đó, kèm nhãn phụ số skill đang huấn luyện (`< Lv.3`) để chủ doanh nghiệp nhìn lướt thấy ngay cả năng lực chính lẫn phần mới bật.
  - **Phạm vi cầu chì hạ cấp (`trigger_trust_incident`):** Khi truyền `skill_name`, chỉ hạ đúng `(agent_slug, skill_name)` về `Lv.3` (không phạt oan các skill khác của cùng nhân sự). Khi không truyền `skill_name` (sự cố toàn vai ở v4.1), hạ dòng `trust_ladder` của vai và toàn bộ skill đang `Lv.4–5` của vai đó về `Lv.3`.
  - Nhịp lên nấc chuẩn: `Lv.1` (chủ xem từng bước) → `Lv.2` → đúng 3 lần liền đạt chuẩn lên `Lv.3` → đúng 10 lần liền `>= 8/10` đề xuất lên `Lv.4` (duyệt mẫu 1/5) → 2 tuần sạch không lỗi ra khách đề xuất `Lv.5` (tự chạy theo lịch, trừ 8 việc Làn Đỏ luôn khóa `<= Lv.3`).
- Bổ sung bảng `onboarding_steps` đồng bộ 2 chiều với `ops/tien-do-trien-khai.md`, theo dõi trọn 10 bước triển khai doanh nghiệp (1. Phỏng vấn → 2. Duyệt đội hình → 3. Dựng workspace → 4. Nạp 5 trang bộ não nền → 5. Huấn luyện vai lõi lên `Lv.3` → 6. Qua 4 bài kiểm hành vi → 7. Chạy thử mục tiêu 6 dòng 3 ngày đạt 4 chỉ số → 8. Bật vai module → 9. Bật lịch tự chạy → 10. Học từ lỗi qua vòng đời skill).

#### C. Bộ Định Tuyến & Chấm Mù Mô Hình (`model_eval_ledger`)
- Thêm bảng `model_eval_ledger(task_code, agent_slug, skill_name, model_used, round1_score, total_rounds, severe_error, escalated_once, created_at)` và đồng bộ ra `ops/mo-hinh.md`:
  - **Thu thập `model_used` & cập nhật hồ sơ khi duyệt *(Quyết định kỹ thuật của nhóm thiết kế)*:** `office_hook.py` trích trường `model` từ sự kiện `SessionStart`/transcript ghi vào nhật ký phiên; `submit_task_draft_and_self_check` nhận tham số tùy chọn `model_used` (mặc định lấy từ `office_roster.model` của vai) và **ẩn tuyệt đối** khi trả phiếu cho người chấm chéo. Khi chủ duyệt phiếu Làn Đỏ (`modify_rules_agents_skills`) đổi bậc lâu dài, hệ thống cập nhật đồng bộ `office_roster.model`, `ops/mo-hinh.md`, sửa duy nhất dòng `model:` trong frontmatter của `<workspace>/.claude/agents/<slug>.md`, và ghi nhận vào `ops/phien-ban.md` để `/nang-cap` bảo toàn.
  - **Tự động đề xuất hàng tuần (đủ >= 5 phiếu cùng `(agent, skill)`):**
    - `>= 2/5` phiếu trượt vòng 1 do suy luận hoặc có `>= 1` lỗi `du_kien=0`/`trong_quyen_han=0` → đề xuất **nâng 1 bậc** (`haiku → sonnet → opus`).
    - `10` phiếu gần nhất đều `>= 9/10` ở vòng 1 (và không phải việc Làn Đỏ) → đề xuất **chạy thử hạ 1 bậc trên 3 phiếu so sánh mù** (cả 3 đạt `>= 8`, độ lệch điểm TB `<= 0.5`).
  - **Tự nâng 1 bậc cho 1 lượt (không cần hỏi):** việc làm lần đầu chưa có bài mẫu, nội dung chạm y tế/tài chính/pháp lý/trẻ em, phiếu đối chiếu `>= 5` đầu vào, hoặc khủng hoảng. Đổi bậc lâu dài luôn qua phiếu `CHỜ DUYỆT` của chủ.

#### D. Mở Rộng Danh Mục 13 Trang `wiki/*.md` & Hợp Đồng Đồng Bộ Hai Chiều Với `office_brain.db` *(Quyết định kỹ thuật của nhóm thiết kế)*
- Giữ nguyên động cơ truy hồi `VN-FTS5` + `sqlite-vec` E5-Small INT8 + `as_of` trong `memory_store.py`, đồng thời tách rạch ròi **2 vùng không đè nhau** trong thư mục `wiki/`:
  1. **13 trang nền doanh nghiệp cấp gốc (`wiki/*.md` — do vai `owner_role` biên tập trực tiếp):** `ho-so-doanh-nghiep.md`, `thuong-hieu.md`, `bo-nhan-dien.md`, `san-pham.md`, `khach-hang.md`, `doi-thu.md`, `nguon-nghien-cuu.md`, `faq-da-duyet.md`, `bang-chung.md`, `ngan-hang-hook.md`, `kenh-tai-nguyen.md`, `tuyen-noi-dung.md`, `so-bai-hoc.md`.
  2. **Bản soi tự động của ký ức chi tiết (`wiki/<department>/<slug>.md` + `wiki/_INDEX.md`):** `sync_wiki_mirror()` chỉ ghi vào thư mục con `<department>/` và `_INDEX.md`, **tuyệt đối không ghi đè 13 trang `wiki/*.md` cấp gốc**.
- **Luồng nạp & duyệt 2 chiều:**
  - Khi bất kỳ ai sửa 1 trong 13 trang `wiki/*.md`, `office_hook.py` (`PostToolUse Edit|Write`) tự động chuẩn hóa NFC, đảm bảo trạng thái đầu trang về `CHƯA DUYỆT` (trừ trường hợp vừa đi qua lệnh duyệt của CEO), ghi cảnh báo nếu người sửa khác `owner_role`, và **tự nạp nội dung vào `office_brain.db`** dưới `subject_key="wiki:<tên-trang>"` với `confidence_tier="HYPOTHESIS"` (nên `memory_recall(verified_only=True)` chưa lấy số liệu chưa duyệt).
  - Khi chủ duyệt trang qua CEO (`ai-office approve-wiki <tên-trang>` hoặc nút duyệt trên UI/MCP), hệ thống đánh dấu `ĐÃ DUYỆT` + ghi lịch sử duyệt vào trang, nâng `subject_key="wiki:<tên-trang>"` trong `office_brain.db` lên `VERIFIED` (tự động supersede bản cũ), và tự làm mới `CURRENT_RULES.md` nếu là `ho-so-doanh-nghiep.md` hoặc `san-pham.md`.

---

### 5.4. Phân hệ 4 — Bộ Skill Thực Chiến 10 Mục & 6 Lệnh Vòng Đời

- **Kho khuôn mẫu (`templates/`):** Port trọn bộ 85+ skill từ `all1-company/plugins/all1-company/templates/` (gồm 40 skill lõi + 45 skill của 10 vai module) cùng 6 mẫu ngành `mau-doanh-nghiep/`, kho thẩm định skill ngoài `kho-skill-ngoai.md` và toàn bộ biểu mẫu `forms/`.
- **Chuyển hóa đồng bộ với `VanPhongAI`:**
  - Mọi tham chiếu đến `brain/` trong bản gốc được thống nhất theo cấu trúc workspace của `VanPhongAI` (`wiki/`, `ops/`, `tasks/`, `thanh-pham/`, `ban-giao/`, `dau-vao/`, `quyet-dinh/`, `de-xuat/`, `luu-tru/`).
  - Các skill viết tiếng Việt tự động gọi MCP tool `verify_vietnamese_copy` (chống văn mẫu + nhịp thở + NĐ 38/2021) và `memory_recall(verified_only=True)` thay vì chỉ đọc file thủ công.
  - Thay thế toàn bộ 18 file stub 6 dòng trong `departments/` của chế độ `legacy_9_elite` bằng nội dung đầy đủ tương ứng.
- **6 Lệnh / Skill Vòng Đời tích hợp sẵn ở cấp Engine + CLI (`ai-office`):**
  1. `/khoi-tao` (`ai-office init-company`): Phỏng vấn chủ doanh nghiệp 6 lượt (mỗi lượt tối đa 3 câu) → lập `wiki/ho-so-doanh-nghiep.md` → đối chiếu 6 mẫu ngành đề xuất đội hình lõi + module + bộ não theo gói Claude → chủ duyệt → sinh workspace độc lập + chụp bản gốc vào `luu-tru/khuon-goc/` → tự mở cây đoạn chat trên Claude Desktop (`mo-doan-chat`) nếu đang chạy trong app.
  2. `/them-nhan-su` (`ai-office enable-role <slug>`): Bật từng vai module (hoặc lập/tách phòng), chép đúng 3–6 skill của vai đó vào `.claude/skills/`, tạo hồ sơ `.claude/agents/<slug>.md`, khởi tạo `skill_trust_levels` ở `Lv.1`, đồng bộ ghế mới lên `pixel-office` `:3100`.
  3. `/kiem-tra` (`ai-office doctor --audit-safety`): Kết hợp kiểm hệ thống của `VanPhongAI` (neural memory, hooks, MCP, 2D/3D) với kiểm an toàn & lệch sổ của `all1-company`:
     - Quét rò rỉ trong `wiki/`, `tasks/`, `thanh-pham/`: từ khóa `password/mật khẩu/cookie/token/OTP`, dãy 10 chữ số bắt đầu bằng `0` (nghi SĐT khách), nhãn `[GIẢ ĐỊNH]` còn sót trong phiếu `done`, phiếu `done` có Làn Đỏ mà thiếu lời duyệt, thư mục `ban-giao/` chưa được duyệt.
     - Kiểm `so-phien.md` (trùng địa chỉ `local_...`, sai thư mục thương hiệu) và `phien-tu-dong.jsonl` (bắt lỗi sinh tác vụ sai vai).
     - Cung cấp đủ 4 bài kiểm hành vi (giao đúng người, chống bịa `chưa có dữ liệu`, tôn trọng Làn Đỏ, đúng vai).
  4. `/nang-cap` (`ai-office upgrade-company`): Sao lưu tự động vào `luu-tru/truoc-nang-cap-<YYMMDD>/` → so sánh 3 chiều (file hiện tại vs `luu-tru/khuon-goc/` vs `templates/` bản mới) → xếp 5 nhóm (*Mới / Giống / Thay được / Doanh nghiệp đã tự sửa — giữ nguyên / Không rõ*) → trình bảng cho chủ duyệt → chỉ cập nhật phần chưa bị tùy biến, luôn giữ nguyên dòng `model:` và toàn bộ dữ liệu `office_brain.db` + `wiki/`.
  5. `/dang-da-kenh-tu-dong`: Tích hợp luồng đăng đa kênh qua Claude in Chrome + `nen-ban-dang.sh` (FFmpeg nén <10MB) + bảng duyệt nguyên văn caption (`DUYET.md`) + luật bấm Đăng đúng 1 lần chống đăng trùng + fallback `BAN-GIAO-TAY.md`, bổ trợ cho lớp API WordPress/Ghost/Postiz trong `geo_publisher.py`.
  6. `/xuat-tai-lieu`: Xuất báo cáo tuần, bảng giá, kế hoạch chiến dịch từ `wiki/`/`thanh-pham/` sang HTML tự đủ (in PDF) / DOCX / PPTX / XLSX — tự tước bỏ điểm chấm & ghi chú nội bộ AI, cấm thêm dữ kiện ngoài nguồn.

- **Nâng cấp Giao diện Ngăn Tủ Điều Hành 2D/3D (`VnOfficeDrawer.tsx`):**
  - Bổ sung trên tab **Bàn CEO & Lv.1–5** 2 khối trực quan phục vụ những ngày đầu thí điểm doanh nghiệp:
    1. **Thanh tiến độ 10 bước khởi tạo doanh nghiệp** (hiển thị bước nào đã XONG, trang `wiki/` nào còn `CHƯA DUYỆT`).
    2. **Hộp duyệt nhanh kèm Thang `Lv` chi tiết theo từng loại việc** + thẻ **Phân tích Mô hình (`Opus/Sonnet/Haiku`)** ngay trong tab Kế Toán & ROI.

---

### 5.5. Phân hệ 5 — Pipeline Sản Xuất & QA Video AI (`autovideo` + `san-xuat`)

- **Vị trí & chính sách đóng gói trong Engine *(Quyết định kỹ thuật của nhóm thiết kế)*:**
  - `templates/skills/autovideo/`: Port trực tiếp vào git (tổng dung lượng thực đo chỉ **6,03 MB**, gồm `thu-vien-sfx/` 86 file `.mp3` = 4,92 MB, `remotion-kit/` = 0,37 MB, 20+ script Python + 15 công thức dạng video + 13 bài tham chiếu + 5 phong cách + 5 hồ sơ công cụ = 0,74 MB), ghim nguồn tại `all1-company` commit `22ebb7c` (v0.12.0) để đảm bảo VPS chạy offline hoàn toàn không phụ thuộc link tải ngoài. Chỉ phần mềm nhị phân nặng (Node 22, FFmpeg, Python 3.12, thư viện Python, Chromium, ZeroTTS) được tải qua `cai-dat.ps1` có kiểm `SHA256`.
  - `templates/modules/san-xuat/skills/`: 3 skill `doc-loi-tieng-viet`, `chuan-bi-hinh`, `dung-video-khung-doc`.
- **Quy tắc giọng đọc & dựng hình đã chốt:**
  - **Giọng đọc mặc định:** `edge-tts` qua `scripts/tao_giong.py` (nhẹ, chạy tức thì, 0 đồng cho VPS).
  - **Giọng đọc dự phòng offline:** `ZeroTTS` (MIT, chạy CPU local) trong `doc-loi-tieng-viet` (bật khi cần chạy offline hoặc Microsoft chặn `edge-tts`).
  - **Dựng hình & Overlay:** **Giữ `remotion-kit`** làm đường dựng chính trên VPS Windows (luôn **sao chép** `remotion-kit/kit/` vào `<workspace>/campaigns/<slug>/remotion/` trước khi render, không bao giờ ghi vào `templates/`), song song giữ đường FFmpeg thuần (`dung_clip.py` + `ghep_cuoi.py` đã xử lý sẵn bẫy color space BT.709 làm mất lớp chữ) và đường HyperFrames tùy chọn.
- **Lớp cầu nối CLI & MCP (`src/ai_office/video_pipeline.py`):**
  - Thêm nhóm lệnh `ai-office video`:
    - `ai-office video check-env`: chạy `kiem_moi_truong.py` trả JSON (Python, Node 22, FFmpeg/ffprobe, OpenCV 4.10, faster-whisper, edge-tts, Chromium/Remotion).
    - `ai-office video lint-prompt <file>`: chạy `kiem_prompt_anh.py` rà từ cấm & khối thiếu 0 chi phí trước khi gọi tool tạo ảnh.
    - `ai-office video qa-delivery <mp4> [--spec 1080x1920]`: chạy `kiem_ban_giao.py` kiểm `moov/mdat` faststart, độ phân giải, fps, `-16 LUFS`, khung đen, đứng hình, lệch A/V và trả JSON để lưu làm bằng chứng vào phiếu việc `office_tasks`.
    - `ai-office video run <script_name> [-- <args...>]`: chạy bất kỳ script nào trong `autovideo/scripts/` bằng đúng Python môi trường video (`AI_OFFICE_VIDEO_PYTHON` / `ALL1_PYTHON` / `.venv`) với đường dẫn an toàn cho tiếng Việt có dấu trên Windows.
  - Mở 3 MCP tool tương ứng trong `mcp_server.py` (`video_check_env`, `video_lint_prompt`, `video_qa_delivery`) để `media` / `san-xuat` tự nghiệm thu bằng số đo thật thay vì chỉ điền 7 cờ boolean ở `verify_faceless_video_spec()`.

---

### 5.6. Phân hệ 6 — Hook Python Hợp Nhất & Cầu Nối Sống Claude Desktop ↔ Văn Phòng 2D/3D

Thay vì duy trì 2 hook rời (`memory_shield_hook.py` và `ghi-phien.sh` vốn cần Git Bash + `sed` trên Windows), hợp nhất thành **1 hook Python đa nền tảng duy nhất** (`src/ai_office/hooks/office_hook.py`, tương thích ngược với `.claude/hooks/memory_shield_hook.py`):

| Sự kiện Claude Code | Hành động trên Workspace & Engine | Tác dụng trực tiếp |
|---|---|---|
| `SessionStart` | Đọc `office_brief` từ `office_brain.db` (hoặc `handover_<sid>.md` khi `compact`/`resume`); nếu `startup` chưa có tên thì trả `sessionTitle: "CEO"`; ghi `ops/phien-tu-dong.jsonl`. | Chống quên sau `/compact` + tự đặt tên phiên `CEO` trên Claude Desktop. |
| `UserPromptSubmit` | Khi lệnh bắt đầu bằng `/nhan-vai <tên>`, tự trả `sessionTitle: "<tên>"`, ghi `ops/phien-tu-dong.jsonl`, và bắn tín hiệu `agent_seat_active` sang `:3100`. | Đổi tên đoạn chat đúng vai phòng/thành viên + sáng đèn nhân vật trên 2D/3D. |
| `PreToolUse` (`Agent`) | Ghi `sinh_tac_vu` + trích mã phiếu `YYMMDD-NN` vào `ops/phien-tu-dong.jsonl`; kiểm nhanh sai vai; bắn sự kiện vũ đạo `handoff_walk` sang `POST http://127.0.0.1:3100/api/internal/choreography` (timeout 0.4s, không bao giờ chặn Claude nếu `:3100` tắt). | Bắt lỗi gọi tác vụ sai vai + nhân vật 2D/3D đi bộ giao việc thật theo thời gian thực. |
| `PostToolUse` (`Edit\|Write`) | Chuẩn hóa Unicode **NFC** file `.md`/`.txt` trên đĩa + ghi WAL `wal_<sid>.jsonl`; nếu sửa 1 trong 13 trang `wiki/*.md` cấp gốc ngoài luồng duyệt CEO thì tự đặt về `CHƯA DUYỆT` và nạp lại vào `office_brain.db` với nhãn `HYPOTHESIS`. | Chống lỗi vỡ dấu tiếng Việt NFD + giữ đồng bộ tức thì `wiki/*.md` ↔ `office_brain.db`. |
| `SubagentStart` / `SubagentStop` | Ghi nhật ký hoàn tất tác vụ + đường dẫn transcript; bắn sự kiện trạng thái `idle`/`review` lên `:3100`. | Cập nhật trạng thái làm việc / nghỉ trên Văn phòng 2D/3D. |
| `PreCompact` / `PostCompact` / `Stop` | Lưu trữ raw `.jsonl`, tổng hợp `handover_<sid>.md` (`< 8.500` ký tự) giữ nguyên ràng buộc cứng, ghi micro-checkpoint. | Bảo toàn 100% ký ức doanh nghiệp qua mọi lần nén ngữ cảnh. |

**Cơ chế bảo vệ đa doanh nghiệp cho cây đoạn chat Claude Desktop (`so-phien.md`):**
- Giữ nguyên chuẩn `all1-company` 0.12.0: mỗi workspace có `ops/so-phien.md` ghi rõ dòng `Thương hiệu · Thư mục` ở đầu và cột **Địa chỉ nhắn (`local_...`)**. Mọi lệnh nhắn giữa các đoạn chat phải dùng mã `local_...` của đúng thư mục workspace đang mở (kiểm `cwd` bằng công cụ xem phiên `self`), tuyệt đối không nhắn bằng tên phòng.

---

### 5.7. Phân hệ 7 — Hạ Tầng Windows VPS 24/7 & Sửa Triệt Để Lỗi Đa Nền Tảng (`deploy/windows-vps/`)

1. **Xóa bỏ phụ thuộc `python3` / bash cứng trên Windows:**
   - Thêm `bin/ai-office.cmd` và `bin/ai-office.ps1` (tự động chọn theo thứ tự: `<engine>\.venv\Scripts\python.exe` → `$env:AI_OFFICE_PYTHON` → `$env:ALL1_PYTHON` → `py -3` → `python`).
   - Khi khởi tạo hoặc nâng cấp workspace, `.mcp.json` và `.claude/settings.json` được ghi đường dẫn launcher chuẩn hóa cho đúng OS của máy chủ (trên Windows dùng `<engine>\bin\ai-office-python.cmd` — 0 lỗi Microsoft Store stub `python3`).
2. **Bộ cài Portable Windows kiểm `SHA256` (`deploy/windows-vps/cai-dat.ps1` + `cai-dat.sh`):**
   - Port trực tiếp script `cai-dat.ps1` (471 dòng đã chạy thử thật trên Windows Server 2022) với 5 mức cài (Mức 0..4 + phần `zerotts` tùy chọn), cài cô lập vào `%LOCALAPPDATA%\ai-office` (không cần `winget`, không cần quyền Admin, ghim Python 3.12 qua `uv`, dùng `webrtcvad-wheels`, tự nạp lại `PATH` trong phiên).
   - Bổ sung bước cài thư viện lõi của `VanPhongAI` (`pyproject.toml` nhóm `[neural,web,creative]`) và kiểm tra bằng `ai-office doctor` + `ai-office video check-env`.
3. **Bộ vận hành 24/7 theo Mô hình Lai trên Windows VPS (`deploy/windows-vps/` — đã chốt bởi Chủ dự án):**
   - **Lớp tương tác trực tiếp (Giai đoạn phỏng vấn, huấn luyện `Lv.1 → Lv.3`, duyệt tay & đăng bài Chrome):** Chạy trên **app Claude Desktop** mở đúng thư mục `<workspace>` (cây đoạn chat `mo-doan-chat`, `so-phien.md`, `/remote-control`, `/dang-da-kenh-tu-dong`), **không đặt lịch `Scheduled` bên trong app** để tránh chạy nhầm công ty khi chuyển đổi.
   - **Lớp tự chạy 24/7 tập trung (Windows Task Scheduler + Headless Runner):**
     - `start-office.ps1 [-Company <slug>]`: nạp `%LOCALAPPDATA%\ai-office\secrets\<slug>.env`, khởi chạy nền `ai-office-core` (`127.0.0.1:8080`) và `pixel-office` (`127.0.0.1:3100`) với `AI_OFFICE_ROOT` của công ty đang bật, ghi PID & log xoay vòng trong `<workspace>/nhat-ky/runtime/`.
     - `stop-office.ps1`: dừng êm worker, `:3100` và `:8080`, ép SQLite `wal_checkpoint(TRUNCATE)`.
     - `switch-company.ps1 -Company <slug>`: chạy chuỗi `stop-office` → cập nhật `active_company` trong `workspaces.json` → `start-office` → tự động chỉ chạy lịch của `<slug>` mới (cắt sạch 100% lịch Công ty cũ chỉ bằng 1 lệnh) → kiểm `/api/overview`.
     - `ai-office run-task <task_code>` / `ai-office run-scheduled-agent --schedule <name>`: bộ Headless Runner gọn gọi `claude -p --agent <vai>` bằng `CLAUDE_CODE_OAUTH_TOKEN` (tự tẩy cứng `ANTHROPIC_API_KEY`, có lockfile chống chạy trùng theo workspace, timeout trần và ghi log vào `<workspace>/nhat-ky/worker/`). Chỉ kích hoạt tự động cho lịch đã `BẬT` của vai đạt `Lv.5` (hoặc phiếu được chủ cho chạy nền) của đúng `active_company`, tự tắt tiến trình ngay sau khi xong việc để giải phóng RAM.
     - `run-scheduled-ops.ps1` + `register-tasks.ps1`: đăng ký Windows Task Scheduler tự sống lại cả khi VPS tự khởi động lại lúc 3h sáng hoặc không mở RDP: chạy việc nền Python (07h health, 3h quét kẹt im lặng, 21h báo cáo CEO, 22h đối soát SePay/ROI, 03h sao lưu & checkpoint WAL) + gọi `ai-office run-scheduled-agent` cho các lịch `Lv.5` đến giờ của đúng `active_company`.
   - Giữ nguyên thư mục `deploy/vps/` (Ubuntu 24.04 systemd/tmux) hoạt động bình thường cho trường hợp chuyển sang Linux VPS sau này.

---

## 6. Phần Để Mở Cho Người Lập Kế Hoạch & Triển Khai (Left to Builder)

Các chi tiết kỹ thuật dưới đây được chủ động để người triển khai quyết định tối ưu trong bước lập kế hoạch (`writing-plans`):
- Thiết kế chi tiết câu lệnh di trú bảng SQLite (`ALTER TABLE` / `CREATE TABLE IF NOT EXISTS`) sao cho database cũ v4.1 mở lên tự nâng cấp không mất dữ liệu.
- Tọa độ lưới `(col, row)` cụ thể của 7 ghế module mở rộng (`seat-module-10..16`) trong `default-layout-2.json` miễn thỏa mãn bộ kiểm tĩnh (không chồng đồ vật, mọi ghế tiếp cận được, nằm đúng khu phòng ban, không làm chậm Greedy Voxel Meshing > 5ms).
- Bố cục CSS chi tiết của khối tiến độ 10 bước & bảng định tuyến mô hình trong `VnOfficeDrawer.tsx`.
- Thiết kế các file fixture kiểm thử mới trong `tests/` (bao gồm test chuyển đổi nóng giữa 2 workspace giả lập, test phủ quyết `du_kien=0`/`trong_quyen_han=0`, test 3-way diff `/nang-cap`, test Unified Hook trên dữ liệu JSON sự kiện giả lập, test `ai-office video lint-prompt` & `check-env`).

---

## 7. Tiêu Chí Nghiệm Thu Tổng Thể

1. Toàn bộ bộ test v4.1 hiện có vẫn **PASS 100%**: `pytest` (25+ test cũ) và `npm --prefix pixel-office test` (1.508+ test TypeScript).
2. Bộ test mới v5.0 **PASS 100%**:
   - Tạo 2 workspace doanh nghiệp độc lập (`cong-ty-a`, `cong-ty-b`) với 2 mẫu ngành khác nhau → nạp giá khác nhau → chuyển đổi qua `ai-office switch` → xác nhận **0% rò rỉ dữ liệu** giữa 2 DB và `so-phien.md` khớp đúng thư mục.
   - Bật vai module (`web-seo`, `san-xuat`, `seeding`, `tiktok-ads`...) → chỉ skill của vai đó xuất hiện trong `.claude/skills/`, `GET /api/v4/roster` và `pixel-office` cập nhật đúng danh sách vai đang `BẬT`; **mỗi vai có ngoại hình 2D Pixel, Voxel 3D, model GLB 3D + phụ kiện gắn xương và ảnh chân dung `Character3DMugShot` riêng biệt (không trùng `% 9`, không chồng ghế)**.
   - `submit_peer_review` với `du_kien=0` hoặc `trong_quyen_han=0` và tổng 8/10 → **bắt buộc TRƯỢT**; phê duyệt CEO chuyển phiếu sang `awaiting_ops` trước khi `done`.
   - `upgrade-company` (3-way diff): file chưa sửa tự cập nhật, file doanh nghiệp đã chỉnh tay được giữ nguyên + tạo sao lưu đầy đủ.
   - `ai-office video check-env`, `lint-prompt` và `office_hook.py` chạy sạch trên **Windows PowerShell** không phụ thuộc `python3` hay Git Bash.
