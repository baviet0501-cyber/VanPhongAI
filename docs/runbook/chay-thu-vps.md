# Sổ tay chạy thử VanPhongAI trên VPS Windows

Mục tiêu: đưa chuỗi **Setup → Đối thủ → Nội dung → Đăng bài chữ → Ads** lên VPS Windows, chạy thử an toàn từng bước, rồi bật lịch chạy 1 tuần cho sếp xem.

Bản chốt mục tiêu: [`docs/intent/tang-1-claude-dang-bai-ads.md`](../intent/tang-1-claude-dang-bai-ads.md).

> Sổ tay này dùng bộ lệnh `/vp-setup`, `/vp-chay`, `/vp-baocao`, `/vp-doithu`, `/vp-dung` (đã xong, commit `b42dc37`).
> Các phần sau nằm trong đợt `docs/tasks/2026-11-26-dat-lich-vps.md`: **agent tự tìm đối thủ**, **bản tin ngành mỗi ngày (`tin-tuc`)**, `doctor`, log và script đặt lịch.
> - Trước khi đợt đó xong vẫn test tay được Phần A–F, nhưng phải tự truyền URL đối thủ (xem ghi chú ở Phần F) và bỏ qua `doctor`.
> - Phần G (chạy cả tuần) chỉ làm sau khi đợt đó xong.

---

## Phần A — Trên máy hiện tại (trước khi lên VPS)

1. Commit thư mục `docs/` (nếu muốn VPS có sổ tay này).
2. Đẩy code lên GitHub. Hiện `main` đang đi trước `origin` nhiều commit chưa push:
   ```powershell
   git status -sb
   ```
   ```powershell
   git push origin main
   ```
3. Chuẩn bị sẵn các thông tin sau (không gửi qua chat, chỉ nhập trên VPS):
   - Tài khoản Claude gói **Max** (để `/login`).
   - Tài khoản Facebook quản trị Fanpage thử nghiệm (Fanpage có tài khoản quảng cáo).
   - **Page ID**, **Ad Account ID** (`act_...`).
   - **Access token Meta**: nên tạo **System User token** trong Business Manager (token người dùng thường hết hạn sau khoảng 60 ngày), với quyền tối thiểu `ads_management`, `ads_read` và quyền đọc Page theo tài liệu Meta. Phương thức thanh toán của tài khoản quảng cáo do chủ tự thiết lập trên Meta.
   - Bot Telegram (token bot) và **chat ID của chủ** (để nhận báo cáo và dùng `/dung`).
   - **Không cần chuẩn bị danh sách đối thủ.** Agent `doi-thu` tự tìm đối thủ có website cùng ngành, cùng khu vực dựa trên Brand Bible.

## Phần B — Chuẩn bị VPS Windows

1. Cấu hình gợi ý: Windows Server 2019/2022 hoặc Windows 10/11, RAM ≥ 8 GB (Chrome + Node + Claude), ổ trống ≥ 30 GB.
2. **Múi giờ** đặt `(UTC+07:00) Bangkok, Hanoi, Jakarta`. Trần Ads theo ngày và giờ chạy lịch đều tính theo múi giờ máy.
   ```powershell
   Set-TimeZone -Id "SE Asia Standard Time"
   ```
3. Tắt chế độ ngủ hoặc ngắt màn hình của VPS:
   ```powershell
   powercfg /change standby-timeout-ac 0
   ```
4. Cài Git và Node.js LTS (≥ 22):
   ```powershell
   winget install -e --id Git.Git
   ```
   ```powershell
   winget install -e --id OpenJS.NodeJS.LTS
   ```
5. Mở PowerShell mới, tải code:
   ```powershell
   git clone https://github.com/T-Thanh-An-Group/VanPhongAI.git C:\VanPhongAI
   ```
   ```powershell
   cd C:\VanPhongAI; npm install
   ```
   ```powershell
   Copy-Item .mcp.json.example .mcp.json
   ```

## Phần C — Claude Code (gói Max)

1. Cài Claude Code theo hướng dẫn chính thức của Anthropic. Ưu tiên bản cài native, có file `claude.exe` trong `%USERPROFILE%\.local\bin`.
2. Đăng nhập:
   ```powershell
   claude
   ```
   Gõ `/login`, đăng nhập tài khoản Max, rồi thoát.
3. Kiểm tra: kết quả phải là `"ok": true`.
   ```powershell
   npm run vp -- claude-selftest
   ```
   - `CLAUDE_CLI_NOT_FOUND` → cài lại Claude Code, hoặc khai báo `claudeCliPath` trong `workspace\autopilot.config.json`.
   - `CLAUDE_CLI_NOT_LOGGED_IN` → làm lại bước 2.

