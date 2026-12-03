# VN AI Office OS v4.1 — Văn Phòng AI Sống 2D Pixel + 3D Cozy Diorama Treo VPS 24/7 Trên Gói Claude Max (`20x`)

> **Hệ điều hành Văn phòng AI tự chủ 100% Self-Hosted trên VPS Linux (KHÔNG phụ thuộc Notion)**, kết hợp giao diện **Văn Phòng Sống 2D Pixel <-> 3D Cozy Diorama (`Vanilla Three.js r187` khớp 1:1 phòng 2D)** chuyển đổi tức thì `<16ms`, **9 Nhân Sự AI Tinh Nhuệ (4 Khối)**, **Thang Độ Tin Cậy 5 Nấc (`Lv.1 -> Lv.5`) kèm Cầu Chì Tự Hạ Cấp Ban Đêm**, **Chấm Chéo Ngược Chiều (`5×2 = 10`)**, **Đối Soát VietQR/SePay Tự Động** và **Bộ Nhớ Đa Thời Gian Tiếng Việt (`VN-FTS5` + `sqlite-vec` ONNX INT8)**.

---

## 1. Kiến Trúc Tổng Thể 5 Tầng (`VN AI Office v4.1`)

```text
┌────────────────────────────────────────────────────────────────────────────────────────────┐
│ TẦNG 5: VĂN PHÒNG SỐNG 2D PIXEL <-> 3D COZY DIORAMA KHỚP 1:1 (`pixel-office`, `:3100`)     │
│ • Chuyển 2D <-> 3D `<16ms` (Phím `V`) • Tường kem tự hạ thấp theo góc xoay Camera 360°     │
│ • Sàn PBR vân gỗ/gạch + 25 Nội thất 3D gầm rỗng + Nhân vật `Chibi 3D <-> GazPrash Voxel`   │
│ • 3 Mood (`Chiều Nắng`, `Hoàng Hôn`, `Ca Đêm 24/7`) • 4 Bàn Chỉ Huy + Vũ Đạo `0-Token`     │
├────────────────────────────────────────────────────────────────────────────────────────────┤
│ TẦNG 4: THANG ĐỘ TIN CẬY 5 NẤC & KỶ LUẬT VẬN HÀNH TỰ ĐỘNG (`office_ops.py`, `:8080`)      │
│ • `Lv.1 Xem -> Lv.2 Uốn -> Lv.3 Ổn định -> Lv.4 Duyệt mẫu 1/5 (20%) -> Lv.5 Tự động`       │
│ • Cầu Chì Ban Đêm: `1 lỗi -> Rớt tức thì về Lv.3` • Khóa cứng Làn Đỏ `<= Lv.3`             │
│ • Chấm Chéo Ngược Chiều `5×2 = 10` (`>= 8/10` mới qua cửa) • Goal 6 dòng & Họp Pre-Mortem  │
├────────────────────────────────────────────────────────────────────────────────────────────┤
│ TẦNG 3: 9 NHÂN SỰ AI TINH NHUỆ CHIA 4 KHỐI (CLAUDE CODE SUBAGENTS & PAPERCLIP `v1`)       │
│ • Ban Điều Hành:  01. `chief-of-staff` (Opus)                                              │
│ • Khối Tăng Trưởng: 02. `market-researcher` | 03. `content-studio-writer`                  │
│                     04. `creative-media-producer` | 05. `ads-growth-optimizer` (Sonnet)    │
│ • Khối Doanh Thu: 06. `offer-sales-copywriter` (Opus) | 07. `sales-cskh-specialist`        │
│ • Khối Vận Hành:  08. `finance-roi-auditor` (Sonnet) | 09. `tech-payment-guardian` (Opus)  │
├────────────────────────────────────────────────────────────────────────────────────────────┤
│ TẦNG 2: DOANH THU THỰC CHIẾN — VIETQR / SEPAY, VIDEO 1 KHUNG HÌNH & DÂY CHUYỀN `1 -> 10`  │
│ • Đối soát `VietQR / SePay` timing-safe + 3 Nguyên Tắc Kế Toán Sắt + Bảng ROI từng Bot    │
│ • QA Video Faceless `1080x1920` (Safe-Zone + Nhịp thở `<= 18` âm tiết) + GEO `llms.txt`    │
├────────────────────────────────────────────────────────────────────────────────────────────┤
│ TẦNG 1: BỘ NHỚ ĐA THỜI GIAN TIẾNG VIỆT TỰ CHỦ 100% TRÊN VPS (`office_brain.db` + `wiki/`)  │
│ • SQLite WAL + `VN-FTS5` (`đ/Đ -> d/D` + Bigrams) + `sqlite-vec` `E5-Small` INT8 ONNX      │
│ • Phân tầng sự thật `VERIFIED` vs `HYPOTHESIS` + Tự thăng cấp lỗi lặp `N >= 3 -> SOUL`     │
└────────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Kết Quả Kiểm Chứng Thực Nghiệm (`VERIFICATION_REPORT.md`)

1. **Bộ nhớ Đa thời gian Tiếng Việt (`./bin/ai-office benchmark` trên CPU — 0 GPU, 0 API ngoài):**
   - Đạt **`100.0% Hit@1`**, **`MRR 1.000`**, **`100.0%` truy vấn không dấu + `đ/Đ`**, và **`0.0%` rò rỉ giá/chính sách cũ** (so với `0.0%` không dấu và `100.0%` rò rỉ giá cũ của `OpenMausBot` gốc).
2. **Engine 3D Voxel Greedy Meshing (`benchmarks/bench_voxel_meshing.py` & `voxelMesher.ts`):**
   - Giảm **`96.8%` số tam giác** toàn văn phòng 24×19 (`285.696 -> 9.036 triangles`, thời gian gom lưới tĩnh trung vị **`1,94 ms`**) — chạy mượt 60 FPS ngay cả trên iGPU laptop và điện thoại di động.
3. **3 Bài Test Nghiệm Thu Đội Hình 9 Nhân Sự (`./bin/ai-office verify-team`):**
   - Vượt 100% cả 3 bài test thực chiến: **Chạy thử 1 nhiệm vụ đơn (chấm chéo `>= 8/10`)**, **Phối hợp liên phòng ban (Research -> Copy -> Content -> Sales)**, và **Diễn tập sự cố thanh toán lúc nửa đêm (`SePay/VietQR` mismatch -> Cầu chì hạ `Lv.4 -> Lv.3`)**.

---

## 3. Khởi Chạy Nhanh (Local hoặc VPS Ubuntu 24.04 Treo 24/7)

### Cách A: Triển khai tự động lên VPS Ubuntu 24.04 LTS treo 24/7 + Mở Link Cloudflare Tunnel
```bash
# 1. Cài đặt trọn gói Python Core (:8080), Build 2D/3D Web Office (:3100), cloudflared, zram & systemd
bash deploy/vps/install-vps.sh

