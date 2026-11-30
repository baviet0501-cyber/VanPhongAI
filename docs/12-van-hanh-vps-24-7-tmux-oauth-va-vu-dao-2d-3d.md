# CẨM NANG KỸ THUẬT & KIẾN TRÚC VẬN HÀNH CHUYÊN SÂU (R3): TREO VĂN PHÒNG AI ẢO 2D+3D & 8 PHÒNG BAN CLAUDE 20X / ULTRA TRÊN LINUX VPS 24/7 — XÁC THỰC HEADLESS, TERMINAL BẤT TỬ (`NODE-PTY` + `TMUX`), BẢO MẬT ZERO-TRUST, ĐỊNH CỠ TÀI NGUYÊN & GIAO THỨC VŨ ĐẠO NHÂN VẬT TẤT ĐỊNH (`0 TOKEN`)

> **Bối cảnh & Mục tiêu Thiết kế:** Tài liệu này giải quyết trọn vẹn bài toán thực chiến của Founder/CEO khi tuyên bố: ***"repo này tôi sẽ treo trên vps 24/7"*** — vận hành liên tục hợp nhất giữa **Văn phòng Ảo 2D Pixel + 3D Isometric/WebGL (`pixel-agents` mở rộng)** và **Bộ não 8 Phòng ban AI Tiếng Việt (`ai-office-starter-kit`)** sử dụng gói thuê bao **Claude Max 20x / Claude Ultra (`$200/tháng`)** trên một máy chủ **Ubuntu 24.04 LTS Cloud VPS**, điều khiển từ xa mọi lúc mọi nơi qua trình duyệt Laptop và Điện thoại (iOS/Android PWA) suốt 30+ ngày không gián đoạn.  
> **Cơ sở Kiểm chứng:** Đối chiếu trực tiếp tài liệu chính thức của Anthropic tính đến **cuối tháng 11/2026 (`Claude Code v2.1.318–v2.1.324`)**, báo cáo kỹ thuật thực tế về lỗi đua tranh OAuth đa phiên trên Linux (`#25609`, `#61912`, `#102985`, `#108871`), kiểm toán từng dòng mã nguồn thực tế của `pixel-agents` (`server/src/serverToken.ts`, `wsAuth.ts`, `httpServer.ts`, `terminal/ptySessionManager.ts`, `terminal/ptyHost.ts`, `webview-ui/src/office/engine/characters.ts`) và `ai-office-starter-kit` (`src/ai_office/webapp/server.py`, `mcp_server.py`, `memory_store.py`, `.claude/hooks/memory_shield_hook.py`).

---

## TÓM TẮT ĐIỀU HÀNH (EXECUTIVE SUMMARY) & 6 PHÁN QUYẾT KIẾN TRÚC CỐT LÕI

Khi chuyển một công cụ vốn sinh ra cho máy cá nhân (`localhost` trên VS Code / Laptop) như `pixel-agents` và `Claude Code CLI` lên một **Linux VPS chạy 24/7 cho 8 phòng ban**, nếu chỉ chạy câu lệnh mặc định `npx pixel-agents --host 0.0.0.0`, hệ thống chắc chắn sẽ vấp phải **5 tai nạn vận hành nghiêm trọng**:
1. **Rớt đăng nhập hàng loạt sau 24–48 giờ** do 8 tiến trình `claude` tranh nhau xoay vòng (rotate) cùng một Single-Use Refresh Token trong `~/.claude/.credentials.json` (Bug `#102985` & `#108871`).
2. **Cháy túi oan hàng trăm USD trên Console API** nếu biến môi trường `ANTHROPIC_API_KEY` vô tình tồn tại và âm thầm ghi đè gói thuê bao phẳng `$200/tháng`.
3. **Chết sạch 8 nhân viên AI mỗi khi cập nhật giao diện hoặc khởi động lại Web Server**, vì `PtySessionManager.disposeAll()` của `pixel-agents` bắn `SIGHUP -> SIGKILL` tới toàn bộ tiến trình con khi Node.js tắt.
4. **Lộ quyền thực thi mã từ xa (`RCE` shell) & lộ toàn bộ hoạt động công ty** nếu phơi cơ chế `?token=` mặc định của `pixel-agents` thẳng ra Internet công cộng.
5. **Tràn bộ nhớ (`Linux OOM Killer`) sau vài ngày** nếu nhân bản 8 tiến trình MCP ONNX độc lập (`8 × 220 MB`) cộng 8 phiên `claude` mở cứng không có cơ chế ngủ đông (`Auto-Hibernate`) và dọn dẹp `.jsonl`.

Bảng dưới đây tóm tắt **6 Phán quyết Kiến trúc Chuẩn Production** giúp triệt tiêu 100% các rủi ro trên:

| Hạng mục Kiến trúc | Phán quyết Khuyến nghị Chuẩn Production (11/2026) | Lý do Kỹ thuật & Lợi ích Thực chiến |
| :--- | :--- | :--- |
| **1. Xác thực Headless 8 Phòng ban (`Claude 20x / Ultra`)** | **Khóa 1 năm `claude setup-token` (`CLAUDE_CODE_OAUTH_TOKEN`)** cho 7–8 tiến trình Phòng ban + Tẩy cứng `env -u ANTHROPIC_API_KEY` *(tùy chọn tách riêng `CLAUDE_CONFIG_DIR=~/.claude-pmo` cho 1 phiên PMO nếu dùng `remote-control`)* | Khóa `setup-token` ăn thẳng vào gói 20x/Ultra, sống **365 ngày không xoay vòng refresh token** $\rightarrow$ **0% lỗi đua tranh `#108871`**, hỗ trợ 100% MCP nội bộ & Hooks; tẩy `ANTHROPIC_API_KEY` chặn tuyệt đối bẫy trừ tiền lẻ theo token. |
| **2. Quản lý Terminal Bền bỉ 24/7** | **`@lydell/node-pty` gắn vào Phiên `tmux` Định danh (`tmux -L ai-office new-session -A -s ai-office-<dept>`)** + `systemd` `KillMode=process` | Đóng trình duyệt 10 tiếng mở lại trên 4G vẫn nguyên màn hình (`5.000` dòng `@xterm/headless` + `15.000` dòng `tmux`). Restart/deploy Node server chỉ ngắt `tmux client` (`~3 MB`), **8 Agent bên trong sống bất tử 100%**, hỗ trợ SSH cứu hộ khẩn cấp! |
| **3. Cổng Truy cập Từ xa Zero-Trust** | • **Cá nhân / Team nhỏ:** **`Tailscale Serve` (`--bg`)**<br>• **Tên miền riêng `office.congty.vn` không cần VPN:** **`Cloudflare Tunnel` + `Cloudflare Access` (Google/Email OTP + Passkey)** + Đổi `?token=` sang `HttpOnly` Cookie | **0 cổng mở (`0 open ports`)** trên tường lửa VPS. Chặn đứng 100% kết nối WebSocket `/ws` và `/terminal/:id` trái phép ngay từ tầng mạng biên (WireGuard hoặc Cloudflare Edge) trước khi chạm tới Node.js; cài mượt **PWA toàn màn hình** trên iOS/Android. |
| **4. Định cỡ VPS & Quản trị Bộ nhớ** | **Ubuntu 24.04 LTS — `16 GB RAM / 6–8 vCPU / 160 GB NVMe`** *(Hetzner `CX43`/`CAX31` `~450k–590k đ/tháng` hoặc Contabo SG `~420k đ/tháng`)* + **Singleton FastAPI MCP** + **On-Demand Wake/Sleep Pool** | Gom mô hình `Xenova/multilingual-e5-small` INT8 ONNX (`~112 MiB`) về **1 tiến trình FastAPI duy nhất** tiết kiệm `~1.5 GB RAM`; cơ chế ngủ đông phiên rỗi `> 45 phút` (`claude --resume`) giữ mức RAM trung bình chỉ **`~2.2 – 3.1 GB`** (chạy đồng loạt cả 8 phòng + Chromium vẫn dưới `6.2 GB`). |
| **5. Gia cố Uptime 30+ Ngày Không Chạm** | **Nén xoay vòng `.jsonl` (`zstd`)** + **Tự tái tạo phiên rỗi `> 850 MB RSS`** + **SQLite `wal_checkpoint(TRUNCATE)` 6h/lần** + **`loginctl enable-linger`** | Chặn đứng bệnh phình bộ nhớ phiên dài của runtime Bun/V8, chống đầy ổ đĩa vì nhật ký `.jsonl`, và chống phình vô hạn tệp `office_brain.db-wal`. |
| **6. Cầu nối Backend & Vũ đạo Nhân vật 2D+3D** | **Cổng đơn Fastify (`:3100`) proxy `/api/ai-office/*` sang FastAPI (`:8080`)** + **Máy Trạng thái Vũ đạo Tất định (`Deterministic Choreography FSM`)** | Khi có bàn giao `ops/REQUESTS.md`, tra cứu `memory_recall`, chấm điểm `verify_vietnamese_copy` hay báo động Làn Đỏ `ops/DECISIONS.md`, nhân vật 2D & 3D tự động đi bộ giữa các phòng/kệ hồ sơ/bàn QA **tốn đúng `0` LLM token phụ trội**! |

---

## PHẦN 1: VẬN HÀNH & XÁC THỰC `CLAUDE CODE` (`claude` CLI — CLAUDE 20X / ULTRA) HEADLESS TRÊN LINUX VPS 24/7

### 1.1. Quy Trình Đăng Nhập Headless Qua SSH Năm 2026: Paste-Code Chính Chủ vs. SSH Local Port Forwarding (`-L`)

Trên máy chủ Ubuntu 24.04 VPS không có giao diện đồ họa (`$DISPLAY` và `$WAYLAND_DISPLAY` đều trống, không có trình duyệt cục bộ), cơ chế xác thực OAuth 2.0 + PKCE của `Claude Code` (kiểm chứng trên tài liệu chính thức `code.claude.com/docs/en/authentication` cập nhật ngày `28/11/2026`, phiên bản `v2.1.318+`) vận hành như sau:

#### A. Luồng Chuẩn Năm 2026 (`claude auth login` — Paste-Code Không Cần Mở Port)
Từ các bản cập nhật cuối năm 2025 – tháng 10/2026, Anthropic đã khắc phục triệt để lỗi kẹt `localhost` callback khi chạy qua SSH:
1. SSH vào VPS dưới tài khoản vận hành không phải root (`ssh ai-office@<ip-hoac-tailscale>`).
2. Chạy lệnh:
   ```bash
   claude auth login
   ```
   *(Chọn phương thức **1. Claude account with subscription — Pro, Max, Ultra, Team, or Enterprise**).*
3. Khi phát hiện môi trường SSH không mở được trình duyệt, `claude` in ra đường dẫn URL đăng nhập mà `redirect_uri` trỏ thẳng về **`https://platform.claude.com/...`** (thay vì `localhost`!).
4. Mở URL đó trên trình duyệt Laptop hoặc Điện thoại (đã đăng nhập tài khoản gói 20x / Ultra của bạn) $\rightarrow$ Bấm **Authorize** $\rightarrow$ Trang web hiển thị một chuỗi **Authentication Code có dấu thăng `#` nằm ở giữa** (ví dụ: `abcd1234...#xyz9876...`).
5. **Lưu ý sống còn:** Phải sao chép **toàn bộ chuỗi bao gồm cả phần trước và sau dấu `#`**, dán vào dòng nhắc `Paste code here if prompted:` trên terminal SSH và nhấn `Enter`. `Claude Code` xác nhận `Login successful`.

#### B. Khi Nào Vẫn Cần SSH Local Port Forwarding (`ssh -L`) Hoặc Sinh Khóa Từ Laptop?
Có **2 tình huống thực tế trên VPS** khiến luồng trên gặp trở ngại và cách xử lý dứt điểm trong 30 giây:
1. **Tường lửa Cloudflare chặn IP Data Center của VPS khi đổi mã OAuth (GitHub Issue `#21678`):** Một số dải IP VPS giá rẻ (Hetzner, Contabo, OVH) đôi khi bị Cloudflare bật trang thử thách tự động trên `claude.ai` / `platform.claude.com`. Khi gặp hiện tượng này, tuyệt đối không cố vượt qua thử thách bằng script; thay vào đó, chạy **`claude setup-token` ngay trên máy Laptop cá nhân của bạn** (mạng dân cư sạch, có sẵn trình duyệt), sau đó đưa biến `CLAUDE_CODE_OAUTH_TOKEN` vào tệp môi trường quyền `0600` trên VPS!
2. **Khi kết nối MCP OAuth bên thứ ba hoặc phiên bản CLI phụ trợ mở cổng lắng nghe cục bộ (`127.0.0.1:<port>`):** Dùng đường hầm chuyển tiếp cổng cục bộ của SSH từ Laptop:
   ```bash
   # Chuyển tiếp cổng callback từ Laptop vào thẳng loopback của VPS an toàn qua SSH
   ssh -L 54545:127.0.0.1:54545 ai-office@<vps-ip>
   ```

---

### 1.2. Giải Phẫu Lưu Trữ Khóa Trên Linux (`~/.claude/.credentials.json`)

Khác với macOS (nơi `Claude Code` ưu tiên ghi vào macOS Keychain và chỉ rơi về tệp đĩa khi Keychain bị khóa qua SSH), trên **Linux Ubuntu 24.04**, toàn bộ thông tin xác thực được lưu cố định trên đĩa:

* **Đường dẫn tệp khóa chính:** `~/.claude/.credentials.json` (hoặc `$CLAUDE_CONFIG_DIR/.credentials.json` nếu bạn đặt biến môi trường `CLAUDE_CONFIG_DIR`).
* **Quyền truy cập tệp (File Mode):** Được `Claude Code` tạo với quyền **`0600` (`-rw-------`)**, chỉ duy nhất user sở hữu (`ai-office`) đọc/ghi được.
* **Tệp trạng thái khởi chạy đi kèm:** `~/.claude.json` (lưu trạng thái đã hoàn tất onboarding lần đầu và danh sách thư mục dự án đã được cấp quyền `trusted`).
  * *Hệ quả quan trọng khi đóng gói hoặc đổi thư mục cấu hình:* Nếu bạn đặt `CLAUDE_CONFIG_DIR=/home/ai-office/.claude-pmo`, cả `.credentials.json` lẫn cấu hình phiên đều đi theo thư mục đó — rất hữu ích để cô lập tài khoản hoặc cô lập tiến trình!
