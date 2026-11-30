# VN AI Office OS v3.0 — Hệ Điều Hành Văn Phòng AI Đa Phòng Ban Trên Gói Claude Ultra (`20x`)

> **Giải pháp Production toàn diện khắc phục triệt để bệnh "hay quên" (`amnesia`) của MausBot / AI Agent trên tiếng Việt**, vận hành 8 phòng ban phối hợp nhịp nhàng trên 1–2 ghế **Claude Ultra (`20x` — `$200/tháng`)** kèm cơ chế kiểm soát **Làn Đỏ (`Red-Lane Governance`)** an toàn tuyệt đối cho doanh nghiệp Việt Nam.

---

## 1. Kiến Trúc Tổng Thể 4 Tầng (`VN AI Office v3.0`)

```text
┌────────────────────────────────────────────────────────────────────────────────────────┐
│ TẦNG 4: ĐIỀU HÀNH DI ĐỘNG & BÀN CHỈ HUY TRỰC QUAN (CEO CONTROL PLANE)                  │
│ • Web Command Center (FastAPI + Vanilla CSS/JS)  • Claude Remote Control (App ĐT)      │
│ • Telegram Official `claude/channel` MCP         • Lark Card 2.0 & Zalo OA ZBS 2026    │
├────────────────────────────────────────────────────────────────────────────────────────┤
│ TẦNG 3: 8 ĐỘI QUÂN AI CHUYÊN BIỆT (CLAUDE CODE SUBAGENTS & PAPERCLIP `agentcompanies`) │
│ 1. chief-of-staff (Opus)          5. creative-media-producer (Sonnet + Playwright PNG) │
│ 2. market-researcher (Sonnet)     6. sales-cskh-specialist (Sonnet + VN-CHAMP-BANT)    │
│ 3. marketing-strategist (Opus)    7. brand-qa-guardian (Opus + NĐ 38/2021 Gate)        │
│ 4. content-studio-writer (Sonnet) 8. analytics-optimizer (Sonnet + Nightly Dream)      │
├────────────────────────────────────────────────────────────────────────────────────────┤
│ TẦNG 2: DÂY CHUYỀN ĐA KÊNH 1-RA-10 & XUẤT BẢN NHÁP AN TOÀN (`SAFE-DRAFT STAGING`)      │
│ • CORE_TRUTH_PACK.yaml + ASSET_DEPENDENCY_GRAPH.json (Chống "thối rữa sự thật" 100%)   │
│ • Dual-Layer GEO (`@graph` JSON-LD + `llmstxt.org` v2.1) • WP / Ghost v6 / Postiz v1   │
├────────────────────────────────────────────────────────────────────────────────────────┤
│ TẦNG 1: BỘ NHỚ ĐA THỜI GIAN TIẾNG VIỆT & KHIÊN CHỐNG QUÊN (`ai_office.memory_store`)   │
│ • SQLite WAL + Dual-Column VN-FTS5 (`đ/Đ -> d/D` + Bigrams) + `sqlite-vec` E5-Small    │
│ • Bi-Temporal (`subject_key` auto-supersede + `as_of` time-travel) + Obsidian `wiki/`  │
│ • Zero-Loss Hooks (`PostToolUse` NFC -> `PreCompact` -> `SessionStart`) + Diff N >= 2  │
└────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Kết Quả Kiểm Chứng Thực Nghiệm (`VERIFICATION_REPORT.md`)

Chạy trực tiếp bằng lệnh `./bin/ai-office benchmark` và `pytest -v` trên CPU (không cần GPU, không tốn API token ngoài):

| Kiến trúc Bộ nhớ (30 tài liệu đa phòng ban, 20 truy vấn tiếng Việt) | Hit@1 | Hit@3 | MRR | Không dấu + `đ/Đ` | Rò rỉ giá/chính sách cũ | Độ trễ `p50` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| 1. `OpenMausBot` Word-Overlap gốc | 50.0% | 70.0% | 0.592 | **0.0%** | **100.0%** (Nguy hiểm) | 0.04 ms |
| 2. Stock SQLite FTS5 (`porter unicode61`) | 55.0% | 85.0% | 0.696 | 60.0% | **100.0%** | 0.13 ms |
| 3. SQLite FTS5 (`remove_diacritics 2` AND — Bẫy `U+0111 đ`) | 35.0% | 45.0% | 0.392 | **20.0%** | **100.0%** | 0.11 ms |
| 4. `VN-AI-Office` Lexical (`VN-FTS5` + `đ/Đ` + Bi-Temporal, thô) | 85.0% | 85.0% | 0.850 | **100.0%** | **0.0%** | ~4.1 ms |
| 5. `VN-AI-Office v3.0` Hybrid (`VN-FTS5` + `E5-Small INT8`, thô) | 90.0% | **95.0%** | 0.925 | **100.0%** | **0.0%** | ~14.5 ms |
| **6. `VN-AI-Office v3.0` Champion (`VN-FTS5` + `E5-Small INT8` + Tags)** | **100.0%** | **100.0%** | **1.000** | **100.0%** | **0.0%** | **~14.5 ms** |

---

## 3. Khởi Chạy Nhanh Trong 5 Phút

### Bước 1: Kiểm tra sức khỏe toàn diện hệ thống (`doctor`)
```bash
./bin/ai-office doctor
```

### Bước 2: Điền 1 trang thông tin doanh nghiệp duy nhất
Mở tệp `CURRENT_RULES.md` và điền mục tiêu 90 ngày, chân dung khách hàng (ICP), bảng giá chuẩn và quy tắc xưng hô thương hiệu.

### Bước 3: Mở Bàn Điều Hành Web Command Center hoặc chạy trực tiếp trên Claude Code
- **Mở giao diện điều hành trực quan cho CEO:**
  ```bash
  ./bin/ai-office serve --host 127.0.0.1 --port 8080
  ```
- **Chạy đội quân 8 phòng ban trực tiếp trong Claude Code (tận dụng 100% gói Claude Ultra `20x`):**
  ```bash
  unset ANTHROPIC_API_KEY   # Đảm bảo trừ vào hạn mức thuê bao Claude Ultra thay vì API lẻ!
  claude
  ```
  Sau đó nhắn:
  > *"@agent-chief-of-staff Đọc CURRENT_RULES.md và điều phối phòng Research + Marketing lập gói sự thật CORE_TRUTH_PACK.yaml cho chiến dịch tháng tới."*
- **Nhập nguyên gói Công ty AI vào `Paperclip AI` (`agentcompanies/v1`):**
  Repository này đã tích hợp sẵn `COMPANY.md`, `.paperclip.yaml` (`schemaVersion: 7`) và `agents/*/AGENTS.md` đạt chuẩn parser nghiêm ngặt của Paperclip.
- **Nếu bạn vẫn muốn giữ `OpenMausBot` hiện tại:**
  Áp dụng bản vá sửa 6 lỗi mất trí nhớ tiếng Việt tại `configs/openmausbot_vietnamese_fix.patch` (`git apply configs/openmausbot_vietnamese_fix.patch`).

---

## 4. Bản Đồ Kho Mã Nguồn & 13 Cẩm Nang Nghiên Cứu Chuyên Sâu (`~1,17 MB`)

### Mã nguồn thực thi (`src/ai_office/` & `.claude/`)
- `src/ai_office/memory_store.py` — Bộ nhớ đa thời gian lai `VN-FTS5` (`đ/Đ` + Bigrams) + `sqlite-vec` (`Xenova/multilingual-e5-small` INT8 ONNX) + đồng bộ Obsidian `wiki/`.
- `src/ai_office/coaching.py` — Động cơ huấn luyện AI từ bản sửa bài của CEO (`Diff-Coaching` với cổng tin cậy `N >= 2`).
- `src/ai_office/copy_qa.py` — Bộ chấm điểm tất định bắt 35+ cụm văn mẫu AI tiếng Việt, nhịp thở video ngắn (`<= 18–20` âm tiết) và Luật Quảng cáo VN (Nghị định 38/2021/NĐ-CP).
- `src/ai_office/security.py` — Khiên 6 lớp khử Prompt Injection từ web đối thủ (CSS ẩn, Unicode Tags `U+E0000`, Markdown ảnh rò rỉ), che khóa bí mật và khóa cứng Làn Đỏ (`require_red_lane_approval`).
- `src/ai_office/geo_publisher.py` — Dây chuyền `1 -> 10` đa kênh + khóa mã băm chống lệch giá (`STALE_FACT_FLAGGED`) + bộ biên dịch `llmstxt.org` v2.1, `@graph` JSON-LD và đẩy nháp an toàn lên WordPress, Ghost v6.0, Postiz v1.
- `src/ai_office/sales_enablement.py` — Khung chấm điểm `VN-CHAMP-BANT` và khai phá VoC tự động khử PII tuân thủ Nghị định 13/2023/NĐ-CP.
- `src/ai_office/bridges/` — Cầu nối chuẩn giao thức Claude Code `claude/channel` MCP (`2025-03-26`), Lark Interactive Card 2.0 và Zalo OA v3 / ZBS 2026 (`ZaloAtomicTokenVault` khóa `fcntl.flock`).
- `.claude/hooks/memory_shield_hook.py` — Khiên chống quên xuyên qua `/compact` và `auto-compact`.

### Bộ 13 Cẩm nang Kỹ thuật & Chiến lược Tiếng Việt (`docs/`)
1. `docs/01-kiem-toan-mausbot-va-paperclip.md` — Kiểm toán mã nguồn `OpenMausBot` & `Paperclip AI` + Ma trận 10 Orchestrators.
2. `docs/02-he-thong-bo-nho-tieng-viet-2026.md` — Kiểm toán 9 hệ thống bộ nhớ AI & Benchmark tiếng Việt trên CPU.
3. `docs/03-kinh-te-hoc-claude-ultra-va-train-ai.md` — Kinh tế học Dual-Pool gói Claude Ultra `$200` + Quy trình 4 trụ cột "Train" AI.
4. `docs/04-cam-nang-marketing-content-geo-2026.md` — Cẩm nang Marketing, chống văn mẫu AI tiếng Việt & GEO 2026.
5. `docs/05-phong-thiet-ke-media-video-va-tts-tieng-viet.md` — Kiến trúc 2 lớp thiết kế đồ họa, Remotion v4 & TTS tiếng Việt.
6. `docs/06-ha-tang-24-7-mobile-zalo-telegram-lark.md` — Hạ tầng vận hành 24/7, Telegram/Lark/Zalo OA, sao lưu 3-2-1 & bảo mật 6 lớp.
7. `docs/07-quy-trinh-tai-su-dung-1-ra-10-sales-cskh-va-evals.md` — Dây chuyền `1 -> 10`, Phòng Sales `VN-CHAMP-BANT`, VoC Loop & `Agent Evals`.
8. `docs/08-tich-hop-cms-postiz-va-geo-2026.md` — Tích hợp Safe-Draft WordPress (MU-Plugin), Ghost v6.0, Postiz v1 & `llms.txt` v2.1.
9. `docs/09-dac-ta-paperclip-agentcompanies-va-claude-channels.md` — Đặc tả máy kiểm chứng `agentcompanies/v1` & giao thức `claude/channel` MCP.
10. `docs/10-kiem-toan-pixel-agents-va-he-sinh-thai-virtual-office-2026.md` — Kiểm toán mã nguồn `pixel-agents v1.6.0`, bản quyền tài nguyên & đối chiếu 9 dự án Virtual AI Office 2026.
11. `docs/11-kien-truc-engine-2d-3d-voxel-webgl-threejs.md` — Đặc tả Engine WebGL `2D Flat <-> 3D Voxel Diorama` (`Vanilla Three.js r187`), Stencil Silhouette & Benchmark Greedy Voxel Meshing thực nghiệm.
12. `docs/12-van-hanh-vps-24-7-tmux-oauth-va-vu-dao-2d-3d.md` — Kiến trúc treo VPS Linux 24/7 bất tử (`tmux -L ai-office`, `CLAUDE_CODE_OAUTH_TOKEN` 1 năm, Zero-Trust Gate, Singleton MCP & Vũ đạo `0-token`).
13. `docs/13-phan-tich-ebook-doi-quan-ai-kiem-tien-va-tich-hop.md` — Giải phẫu 78 trang ebook *"Đội Quân AI Kiếm Tiền"* & tích hợp Thang tự chủ 5 nấc, Chấm chéo ngược chiều `5×2=10`, VietQR/SePay, Video 1 khung hình & ROI từng bot.
