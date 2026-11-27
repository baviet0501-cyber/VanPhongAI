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

*(Để gắn trực tiếp làm MCP Server cho Claude Code / Cowork / Antigravity / Cursor mà không bị chặn quyền ghi `.mcp.json`: chạy `npm run vp -- setup --khong-hoi` để tự tạo `.mcp.json` chỉ gồm `vanphongai-mcp` cùng cấu hình mặc định không hỏi tương tác, hoặc chạy `npm run vp -- setup` nếu muốn thiết lập tương tác. File `.mcp.json` đã được `.gitignore` giữ riêng trên từng máy).*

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
| `/vp-setup` | Thiết lập lần đầu cho thương hiệu: phỏng vấn trắc nghiệm lập `ssot/` + `autonomy.json`, cuối buổi gọi `doi-thu` tự tìm 3–5 đối thủ đầu tiên | Chủ dự án / Quản lý | Có (1 phiên hỏi–đáp + 1 lượt tìm đối thủ đầu tiên) | **Không** (chỉ ghi cấu hình khởi tạo & danh sách đối thủ) |
| `/vp-chay` | Chạy trọn chuỗi Tầng 1 → Đăng bài chữ → Meta Ads (`doi-thu` → `tin-tuc` → `noi-dung` → `dang-bai` → `quang-cao`, tự dừng sớm nếu không có dữ liệu mới) | Lịch tự động trên VPS (`scripts/run-tang1.ps1`) hoặc Chủ gọi tay | Có (tối ưu dừng sớm khi đối thủ không đổi, đã có bản tin hôm nay và không có dữ liệu Ads/lệnh mới; +1 lượt Reviewer độc lập khi chấm bài) | **Có** khi Chủ đã bật `autoPublish` / `autoAds` trong `autonomy.json` (nếu tắt thì chỉ lưu nháp chờ duyệt / tạo campaign `PAUSED`) |
| `/vp-baocao` | Xem nhanh việc chờ Chủ, bài đã đăng hôm nay / 7 ngày, đối thủ & bản tin ngành, chi tiêu Ads so với trần, lượt gọi Claude và câu hỏi mở bộ nhớ | Chủ dự án / Sếp | Tối thiểu (1 lượt trình bày kết quả tool chỉ đọc `report_summary`, **không** gọi Claude phụ) | **Không** (chỉ đọc 100%, 0 ghi file) |
| `/vp-doithu <url...> [--luu]` | Chỉ soi các trang công khai đối thủ được truyền vào (thêm `--luu` nếu muốn lưu vào `competitors.json`) và xuất báo cáo trích dẫn nguyên văn | Chủ dự án / Marketer | Nhẹ (chỉ chạy duy nhất subagent `doi-thu` trên URL được giao) | **Không** (không viết bài, không đăng, không chạy Ads) |
| `/vp-dung` | Dừng khẩn cấp ngay lập tức khi cần phanh toàn bộ hệ thống | Chủ dự án / Sếp | Rất nhẹ (1 lượt gọi thẳng `emergency_stop`) | **Không** — chiều ngược lại: **tắt hết Ads hệ thống**, khóa cả `autoPublish` + `autoAds` và reset thang tin cậy |

> **Lưu ý vận hành & phân quyền quan trọng:**
> - **Lịch tự động trên VPS** gọi `scripts/run-tang1.ps1`, tức là gọi lệnh **`/vp-chay`** ở chế độ cô lập (`--strict-mcp-config`, `--tools "Agent,Skill,WebSearch"`, không có quyền đọc/ghi file, chạy Bash hay `WebFetch`), tự che secret trước khi ghi `workspace/logs/vp-chay-*.log` (giữ 30 file mới nhất) và khóa đơn phiên `workspace/.runs/vp-chay.lock`.
> - **Duyệt bài thủ công, gạch đối thủ/nguồn tin và bật quyền tự động / nâng trần ngân sách** **chỉ** thực hiện trên **Giao diện Web Văn Phòng** (`http://127.0.0.1:4173`, có khóa phiên `X-VP-Session-Token`) hoặc **Telegram chính chủ** (`/batdang`, `/batads`, `/bodoithu <domain>`, `/bonguon <domain>`) — không có bất kỳ lệnh `/vp-*` hay tool MCP nào cho phép Claude tự duyệt bài, tự gạch/bỏ gạch đối thủ hay tự bật quyền.

