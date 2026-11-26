# VanPhongAI — Hệ Điều Hành Văn Phòng AI & Hệ Sinh Thái ALL1 (Tầng 1 & Tầng 3)

Bộ mã nguồn trung tâm (**AI Office-in-a-Box**) đóng vai trò **Bộ Não Chiến Lược Tự Học Đa Thương Hiệu (`Tầng 0 CAO + Tầng 1 AI Brain`)** kết hợp **Phân Phối Đa Kênh & Tối Ưu Quảng Cáo Chính Thống (`Tầng 3 — All1 Browser MCP & Meta Ads`)**, đấu nối 2 chiều với **`ALL1 WorkFlow` (Tầng 2)** và **`ALL1 Chat` (Tầng 4)**, kèm **Không Gian Văn Phòng Kính AI 3D & Bàn Điều Hành Đa Brand Trực Tiếp Trên Web**.

---

## Mở Ngay Văn Phòng Kính AI 3D & Cài Đặt Cho Doanh Nghiệp (`1 Chạm`)

- **Cài đặt lần đầu trên máy tính của doanh nghiệp (Tự kiểm tra/cài `Node.js >= 22`, tạo icon Desktop `Van Phong AI 3D` & mở Trình Định Hình Doanh Nghiệp 4 Bước sạch 100%):** Bấm đúp **[`install-client.bat`](./install-client.bat)** và xem trọn bộ **[Sổ Tay Cài Đặt Tận Nơi & Bàn Giao Vận Hành (`HUONG_DAN_CAI_DAT_VA_BAN_GIAO.md`)](./HUONG_DAN_CAI_DAT_VA_BAN_GIAO.md)**.
- **Mở hàng ngày trên máy đã cài:** Chỉ cần bấm đúp **`Van Phong AI 3D`** ngoài Desktop (hoặc **`start-office.bat`**) hay chạy:

```powershell
npm install
npm start
```

Hệ thống lập tức khởi động máy chủ cục bộ tại **`http://127.0.0.1:4173`** và bung trình duyệt hiển thị **Văn Phòng Kính AI 3D (5 Khu Kính Hệ Sinh Thái `ALL1` + 9 Robot Trắng Sứ – Khớp Titan)**:
- **Tạo & Đổi Brand ngay trên Web:** Nhuộm lại toàn bộ bảng hiệu sảnh, dải đèn kiến trúc và màn LED 4 phòng theo `primaryHex` & số liệu thật của từng thương hiệu (`workspace/brands/<slug>/`).
- **Điều hành All-in-One:** Duyệt/Từ chối `Owner Inbox`, giao lệnh mới cho `CAO`, đọc/sửa 5 file `SSOT` (có tự động sao lưu `.history/`), xem & tải CSV kịch bản Video `5-Hook`, tải file `.csv` chạy `Bác Sĩ Meta Ads`, hoặc bấm **`▶ Mô phỏng Chu kỳ 24/7`** để trình diễn bán hàng.

---

## Quickstart 4 Bước Bằng CLI (Tùy Chọn Cho Tự Động Hóa & Dev)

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

*(Để gắn trực tiếp làm MCP Server cho Claude Code / Cowork / Antigravity / Cursor: copy file `.mcp.json.example` thành `.mcp.json` ở thư mục gốc repo bằng `copy .mcp.json.example .mcp.json`, hoặc chạy `npm run vp -- setup` để thiết lập kèm cấu hình tùy chọn Telegram. File `.mcp.json` đã được `.gitignore` giữ riêng trên từng máy).*

### Bước 5: Treo Chế Độ Tự Hành 24/24 Không Cần Người Quản Lý (`Autopilot 24/7`)
Sau khi cấu hình xong, hệ thống tự vận hành 24/24 (chỉ đánh thức Owner ở đúng 3 ca nhạy cảm: *tiền Ads thật / lỗ > `1.5x TCPL`*, *đề xuất đổi giá SSOT*, hoặc *nick dính Checkpoint*):