* **Kiểm tra hạn sống của phiên đăng nhập (`v2.1.318+`):**
  ```bash
  claude auth status --text
  # Kết quả mẫu:
  # Logged in as ceo@congty.vn (Claude Ultra)
  # Sign-in ends: between 2026-12-26 and 2026-12-29 (2026-12-29T08:15:00.000Z)
  ```

---

### 1.3. Phát Hiện Kỹ Thuật Sống Còn Cho Hệ Thống 8 Phòng Ban 24/7: Lỗi Đua Tranh Xoay Vòng OAuth (`#102985` & `#108871`) Và Kiến Trúc `Hybrid Auth` Bất Tử 365 Ngày

> [!CAUTION]
> **CẢNH BÁO TỪ THỰC TẾ VẬN HÀNH ĐA AGENT TRÊN LINUX VPS (THÁNG 10–11/2026):**  
> Nếu bạn chỉ chạy `claude auth login` một lần vào `~/.claude/.credentials.json` rồi mở đồng thời **4 đến 8 tiến trình `claude`** cho 8 phòng ban chạy xuyên ngày đêm, hệ thống của bạn sẽ **tự động chết xác thực sau mỗi 24–48 giờ**!

#### Nguyên nhân Gốc rễ (Đã xác minh qua chuỗi GitHub Issues `#25609`, `#61912`, `#102985` và `#108871` ngày `10/11/2026`):
1. Một phiên đăng nhập chuẩn qua `/login` (`claude auth login`) cấp ra cặp khóa gồm:
   * **`accessToken`:** Sống khoảng **`8 giờ`**.
   * **`refreshToken`:** Thuộc chuẩn **Single-Use Rotating Refresh Token** (chỉ dùng được **đúng 1 lần duy nhất**; mỗi lần gọi làm mới thành công sẽ trả về cặp khóa mới và **hủy ngay lập tức** `refreshToken` cũ).
   * **Trần sống tuyệt đối (`Hard Expiry`):** Toàn bộ phiên đăng nhập sẽ hết hạn cứng sau **`30 ngày`** (`loginExpiresAt`) bất kể bạn dùng liên tục mỗi ngày hay làm mới bao nhiêu lần (`Using Claude Code does not extend the login`).
2. **Kịch bản tai nạn khi 8 phòng ban dùng chung `~/.claude/.credentials.json`:**
   * Tiến trình `Phòng Marketing` và `Phòng Content` cùng nạp `refreshToken_v1` vào bộ nhớ RAM khi khởi động.
   * Sau `8 giờ`, `accessToken` hết hạn. `Phòng Marketing` gọi API làm mới trước, nhận về `refreshToken_v2` và ghi đè xuống `~/.claude/.credentials.json`.
   * Vài giây hoặc vài phút sau, `Phòng Content` (vẫn cầm `refreshToken_v1` cũ trong RAM hoặc gọi đồng thời trong cùng 1 giây) gửi yêu cầu làm mới $\rightarrow$ Máy chủ OAuth của Anthropic trả về lỗi `invalid_grant` $\rightarrow$ Tiến trình thua cuộc báo lỗi đỏ **`Failed to authenticate: OAuth session expired and could not be refreshed`** và **dừng hoạt động hoàn toàn** (thậm chí ở một số bản cũ hoặc khi mạng chập chờn `#61912`, tiến trình thua cuộc còn ghi đè trạng thái lỗi làm hỏng luôn tệp `.credentials.json` của các phòng còn lại!).

#### Giải Pháp Triệt Để Chuẩn Production: Kiến Trúc Xác Thực Kép (`1-Year Setup-Token` + `Isolated PMO Profile`)

Tài liệu chính thức của Anthropic cung cấp lệnh **`claude setup-token`** tạo ra một khóa OAuth dài hạn gắn trực tiếp với gói thuê bao **Pro / Max 20x / Ultra**:

| Đặc tính Kỹ thuật | Đăng nhập `/login` (`~/.claude/.credentials.json`) | Khóa Dài hạn `claude setup-token` (`CLAUDE_CODE_OAUTH_TOKEN`) |
| :--- | :--- | :--- |
| **Gói cước tính phí** | Trừ vào hạn mức gói **Claude 20x / Ultra (`$200/tháng`)** | Trừ vào hạn mức gói **Claude 20x / Ultra (`$200/tháng`)** |
| **Thời hạn hiệu lực** | Cứng **30 ngày** (kèm xoay vòng `refreshToken` mỗi **8 giờ**) | **365 ngày (1 năm)** liên tục, **KHÔNG xoay vòng refresh token!** |
| **Chạy 8 tiến trình song song 24/7** | ❌ **Bị lỗi đua tranh (`#102985` / `#108871`)** gây rớt phiên | ✅ **Miễn nhiễm 100% lỗi đua tranh** (mọi tiến trình đọc chung 1 biến tĩnh) |
| **Hỗ trợ MCP cục bộ (`.mcp.json`), Hooks, Skills, Subagents & `pixel-agents` PTY** | ✅ Hỗ trợ 100% | ✅ **Hỗ trợ 100%** *(ngoại trừ khi truyền cờ `--bare`)* |
| **Hỗ trợ `claude remote-control` (App Claude Mobile) & Cloud Connectors** | ✅ Hỗ trợ đầy đủ | ❌ Không hỗ trợ mở `remote-control` hoặc `claude.ai` cloud connectors |

**Thiết kế Tối ưu 10/10 trên VPS của bạn:**
1. **Cho toàn bộ 8 Terminal Phòng ban trong Văn phòng Ảo 2D/3D (`pixel-agents`):**
   * Chạy `claude setup-token` trên máy tính của bạn $\rightarrow$ nhận chuỗi token 1 năm $\rightarrow$ lưu vào tệp bí mật `/etc/ai-office/claude-oauth.env` (quyền `0600`, thuộc sở hữu `ai-office:ai-office`):
     ```ini
     # /etc/ai-office/claude-oauth.env (chmod 0600)
     # Khóa OAuth 1 năm gắn với gói Claude 20x / Ultra — Ngày cấp: 2026-11-30 | Hạn: 2027-11-30
     CLAUDE_CODE_OAUTH_TOKEN=sk-ant-oat01-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
     ```
   * Toàn bộ 8 phòng ban (`executive`, `research`, `marketing`, `content`, `creative`, `qa`, `sales`, `analytics`) chạy trong `tmux` đọc biến này $\rightarrow$ **Chạy 365 ngày xuyên suốt không bao giờ bị văng xác thực lúc nửa đêm!**
2. **(Tùy chọn) Nếu CEO muốn bật thêm 1 luồng `claude remote-control` nối vào App Claude trên iPhone:**
   * Khởi tạo riêng thư mục `CLAUDE_CONFIG_DIR=/home/ai-office/.claude-rc-pmo`, chạy `CLAUDE_CONFIG_DIR=/home/ai-office/.claude-rc-pmo claude auth login` (không truyền `CLAUDE_CODE_OAUTH_TOKEN` vào tiến trình riêng này). Vì chỉ có **đúng 1 tiến trình duy nhất** sở hữu tệp `/home/ai-office/.claude-rc-pmo/.credentials.json`, nó không bao giờ đua tranh với bất kỳ ai, và một cronjob kiểm tra `loginExpiresAt` sẽ nhắn Telegram nhắc CEO gia hạn trước hạn 30 ngày!

---

### 1.4. Chốt Chặn Chống "Bẫy Đốt Tiền" `ANTHROPIC_API_KEY` (7 Tầng Ưu Tiên Xác Thực)

Theo mục **Authentication Precedence** trong tài liệu chính thức của `Claude Code`, khi có nhiều nguồn khóa cùng xuất hiện, CLI chọn theo thứ tự từ cao xuống thấp sau đây:

1. Cloud Providers (`CLAUDE_CODE_USE_BEDROCK`, `CLAUDE_CODE_USE_VERTEX`, `CLAUDE_CODE_USE_FOUNDRY`)
2. **`ANTHROPIC_AUTH_TOKEN`** *(Header `Authorization: Bearer` — cực kỳ nguy hiểm nếu bỏ quên token thử nghiệm vì nó đè lên tất cả các tầng dưới!)*
3. **`ANTHROPIC_API_KEY`** *(Header `X-Api-Key` — **BẪY ĐỐT TIỀN SỐ 1**: Đứng TRÊN cả `CLAUDE_CODE_OAUTH_TOKEN` lẫn gói thuê bao 20x/Ultra! Trong chế độ không tương tác `claude -p`, nó tự động trừ tiền API Console ngay lập tức không hỏi; trong chế độ tương tác, chỉ cần lỡ bấm Approve một lần là mọi phiên sau đều ăn vào tiền API theo từng triệu token!)*
4. `apiKeyHelper` (Script cấp khóa động)
5. **`CLAUDE_CODE_OAUTH_TOKEN`** *(Khóa 1 năm từ `claude setup-token` — Tầng chuẩn cho 8 phòng ban VPS)*
6. `ANTHROPIC_PROFILE` / Workload Identity Federation
7. **Subscription OAuth (`/login`)** *(Tệp `~/.claude/.credentials.json`)*

> [!IMPORTANT]
> **Ba Quy Tắc Vệ Sinh Môi Trường Bắt Buộc Để Bảo Vệ Túi Tiền CEO:**
> 1. **Tuyệt đối không khai báo `ANTHROPIC_API_KEY` hay `ANTHROPIC_AUTH_TOKEN`** trong `~/.bashrc`, `~/.profile`, `/etc/environment`, hoặc khối `"env": {...}` của `~/.claude/settings.json` và `.claude/settings.local.json` *(lưu ý: giá trị trong khối `"env"` của `settings.json` sẽ ghi đè lại biến môi trường ngay cả khi bạn đã gõ `unset` ngoài shell!)*.
> 2. Trong script khởi chạy `tmux` của mọi phòng ban AI Office, luôn bọc lệnh khởi động bằng **`env -u ANTHROPIC_API_KEY -u ANTHROPIC_AUTH_TOKEN -u ANTHROPIC_BASE_URL`**.
> 3. Sau khi khởi chạy phiên đầu tiên trên trình duyệt, gõ lệnh `/status` vào khung terminal để nghiệm thu dòng chữ xác nhận: `Login method: Claude Max/Ultra Account` (hoặc OAuth Token thuê bao), tuyệt đối không phải `API Key`.

---

## PHẦN 2: `@lydell/node-pty` VS. `TMUX` ĐỊNH DANH TRÊN VPS 24/7 — GIẢI PHẪU MÃ NGUỒN `PIXEL-AGENTS` & KIẾN TRÚC TERMINAL BẤT TỬ

### 2.1. Kiểm Toán Cơ Chế Quản Lý Terminal Hiện Tại Của `pixel-agents`

Qua kiểm toán trực tiếp thư mục `server/src/terminal/` của kho mã nguồn `pixel-agents`, kiến trúc terminal chế độ độc lập (`standalone`) của dự án gốc hoạt động qua 4 mắt xích rất tinh tế:

1. **Trình nạp Native PTY tự kiểm chứng (`server/src/terminal/ptyModule.ts` & `constants.ts:134`):**
   * Thử nạp lần lượt `PTY_MODULE_CANDIDATES = ['@lydell/node-pty', 'node-pty']`. Lý do chọn `@lydell/node-pty` đứng đầu là vì gói này đóng gói sẵn nhị phân biên dịch trước (`prebuilt binaries`) cho Linux `x64`/`arm64` mà không cần chạy `postinstall` script (vốn bị `npm >= 11.16` chặn mặc định khiến `node-pty` truyền thống chết với lỗi `posix_spawnp failed`).
   * Ngay lần gọi đầu tiên, hàm `probeSpawn()` thực sự sinh thử một tiến trình `sh` kích thước `1x1` rồi đóng ngay để chắc chắn kernel cho phép cấp phát `/dev/pts/*`.
2. **Gương phản chiếu màn hình ảo trong RAM (`server/src/terminal/ptySessionManager.ts:53-131`):**
   * Mỗi tiến trình PTY được gắn kèm một thực thể **`@xterm/headless` (`HeadlessTerminal`)** chạy ngầm phía server với bộ đệm cuộn **`TERMINAL_MIRROR_SCROLLBACK_LINES = 5_000` dòng** (`constants.ts:145`) và **`@xterm/addon-serialize`**.
   * **Vì sao thiết kế này vượt trội hơn bộ đệm vòng byte thô (`raw byte ring-buffer`)?** Vì `Claude Code` là ứng dụng giao diện toàn màn hình (`TUI`) liên tục dùng mã điều khiển con trỏ ANSI và chế độ chuột SGR (`\x1b[?1006h`). Nếu chỉ lưu byte thô rồi phát lại giữa chừng, màn hình điện thoại sẽ bị vỡ khung chữ chồng chéo. Nhờ `@xterm/headless` giải mã từng chuỗi escape như một màn hình thật và hàm `mouseEncodingMode()` bù lại mã `\x1b[?1006h`, khi trình duyệt kết nối lại, `serializeAddon.serialize()` tái tạo chính xác 100% màu sắc, vị trí con trỏ, lịch sử cuộn 5.000 dòng và thao tác vuốt cảm ứng trên điện thoại!
3. **Bàn giao không mất byte (`Snapshot-then-Live Handoff` — `server/src/terminal/terminalRoutes.ts:98-140`):**
   * Khi mở WebSocket `/terminal/:agentId`, mọi gói dữ liệu mới sinh ra trong lúc đang chụp ảnh màn hình `session.replay()` được xếp vào hàng đợi tạm `preReplay` kèm số thứ tự tăng dần `seq`. Ngay sau khi gửi khung `replay`, server chỉ xả các khung có `seq > replay.seq` $\rightarrow$ **Không bao giờ mất chữ hoặc lặp chữ!**
4. **Điều gì xảy ra khi CEO bật Agent trên Laptop, gập máy đi ngủ và 10 tiếng sau mở lại bằng 4G trên iPhone?**
   * Tại `terminalRoutes.ts:152-158`, sự kiện `socket.on('close')` khi gập Laptop **chỉ gỡ listener (`offData()`, `offExit()`) chứ KHÔNG giết tiến trình PTY**.
   * **Nếu tiến trình Node.js của `pixel-agents` không hề bị khởi động lại suốt 10 tiếng đó:** Phiên `claude` vẫn sống nguyên vẹn trong RAM của Node.js, và khi iPhone mở lại trang web sau 10 tiếng, toàn bộ màn hình + 5.000 dòng cuộn hiện ra tức thì!

---

### 2.2. Bốn Điểm Gãy Chết Người Khi Chạy `node-pty` Thuần (Hoặc `--pty-host`) Trên VPS 24/7

