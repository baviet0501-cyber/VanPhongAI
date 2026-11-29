# Báo Cáo Kiểm Chứng Thực Nghiệm Toàn Diện (`VERIFICATION_REPORT.md`)

> **Dự án:** `vn-ai-office` v3.0.0 (`/home/antigravity/ai-office-starter-kit`)  
> **Môi trường kiểm chứng thực tế:** Ubuntu 24.04 Linux VM · Python `3.12.16` · SQLite `3.46+` (`pysqlite3` + `sqlite-vec`) · `onnxruntime` CPU INT8 (`Xenova/multilingual-e5-small`) · Headless Playwright Chromium · `pytest 9.2.0`  
> **Trạng thái tổng hợp:** **100% ĐẠT (`20/20` bài kiểm thử tự động PASS, `0` cảnh báo, `ai-office doctor` `healthy: true`)**

---

## 1. Lệnh Tái Lập Toàn Bộ Kiểm Chứng (Reproducibility Commands)

Bất kỳ kỹ sư hoặc kiểm toán viên nào cũng có thể chạy lại toàn bộ chuỗi kiểm chứng trong `< 25 giây` bằng 3 lệnh sau:

```bash
# 1. Kiểm tra sức khỏe toàn hệ thống, Neural Memory, 8 Subagents & Paperclip Schema
./bin/ai-office doctor

# 2. Chạy Benchmark Khoa học 30 tài liệu x 20 truy vấn tiếng Việt + Kiểm định Bảo mật
./bin/ai-office benchmark

# 3. Chạy toàn bộ 20 bài kiểm thử Unit, Integration, 8-Process Mutex & Playwright Browser E2E
PYTHONPATH=src ./.venv/bin/pytest -v
```

---

## 2. Kết Quả Thực Nghiệm 1: Benchmark 6 Động Cơ Bộ Nhớ Tiếng Việt Trên CPU (`./bin/ai-office benchmark`)

Tập dữ liệu kiểm thử gồm **30 tài liệu thực tế của 5 phòng ban** (`marketing`, `content`, `research`, `strategy`, `ops`), bao gồm **4 chuỗi sự thật thay đổi theo thời gian** (ví dụ giá gói VIP `500k -> 399k`, đổi agency `AlphaMedia -> NovaGrowth`, đổi chiết khấu đại lý `25% -> 32%`, đổi KPI Content) và **20 câu truy vấn tiếng Việt** chia đều vào 4 nhóm bẫy thực tế:
1. `1_exact_vn`: Câu hỏi tiếng Việt có dấu đầy đủ + thuật ngữ chuyên ngành.
2. `2_unaccented_d`: Câu hỏi gõ tắt **không dấu chứa chữ `đ/Đ` (`U+0111`)** (`"da nang dak lak"`, `"doi tac doc quyen"`, `"chien dich tet nguyen dan"`, `"giao tre sau tram don"`).
3. `3_synonym_paraphrase`: Câu hỏi đồng nghĩa **0% trùng từ khóa gốc** (ví dụ hỏi *"kế hoạch bán hàng đầu năm âm lịch"* để tìm *"Chiến dịch Tết Nguyên Đán Bính Ngọ"*).
4. `4_temporal_supersede`: Câu hỏi giá/chính sách hiện hành (cấm lộ bản cũ) **VÀ** câu hỏi du hành thời gian `as_of="2026-05-15"` (phải trả đúng giá lịch sử tháng 5/2026).

### Bảng Số Liệu Đo Đạc Trực Tiếp (`verification/benchmark_results.json`)

| # | Kiến trúc Bộ nhớ Truy hồi | Hit@1 | Hit@3 | MRR | Nhóm `đ/Đ` không dấu | Rò rỉ dữ liệu cũ (`Stale%`) | Độ trễ `p50` |
| :-: | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| 1 | `OpenMausBot` Word-Overlap gốc (Không NFC / `đ` / Temporal) | `50.0%` | `70.0%` | `0.592` | **`0.0%`** | **`100.0%`** | `0.04 ms` |
| 2 | Stock SQLite FTS5 (`porter unicode61` OR — mặc định QMD/Lossless-Claw) | `50.0%` | `85.0%` | `0.650` | `60.0%` | **`100.0%`** | `0.11 ms` |
| 3 | SQLite FTS5 (`unicode61 remove_diacritics 2` AND — Bẫy `U+0111 đ`) | `30.0%` | `30.0%` | `0.300` | **`20.0%`** | `0.0%`* | `0.05 ms` |
| 4 | `AI-Office` Lexical (`VN-FTS5` + khử `đ/Đ` + Bi-Temporal, ghi chú thô) | `85.0%` | `85.0%` | `0.850` | **`100.0%`** | **`0.0%`** | `3.69 ms` |
| 5 | `AI-Office v3.0` Hybrid (`VN-FTS5` + `E5-Small INT8`, ghi chú thô) | `90.0%` | **`95.0%`** | `0.925` | **`100.0%`** | **`0.0%`** | `14.89 ms` |
| **6** | **`AI-Office v3.0` Champion (`VN-FTS5` + `E5-Small INT8` + Tags)** | **`100.0%`** | **`100.0%`** | **`1.000`** | **`100.0%`** | **`0.0%`** | **`14.71 ms`** |

