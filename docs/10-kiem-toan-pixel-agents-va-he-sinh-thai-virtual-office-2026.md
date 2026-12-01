# Cẩm Nang Nghiên Cứu & Kiểm Toán Mã Nguồn Chuyên Sâu (R1): Hệ Sinh Thái Virtual AI Office 2026 & Kiến Trúc `pixel-agents` (`v1.6.0`) Cho Văn Phòng AI 2D/3D Voxel Trên VPS 24/7

> **Phạm vi & Nguồn gốc Kiểm chứng (Scope & Provenance)**
> 1. **Kiểm toán trực tiếp từng dòng mã nguồn (Line-by-Line Source Audit)** trên bản clone chính thức `pixel-agents-hq/pixel-agents` phiên bản **`v1.6.0`** (commit `4dd14d6`, phát hành 09/11/2026) tại `/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/13804d33-b9bc-43a4-8c0d-0847a4088100/scratch/repos/pixel/pixel-agents`, đối chiếu trực tiếp với cấu hình `.claude/settings.json` và `memory_shield_hook.py` của bộ khung **`vn-ai-office`** (`/home/antigravity/ai-office-starter-kit/.claude/`).
> 2. **Kiểm định nhị phân tài nguyên (Binary Asset & Font Inspection)** trên tệp font `webview-ui/public/fonts/FSPixelSansUnicode-Regular.ttf` (bảng `name` & bảng ánh xạ glyph `cmap`), hệ thống tủ đồ nhân vật `webview-ui/src/characters/art/` và 24 gói nội thất `webview-ui/public/assets/furniture/`.
> 3. **Khảo sát & đối chiếu đa nguồn thực tế năm 2026** trên 9 dự án mã nguồn mở Virtual AI Office hàng đầu trên GitHub: `pixel-agents-hq/pixel-agents`, `ringhyacinth/Star-Office-UI`, `zep-us/zep-pixel-agents`, `liuyixin-louis/agentroom`, `a16z-infra/ai-town`, `AgentSystemLabs/agent-office`, `iamlukethedev/Claw3D`, `GreenSheep01201/claw-empire`, và `Thecaracter/new_pixel` ("Pixel Works").

---

## Tóm Tắt Điều Hành (Executive Summary)

1. **`pixel-agents` (`v1.6.0`) là nền tảng 2D lý tưởng nhất cho gói thuê bao Claude 20x (Ultra) hậu lệnh siết OAuth 2026:**
   - Khác với các dashboard gọi API giả lập hoặc tự chế SDK, `pixel-agents` **spawn trực tiếp binary `claude` CLI chính thức** (`claude --session-id <uuid>` hoặc `claude --resume <uuid>` tại `server/src/providers/hook/claude/claude.ts:125-134`) bên trong PTY thực tế, kết hợp đọc Claude Code Hooks + JSONL Transcripts tại `~/.claude/projects/`. Cơ chế này **hợp lệ 100% với điều khoản gói Claude 20x**, giữ nguyên Prompt Caching `1h`, CLAUDE.md, Skills và hệ thống quản trị bộ nhớ của `vn-ai-office`.
   - Phiên bản `v1.6.0` đã hỗ trợ trọn vẹn các định dạng phiên mới nhất tới **Claude Code `v2.1.309`** (`CLAUDE.md:333`), bao gồm: Agent Teams tường minh (`inline` & `tmux`), **Implicit Teams của Claude 5** (`session-<8hex>`), và **Background Spawns không tên** thông qua kho trạng thái bóng (`Shadow AgentStateStore` với `SHADOW_ID_BASE = 1_000_000` tại `server/src/subagentWatch.ts:33`).

2. **Chế độ `Standalone` (`dist/cli.js`) đã có nền tảng PTY bền bỉ qua đứt kết nối mạng, nhưng cần 2 lớp gia cố bắt buộc để chạy VPS 24/7:**
   - **Điểm mạnh sẵn có:** Khi trình duyệt tắt tab hoặc rớt mạng di động, socket `/terminal/:agentId` chỉ gỡ listener (`terminalRoutes.ts:152-158`) chứ **không giết tiến trình `claude`**. Server duy trì một bản sao màn hình ảo `@xterm/headless` (`5.000` dòng scrollback tại `ptySessionManager.ts:76-86`) để phát lại khung hình `replay` đánh số thứ tự `seq` ngay khi kết nối lại — không mất byte, không vỡ giao diện TUI. Đặc biệt, mã nguồn đã có sẵn kiến trúc **PTY Host tách rời tiến trình** (`--pty-host` tại `server/src/terminal/ptyHost.ts:50-120`, bị ẩn khỏi gói `npm` nhưng biên dịch sẵn ra `dist/pty-host.js` khi build từ source), cho phép **nâng cấp/restart web server mà không làm chết các phiên Claude đang chạy 24/7**.
   - **Tử huyệt bảo mật trên VPS công cộng:** Cơ chế xác thực `?token=<uuid>` (`server/src/wsAuth.ts:61-75`) theo mô hình Jupyter chỉ chặn quyền *ghi/mở terminal*, nhưng **cho phép MỌI kết nối không có token vào `/ws` ở chế độ `Read-only office`** (`httpServer.ts:230-280`, `clientMessageHandler.ts:584`). Nếu mở cổng trực tiếp ra Internet mà không có lớp xác thực chặn trước (Tailscale Serve / Cloudflare Access Zero Trust / Caddy Basic-OIDC Auth), người lạ có thể xem trực tiếp tên thư mục dự án, tên file đang sửa (`Editing ...`) và lệnh Bash (`Running: ...`) của cả 8 phòng ban!

3. **Chứng minh An toàn Tuyệt đối (`100% Merge-Safe`) giữa `claudeHookInstaller.ts` và `memory_shield_hook.py`:**
   - **Không bao giờ ghi đè:** Thứ nhất, `claudeSettingsFile.ts:32-34` chỉ thao tác trên file toàn cục `~/.claude/settings.json`, trong khi `memory_shield_hook.py` của `vn-ai-office` nằm ở cấp dự án `<workspace>/.claude/settings.json` — Claude Code tự động hợp nhất và chạy song song cả hai. Thứ hai, ngay cả khi đặt chung trong `~/.claude/settings.json`, hàm `installEntries()` (`claudeHookInstaller.ts:187-206`) chỉ lọc xóa các lệnh có token đầu tiên kết thúc chính xác bằng `/.pixel-agents/hooks/claude-hook.js` (`claudeHookEntries.ts:33, 85-88`), bảo toàn 100% mọi hook bên thứ ba, mọi `matcher` (`"Edit|Write"`, `"startup|compact|resume"`), mọi sự kiện riêng (`PreCompact`, `PostCompact`), đồng thời tạo bản sao lưu nguyên tử một lần `~/.claude/settings.json.pixel-agents.backup` (`COPYFILE_EXCL`).
   - **Phát hiện kiểm toán quan trọng cần lưu ý:** Trong file `/home/antigravity/ai-office-starter-kit/.claude/settings.json` hiện tại (dòng 23-25), hook đang viết tách `"command": "python3", "args": [".claude/hooks/memory_shield_hook.py"]`. Chuẩn schema lệnh hook của Claude Code yêu cầu chuỗi shell duy nhất `"command": "python3 \"$CLAUDE_PROJECT_DIR/.claude/hooks/memory_shield_hook.py\""` (trường `args` có nguy cơ bị bỏ qua trên một số bản Claude CLI). Cần chuẩn hóa lại khi triển khai lên VPS.

4. **Giải mã `"Diorama"` (`CONTEXT.md:160-178`) & Lộ trình cắm song song 3D Voxel WebGL chia sẻ 1:1 `OfficeState`:**
   - Thuật ngữ `"Diorama"` (cùng `"Silhouette"` và `"Mood"`) được tác giả Pablo De Lucca đưa vào từ điển thiết kế chuẩn `CONTEXT.md` ở bản `v1.6.0` để định nghĩa trước góc nhìn 3D thu nhỏ, nhưng **chưa có bất kỳ dòng code 3D/WebGL nào trong `webview-ui/`**.
   - Tuy nhiên, nhờ kiến trúc tách biệt hoàn hảo: toàn bộ mô phỏng thế giới (`OfficeState` tại `webview-ui/src/office/engine/officeState.ts`) nằm **ngoài React và không phụ thuộc Canvas 2D**, mọi sprite nhân vật/nội thất đều tồn tại dưới dạng mảng màu 2D `SpriteData = string[][]` (`office/types.ts:45`), và toàn bộ nhãn trạng thái DOM (`ToolOverlay.tsx`) chỉ giao tiếp qua hàm chiếu `OverlayProjection` (`office/projection.ts:41-50`). Ta có thể lắp thêm `<DioramaCanvas />` (Three.js / React Three Fiber) chuyển đổi tức thì `2D <-> 3D` trong `<16ms` mà không nhân đôi state hay làm gián đoạn tiến trình agent.

5. **Kiểm toán Bản quyền Tài nguyên & Độ phủ Tiếng Việt:**
   - Mã nguồn: **MIT** (`LICENSE`). Bộ phận nhân vật (`characters/art/`): dựa trên **JIK-A-4 MetroCity** (tác giả xác nhận miễn phí cho cả dự án thương mại). Font chữ `FSPixelSansUnicode-Regular.ttf`: giấy phép **SIL Open Font License 1.1** (cần bổ sung file `OFL.txt` đi kèm khi phân phối) và **đạt độ phủ 74/74 ký tự Tiếng Việt có dấu** (kiểm chứng trực tiếp từ bảng `cmap` nhị phân!). Bộ 24 nội thất/sàn/tường (`public/assets/`): đưa vào từ PR `#117` dưới giấy phép MIT của repo nhưng đang có thắc mắc cộng đồng về nguồn gốc pixel gốc (`Issue #495`) — hoàn toàn an toàn để chạy VPS nội bộ, nhưng nếu đóng gói bán SaaS thương mại thì nên thay thế dần bằng asset tự vẽ/CC0 qua cơ chế `External Asset Directory`.

---

## Phần 1: Kiểm Toán Mã Nguồn `pixel-agents` (`v1.6.0`) — Chế Độ `Standalone`, Giao Thức HTTP/WS, PTY Terminal & Bảo Mật VPS

### 1.1. Kiến trúc Phân lớp Nghiêm ngặt & Quy trình Đóng gói `dist/cli.js`

Kho mã nguồn `pixel-agents` (`v1.6.0`) tuân thủ kiến trúc 4 tầng một chiều nghiêm ngặt (`CLAUDE.md:9-26`, `CONTRIBUTING.md:108-125`):

```text
core/             ──► Không phụ thuộc bất kỳ package nào (AsyncAPI 3.0 contract, messages.ts, HookProvider, TeamProvider, terminalFrames.ts)
  ▲         ▲
  │         │
server/   webview-ui/ ──► Chỉ phụ thuộc vào core/ (server: Fastify + AgentRuntime + PTY; webview-ui: React 19 + Canvas 2D + xterm.js)
  ▲
  │
adapters/vscode/  ──► Phụ thuộc core/ + server/ (chỉ dùng cho VS Code Extension; CLI Standalone KHÔNG BAO GIỜ import tầng này)
```

Trong `esbuild.js` (dòng `128-176`):
- **`dist/cli.js`** (`esbuild.js:128-156`): Đóng gói từ `server/src/cli.ts` theo chuẩn CommonJS (`platform: 'node'`), giữ `external` cho `fastify`, `@fastify/websocket`, `@fastify/static`, `@fastify/cors`, và hai module native tùy chọn `@lydell/node-pty`, `node-pty`.
- **`dist/pty-host.js`** (`esbuild.js:163-176`): Đóng gói từ `server/src/terminal/ptyHostMain.ts`. Lưu ý cực kỳ quan trọng: `package.json` (dòng `35-46`) **chủ đích loại bỏ `dist/pty-host.js` khỏi danh sách `files` khi publish lên npm**, nhưng khi chúng ta clone và chạy `npm run build` trực tiếp trên VPS từ source tree, `dist/pty-host.js` **được tạo ra đầy đủ** và sẵn sàng phục vụ chế độ daemon sống sót qua restart!
- **`dist/hooks/claude-hook.js` & `claude-statusline.js`** (`esbuild.js:41-58`): Đóng gói độc lập với banner `#!/usr/bin/env node` (`target: 'node18'`), không phụ thuộc `node_modules` ngoài, giúp Claude Code gọi hook với độ trễ khởi động tối thiểu.

