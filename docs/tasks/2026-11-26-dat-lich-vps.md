# Giao việc: Agent tự tìm đối thủ + bản tin ngày, log chạy chuỗi, `vp doctor`, script đặt lịch trên VPS Windows

Đợt bộ lệnh `/vp-` (tới commit `b42dc37`) đã xong và được review. Làm đợt này trên nền đó.

Đọc trước:
- `CLAUDE.md`
- `docs/intent/tang-1-claude-dang-bai-ads.md` — **đặc biệt phần "Bổ sung 26/11/2026", mục B**
- `docs/runbook/chay-thu-vps.md` (các lệnh ở đây phải khớp sổ tay này)

Quy tắc chung:
- Mỗi mục 1 commit, không push, không sửa hay commit thư mục `docs/`.
- Không đụng logic cổng chặn, quyền tự động, trần Ads, trực gác, ngoài những chỗ ghi rõ.

---

## 1. Agent `doi-thu` tự tìm đối thủ (thay cho việc chủ nhập danh sách)

Hiện `/vp-chay` ghi là đọc "danh sách đối thủ của brand", nhưng repo chưa lưu danh sách này ở đâu. Chủ dự án muốn **agent tự tìm, 100% tự động**.

### Dữ liệu
File `workspace/brands/<slug>/competitors.json`, schema zod:
```
targets: [{ url, label, addedAt, addedVia: "AUTO_DISCOVERY" | "OWNER_UI" | "SETUP" | "MANUAL_CMD",
            query?, reason?, quote?, sourcePath? }]
excluded: [{ url | domain, excludedAt, via: "OWNER_UI" | "TELEGRAM_OWNER" }]
lastDiscoveryAt: string | null
```
- Tối đa 5 đối thủ đang theo dõi.
- Mục trong `excluded` (chủ đã gạch) **không bao giờ** được agent thêm lại.

### Tool MCP
- `competitors_list` (chỉ đọc).
- `competitors_discovery_due`: trả `true` nếu chưa từng tìm, hoặc lần tìm gần nhất đã quá 7 ngày, hoặc số đối thủ hợp lệ < 3.
- `competitors_discovery_submit({ candidates: [{ url, label, query, reason, quote }] })`. Code kiểm từng ứng viên, loại cái không đạt và ghi lý do:
  - URL qua bộ chặn SSRF và đọc được bằng `readPublicPage` (lưu bản chụp vào `sources/competitors/`);
  - `quote` (≥ 20 ký tự, ≥ 4 từ) nằm nguyên văn trong trang đó;
  - không phải domain của chính brand (lấy từ SSOT / kết nối brand);
  - không nằm trong `excluded`;
  - không thuộc danh sách domain loại trừ: sàn TMĐT, mạng xã hội, trang tin tức, trang tổng hợp. Danh sách để trong config, có mặc định hợp lý, ví dụ `shopee.vn`, `lazada.vn`, `tiki.vn`, `facebook.com`, `zalo.me`, `youtube.com`, `tiktok.com`, các báo điện tử lớn;
  - mỗi domain chỉ 1 mục;
  - tổng không quá 5.

  Kết quả ghi `addedVia: "AUTO_DISCOVERY"`, cập nhật `lastDiscoveryAt`, báo Telegram danh sách mới.
- `competitors_add` dùng cho `/vp-doithu <url> --luu`, ghi `addedVia: "MANUAL_CMD"`.
- Gạch đối thủ chỉ làm trên giao diện văn phòng (session token) hoặc Telegram của chủ (`/bodoithu <domain>`); mục bị gạch chuyển vào `excluded`. MCP **không** có tool gạch hay bỏ gạch.

### Subagent `.claude/agents/doi-thu.md`
- Thêm tool `WebSearch` và 3 tool MCP ở trên.
- Quy trình:
  - nếu `competitors_discovery_due` trả `true` thì đọc Brand Bible qua `content_context`, lập 3–6 truy vấn theo ngành + sản phẩm + khu vực, tìm, chọn ứng viên rồi nộp `competitors_discovery_submit`;
  - sau đó đọc lại trang đối thủ đã biết (chỉ phân tích khi sha256 đổi).
- Không bao giờ bịa URL. Đối thủ chỉ có Fanpage/Zalo thì ghi chú trong báo cáo là "không đọc tự động được", không thêm vào danh sách.