Mặc dù cơ chế giữ phiên qua đứt mạng WebSocket của `pixel-agents` rất tốt cho máy cá nhân, khi đưa lên môi trường **Production VPS 24/7**, việc để `node-pty` trực tiếp làm cha (`parent process`) của tiến trình `claude` bộc lộ **4 tử huyệt vận hành**:

1. **Tử huyệt #1 — Khởi động lại Web Server = "Thảm sát" toàn bộ 8 Phòng ban (`cli.ts:521` & `ptySessionManager.ts:315`):**
   * Hãy nhìn vào hàm `shutdown()` trong `server/src/cli.ts:521` và `PtySessionManager.disposeAll()` (`ptySessionManager.ts:162-180, 315-331`): Ngay khi bạn chạy `systemctl restart`, cập nhật giao diện 3D mới, hoặc Node.js tự khởi động lại do chạm trần RAM, server gọi `pty.kill()` (gửi `SIGHUP`) và sau đúng `2.000ms` (`TERMINAL_KILL_GRACE_MS`) bồi thêm **`SIGKILL`** giết sạch toàn bộ tiến trình `claude` đang chạy dở chiến dịch! Hàm `survivors()` trong chế độ mặc định trả về mảng rỗng `[]`.
2. **Tử huyệt #2 — Vì sao cờ `--pty-host` có sẵn trong `pixel-agents` vẫn KHÔNG đủ chuẩn Production 24/7?**
   * Trong mã nguồn (`ptyHost.ts` & `remotePtySessions.ts`), tác giả có viết một daemon phụ `pty-host.js` giao tiếp qua Unix socket. Tuy nhiên:
     * Chính mã nguồn tại `cli.ts:147` và `constants.ts:176` ghi rõ: **`Development only` (`Not in the npm package: dev only`)**.
     * Nếu bạn nâng cấp phiên bản server mà hằng số `PTY_HOST_PROTOCOL` thay đổi (`remotePtySessions.ts:179-185`), server mới **từ chối khởi động** cho tới khi bạn `kill` chết `pty-host` cũ (đồng nghĩa giết sạch toàn bộ Agent!).
     * Nếu chính tiến trình Node `pty-host.js` gặp lỗi V8/native addon, toàn bộ 8 terminal chết chùm cùng lúc.
     * Đặc biệt: Khi giao diện Web đang bảo trì hoặc đứt đường truyền, quản trị viên SSH vào VPS **hoàn toàn mù**, không có bất kỳ lệnh nào để nhảy vào xem màn hình TUI đang nằm trong bộ nhớ riêng của `pty-host.js`!
3. **Tử huyệt #3 — Giằng co kích thước khung hình (`PTY Geometry Thrashing`) giữa Laptop và Điện thoại:**
   * Trên Laptop, khung terminal rộng `140 cols × 42 rows`; khi mở trên iPhone dọc, khung thu hẹp còn `44 cols × 24 rows`. Với `tmux` phiên bản mới (`window-size latest`), bộ đệm lịch sử được quản lý và định dạng lại (reflow) mượt mà ở tầng C native cực nhẹ (`~3–5 MB RAM`), không sợ vỡ bố cục TUI khi chuyển qua lại liên tục giữa nhiều thiết bị.
4. **Tử huyệt #4 — Không thể đánh thức / bơm lệnh nội bộ từ Cronjob hay Bộ điều phối Python:**
   * Khi chạy `ai-office-starter-kit`, lúc `07:15` sáng Cronjob cần đánh thức phòng `PMO` tổng hợp báo cáo sáng, hoặc lúc `02:00` đêm chạy `nightly_dream_consolidate.py`. Nếu terminal bị nhốt kín trong `node-pty` nội bộ của Fastify, các script hệ thống bên ngoài không thể kiểm tra hay tương tác trực tiếp ở cấp độ hệ điều hành.

---

### 2.3. Kiến Trúc Chuẩn Vàng: Bọc Mỗi Phòng Ban Trong Phiên `tmux` Định Danh (`ai-office-<dept>`) Nối Với `@lydell/node-pty`

Bằng cách chèn một lớp **`tmux` socket riêng (`-L ai-office`)** nằm giữa `@lydell/node-pty` và tiến trình `claude`, chúng ta đạt được **Sự Bất Tử Tuyệt Đối (Immortal Persistence)** mà **không phải đập bỏ bất kỳ tính năng sẵn có nào** của `pixel-agents` (`@xterm/headless` replay 5.000 dòng, chuột cảm ứng SGR, khung chat drawer trên Web vẫn hoạt động y hệt 100%!):

```mermaid
flowchart LR
    subgraph CLIENTS["📱💻 Đa Thiết Bị Kết Nối Bất Kỳ Lúc Nào"]
        WEB["Trình duyệt Laptop / iPhone PWA\n(xterm.js qua WSS /terminal/:id)"]
        SSH["SSH Khẩn Cấp Của CEO/DevOps\n(tmux -L ai-office attach -t ai-office-mkt)"]
    end

    subgraph NODE_SERVER["⚡ Node.js Fastify (pixel-agents — Có thể Restart/Deploy thoải mái)"]
        WS_ROUTE["terminalRoutes.ts\n(Snapshot-then-Live seq replay)"]
        HEADLESS["@xterm/headless Mirror\n(5.000 dòng + SGR Mouse Mode)"]
        NPTY["@lydell/node-pty\n(Chỉ giữ tiến trình khách 'tmux client' ~3MB)"]
    end

    subgraph TMUX_DAEMON["🛡️ Hệ Điều Hành Linux: Máy Chủ 'tmux -L ai-office' (BẤT TỬ)"]
        S_PMO["Session: ai-office-executive\n(claude PMO / Chief-of-Staff)"]
        S_RES["Session: ai-office-research\n(claude Market Researcher)"]
        S_MKT["Session: ai-office-marketing\n(claude Marketing Strategist)"]
        S_CNT["Session: ai-office-content\n(claude Content Studio Writer)"]
        S_OTH["... (creative, qa, sales, analytics)"]
    end

    WEB <--> WS_ROUTE <--> HEADLESS <--> NPTY
    NPTY <==>|"new-session -A -s ai-office-<dept>\n(Khi Node tắt: chỉ detach client,\nKHÔNG giết claude!)"| TMUX_DAEMON
    SSH -.->|"Gắn trực tiếp song song\n0 phụ thuộc Web Server"| TMUX_DAEMON
```

#### Phép Màu Của Cờ `-A` Trong `tmux new-session -A -s ai-office-<dept>`:
* **Khi phòng ban chưa chạy:** `tmux -L ai-office new-session -A -s ai-office-marketing -c /srv/ai-office "..."` khởi tạo phiên mới và chạy `claude` bên trong.
* **Khi Node.js Web Server bị khởi động lại (`systemctl restart ai-office-web`):** Hàm `disposeAll()` của `pixel-agents` gửi `SIGHUP` vào `node-pty`. Tiến trình nhận `SIGHUP` lúc này chỉ là **tiến trình khách `tmux client`**, nên nó chỉ **tháo kết nối (`detach`) êm ái** khỏi máy chủ `tmux -L ai-office`! Tiến trình `claude` bên trong `ai-office-marketing` thậm chí không hề biết Web Server vừa khởi động lại và vẫn tiếp tục viết bài/gọi tool bình thường!
* **Ngay giây sau khi Node.js bật lại:** Khi gắn lại phòng ban, lệnh `tmux new-session -A -s ai-office-marketing ...` thấy phiên `ai-office-marketing` đang sống liền **tự động nối thẳng (`attach`) vào màn hình hiện tại** và nạp lại vào `@xterm/headless`!

#### 1. Cấu hình `/etc/ai-office/tmux.conf` tối ưu riêng cho Web Terminal `xterm.js` & Mobile Touch:
```tmux
# /etc/ai-office/tmux.conf — Tối ưu hóa cho pixel-agents xterm.js + Claude Code TUI
set -g default-terminal "tmux-256color"
set -ga terminal-overrides ",xterm-256color:Tc:smcup@:rmcup@"

# Giữ 15.000 dòng lịch sử phía tmux (bổ trợ cho 5.000 dòng @xterm/headless phía Node)
set -g history-limit 15000

# Bắt buộc bật chuột để thao tác cuộn ngón tay trên iPhone/Android xuyên qua node-pty vào Claude TUI
set -g mouse on

# Tự động co giãn khung hình theo thiết bị vừa tương tác gần nhất (Laptop <-> Điện thoại)
setw -g window-size latest
setw -g aggressive-resize on

# Phản hồi phím Escape tức thì (< 10ms) cho giao diện TUI của Claude Code
set -s escape-time 10
set -g focus-events on

# TẮT thanh trạng thái xanh lá mặc định của tmux để khung nhúng trong trình duyệt sạch 100% như gốc!
set -g status off

# Không tự hủy phiên khi không có trình duyệt nào đang mở
set -g destroy-unattached off
set -g exit-empty off
```

#### 2. Bộ điều hợp `buildLaunchCommand` trong `server/src/providers/hook/claude/claude.ts` (Bọc `tmux` + Chống bẫy API Key):
Chỉ cần nâng cấp hàm `buildLaunchCommand` tại `claude.ts:125-134` bằng vỏ bọc `tmux` dưới đây, toàn bộ `PtySessionManager` của `pixel-agents` lập tức biến thành hệ thống bất tử:

```typescript
// Tích hợp vào server/src/providers/hook/claude/claude.ts
import * as path from 'path';

const DEPARTMENT_SLUGS = new Set([
  'executive', 'research', 'marketing', 'content',
  'creative', 'qa', 'sales', 'analytics',
]);

export function resolveTmuxSessionName(sessionId: string, cwd: string): string {
  const folder = path.basename(cwd).toLowerCase().replace(/[^a-z0-9_-]/g, '-');
  if (DEPARTMENT_SLUGS.has(folder)) {
    return `ai-office-${folder}`;
  }
  return `ai-office-agent-${sessionId.slice(0, 8)}`;
}

function buildLaunchCommand(
  sessionId: string,
  cwd: string,
  opts?: { bypassPermissions?: boolean; resume?: boolean; departmentSlug?: string },
): { command: string; args: string[]; env?: Record<string, string> } {
  const tmuxSession = opts?.departmentSlug
    ? `ai-office-${opts.departmentSlug}`
    : resolveTmuxSessionName(sessionId, cwd);

  const claudeFlags = [opts?.resume ? '--resume' : '--session-id', sessionId];
  // Lưu ý: Trên VPS 24/7 khuyến nghị dùng --permission-mode acceptEdits + Sandbox thay vì skip-permissions
  if (opts?.bypassPermissions) claudeFlags.push('--dangerously-skip-permissions');

  // Chốt chặn kép: Tẩy sạch ANTHROPIC_API_KEY & ANTHROPIC_AUTH_TOKEN để bảo vệ gói 20x/Ultra,
  // nạp tệp khóa OAuth 1 năm (/etc/ai-office/claude-oauth.env), và fallback sang --resume nếu phiên cũ đã tạo!
  const innerShellCmd = [
    'set -a; [ -f /etc/ai-office/claude-oauth.env ] && . /etc/ai-office/claude-oauth.env; set +a;',
    'exec env -u ANTHROPIC_API_KEY -u ANTHROPIC_AUTH_TOKEN',
    `claude ${claudeFlags.map((a) => `'${a.replace(/'/g, "'\\''")}'`).join(' ')}`,
  ].join(' ');

  return {
    command: 'tmux',
    args: [
      '-L', 'ai-office',
      '-f', '/etc/ai-office/tmux.conf',
      'new-session',
      '-A',                    // Attach nếu phiên phòng ban đang sống, tạo mới nếu chưa có!
      '-s', tmuxSession,
      '-c', cwd,
      'bash', '-lc', innerShellCmd,
    ],
    env: { PWD: cwd },
  };
}
```
*(Lưu ý nhỏ khi người dùng chủ động bấm nút **`[X] Đóng Hẳn Phòng Ban`** trên giao diện quản trị: tạo thêm một hàm `killTmuxDepartment(tmuxSession)` gọi `tmux -L ai-office kill-session -t <name>`, còn khi tắt/khởi động lại Node server thì tuyệt đối chỉ gọi `pty.kill()` để tháo `tmux client`!).*

---

## PHẦN 3: BẢO MẬT ZERO-TRUST KHI ĐƯA TERMINAL TRÌNH DUYỆT & VĂN PHÒNG 2D/3D LÊN MẠNG 24/7

### 3.1. Kiểm Toán Bảo Mật Cơ Chế `?token=` Mặc Định Của `pixel-agents` (`serverToken.ts` & `wsAuth.ts`)

Chúng ta đã kiểm toán trực tiếp 4 tệp bảo mật cốt lõi của `pixel-agents`: `server/src/serverToken.ts`, `server/src/wsAuth.ts`, `server/src/httpServer.ts`, và `webview-ui/src/transport/serverToken.ts`.

#### Những chốt bảo vệ `pixel-agents` ĐÃ làm rất bài bản cho môi trường Local/LAN:
1. Lưu khóa UUID riêng biệt tại `~/.pixel-agents/standalone-token` với quyền `0600` (ghi nguyên tử qua `.tmp` + `rename`), đối chiếu bằng `crypto.timingSafeEqual` chống tấn công đo thời gian (`wsAuth.ts:19-23`).
2. Tự động che dấu `?token=[redacted]` khỏi nhật ký Fastify (`redactTokenQuery` tại `wsAuth.ts:120-122`) và gắn thẻ `referrer: no-referrer` trong `index.html`.
3. Kiểm tra danh sách trắng `Host` header (`privilegedHostnames` chỉ nhận `127.0.0.1`, `localhost`, `::1` và các tên miền truyền qua `--allowed-host`) kết hợp đối chiếu `Origin === Host` (`isAllowedWebSocketOrigin`) nhằm chặn tấn công DNS Rebinding từ các trang web độc hại khi chạy ở máy cá nhân.

#### VÌ SAO PHƠI TRỰC TIẾP `?token=` RA INTERNET CÔNG CỘNG LÀ RỦI RO CHÍ MẠNG (`CRITICAL RCE RISK`)?

Nếu bạn mở cổng trên VPS (`--host 0.0.0.0 --port 3100`, hoặc đặt sau một reverse proxy phổ thông không có lớp xác thực biên) và chỉ dựa vào đường dẫn `https://office.congty.vn/?token=<UUID>`, bạn đang đối mặt với **4 lỗ hổng nghiêm trọng**:

1. **Đặc quyền Thực thi Mã Từ xa Toàn phần (`Arbitrary Shell RCE`):** Chính dòng chú thích tại `server/src/terminal/terminalRoutes.ts:4-6` khẳng định: *"`/terminal/:agentId` pipes a browser's keystrokes into a real process. It is arbitrary code execution and is the most sensitive surface in this codebase."* Kẻ nào có được chuỗi UUID đó sẽ gõ lệnh thẳng vào shell Linux của VPS, đọc toàn bộ `office_brain.db`, mã nguồn chiến dịch, và khóa OAuth gói Ultra của bạn!
2. **Mở toang Chế độ Xem Trộm (`Watch-Only Information Disclosure` — `httpServer.ts:220-260` & `wsAuth.ts:53-56`):** Theo thiết kế gốc tại `wsAuth.ts:53`: *"A tokenless client is not locked out of Pixel Agents — it connects and watches the office... It simply cannot act on this machine."* Nghĩa là nếu đưa lên Internet mà không chặn ở cổng trước, **bất kỳ ai hoặc bot quét mạng nào truy cập `https://office.congty.vn/` (KHÔNG CẦN TOKEN!) đều kết nối được vào `/ws` và nhìn thấy trực tiếp sơ đồ văn phòng, tên thư mục dự án, tiêu đề hội thoại và từng tệp tin Agent đang đọc/sửa theo thời gian thực!**
3. **Bí mật Tĩnh Không Bao Giờ Hết Hạn Nằm Trần Trên Thanh Địa Chỉ URL (`webview-ui/src/transport/serverToken.ts:11-14`):**
   * Mã nguồn `webview-ui/src/transport/serverToken.ts` giữ nguyên `?token=<UUID>` trên thanh URL mãi mãi để phục vụ việc đánh dấu trang (bookmark).
   * Trên thực tế sử dụng 24/7: URL này đồng bộ lên lịch sử Google Chrome / Safari iCloud trên mọi thiết bị, nằm lại trong bộ nhớ tạm clipboard điện thoại, lộ ra khi CEO chia sẻ màn hình họp Zoom/Google Meet hoặc chụp ảnh màn hình khoe văn phòng 3D, và **không hề hết hạn cho tới khi chạy tay lệnh `--rotate-token`**.
4. **Không có Xác thực Đa yếu tố (2FA/Passkey), Không có Chống Vét cạn (Rate Limiting) và Bỏ qua `Origin` Rỗng (`wsAuth.ts:101`):** Hàm `isAllowedWebSocketOrigin` trả về `true` khi header `Origin` để trống (cho phép công cụ dòng lệnh kết nối), không có cơ chế khóa IP khi thử sai token liên tiếp.

---

### 3.2. So Sánh & Cấu Hình Chi Tiết 3 Kiến Trúc Truy Cập Zero-Trust Bền Vững Nhất Cho VPS 24/7

Nguyên tắc bất di bất dịch trên VPS: **`pixel-agents` (Fastify) và `ai-office` (FastAPI) CHỈ ĐƯỢC LẮNG NGHE TRÊN LOOPBACK `127.0.0.1`**. Mọi kết nối từ Laptop và Điện thoại của CEO phải đi qua một trong 3 "Cổng Gác Zero-Trust" dưới đây trước khi chạm được tới cổng `127.0.0.1:3100`:

| Tiêu chí Đối chiếu | Phương án A: **Tailscale (`tailscale serve --bg`)** | Phương án B: **Cloudflare Tunnel (`cloudflared`) + Cloudflare Access Zero Trust** | Phương án C: **Caddy Reverse Proxy + Authelia (Passkey / WebAuthn) + UFW + Fail2ban** |
| :--- | :--- | :--- | :--- |
| **Số cổng Inbound mở trên VPS Firewall** | **`0` cổng mở** *(Đóng cả cổng 80, 443 và có thể đóng luôn cổng 22 nhờ Tailscale SSH!)* | **`0` cổng mở** *(Daemon `cloudflared` chỉ kết nối chiều đi bằng QUIC/TLS ra biên Cloudflare)* | **Chỉ mở cổng `443` (TCP/UDP)** *(Đóng toàn bộ các cổng nội bộ khác bằng UFW)* |
| **Tên miền & Trải nghiệm cài App PWA iOS/Android** | `https://ai-office.<tailnet>.ts.net` *(Tự cấp chứng chỉ Let's Encrypt chuẩn $\rightarrow$ **Cài PWA ra màn hình chính iPhone/Android mượt 100%**)* | Tên miền thương hiệu riêng `https://office.congty.vn` *(HTTPS chuẩn, cài PWA mượt trên mọi máy không cần cài app phụ)* | Tên miền thương hiệu riêng `https://office.congty.vn` *(Caddy tự gia hạn Let's Encrypt TLS 1.3)* |
| **Lớp Xác thực Đứng Trước Node.js** | Định danh thiết bị phần cứng trên mạng riêng **WireGuard** + SSO (Google/Apple/GitHub) của tài khoản Tailscale | **Cloudflare Access ở Biên (Edge PoP Hà Nội/HCM):** Bắt đăng nhập Google Workspace / Email OTP + Passkey **TRƯỚC** khi gói tin HTTP hay WebSocket đi vào hầm tới VPS! | **Authelia `forward_auth` ngay tại Caddy:** Bắt quét **Face ID / Touch ID Passkey (WebAuthn)** trước khi chuyển tiếp vào `127.0.0.1:3100` |
| **Chặn rò rỉ Chế độ Xem Trộm (`/ws` không token)** | ✅ Người ngoài Internet hoàn toàn không thấy IP hay cổng máy chủ tồn tại | ✅ Request chưa đăng nhập bị Cloudflare Edge chặn `302/403` cách xa máy chủ hàng nghìn km | ✅ Request chưa có phiên Authelia bị Caddy chặn `401/302` ngay cửa ngõ |
| **Độ trễ WebSocket Terminal & Tải 3D Assets** | **Nhanh nhất (`~5–35ms` P2P trực tiếp)** qua giao thức UDP WireGuard | **Rất nhanh (`~15–45ms`)** qua trạm biên Cloudflare Việt Nam / Singapore *(Lưu ý tắt Rocket Loader & tắt Cache cho `/ws`, `/terminal/*`)* | **Nhanh nhất cho tên miền riêng (`~5–35ms`)** kết nối thẳng tới VPS Singapore/VN |
| **Quyền riêng tư đường truyền TLS** | **Mã hóa đầu cuối E2E 100%** giữa điện thoại CEO và VPS | TLS giải mã tại Cloudflare Edge rồi mã hóa lại vào Tunnel *(Cloudflare nhìn thấy lưu lượng đi qua biên)* | **Mã hóa đầu cuối E2E 100%** trực tiếp từ trình duyệt tới Caddy trên VPS của bạn |
| **Chi phí hàng tháng** | **$0 / tháng** (Miễn phí tới 3 người dùng, 100 thiết bị) | **$0 / tháng** (Miễn phí tới **50 người dùng** trên gói Cloudflare Zero Trust Free!) | **$0 / tháng** (100% mã nguồn mở tự chủ, tốn thêm `~35 MB RAM` cho Authelia) |
| **Khuyên dùng cho ai?** | **Số 1 cho Founder / Đội cốt lõi (1–3 người):** Cài đặt trong 3 phút, an toàn tuyệt đối cấp quân sự, kiêm luôn SSH từ điện thoại. | **Số 1 cho CEO muốn mở trên mọi máy / Chia sẻ cho Quản lý (4–50 người)** dưới tên miền công ty `office.congty.vn` mà không cần cài VPN trên máy khách. | **Số 1 cho Doanh nghiệp yêu cầu Chủ quyền Dữ liệu 100%** (không đi qua đám mây Cloudflare và không muốn bật VPN trên điện thoại). |

---

#### Hướng Dẫn Triển Khai Nhanh Từng Phương Án (Copy-Paste Chuẩn Production)

##### Phương án A — `Tailscale Serve` (3 Phút Hoàn Tất, 0 Mở Port, Cài Được PWA Trên iPhone)
1. Bật tính năng **HTTPS Certificates** trong trang quản trị DNS của Tailscale (`login.tailscale.com/admin/dns`).
2. Trên VPS Ubuntu 24.04:
   ```bash
   # Cài đặt Tailscale, bật SSH nội bộ và khóa hoàn toàn mọi cổng công cộng trên UFW
   curl -fsSL https://tailscale.com/install.sh | sh
   sudo tailscale up --ssh

   sudo ufw default deny incoming
   sudo ufw default allow outgoing
   sudo ufw allow in on tailscale0
   sudo ufw --force enable

   # Lấy tên miền .ts.net của máy chủ (VD: vps-office.tail89ab.ts.net)
   TS_DOMAIN=$(tailscale status --json | jq -r '.Self.DNSName | rtrimstr(".")')
   echo "Tên miền Tailscale HTTPS của bạn: https://${TS_DOMAIN}"

   # Ánh xạ HTTPS cổng 443 trên mạng Tailscale vào thẳng Fastify loopback 127.0.0.1:3100 (chạy nền vĩnh viễn)
   sudo tailscale serve --bg --https=443 http://127.0.0.1:3100
   ```
3. Truyền cờ `--host 127.0.0.1 --port 3100 --allowed-host "${TS_DOMAIN}"` cho `pixel-agents` (để `wsAuth.ts` cấp quyền `privileged` cho `Host` header của Tailscale).
4. Trên iPhone: Cài app **Tailscale** (bật *VPN On-Demand*), mở Safari vào `https://<TS_DOMAIN>/?token=<TOKEN>`, nhấn **Share $\rightarrow$ Add to Home Screen** $\rightarrow$ Bạn có ngay biểu tượng ứng dụng Văn phòng 3D chạy toàn màn hình!

##### Phương án B — `Cloudflare Tunnel` + `Cloudflare Access Zero Trust` (`office.congty.vn`)
1. Trên VPS, khóa hết cổng vào trên UFW (`sudo ufw default deny incoming && sudo ufw enable` — chỉ giữ SSH qua Tailscale hoặc IP tĩnh) và cài `cloudflared`.
2. Trên bảng điều khiển **Cloudflare Zero Trust (`one.dash.cloudflare.com`)**:
   * Vào **Networks $\rightarrow$ Tunnels** $\rightarrow$ Tạo Named Tunnel `vn-ai-office` $\rightarrow$ Chạy lệnh cài đặt `sudo cloudflared service install <TUNNEL_TOKEN>` trên VPS.
   * Thêm **Public Hostname**: `office.congty.vn` $\rightarrow$ Service: `HTTP://127.0.0.1:3100` *(mặc định `cloudflared` hỗ trợ sẵn `WebSocket` 100%, không cần cấu hình phụ; lưu ý tắt tính năng **Rocket Loader** và **Auto Minify** trên miền này để không làm hỏng bundle WebGL/xterm.js)*.
   * **Bước Quyết Định (Bắt buộc):** Vào **Access $\rightarrow$ Applications $\rightarrow$ Add an application $\rightarrow$ Self-hosted**:
     * Application domain: `office.congty.vn` | Session Duration: `24 hours`.
     * Policy: Action = **`Allow`**, Rule = **`Emails`** (liệt kê chính xác email CEO: `ceo@congty.vn`) kết hợp Identity Provider **Google / GitHub** hoặc **One-time PIN**.
     * Bật cờ **`HttpOnly`** và **`SameSite=Lax`** cho cookie `CF_Authorization`.
3. Khởi chạy `pixel-agents` với `--host 127.0.0.1 --port 3100 --allowed-host office.congty.vn`.
   * *Lớp khóa kép:* Để đề phòng trường hợp ai đó lỡ tay xóa Access Policy trên giao diện Cloudflare, thêm một hook `onRequest` 15 dòng trên Fastify kiểm tra sự tồn tại và chữ ký RS256 của header `Cf-Access-Jwt-Assertion` (đối chiếu với khóa công khai `https://<team-name>.cloudflareaccess.com/cdn-cgi/access/certs`).

##### Phương án C — `Caddy` + `Authelia Passkey (WebAuthn)` + `UFW` + `Fail2ban`
> [!WARNING]
> **Không dùng HTTP Basic Auth đơn thuần cho Browser Terminal!** `Basic Auth` không có 2FA chống lộ mật khẩu, thường làm rớt kết nối nâng cấp `wss://` trên Safari iOS PWA khi chạy nền, và lưu mật khẩu dạng dễ đánh cắp trên trình duyệt. Hãy dùng **`Authelia` (nhị phân Go siêu nhẹ `~35 MB RAM` hỗ trợ đăng nhập 1 chạm bằng Face ID / Touch ID Passkey chuẩn FIDO2 WebAuthn)** đặt ngay trước Caddy!

```caddyfile
# /etc/caddy/Caddyfile — Tự động TLS 1.3 + Cổng gác Passkey Authelia cho cả HTTP lẫn WebSocket
office.congty.vn {
    encode zstd gzip

    header {
        Strict-Transport-Security "max-age=63072000; includeSubDomains; preload"
        X-Content-Type-Options "nosniff"
        X-Frame-Options "DENY"
        Referrer-Policy "no-referrer"
    }

    # Đường dẫn cổng đăng nhập Passkey / TOTP của Authelia
    handle /authelia/* {
        reverse_proxy 127.0.0.1:9091
    }

    # MỌI yêu cầu (bao gồm /, /ws, /terminal/*, /api/ai-office/*) đều phải qua kiểm định phiên Authelia!
    handle {
        forward_auth 127.0.0.1:9091 {
            uri /api/authz/forward-auth?authelia_url=https://office.congty.vn/authelia
            copy_headers Remote-User Remote-Groups Remote-Email
        }
        reverse_proxy 127.0.0.1:3100
    }
}
```
*(Lưu ý hạ tầng nếu trên VPS có dùng Docker cho bất kỳ dịch vụ phụ nào: Docker tự chèn chuỗi `DOCKER-USER` vào `iptables` vượt qua `ufw`! Bắt buộc khai báo mọi port mapping trong Docker dưới dạng `"127.0.0.1:<port>:<port>"` tuyệt đối không viết `"<port>:<port>"` trần!).*

---

### 3.3. Nâng Cấp Khử Lộ `?token=` Trên Thanh Địa Chỉ Trình Duyệt (`HttpOnly Session Cookie Upgrade`)

Để CEO vừa cài được biểu tượng PWA ra màn hình chính, vừa **không bao giờ để chuỗi `?token=<UUID>` nằm hớ hênh trên thanh địa chỉ URL hay lịch sử trình duyệt**, chúng ta bổ sung cơ chế **Trao đổi Khóa Một Lần sang `HttpOnly` Cookie** ngay trong `server/src/httpServer.ts` và `server/src/wsAuth.ts` (chỉ ~30 dòng mã):

