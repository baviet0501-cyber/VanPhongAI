# AGENTS.md — Quy Chuẩn Vận Hành Đa Agent (`VanPhongAI`)

Tài liệu định hướng nhanh cho Google Antigravity, OpenAI Codex, Claude Code và Backend `ALL1`:

- **Thư mục Kỹ năng Nghề nghiệp Chung (`skills/`):** Chứa trọn bộ **22 Skills chuẩn 4-file** (`SKILL.md` + `input.schema.json` + `output.schema.json` + `tools.json`) phủ khắp Tầng 0 (`CAO`), Tầng 1 (`Brand, Competitor, Content`), Tầng 3 (`All1 Browser Publisher & Meta Ads Performance`) và gói cầu nối Tầng 4 (`ALL1 Chat Bowtie`).
- **Thư mục Bộ Não Từng Thương Hiệu (`workspace/brands/<brand-slug>/`):** Cô lập hoàn toàn từng sản phẩm/khách hàng (`input/`, `ssot/`, `memory/`, `campaigns/`, `dist/`).
- **Lệnh CLI & Kiểm Định Nhanh:**
  - Khởi tạo Brand mới: `npm run vp -- init-brand <slug>`
  - Khảo sát tự động & chọn Phễu 5 ngành: `npm run vp -- recon [--url https://...]`
  - Biên dịch `brand_context.json` & `all1-chat-kb/`: `npm run vp -- compile`
  - Chẩn đoán Meta Ads CSV & tự học: `npm run vp -- diagnose-ads --csv <file.csv>`
  - Kiểm định 3 bài test cổng chặn & SSOT Lint: `npm run vp -- gatekeeper`