### `/vp-setup`
Không hỏi URL đối thủ nữa. Cuối buổi setup gọi subagent `doi-thu` chạy lần tìm đầu tiên.

## 2. Subagent mới `tin-tuc`: bản tin ngành mỗi ngày

### Subagent `.claude/agents/tin-tuc.md`
- Tools: `WebSearch`, `mcp__vanphongai-mcp__content_context`, `mcp__vanphongai-mcp__news_brief_due`, `mcp__vanphongai-mcp__news_submit_brief`.
- Mỗi ngày 1 lần (khi `news_brief_due` trả `true`): đọc Brand Bible, lập 3–5 truy vấn tin ngành trong 7 ngày gần nhất (xu hướng, mùa vụ, chính sách, sự kiện liên quan khách hàng mục tiêu), chọn 3–7 tin, nộp `news_submit_brief`.

### Tool MCP `news_submit_brief({ items: [{ url, title, publishedAt, quote, summary, angle }] })`
Code kiểm từng tin:
- đọc trang bằng `readPublicPage`, `quote` (≥ 20 ký tự, ≥ 4 từ) nằm nguyên văn trong trang;
- `publishedAt` trong 7 ngày gần nhất;
- `summary` ≤ 300 ký tự, `quote` ≤ 300 ký tự (không chép bài);
- nguồn không nằm trong danh sách nguồn chủ đã gạch.

Gắn cờ cho từng tin:
- **Tin nhạy cảm** (từ khóa cấu hình được: tai nạn, tử vong, qua đời, thiên tai, bão lũ, động đất, hỏa hoạn, chiến tranh, bầu cử, chính trị…) → `usableForContent: false`.
- **Tin có số liệu sức khỏe / y tế:** nguồn không nằm trong danh sách nguồn chính thống (cấu hình được, mặc định `*.gov.vn`, `who.int`) → `usableForNumbers: false`.

Lưu `sources/news/<YYYY-MM-DD>.md` (bản chụp các trang) và `campaigns/news-briefs/<YYYY-MM-DD>.json` (kết quả kiểm). Báo Telegram tóm tắt bản tin.

### Liên quan
- `news_brief_due`: `true` nếu hôm nay (UTC+07:00) chưa có bản tin.
- `content_context` trả thêm bản tin mới nhất, **chỉ các tin `usableForContent: true`**. Tin `usableForNumbers: false` thì gửi kèm cờ để `noi-dung` không dùng số liệu.
- Chủ gạch nguồn tin trên giao diện hoặc Telegram (`/bonguon <domain>`).

## 3. Mở `WebSearch` đúng chỗ khi chạy tự động (`scripts/run-tang1.ps1`, `.claude/`)

- Thêm `WebSearch` vào `--tools` và `--allowedTools` của script. **Không** thêm `WebFetch`, `Bash`, `Read`, `Write`, `Edit`.
- `noi-dung`, `dang-bai`, `quang-cao` **không** có `WebSearch` trong frontmatter `tools`. Lệnh `/vp-chay` ghi rõ: bộ điều phối không tự tìm kiếm, chỉ giao cho `doi-thu` và `tin-tuc`.
- Thứ tự trong `/vp-chay`: `doi-thu` → `tin-tuc` → `noi-dung` → `dang-bai` → `quang-cao`. Dừng sớm khi đối thủ không đổi, đã có bản tin hôm nay, không có dữ liệu Ads mới và không có lệnh mới của chủ.
- **Kiểm và ghi vào README** (không đoán):
  - `WebSearch` có dùng được với Claude Code đăng nhập gói Max khi chạy `claude -p` không;
  - có bị giới hạn theo khu vực không;
  - subagent có kế thừa quyền `--allowedTools` của phiên chính không.

  Nếu `WebSearch` không dùng được thì `doctor` báo `LỖI` rõ ràng và `/vp-chay` ghi lý do vào báo cáo. **Không** tự chuyển sang cách khác; chủ dự án sẽ quyết định có dùng dịch vụ tìm kiếm có API key hay không.
- Giới hạn tần suất bằng code: tìm đối thủ tối đa 1 lần / 7 ngày (trừ khi < 3 đối thủ hợp lệ), bản tin tối đa 1 lần / ngày. Code không đếm được từng lượt `WebSearch` bên trong Claude, nên giới hạn số truy vấn mỗi lần (≤ 6) ghi trong file subagent.