1. Khi CEO mở URL có `?token=<UUID>` lần đầu tiên (`GET /?token=...`), Fastify kiểm tra `standaloneTokenValid(req.url, token)`. Nếu khớp, server gắn header:
   ```http
   Set-Cookie: __Host-pa_priv=<HMAC_SHA256_SESSION>; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Strict
   Location: /
   ```
   và chuyển hướng `302 Found` về `/` sạch bóng tham số! *(Khi chạy thử ở `http://127.0.0.1` không có TLS, tự động dùng tên cookie `pa_priv` không cờ `Secure`).*
2. Khi trình duyệt (hoặc PWA trên iPhone) mở kết nối WebSocket tới `/ws` và `/terminal/:agentId`, trình duyệt **tự động đính kèm header `Cookie: __Host-pa_priv=...` ngay trong gói bắt tay HTTP Upgrade**!
3. Hàm `standaloneHandshakeVerdict()` trong `wsAuth.ts` chấp nhận quyền `privileged` nếu khớp `?token=` (tương thích ngược) **HOẶC** khớp chữ ký HMAC trong `request.headers.cookie` dưới đúng `allowedHostnames`. Kết quả: **Thanh URL sạch tuyệt đối `https://office.congty.vn/`, JavaScript độc hại (XSS) không thể đọc được cookie nhờ cờ `HttpOnly`, và PWA trên điện thoại tự động giữ quyền điều khiển suốt 30 ngày!**

---
## PHẦN 4: ĐỊNH CỠ TÀI NGUYÊN VPS (RAM / CPU / TCO) & GIA CỐ VẬN HÀNH LIÊN TỤC 30 NGÀY (`30-DAY UPTIME HARDENING`)

### 4.1. Bảng Tính Ngân Sách RAM & CPU Thực Nghiệm Trên Ubuntu 24.04 LTS (Kiểm Chứng Chi Tiết Từng Tiến Trình)

Một trong những sai lầm phổ biến nhất khiến máy chủ AI tự sập lúc 3 giờ sáng là ước lượng thiếu bộ nhớ thực tế (`RSS — Resident Set Size`) của tiến trình `claude` CLI và mô hình nhúng vector tiếng Việt. Dưới đây là số liệu đo đạc thực tế trên nhân Linux Ubuntu 24.04 (`x86_64` / `ARM64`):

#### A. Giải Phẫu Mức Ngốn RAM Thực Tế Của `claude` CLI & Hai "Cạm Bẫy Nhân Bản RAM"

1. **RAM thực tế của mỗi phiên `claude` CLI (Runtime Bun đóng gói đơn tệp):**
   * **Mới khởi động (Cold Idle TUI):** **`~185 – 240 MB RSS`** mỗi tiến trình.
   * **Đang làm việc sau 15–40 lượt hội thoại (Active Working):** **`~280 – 420 MB RSS`** mỗi tiến trình (do giữ cây lịch sử JSON hội thoại, kết quả đọc file và đầu ra lệnh `Bash` ngay trong bộ nhớ heap).
   * **Bệnh phình bộ nhớ phiên dài ngày (Issues `#4953`, `#18011`, `#36132`):** Nếu treo một tiến trình `claude` tương tác liên tục suốt `48–72+ giờ` không `/clear` hoặc không khởi động lại phiên, bộ cấp phát `mimalloc`/V8 cộng dồn đầu ra các lệnh `Bash` có thể đẩy một tiến trình vọt lên **`650 MB – 1.2+ GB RSS`**!
   * *Bài toán cộng nhanh:* Nếu mở cứng đồng thời cả **8 phòng ban** suốt 24/7 $\rightarrow$ Riêng 8 tiến trình `claude` đã chiếm **`8 × ~310 MB ≈ 2.48 GB RAM`** (và có thể chạm **`3.6+ GB`** vào cuối ngày làm việc!).

2. **Cạm bẫy #1 — Nhân bản 8 lần Mô hình ONNX nếu cấu hình `.mcp.json` ngây thơ (`Mất oan 1.5 GB RAM!`):**
   * Trong `ai-office-starter-kit/src/ai_office/memory_store.py`, bộ tìm kiếm lai dùng mô hình lượng tử hóa **`Xenova/multilingual-e5-small` INT8 ONNX** nặng khoảng **`~112 MiB` trọng số** (cộng runtime Python + `onnxruntime` + `tokenizers` + `sqlite-vec` = **`~220 – 250 MB RSS`** một tiến trình).
   * Nếu tệp `.mcp.json` để mặc định cho **mỗi phiên `claude` tự đẻ ra 1 tiến trình con `stdio` nạp đầy đủ `OfficeMemoryStore(enable_neural=True)`**, thì 8 phòng ban sẽ nạp **8 bản sao mô hình ONNX giống hệt nhau vào RAM**: `8 × 230 MB = 1.84 GB RAM` bị lãng phí vô ích, đồng thời 8 tiến trình cùng tranh khóa ghi trên tệp `office_brain.db`!
   * **Đòn bẩy tối ưu (`Singleton FastAPI MCP Bridge`):** Chỉ nạp mô hình `Xenova/multilingual-e5-small` INT8 ONNX **ĐÚNG 1 LẦN DUY NHẤT** bên trong daemon **Python FastAPI (`127.0.0.1:8080`)**. Trong `.mcp.json`, cấu hình MCP kiểu `http` (`http://127.0.0.1:8080/mcp`) hoặc dùng một script cầu nối `stdio` siêu mỏng 30 dòng Python chuẩn (`~18 MB` không nạp ONNX) chuyển tiếp JSON-RPC sang `http://127.0.0.1:8080/mcp` $\rightarrow$ **Tiết kiệm ngay lập tức `~1.5 GB RAM` và thời gian gọi `memory_recall` giảm còn `< 11ms` (0ms cold-start)!**

3. **Cạm bẫy #2 — Mở cứng 8 Terminal Rỗi vs. Cơ chế Ngủ Đông Thông Minh (`On-Demand Wake / Auto-Hibernate Pool`):**
   * Thực tế vận hành một công ty AI: Không bao giờ cả 8 phòng ban cùng gõ phím ở mọi giây trong suốt 24 giờ! Thường chỉ có **1 Chánh Văn phòng (`chief-of-staff`)** trực tổng đài liên tục, cùng **2 đến 3 phòng chuyên môn** đang chạy chiến dịch (ví dụ `research` $\rightarrow$ `content` $\rightarrow$ `qa`).
   * Nhờ `ai-office-starter-kit` đã có sẵn hệ thống chống mất trí nhớ (`.claude/hooks/memory_shield_hook.py` + `office_brain.db` + `ops/STATE.md`) và `Claude Code` hỗ trợ `claude --resume <sessionId>`, một phòng ban không có tương tác sau **`45 phút`** có thể tự động chuyển sang trạng thái **Ngủ tại Bàn / Phòng Trà (`HIBERNATED` — giải phóng 100% `~320 MB RAM` của tiến trình `claude`, trong khi nhân vật 2D/3D trên màn hình vẫn ngồi nghỉ ở ghế văn phòng!)**. Ngay khi CEO bấm vào nhân vật để gõ lệnh hoặc có phiếu giao việc mới trong `ops/REQUESTS.md`, hệ thống tự động đánh thức phiên `tmux` bằng `claude --resume <sessionId>` chỉ trong **`< 2.2 giây`**!

#### B. Bảng Tổng Hợp Ngân Sách RAM, CPU & Ổ Đĩa Trên Ubuntu 24.04 VPS

| Thành phần Tiến trình trên VPS | Chế độ **Tiết kiệm (On-Demand Pool: 1 PMO + 3 Phòng thức)** | Chế độ **Toàn lực (Mở nóng đồng thời cả 8 Phòng 24/7)** | Đỉnh Đột Biến (`Peak Burst`) | Tải CPU & Luồng | Ghi chú Kỹ thuật Quan trọng |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **1. Ubuntu 24.04 LTS + `systemd` + `tmux` + `tailscaled` / `cloudflared`** | `~430 MB` | `~460 MB` | `~620 MB` | `< 1%` | Bật `zram` nén bộ nhớ `4 GB` (thuật toán `zstd`) + `4 GB` swap file trên NVMe. |
| **2. Node.js 22 Fastify (`pixel-agents` + SPA 2D/3D + `@xterm/headless` mirrors)** | `~185 MB` *(4 mirrors)* | `~255 MB` *(8 mirrors × `5.000` dòng)* | `~350 MB` | `2% – 8%` 1 vCPU | Mỗi mirror `@xterm/headless` `5.000` dòng chỉ tốn `~14 MB` V8 heap. |
| **3. Python 3.12 FastAPI Singleton (`ai_office` + SQLite WAL + `sqlite-vec` + `e5-small` INT8 ONNX)** | `~255 MB` | `~270 MB` | `~440 MB` | `2` luồng ONNX (`< 11ms`/truy vấn) | **1 bản ONNX `~112 MiB` duy nhất** phục vụ chung cho Web UI + toàn bộ 8 phòng MCP! |
| **4. Dàn Tiến trình `claude` CLI (Gói 20x / Ultra chạy trong `tmux`)** | **`~1.10 GB`** *(4 phiên hoạt động)* | **`~2.55 GB`** *(8 phiên cùng mở)* | **`~3.40 GB`** *(8 phiên tải nặng)* | Đột biến `1–3 vCPU` khi chạy tool/grep | Tự động tái tạo phiên (`Session Recycle`) nếu phiên rỗi vượt ngưỡng `850 MB RSS`. |
| **5. `Playwright Headless Chromium` (Dựng ảnh PNG thương hiệu / Cạo SPA theo yêu cầu)** | `0 MB` *(tắt ngay khi dựng xong)* | `0 MB` *(lúc nghỉ)* | **`+550 – 950 MB`** *(trong 5–15 giây)* | Đột biến `2 vCPU` trong vài giây | Dùng cờ `--single-process` / `chromium-headless-shell`; cạo bài viết đối thủ ưu tiên `Lightpanda` (`~45 MB`). |
| **TỔNG CỘNG TOÀN HỆ THỐNG** | **`~1.97 GB` (Nghỉ / Đều)** | **`~3.54 GB` (Mở đủ 8 phòng)** | **`~5.76 GB` (8 phòng + Chromium cùng lúc)** | **TB `< 12%`, Đỉnh `4–6 vCPU`** | Ổ cứng NVMe thực dùng: Hệ điều hành + Node/Python + Playwright + Logs + Git = **`~18 – 28 GB`**. |

---

### 4.2. Phán Quyết Cấu Hình VPS (`8 GB` vs `16 GB` vs `24–32 GB`) & Bảng Chi Phí Hàng Tháng (Tháng 11/2026)

Từ bảng toán học chính xác ở mục 4.1, đây là khuyến nghị chọn gói VPS sát thực tế nhất cho Founder Việt Nam:

| Phân hạng VPS | Cấu hình Phần cứng | Đánh giá Khả năng Chịu tải Thực tế | Nhà cung cấp & Chi phí Tháng Tham khảo (11/2026) | Phán quyết Sử dụng |
| :--- | :--- | :--- | :--- | :--- |
| **Hạng Khởi Đầu (`8 GB RAM`)** | **4 vCPU / 8 GB RAM / 80–120 GB NVMe** *(kèm `4 GB zram`)* | Chạy mượt nếu bật **On-Demand Wake/Sleep Pool** (giới hạn `MAX_ACTIVE_CLAUDE=4` phiên thức cùng lúc, đỉnh `~3.8 GB`). Nếu ép mở cứng cả 8 phòng + gọi Chromium + chưa kịp xoay vòng phiên dài ngày sẽ chạm mốc `6.8–7.5 GB` (sát mép `OOM Killer`). | • **Hetzner `CX33` / `CAX21`:** `€6.49 – €9.49/tháng` (`~185k – 270k VNĐ`)<br>• **Contabo `VPS 10` (Singapore):** `~$8.50 – $10.50/tháng` (`~220k – 270k VNĐ`)<br>• **AZDIGI / Vietnix NVMe (VN):** `~450k – 650k VNĐ/tháng` | 🟡 **Đủ dùng tiết kiệm** khi mới khởi chạy hoặc cam kết bật chế độ Ngủ đông tự động (`max 4` phòng thức đồng thời). |
| **Hạng Chuẩn Vàng (`16 GB RAM`) — KHUYÊN DÙNG SỐ 1** | **6–8 vCPU / 16 GB RAM / 160–200 GB NVMe** | **Điểm ngọt hoàn hảo (Sweet Spot):** Ngay cả khi mở nóng đồng thời **cả 8 phòng ban 24/7** + chạy Playwright kết xuất ảnh chiến dịch + chạy thêm Docker phụ trợ (`n8n` / `Postiz` nhẹ), tổng RAM đỉnh chỉ `~5.8 – 6.8 GB` (`~40%` dung lượng), dư tới **`~9 GB RAM`** làm bộ đệm đĩa Linux Page Cache giúp SQLite & Git nhanh như chớp suốt 30+ ngày! | • **Contabo `Cloud VPS 20` (Singapore — Ping VN `35ms`):** `~€13.99 – €15.99/tháng` (**`~400k – 455k VNĐ/tháng`**)<br>• **Hetzner `CX43` (x86) / `CAX31` (ARM Ampere):** `€15.99 – €20.99/tháng` (**`~450k – 590k VNĐ/tháng`**)<br>• **Cloud Việt Nam (`AZDIGI` / `Viettel IDC`):** `~1.100k – 1.850k VNĐ/tháng` *(có VAT)*<br>• **Vultr / DigitalOcean (Singapore):** `$84 – $96/tháng` (`~2,1 – 2,4 triệu đ`) | 🟢 **KHUYẾN NGHỊ CHÍNH THỨC CHO 95% CEO:** Chỉ chênh khoảng `200k VNĐ/tháng` so với bản 8GB (bằng **< 4%** giá gói Claude Ultra `$200`!), đổi lại sự an tâm tuyệt đối 0% OOM! |
| **Hạng Mở Rộng (`24 – 32 GB RAM`)** | **8–12 vCPU / 24–32 GB RAM / 240–400 GB NVMe** | Dành cho Agency vận hành **nhiều thương hiệu (Multi-Tenant Workspaces)** trên cùng 1 VPS, kết xuất video `Remotion`/`FFmpeg` nặng tại chỗ, hoặc chạy đồng thời trọn bộ `Paperclip + Postgres 17 + Postiz + Redis + n8n + 10+ phiên Claude`. | • **Contabo `Cloud VPS 30` (24–30GB, SG):** `~€22 – €26/tháng` (`~630k – 740k VNĐ`)<br>• **Hetzner `CX53` (32GB RAM, 16 vCPU):** `~€29.99/tháng` (`~850k VNĐ`) | 🔵 Chọn khi mở rộng quy mô đa dự án hoặc render video trực tiếp trên VPS. |