## Phần D — All1 Browser và Fanpage

1. Cài All1 Browser trên VPS. Đặt cho nó tự mở khi đăng nhập Windows.
2. Tạo profile **nhân Chrome**, đăng nhập Facebook quản trị Fanpage **ngay trên VPS qua Remote Desktop**.
3. **Xử lý checkpoint ngay lúc này.** Đăng nhập từ IP datacenter gần như chắc chắn bị Facebook hỏi xác minh. Hệ thống được thiết kế để **dừng** khi gặp checkpoint, nên phải xử lý tay trước tuần test.
4. Đăng thử tay 1 bài trên Fanpage bằng chính profile đó, để chắc tài khoản không bị hạn chế.
5. Trong All1 Browser, kiểm profile ở trạng thái `live`.

## Phần E — Cấu hình VanPhongAI

1. Mở văn phòng:
   ```powershell
   npm start
   ```
   Mở `http://127.0.0.1:4173` trên trình duyệt của VPS.
2. Mục **Kết Nối**, cấu hình chung:
   - `llmProvider`: **CLAUDE_CODE**; `maxClaudeCallsPerDay` (mặc định 60);
   - All1 Browser endpoint và API key;
   - Telegram: token bot và chat ID của chủ;
   - `metaMarketingApiVersion`: `v25.0`.
3. Mục **Kết Nối**, cấu hình brand: profile Chrome (đúng profile `live` ở Phần D), link Fanpage, **Page ID**, **Ad Account ID**, **Meta access token**.
4. Thiết lập brand thật bằng Claude. Mở Claude trong thư mục repo:
   ```powershell
   cd C:\VanPhongAI; claude
   ```
   Gõ `/vp-setup`. Trả lời từng câu: Brand Bible (ngành, sản phẩm, giá, **khu vực**, khách hàng), quyền tự động.
   - **Cho lần chạy thử:** bật tự đăng với `maxPostsPerDay = 1`; bật tự Ads với **trần tổng nhỏ (ví dụ 100.000đ)** và trần ngày nhỏ.
   - Trần thật cho cả tuần sẽ nâng sau ở Phần G, qua giao diện văn phòng hoặc Telegram `/batads`.
   - Cuối buổi setup, agent `doi-thu` tự tìm 3–5 đối thủ. Xem danh sách bằng `/vp-baocao`. Đối thủ nào chọn sai thì gạch trên giao diện văn phòng (hoặc Telegram `/bodoithu <domain>`); agent sẽ không thêm lại.
   - Khu vực trong Brand Bible càng rõ (quận, thành phố) thì đối thủ tìm được càng sát.
5. Kiểm tổng thể (lệnh có sau đợt đặt lịch):
   ```powershell
   npm run vp -- doctor
   ```
   Mọi mục phải đạt: Claude + **WebSearch dùng được**, All1 + profile live, token Meta, Telegram, múi giờ, quyền tự động.
   - Nếu `WebSearch` báo `LỖI` (gói hoặc khu vực không hỗ trợ), agent không tự tìm đối thủ và tin tức được. Báo reviewer để chủ dự án quyết định dùng dịch vụ tìm kiếm khác.

## Phần F — Chạy thử theo thứ tự (không bỏ bước)

| Bước | Làm gì | Đạt khi |
|---|---|---|
| F1 | Chạy khô: `powershell -ExecutionPolicy Bypass -File .\scripts\run-tang1.ps1 -DryRun` | Có: danh sách đối thủ tự tìm (đúng ngành, đúng khu vực), báo cáo đối thủ với trích dẫn thật, **bản tin ngành hôm nay** có link nguồn, ma trận content, payload bài đăng và payload Ads ở dạng "DRY_RUN". Không có bài nào lên Fanpage, không có chiến dịch nào trên Ads Manager. |
| F2 | Trong Claude gõ `/vp-baocao` | Thấy đúng số lượt Claude đã dùng, nháp, trạng thái quyền. Không lộ token. |
| F3 | Kiểm token và phiên bản Meta (lệnh ở dưới bảng) | Test live qua. |
| F4 | **Thử lệnh dừng khẩn:** gửi `/dung` cho bot Telegram | Trong ≤ 2 phút, Telegram báo đã dừng; giao diện văn phòng thấy 2 quyền tự động tắt. Sau đó bật lại quyền trên giao diện. |
| F5 | **Chạy thật 1 vòng nhỏ:** `powershell -ExecutionPolicy Bypass -File .\scripts\run-tang1.ps1` | 1 bài chữ lên Fanpage đúng nội dung; 1 chiến dịch trên Ads Manager có giới hạn chi tiêu đúng trần, ngày kết thúc đúng. |
| F6 | Đợi vài giờ, gõ `/vp-baocao` | Có số liệu chi tiêu; không vượt trần; nếu quảng cáo lỗ thì đã bị tự tắt. |