#### Đặt lịch tự hành trên VPS Windows & Tự động tìm Đối thủ / Bản tin ngành

Xem trọn bộ hướng dẫn từng bước tại **[Sổ Tay Chạy Thử Trên VPS Windows (`docs/runbook/chay-thu-vps.md`)](./docs/runbook/chay-thu-vps.md)**:
- **Tự tìm đối thủ (`doi-thu` + `competitors.json`):** Tự động tìm tối đa **5 website đối thủ cùng ngành + khu vực** (tối đa 1 lần / 7 ngày hoặc khi `< 3` đối thủ), kiểm chặn SSRF, đối chiếu trích dẫn nguyên văn `≥ 20` ký tự và tự loại sàn TMĐT / MXH / báo chí / domain của chính brand. Chủ gạch đối thủ trên Web UI hoặc Telegram `/bodoithu <domain>` (agent không bao giờ thêm lại mục trong `excluded`).
- **Bản tin ngành mỗi ngày (`tin-tuc` + `campaigns/news-briefs/<YYYY-MM-DD>.json`):** Mỗi ngày 1 lần theo múi giờ `UTC+07:00`, tìm 3–7 tin ngành trong 7 ngày gần nhất, đối chiếu trích dẫn nguyên văn `≤ 300` ký tự, tự gắn cờ `usableForContent: false` với tin nhạy cảm (tai nạn, bão lũ, thiên tai, chính trị…) và `usableForNumbers: false` với số liệu y tế ngoài nguồn chính thống (`*.gov.vn`, `who.int`). Chủ gạch nguồn tin bằng Web UI hoặc Telegram `/bonguon <domain>`.
- **Kiểm tra tổng thể trước khi chạy (`doctor`):**
  ```powershell
  npm run vp -- doctor
  npm run vp -- doctor --skip-claude
  ```
  Kiểm chỉ đọc 9 hạng mục (`ĐẠT` / `LỖI` / `CẢNH BÁO`): Node ≥ 22 + `.mcp.json`, `claude.exe` + lượt thử `WebSearch` thật, múi giờ `UTC+07:00`, `ssot/` + `autonomy.json` + đối thủ + bản tin, All1 Browser profile `chrome` + `live`, Meta Marketing API `currency`, Telegram `getMe`, xung đột lịch agent cũ và tóm tắt quyền tự động.
- **Đặt lịch bằng Windows Task Scheduler (`scripts/register-schedule.ps1`):**
  ```powershell
  # Đặt lịch hằng ngày (nếu Chủ chưa dùng Telegram, truyền thêm -ChapNhanKhongTelegram để xác nhận điều hành qua Web UI)
  powershell -ExecutionPolicy Bypass -File .\scripts\register-schedule.ps1 -Times "08:00","15:00" -ChapNhanKhongTelegram

  # Đặt một lượt chạy thử duy nhất trong ngày tại giờ HH:mm
  powershell -ExecutionPolicy Bypass -File .\scripts\register-schedule.ps1 -ChayThuLuc "16:30" -ChapNhanKhongTelegram

  # Gỡ toàn bộ lịch tự động (giữ nguyên dữ liệu workspace/)
  powershell -ExecutionPolicy Bypass -File .\scripts\register-schedule.ps1 -Unregister
  ```
  Đăng ký 2 tác vụ `VanPhongAI-Office` (chạy nền khi đăng nhập) và `VanPhongAI-VpChay` (chạy `/vp-chay` hằng ngày hoặc chạy thử 1 lượt qua `-ChayThuLuc`), tự động ghi cố định đường dẫn `claudeCliPath` vào `workspace/autopilot.config.json` để task và runner luôn dùng cùng một file, với `LogonType Interactive`, `RunLevel Limited` (không lưu mật khẩu; khi rời VPS chọn **Disconnect Remote Desktop**, không Sign out).
  > **Quy tắc bắt buộc cho Agent:** Agent **tuyệt đối không tự tạo, sửa hay xoá Scheduled Task** ngoài script `scripts/register-schedule.ps1`.