```powershell
# Cách 1: Chạy Daemon ngầm 24/24 nối thẳng qua 9Router (http://localhost:20128/v1)
npm run vp -- autopilot --daemon --interval-min 60 --page-url https://www.facebook.com/fanpage-chinh-chu

# Cách 2: Chạy chuỗi Tầng 1 -> Đăng bài chữ -> Meta Ads 100% bằng Claude Code (gói Max, cô lập không có quyền sửa file/Bash)
powershell -ExecutionPolicy Bypass -File .\scripts\run-tang1.ps1

# Hoặc treo trực tiếp trên Claude Code (/loop) hoặc Antigravity (/schedule + /goal)
# -> Gọi Master Skill: skills/cao/cao-24x7-autopilot/SKILL.md

# Xem hộp thư các ca nhạy cảm hoặc nhắn giao thêm lệnh mới bất cứ lúc nào:
npm run vp -- inbox
npm run vp -- inbox command "Tập trung thêm 3 video Reels cho tệp dân văn phòng"
```

#### Bộ lệnh Claude (`/vp-*`)

Gõ `/vp` trong Claude Code để thấy trọn bộ 5 lệnh điều hành theo tiền tố chung:

| Lệnh | Khi nào dùng | Ai dùng | Có tốn lượt Claude không? | Có đăng bài / tiêu tiền không? |
|---|---|---|---|---|
| `/vp-setup` | Thiết lập lần đầu cho thương hiệu: phỏng vấn trắc nghiệm từng câu để lập `ssot/` và `autonomy.json` | Chủ dự án / Quản lý | Có (1 phiên hỏi–đáp ngắn, không gọi subagent phụ) | **Không** (chỉ ghi cấu hình khởi tạo) |
| `/vp-chay` | Chạy trọn chuỗi Tầng 1 → Đăng bài chữ → Meta Ads (`doi-thu` → `noi-dung` → `dang-bai` → `quang-cao`, tự dừng sớm nếu không có dữ liệu mới) | Lịch tự động trên VPS (`scripts/run-tang1.ps1`) hoặc Chủ gọi tay | Có (tối ưu dừng sớm khi `sha256` đối thủ và dữ liệu Ads không đổi; +1 lượt Reviewer độc lập khi chấm bài) | **Có** khi Chủ đã bật `autoPublish` / `autoAds` trong `autonomy.json` (nếu tắt thì chỉ lưu nháp chờ duyệt / tạo campaign `PAUSED`) |
| `/vp-baocao` | Xem nhanh việc chờ Chủ, bài đã đăng hôm nay / 7 ngày, chi tiêu Ads so với trần, lượt gọi Claude và câu hỏi mở bộ nhớ | Chủ dự án / Sếp | Tối thiểu (1 lượt trình bày kết quả tool chỉ đọc `report_summary`, **không** gọi Claude phụ) | **Không** (chỉ đọc 100%, 0 ghi file) |
| `/vp-doithu <url...>` | Chỉ soi các trang công khai đối thủ được truyền vào và xuất báo cáo trích dẫn nguyên văn | Chủ dự án / Marketer | Nhẹ (chỉ chạy duy nhất subagent `doi-thu` trên URL được giao) | **Không** (không viết bài, không đăng, không chạy Ads) |
| `/vp-dung` | Dừng khẩn cấp ngay lập tức khi cần phanh toàn bộ hệ thống | Chủ dự án / Sếp | Rất nhẹ (1 lượt gọi thẳng `emergency_stop`) | **Không** — chiều ngược lại: **tắt hết Ads hệ thống**, khóa cả `autoPublish` + `autoAds` và reset thang tin cậy |