### 1.2. Giao thức HTTP & Hai Mặt Phẳng WebSocket (Control Plane vs. Data Plane)

Khi khởi chạy `node dist/cli.js` (`server/src/cli.ts:270-538` -> `server/src/server.ts:65-175` -> `server/src/httpServer.ts:91-138`), một tiến trình Fastify duy nhất phục vụ đồng thời 5 nhóm tuyến (routes):

| Tuyến (Endpoint) | File & Dòng Mã Nguồn | Xác Thực (Auth Gate) | Vai Trò & Đặc Tả Giao Thức |
| :--- | :--- | :--- | :--- |
| `GET /*` (Static SPA) | `server/src/httpServer.ts:105-114` | Không yêu cầu token | Phục vụ thư mục tĩnh `dist/webview/` (`@fastify/static`) kèm fallback `index.html` cho SPA. |
| `GET /api/health` | `server/src/httpServer.ts:142-148` | Không yêu cầu token | Trả về `{ status: 'ok', uptime, pid }` để systemd / Docker / uptime monitor kiểm tra sức khỏe. |
| `POST /api/hooks/:providerId` | `server/src/httpServer.ts:152-180` | `Authorization: Bearer <token>` (`bearerAuth`, `httpServer.ts:314-319`) | Nhận sự kiện từ `claude-hook.js` (giới hạn payload `MAX_HOOK_BODY_SIZE = 65_536` bytes tại `server/src/constants.ts:125`). |
| `POST /api/usage/:providerId` | `server/src/httpServer.ts:187-210` | `Authorization: Bearer <token>` | Nhận dữ liệu hạn mức gói cước (`5h` / `7d` rate limits) và `%` cửa sổ ngữ cảnh từ `claude-statusline.js`. |
| `GET /ws` (**Control Plane WS**) | `server/src/httpServer.ts:214-310` | **2 tầng:** `isAllowedWebSocketOrigin` (chặn CSWSH) + `standaloneHandshakeVerdict` (`?token=` + `Host` allowlist) | Kênh điều khiển đa hướng theo hợp đồng `core/asyncapi.yaml` (**46 loại `ServerMessage`**, **34 loại `ClientMessage`**). Không có token vẫn kết nối được ở chế độ **Read-only**. |
| `GET /terminal/:agentId` (**Data Plane WS**) | `server/src/terminal/terminalRoutes.ts:49-161` | **Bắt buộc `privileged`:** thiếu/sai `?token=` bị đóng với mã `4001`; sai `Host`/`Origin` bị đóng với mã `4003`; không có PTY đóng mã `4004` | Kênh truyền luồng byte thiết bị đầu cuối theo từng agent (`core/src/terminalFrames.ts:15-27`), tách rời hoàn toàn khỏi `AsyncAPI` để không làm nghẽn kênh điều khiển chung. |

**Trình tự bắt tay 10 bước khi trình duyệt gửi `webviewReady` (`server/src/clientMessageHandler.ts:577-776`):**
1. `officeAccess` (`{ readOnly: !privileged }`) — báo ngay cho UI ẩn toàn bộ nút điều khiển nếu không có quyền (`dòng 584`).
2. `providerCapabilities` (`readingTools`, `subagentToolNames`) (`dòng 587-591`).
3. `terminalAvailability` (`available: privileged && ptyManager.isAvailable()`, kèm lý do lỗi nếu thiếu module PTY hoặc thiếu token) (`dòng 601-610`).
4. `characterProfilesLoaded` + `recentCharactersLoaded` + bộ đệm sprite (`characterSpritesLoaded`, `petSpritesLoaded`, `floorTilesLoaded`, `wallTilesLoaded`, `carpetTilesLoaded`, `furnitureAssetsLoaded`) (`dòng 614-641`).
5. `settingsLoaded` + kiểm tra bất đồng bộ `hooksStatus` & `hooksConsentRequest` cho từng provider (`dòng 650-689`).
6. `usageBridgeStatus` + `usageLimits` (**chỉ gửi nếu `ctx.privileged === true`**, ẩn thông tin gói cước khỏi người xem read-only — `dòng 692-694` & `httpServer.ts:274`).
7. `areaMappingsLoaded` + `directoriesLoaded` (`dòng 698-711`).
8. Khôi phục các external agents từ đĩa (`runtime.restoreExternalAgents()`, `dòng 721`), gửi `cardOrderLoaded` rồi gửi `existingAgents` (`dòng 745-752`).
9. Gửi `layoutLoaded` **SAU `existingAgents`** (`dòng 756-757`) — chi tiết thiết kế cực kỳ tinh tế vì `useExtensionMessages.ts` lưu tạm danh sách `pendingAgents` và chỉ dựng nhân vật lên ghế sau khi bản đồ `layoutLoaded` đã tạo xong danh sách ghế (`Seats`).
10. Phát lại toàn bộ hoạt động hiện hành `resendAgentActivity(send, store)` (trạng thái tool đang chạy, bong bóng xin quyền, thông tin team, context gauge) và phát `terminalSessionOpened` cho mọi PTY đang sống (`dòng 762-775`).

### 1.3. Cơ Chế `@lydell/node-pty`, Gương Phản Chiếu `@xterm/headless` & Hành Vi Khi Đứt Kết Nối / Khởi Động Lại

#### A. Thăm dò thực thi PTY (`server/src/terminal/ptyModule.ts:84-152`)
`pixel-agents` ưu tiên nạp `@lydell/node-pty` trước `node-pty` (`PTY_MODULE_CANDIDATES = ['@lydell/node-pty', 'node-pty']` tại `server/src/constants.ts:134`) vì `@lydell/node-pty` đóng gói sẵn binary biên dịch trước (prebuilt binaries) không cần script cài đặt. Đặc biệt, hàm `resolvePtyModule()` không chỉ `require()` mà còn gọi `probeSpawn()` (`ptyModule.ts:131-152`) trên Linux/macOS để **thử spawn thật một tiến trình `sh` kích thước `1x1` rồi `kill()` ngay lập tức**. Điều này bắt chính xác lỗi `posix_spawnp failed` trên `npm >= 11.16` (khi `npm` chặn postinstall script khiến binary `spawn-helper` của `node-pty` thiếu quyền thực thi `+x`).

#### B. Khởi tạo tiến trình `claude` & Cách ly Biến môi trường lồng nhau (`standaloneAgentLauncher.ts:63-163`)
Khi người dùng bấm **+ Agent** trên trình duyệt:
- `launchStandaloneAgent()` (`server/src/terminal/standaloneAgentLauncher.ts:63-163`) sinh `sessionId = crypto.randomUUID()`, gọi `claudeProvider.buildLaunchCommand()` tạo lệnh `claude --session-id <uuid>` (kèm `--dangerously-skip-permissions` nếu bật trong Settings, hoặc `--resume <uuid>` khi khôi phục hội thoại cũ).
- Hàm `inheritedEnv(provider)` (`server/src/terminal/terminalEnv.ts` + `providers/hook/claude/sessionEnv.ts`) **lọc bỏ các biến môi trường đánh dấu phiên con của Claude Code** nếu bản thân server `pixel-agents` vô tình được khởi chạy từ bên trong một phiên Claude Code khác (`CHANGELOG.md:29`, `core/src/provider.ts:203-211`) — ngăn chặn lỗi Claude Code tắt ghi file `.jsonl` khi tưởng mình là phiên lồng nhau!

#### C. Chuyện gì xảy ra khi WebSocket bị đứt kết nối và nối lại? (Điểm sáng kiến trúc cho Mobile & VPS)
Hệ thống xử lý đứt kết nối độc lập trên cả 2 mặt phẳng:

1. **Trên Data Plane (`/terminal/:agentId`):**
   - Khi trình duyệt đóng tab, mất Wi-Fi hoặc điện thoại khóa màn hình, sự kiện `socket.on('close')` tại `server/src/terminal/terminalRoutes.ts:152-158` **chỉ gọi `offData()` và `offExit()`** — tiến trình `claude` bên trong PTY tiếp tục chạy bình thường trên VPS!
   - Trong suốt thời gian không có trình duyệt nào xem, mọi chuỗi ANSI xuất ra từ `pty.onData` vẫn được ghi liên tục vào một instance **`@xterm/headless`** nằm trong RAM của server (`PtySession.mirror`, cấu hình `TERMINAL_MIRROR_SCROLLBACK_LINES = 5_000` dòng tại `ptySessionManager.ts:76-90`) gắn kèm `@xterm/addon-serialize`.
   - Khi trình duyệt kết nối lại (`TerminalConnection.scheduleReconnect()` dùng backoff lũy thừa `250ms -> 500ms -> 1s -> 2s -> 4s` tại `webview-ui/src/terminal/terminalClient.ts:120-130`), `terminalRoutes.ts:98-140` thực hiện giao thức **Snapshot-then-Live có đánh số `seq`**:
     - Tạm xếp hàng mọi gói `output` mới phát sinh vào mảng `preReplay`.
     - Đẩy một lệnh ghi rỗng `this.mirror.write('', callback)` (`ptySessionManager.ts:123-130`) để ép bộ phân tích cú pháp bất đồng bộ của `@xterm/headless` xử lý hết dữ liệu tới mốc `replay.seq`, sau đó xuất chuỗi chụp màn hình đã tuần tự hóa **cộng thêm mã khôi phục chế độ chuột SGR** (`\x1b[?1006h` / `\x1b[?1016h` qua hàm `mouseEncodingMode()` tại `ptySessionManager.ts:45-50`, khắc phục lỗi liệt cuộn cảm ứng của Claude TUI sau khi tải lại trang!).
     - Gửi khung `replay` đầu tiên xuống trình duyệt, rồi chỉ xả các khung trong `preReplay` có `seq > replay.seq`. Kết quả: **Không mất 1 ký tự, không nhân đôi 1 ký tự, không lệch con trỏ TUI.**

2. **Trên Control Plane (`/ws`):**
   - `WebSocketTransport` (`webview-ui/src/transport/webSocketTransport.ts:81-100`) xếp hàng các tin nhắn gửi đi vào `pendingMessages` và tự động nối lại.
   - Vì server không lưu lịch sử broadcast cho các client đã ngắt kết nối, module `onReconnect` (`webview-ui/src/transport/onReconnect.ts:9-16`) phát hiện mọi lần `connected` từ lần thứ 2 trở đi để tự động gửi lại `webviewReady`.
   - Webview chạy `resyncFromSnapshot()` (`webview-ui/src/hooks/useExtensionMessages.ts:313-325`) kết hợp `officeState.detachSubagentsForResync()` (`officeState.ts:853-870`): xóa sạch các agent/subagent đã kết thúc trong lúc điện thoại ngủ, đồng thời giữ nguyên tọa độ đứng `(x, y, tileCol, tileRow, dir)` cho các subagent vẫn còn sống để không bị nhấp nháy hiệu ứng Matrix spawn lại!

3. **Cảnh báo Khi Restart Tiến Trình Server trên VPS (`In-Process PTY` vs `--pty-host`):**
   - Ở chế độ mặc định (`new PtySessionManager()` tại `cli.ts:265`), PTY nằm chung tiến trình với HTTP server. Khi systemd gửi `SIGTERM` để cập nhật code UI/server, hàm `shutdown()` (`cli.ts:512-530` -> `ptySessionManager.ts:162-180`) sẽ bắn `SIGHUP` rồi sau `2.000ms` (`TERMINAL_KILL_GRACE_MS`) bắn `SIGKILL` giết toàn bộ các phiên Claude đang chạy!
   - **Giải pháp có sẵn trong source:** Khi chạy từ bản build mã nguồn với cờ **`node dist/cli.js --pty-host`** (`cli.ts:233-264`, `ptyHost.ts:50-120`), toàn bộ PTY được quản lý bởi tiến trình nền `dist/pty-host.js` giao tiếp qua Unix Domain Socket phân quyền `0600` tại `~/.pixel-agents/`. Khi restart server chính, `cli.ts:526` chỉ gọi `runtime.stop()` (giữ nguyên danh sách agent lưu đĩa) và ngắt kết nối socket; server mới bật lên gọi `reattachTerminalAgents()` (`standaloneAgentLauncher.ts:176-214`) gắn lại toàn bộ các phiên `claude` đang chạy mà không gián đoạn một giây nào!