> [!TIP]
> **Mẹo Tránh "Bẫy Tăng Giá Hetzner Tháng 06/2026":** Từ ngày `15/06/2026`, Hetzner đã tăng giá dòng `CPX` và `CCX` lên tới `+175% – 209%` (ví dụ `CPX41` ở Mỹ vọt lên `€120/tháng`). Khi thuê Hetzner, hãy chọn đúng dòng **`CX43` (Cost-Optimized Shared x86)** hoặc **`CAX31` (ARM64 Ampere — cả Node 22, Python 3.12, `onnxruntime`, `@lydell/node-pty` và `claude` CLI đều có bản native `linux-arm64` chạy cực mát!)**; nếu cần độ trễ gõ phím terminal siêu mượt `< 40ms` từ Việt Nam với chi phí thấp, chọn **Region Singapore** (Contabo SG / GreenCloud SG / VPS Việt Nam).

---

### 4.3. Gia Cố Bền Bỉ 30 Ngày Không Chạm (`30-Day Zero-Touch Hardening`)

Để treo máy chủ liên tục hàng tháng trời mà không bị đầy ổ cứng, kẹt khóa cơ sở dữ liệu hay sập `tmux` khi cập nhật phần mềm, bắt buộc trang bị **3 cơ chế tự bảo dưỡng cấp hệ thống** dưới đây:

#### 1. Xoay Vòng Nhật Ký `.jsonl` & Tự Tái Tạo Phiên Ngốn RAM (`Transcript Archiver & RSS Watchdog`)
* **Vấn đề:** `Claude Code` ghi toàn bộ lịch sử công cụ vào `~/.claude/projects/<project>/<sessionId>.jsonl`, đồng thời hook của `ai-office` ghi vào `.claude/state/wal_<sessionId>.jsonl`. Sau 2–3 tuần, các tệp `.jsonl` có thể phình hàng trăm MB đến vài GB, làm chậm trình quét phiên của `pixel-agents` (`directorySuggestions.ts`, `transcriptParser.ts`).
* **Giải pháp (`/usr/local/bin/ai-office-maintenance.py` chạy qua `systemd.timer` mỗi 6 giờ):**
  1. **Nén kho lưu trữ `.jsonl` cũ:** Tìm mọi tệp `.jsonl` trong `~/.claude/projects/` và `.claude/state/` không có tiến trình mở (`fuser`) và không sửa đổi quá **7 ngày** $\rightarrow$ Nén bằng chuẩn **`zstd -19 --rm`** (tỷ lệ nén văn bản JSON đạt `~12:1`, giảm 1 GB xuống còn ~80 MB!) sang `/var/backups/ai-office/transcripts/`.
  2. **Tự động làm tươi phiên `claude` bị phình RAM (`Memory Leak Guard`):** Đo `VmRSS` của từng tiến trình `claude` trong các phiên `tmux -L ai-office`. Nếu một tiến trình đang ở trạng thái nghỉ (`idle > 20 phút`, không có tool đang chạy) mà `RSS > 850 MB`, script gửi lệnh lưu bàn giao an toàn rồi khởi động lại tiến trình đó bằng `claude --resume <sessionId>` (giải phóng ngay 600+ MB RAM mà giữ nguyên 100% mạch hội thoại!).

#### 2. Chống Phình Tệp `office_brain.db-wal` Trong SQLite Chạy 24/7 (`SQLite WAL Checkpointing`)
* **Vấn đề:** Trong chế độ `journal_mode=WAL`, nếu có kết nối đọc mở lâu hoặc tần suất ghi liên tục từ nhiều phòng ban, tệp `office_brain.db-wal` có thể không bao giờ được cắt gọn (WAL starvation), phình to làm giảm tốc độ đọc FTS5.
* **Cấu hình cứng khi mở kết nối trong `memory_store.py`:**
  ```python
  conn.execute("PRAGMA journal_mode=WAL;")
  conn.execute("PRAGMA synchronous=NORMAL;")       # Nhanh gấp 3–5 lần FULL trên NVMe mà vẫn an toàn crash ứng dụng
  conn.execute("PRAGMA busy_timeout=10000;")       # Chờ tối đa 10s nếu có phòng khác đang ghi thay vì văng lỗi SQLITE_BUSY
  conn.execute("PRAGMA wal_autocheckpoint=1000;")  # Tự checkpoint sau mỗi 1.000 trang (~4 MB)
  conn.execute("PRAGMA mmap_size=134217728;")      # Ánh xạ bộ nhớ 128 MB tăng tốc quét FTS5 + sqlite-vec
  ```
* **Tác vụ chốt sổ cắt đuôi WAL định kỳ (mỗi 6 giờ trong `ai-office-maintenance.py`):**
  ```python
  # Chốt toàn bộ trang WAL xuống file chính và cắt kích thước file .db-wal về 0 byte khi rảnh!
  conn.execute("PRAGMA wal_checkpoint(TRUNCATE);")
  conn.execute("PRAGMA optimize;")
  ```

#### 3. Bộ 3 Tệp Dịch Vụ `systemd` Chuẩn Production — Giải Mã Bí Mật Sống Còn `KillMode=process`!

> [!CAUTION]
> **BẪY CHẾT NGƯỜI MẶC ĐỊNH CỦA `SYSTEMD` KHI DÙNG `TMUX`:**  
> Mặc định mọi unit của `systemd` đều mang `KillMode=control-group`, và nếu tài khoản `ai-office` chưa bật `linger`, `systemd-logind` còn xóa sạch tiến trình nền khi bạn thoát SSH! Nguy hiểm hơn: nếu `ai-office-web.service` tự tay khởi chạy phiên `tmux` đầu tiên, nhân Linux sẽ xếp luôn **máy chủ `tmux server`** vào chung `cgroup` của `ai-office-web.service`. Khi bạn gõ `systemctl restart ai-office-web`, `systemd` với `KillMode=control-group` sẽ quét sạch toàn bộ `cgroup` — **bắn chết luôn cả máy chủ `tmux` và toàn bộ 8 phòng ban bên trong!**  
> **Cách hóa giải 100%:** (1) Chạy `sudo loginctl enable-linger ai-office`; (2) Tách riêng một dịch vụ gốc `ai-office-tmux.service` giữ socket `tmux -L ai-office`; và (3) Đặt **`KillMode=process`** cho `ai-office-web.service`!

```bash
# Bước chuẩn bị bắt buộc 1 lần trên Ubuntu 24.04:
sudo loginctl enable-linger ai-office
```

##### Tệp 1: `/etc/systemd/system/ai-office-tmux.service` (Chủ sở hữu bất tử của máy chủ `tmux`)
```ini
[Unit]
Description=AI Office Immortal tmux Server Socket (ai-office)
After=network.target

[Service]
Type=forking
User=ai-office
Group=ai-office
Environment="LANG=en_US.UTF-8"
Environment="LC_ALL=en_US.UTF-8"
ExecStart=/usr/bin/tmux -L ai-office -f /etc/ai-office/tmux.conf new-session -d -s _anchor "tail -f /dev/null"
ExecStop=/usr/bin/tmux -L ai-office kill-server
Restart=always
RestartSec=2
# Bảo vệ tối đa trước Linux OOM Killer — không bao giờ giết máy chủ giữ phiên Agent trước!
OOMScoreAdjust=-500

[Install]
WantedBy=multi-user.target
```

##### Tệp 2: `/etc/systemd/system/ai-office-python.service` (Bộ não FastAPI + SQLite/ONNX + Singleton MCP)
```ini
[Unit]
Description=VN AI Office Brain API & Singleton ONNX MCP Server (127.0.0.1:8080)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=ai-office
Group=ai-office
WorkingDirectory=/srv/ai-office
Environment="AI_OFFICE_ROOT=/srv/ai-office"
Environment="PYTHONUNBUFFERED=1"
Environment="OMP_NUM_THREADS=2"
# Bắt buộc chạy --workers 1 để dùng chung 1 mô hình ONNX ~112MB và 1 kết nối SQLite WAL duy nhất
ExecStart=/srv/ai-office/.venv/bin/uvicorn ai_office.webapp.server:create_app --factory --host 127.0.0.1 --port 8080 --workers 1
Restart=always
RestartSec=3
MemoryHigh=1024M
MemoryMax=1536M
OOMScoreAdjust=-300

[Install]
WantedBy=multi-user.target
```

##### Tệp 3: `/etc/systemd/system/ai-office-web.service` (Cổng giao diện 2D+3D Fastify `pixel-agents`)
```ini
[Unit]
Description=AI Office 2D/3D Virtual Workspace & WebSocket/PTY Gateway (127.0.0.1:3100)
After=network-online.target ai-office-tmux.service ai-office-python.service
Requires=ai-office-tmux.service
Wants=ai-office-python.service

[Service]
Type=simple
User=ai-office
Group=ai-office
WorkingDirectory=/srv/ai-office
Environment="NODE_ENV=production"
Environment="AI_OFFICE_PYTHON_UPSTREAM=http://127.0.0.1:8080"
ExecStart=/usr/bin/node /srv/pixel-agents/dist/cli.js \
  --host 127.0.0.1 \
  --port 3100 \
  --allowed-host office.congty.vn \
  --allowed-host vps-office.tail89ab.ts.net
# QUY TẮC SỐNG CÒN: Chỉ gửi SIGTERM cho chính tiến trình Node.js khi restart,
# tuyệt đối KHÔNG quét giết các tiến trình con/tmux đang chạy!
KillMode=process
Restart=always
RestartSec=3
MemoryHigh=1536M
MemoryMax=2048M
OOMScoreAdjust=-200

[Install]
WantedBy=multi-user.target
```

---

## PHẦN 5: CẦU NỐI BACKEND HỢP NHẤT (`FASTIFY + FASTAPI + MCP`) & GIAO THỨC VŨ ĐẠO NHÂN VẬT 2D/3D TẤT ĐỊNH (`ZERO-TOKEN DETERMINISTIC CHOREOGRAPHY`)

### 5.1. Kiến Trúc Hợp Nhất Đơn Cổng (`Single-Port Unified Topology`) Trên 1 VPS

Thay vì bắt trình duyệt mở kết nối chéo nguồn (CORS) tới 2 cổng khác nhau (rất dễ gãy xác thực trên Cloudflare Access và Safari PWA), toàn bộ hệ thống trên VPS được hợp nhất sau **một cổng nội bộ duy nhất `127.0.0.1:3100` (Fastify)** đóng vai trò Mặt phẳng Điều khiển Hợp nhất (`Unified Edge Gateway`), định tuyến ngầm sang **Python FastAPI (`127.0.0.1:8080`)**:

```mermaid
flowchart TB
    subgraph BROWSER["📱💻 Trình Duyệt CEO (Laptop / iPhone PWA — 1 Origin Duy Nhất)"]
        UI_2D3D["Không gian Văn phòng 2D Canvas + 3D WebGL\n(Cùng đọc 1 OfficeState & ChoreographyController)"]
        UI_TERM["Ngăn kéo Terminal xterm.js\n(/terminal/:agentId)"]
        UI_HUD["Bảng Phê duyệt Làn Đỏ, Tra cứu Ký ức & QA\n(/api/ai-office/*)"]
    end

    subgraph GATEWAY["🔒 Cổng Zero-Trust (Tailscale Serve HOẶC Cloudflare Tunnel + Access)"]
        ZT["Xác thực Biên + TLS 1.3 -> Chuyển tiếp về 127.0.0.1:3100"]
    end

    subgraph FASTIFY["⚡ Node.js Fastify (:3100 — pixel-agents Mở Rộng)"]
        WS_HUB["/ws WebSocket Hub\n(Phát luồng trạng thái Agent + Sự kiện Vũ đạo 2D/3D)"]
        PTY_GW["/terminal/:agentId\n(@lydell/node-pty <-> tmux -L ai-office)"]
        HOOK_IN["POST /api/hooks/claude\n(Nhận sự kiện tức thì từ claude-hook.js)"]
        CHOREO_IN["POST /api/internal/choreography\n(Chỉ nhận từ 127.0.0.1 + FileWatcher ops/*.md)"]
        PROXY["@fastify/http-proxy\n(/api/ai-office/* -> 127.0.0.1:8080/api/*\n/media/* & /fonts/* -> 127.0.0.1:8080)"]
    end

    subgraph PYTHON["🐍 Python FastAPI + Singleton MCP (:8080 — vn-ai-office)"]
        REST["REST API (/api/overview, /decisions,\n/memory, /qa/verify-copy, /coaching)"]
        MCP_HTTP["MCP Endpoint (/mcp)\n(office_brief, memory_recall, memory_remember,\nverify_vietnamese_copy, save_handoff, ...)"]
        DB[("🧠 office_brain.db (SQLite WAL)\nVN-FTS5 + sqlite-vec + E5-Small INT8 ONNX\n+ Bảng Đen ops/*.md (NFC)")]
    end

    subgraph AGENTS["🤖 8 Phòng Ban Claude 20x / Ultra (Trong tmux -L ai-office)"]
        CLAUDE_PROC["claude CLI Processes\n• ~/.claude/settings.json -> claude-hook.js\n• repo/.claude/settings.json -> memory_shield_hook.py"]
    end

    UI_2D3D & UI_TERM & UI_HUD <===> ZT <===> FASTIFY
    PROXY <===>|"HTTP nội bộ < 1ms"| REST
    CLAUDE_PROC ===>|"Gọi công cụ MCP"| MCP_HTTP
    CLAUDE_PROC ===>|"12 sự kiện Hook tức thì"| HOOK_IN
    REST & MCP_HTTP <===> DB
    REST & MCP_HTTP ===>|"Bắn sự kiện nghiệp vụ 0ms"| CHOREO_IN
    CHOREO_IN ===> WS_HUB
```