> **Lưu ý vận hành & phân quyền quan trọng:**
> - **Lịch tự động trên VPS** gọi `scripts/run-tang1.ps1`, tức là gọi lệnh **`/vp-chay`** ở chế độ cô lập (`--strict-mcp-config`, `--tools "Agent,Skill"`, không có quyền đọc/ghi file hay chạy Bash).
> - **Duyệt bài thủ công và bật quyền tự động / nâng trần ngân sách** **chỉ** thực hiện trên **Giao diện Web Văn Phòng** (`http://127.0.0.1:4173`, có khóa phiên `X-VP-Session-Token`) hoặc **Telegram chính chủ** (`/batdang`, `/batads`) — không có bất kỳ lệnh `/vp-*` hay tool MCP nào cho phép Claude tự duyệt bài hoặc tự bật quyền.

#### Ghi chú kiểm chứng cờ CLI `Claude Code 2.1.304` (cho `scripts/run-tang1.ps1`)
Đã kiểm chứng trực tiếp bằng `claude.exe --help`, chạy thử nghiệm trên `Claude Code 2.1.304` Windows và đối chiếu tài liệu chính thức `code.claude.com`:
- **Tên built-in tool gọi subagent:** `Agent` (khởi chạy các subagent trong `.claude/agents/*.md`, thay cho tên `Task` đời cũ).
- **Chạy custom slash command `/vp-chay` ở chế độ `-p` khi khóa `--tools`:** Hoạt động trực tiếp khi truyền `-p "/vp-chay"` kết hợp `--tools "Agent,Skill"` (trong đó `Skill` phục vụ nạp custom command/skill, đồng thời **loại bỏ hoàn toàn** `Read`, `Edit`, `Write`, `Bash`, `PowerShell`, `Glob`, `Grep`, `WebFetch`).
- **Cờ cấp quyền trước cho MCP không cần hỏi tay:** `--allowedTools "mcp__vanphongai-mcp__*" "Agent" "Skill"` đi kèm `--strict-mcp-config --mcp-config .mcp.json --permission-prompts none --no-session-persistence`.

### Chạy thử lần đầu (Quy trình an toàn trước khi vận hành thật trên VPS)

Trước khi bật tự hành trên thương hiệu thật, chạy lần lượt các bước kiểm tra an toàn sau:

0. **Kiểm tra đường dẫn `claude.exe` và trạng thái đăng nhập gói Max:**
   ```powershell
   npm run vp -- claude-selftest
   ```
   *(Nếu máy chưa đăng nhập và trả `CLAUDE_CLI_NOT_LOGGED_IN`, mở terminal chạy `claude` rồi gõ `/login`).*