#### Ghi chú kiểm chứng cờ CLI `Claude Code 2.1.304` & `WebSearch` (cho `scripts/run-tang1.ps1`)
Đã kiểm chứng trực tiếp bằng `claude.exe` trên `Claude Code 2.1.304` Windows và đối chiếu tài liệu chính thức `code.claude.com` / `docs.anthropic.com`:
- **Tên built-in tool gọi subagent & nạp lệnh `/vp-chay`:** `--tools "Agent,Skill,WebSearch"` kèm `--allowedTools "mcp__vanphongai-mcp__*" "Agent" "Skill" "WebSearch" --strict-mcp-config --mcp-config .mcp.json --permission-prompts none --no-session-persistence` (**không** cấp `Read`, `Edit`, `Write`, `Bash`, `PowerShell`, `Glob`, `Grep`, `WebFetch`).
- **Kết quả kiểm chứng `WebSearch` trong `claude -p` (gói Max):**
  1. **Chế độ `-p` với gói Max:** `claude.exe -p` chấp nhận trực tiếp `--tools "Agent,Skill,WebSearch"` và `--allowedTools ... "WebSearch"` (`permission_denials: []`), chạy bằng phiên đăng nhập `/login` của gói Max mà không cần API key riêng.
  2. **Giới hạn khu vực & IP VPS:** Anthropic hỗ trợ Claude Code và tìm kiếm web tại các quốc gia/vùng lãnh thổ được hỗ trợ (bao gồm Việt Nam, trừ các vùng bị cấm vận); **tuy nhiên** mô tả schema nội bộ của built-in `WebSearch` từng gắn ghi chú *"Web search is only available in the US"* và một số dải IP datacenter/VPS có thể bị chặn theo vùng. Vì vậy `npm run vp -- doctor` chạy 1 lượt thử `claude -p --tools WebSearch` thật ngay trên VPS: nếu bị chặn hoặc báo lỗi thì `doctor` báo `LỖI` rõ ràng và `/vp-chay` ghi nguyên nhân vào báo cáo (hệ thống **không** tự ý chuyển sang dịch vụ tìm kiếm khác khi chưa có quyết định của chủ dự án).
  3. **Kế thừa quyền ở Subagent:** Theo tài liệu subagents của Claude Code, subagent kế thừa cấu hình quyền (`--allowedTools`) của phiên cha `claude -p`, đồng thời trường `tools:` trong frontmatter `.claude/agents/*.md` thu hẹp danh sách công cụ mà từng subagent được thấy — nhờ đó chỉ `doi-thu` và `tin-tuc` gọi được `WebSearch`, còn bộ điều phối `/vp-chay` và 3 subagent `noi-dung`, `dang-bai`, `quang-cao` không có `WebSearch`.

### Chạy thử lần đầu (Cài đặt từ máy trắng chuẩn 8 bước)

Khi cài đặt từ máy trắng cho một doanh nghiệp bất kỳ, thực hiện đúng thứ tự 8 bước sau để không bước nào bị chặn:

1. **Đăng nhập Claude CLI:** Mở terminal chạy `claude` rồi gõ `/login` bằng tài khoản gói Max (kiểm tra nhanh bằng `npm run vp -- claude-selftest` nếu cần).
2. **Cài đặt gói phụ thuộc:**
   ```powershell
   npm ci
   ```
   *(Kho mã đã khai báo sẵn `allowScripts` cho `esbuild` trong `package.json`; nếu một phiên bản npm khác hiện cảnh báo postinstall `allowScripts` của `esbuild` thì cảnh báo đó không ảnh hưởng vận hành).*