## 4. Log và khóa chạy cho `scripts/run-tang1.ps1`

- Ghi toàn bộ stdout và stderr mỗi lần chạy vào `workspace/logs/vp-chay-YYYYMMDD-HHmmss.log` (UTF-8).
  - Trước khi ghi, che secret: `EAA...`, token Telegram, `sk-...`, `access_token=...`.
  - Giữ 30 file gần nhất.
- Ghi `workspace/.runs/last-vp-chay.json`: `{ startedAt, finishedAt, exitCode, dryRun, logPath }`. `report_summary` đọc file này.
- Khóa 1 phiên bằng `workspace/.runs/vp-chay.lock`. Đang có phiên thì thoát mã 3. Khóa cũ hơn 2 giờ được coi là chết và bị gỡ.
- Tham số `-TimeoutMinutes` (mặc định 90). Quá giờ thì dừng tiến trình `claude`, ghi `exitCode = 124`.
- Mã thoát: `0` thành công, `1` lỗi chung, `2` thiếu `claude.exe` hoặc chưa đăng nhập, `3` đang có phiên khác, `124` quá giờ.
- Lỗi khác 0 và Telegram đã cấu hình → gửi 1 tin ngắn cho chủ (qua lệnh CLI, không gọi Claude).

## 5. `npm run vp -- doctor`: kiểm tra trước khi chạy

Lệnh chỉ đọc, in bảng `ĐẠT` / `LỖI` / `CẢNH BÁO` kèm cách sửa bằng tiếng Việt. Mã thoát khác 0 nếu có `LỖI`. Kiểm lần lượt:
1. Node ≥ 22; `.mcp.json` tồn tại và chỉ có `vanphongai-mcp`.
2. Claude: tìm thấy `claude.exe`, đã đăng nhập (`claude-selftest`). Có thêm **1 lượt kiểm `WebSearch`**: `claude -p` chỉ mở `--tools WebSearch`, hỏi một truy vấn vô hại, kiểm có kết quả. Cờ `--skip-claude` bỏ qua cả 2 lượt này.
3. Múi giờ máy là UTC+07:00. Khác thì `CẢNH BÁO`.
4. Brand đang mở có `ssot/` và `autonomy.json`.
   - `competitors.json` chưa có hoặc < 3 đối thủ → `CẢNH BÁO` "sẽ tự tìm ở lần chạy tới".
   - Chưa có bản tin hôm nay → chỉ thông tin.
5. All1 Browser trả lời ở endpoint đã cấu hình. Profile của brand có `browserType = chrome` và `health = live`.
6. Meta (nếu brand bật autoAds hoặc có cấu hình Ads): `GET /<metaMarketingApiVersion>/me?fields=id` và đọc `currency` của tài khoản quảng cáo. **Không in token.**
7. Telegram: `getMe` của bot; `ownerChatId` không rỗng.
8. Agent cũ đang bật lịch khi `llmProvider = CLAUDE_CODE` → `CẢNH BÁO`.
9. Quyền tự động: in tóm tắt (tự đăng, `maxPostsPerDay`, tự Ads, trần ngày, trần tổng, ngày kết thúc).

## 6. `scripts/register-schedule.ps1`: đặt lịch bằng Windows Task Scheduler

Tham số: `-Times "08:00","15:00"` (mặc định), `-DryRun`, `-Unregister`, `-SkipOffice`.

Đăng ký cho **người dùng hiện tại**, chỉ chạy khi đang đăng nhập (`LogonType Interactive`, `RunLevel Limited`). **Không lưu mật khẩu, không dùng "Run whether user is logged on or not"**, vì All1 Browser và phiên đăng nhập Claude gắn với phiên Windows của người dùng.

Hai task:
1. `VanPhongAI-Office`:
   - chạy khi đăng nhập: `npm run office` (không mở trình duyệt), cửa sổ ẩn, thư mục làm việc là repo;
   - khởi động lại khi lỗi (3 lần, cách 1 phút); không giới hạn thời gian.
