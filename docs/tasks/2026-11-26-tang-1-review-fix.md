# Giao việc: Sửa lỗi sau review đợt "Tầng 1 + Đăng bài + Ads" (commit c6ff3c2 → 8df5779)

Đọc trước: `CLAUDE.md`, `docs/intent/tang-1-claude-dang-bai-ads.md`, `docs/tasks/2026-11-26-tang-1-claude-dang-bai-ads.md`.

Reviewer đã kiểm: `tsc` sạch, 105/105 test qua 5 lần. Phần lớn đạt. Còn 4 lỗi chặn việc chạy thử thật và 2 lỗi nhỏ, liệt kê dưới đây. Mỗi mục 1 commit, không push.

## 1. Reviewer Claude không khởi chạy được trên Windows (`src/llm/claude-cli-provider.ts`)

Reviewer đã tái hiện bằng `ClaudeCliProvider` mặc định trên máy Windows: `spawn claude ENOENT`.
- Nguyên nhân: cài qua npm thì `claude` chỉ là shim `claude.cmd`, mà `spawn(..., { shell: false })` không chạy được `.cmd`. File thực thi thật nằm ở `<thư mục npm>\node_modules\@anthropic-ai\claude-code\bin\claude.exe`.
- Hệ quả: mọi bài đều bị "đóng an toàn" (không có điểm reviewer), nên **không bao giờ tự đăng**; daemon viết bài cũng lỗi.
- Khi trỏ thẳng tới `claude.exe` thì các cờ được chấp nhận, nhưng CLI trả `is_error: true`, `"result": "Not logged in · Please run /login"` (máy reviewer chưa đăng nhập CLI).

Cần làm:
- Thêm khóa config `claudeCliPath`, ưu tiên hơn biến `CLAUDE_CLI_PATH`.
- Trên `win32`, nếu không cấu hình thì tự tìm theo thứ tự:
  - `claude.exe` trong PATH;
  - `%USERPROFILE%\.local\bin\claude.exe` (bản cài native);
  - đọc shim `claude.cmd` trong PATH để suy ra `...\@anthropic-ai\claude-code\bin\claude.exe`.
  - Tuyệt đối không bật `shell: true`.
- Không tìm thấy, hoặc CLI trả "Not logged in" → mã lỗi riêng `CLAUDE_CLI_NOT_FOUND` / `CLAUDE_CLI_NOT_LOGGED_IN`, thông báo tiếng Việt hướng dẫn chạy `claude` rồi `/login`.
- Thêm lệnh `npm run vp -- claude-selftest`: gọi 1 lượt nhỏ (schema `{ok:boolean}`), in đường dẫn exe đã dùng, trạng thái đăng nhập, thời gian chạy. Gọi lệnh này trong `selftest.ts` và ở bước cuối của setup wizard.
- Test: runner giả lập `ENOENT` → `CLAUDE_CLI_NOT_FOUND`; envelope "Not logged in" → `CLAUDE_CLI_NOT_LOGGED_IN`; resolver đọc shim `.cmd` mẫu ra đúng đường dẫn `claude.exe`.

## 2. Trần tổng Ads bị vượt khi có nhiều chiến dịch (`src/bridges/meta-ads-writer.ts`)

Code hiện tại (khoảng dòng 379–451):
- Kiểm trần tổng bằng `chi thực tế + dailyBudget × durationDays` của **riêng chiến dịch mới**, bỏ qua phần sẽ tiêu tiếp của các chiến dịch ACTIVE khác.
- `durationDays` không khớp với `end_time` thật: adset chạy tới `autoAds.endDate`.
- Mỗi chiến dịch đặt `spend_cap` = **toàn bộ** trần tổng còn lại.

Ví dụ: trần tổng 3.000.000đ, trần ngày 3.000.000đ, launch 3 bài × 1.000.000đ/ngày × 3 ngày. Cả 3 đều qua kiểm tra, mỗi chiến dịch có `spend_cap` 3.000.000đ, nên **trần thật phía Meta là 9.000.000đ**.

Cần làm:
- Ledger lưu `allocatedCapVnd` cho từng chiến dịch.
- `spend_cap` chiến dịch mới = `min(dailyBudget × số ngày tới end_time thật, totalCap − chi thực tế của chiến dịch đã dừng − tổng allocatedCapVnd còn lại của các chiến dịch ACTIVE)`. Kết quả ≤ 0 (hoặc dưới mức tối thiểu cấu hình) → từ chối.
- Phần dự kiến tính theo số ngày tới `end_time` thật, không theo `durationDays`, hoặc đặt `end_time = min(endDate, hôm nay + durationDays)` cho khớp.
- Test: đúng kịch bản 3 chiến dịch ở trên. Chiến dịch thứ 2 hoặc 3 bị từ chối, hoặc nhận `spend_cap` nhỏ lại, sao cho **tổng `spend_cap` của các chiến dịch ACTIVE ≤ trần tổng**.

## 3. Claude Code vẫn đọc/ghi được file nhạy cảm, đi vòng qua tool MCP

`.claude/settings.json` mới chặn All1 MCP, `WebFetch(graph.facebook.com)` và vài chuỗi trong Bash (dễ lách, ví dụ ghép chuỗi trong script). Claude Code vẫn có `Read` / `Write` / `Edit` / `Bash`, nên có thể:
- đọc token Meta trong `workspace/brands/<slug>/campaigns/integrations.local.json`;
- sửa thẳng `autonomy.json` (tự bật autoAds, tự đặt trần), `campaigns/ads-ledger.json`, file thang tin cậy, hàng nháp;
- đọc `workspace/.office-session.token` rồi gọi API của chủ ở `127.0.0.1:4173` để duyệt bài hay bật quyền.

