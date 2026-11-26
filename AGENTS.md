# AGENTS.md — Quy Chuẩn Vận Hành Đa Agent (`VanPhongAI`)

Tài liệu định hướng nhanh cho Google Antigravity, OpenAI Codex, Claude Code và Backend `ALL1`:

- **Thư mục Kỹ năng Nghề nghiệp Chung (`skills/`):** Chứa trọn bộ **26 Skills chuẩn 4-file** (`SKILL.md` + `input.schema.json` + `output.schema.json` + `tools.json`) phủ khắp Tầng 0 (`CAO` & `Autopilot 24/7`), Tầng 1 (`Brand, Competitor, Content, Carousel 3:4 & Look Ledger`), Tầng 2 (`Studio Motion HTML 9:16`), Tầng 3 (`All1 Browser Publisher, Meta Ads Doctor & Multi-Platform 4-State Audit`) và gói cầu nối Tầng 4 (`ALL1 Chat Bowtie`).
- **Thư mục Bộ Não Từng Thương Hiệu (`workspace/brands/<brand-slug>/`):** Cô lập hoàn toàn từng sản phẩm/khách hàng (`input/`, `ssot/`, `memory/`, `campaigns/`, `dist/`).
- **Giao diện Web Văn Phòng Kính AI 3D (`src/office-server/` & `src/office-ui/`):**
  - Mở ngay Văn Phòng 3D & Bàn Điều Hành Đa Brand trên trình duyệt: `npm start` (hoặc bấm đúp `start-office.bat` / `npm run vp -- office`) → `http://127.0.0.1:4173`.
- **Lệnh CLI & Kiểm Định Nhanh:**
  - Khởi tạo Brand mới: `npm run vp -- init-brand <slug>`
  - Khảo sát tự động & chọn Phễu 5 ngành: `npm run vp -- recon [--url https://...]`
  - Biên dịch `brand_context.json` & `all1-chat-kb/`: `npm run vp -- compile`
  - Chẩn đoán Meta Ads CSV & tự học: `npm run vp -- diagnose-ads --csv <file.csv>`
  - Kiểm định 3 bài test cổng chặn & SSOT Lint: `npm run vp -- gatekeeper`
- **Bộ lệnh Claude Code (`/vp-*` trong `.claude/commands/`):**
  - Thiết lập Brand Bible & Quyền tự động lần đầu: `/vp-setup`
  - Chạy trọn chuỗi Tầng 1 → Đăng bài chữ → Meta Ads (hoặc qua `.\scripts\run-tang1.ps1`): `/vp-chay`
  - Báo cáo tổng hợp chỉ đọc (ưu tiên mục Việc chờ Chủ): `/vp-baocao`
  - Chỉ soi các URL trang đối thủ được truyền vào: `/vp-doithu <url...>`
  - Dừng khẩn cấp (tắt hết Ads hệ thống + tắt quyền tự động + reset thang tin cậy): `/vp-dung`