3. **Khởi tạo `.mcp.json` và cấu hình mặc định không hỏi tương tác:**
   ```powershell
   npm run vp -- setup --khong-hoi
   ```
   *(Lệnh này không hỏi câu hỏi và không yêu cầu nhập khoá bí mật, để cả Chủ lẫn phiên agent cài đặt đều chạy được mà không chạm luật chặn ghi trực tiếp `.mcp.json`).*
4. **Mở phiên Claude Code mới** tại thư mục repo và bấm đồng ý cho phép máy chủ MCP `vanphongai-mcp`.
5. **Chạy `/vp-setup`** trong Claude Code để phỏng vấn lập bộ 5 file `ssot/`, chốt quyền tự động (`autonomy.json`) và tự tìm danh sách đối thủ đầu tiên.
6. **Mở Văn Phòng Kính AI 3D & nhập kết nối:**
   ```powershell
   npm start
   ```
   Bấm mục **🔌 Kết Nối** trên giao diện `http://127.0.0.1:4173` để nhập: Bearer Key của All1 Browser, chọn Profile Chrome đang mở (`live`), nhập Link & Loại trang đích (`Fanpage` / `Trang cá nhân` / `Nhóm`), và cấu hình Telegram (hoặc tích xác nhận vận hành không cần Telegram).
7. **Chạy kiểm tra tổng thể (`doctor`):**
   ```powershell
   npm run vp -- doctor
   ```
   Đảm bảo kết luận `0 LỖI` (bao gồm kiểm tra đường dẫn `claude`, `--version` và lượt thử `WebSearch` thật).
8. **Đặt lịch chạy tự động:**
   ```powershell
   # Đường chính khi Chủ điều hành qua Web UI (chưa bật Telegram):
   powershell -ExecutionPolicy Bypass -File .\scripts\register-schedule.ps1 -Times "08:00","15:00" -ChapNhanKhongTelegram

   # Hoặc đặt 1 lượt chạy thử duy nhất trong ngày (hay chạy khô bằng .\scripts\run-tang1.ps1 -DryRun):
   powershell -ExecutionPolicy Bypass -File .\scripts\register-schedule.ps1 -ChayThuLuc "16:30" -ChapNhanKhongTelegram
   ```
   *(Nếu bật `autoAds` lần đầu, nên thử với trần tổng nhỏ như `100.000đ`; nếu tài khoản quảng cáo cụ thể yêu cầu thêm trường như `bid_strategy` thì đối chiếu đúng thông báo lỗi và tài liệu chính thức Meta Marketing API `v25.0`).*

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

---

## Chọn model

Chủ doanh nghiệp có thể chọn AI và model cho từng trong **7 vai chạy thật** (`orchestrator`, `doi-thu`, `tin-tuc`, `noi-dung`, `dang-bai`, `quang-cao`, `reviewer`) lưu tại `workspace/agent-runtime.json` (chỉ máy cục bộ, không lên git):

- **Mặc định không đổi gì:** Khi chưa tạo `workspace/agent-runtime.json`, hệ thống giữ nguyên tham số chạy cũ.
- **Mở trên Giao diện Văn phòng 3D:** Bấm nút **🧠 Model** trên thanh đỉnh để chọn nhanh 1 trong 3 bộ gợi ý (`Tiết kiệm`, `Cân bằng`, `Chất lượng`), chỉnh từng vai, và xem bảng **Lượt dùng 7 ngày** (lưu ở `workspace/.runs/usage/<yyyy-mm-dd>.jsonl`, số liệu ước tính phía máy, gói Max không tính tiền theo số này). Lưu cấu hình bắt buộc có khóa phiên `X-VP-Session-Token`.
- **Thao tác bằng CLI:**
  ```powershell
  npm run vp -- models show
  npm run vp -- models preset tiet-kiem
  npm run vp -- models set noi-dung CLAUDE_CODE:opus --fallback sonnet
  npm run vp -- models set reviewer CODEX:gpt-5.4
  npm run vp -- models compare --role reviewer --mau 3
  ```