Như vậy câu "Claude không tự bật quyền được, không thấy token" trong bản chốt chưa được bảo đảm.

Cần làm:
1. **Đường chạy chuỗi tự động (chính):** script `scripts/run-tang1.ps1` gọi Claude **chỉ với tool MCP + subagent**, không có tool file/Bash:
   ```
   claude -p "/tang1-chay-chuoi" --strict-mcp-config --mcp-config .mcp.json --tools "<tên tool subagent>" ...
   ```
   - Kiểm bằng `claude --help` và tài liệu Claude Code: tên tool subagent hiện tại (`Agent` hay `Task`); custom command `/tang1-chay-chuoi` có chạy được ở `-p` khi giới hạn `--tools` không (nếu cần tool `Skill` thì thêm); cờ nào để không cần hỏi quyền với tool MCP (`--allowedTools "mcp__vanphongai-mcp__*"`).
   - Ghi kết quả kiểm vào README.
   - Dùng `claudeCliPath` ở mục 1.
2. **Phiên tương tác:** `.claude/settings.json` thêm `permissions.deny` cho `Read`, `Edit`, `Write` các đường dẫn:
   - `workspace/**/integrations.local.json`
   - `workspace/**/autonomy.json`
   - `workspace/**/ads-ledger.json`
   - file thang tin cậy
   - `workspace/**/drafts/**`
   - `workspace/autopilot.config.json`
   - `workspace/.office-session.token`
   - `.mcp.json`

   Hook Bash chặn thêm `4173`, `integrations.local`, `autonomy.json`, `ads-ledger`, `office-session`.
3. Test: kiểm nội dung `scripts/run-tang1.ps1` có `--strict-mcp-config` và không có tool file/Bash; kiểm `settings.json` có đủ các mục deny trên.

## 4. Lệnh `/dung` qua Telegram chỉ được đọc trong chu kỳ daemon

`pollTelegramUpdatesOnce` chỉ được gọi trong `runAutopilotCycleOnce` (`src/autopilot/daemon-runner.ts:105`). Chế độ Claude làm bộ não thường không bật daemon; mà nếu bật thì mỗi chu kỳ daemon lại gọi Claude viết bài riêng, song song với chuỗi `/tang1-chay-chuoi` (tốn lượt gói Max và có thể đăng trùng chủ đề). Kết quả: `/dung`, `/batdang`, `/batads` không có tác dụng.

Cần làm:
- Bộ "trực gác" nhẹ trong office server (và lệnh `npm run vp -- guard` để chạy riêng), mỗi 2 phút:
  - đọc lệnh Telegram của chủ;
  - nếu brand có cấu hình Meta thì chạy `checkAndEnforceMetaAdsStatus` (tắt quảng cáo lỗ, chạm trần, quá ngày).
  - **Không gọi Claude.** Có cờ chống chạy chồng.
- Khi `llmProvider = CLAUDE_CODE`: daemon **không** tự viết và đăng bài, trừ khi bật tường minh `daemonContentEnabled: true` (mặc định false).
- Test: gửi `/dung` giả lập khi daemon tắt → trong 1 nhịp trực gác, mọi quảng cáo hệ thống bị tắt và 2 quyền tự động tắt. Kiểm tra không có lượt gọi Claude nào.

## 5. Nhỏ: tắt autoPublish trên UI không chặn được đường MCP

`post_publish_draft` (`src/mcp/claude-brain-tools.ts:916`) cho đăng khi `ladder.autoPublishUnlocked || autonomy.autoPublish.enabled`. `updateAutonomyByOwner` khi tắt autoPublish không reset thang tin cậy. Nếu thang đã đủ 10 thì chủ tắt quyền trên UI mà MCP vẫn tự đăng.
- Sửa: với đường MCP, `autonomy.autoPublish.enabled` là nguồn quyết định duy nhất. Tắt autoPublish (bằng bất kỳ đường nào) thì reset thang tin cậy, giống `/dung`.
- Test: thang đã mở khóa, chủ tắt autoPublish qua UI → `post_publish_draft` trả `WAITING_OWNER_APPROVAL`.

## 6. Nhỏ: payload Meta chưa từng chạy thật

Thêm vào README mục "Chạy thử lần đầu":
1. `VP_DRY_RUN=1` chạy `/tang1-chay-chuoi`, đọc payload.
2. `META_LIVE_CHECK=1 npx vitest run` với token thật.
3. Launch thật 1 chiến dịch với trần tổng nhỏ (ví dụ 100.000đ). Nếu Meta báo thiếu trường (ví dụ chiến lược giá thầu, chia sẻ ngân sách adset) thì sửa theo thông báo lỗi và **tài liệu Marketing API v25.0**, không đoán.

## Điều kiện hoàn thành

- `npx tsc --noEmit` sạch, `npx vitest run` qua 5 lần liên tiếp.
- `npm run vp -- claude-selftest` chạy được trên máy đã đăng nhập Claude CLI. Nếu máy chưa đăng nhập thì phải ra đúng lỗi `CLAUDE_CLI_NOT_LOGGED_IN`.
- Không sửa `ssot/`, `skills/*/SKILL.md`, CLAUDE.md. Không commit thư mục `docs/`.
- Báo lại: commit theo mục, file đã đổi, kết quả 5 lần test, kết quả `claude-selftest`, và những chỗ làm khác file này kèm lý do.