*(Ghi chú `*`: Động cơ #3 có `Stale=0%` chỉ vì truy vấn `AND` trượt sạch kết quả do vướng từ khóa/chữ `đ`, chỉ đạt `30%` Hit@1 tổng thể).*

---

## 3. Kết Quả Thực Nghiệm 2: Bộ 20 Bài Kiểm Thử Tự Động `pytest` (`100% PASS` trong `16.60s`)

| Bộ Kiểm Thử (`tests/`) | Nội dung Kiểm chứng Kỹ thuật Cụ thể | Kết quả |
| :--- | :--- | :---: |
| `test_01_vn_linguistics_and_security.py` (6 tests) | Chuẩn hóa `NFD -> NFC`, khử `đ/Đ -> d/D`, bảo toàn từ đơn 2 ký tự (`tỷ`, `lệ`, `dự`, `án`, `Đà`), đếm âm tiết kịch bản video bỏ qua thẻ `[FACT-xxx]/[DERIVED-xxx]`, lọc sạch CSS ẩn (`display:none`, `opacity:0`), comment HTML, Unicode Tags `U+E0000`, ảnh Markdown rò rỉ dữ liệu, che khóa `sk-ant-...`, và khóa cứng Làn Đỏ `RedLaneApprovalRequiredError`. | **6/6 PASS** |
| `test_02_bitemporal_neural_memory_and_benchmark.py` (2 tests) | Kiểm chứng `sqlite-vec` + `Xenova/multilingual-e5-small` INT8 ONNX tự động đóng hiệu lực bản ghi cũ cùng `subject_key`, truy vấn liên phòng ban (`marketing -> content`), du hành thời gian `as_of="2026-05-20"`, xuất kho Wiki Obsidian có lịch sử `~~superseded~~`, và chạy trọn bộ 20 truy vấn Benchmark. | **2/2 PASS** |
| `test_03_coaching_copyqa_repurpose_and_sales.py` (5 tests) | Cổng tin cậy `N >= 2` Diff-Coaching (`1/2` lưu kho tạm -> `2/2` thăng cấp `LESSONS_LEARNED.md`); bắt lỗi văn mẫu AI, quá nhịp thở video ngắn & vi phạm Nghị định 38/2021; sinh bộ `1 -> 10` ấn phẩm đa kênh + tự động khóa `.stale_lock.json` (`STALE_FACT_FLAGGED`) khi đổi giá trong `FACT_LEDGER.md`; kiểm định `llmstxt.org` v2.1 chống lộ bài `draft`, ký JWT Hex-secret của Ghost v6.0, chặn `?newsletter=`, và chấm điểm `VN-CHAMP-BANT` + khử PII Nghị định 13/2023. | **5/5 PASS** |
| `test_04_hooks_and_bridges.py` (3 tests) | Giả lập đầy đủ chuỗi 5 Hooks Claude Code (`PostToolUse -> Stop -> PreCompact -> PostCompact -> SessionStart` dưới trần `8.500` ký tự); kiểm chứng giao thức `claude/channel` MCP đàm phán `2025-03-26` (tránh lỗi v2 runtime rớt kênh trên `2026-07-28`) + duyệt quyền từ xa `YES xkqzv`; xác thực chữ ký Lark Card 2.0 & Zalo BigInt 19 chữ số; **chạy 8 tiến trình hệ điều hành song song (`multiprocessing` spawn)** đập vào `ZaloAtomicTokenVault` xác nhận hàm xoay Single-Use Refresh Token chỉ gọi **đúng `1` lần duy nhất**! | **3/3 PASS** |
| `test_05_paperclip_and_cli_doctor.py` (3 tests) | Kiểm định nghiêm ngặt `COMPANY.md`, `.paperclip.yaml` (`schemaVersion: 7`) và 8 `agents/*/AGENTS.md` theo đúng luật parser riêng của Paperclip (`company-portability.ts`); kiểm tra `git apply --check` bản vá tiếng Việt trên mã nguồn `OpenMausBot` gốc; kiểm tra `./bin/ai-office doctor` trả về `healthy: true`. | **3/3 PASS** |
| `test_06_webapp_and_playwright_e2e.py` (1 E2E suite) | Khởi chạy máy chủ FastAPI thật, mở trình duyệt **Headless Playwright Chromium**, tạo tờ trình `RED-909`, bấm nút **Duyệt** trên giao diện và đối chiếu file `ops/DECISIONS.md` trên ổ cứng; test tìm kiếm chữ `đ` không dấu & du hành thời gian `as_of=2026-05-15`; test chấm điểm Copy QA & bấm huấn luyện Diff-Coaching 2 lần thăng cấp Luật Cứng; xác nhận **`0` lỗi `console.error` và `0` lỗi `pageerror`**, xuất 3 ảnh chụp màn hình bằng chứng tại `verification/screenshots/`. | **1/1 PASS** |

---

## 4. Kết Quả Thực Nghiệm 3: Kết Xuất Đồ Họa Thương Hiệu Chuẩn Tiếng Việt (`./bin/ai-office render-assets`)

- **Độ tương phản màu sắc chuẩn WCAG:** Nền chính `17.88:1` (AAA), Nhãn nhấn `6.00:1` (AA+).
- **Sửa lỗi dấu tổ hợp tự động (`NFD -> NFC`):** Chuỗi mẫu rút gọn từ `102` code points tổ hợp về `71` ký tự dựng sẵn NFC, không còn hiện tượng rớt dấu hoặc nhảy phông chữ hệ thống.
- **4 kích thước xuất bản thành công (`0` tràn khung DOM `overflows: []`):**
  - `campaigns/2026-12-mau-chien-dich/rendered/ig_carousel_1080x1350.png` (`441.9 KB`, `933.5 ms`)
  - `campaigns/2026-12-mau-chien-dich/rendered/social_square_1080x1080.png` (`308.4 KB`, `867.0 ms`)
  - `campaigns/2026-12-mau-chien-dich/rendered/og_banner_1200x630.png` (`161.2 KB`, `716.7 ms`)
  - `campaigns/2026-12-mau-chien-dich/rendered/diagnostic_vietnamese_pitfalls.png` (`177.6 KB`, `813.3 ms`)
