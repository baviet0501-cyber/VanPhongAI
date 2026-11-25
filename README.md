# VanPhongAI — Hệ Điều Hành Văn Phòng AI & Hệ Sinh Thái ALL1 (Tầng 1 & Tầng 3)

Bộ mã nguồn trung tâm (**AI Office-in-a-Box**) đóng vai trò **Bộ Não Chiến Lược Tự Học Đa Thương Hiệu (`Tầng 0 CAO + Tầng 1 AI Brain`)** kết hợp **Phân Phối Đa Kênh & Tối Ưu Quảng Cáo Chính Thống (`Tầng 3 — All1 Browser MCP & Meta Ads`)**, đấu nối 2 chiều với **`ALL1 WorkFlow` (Tầng 2)** và **`ALL1 Chat` (Tầng 4)**.

---

## Quickstart 4 Bước — Đưa Bất Kỳ Sản Phẩm & Tài Khoản Meta Ads Nào Vào Chạy Thử Lửa Ngay

### Bước 1: Cài đặt & Khởi tạo Bộ Não Riêng Cho Sản Phẩm Test (`< 30 giây`)
Mỗi thương hiệu/sản phẩm có một thư mục Bộ Não cô lập hoàn toàn trong `workspace/brands/<slug>/` (đã nằm trong `.gitignore`, không bao giờ làm bẩn khung Repo chung):

```powershell
npm install
npm run vp -- init-brand san-pham-test
```

Thả toàn bộ tài liệu sản phẩm công ty giao (`.md`, `.txt`, `.csv`, `.json`) vào `workspace/brands/san-pham-test/input/`.

### Bước 2: Tự Quét Brand, Khớp Ma Trận Phễu 5 Ngành & Biên Dịch Bộ Não (`< 5 phút chạm "Aha Moment"`)

```powershell
# Quét tài liệu input/ + Website (tự động dùng Lightpanda nếu có) & gợi ý 3-5 câu Delta Quiz
npm run vp -- recon --url https://ten-mien-san-pham.vn

# Biên dịch 5 file SSOT + dist/brand_context.json + gói ALL1 Chat Bowtie KB
npm run vp -- compile --cogs 0.30 --cod-return 0.15 --replenish-days 30
```

Kết quả sinh ra ngay lập tức trong `workspace/brands/san-pham-test/`:
- `ssot/01..05.md`: Sự thật gốc về USP, Bảng giá & Biên lãi trừ hoàn COD, Chân dung ICP, Giọng văn & Khiên pháp lý.
- `dist/brand_context.json`: Hồ sơ chuẩn `TenantBrandProfile` + `FunnelBlueprint` (`PACK #01..#05` / `CUSTOM_HYBRID`).
- `dist/all1-chat-kb/`: Bảng giá cứng `pricing-skus.json` (chống bịa giá), cẩm nang 8 lời từ chối, cấu hình gộp tin `3–5s`, bàn giao người thật 3 dòng và chuỗi chăm sóc **Phễu Hình Nơ (`Bowtie`)** tuân thủ cửa sổ `24h Messenger / 48h Zalo OA / ZNS`.

### Bước 3: Kiểm Định Chống Văn Mẫu AI, Từ Cấm `Nghị Định 38` & 3 Bài Test Cổng Chặn

```powershell
npm run vp -- lint-copy "Nội dung bài quảng cáo hoặc kịch bản cần kiểm duyệt"
npm run vp -- gatekeeper
```

### Bước 4: Đọc Báo Cáo `Meta Ads` Thật & Tự Học Quy Luật Thắng/Thua (`Winning Priors`)
Xuất file báo cáo `.csv` từ Meta Ads Manager (hỗ trợ cả giao diện tiếng Việt & tiếng Anh) rồi chạy:

```powershell
npm run vp -- diagnose-ads --csv duong-dan-file-meta-ads.csv
```

Hệ thống tự động chạy `Ads Doctor` + Cây quyết định `TCPL` 2 giai đoạn, xuất `campaigns/ad_diagnostics.json` và ghi nhớ các góc thắng/thua vào `memory/winning-priors.json` để đợt làm kịch bản kế tiếp tự động thông minh hơn!

*(Để gắn trực tiếp làm MCP Server cho Claude Code / Cowork / Antigravity / Cursor, chạy `npm run vp -- setup`).*

---

## Kiến Trúc Kho Mã Nguồn Đã Hoàn Thiện (Giai Đoạn 1)

- **[`src/schemas/`](./src/schemas/) & [`src/brain/`](./src/brain/):** Hệ Schema Zod trung tâm, kho cô lập đa thương hiệu `workspace/brands/<slug>/`, trình kiểm tra mâu thuẫn giá `Brain Lint` và **4 vòng lặp tự tiến hóa** (`Winning Priors`, `VoC Sync`, `Owner Taste-Loop`, `Superseded History`).
- **[`src/engines/`](./src/engines/):** Toán học biên lãi thực tế sàn TMĐT & hoàn COD, `Gross-Margin Payback`, `TCPL` & `Ads Doctor`, từ điển diệt văn mẫu AI song ngữ Việt–Anh, bộ lọc từ cấm `Nghị định 38/2021/NĐ-CP`, luật không trùng lặp 3 kênh video và bộ chống `Prompt Injection` qua nội dung chuyển khoản `SePay`.
- **[`src/bridges/`](./src/bridges/):**
  - `workflow-bridge.ts`: Xuất kép `storyboard_batch.json` + `.csv` (UTF-8 BOM cho Excel) kèm **5 biến thể Hook** sang `ALL1 WorkFlow`.
  - `chat-bridge.ts`: Biên dịch gói tri thức và kịch bản hậu mãi Hình Nơ cho `ALL1 Chat`.
  - `all1-browser-client.ts`: Kết nối trực tiếp `All1 Browser MCP` (`http://127.0.0.1:47860/mcp`), lọc profile nhân `Chrome` đang `live`, tải ảnh qua `dataBase64`, thu `postUrl` thật, thả bình luận FAQ chính chủ giải quyết bước `ASK` (`5A Kotler`) và dừng an toàn tức thì trước Checkpoint/CAPTCHA.
  - `meta-ads-connector.ts`: Đọc CSV & Graph API `Read-Only`, khóa cứng `status: "PAUSED"` cho mọi bản nháp chiến dịch.
- **[`skills/`](./skills/) (`22 Skills × 4 files = 88 files`):** Đóng gói chuẩn kép (`SKILL.md` + `input.schema.json` + `output.schema.json` + `tools.json`) chạy ngay trên cả ứng dụng AI lẫn Backend SaaS của đội Dev `ALL1`.
- **[`research/README.md`](./research/README.md):** Kho lưu trữ toàn bộ **19 chuyên đề nghiên cứu gốc** và bản mẫu 3D Giai đoạn 2 ([`research/prototypes-3d/`](./research/prototypes-3d/)).