- **Quy tắc an toàn bắt buộc:**
  - Chặn mọi model chứa `[1m]` và `opusplan` để tránh tốn credit phát sinh ngoài gói Max.
  - Không sửa `.claude/agents/*.md`; khi chạy `/vp-chay`, `scripts/run-tang1.ps1` gọi `agents render` để sinh `workspace/.runs/agents.generated.json` (yêu cầu Claude CLI `>= 2.1.281` hỗ trợ `--agents <file>`).
  - Đợt này `CODEX` chỉ dùng cho vai `reviewer` độc lập (`--sandbox read-only`, thư mục tạm rỗng, biến môi trường đã lọc token của repo); mọi vai chạy chuỗi khác từ chối `CODEX`.
  - Agent bị chặn đọc/ghi `workspace/agent-runtime.json` trong `.claude/settings.json`; không có tool MCP hay lệnh `/vp-*` nào đổi model.

---

## Trang xem từ xa

Máy chủ Trang Xem (`src/viewer-server/`, cổng mặc định `4186`) là một máy chủ **riêng biệt, 100% chỉ đọc** chỉ nghe trên `127.0.0.1` — **tuyệt đối không** đưa máy chủ Văn Phòng (`127.0.0.1:4173`) ra Internet.

### 1. Chế độ mật khẩu (`PASSWORD` — mặc định, dùng được với cả Quick Tunnel)

```powershell
# Tạo tài khoản chỉ xem (tối đa 5 tài khoản; mật khẩu nhập ẩn trong terminal)
npm run vp -- viewer add-user sep-xem

# Khởi động máy chủ Trang Xem (mặc định 127.0.0.1:4186)
npm run vp -- viewer start

# Hoặc đăng ký tự khởi động cùng Windows Task Scheduler (tùy chọn -WithViewer)
powershell -ExecutionPolicy Bypass -File .\scripts\register-schedule.ps1 -WithViewer
```

- Chỉ dùng để thử nghiệm nhanh: `powershell -ExecutionPolicy Bypass -File .\scripts\start-quick-tunnel.ps1` (mở `cloudflared tunnel --url http://localhost:4186`; không tự tải `cloudflared`, không cam kết uptime, URL đổi mỗi lần chạy và không hỗ trợ SSE — giao diện tự cập nhật mỗi 5 giây).

### 2. Chạy thật bằng Tunnel có tên + Cloudflare Access