# 2. Nạp OAuth Token 1 năm của gói Claude Max 20x (tự động chặn ANTHROPIC_API_KEY)
sudo bash deploy/vps/setup-claude-20x-token.sh

# 3. Khởi động dịch vụ bất tử 24/7 + Cloudflare Tunnel (mặc định mở sẵn Quick Tunnel *.trycloudflare.com)
sudo systemctl start ai-office-core ai-office-web ai-office-tunnel ai-office-maintenance.timer ai-office-cron.timer

# 4. In ngay link HTTPS đầy đủ kèm ?token=... để mở trên điện thoại / laptop
make tunnel-url

# 5. (Tuỳ chọn) Đổi sang Named Tunnel tên miền riêng 24/7 hoặc bật tự động bắn link mới về Telegram / Lark
sudo bash deploy/vps/zero-trust/setup-cloudflare-tunnel.sh
```

### Cách B: Chạy kiểm chứng & quản lý Tunnel nhanh bằng `Makefile`
```bash
make doctor          # Kiểm tra sức khỏe toàn diện 9 nhân sự, SQLite WAL, Tunnel & 2D/3D dist
make verify-team     # Chạy 3 bài test nghiệm thu phối hợp 9 nhân sự + cầu chì Lv.1-5
make serve-core      # Khởi chạy Singleton Python Core tại 127.0.0.1:8080
make serve-office    # Khởi chạy Văn Phòng Sống 2D Pixel + 3D Voxel tại 127.0.0.1:3100
make tunnel-url      # In ngay link HTTPS Cloudflare Tunnel kèm ?token=... để bấm mở
make tunnel-status   # Xem trạng thái chi tiết Cloudflare Tunnel, SePay Webhook & thông báo Bot
make tunnel-quick    # Chạy trực tiếp Quick Tunnel (*.trycloudflare.com) foreground không cần systemd
make tunnel-notify   # Chủ động bắn lại link hiện tại (kèm ?token=...) về Telegram / Lark của CEO
```

### Điền 1 trang thông tin doanh nghiệp duy nhất
Mở [`CURRENT_RULES.md`](./CURRENT_RULES.md) để cập nhật mục tiêu 90 ngày, chân dung khách hàng (ICP), bảng giá chuẩn và quy tắc xưng hô thương hiệu. Toàn bộ tri thức, sổ cái đơn hàng, sổ bài học (`ops/LESSONS_BOOK.md`) và wiki (`wiki/`) đều lưu **100% nội bộ trên VPS của bạn** (SQLite WAL + Markdown thuần, không đẩy dữ liệu ra Notion hay bên thứ ba).

---

## 4. Bản Đồ Kho Mã Nguồn & 14 Cẩm Nang Nghiên Cứu (`docs/01..14`)

### Trụ cột 1 — Lõi Bộ Nhớ, Độ Tin Cậy & Kế Toán Thực Chiến (`src/ai_office/`)
- `src/ai_office/office_ops.py` — Động cơ vận hành 9 nhân sự, Thang tự chủ `Lv.1..Lv.5`, Cầu chì hạ cấp ban đêm, Chấm chéo ngược chiều `5×2 = 10`, Goal 6 dòng, 6 lệnh nhanh CEO & ROI từng bot.
- `src/ai_office/tunnel.py` — Trình giám sát Cloudflare Tunnel (`Quick *.trycloudflare.com` & `Named Domain`), đồng bộ khóa phiên `standalone-token` và tự động đẩy link mới về Telegram / Lark của CEO.
- `src/ai_office/bridges/sepay_bridge.py` — Cầu nối `VietQR` + xác thực webhook `SePay` an toàn thời gian hằng, đối soát 3 nguyên tắc kế toán sắt & 4 tín hiệu sống còn trang thanh toán.
- `src/ai_office/memory_store.py` — Bộ nhớ đa thời gian lai `VN-FTS5` + `sqlite-vec` + lọc `VERIFIED` vs `HYPOTHESIS` + đồng bộ Markdown `wiki/`.
- `src/ai_office/coaching.py` — Huấn luyện AI từ bản sửa bài (`Diff-Coaching` `N >= 2` và tự động thăng cấp lỗi lặp `N >= 3 -> SOUL_EVOLVED_RULES.md`).
- `src/ai_office/copy_qa.py`, `security.py`, `geo_publisher.py`, `sales_enablement.py` — Chống văn mẫu AI tiếng Việt, khiên 6 lớp chống Prompt Injection, dây chuyền `1 -> 10` và `VN-CHAMP-BANT`.

### Trụ cột 2 — Văn Phòng Sống 2D Pixel + 3D Cozy Diorama Khớp 1:1 (`pixel-office/`)
- `pixel-office/server/src/vnOfficeBridge.ts` — Khởi tạo 9 nhân sự tinh nhuệ đúng 4 khối phòng ban, reverse-proxy `/api/v4/*` sang `:8080`, đổi `?token=` sang cookie `HttpOnly` và phát sóng vũ đạo `0-token` qua `/ws`.
- `pixel-office/webview-ui/src/office/diorama/{dioramaTextures,dioramaFurniture,dioramaCharacters,voxelMesher,DioramaCanvas}.ts(x)` — Engine 3D Cozy Diorama (`Three.js r187` + `NeutralToneMapping`): sàn PBR phóng đại từ đúng mẫu gạch/gỗ 2D, tường vữa kem tự hạ thấp theo góc xoay camera 360°, đủ 25 họ nội thất 3D thể tích gầm rỗng + màn hình code sống động, chuyển đổi nhân vật `Chibi 3D <-> GazPrash QUAD Voxel 3D` + `0fps.net` Vertex AO.
- `pixel-office/webview-ui/src/vn/VnTopControlBar.tsx` & `VnOfficeDrawer.tsx` — Thanh điều khiển chuyển `2D <-> 3D`, đổi kiểu nhân vật 3D và 4 ngăn tủ điều hành (`Bàn CEO & Lv.1-5`, `Trợ Lý & Tasks`, `Tủ Hồ Sơ VN`, `Kế Toán & ROI`).

### Trụ cột 3 — Hạ Tầng Treo VPS Linux 24/7 (`deploy/vps/` & `docs/01..14`)
- `deploy/vps/` — Trọn bộ `install-vps.sh`, `setup-claude-20x-token.sh`, `tmux.conf`, 7 tệp `systemd/*.{service,timer}` (gồm `ai-office-tunnel.service`) và cấu hình Zero-Trust (`setup-cloudflare-tunnel.sh`, `tailscale-serve.sh`, `Caddyfile`, `cloudflare-tunnel.yml`).
- `docs/01..14` — 14 cẩm nang nghiên cứu & kiểm toán thực nghiệm đầy đủ bằng tiếng Việt (bao gồm kiểm toán 12 dự án chuyển đổi `2D Pixel -> 3D` tại `docs/14`).