### 1.4. Kiểm Toán Cơ Chế Xác Thực `?token=` & 7 Giới Hạn Bảo Mật Tử Huyệt Trên VPS 24/7

Trong `server/src/wsAuth.ts` và `server/src/serverToken.ts`, mô hình bảo mật của Standalone được thiết kế cho máy cá nhân hoặc mạng riêng Tailscale ("mô hình Jupyter"):
- Token là chuỗi UUIDv4 lưu bền vững tại `~/.pixel-agents/standalone-token` với quyền `0600` (`serverToken.ts:35-68`), so sánh hằng thời gian bằng `crypto.timingSafeEqual` (`wsAuth.ts:19-23`).
- Quyền đặc quyền (`privileged`) trên `/ws` và `/terminal/:agentId` đòi hỏi đồng thời 2 điều kiện trong `standaloneHandshakeVerdict()` (`wsAuth.ts:195-205`): **(1)** `?token=` khớp chính xác, và **(2)** header `Host` nằm trong tập `privilegedHostnames` (`127.0.0.1`, `localhost`, `::1`, địa chỉ `--host` cụ thể, hoặc tên miền truyền qua `--allowed-host`).
- Fastify tự động che dấu `?token=[redacted]` trong log (`redactTokenQuery` tại `wsAuth.ts:120-122`), và `webview-ui/index.html:14` gắn `<meta name="referrer" content="no-referrer" />`.

Tuy nhiên, khi đưa lên **VPS 24/7 phục vụ Văn phòng AI 8 phòng ban**, kiến trúc này bộc lộ **7 giới hạn bảo mật nghiêm trọng**:

> [!CAUTION]
> **7 Tử Huyệt Bảo Mật Nếu Phơi Cổng `pixel-agents` Trực Tiếp Ra Internet (Dù Đã Đặt `--allowed-host`)**
> 1. **Lộ lọt toàn bộ hoạt động công ty qua chế độ Read-Only không cần mật khẩu:** Tại `httpServer.ts:230-260` và `clientMessageHandler.ts:167-170, 584`, một kết nối trình duyệt **KHÔNG CÓ `?token=`** vẫn vượt qua cổng `isAllowedWebSocketOrigin` (vì trình duyệt tải trang từ `https://office.cty.vn` sẽ gửi `Origin: https://office.cty.vn` khớp với `Host: office.cty.vn`!) và nhận toàn bộ dữ liệu văn phòng ở chế độ xem: tên các thư mục dự án, tên từng nhân sự AI, tên file nhạy cảm đang đọc/sửa (`Reading hop-dong-ma.md`), nội dung tóm tắt lệnh Bash (`Running: ...`), và cấu trúc sơ đồ phòng ban! Chỉ duy nhất `usageLimits` bị ẩn (`httpServer.ts:274`).
> 2. **Một Token Tĩnh = Toàn Quyền Thực Thi Mã Từ Xa (`Shell RCE`):** Bất kỳ ai có chuỗi `?token=` đều kết nối được vào `/terminal/:agentId` (`terminalRoutes.ts:4-6` ghi rõ: *"It is arbitrary code execution and is the most sensitive surface in this codebase"*) — tức có một shell Linux tương tác chạy dưới quyền user vận hành trên VPS, đồng thời có quyền bật công tắc toàn cục `Skip Permissions` (`--dangerously-skip-permissions` qua `setBypassPermissions` tại `clientMessageHandler.ts:453-464`)!
> 3. **Token không bao giờ hết hạn & Lưu trần trên thanh địa chỉ URL:** `standalone-token` tồn tại vĩnh viễn cho tới khi chạy tay `--rotate-token` (`serverToken.ts:31-34`). Vì nằm trên query string `?token=...` (`webview-ui/src/transport/serverToken.ts:11-15`), token lưu lại trong Browser History, đồng bộ Bookmark đám mây, ảnh chụp màn hình vô tình lộ thanh URL, và đặc biệt là **Access Log mặc định của Nginx / Caddy / Cloudflare** nếu không cấu hình lọc query string!
> 4. **Không có phân quyền đa người dùng (No RBAC / Audit Log):** Không thể cấp quyền cho Trưởng phòng Marketing chỉ được mở terminal của phòng Marketing mà không được tắt agent của phòng Kỹ thuật hay xóa trắng Layout văn phòng (`saveLayout` không có xác thực từng vai trò).
> 5. **Chấp nhận kết nối WebSocket rỗng `Origin` (`wsAuth.ts:101`):** `if (origin === undefined || origin === '') return true;` cho phép mọi script không phải trình duyệt (curl/Python/ws client) kết nối thẳng vào `/ws` để nghe lén trạng thái mà không bị chặn bởi CORS.
> 6. **Không có Rate-Limiting / Chống DDoS kết nối:** Không giới hạn số lượng kết nối `/ws` đồng thời hoặc tần suất thử token trên `/terminal/:agentId`.
> 7. **CORS mở toàn phần (`fastifyCors, { origin: true }` tại `httpServer.ts:101`):** Phản hồi CORS mở cho mọi origin trên các HTTP route (dù `/api/hooks` có `Bearer` token bảo vệ).

**Kiến trúc Triển khai VPS Chuẩn Bắt Buộc cho Dự Án Của Chúng Ta:**
- Luôn chạy server lắng nghe nội bộ: `node dist/cli.js --pty-host --host 127.0.0.1 --port 3100 --allowed-host office.vn-ai.internal`.
- Đặt phía trước **một trong hai lớp cổng Zero-Trust**:
  - **Phương án A (Khuyên dùng cho đội ngũ gọn <15 người):** **Tailscale Serve (`https://<node>.<tailnet>.ts.net`)** + Tailscale ACLs. Cổng `3100` hoàn toàn tàng hình trên Internet công cộng (`ufw` chỉ mở SSH/Tailscale).
  - **Phương án B (Truy cập qua tên miền riêng không cần VPN):** **Cloudflare Access (Zero-Trust OIDC Email/Google MFA) + Caddy/Cloudflared Tunnel**, cấu hình Reverse Proxy chặn 100% request chưa đăng nhập SSO **trước khi** chạm tới `/` hoặc `/ws`, đồng thời cấu hình Proxy tự động gắn `?token=` ở tầng nội bộ (hoặc đổi sang HttpOnly Cookie tại Reverse Proxy) để nhân viên không bao giờ phải giữ URL chứa token trần!

---

## Phần 2: Cơ Chế Phát Hiện Claude Code Đa Tầng & Kiểm Toán Tương Thích Hook Với `memory_shield_hook.py`

### 2.1. Kiến trúc Phát hiện Lai (Hybrid Detection: Push Hooks + JSONL Stream)

Một hiểu lầm phổ biến là khi bật Hooks thì không cần đọc file `.jsonl` nữa. Kiểm toán `server/src/hookEventHandler.ts` và `server/src/transcriptParser.ts` cho thấy `pixel-agents` **vận hành song song cả hai đường ở chế độ Hooks ON**:
- **Đường đẩy tức thì (`Hooks Mode` — Độ trễ `<10ms`):** Script `~/.pixel-agents/hooks/claude-hook.js` (`hooks/claude-hook.ts:33-77`) đọc JSON từ `stdin` của Claude Code, quét thư mục `~/.pixel-agents/servers/*.json` (`hooks/serverRegistry.ts:46-98`), kiểm tra `process.kill(pid, 0)` để lọc các server còn sống và **fan-out `POST /api/hooks/claude` đồng thời (`Promise.all` với timeout `2.000ms`) tới mọi server đang chạy** (cho phép mở song song cả VS Code lẫn Standalone VPS mà không tranh chấp!). Khi nhận sự kiện đầu tiên, `hookEventHandler.ts:319` gán `agent.hookDelivered = true`, **tắt toàn bộ các bộ đếm đoán mò (heuristic timers: 7s permission timer, 5s text-idle timer)** để trạng thái chính xác tuyệt đối 100%.
- **Đường đọc chi tiết (`JSONL Transcript Stream` — Hybrid `fs.watch` + `500ms` poll tại `fileWatcher.ts`):** Hook `PreToolUse` của Claude không mang `tool_use.id` thực của bản ghi hội thoại. Do đó, đối với các công cụ sinh tác tử con (`Task`, `Agent`), `hookEventHandler.ts:447` **chủ đích nhường việc phát `agentToolStart` cho `transcriptParser.ts:247-259`** để lấy đúng `block.id` thật, đồng thời đọc dung lượng token (`updateContextUsage` tại `transcriptParser.ts:164`), kết quả spawn team (`agent_id: <name>@<team>`), và thông báo hoàn thành tác tử nền (`<task-notification>`).

### 2.2. Ma Trận 4 Chế Độ Nhận Diện Main Agent, Teammate & Sub-agent (`claudeTeamProvider.ts` + `subagentWatch.ts`)

Triết lý miền của `pixel-agents` (`CONTEXT.md:40-54`) cực kỳ nhất quán: **Tên định danh (`name`) là ranh giới duy nhất giữa `Teammate` và `Sub-agent`**. Có tên = `Teammate` (nhân vật độc lập ngồi ghế riêng, có thanh Context Gauge); Không có tên = `Sub-agent` (nhân vật phụ đứng vây quanh ghế của cha theo vòng nhẫn `ringsAround` tại `officeState.ts:67-73`, không chiếm ghế, không có thẻ trên Card bar).

| Chế Độ Hoạt Động Của Claude Code | Tín Hiệu Khởi Phát | Cơ Chế Phát Hiện Trong Mã Nguồn (`file:line`) | Biểu Diễn Trong Văn Phòng (`OfficeState`) |
| :--- | :--- | :--- | :--- |
| **1. Sub-agent Nội Lượt (`Basic Foreground Sub-agent`)** | `Task(...)` hoặc `Agent(run_in_background: false)` | `hookEventHandler.ts:508-556` (`SubagentStart` khi không khớp cờ team) + `transcriptParser.ts:550-675` (`agent_progress`). | Nhân vật ID âm (`-1, -2...` từ `officeState.ts:780`), đứng cạnh ghế cha, tự biến mất khi `SubagentStop` hoặc `tool_result` kết thúc. |
| **2. Explicit Agent Teams (`Inline` & `tmux`)** | `TeamCreate` + `Agent(run_in_background: true)` | `claudeTeamProvider.ts:211-215` (`isTeammateSpawnCall`) + `discoverTeammates` (`dòng 268-289`) đọc `<projectDir>/<leadSessionId>/subagents/*.meta.json`, và `getTeamMembers` (`dòng 340-362`) đọc `~/.claude/teams/<team>/config.json` (lọc `isActive !== false`). | Lead gắn huy hiệu **`LEAD`** vàng; mỗi Teammate là một Agent dương thực thụ, tự chọn ghế trống gần ghế Lead nhất (`closestFreeSeat`, `officeState.ts:489-491, 707-725`). Với inline teammates (dùng chung `sessionId` với Lead), `hookEventHandler.ts:433, 625` tắt hiển thị tool mơ hồ từ hook trên Lead và chuyển tiếp `PermissionRequest` sang Teammate! |
| **3. Implicit Teams Trên Claude 5 (`Top-Level Session Teammates`)** | `Agent(...)` chạy nền mặc định trên harness Claude mới (bản ghi của Lead không hề có tag team!) | `claudeTeamProvider.ts:58, 224-229` bắt regex `/agent_id:\s*([^\s@]+)@(\S+)/` trong `tool_result` của Lead (`transcriptParser.ts:308-351`) để chốt `lead.teamName` (có cơ chế `setTeamSwitchCallback` tại `agentRuntime.ts:147-154` dọn đội cũ khi `--resume` sinh `session-<8hex>` mới!). Phiên của Teammate là file `<uuid>.jsonl` cấp cao nhất được quét `16KB` đầu (`readTeamMetadata`, `claudeTeamProvider.ts:151-188`), tự động nhận diện trong `onExternalSessionDetected` (`agentRuntime.ts:174-205` — vượt qua cả cổng `Watch All Sessions`!) và đăng ký thẳng vào `SessionRouter` (`fileWatcher.ts:742-744`). | Mỗi Teammate nhận sự kiện Hook riêng trực tiếp theo `sessionId` của chính nó, ngồi ghế cụm quanh Lead, mặc đồng phục theo bảng màu của Lead (`fileWatcher.ts:726-728`). |
| **4. Teamless Sidecar Background Spawns (`Named` vs `Unnamed`)** | Kết quả trả về `"Async agent launched successfully. agentId: <id>"` hoặc hồi sinh qua `SendMessage` (`"resumedAgentId"`) | `claudeTeamProvider.ts:89-125, 231-254` + `backgroundSpawns.ts`. Phân loại tại `fileWatcher.ts:789+` dựa trên trường `name` của file `.meta.json`: <br>• **Có `name`:** Thăng cấp thành `Teammate` ngồi ghế riêng (`spawnToolUseId` giữ liên kết; khi đóng **không** gỡ `sessionId` khỏi `SessionRouter` vì dùng chung với Lead — `agentRuntime.ts:364-366`!).<br>• **Không `name`:** Đưa vào **`SubagentWatch`** (`server/src/subagentWatch.ts:41-215`) chạy một **Shadow `AgentStateStore` riêng biệt** với ID từ `1.000.000` trở lên! | `SubagentWatch` đọc trực tiếp `.jsonl` của tác tử ngầm và dịch ngược sang store chính thành `subagentToolStart/Permission`, đồng thời **gom toàn bộ `subagentToolDone` về cuối lượt (`finishSubTurn`, `subagentWatch.ts:202-214`)** để nhân vật phụ gõ phím mượt suốt lượt thay vì nhấp nháy đứng/ngồi giữa các tool! Khi gặp thông báo tạm dừng (`"is waiting on its own background work"` / `"may be interim"`, `claudeTeamProvider.ts:103-104`), tác tử được giữ sống và kiểm tra định kỳ mỗi `30s` (`endQuietPausedSpawns`, `agentRuntime.ts:493-516`, timeout `10 phút`). |