1. **Chạy thử khô toàn chuỗi với `VP_DRY_RUN=1` (0 bài đăng thật, 0 gọi All1 / Meta):**
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\scripts\run-tang1.ps1 -DryRun
   ```
   Đọc kỹ payload `"DRY_RUN"` trả về của `post_publish_draft` và `ads_launch_for_post` để đối chiếu nội dung bài, `profileId` và thông số ngân sách.
2. **Kiểm tra kết nối & phiên bản Marketing API thật với `META_LIVE_CHECK=1`:**
   ```powershell
   $env:META_LIVE_CHECK = "1"
   $env:META_LIVE_TOKEN = "<meta_access_token_thật>"
   npx vitest run tests/claude-brain-tang1.test.ts
   Remove-Item Env:\META_LIVE_CHECK, Env:\META_LIVE_TOKEN -ErrorAction SilentlyContinue
   ```
3. **Launch thật 1 chiến dịch thử nghiệm với trần tổng nhỏ (ví dụ `100.000đ`):**
   - Đặt `totalCapVnd = 100000` (ví dụ `100.000đ`) trong `autonomy.json` (qua `/vp-setup`, Web UI hoặc Telegram `/batads`), bật bộ trực gác `npm run vp -- guard` (hoặc mở sẵn Web Office `npm start`), rồi chạy thật 1 lượt `.\scripts\run-tang1.ps1`.
   - Nếu Meta trả lỗi thiếu trường theo cấu hình tài khoản quảng cáo cụ thể (ví dụ `bid_strategy` / chiến lược giá thầu, hoặc cờ chia sẻ ngân sách adset `is_adset_budget_sharing_enabled`), sửa đúng theo thông báo lỗi trả về của Meta và **tài liệu chính thức Marketing API `v25.0`** — tuyệt đối không đoán mò tham số.

---

## Kiến Trúc Kho Mã Nguồn Đã Hoàn Thiện (Phase 1, Phase 2 & Phase 4)

- **[`src/office-server/`](./src/office-server/) & [`src/office-ui/`](./src/office-ui/):** Máy chủ HTTP + REST + SSE thời gian thực (`127.0.0.1:4173`) và giao diện **Văn Phòng Kính AI 3D (`Three.js` Offline-Ready)** gồm 5 Khu Kính Hệ sinh thái `ALL1`, 9 Robot Hình Người Trắng Sứ – Khớp Titan và Bàn Điều Hành Web 5 ngăn.
- **[`src/autopilot/`](./src/autopilot/):** Động cơ tự hành 24/24 (`daemon-runner.ts`), bộ gọi cấu trúc qua `9Router` (`llm-9router-client.ts`), Cổng Tự Quyết 3 Lớp (`autopilot-gate.ts`), Hộp thư Owner cục bộ (`owner-inbox.ts`) và bộ đàm `Telegram Bot` 2 chiều tùy chọn lúc cài đặt (`telegram-adapter.ts`).
- **[`src/schemas/`](./src/schemas/) & [`src/brain/`](./src/brain/):** Hệ Schema Zod trung tâm, kho cô lập đa thương hiệu `workspace/brands/<slug>/`, trình kiểm tra mâu thuẫn giá `Brain Lint` và **4 vòng lặp tự tiến hóa** (`Winning Priors`, `VoC Sync`, `Owner Taste-Loop`, `Superseded History`).
- **[`src/engines/`](./src/engines/):** Toán học biên lãi thực tế sàn TMĐT & hoàn COD, `Gross-Margin Payback`, `TCPL` & `Ads Doctor`, từ điển diệt văn mẫu AI song ngữ Việt–Anh, bộ lọc từ cấm `Nghị định 38/2021/NĐ-CP`, luật không trùng lặp 3 kênh video và bộ chống `Prompt Injection` qua nội dung chuyển khoản `SePay`.
- **[`src/bridges/`](./src/bridges/):**
  - `workflow-bridge.ts`: Xuất kép `storyboard_batch.json` + `.csv` (UTF-8 BOM cho Excel) kèm **5 biến thể Hook** sang `ALL1 WorkFlow`.
  - `chat-bridge.ts`: Biên dịch gói tri thức và kịch bản hậu mãi Hình Nơ cho `ALL1 Chat`.
  - `all1-browser-client.ts`: Kết nối trực tiếp `All1 Browser MCP` (`http://127.0.0.1:47860/mcp`), hỗ trợ cả **Ảnh (`<= 10MB`) và Video ngắn Reels `MP4` (`<= 150MB`)** qua `dataBase64`, tự thả bình luận `firstComment` (`Link-in-reply`) giải quyết bước `ASK` (`5A Kotler`) và dừng an toàn tức thì trước Checkpoint/CAPTCHA.
  - `meta-ads-connector.ts`: Đọc CSV & Graph API `Read-Only`, khóa cứng `status: "PAUSED"` cho mọi bản nháp chiến dịch.
- **[`skills/`](./skills/) (`26 Skills × 4 files = 104 files`):** Đóng gói chuẩn kép (`SKILL.md` + `input.schema.json` + `output.schema.json` + `tools.json`), bao gồm cả 3 kỹ năng chưng cất mới: `carousel-and-static-ad-architect`, `brand-motion-html-promo` và `multi-platform-ads-audit-and-tiktok`.
- **[`research/README.md`](./research/README.md):** Kho lưu trữ toàn bộ **19 chuyên đề nghiên cứu gốc** và bản mẫu 3D Giai đoạn 2 ([`research/prototypes-3d/`](./research/prototypes-3d/)).