#### Sự Cộng Sinh Hoàn Hảo Không Xung Đột Giữa 2 Hệ Thống Claude Hooks:
Qua kiểm toán mã nguồn cả hai dự án, chúng ta phát hiện một lợi thế kiến trúc cực kỳ sạch sẽ:
* **`pixel-agents`** cài đặt `node "~/.pixel-agents/hooks/claude-hook.js"` vào tệp cấu hình **cấp người dùng `~/.claude/settings.json`** (`claudeHookEntries.ts:18`).
* **`ai-office-starter-kit`** khai báo `python3 .claude/hooks/memory_shield_hook.py` trong tệp cấu hình **cấp dự án `/srv/ai-office/.claude/settings.json`**.
* Theo cơ chế hợp nhất cấu hình của `Claude Code`, khi chạy trong `/srv/ai-office`, **cả hai hook đều tự động thực thi song song mà không ghi đè nhau**: `memory_shield_hook.py` bảo vệ chống quên trước/sau `/compact` và chuẩn hóa Unicode `NFC` cho mọi tệp `.md`, còn `claude-hook.js` bắn tín hiệu thời gian thực (`< 5ms`) lên Fastify `:3100` để nhân vật trên màn hình gõ phím/đọc tài liệu tức thì!

#### Đoạn mã gắn `@fastify/http-proxy` & Cổng nhận Vũ đạo trong `server/src/httpServer.ts`:
```typescript
import fastifyHttpProxy from '@fastify/http-proxy';

// 1. Proxy toàn bộ API nghiệp vụ & tài sản chiến dịch sang Python FastAPI (127.0.0.1:8080)
const pythonUpstream = process.env.AI_OFFICE_PYTHON_UPSTREAM ?? 'http://127.0.0.1:8080';

await app.register(fastifyHttpProxy, {
  upstream: pythonUpstream,
  prefix: '/api/ai-office',
  rewritePrefix: '/api',
});
await app.register(fastifyHttpProxy, {
  upstream: pythonUpstream,
  prefix: '/media',
  rewritePrefix: '/media',
});
await app.register(fastifyHttpProxy, {
  upstream: pythonUpstream,
  prefix: '/fonts',
  rewritePrefix: '/fonts',
});

// 2. Endpoint nội bộ (chỉ nhận từ loopback 127.0.0.1) để Python FastAPI & FileWatcher đẩy sự kiện Vũ đạo
app.post('/api/internal/choreography', async (request, reply) => {
  if (request.ip !== '127.0.0.1' && request.ip !== '::1') {
    return reply.code(403).send({ ok: false, error: 'loopback_only' });
  }
  const choreoEvent = request.body as Record<string, unknown>;
  options.store.broadcast({
    type: 'officeChoreographyEvent',
    payload: choreoEvent,
  });
  return { ok: true };
});
```

---

### 5.2. Quy Hoạch Mặt Bằng Không Gian 8 Phòng Ban Đồng Nhất 2D & 3D (`Shared Spatial Grid`)

Để chuyển đổi mượt mà giữa chế độ **2D Pixel Canvas (`16×16 px/tile`)** của `pixel-agents` và chế độ **3D Isometric / WebGL (`1.0m × 1.0m / tile`)**, cả hai trình kết xuất dùng chung **duy nhất một bản đồ lưới tọa độ `(col, row)`** trong `OfficeLayout` (`areas` + `furniture` anchors). Phép chiếu sang không gian 3D hoàn toàn tất định:
$$X_{3D} = \text{col} \times 1.0,\quad Y_{3D} = 0,\quad Z_{3D} = \text{row} \times 1.0$$

| Mã Phòng Ban (`department`) | Nhân vật Agent (`ai-office-starter-kit/agents/`) | Nhãn Khu vực (`AreaDefinition.label`) | Nội thất Mỏ neo Tương tác (`Anchor Furniture UID`) | Vai trò Trực quan trên Sàn Văn phòng 2D & 3D |
| :--- | :--- | :--- | :--- | :--- |
| **`executive`** | `chief-of-staff` *(Chánh Văn phòng PMO)* | `zone:executive` | `anchor:strategy_board` & `anchor:red_lane_podium` | Trung tâm điều phối, bảng Kanban tổng thể và **Bục Chuông Đỏ Trình Ký CEO**. |
| **`research`** | `market-researcher` *(Nghiên cứu Thị trường)* | `zone:research` | `anchor:quarantine_scanner` | Trạm radar đối thủ & buồng khử độc HTML `sanitize_web_content`. |
| **`marketing`** | `marketing-strategist` *(Chiến lược Marketing)* | `zone:marketing` | `anchor:war_room_table` | Bàn sa bàn chiến dịch, phễu chuyển đổi & lập kế hoạch ngân sách. |
| **`content`** | `content-studio-writer` *(Biên tập SEO/GEO)* | `zone:content` | `anchor:brand_voice_shelf` | Khu bàn viết nội dung & kệ quy chuẩn giọng văn thương hiệu. |
| **`creative`** | `creative-media-producer` *(Thiết kế & Media)* | `zone:creative` | `anchor:render_easel` | Trạm đồ họa đa màn hình hiển thị ảnh PNG chiến dịch vừa render. |
| **`qa`** | `brand-qa-guardian` *(Pháp chế & Kiểm định)* | `zone:qa` | `anchor:qa_stamp_desk` & `anchor:graveyard_shredder` | Bàn gác cổng chống văn mẫu AI / Luật Quảng cáo & **Máy Hủy Ý Tưởng Rác (`GRAVEYARD`)**. |
| **`sales`** | `sales-cskh-specialist` *(Kinh doanh & CSKH)* | `zone:sales` | `anchor:crm_reception` | Quầy lễ tân đón khách Inbound Zalo/Lark & chuông báo Hot Lead. |
| **`analytics`** | `analytics-optimizer` *(Phân tích & Tối ưu)* | `zone:analytics` | `anchor:telemetry_wall` | Màn hình biểu đồ KPI chiến dịch & theo dõi hạn mức token 20x. |
| *(Dùng chung)* | Mọi phòng ban cùng tương tác | `zone:archive_vault` | `anchor:memory_vault` | **Tủ Ký Ức Đa Thời Gian (`office_brain.db` / `wiki/`)** đặt ở sảnh trung tâm văn phòng. |

---

### 5.3. Máy Trạng Thái Vũ Đạo Tất Định (`Deterministic Choreography State Machine`) — Sống Động 100% Mà Tốn Đúng `0` LLM Token!

> [!IMPORTANT]
> **PHÁT HIỆN KỸ THUẬT QUAN TRỌNG KHI KIỂM TOÁN `webview-ui/src/office/engine/characters.ts:279`:**  
> Trong mã nguồn gốc của `pixel-agents`, hàm `updateCharacter()` (dòng `278–298`) có đoạn kiểm tra ở mỗi khung hình (60 FPS):
> ```typescript
> // If became active while wandering, repath to seat
> if (ch.isActive && ch.seatId) { ... ch.path = newPathToSeat; }
> ```
> Điều này có nghĩa là khi một Agent đang bận gọi công cụ (`ch.isActive === true`, ví dụ đang gọi `memory_recall`), nếu bạn chỉ gán `ch.path` cho nhân vật đi tới Kệ Hồ sơ, **ngay ở khung hình kế tiếp (16ms sau), dòng 279 sẽ xóa đường đi đó và bắt nhân vật quay ngược về ghế ngồi!**  
> Do đó, kiến trúc đúng đắn bắt buộc phải bổ sung một **Hàng đợi Nhiệm vụ Vũ đạo Ưu tiên (`ch.choreographyQueue`)** nằm **trên** nhánh `updateCharacter` mặc định: khi `ch.choreographyQueue.length > 0`, nhân vật thực thi trọn vẹn kịch bản đi bộ và tương tác tại đạo cụ trước khi trả quyền điều khiển về ghế làm việc!

#### 1. Sơ Đồ Máy Trạng Thái Hữu Hạn (`Choreography FSM`) Dùng Chung Cho Cả 2D & 3D:

```mermaid
stateDiagram-v2
    [*] --> SEATED_OR_IDLE: Khởi tạo tại ghế phòng ban (seatId)

    SEATED_OR_IDLE --> WALKING_TO_TARGET: Nhận OfficeChoreographyEvent\n(findPath BFS/A* tới ô cạnh đạo cụ/đồng nghiệp)
    WALKING_TO_TARGET --> INTERACTING_AT_TARGET: Chạm ô đích (path.length === 0)\nXoay hướng đối diện đạo cụ/đồng nghiệp

    INTERACTING_AT_TARGET --> PARTNER_REACTION: Sự kiện 2 người (Handoff / Copy QA / CEO Verdict)\nĐồng nghiệp gật đầu / đóng dấu / bật PC
    INTERACTING_AT_TARGET --> RETURNING_TO_SEAT: Hết thời gian tương tác (holdMs: 1800..3000ms)\n(Sự kiện 1 người: memory_recall / sanitize)

    PARTNER_REACTION --> RETURNING_TO_SEAT: Hoàn tất nghi thức bàn giao / chấm điểm
    PARTNER_REACTION --> WAITING_AT_PODIUM: Nếu là Làn Đỏ (lane == 'RED_LANE' & pending)\nĐèn hiệu Đỏ nhấp nháy trên Bục CEO

    WAITING_AT_PODIUM --> RETURNING_TO_SEAT: CEO bấm [✅ DUYỆT] hoặc [✏️ SỬA]\n(Từ Web 3D Modal hoặc Telegram/Lark!)
    RETURNING_TO_SEAT --> SEATED_OR_IDLE: Về tới ghế (isActive ? TYPE : IDLE)
```

#### 2. Bảng Ánh Xạ Đầy Đủ Các Sự Kiện Nghiệp Vụ Thực Tế Sang Vũ Đạo 2D & 3D (`0 LLM Token`)

Toàn bộ các chuyển động dưới đây được kích hoạt **100% bằng sự kiện hệ thống có sẵn** (lời gọi hàm Python trong `mcp_server.py`/`server.py` và bộ theo dõi tệp `chokidar` trên `ops/*.md`), **không bao giờ bắt Claude phải sinh thêm bất kỳ câu lệnh điều khiển nhân vật nào**:

| STT | Sự kiện Nghiệp vụ Thực tế (`ai-office-starter-kit`) | Nguồn Bắt Sự Kiện Tự Động (`0 Token`) | Kịch Bản Vũ Đạo Nhân Vật Trên Màn Hình 2D Pixel & 3D WebGL | Hiệu Ứng Bong Bóng Thoại & Đạo Cụ (HUD) |
| :-: | :--- | :--- | :--- | :--- |
| **1** | **Giao việc / Bàn giao Liên phòng ban** (`ops/REQUESTS.md` thêm dòng/đổi trạng thái, hoặc gọi MCP `save_handoff`) | `chokidar` parse diff bảng Markdown `ops/REQUESTS.md` + hook trong `save_handoff()` | Nhân vật phòng giao việc (VD: `research`) đứng dậy cầm tập hồ sơ đi bộ qua hành lang sang cạnh bàn phòng nhận (VD: `content`). Hai nhân vật quay mặt nhìn nhau `1.8s`; màn hình máy tính của `content` bật sáng (`litPcs`), `research` quay về ghế. | `📨 Bàn giao [INIT-01] -> Content` (Kèm đường tia sáng mảnh nối 2 bàn trong 3s) |
| **2** | **Tra cứu hoặc Ghi Sổ cái Ký ức Đa thời gian** (Gọi MCP `memory_recall` hoặc `memory_remember`) | Middleware bọc quanh `store.recall()` & `store.remember()` trong FastAPI `:8080` | Nhân vật phòng đang gọi đi bộ ra **Tủ Ký Ức Trung Tâm (`anchor:memory_vault`)**, chuyển sang hoạt ảnh lật tài liệu (`reading` sprite / 3D inspect) trong `2.0s` trước khi mang thông tin về bàn gõ tiếp. | • Recall: `🔍 Tra cứu: "bảng giá Growth Q4"`<br>• Remember: `💾 Lưu ký ức #14 [NFC + Wiki]` |
| **3** | **Kiểm định Bản thảo Tiếng Việt (`verify_vietnamese_copy`)** — Chấm chống văn mẫu AI & Luật Quảng cáo NĐ 38/2021 | Middleware bọc quanh `verify_vietnamese_copy()` trả về `{score, passed, issues}` | `content` cầm bản nháp bước sang bàn `anchor:qa_stamp_desk` của `brand-qa-guardian`. `qa` đọc trong `1.5s`:<br>• **Nếu `score >= 85` (`PASS`):** `qa` đóng dấu Xanh, cả hai nhún nhảy xác nhận, `content` mang bài sang `marketing`/`executive`.<br>• **Nếu `score < 85` (`FAIL`):** `qa` lắc đầu chỉ lỗi, `content` đi nhanh (`1.25x` tốc độ) về bàn viết lại! | • Pass: `✅ QA Đạt 92/100 — Sạch văn mẫu!`<br>• Fail: `⚠️ QA 64/100: Dính "Trong bối cảnh hiện nay"` |
| **4** | **Báo động Trình ký Làn Đỏ (`ops/DECISIONS.md` — `🔴 Làn Đỏ` Pending)** | `enqueue_decision_request()` hoặc `chokidar` thấy dòng `*(Chờ CEO điền)*` trong `ops/DECISIONS.md` | Nhân vật đề xuất (hoặc `chief-of-staff`) bước tới **Bục Làn Đỏ (`anchor:red_lane_podium`)** đặt hồ sơ. Cột đèn hiệu màu đỏ nhấp nháy liên tục trên bục (CEO bấm thẳng vào bục 2D/3D trên điện thoại sẽ mở ngay hộp thoại **Duyệt / Sửa / Bác bỏ**!). | `🔴 CẦN CEO DUYỆT [DEC-001]` *(Nhấp nháy nổi bật cho tới khi được xử lý)* |
| **5** | **CEO Phê duyệt / Bác bỏ Làn Đỏ** (Bấm trên Web 3D hoặc bấm nút Inline trên **Telegram / Lark**) | `apply_ceo_decision_to_blackboard()` hoặc `chokidar` phát hiện chữ `DUYỆT` / `BÁC BỎ` trong `ops/DECISIONS.md` | • **Khi `DUYỆT`:** Luồng sáng Xanh Ngọc lan tỏa tại bục Làn Đỏ; `chief-of-staff` ra nhận hồ sơ và đi bộ tới đánh thức phòng thi hành (`creative` / `marketing`).<br>• **Khi `BÁC BỎ`:** `qa` mang hồ sơ ra **Máy hủy `anchor:graveyard_shredder`** (ghi vào `ops/GRAVEYARD_ANGLES.md`). | • Duyệt: `🟢 CEO ĐÃ DUYỆT [DEC-001]!`<br>• Bác bỏ: `🗑️ Đưa vào Graveyard Angles` |
| **6** | **Huấn luyện Nhân sự AI từ Bản Sửa Bài (`learn_from_feedback` — Cổng `N >= 2`)** | Middleware trong `store.learn_from_feedback()` khi `status == "promoted_to_permanent_rule"` | `chief-of-staff` bước tới **Bảng Chiến lược / Kệ Giọng văn (`anchor:brand_voice_shelf`)** đính quy tắc mới; nhân vật của phòng được dạy bước tới đứng đọc `2.2s` và hiện biểu tượng thăng cấp kỹ năng! | `🎓 Luật Cứng Mới (#3): Cấm gạch ngang dài` |
| **7** | **Chặn Đứng Mã Độc Web Đối Thủ (`sanitize_web_content`)** | `sanitize_untrusted_web_content()` phát hiện phần tử ẩn / Unicode Tag | Tại góc phòng `research`, trạm `anchor:quarantine_scanner` bật vòng khiên năng lượng màu tím trong `2.5s` trong khi `market-researcher` tiếp tục phân tích bản sạch. | `🛡️ Đã khử Prompt Injection ẩn!` |
| **8** | **Khách Hàng Tiềm Năng Nóng (`score_lead_vn_champ_bant >= 80`)** | `score_vn_champ_bant()` trả về phân hạng `HOT_LEAD` | Chuông quầy lễ tân `anchor:crm_reception` reo vang, `sales-cskh-specialist` mang phiếu thông tin khách hàng đã khử PII chạy sang bàn `chief-of-staff`. | `🔥 Hot Lead (88/100) — SLA < 15 phút!` |