2. `VanPhongAI-VpChay`:
   - chạy hằng ngày theo `-Times`: `powershell -ExecutionPolicy Bypass -File <repo>\scripts\run-tang1.ps1` (thêm `-DryRun` nếu đăng ký với `-DryRun`);
   - `StartWhenAvailable`, `MultipleInstances IgnoreNew`, `ExecutionTimeLimit` 2 giờ.

Trước khi đăng ký: chạy `npm run vp -- doctor --skip-claude`; có `LỖI` thì dừng. Cảnh báo nếu múi giờ không phải UTC+07:00.

Sau khi đăng ký: in bảng task và lần chạy kế tiếp, kèm nhắc "Khi rời VPS hãy Disconnect Remote Desktop, KHÔNG Sign out".

`-Unregister` gỡ cả 2 task, không xóa dữ liệu.

## 7. Tài liệu

- README: mục ngắn trỏ tới `docs/runbook/chay-thu-vps.md`; liệt kê `doctor`, `register-schedule.ps1`, subagent `tin-tuc`, cơ chế tự tìm đối thủ, và kết quả kiểm `WebSearch` ở mục 3.
- Nếu tên lệnh hoặc tham số thực tế khác sổ tay thì **báo lại trong báo cáo**. Không tự sửa `docs/`.

## Test bắt buộc

**Đối thủ**
1. `competitors_discovery_submit`:
   - loại URL nội bộ / `file://` / cổng lạ;
   - loại quote không có trong trang;
   - loại domain của chính brand, domain trong `excluded`, domain sàn TMĐT hay mạng xã hội;
   - mỗi domain chỉ 1 mục, tổng ≤ 5; ghi `AUTO_DISCOVERY`.
2. Đối thủ đã bị chủ gạch, nộp lại → bị loại với lý do `EXCLUDED_BY_OWNER`.
3. `competitors_discovery_due`: `true` khi chưa từng tìm, khi quá 7 ngày, khi < 3 đối thủ; ngược lại `false`.
4. Không có tool MCP nào gạch hay bỏ gạch đối thủ (quét danh sách tool).

**Bản tin**

5. `news_submit_brief`:
   - loại tin quote không khớp, tin quá 7 ngày;
   - cắt hoặc từ chối `summary` / `quote` > 300 ký tự;
   - tin có từ khóa nhạy cảm → `usableForContent: false`;
   - tin y tế từ nguồn ngoài danh sách chính thống → `usableForNumbers: false`.
6. `content_context` chỉ trả tin `usableForContent: true`.
7. `news_brief_due` theo ngày UTC+07:00.

**Quyền và script**

8. Frontmatter: chỉ `doi-thu` và `tin-tuc` có `WebSearch`; `noi-dung`, `dang-bai`, `quang-cao` không có.
9. `scripts/run-tang1.ps1` có `WebSearch` trong `--tools`, **không** có `WebFetch`, `Bash`, `Read`, `Write`, `Edit`; vẫn có `--strict-mcp-config`.
10. Log che `EAA` + 20 ký tự, `sk-` + 20 ký tự, `access_token=abc`; chỉ giữ 30 file.
11. Khóa chạy: lock mới → thoát mã 3; lock cũ hơn 2 giờ → gỡ và chạy tiếp.
12. `doctor`:
    - thiếu `autonomy.json` → `LỖI`;
    - múi giờ khác UTC+07:00 → `CẢNH BÁO`;
    - < 3 đối thủ → `CẢNH BÁO`;
    - output không chứa token (dùng chuỗi giả lập).
13. `register-schedule.ps1` (kiểm tĩnh): có `LogonType Interactive`, `StartWhenAvailable`, `IgnoreNew`; không có `-Password`, không có `RunLevel Highest`. Không đăng ký task thật trong test.
14. Test cũ vẫn qua.

## Điều kiện hoàn thành

- `npx tsc --noEmit` sạch, `npx vitest run` qua 5 lần liên tiếp.
- Chạy `npm run vp -- doctor --skip-claude` trên máy dev, dán kết quả vào báo cáo.
- Không sửa `ssot/`, `skills/*/SKILL.md`, CLAUDE.md, thư mục `docs/`.
- Báo lại: commit theo mục, file đã đổi, kết quả 5 lần test, kết quả `doctor`, kết quả kiểm `WebSearch` (mục 3), và những chỗ làm khác file này kèm lý do.