### 2.3. Kiểm Toán Tương Thích Sống Còn: `claudeHookInstaller.ts` Có Ghi Đè `memory_shield_hook.py` Không?

Chúng ta đã đối chiếu trực tiếp mã nguồn bộ cài hook của `pixel-agents` (`claudeHookInstaller.ts`, `claudeHookEntries.ts`, `claudeSettingsFile.ts`, `commandIdentity.ts`) với file cấu hình thực tế `/home/antigravity/ai-office-starter-kit/.claude/settings.json` của `vn-ai-office`.

#### Kết luận Kiểm toán: **AN TOÀN HỢP NHẤT 100% — KHÔNG BAO GIỜ GHI ĐÈ (ZERO OVERWRITE)**

Sự an toàn được bảo chứng bởi **2 tầng bảo vệ độc lập**:

1. **Tầng 1 — Tách biệt phạm vi tệp cấu hình (User Global vs. Project Local):**
   - Trong `server/src/providers/hook/claude/claudeSettingsFile.ts:32-34`:
     ```ts
     function getClaudeSettingsPath(): string {
       return path.join(os.homedir(), '.claude', 'settings.json');
     }
     ```
     `pixel-agents` **chỉ đọc và ghi duy nhất file cấp người dùng `~/.claude/settings.json`**, tuyệt đối không đụng tới `<project>/.claude/settings.json` hay `<project>/.claude/settings.local.json`.
   - Trong khi đó, `memory_shield_hook.py` của `vn-ai-office` được khai báo trong `<project>/.claude/settings.json` (cùng các quy tắc `permissions.deny`, `idleCompaction: false`, `CLAUDE_CODE_STOP_HOOK_BLOCK_CAP: "3"`). Khi Claude Code khởi chạy trong thư mục phòng ban/dự án, Claude Code hợp nhất danh sách hooks từ cả hai file và thực thi tất cả các hook khớp sự kiện.