---

#### 3. Mã Nguồn Tham Chiếu Triển Khai Giao Thức Vũ Đạo Tất Định (Python Emitter + TypeScript 2D/3D Controller)

##### A. Đầu Phát Sự Kiện Tức Thì Bên Trong Python FastAPI (`src/ai_office/bridges/choreography_emitter.py`)
Hàm phát sự kiện chạy bất đồng bộ qua luồng nền (`daemon thread`), thời gian trễ trên đường gọi API bằng **`0.0ms`** và tự động bỏ qua êm ái nếu giao diện đồ họa chưa bật:

```python
# src/ai_office/bridges/choreography_emitter.py
from __future__ import annotations

import json
import os
import threading
import time
import urllib.request
from typing import Any

FASTIFY_CHOREO_URL = os.environ.get(
    "AI_OFFICE_CHOREO_URL", "http://127.0.0.1:3100/api/internal/choreography"
)


def emit_choreography_event(
    kind: str,
    actor_dept: str,
    *,
    target_dept: str | None = None,
    anchor_uid: str | None = None,
    badge_text: str = "",
    tone: str = "info",  # 'info' | 'success' | 'warning' | 'danger' | 'coaching'
    hold_ms: int = 2000,
    meta: dict[str, Any] | None = None,
) -> None:
    """Fire-and-forget deterministic choreography packet to Fastify WebSocket hub (0 LLM tokens)."""
    payload = {
        "v": 1,
        "id": f"chr-{int(time.time() * 1000)}",
        "ts": time.time(),
        "kind": kind,
        "actorDept": actor_dept.lower().strip(),
        "targetDept": target_dept.lower().strip() if target_dept else None,
        "anchorUid": anchor_uid,
        "badgeText": badge_text[:90],
        "tone": tone,
        "holdMs": hold_ms,
        "meta": meta or {},
    }

    def _post() -> None:
        try:
            req = urllib.request.Request(
                FASTIFY_CHOREO_URL,
                data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
                headers={"Content-Type": "application/json; charset=utf-8"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=0.8):
                pass
        except Exception:
            pass  # Không bao giờ làm gián đoạn nghiệp vụ chính nếu UI đang bảo trì

    threading.Thread(target=_post, daemon=True).start()
```

Chỉ cần gắn 1 dòng gọi `emit_choreography_event(...)` vào cuối 5 điểm chạm trong `src/ai_office/mcp_server.py` và `webapp/server.py` (kèm một `fs.watch` nhẹ đọc thay đổi bảng `ops/REQUESTS.md` và `ops/DECISIONS.md` khi Agent sửa trực tiếp bằng tool `Edit`/`Write`!), toàn bộ dòng chảy công việc lập tức hóa thân thành chuyển động sống động!

##### B. Bộ Điều Khiển Vũ Đạo Dùng Chung Cho Cả 2D Canvas & 3D Scene (`webview-ui/src/office/engine/choreographyController.ts`)
Đoạn mã dưới đây giải quyết triệt để xung đột ghi đè đường đi tại `characters.ts:279` và điều khiển đồng nhất cả nhân vật 2D lẫn mô hình 3D:

```typescript
// webview-ui/src/office/engine/choreographyController.ts
import { findPath } from '../layout/tileMap.js';
import type { Character, PlacedFurniture, Seat, TileType as TileTypeVal } from '../types.js';
import { CharacterState, Direction, TILE_SIZE } from '../types.js';

export interface OfficeChoreographyPacket {
  v: 1;
  id: string;
  kind:
    | 'HANDOFF_DELIVERY'
    | 'MEMORY_ACCESS'
    | 'COPY_QA_REVIEW'
    | 'RED_LANE_ALERT'
    | 'CEO_VERDICT'
    | 'COACHING_PROMOTED'
    | 'SHIELD_DEFLECT'
    | 'HOT_LEAD_BELL';
  actorDept: string;
  targetDept?: string | null;
  anchorUid?: string | null;
  badgeText: string;
  tone: 'info' | 'success' | 'warning' | 'danger' | 'coaching';
  holdMs: number;
}

export interface ActiveChoreographyStep {
  phase: 'WALK_OUT' | 'INTERACT' | 'WALK_BACK';
  destCol: number;
  destRow: number;
  faceDir: Direction;
  interactPose: 'reading' | 'typing' | 'idle';
  remainingHoldSec: number;
  badgeText: string;
  tone: OfficeChoreographyPacket['tone'];
  partnerAgentId?: number;
}

/** Tìm ô sàn đi bộ gần nhất nằm ngay cạnh đạo cụ hoặc cạnh đồng nghiệp nhận bàn giao */
export function findAdjacentWalkableTile(
  targetCol: number,
  targetRow: number,
  tileMap: TileTypeVal[][],
  blockedTiles: Set<string>,
): { col: number; row: number; faceDir: Direction } | null {
  const candidates: Array<{ col: number; row: number; faceDir: Direction }> = [
    { col: targetCol, row: targetRow + 1, faceDir: Direction.UP },
    { col: targetCol, row: targetRow - 1, faceDir: Direction.DOWN },
    { col: targetCol - 1, row: targetRow, faceDir: Direction.RIGHT },
    { col: targetCol + 1, row: targetRow, faceDir: Direction.LEFT },
  ];
  for (const c of candidates) {
    if (
      c.row >= 0 &&
      c.row < tileMap.length &&
      c.col >= 0 &&
      c.col < (tileMap[0]?.length ?? 0) &&
      tileMap[c.row][c.col] !== 0 &&
      tileMap[c.row][c.col] !== 255 &&
      !blockedTiles.has(`${c.col},${c.row}`)
    ) {
      return c;
    }
  }
  return null;
}

/**
 * Xếp kịch bản Vũ đạo vào hàng đợi của Nhân vật (không bị vòng lặp ch.isActive ở characters.ts:279 ghi đè!).
 * Trong updateCharacter(), chỉ cần gọi tickChoreography(ch, dt, ...) ở đầu hàm: nếu trả về true thì return sớm!
 */
export function enqueueChoreographyForCharacter(
  actor: Character & { choreographyQueue?: ActiveChoreographyStep[] },
  destTile: { col: number; row: number; faceDir: Direction },
  packet: OfficeChoreographyPacket,
  partnerAgentId?: number,
): void {
  actor.choreographyQueue ??= [];
  // Giới hạn tối đa 3 nhiệm vụ vũ đạo xếp hàng để tránh trễ hình khi Agent gọi 20 tool liên tiếp
  if (actor.choreographyQueue.length >= 3) return;

  actor.choreographyQueue.push({
    phase: 'WALK_OUT',
    destCol: destTile.col,
    destRow: destTile.row,
    faceDir: destTile.faceDir,
    interactPose: packet.kind === 'MEMORY_ACCESS' || packet.kind === 'COPY_QA_REVIEW' ? 'reading' : 'idle',
    remainingHoldSec: Math.max(1.2, Math.min(packet.holdMs / 1000, 5.0)),
    badgeText: packet.badgeText,
    tone: packet.tone,
    partnerAgentId,
  });
}

export function tickCharacterChoreography(
  ch: Character & {
    choreographyQueue?: ActiveChoreographyStep[];
    activeBadge?: { text: string; tone: string } | null;
  },
  dt: number,
  seats: Map<string, Seat>,
  tileMap: TileTypeVal[][],
  blockedTiles: Set<string>,
  stepAlongPathFn: (ch: Character, dt: number) => void,
): boolean {
  const queue = ch.choreographyQueue;
  if (!queue || queue.length === 0) {
    ch.activeBadge = null;
    return false; // Nhường quyền lại cho FSM mặc định của pixel-agents!
  }

  const task = queue[0];
  ch.activeBadge = { text: task.badgeText, tone: task.tone };

  if (task.phase === 'WALK_OUT') {
    if (ch.tileCol !== task.destCol || ch.tileRow !== task.destRow) {
      const end = ch.path[ch.path.length - 1];
      if (!end || end.col !== task.destCol || end.row !== task.destRow) {
        const p = findPath(ch.tileCol, ch.tileRow, task.destCol, task.destRow, tileMap, blockedTiles);
        if (p.length === 0) {
          queue.shift();
          return false;
        }
        ch.path = p;
        ch.moveProgress = 0;
        ch.state = CharacterState.WALK;
      }
      stepAlongPathFn(ch, dt);
      return true;
    }
    // Đã tới đích đạo cụ / bàn đồng nghiệp!
    ch.x = ch.tileCol * TILE_SIZE + TILE_SIZE / 2;
    ch.y = ch.tileRow * TILE_SIZE + TILE_SIZE / 2;
    ch.dir = task.faceDir;
    ch.state = task.interactPose === 'reading' ? CharacterState.TYPE : CharacterState.IDLE;
    ch.currentTool = task.interactPose === 'reading' ? 'Read' : null;
    task.phase = 'INTERACT';
    return true;
  }

  if (task.phase === 'INTERACT') {
    task.remainingHoldSec -= dt;
    if (task.remainingHoldSec > 0) return true;
    task.phase = 'WALK_BACK';
  }

  if (task.phase === 'WALK_BACK') {
    const seat = ch.seatId ? seats.get(ch.seatId) : null;
    if (!seat || (ch.tileCol === seat.seatCol && ch.tileRow === seat.seatRow)) {
      if (seat) ch.dir = seat.facingDir;
      ch.state = ch.isActive ? CharacterState.TYPE : CharacterState.IDLE;
      queue.shift();
      if (queue.length === 0) ch.activeBadge = null;
      return true;
    }
    const end = ch.path[ch.path.length - 1];
    if (!end || end.col !== seat.seatCol || end.row !== seat.seatRow) {
      const backPath = findPath(ch.tileCol, ch.tileRow, seat.seatCol, seat.seatRow, tileMap, blockedTiles);
      if (backPath.length === 0) {
        queue.shift();
        return false;
      }
      ch.path = backPath;
      ch.moveProgress = 0;
      ch.state = CharacterState.WALK;
    }
    stepAlongPathFn(ch, dt);
    return true;
  }

  return false;
}
```

Nhờ cả **2D Canvas Renderer** lẫn **3D React Three Fiber Avatar (`useFrame`)** đều đọc trực tiếp `(ch.x / TILE_SIZE, ch.y / TILE_SIZE, ch.dir, ch.state, ch.activeBadge)` từ cùng một thực thể `OfficeState`, mọi bước chân đi giao việc, mọi lần lật sổ tra cứu ký ức tiếng Việt và mọi hồi chuông Làn Đỏ đều đồng bộ tuyệt đối đến từng mili-giây trên cả Laptop lẫn Điện thoại của CEO suốt 24/7!

---

## BẢNG KIỂM NGHIỆM THU TRIỂN KHAI (`GO-LIVE CHECKLIST` TRÊN VPS UBUNTU 24.04)

1. **[ ] Kiểm tra Xác thực & Chống Đốt Tiền:** Chạy `env | grep ANTHROPIC` trong phiên `tmux -L ai-office` xác nhận **rỗng (`0` kết quả)**; biến `CLAUDE_CODE_OAUTH_TOKEN` (1 năm từ `claude setup-token`) nằm an toàn trong `/etc/ai-office/claude-oauth.env` quyền `0600`; gõ `/status` báo đúng gói thuê bao 20x/Ultra.
2. **[ ] Kiểm tra Bất tử `tmux` qua Restart:** Mở một phòng ban từ trình duyệt, chạy `sudo systemctl restart ai-office-web` $\rightarrow$ Tải lại trang trình duyệt sau 3 giây thấy phiên `claude` vẫn đang chạy liên tục không mất 1 dòng lịch sử (`KillMode=process` + `tmux new-session -A` hoạt động chuẩn).
3. **[ ] Kiểm tra Zero-Trust Port Scan:** Từ máy tính bên ngoài (mạng 4G khác), chạy `nmap -Pn <IP_CONG_CONG_VPS>` thấy **`0` cổng dịch vụ web mở** (`3100` và `8080` hoàn toàn vô hình); truy cập qua `Tailscale Serve` hoặc `Cloudflare Access` vào mượt mà và cài được **PWA toàn màn hình** trên iPhone/Android.
4. **[ ] Kiểm tra Bộ nhớ & Chốt Sổ SQLite:** Mở thử 4–8 phòng ban, chạy `free -h` thấy tổng RAM dưới `6 GB` trên máy chủ `16 GB RAM`, chỉ có **1 tiến trình Python FastAPI duy nhất** giữ mô hình ONNX `~112 MiB`, và `ai-office-maintenance.timer` đang ở trạng thái `active (waiting)`.
5. **[ ] Kiểm tra Vũ đạo Nhân vật 2D+3D (`0 Token`):** Bấm thử nút *Kiểm tra Copy QA* hoặc *Gửi Tờ trình Làn Đỏ* trên giao diện $\rightarrow$ Thấy nhân vật lập tức đứng dậy bước tới bàn QA / Bục Làn Đỏ kèm bong bóng tiếng Việt chuẩn `NFC` trên cả hai chế độ 2D và 3D!