> **Bảo mật bắt buộc:** Token của Tunnel và bí mật cấu hình **không bao giờ** đưa vào repo, log hay chat. Xem chi tiết chính thức tại [Cloudflare Tunnel](https://developers.cloudflare.com/tunnel/get-started/) và [Cloudflare Access Self-Hosted](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/).

1. **Đưa tên miền lên Cloudflare.**
2. **Tạo Tunnel có tên** trên bảng điều khiển Cloudflare Zero Trust.
3. **Cài dịch vụ trên VPS Windows:** Mở Command Prompt bằng quyền Administrator và chạy `cloudflared.exe service install <TUNNEL_TOKEN>`.
4. **Thêm Published application** trỏ hostname tới **`http://localhost:4186`** (**chỉ khai báo cổng 4186**, tuyệt đối không mở cổng `4173` của Văn phòng) và kết thúc danh sách luật bằng luật bắt-tất-cả `http_status:404`.
5. **Tạo ứng dụng Cloudflare Access (Self-hosted)** cho hostname theo hướng dẫn chính thức (cấu hình chính sách cho phép theo email/One-time PIN trên dashboard Cloudflare), sau đó bật kiểm chứng JWT ở máy gốc (`authMode: "CLOUDFLARE_ACCESS"`, điền `teamDomain` và `aud` trong `workspace/viewer.json` theo [hướng dẫn xác thực JWT của Cloudflare](https://developers.cloudflare.com/cloudflare-one/access-controls/authorization-cookie/validating-json/)).

---

## Gắn / gỡ Skill & Cài đặt Plugin `superpowers` (Chỉ dành cho Chủ)

Chủ doanh nghiệp có thể gắn thêm kỹ năng từ kho nội bộ (`skills/`), thư mục cá nhân (`~/.claude/skills/`) hoặc plugin đã cài (ví dụ `superpowers`) cho **5 subagent chạy trong chuỗi `/vp-chay`** (`doi-thu`, `tin-tuc`, `noi-dung`, `dang-bai`, `quang-cao`):

- **Nguyên tắc an toàn cốt lõi:**
  - **Gắn skill không cấp thêm quyền cho agent:** Trường `tools` của từng subagent trong file `--agents` sinh ra luôn giữ nguyên giống hệt `.claude/agents/<tên>.md` (không tự thêm `Skill` hay bất kỳ công cụ nào khác).
  - **Giới hạn & đối tượng:** Tối đa **8 skill / vai**; không gắn cho `orchestrator` hay `reviewer`; từ chối các skill đặt `disable-model-invocation: true`.
  - **Chống thay đổi ngầm bằng `sha256`:** Lúc gắn, hệ thống lưu mã băm `sha256` (chuẩn hóa dòng `LF`) của `SKILL.md` kèm lịch sử gắn/gỡ vào `workspace/agent-runtime.json`. Trước mỗi lượt chạy (`renderClaudeLaunch`), nếu `SKILL.md` bị xóa hoặc đổi nội dung làm lệch `sha256` (ví dụ plugin tự cập nhật), hệ thống **tự ngắt không nạp skill đó** và gửi cảnh báo lên **Owner Inbox / Telegram** chờ Chủ kiểm tra rồi xác nhận lại mã băm mới.
  - **Đóng gói cục bộ qua `--plugin-dir`:** Các `SKILL.md` hợp lệ được kiểm mã băm `sha256` trên bytes gốc trước, sau đó sinh bản sao ghim tên riêng `vp-pin-<slug>` tại `workspace/.runtime/vp-skills/` và truyền qua `--plugin-dir` cho phiên chạy đó (nằm trong `workspace/` nên không bao giờ lên git).
  - **Không chép file phụ ngoài mã băm:** Bản ghim chỉ sao chép duy nhất `SKILL.md` (không chép `references/`, `scripts/` hay file khác ngoài 4 file chuẩn); khi thư mục skill có file phụ, hệ thống hiển thị cảnh báo *"Skill có file phụ — chỉ nạp SKILL.md"* trên kết quả kiểm tra, giao diện, `agents skills list` và `vp doctor`.
- **Thao tác trên Giao diện Văn phòng 3D:** Bấm vào Robot của 1 trong 5 subagent → mục **Kỹ năng của nhân sự này** → bấm **`+ Gắn skill`** hoặc **`✕ Gỡ`** (bắt buộc có `X-VP-Session-Token`). Khi gắn skill bên thứ ba (`USER` / `PLUGIN:*`), giao diện luôn hiện cảnh báo ***"Chỉ gắn skill bạn tin"*** trước khi lưu.
- **Thao tác bằng CLI:**
  ```powershell
  npm run vp -- agents skills list
  npm run vp -- agents skills add doi-thu tier1-competitor-spy/competitor-ad-and-funnel-teardown
  npm run vp -- agents skills confirm doi-thu tier1-competitor-spy/competitor-ad-and-funnel-teardown
  npm run vp -- agents skills remove doi-thu tier1-competitor-spy/competitor-ad-and-funnel-teardown
  npm run vp -- doctor --skip-claude
  ```
- **Cách Chủ tự cài plugin `superpowers` (tuyệt đối không có agent nào tự cài thay):**
  - Kho mã nguồn & tài liệu chính thức của `superpowers`: <https://github.com/obra/superpowers>
  - Tài liệu quản lý Plugin chính thức của Claude Code: <https://code.claude.com/docs/en/plugins>
  - Nếu bạn tin tưởng và muốn dùng bộ skill `superpowers`, tự chạy lệnh chính thức trên máy (yêu cầu `Claude Code >= 2.1.275`):
    ```powershell
    claude plugin install superpowers@claude-plugins-official
    ```
    *(Hoặc mở phiên `claude` tương tác và gõ `/plugin install superpowers@claude-plugins-official`). Sau khi cài xong, mở lại **📚 Danh mục skill** trên Văn phòng 3D để thấy các skill thuộc nguồn `Plugin: superpowers`.*