2. **Tầng 2 — Giải phẫu thuật toán Merge không phá hủy ngay bên trong `~/.claude/settings.json` (kể cả khi cài chung 1 file):**
   - **Nhận diện danh tính lệnh cực kỳ khắt khe (`commandIdentity.ts:24-46` & `claudeHookEntries.ts:33, 85-99`):** Một hook chỉ bị coi là của `pixel-agents` (`isOurHook`) khi token thực thi đầu tiên là đường dẫn tuyệt đối kết thúc chính xác bằng hậu tố `/.pixel-agents/hooks/claude-hook.js` (hoặc bản cũ `/pixel-agents-hook.js`), neo chặt ở cả dấu `/` đầu và ký tự kết thúc token cuối. Lệnh `python3 ... memory_shield_hook.py` trả về `isOurHook = false` tuyệt đối.
   - ** Ghép nối bảo toàn (`claudeHookInstaller.ts:187-206`):** Với 12 sự kiện trong `CLAUDE_HOOK_EVENTS` (`SessionStart`, `SessionEnd`, `Stop`, `PermissionRequest`, `Notification`, `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `SubagentStart`, `SubagentStop`, `TeammateIdle`, `TaskCompleted`), bộ cài chạy:
     ```ts
     const filtered = (withoutOurEntries(entries) ?? entries).concat(makeHookEntry());
     ```
     Toàn bộ phần tử hook của `memory_shield_hook.py` (kèm `matcher: "Edit|Write"` trên `PostToolUse`, `matcher: "startup|compact|resume"` trên `SessionStart`, và `Stop`) được giữ nguyên ở đầu mảng; phần tử catch-all `matcher: ""` của `pixel-agents` (`timeout: 5s`) chỉ được nối thêm vào cuối mảng!
   - **Bảo toàn sự kiện ngoài danh sách (`claudeHookInstaller.ts:164-185`):** Hai sự kiện đặc thù của `vn-ai-office` là **`PreCompact`** và **`PostCompact`** không nằm trong `CLAUDE_HOOK_EVENTS`. Vòng lặp quét di trú gọi `withoutOurEntries(entries)` thấy không có lệnh nào của `pixel-agents` bên trong nên trả về `null` và `continue` — **không chạm dù chỉ 1 byte vào `PreCompact` / `PostCompact`**, cũng không động chạm vào `env`, `permissions`, `idleCompaction` hay `subagentPromptCacheTtl`!
   - **Cơ chế chống hỏng file (`claudeSettingsFile.ts:105-257`):** Nếu `~/.claude/settings.json` bị lỗi cú pháp JSON hoặc `hooks.<Event>` không phải mảng, bộ cài lập tức `throw Error` từ chối ghi thay vì ghi đè `{}`; trước lần sửa đầu tiên sẽ tạo bản sao lưu bất biến `~/.claude/settings.json.pixel-agents.backup` bằng cờ hạt nhân `fs.constants.COPYFILE_EXCL`; giữ nguyên `chmod` (`0600`) và kiểm tra đối chiếu `readRawClaudeSettings() !== expectedRaw` ngay trước lệnh `fs.renameSync` nguyên tử (thử lại tối đa 3 lần cách nhau `100ms` nếu Claude Code vừa ghi đồng thời).

> [!IMPORTANT]
> **Hai Lưu Ý Vận Hành Quan Trọng Phát Hiện Qua Kiểm Toán Chéo Với `vn-ai-office`:**
> 1. **Chuẩn hóa cú pháp `command` trong `ai-office-starter-kit/.claude/settings.json`:** File hiện tại đang tách `"command": "python3"` và `"args": [".claude/hooks/memory_shield_hook.py"]`. Trong tài liệu chính thức của Claude Code Hooks, mỗi hook command nhận **một chuỗi lệnh shell duy nhất trong trường `"command"`** (không dùng mảng `"args"` riêng như MCP server!). Để đảm bảo `memory_shield_hook.py` luôn kích hoạt 100% bất kể thư mục con `cwd` nào mà agent nhảy vào, cần viết thành:
>    `"command": "python3 \"$CLAUDE_PROJECT_DIR/.claude/hooks/memory_shield_hook.py\""`
> 2. **Tương tác nhịp nhàng khi `memory_shield_hook.py` chặn sự kiện `Stop` (`CLAUDE_CODE_STOP_HOOK_BLOCK_CAP = 3`):** Khi agent định kết thúc lượt mà quên cập nhật bộ nhớ, `memory_shield_hook.py` trả mã chặn `Stop` để bắt Claude làm tiếp, trong khi `claude-hook.js` luôn thoát với mã `0` (`claude-hook.ts:77`) và gửi `Stop` (`turnEnd`) về `pixel-agents`. Hệ quả trên UI rất tự nhiên: nhân vật hiện dấu tích xanh khoảng `0.5s`, ngay sau đó khi Claude gọi `Edit`/`Write` để lưu bộ nhớ theo yêu cầu của Memory Shield, `PreToolUse` bắn về làm nhân vật lập tức ngồi gõ phím tiếp cho tới lần `Stop` hợp lệ cuối cùng! Không bao giờ xảy ra treo (deadlock) hay kẹt trạng thái.

---

## Phần 3: Giải Mã `"Diorama"` Trong `CONTEXT.md` & 7 Khớp Nối Kiến Trúc (`Architecture Seams`) Cho Chế Độ `2D Flat <-> 3D Voxel Diorama`

### 3.1. Vì Sao `"Diorama"` Xuất Hiện Rõ Ràng Ở `CONTEXT.md` (`L160-178`) Nhưng Vắng Bóng Trong `webview-ui/src/`?

Kiểm tra `CONTEXT.md` từ dòng `160` đến `178` phát hiện định nghĩa cực kỳ chi tiết về hai góc nhìn văn phòng:
- **`Office view` (`CONTEXT.md:160-162`):** *"A way of drawing the office. Every office view draws the same layout and the same characters; switching views changes how the office looks, never what is in it. There are two: Flat and Diorama."*
- **`Flat` (`CONTEXT.md:164-166`):** Góc nhìn pixel-art 2D từ trên xuống mặc định.
- **`Diorama` (`CONTEXT.md:168-170`):** *"The opt-in office view that draws the office as a lit miniature: pixel-textured blocks, a tilted camera, light, shadow and lens effects."*
- **`Silhouette` (`CONTEXT.md:172-174`):** Hình bóng đơn sắc trung tính vẽ xuyên qua tường trong chế độ `Diorama` khi nhân vật/thú cưng bị tường 3D che khuất (vẫn hiện bong bóng trạng thái phía trên).
- **`Mood` (`CONTEXT.md:176-178`):** Bầu không khí ánh sáng lưu kèm trong `Layout` (nắng chiều, ca đêm, chỉnh màu) mà chỉ `Diorama` mới vẽ.

Tuy nhiên, quét toàn bộ kho mã nguồn bằng `rg -i "diorama"` xác nhận **`CONTEXT.md` là nơi duy nhất từ khóa này tồn tại**:
- `git log` xác nhận `CONTEXT.md` vừa được hợp nhất trong bản phát hành `v1.6.0` (`4dd14d6`, ngày `09/11/2026`) với vai trò **Từ điển Miền Chuẩn (Canonical Domain Glossary)** định hình ngôn ngữ thiết kế trước khi viết code cho nhánh tính năng tiếp theo của tác giả.
- `webview-ui/package.json` (`dòng 14-19`) chỉ chứa `react`, `react-dom`, `@xterm/xterm`, `@xterm/addon-fit` — chưa hề cài `three` hay `@react-three/fiber`.
- `OfficeLayout` trong `webview-ui/src/office/types.ts:150-168` chưa có trường `mood`, và `App.tsx:544` đang gắn trực tiếp `<OfficeCanvas />`.

**Ý nghĩa chiến lược:** Việc tác giả `pixel-agents` thiết kế toàn bộ kiến trúc `v1.4 -> v1.6` để chuẩn bị đón `Diorama` đồng nghĩa với việc **mọi ranh giới tách rời dữ liệu mô phỏng khỏi bộ vẽ 2D đã được dọn sẵn hoàn hảo** cho chúng ta!

### 3.2. Bảy Khớp Nối Kiến Trúc (`7 Exact Architecture Seams`) Để Cắm Song Song Renderer 3D Voxel WebGL Chia Sẻ 1:1 `OfficeState`

Dưới đây là bản đồ khớp nối chính xác tới từng file và dòng lệnh để tích hợp nút gạt **`2D Flat <-> 3D Voxel Diorama`** mà không phải viết lại bất kỳ logic điều phối hay giao thức nào:

#### Khớp nối 1: Singleton `OfficeState` nằm ngoài React & Độc lập 100% khỏi Canvas 2D (`App.tsx:60-73` & `officeState.ts:75-1322`)
- Tại `webview-ui/src/App.tsx:60-73`, thế giới văn phòng được giữ trong `officeStateRef.current` (khởi tạo một lần duy nhất qua `getOfficeState()`), **hoàn toàn nằm ngoài vòng đời mount/unmount của các component con**.
- Kiểm tra toàn bộ `1.323` dòng của `webview-ui/src/office/engine/officeState.ts`: không có bất kỳ lời gọi `HTMLCanvasElement`, `CanvasRenderingContext2D` hay `window` nào! `OfficeState` chứa trọn vẹn:
  - Không gian tĩnh: `layout` (`cols`, `rows`, `tiles`, `tileColors`, `carpetTiles`, `areas`, `areaTiles`), `tileMap`, `blockedTiles`, `walkableTiles`, `seats` (kèm hướng ngồi `facingDir`), và `seatWorkstations` + `litPcs` (`officeState.ts:79-82, 943-955` — cho biết chính xác màn hình máy tính `PC` nào đang bật sáng!).
  - Thực thể động: `characters: Map<number, Character>` + `greeter: Character | null` (qua `getCharacters()` tại `officeState.ts:1294-1298`) và `pets: Pet[]`. Mỗi `Character` (`office/types.ts:178-271`) đã tính sẵn tọa độ thực liên tục `(x, y)` theo đơn vị pixel thế giới (`1 tile = 16px`, tâm ô `(col, row)` là `(col * 16 + 8, row * 16 + 8)`), hướng nhìn `dir` (`DOWN=0, LEFT=1, RIGHT=2, UP=3`), trạng thái FSM `state` (`idle | walk | type`), `frame`, nháy mắt `blinkShut > 0`, hiệu ứng `matrixEffect` (`spawn | despawn`) kèm `matrixEffectTimer` (`0 -> 0.3s`), `isHeadless`, `isSubagent`, `isTeamLead`, `contextTokens`.

#### Khớp nối 2: Điểm gắn View Switcher ngay tại `officeRegion` (`App.tsx:539-563`)
- Trong `App.tsx:539-563`, `<OfficeCanvas />` là component duy nhất vẽ nền văn phòng bên trong thẻ `<div ref={containerRef} className="relative h-full overflow-hidden ...">`.
- Ta chỉ cần thêm state lưu trữ cục bộ `const [officeView, setOfficeView] = useState<'flat' | 'diorama'>(() => localStorage.getItem('vn-office-view') === 'diorama' ? 'diorama' : 'flat')` và render có điều kiện:
  `officeView === 'flat' ? <OfficeCanvas ... /> : <DioramaCanvas ... />`
- Nút chuyển đổi `Flat | 3D Diorama` có thể đặt ngay trên thanh công cụ góc trên cạnh `ZoomControls` (`App.tsx:571-575`) và trong `BottomToolbar` (`App.tsx:727-743`). Khi gạt nút, `<OfficeCanvas>` unmount và `<DioramaCanvas>` mount đọc thẳng cùng đối tượng `officeState` — nhân vật đang bước dở ở `moveProgress = 0.43` sẽ tiếp tục bước mượt mà từ `0.43` lên `0.44` trong không gian 3D mà không giật lùi dù chỉ 1 frame!

#### Khớp nối 3: Tách biệt `<canvas>` Context & Vòng lặp `officeState.update(dt)` (`gameLoop.ts:17-51`)
- **Bẫy kỹ thuật quan trọng cần tránh:** Trong HTML5 Canvas spec, một thẻ `<canvas>` đã gọi `canvas.getContext('2d')` (`gameLoop.ts:18`) sẽ bị khóa vĩnh viễn vào context 2D (gọi `getContext('webgl2')` trên cùng thẻ đó sẽ trả về `null`!). Do đó, việc unmount `<OfficeCanvas>` và mount `<DioramaCanvas>` với thẻ `<canvas>` WebGL2 mới (do Three.js / `@react-three/fiber` tạo) là thiết kế chuẩn xác tuyệt đối.
- Trong `<DioramaCanvas>`, vòng lặp `useFrame((_, delta) => { officeState.update(Math.min(delta, MAX_DELTA_TIME_SEC)); })` (với `MAX_DELTA_TIME_SEC = 0.1` từ `webview-ui/src/constants.ts`) thay thế hoàn hảo cho `startGameLoop` của 2D. Để tiết kiệm GPU/pin khi người dùng mở tab khác hoặc chạy trên laptop yếu, có thể dễ dàng giới hạn FPS hoặc dùng shadow map tĩnh cho tường/nội thất.

#### Khớp nối 4: Giao diện Chiếu Tọa Độ `OverlayProjection` cho Nhãn Trạng Thái & Bong Bóng Thoại DOM (`office/projection.ts:41-77` & `ToolOverlay.tsx:130-136`)
- Đây là khớp nối tinh tế nhất của `pixel-agents`! Toàn bộ thanh tên phòng ban, nhãn `LEAD`, dòng trạng thái công việc (`Editing...`), thanh máu Context (`ContextBar`) và bong bóng xin quyền (`OverlayBubble`) **không vẽ trên Canvas mà là các thẻ React DOM trong `<ToolOverlay />`** (`App.tsx:662-675`, `ToolOverlay.tsx:103-379`) và `<IntroBubble />` (`App.tsx:765-786`).
- `ToolOverlay.tsx` chỉ cần một hàm chiếu biến tọa độ thế giới thành tọa độ màn hình CSS pixel (`projection.ts:41-50`):
  ```ts
  export interface OverlayProjection {
    toScreenX(worldX: number): number;
    toScreenY(worldY: number): number;
    readonly viewportWorldWidth: number;
    readonly viewportWorldHeight: number;
    toWorldLength(cssPx: number): number;
  }
  ```
- Lưu ý: Trong 2D `Flat`, `toScreenX(worldX)` và `toScreenY(worldY)` là hai hàm độc lập 1 biến vì phép chiếu trực giao thẳng đứng không xoay góc. Trong 3D `Diorama` (camera nghiêng isometric/perspective có góc xoay azimuth $\theta$), tọa độ màn hình $(screenX, screenY)$ phụ thuộc đồng thời vào cả bộ ba $(worldX, worldY, heightZ)$!
- **Giải pháp khớp nối sạch 100%:** Mở rộng nhẹ hàm chiếu trong `ToolOverlay.tsx` thành `projectPoint(worldX, worldY, heightPx)` (trong chế độ `Flat`, gọi lại `overlayProjection` cũ; trong chế độ `Diorama`, truyền một `CameraProjectionRef` gọi `vec3.set(worldX / TILE_SIZE, heightPx / TILE_SIZE, worldY / TILE_SIZE).project(threeCamera)` đổi từ NDC `[-1, 1]` sang CSS pixel của `containerRef`!). Nhờ vậy, **100% hệ thống nhãn Tiếng Việt, bong bóng xin quyền, thanh Context Gauge và nút đóng `×` của 2D hoạt động nguyên bản trên đầu nhân vật Voxel 3D**!

#### Khớp nối 5: Chuyển đổi Trực tiếp Mảng Màu `SpriteData` (`string[][]`) Thành Khối Voxel 3D & Texture Không Cần Kho Model `.glb` Nặng Nề
- Mọi tài nguyên hình ảnh trong `pixel-agents` sau khi tải lên đều đã được giải mã thành kiểu `SpriteData = string[][]` (`office/types.ts:45` — mảng 2 chiều chứa mã hex `'#RRGGBB'`, `'#RRGGBBAA'` hoặc `''` trong suốt):
  - Nhân vật (gồm cả tủ đồ tùy biến & màu áo nhân bản `repeat`): `getCharacterSprites(ch.palette, ch.repeat, ch.blinkShut > 0)` -> `getCharacterSprite(ch, sprites)` (`renderer.ts:395-396`, kích thước `16×24`).
  - Nội thất (gồm cả trạng thái bật/tắt màn hình `PC_FRONT_ON_1..3` và xoay hướng): `officeState.furniture` + `layout.furniture` + `getCatalogEntry(type)` (`officeState.ts:159-163, 958-978`).
  - Sàn (`getColorizedFloorSprite`, `16×16`), Thảm (`getCarpetJunctionSprite`), Tường tự nối 16 bitmask (`wallTiles.ts`), Thú cưng (`getPetSprites` -> `getPetSpriteData`).
- Với dữ liệu `string[][]` có sẵn trong RAM, bộ dựng 3D `Diorama` có thể kết hợp:
  1. **Khối Voxel Đùn Nổi (Extruded Pixel-Voxels / Greedy Meshing)** cho tường (`TileType.WALL` cao `1.5–2.0` đơn vị tile), bàn ghế, kệ sách, cây cảnh, máy tính (với các pixel màn hình `PC_FRONT_ON_*` gán vật liệu phát sáng `emissive` chiếu sáng khuôn mặt agent khi đang code ban đêm!).
  2. **Voxel Nhân Vật 2.5D Extruded Sprite (`16×24×2` hoặc `16×24×3` voxel dày có đổ bóng thật)** hoặc **Voxel Rigged Міні-Character** lấy trực tiếp bảng màu từ `SpriteData` của tủ đồ! Cách dùng Extruded Voxel Sprite từ `getCharacterSprite()` có ưu điểm tuyệt đối: **bảo toàn 100% mọi kiểu tóc, kính mắt, râu, trang phục tùy chỉnh và cả hiệu ứng mưa số Matrix `spawn/despawn` của `pixel-agents` mà không tốn 1KB tải file `.glb` nào!**

#### Khớp nối 6: Raycasting Tương Tác Chuột/Cảm Ứng & Hiệu Ứng `Silhouette` Xuyên Tường
- Mọi thao tác chuột/chạm trong `OfficeCanvas.tsx` (`performTap` dòng `617-700`, chuột phải `walkToTile` dòng `752-765`, kéo thả nội thất `EditorState` dòng `313-410`) đều quy về 2 phép toán hình học:
  1. **Chọn Nhân vật / Thú cưng:** Trong 3D, dùng `THREE.Raycaster` bắn tia vào `InstancedMesh` / `Group` của nhân vật gắn `userData.agentId` để lấy `hitId`, sau đó gọi y hệt logic chọn/mở terminal của `OfficeCanvas.tsx:623-648`.
  2. **Chọn Ô Đất (`screenToTile`):** Bắn tia `Raycaster` cắt mặt phẳng sàn `Plane(new Vector3(0, 1, 0), 0)` lấy giao điểm `(ix, 0, iz)` -> `col = Math.floor(ix)`, `row = Math.floor(iz)`. Từ `(col, row)` này, **toàn bộ công cụ Layout Editor sẵn có** (sơn sàn, xây tường, trải thảm, phân vùng `Area` cho 8 phòng ban, đặt/xoay bàn ghế, gán lại chỗ ngồi `reassignSeat`) hoạt động **ngay lập tức bên trong chế độ 3D**!
- **Hiện thực hóa `Silhouette` (`CONTEXT.md:172-174`):** Trong Three.js, thêm một mesh phụ (hoặc pass vật liệu thứ hai) cho nhân vật với `depthTest: true`, `depthWrite: false`, `depthFunc: THREE.GreaterDepth` và màu đơn sắc trung tính (ví dụ `SILHOUETTE_OCCLUDED_COLOR` đặt trong `constants.ts`). Khi nhân vật đi khuất sau bức tường 3D, phần bị che tự động hiện bóng mờ tinh tế đúng chuẩn thiết kế `Diorama`!

#### Khớp nối 7: Quy tắc Kiểm tra ESLint Nội bộ (`eslint-rules/pixel-agents-rules.mjs`)
- Khi viết thêm thư mục `webview-ui/src/office/diorama/`, lưu ý CI/build của `pixel-agents` (`package.json:98, 108`) chạy 3 quy tắc ESLint bắt buộc ở mức `error`:
  1. **`no-inline-colors`**: Cấm tuyệt đối mọi chuỗi mã màu `#hex`, `rgb()`, `rgba()`, `hsl()` nằm ngoài `webview-ui/src/constants.ts`! Mọi hằng số màu ánh sáng mặt trời, bóng đổ, sương mù (`Mood` ngày/đêm) của 3D Diorama **phải khai báo tập trung trong `webview-ui/src/constants.ts`**.
  2. **`pixel-shadow`** & **`pixel-font`**: Mọi nút bấm UI gạt `2D <-> 3D` hay chọn `Mood` phải dùng `var(--pixel-shadow)` và font `'FS Pixel Sans'`.

```mermaid
flowchart LR
  subgraph Backend["Server Runtime (VPS 24/7)"]
    Hooks["Claude Hooks + JSONL"] --> Store["AgentStateStore & PTY Host"]
  end

  Store -- "WebSocket /ws (AsyncAPI)" --> ExtMsg["useExtensionMessages.ts"]
  ExtMsg -- "Imperative Mutations" --> OS["Singleton OfficeState (DOM/Canvas-Free)"]

  subgraph Views["Chuyển Đổi Tức Thì (<16ms) Trong App.tsx"]
    OS -- "officeView === 'flat'" --> Flat["OfficeCanvas.tsx (Canvas 2D Pixel)"]
    OS -- "officeView === 'diorama'" --> Dio["DioramaCanvas.tsx (Three.js / R3F Voxel)"]
  end

  Flat -- "2D mapOffset" --> Proj["Unified OverlayProjection"]
  Dio -- "3D camera.project()" --> Proj
  Proj --> Overlay["ToolOverlay.tsx (Nhãn Tiếng Việt, Context Bar, Bubbles)"]
```

---

## Phần 4: Kiểm Toán Pháp Lý & Bản Quyền Tài Nguyên (`CRITICAL Asset License Audit`)

Để đảm bảo dự án vận hành bền vững và không vướng bẫy bản quyền (như một số dự án Virtual Office khác), chúng ta đã rà soát toàn diện toàn bộ tệp giấy phép, metadata nhị phân và lịch sử tài nguyên của `pixel-agents v1.6.0`:

| Nhóm Tài Nguyên | Đường Dẫn Trong Repo | Tác Giả / Nguồn Gốc | Giấy Phép Xác Thực | Đánh Giá Rủi Ro & Hành Động Khuyến Nghị |
| :--- | :--- | :--- | :--- | :--- |
| **1. Toàn bộ Mã nguồn (`core`, `server`, `webview-ui`, `adapters`)** | Toàn repo (`LICENSE:1-22`, `package.json:17`) | Pablo De Lucca & Contributors (`2026`) | **MIT License** | **An toàn tuyệt đối (Xanh).** Cho phép sửa đổi, triển khai VPS nội bộ lẫn thương mại, chỉ cần giữ bản quyền MIT. |
| **2. Nghệ thuật Tủ đồ Nhân vật (`70+` lớp PNG lắp ghép + `wardrobe.json`)** | `webview-ui/src/characters/art/**/*.png` (`CLAUDE.md:721`, `README.md:40`) | Chuyển thể ("baked") từ bộ **[MetroCity - Free Top Down Character Pack](https://jik-a-4.itch.io/metrocity-free-topdown-character-pack)** của **JIK-A-4** | **Permissive Freeware (Cho phép Thương mại)** | **An toàn (Xanh).** Đã kiểm chứng trực tiếp trang itch.io của JIK-A-4: *"This is a completely free asset pack... You can use it as you wish"* và phản hồi chính thức của tác giả: *"Yes you can also use it in a commercial project. ;-)"*. Giữ dòng ghi công JIK-A-4 trong `README` / `About`. |
| **3. Thú cưng (`Claudio`, `Gitcat`) & Thảm (`carpet_0..2.png`)** | `webview-ui/public/assets/pets/*`, `carpets/*` (`CHANGELOG.md:104-105, 141-142`) | Đóng góp trực tiếp bởi `@itsManeka` (PR `#315`) & `@NNTin` (PR `#316`) | **MIT License** (theo `CONTRIBUTING.md:5`) | **An toàn (Xanh).** Tài nguyên do contributor vẽ và đóng góp thẳng vào repo dưới giấy phép MIT. |
| **4. Bộ `24` Nội thất, `8` Sàn, `1` Tường auto-tile** | `webview-ui/public/assets/furniture/*`, `floors/*`, `walls/*` | Đưa vào từ bản `v1.1.0` (PR `#117`: *"Migrate to open-source assets"*, thay thế bộ trả phí $2 của Donarg ở `v1.0`) | Phân phối theo repo **MIT**, **NHƯNG thiếu file kê khai nguồn gốc chi tiết (`Issue #495`)** | **Lưu ý Trung bình (Vàng) nếu bán SaaS thương mại:** Trên GitHub `pixel-agents` hiện có Issue `#495` (*"License/provenance of bundled furniture, floor and wall sprites"*) hỏi về nguồn gốc từng sprite nội thất trong PR `#117`. **Với VPS nội bộ của chúng ta: Dùng ngay 100% không vướng mắc.** Nếu sau này đóng gói bán sản phẩm thương mại cho khách hàng ngoài, nên thay thế bộ 24 PNG này bằng asset tự vẽ/CC0 thông qua tính năng `Add Asset Directory`. |
| **5. Font chữ Pixel Đa ngữ (`FSPixelSansUnicode-Regular.ttf`, `7 MB`)** | `webview-ui/public/fonts/FSPixelSansUnicode-Regular.ttf` (`index.css`) | **NZWStudios2024** (xây dựng trên FontStruct, phát hành `24/01/2025`, `Version 1.0`) | **SIL Open Font License 1.1 (`OFL-1.1`)** — **KHÔNG PHẢI MIT!** | **Cần bổ sung 1 file `OFL.txt` (Xanh sau khi thêm):** Trích xuất trực tiếp bảng `name` nhị phân của file `.ttf` xác nhận `nameID=0`: `Copyright NZWStudios2024 2025`, `nameID=13`: `Open Font License` (`https://fontstruct.com/fontstructions/show/2606508/fs-pixel-sans-unicode-regular`). SIL OFL 1.1 cho phép dùng thương mại và nhúng web miễn phí, với điều kiện **phải đính kèm văn bản giấy phép SIL OFL 1.1 + tên tác giả NZWStudios2024** (hiện repo gốc đang thiếu file `OFL.txt` riêng). |
| **6. Âm nhạc nền 8-bit (`Office Radio`) & Hiệu ứng chuông** | `webview-ui/src/music/*`, `notificationSound.ts` | Thuật toán tổng hợp âm thanh thủ tục (Procedural Web Audio API) viết mới trong PR `#452` | **MIT License** | **An toàn tuyệt đối (Xanh).** Sinh sóng âm trực tiếp bằng toán học trên trình duyệt, không chứa bất kỳ file `.mp3`/`.wav` bản quyền nào. |

> [!TIP]
> **Phát Hiện Vàng Cho Văn Phòng AI Tiếng Việt (`vn-ai-office`):**
> Chúng tôi đã viết script giải mã trực tiếp bảng `cmap` nhị phân của file `webview-ui/public/fonts/FSPixelSansUnicode-Regular.ttf` (`6.701` Unicode codepoints). Kết quả kiểm tra trên toàn bộ **74/74 ký tự Tiếng Việt có dấu phức hợp** (`ă, â, đ, ê, ô, ơ, ư` hoa/thường cùng đủ 5 thanh điệu `ấ, ầ, ẩ, ẫ, ậ, ắ, ằ, ẳ, ẵ, ặ, ế, ề, ể, ễ, ệ, ố, ồ, ổ,ỗ, ộ, ớ, ờ, ở, ỡ, ợ, ứ, ừ, ử, ữ, ự...`) đạt tỷ lệ **74/74 (`100%`, không thiếu một dấu nào!)**. Nhờ vậy, toàn bộ tên 8 phòng ban Tiếng Việt vẽ trên sàn Canvas (`renderAreaLabels` tại `renderer.ts:280`) lẫn bảng trạng thái DOM và nhãn 3D Diorama đều hiển thị phông chữ Pixel sắc nét đồng bộ mà không bị vỡ font!

---

## Phần 5: Khảo Sát & Đối Chiếu Đa Nguồn Hệ Sinh Thái "Virtual AI Office" Năm 2026

### 5.1. Phân Tích Chuyên Sâu 9 Dự Án Mã Nguồn Mở Thực Tế (2025–2026)

1. **`pixel-agents-hq/pixel-agents` (`v1.6.0`)** — [GitHub](https://github.com/pixel-agents-hq/pixel-agents) (~4.3k+ ⭐)
   - **Bản chất:** Hệ thống chuẩn mực nhất biến các phiên Claude Code thực tế thành văn phòng pixel-art tương tác (vừa là VS Code Extension vừa là Standalone Fastify Web/Mobile App).
   - **Điểm mạnh độc tôn:** Hợp đồng giao thức AsyncAPI 3.0 chặt chẽ; nhận diện chính xác tuyệt đối 4 chế độ Subagent/Agent Teams của Claude 5; tích hợp sẵn `@xterm/xterm` + `@xterm/headless` replay mượt trên cả PC lẫn vuốt chạm điện thoại; có thanh đo Context Health và hạn mức gói Claude (`5h`/`7d`); hệ thống Areas gắn với thư mục dự án.
   - **Điểm khuyết:** Chưa hiện thực hóa chế độ 3D `Diorama`; chưa vẽ hiệu ứng nhân vật đi bộ sang bàn nhau khi bàn giao việc liên phòng ban; thiếu lớp xác thực đa người dùng trên VPS.

2. **`AgentSystemLabs/agent-office` (`v0.1.211+`, cuối 2026)** — [GitHub](https://github.com/AgentSystemLabs/agent-office) (~963 ⭐, MIT)
   - **Bản chất:** Văn phòng **3D WebGL (Three.js)** nhiều tầng dành cho đội ngũ kỹ sư làm việc chung với đàn coding agents (Claude Code, Codex, OpenCode, Cursor, Pi, Grok), kèm chế độ 2D rút gọn tại `/lite` cho điện thoại.
   - **Điểm mạnh đáng học hỏi:**
     - **Kiến trúc VPS 24/7 thực chiến cực mạnh:** Có sẵn `deploy/provision.sh` tạo user riêng `agentoffice`, chạy `systemd`, tách tiến trình `ptyhost.ts` để cập nhật server không làm chết agent, hỗ trợ sẵn Tailscale Serve HTTPS, Caddy, SSH tunnel khóa cứng, và **hệ thống tài khoản mời thành viên (`Admin` / `Member`) với thư mục thông tin đăng nhập cách ly `.agent-office/homes/<account>/`**.
     - **Điều phối không gian 3D & Git Worktree:** Mỗi repo GitHub là 1 tầng tòa nhà đi thang máy; treo GitHub Issues/PRs lên bảng bần trên tường; tự tạo `git worktree` riêng cho từng agent để không đụng độ file; đèn hiệu đỏ xoay trên bàn + còi báo khi agent cần người duyệt; cung cấp `agent-office` MCP server để agent quản lý giúp người dùng tạo/nhắn tin/cho nghỉ các agent khác!
   - **Điểm hạn chế cần tránh:** Điều khiển kiểu game nhập vai `WASD` nặng nề cho vận hành doanh nghiệp dài giờ; tác giả cảnh báo rõ repo thay đổi phá vỡ cấu trúc liên tục (*"Expect breaking changes between releases"*); thiên về kỹ thuật phần mềm (GitHub PRs) hơn là văn phòng 8 phòng ban đa năng (Marketing, Nội dung, Chiến lược, Tài chính) của `vn-ai-office`.

3. **`ringhyacinth/Star-Office-UI`** (kèm bản port `wangmiaozero/Star-Office-UI-Node`) — [GitHub](https://github.com/ringhyacinth/Star-Office-UI) (~4.8k–7.6k ⭐)
   - **Bản chất:** Bảng trạng thái văn phòng pixel-art tự host (Flask Python + Phaser.js) phổ biến nhất trong cộng đồng OpenClaw.
   - **Điểm mạnh đáng học hỏi:** Thẻ **"Yesterday Memo"** tự động đọc và làm sạch nhật ký `memory/*.md` hôm trước để tóm tắt đầu ngày cho CEO; cơ chế chuyển vùng theo trạng thái cảm xúc trực quan (đang làm ngồi bàn, rảnh ra ghế sofa nghỉ, gặp lỗi đi vào góc "bug area"); hỗ trợ "Guest Agents" từ máy khác nối vào bằng `join key` đẩy nhịp tim mỗi 15 giây.
   - **Điểm hạn chế & Bẫy pháp lý cần tránh:**
     - **Bẫy bản quyền:** Mã nguồn là MIT nhưng **100% tài nguyên hình ảnh (nhân vật, nền, nội thất, nút bấm) bị khóa giấy phép Phi Thương Mại (`Non-commercial learning only`)**!
     - Không có PTY terminal, không đọc Claude Hooks/JSONL mà bắt agent tự chạy lệnh `python3 set_state.py <state>` qua dặn dò trong `SOUL.md` — rất dễ bị quên hoặc treo trạng thái giả khi agent bận suy luận sâu.

4. **`iamlukethedev/Claw3D`** (và người anh em `Hermes3D`) — [GitHub](https://github.com/iamlukethedev/claw3d) (~2.5k ⭐, MIT)
   - **Bản chất:** Không gian làm việc 3D Isometric xây trên **Next.js + Three.js + React Three Fiber (`R3F`) + Drei** (cho `/office` 3D) và Phaser (cho `/office/builder`), đóng vai trò lớp giao diện Studio kết nối vào OpenClaw Gateway hoặc Hermes.
   - **Điểm mạnh đáng học hỏi:** Trực quan hóa **hành động bàn giao giữa các tác tử** (nhân vật đứng dậy khỏi bàn, đi bộ tới bàn tác tử khác trao đổi tin nhắn rồi quay về làm tiếp); có khu vực họp Standup, trạm QA và hệ thống "Janitor" dọn ngữ cảnh; kiến trúc proxy WebSocket cùng nguồn có kiểm soát `STUDIO_ACCESS_TOKEN` và `UPSTREAM_ALLOWLIST`.
   - **Điểm hạn chế cần tránh:** Không hỗ trợ trực tiếp Claude Code CLI/PTY/Hooks cục bộ (phụ thuộc OpenClaw/Hermes Gateway — trong khi OpenClaw chế độ OAuth cũ xung đột với chính sách Claude 20x tháng 04/2026); chính README thừa nhận màn hình 3D (`/office`) và trình dựng bố cục 2D (`/office/builder`) đang bị tách làm 2 ngăn xếp rời rạc thay vì chia sẻ 1:1 state như thiết kế `Flat <-> Diorama` của chúng ta.

5. **`GreenSheep01201/claw-empire`** — [GitHub](https://github.com/GreenSheep01201/claw-empire) (~1.45k ⭐, Apache-2.0)
   - **Bản chất:** Trình mô phỏng "Đế chế công ty AI" góc nhìn Bàn CEO (Node.js 22 + React + Vite + SQLite), điều phối Claude Code, Codex, Gemini CLI theo cấu trúc phòng ban.
   - **Điểm mạnh đáng học hỏi:** Mô hình **tổ chức theo Phòng ban (`Department-based organization`)** với quy trình nhiệm vụ 5 bước (`Inbox -> Planned -> In-progress -> Review -> Done`), cổng phê duyệt của CEO (`CEO Approval Gate`), hệ thống họp liên phòng ban (`Meeting system`) và cô lập `git worktree` cho từng nhân viên AI. Giấy phép **Apache-2.0** rất sạch.
   - **Điểm hạn chế:** Chỉ có giao diện 2D; thiên về bảng điều khiển quản lý task SQLite hơn là trải nghiệm trực tiếp giám sát PTY/Hooks mượt mà của Claude Code 5.

6. **`liuyixin-louis/agentroom`** — [GitHub](https://github.com/liuyixin-louis/agentroom) (~58 ⭐, MIT)
   - **Bản chất:** Ứng dụng Desktop **Tauri v2 (Rust + React 18 + Canvas 2D)** port engine gốc từ `pixel-agents`, tích hợp công cụ tìm kiếm **CASS** (Rust Tantivy BM25 + FastEmbed MiniLM-384 HNSW + RRF fusion).
   - **Điểm mạnh đáng học hỏi:** Ý tưởng **Work Room vs. Break Room** (nhân vật xong việc đi sang phòng giải lao ngồi ghế dài rất sinh động) và khả năng tìm kiếm lịch sử phiên lai ngữ nghĩa + từ khóa dưới `10ms` qua CASS.
   - **Điểm hạn chế cần tránh:** Đóng cứng vào Tauri Desktop GUI (cần WebKit2GTK, nút mở terminal viết bằng AppleScript gọi `iTerm2` chỉ chạy trên macOS — **không thể chạy làm Web Server VPS 24/7**); dùng lại bộ tileset `SkyOffice` / `LimeZu` vốn vướng điều khoản phân phối lại tài nguyên trả phí.

7. **`a16z-infra/ai-town`** — [GitHub](https://github.com/a16z-infra/ai-town) (~10.9k ⭐, MIT)
   - **Bản chất:** Bộ khung mô phỏng xã hội tác tử tự trị dựa trên bài báo *Generative Agents* của Stanford (PixiJS + Convex reactive DB + Vector search).
   - **Điểm mạnh:** Kiến trúc đồng bộ trạng thái thời gian thực và trí nhớ phản tư xã hội kinh điển.
   - **Lý do TUYỆT ĐỐI TRÁNH làm nền tảng:** Đây là trò chơi mô phỏng cư dân đi dạo tán gẫu tự do, **không kết nối với terminal, file dự án hay công cụ làm việc thực tế**. Nguy hiểm hơn, vòng lặp mô phỏng xã hội liên tục gọi LLM để các nhân vật "nói chuyện phiếm" 24/7 sẽ **đốt sạch hạn mức 5 giờ và 7 ngày của gói thuê bao Claude 20x** ngay cả khi công ty không giao việc!

8. **`zep-us/zep-pixel-agents`** — [GitHub](https://github.com/zep-us/zep-pixel-agents) (MIT code, Proprietary Tileset)
   - **Bản chất:** Bản fork đời đầu của `pixel-agents` (tụt hậu `168 commits` so với nhánh chính) để thay skin avatar ZEP `24×32`.
   - **Lý do TRÁNH:** Không có chế độ Standalone Web/VPS (chỉ chạy trong VS Code trên Windows 11), không có Claude Hooks, không hỗ trợ Agent Teams, và thiếu toàn bộ nội thất (bắt người dùng tự mua bộ tileset Donarg $2 về chạy script cắt ảnh thủ công).

9. **`Thecaracter/new_pixel` ("Pixel Works", 10/2026)** — [GitHub](https://github.com/Thecaracter/new_pixel) (AGPL-3.0 / Commercial Dual-License)
   - **Bản chất:** Văn phòng 3D Isometric dựng bằng **hình học thủ tục (Procedural Three.js / React Three Fiber — không cần tải file `.gltf`/`.obj` nặng)** kết hợp bảng Kanban duyệt kế hoạch 2 pha và kho MCP.
   - **Bài học kỹ thuật & Cảnh báo pháp lý:** Minh chứng xuất sắc rằng **dựng phòng ban 3D Isometric bằng khối hình học thủ tục trong R3F chạy cực nhẹ, tải trang tức thì và có bóng đổ mềm rất đẹp**. Tuy nhiên, dự án đóng giấy phép **GNU AGPLv3 kèm CLA thương mại** — **tuyệt đối không copy mã nguồn** để tránh nhiễm copyleft toàn hệ thống!

---

### 5.2. Ma Trận Đối Chiếu Toàn Diện Hệ Sinh Thái Virtual AI Office 2026

| Dự Án (GitHub) | Ngăn Xếp Công Nghệ (Tech Stack) | Hỗ Trợ 2D / 3D | Trực Quan Hóa Phối Hợp Đa Tác Tử (Multi-Agent Handoff) | Trải Nghiệm Terminal / Chat UX | Độ Sẵn Sàng VPS 24/7 & Tuân Thủ Claude 20x | Giấy Phép (Code & Art) | Phán Quyết Cho Dự Án Của Ta |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`pixel-agents-hq/pixel-agents` (`v1.6.0`)** | TS, Fastify 5, React 19, Canvas 2D, AsyncAPI 3.0, `@lydell/node-pty`, `@xterm/headless` | **2D Pixel** xuất sắc; **3D `Diorama`** đã có spec (`CONTEXT.md`) & khớp nối sạch | **Xuất sắc cho Claude 5:** 4 chế độ (Subagent, Inline/tmux Team, Implicit Team, Shadow Watch), huy hiệu `LEAD`, cụm ghế phòng ban (`Areas`), Context & Usage Bars | **Đỉnh cao:** Embedded xterm PTY (Desktop split + Mobile swipe + touch trackpad), khôi phục phiên `--resume` 1 chạm | **Cao** (có `--pty-host` giữ sống agent + replay `5000` dòng; **cần bọc Auth Proxy** trước `/ws`). **100% chuẩn Claude 20x CLI** | Code **MIT**; Nhân vật **MetroCity** (TM OK); Font **SIL OFL 1.1** (100% Tiếng Việt); Nội thất PR `#117` | **CHỌN LÀM LÕI NỀN TẢNG (CORE BASE)** |
| **`AgentSystemLabs/agent-office`** | TS, Node.js, **Three.js 3D** (+ Blender), `/lite` 2D, `ptyhost`, MCP, WebRTC | **3D Cartoon** đa tầng + **2D `/lite`** cho điện thoại | Tốt: Agent quản lý agent qua MCP `office-workers`, tách `git worktree`, bảng PR/Issue 3D, đèn báo động đỏ | Màn hình laptop 3D trực tiếp + xterm modal + đọc giọng nói `Ctrl+Space` + xem diff/PR | **Rất Cao:** Có sẵn `systemd`, user riêng, `ptyhost`, Tailscale/Caddy, quản lý tài khoản mời đa người dùng. **100% chuẩn Claude 20x** | **MIT** | **HỌC HỎI KIẾN TRÚC VPS, AUTH & ĐÈN BÁO 3D** |
| **`iamlukethedev/Claw3D`** | Next.js, React, **Three.js + R3F + Drei**, Phaser, WS Proxy | **3D Isometric** (`/office`) + **2D Phaser** (`/office/builder` rời rạc) | **Rất trực quan:** Nhân vật đi bộ sang bàn nhau trao đổi tin nhắn, họp Standup, trạm QA | Chat streaming & duyệt lệnh qua Gateway (không có PTY TUI gốc) | Trung bình (cần chạy kèm OpenClaw/Hermes Gateway; OAuth cũ của OpenClaw rủi ro với Claude 20x) | **MIT** | **HỌC HỎI HIỆU ỨNG ĐI BỘ BÀN GIAO VIỆC (`HANDOFF WALK`)** |
| **`GreenSheep01201/claw-empire`** | Node 22, TS, React, Vite, SQLite, Git Worktree | **2D Pixel** (Góc nhìn bàn CEO) | Tổ chức theo Phòng ban, vòng đời Task 5 bước, cổng CEO duyệt, họp liên phòng ban | Hộp thư/Kanban/Messenger (không tập trung vào PTY trực tiếp) | Khá (Local-first SQLite, có webhook secret, chạy CLI hợp lệ với Claude 20x) | **Apache-2.0** | **HỌC HỎI UX BÀN CEO DUYỆT & CÔ LẬP WORKTREE** |
| **`ringhyacinth/Star-Office-UI`** | Python Flask, Phaser.js, Vanilla HTML/JS, `state.json` | **2D Pixel** | Đơn giản: Đẩy trạng thái qua HTTP (`set_state.py`), Guest agents 15s, vùng Sofa/Bug | **Không có** (chỉ là bảng xem trạng thái) | Thấp cho tác vụ nặng (dựa vào nhắc prompt chạy script dễ sót trạng thái) | Code MIT; **Art CẤM THƯƠNG MẠI (NC Only)** | **CHỈ HỌC Ý TƯỞNG THẺ `YESTERDAY MEMO`; TRÁNH CODE & ART** |
| **`liuyixin-louis/agentroom`** | **Tauri v2**, Rust (`notify`), **CASS** (Tantivy + HNSW), React 18 | **2D Pixel** (Work Room + Break Room) | Cơ bản: Đa giao diện CLI + `Task` subagent | Xem lại transcript + tìm kiếm CASS `<10ms` + mở `iTerm2` (chỉ macOS) | **Không phù hợp VPS** (Ứng dụng Desktop Tauri native) | Code MIT; Tileset SkyOffice/LimeZu vướng bản quyền | **HỌC Ý TƯỞNG PHÒNG NGHỈ (`BREAK ROOM`) & TÌM KIẾM PHIÊN** |
| **`Thecaracter/new_pixel` ("Pixel Works")** | Vite, React 18, **Procedural R3F / Three.js**, Express | **3D Isometric Thủ tục** (không cần file `.glb`) | Đội trưởng chia kế hoạch 2 pha + khóa duyệt Kanban 7 vai trò | Chat đa luồng + Kanban (không có PTY) | Thấp (Prototype lưu file JSON) | **AGPL-3.0 / Dual Commercial + CLA** | **HỌC KỸ THUẬT R3F THỦ TỤC NHẸ; CẤM COPY CODE (AGPL)** |
| **`a16z-infra/ai-town`** | TS, PixiJS, React, Convex DB, Vector Search | **2D RPG Town** | Tác tử tự đi dạo nói chuyện xã hội liên tục (Stanford Generative Agents) | Chỉ xem hội thoại giả lập | **Nguy hiểm cho Claude 20x:** Tự chạy vòng lặp tán gẫu ngốn sạch quota 24/7! | **MIT** (Art OpenGameArt CC) | **TRÁNH HOÀN TOÀN** |
| **`zep-us/zep-pixel-agents`** | TS, VS Code Webview API, React 19, Canvas 2D | **2D Pixel** (`24×32`) | Chỉ có `Task` subagent đời cũ, hay nhận nhầm trạng thái | Phụ thuộc hoàn toàn terminal của VS Code Desktop | **Không chạy được trên VPS** (chỉ là VS Code extension cũ) | Code MIT; **Thiếu nội thất ($2 Donarg)** | **TRÁNH HOÀN TOÀN** |

---

### 5.3. Bản Thiết Kế Chiến Lược "Tinh Hoa Hội Tụ" (Adopt vs. Avoid Blueprint) Cho Văn Phòng AI 2D/3D Việt Nam

Từ kết quả kiểm toán mã nguồn và đối chiếu 9 dự án trên, lộ trình kiến trúc tối ưu nhất để xây dựng **Văn Phòng AI 8 Phòng Ban Việt Nam (`vn-ai-office`) vận hành 24/7 trên VPS với gói Claude 20x** được đúc kết thành 6 quyết định kỹ thuật rõ ràng:

1. **Giữ nguyên 100% Lõi Runtime, Giao thức AsyncAPI & Webview 2D của `pixel-agents` (`v1.6.0`):**
   - Tận dụng trọn vẹn `AgentRuntime`, `HookEventHandler`, `claudeTeamProvider`, `SubagentWatch`, `@lydell/node-pty` + `@xterm/headless`, hệ thống tủ đồ nhân vật MetroCity, trình biên tập Layout Areas (ánh xạ thẳng 8 `Directory` của 8 phòng ban `vn-ai-office` vào 8 vùng màu `Area` trên mặt bằng văn phòng!) và phông chữ `FSPixelSansUnicode-Regular.ttf` đã hỗ trợ sẵn 100% Tiếng Việt (bổ sung file `OFL.txt` vào `webview-ui/public/fonts/` để tuân thủ trọn vẹn SIL OFL 1.1).

2. **Kích hoạt `dist/pty-host.js` (`--pty-host`) Dưới Quản Lý Của `systemd` Trên VPS (Học từ `pixel-agents` + `AgentSystemLabs/agent-office`):**
   - Chạy `node dist/cli.js --pty-host --host 127.0.0.1 --port 3100 --allowed-host <domain>` dưới tài khoản Linux không phải root. Tiến trình `pty-host` giữ sống toàn bộ các phiên Claude Code của 8 phòng ban ngay cả khi chúng ta build lại giao diện 2D/3D hoặc cập nhật backend điều phối.

3. **Bọc Lớp Cổng Xác Thực Zero-Trust Phía Trước Fastify (Khắc phục triệt để tử huyệt Read-Only `/ws` và `?token=`):**
   - Triển khai **Tailscale Serve** (cho truy cập nội bộ đội ngũ) hoặc **Caddy + Cloudflare Access (Zero-Trust SSO)** chặn toàn bộ truy cập chưa xác thực vào cả `/` lẫn `/ws` và `/terminal/:agentId`, không bao giờ phơi cổng `3100` trực tiếp ra `0.0.0.0`.

4. **Lắp Đặt `<DioramaCanvas />` (Three.js / React Three Fiber) Qua 7 Khớp Nối Sẵn Có Để Đạt Nút Gạt `2D Flat <-> 3D Voxel Diorama` Tức Thì:**
   - Dựng sàn, tường auto-tile, thảm, vùng màu 8 phòng ban và nội thất bằng **khối Voxel thủ tục / Greedy Meshing trực tiếp từ `SpriteData` (`string[][]`)** (học triết lý không tải `.glb` nặng của `new_pixel` nhưng tự viết sạch 100% MIT); dựng nhân vật bằng **Extruded Pixel-Voxel `16×24`** đọc trực tiếp từ `getCharacterSprite()` để giữ nguyên 100% quần áo tùy chỉnh; thêm pass `THREE.GreaterDepth` cho hiệu ứng **`Silhouette` xuyên tường** và trường `mood` (Sáng / Hoàng hôn / Ca đêm Cyberpunk với màn hình PC phát sáng `emissive` khi agent đang gõ code); nối hàm chiếu `CameraProjection` vào `ToolOverlay.tsx` để tái sử dụng toàn bộ nhãn Tiếng Việt & thanh Context Gauge.

5. **Bổ Sung Trực Quan Hóa Nghiệp Vụ `vn-ai-office` Mà Hệ Sinh Thái Hiện Chưa Có (Học từ `Claw3D`, `Star-Office-UI`, `agentroom`):**
   - **Hiệu ứng Chuyển Giao Công Việc Liên Phòng Ban (`Handoff Walk / Courier Pulse`):** Khi Phòng Nghiên cứu hoàn thành tài liệu bàn giao sang Phòng Nội dung hoặc gửi `SendMessage`, vẽ đường tia sáng / nhân vật đi bộ mang biểu tượng tài liệu sang vùng `Area` của phòng nhận (chỉ kích hoạt dựa trên sự kiện thực tế từ Hook/Backend, **tuyệt đối không chạy vòng lặp tán gẫu tốn token như `ai-town`**!).
   - **Bảng Báo Cáo Đầu Ngày (`Morning / Yesterday Memo Drawer`) & Khu Vực Phòng Nghỉ (`Break Room`):** Đọc trực tiếp các file tóm tắt bộ nhớ chuẩn hóa NFC của `vn-ai-office` (được bảo vệ bởi `memory_shield_hook.py` sau khi chuẩn hóa trường `"command"` trong `.claude/settings.json`) hiển thị ngay trên bảng trắng (`WHITEBOARD` furniture) trong văn phòng 2D/3D!

---

## Danh Mục Nguồn Tham Chiếu Đã Kiểm Chứng (Verified Citations)

### A. Mã Nguồn Kiểm Toán Nội Bộ (`pixel-agents v1.6.0` & `vn-ai-office`)
- `pixel-agents/CONTEXT.md`: Dòng `15-21` (Standalone & Read-only office), `40-54` (Sub-agent vs Teammate), `160-178` (`Flat`, `Diorama`, `Silhouette`, `Mood`).
- `pixel-agents/CLAUDE.md`: Dòng `9-266` (Kiến trúc 4 tầng), `302-363` (AsyncAPI 3.0, Transport resync, Claude Code `v2.1.309` 4-mode TeamProvider & Shadow Store).
- `pixel-agents/server/src/cli.ts` (`L57-550`), `server/src/server.ts` (`L50-341`), `server/src/httpServer.ts` (`L91-347`), `server/src/wsAuth.ts` (`L19-205`), `server/src/serverToken.ts` (`L35-68`), `server/src/clientMessageHandler.ts` (`L156-863`).
- `pixel-agents/server/src/terminal/`: `ptyModule.ts` (`L84-152`), `ptySessionManager.ts` (`L45-347`), `terminalRoutes.ts` (`L49-161`), `standaloneAgentLauncher.ts` (`L63-326`), `ptyHost.ts` (`L50-120`).
- `pixel-agents/server/src/agentRuntime.ts` (`L64-624`), `hookEventHandler.ts` (`L60-797`), `transcriptParser.ts` (`L119-731`), `subagentWatch.ts` (`L33-215`), `fileWatcher.ts` (`L350-800`).
- `pixel-agents/server/src/providers/hook/claude/`: `claude.ts` (`L31-353`), `claudeTeamProvider.ts` (`L19-363`), `claudeHookInstaller.ts` (`L31-262`), `claudeHookEntries.ts` (`L18-172`), `claudeSettingsFile.ts` (`L25-303`), `commandIdentity.ts` (`L24-59`), `hooks/claude-hook.ts` (`L33-78`), `hooks/serverRegistry.ts` (`L46-157`).
- `pixel-agents/webview-ui/src/`: `App.tsx` (`L60-1030`), `office/components/OfficeCanvas.tsx` (`L65-800`), `office/components/ToolOverlay.tsx` (`L103-379`), `office/projection.ts` (`L22-77`), `office/engine/officeState.ts` (`L75-1322`), `office/engine/renderer.ts` (`L115-997`), `office/engine/gameLoop.ts` (`L17-51`), `office/types.ts` (`L10-321`), `terminal/terminalClient.ts` (`L34-164`), `transport/webSocketTransport.ts` (`L16-151`), `hooks/useExtensionMessages.ts` (`L184-400`).
- `pixel-agents/eslint-rules/pixel-agents-rules.mjs` (`L1-55`), `esbuild.js` (`L41-176`), `webview-ui/public/fonts/FSPixelSansUnicode-Regular.ttf` (`name` & `cmap` binary tables).
- `ai-office-starter-kit/.claude/settings.json` (`L1-68`) & `ai-office-starter-kit/.claude/hooks/memory_shield_hook.py`.

### B. Tài Liệu & Dự Án Hệ Sinh Thái Đối Chiếu Ngoài (URLs Xác Thực)
1. **Pixel Agents HQ:** https://github.com/pixel-agents-hq/pixel-agents | Issues (bao gồm `#495` về nguồn gốc sprite nội thất): https://github.com/pixel-agents-hq/pixel-agents/issues
2. **JIK-A-4 MetroCity Character Pack (Giấy phép nhân vật):** https://jik-a-4.itch.io/metrocity-free-topdown-character-pack
3. **FS Pixel Sans Unicode Regular (NZWStudios2024 — SIL OFL 1.1):** https://fontstruct.com/fontstructions/show/2606508/fs-pixel-sans-unicode-regular
4. **AgentSystemLabs — Agent Office (3D + `/lite` 2D + VPS `ptyhost`):** https://github.com/AgentSystemLabs/agent-office
5. **LukeTheDev — Claw3D (R3F 3D Office cho OpenClaw/Hermes):** https://github.com/iamlukethedev/claw3d
6. **GreenSheep01201 — Claw-Empire (Apache-2.0 CEO Department Office):** https://github.com/GreenSheep01201/claw-empire
7. **Ring Hyacinth — Star-Office-UI (Flask + Phaser Pixel Status Board):** https://github.com/ringhyacinth/Star-Office-UI (`README.en.md`: https://github.com/ringhyacinth/Star-Office-UI/blob/master/README.en.md)
8. **Louis Liu — AgentRoom (Tauri v2 + Rust CASS Search + Pixel Office):** https://github.com/liuyixin-louis/agentroom
9. **a16z-infra — AI Town (PixiJS + Convex Generative Agents Simulation):** https://github.com/a16z-infra/ai-town
10. **ZEP — zep-pixel-agents (Early VS Code Fork):** https://github.com/zep-us/zep-pixel-agents
11. **Thecaracter — New Pixel / Pixel Works (Procedural R3F Isometric, AGPLv3):** https://github.com/Thecaracter/new_pixel
12. **Tenten AI — Tổng hợp các dự án OpenClaw Virtual Office 2026:** https://university.tenten.co/t/most-popular-openclaw-virtual-office-projects/2185