Lệnh cho bước F3:

```powershell
$env:META_LIVE_CHECK = "1"; $env:META_LIVE_TOKEN = "<token>"; npx vitest run tests/claude-brain-tang1.test.ts; Remove-Item Env:\META_LIVE_CHECK, Env:\META_LIVE_TOKEN
```

Nếu test tay **trước khi** đợt đặt lịch xong (chưa có tự tìm đối thủ, chưa có bản tin), tự truyền URL đối thủ cho lệnh chạy:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\run-tang1.ps1 -DryRun -PromptArgs "https://doithu1.vn https://doithu2.vn"
```

Nếu F5 lỗi:
- **All1 báo trạng thái lạ, hoặc bài lên mà hệ thống báo `PUBLISHED_UNCONFIRMED`:** gửi log cho reviewer. Có thể tên trạng thái của All1 khác với code.
- **Meta báo thiếu trường** (chiến lược giá thầu, chia sẻ ngân sách adset…): gửi nguyên văn lỗi cho reviewer để sửa theo tài liệu Marketing API v25.0. Không tự đoán tham số.
- Log mỗi lần chạy nằm ở `workspace\logs\`.

**Chỉ chuyển sang Phần G khi F1–F6 đều đạt.**

## Phần G — Bật lịch cho tuần test

1. Đặt trần thật cho tuần trên giao diện văn phòng (hoặc Telegram `/batads <trần ngày> <trần tổng> <ngày kết thúc>`). Nâng `maxPostsPerDay` nếu muốn.
2. Đăng ký lịch:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\scripts\register-schedule.ps1 -Times "08:00","15:00"
   ```
   - Văn phòng (có bộ trực gác `/dung`) tự chạy khi đăng nhập Windows.
   - `/vp-chay` chạy lúc 08:00 và 15:00 mỗi ngày.
3. **Khi rời VPS: ngắt kết nối Remote Desktop (Disconnect), KHÔNG Sign out.** Sign out sẽ đóng All1 Browser và văn phòng.
4. Kiểm lịch đã đăng ký:
   ```powershell
   Get-ScheduledTask -TaskName "VanPhongAI-*"
   ```

## Phần H — Trong tuần test

- **Mỗi sáng:** xem báo cáo Telegram, hoặc mở Claude gõ `/vp-baocao`. Mục "Việc chờ chủ" nằm đầu báo cáo. Telegram cũng nhận bản tin ngành trong ngày và danh sách đối thủ mới (mỗi tuần).
- **Đối thủ hoặc nguồn tin không phù hợp:** gạch trên giao diện văn phòng, hoặc Telegram `/bodoithu <domain>` / `/bonguon <domain>`. Agent không thêm lại mục đã gạch.
- **Gặp checkpoint Facebook:** hệ thống tự dừng đăng và báo Telegram. Vào VPS qua Remote Desktop, xử lý trong All1 Browser, rồi trên giao diện văn phòng bấm "Kiểm tra lại" với nháp bị kẹt.
- **Hết lượt Claude trong ngày:** hệ thống báo và dừng tới hôm sau. Cần thì nâng `maxClaudeCallsPerDay`, lưu ý gói Max còn giới hạn riêng theo khung giờ và theo tuần.
- **Muốn dừng mọi thứ ngay:** gửi `/dung` qua Telegram (hoặc nút dừng khẩn trên giao diện, hoặc `/vp-dung` trong Claude).
- **Không bật lịch của các agent cũ** trong giao diện văn phòng. Chúng chạy song song với `/vp-chay`, tốn lượt Max và có thể đăng trùng.

## Phần I — Kết thúc tuần

1. Ngày kết thúc trong quyền Ads tới thì quảng cáo tự dừng. Muốn dừng sớm thì gửi `/dung`.
2. Gỡ lịch:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\scripts\register-schedule.ps1 -Unregister
   ```
3. Gõ `/vp-baocao` trong Claude để có số liệu tổng kết cho sếp: số bài, link, chi tiêu so với trần, quảng cáo bị tắt và lý do, góc nội dung thắng.
