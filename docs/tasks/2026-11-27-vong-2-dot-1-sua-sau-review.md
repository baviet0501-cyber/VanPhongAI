# Sửa sau review: nhánh `fix/vong-2-dot-1`

Claude đã review 11 commit của Đợt 1, vòng 2, trên nhánh `fix/vong-2-dot-1`.

Tình trạng hiện tại:
- `tsc` sạch;
- 36/36 file test đạt (195 đạt, 1 bỏ qua);
- phạm vi sửa đúng brief.

Còn 9 lỗi cần sửa trước khi gộp vào `main`: 5 lỗi chặn gộp và 4 lỗi nhỏ.

Làm trên **đúng nhánh `fix/vong-2-dot-1`** trong `D:\Viet\VanPhongAI-V2`. Không tạo nhánh mới.

## Lỗi chặn gộp

### S1. `-ChayThuLuc` xoá lịch hằng ngày
- **Chỗ lỗi:** `scripts/register-schedule.ps1`, khoảng dòng 263.
- **Lỗi:** nhánh one-shot đăng ký lại đúng task `VanPhongAI-VpChay` với `-Force`. Trigger 08:00 và 15:00 bị thay bằng 1 trigger `-Once`, nên sau lượt thử thì lịch hằng ngày mất.
- **Sửa:**
  - Lượt chạy thử đăng ký thành **task riêng** `VanPhongAI-VpChay-Thu`.
  - Task `VanPhongAI-VpChay` hằng ngày giữ nguyên.
  - `-Unregister` gỡ cả task chạy thử.
- **Test:** nội dung script dùng tên task riêng cho one-shot, không còn đăng ký `VanPhongAI-VpChay` ở nhánh one-shot; `-Unregister` có tên task mới.

### S2. Fanpage có URL dạng `profile.php?id=` bị `doctor` báo LỖI
- **Chỗ lỗi:** `validateTargetUrlMatchesType` trong `src/office-server/connections-manager.ts`, khoảng dòng 129.
- **Lỗi:** Fanpage tạo theo giao diện Pages mới của Facebook có URL `facebook.com/profile.php?id=...`. Với `targetType: "page"`, hàm này trả lỗi, `doctor` báo LỖI ở mục 5, nên `register-schedule.ps1` không đặt được lịch.
- **Sửa:** với `page` thì chấp nhận `profile.php?id=...`. Vẫn báo lỗi khi URL là `/groups/...`. Chỉ `people/...` mới coi là sai loại.
- **Test:** `page` + `profile.php?id=615...` → hợp lệ; `page` + `/groups/x` → lỗi.

### S3. Chạy lại sau 429 có thể nối chuỗi nhiều lần
- **Chỗ lỗi:** `scripts/run-tang1.ps1` (khoảng dòng 421) và `defaultSpawnRunTang1Background` trong `src/autopilot/vp-chay-run-tracker.ts`.
- **Lỗi:** lượt chạy lại là một lượt `run-tang1.ps1` mới, nên nó luôn ghi `retryAttempted: false` khi thoát mã 75. Lượt chạy lại mà gặp 429 tiếp thì bộ trực gác lại chạy lại thêm lần nữa.
- **Sửa:**
  - Thêm tham số `-LaChayLai` cho `run-tang1.ps1`.
  - Bộ trực gác truyền tham số này khi khởi động lượt chạy lại.
  - Lượt có `-LaChayLai` ghi `retryAttempted: true` (kể cả khi gặp 429), nên không bao giờ sinh thêm lượt chạy lại.
- **Test:** lượt chạy lại gặp 429 → bộ trực gác trả `NONE`.

### S4. `register-schedule.ps1` có thể xoá sạch cấu hình máy
- **Chỗ lỗi:** `scripts/register-schedule.ps1`, khoảng dòng 141–149.
- **Lỗi:** khi `workspace/autopilot.config.json` đọc lỗi, khối `catch` đặt cấu hình rỗng rồi vẫn ghi đè file. Kết quả là mất token Telegram, cấu hình 9Router, trần lượt Claude và cấu hình daemon.
- **Sửa:**
  - File có tồn tại mà đọc lỗi → dừng script, báo lỗi rõ ràng, không ghi gì.
  - Trước khi ghi đè, sao lưu file cũ thành `autopilot.config.json.bak`.
- **Test:** file config hỏng → script thoát với mã khác 0, nội dung file không đổi.

### S5. Số giả định vẫn bị gắn `DU_KIEN` khi Chủ chọn phương án khuyến nghị
- **Chỗ lỗi:** `src/onboarding/brand-compiler.ts` (khoảng dòng 367) và `.claude/commands/vp-setup.md` (chưa được sửa).
- **Lỗi:** khi Chủ chọn "A (Khuyến nghị)", agent vẫn truyền con số cụ thể, ví dụ `cogsRatio: 0.6`. Code gắn `DU_KIEN` chỉ vì có con số, nên đúng trường hợp Sim3s vẫn không được nhắc là giả định.
- **Sửa:**
  - Trong `vp-setup.md`, câu hỏi về giá vốn, tỷ lệ hoàn và chu kỳ mua lại ghi rõ: khi gọi `brand_setup_submit`, agent **bắt buộc** truyền `economicOrigins`:
    - `GIA_DINH` cho số Chủ chọn từ phương án gợi ý (A hoặc B);
    - `DU_KIEN` chỉ khi Chủ tự nhập số riêng (C).
  - Chỉ sửa đúng phần câu hỏi đó, không đổi cấu trúc 6 câu (việc đổi cấu trúc thuộc gói 12, Đợt 2).
- **Test:**
  - nội dung `vp-setup.md` có hướng dẫn `economicOrigins`;
  - `brand_setup_submit` có `cogsRatio: 0.6` và `economicOrigins.cogsRatio: "GIA_DINH"` → SSOT 02 ghi `[GIA_DINH]`, `doctor` nhắc số giả định.

## Lỗi nhỏ

### N1. Số "429" bất kỳ trong log bị coi là hết hạn mức
- **Chỗ lỗi:** `RATE_LIMIT_TEXT_REGEX` trong `src/autopilot/vp-chay-run-tracker.ts` (khoảng dòng 31), và regex fallback trong `run-tang1.ps1`.
- **Lỗi:** chỉ cần `\b429\b` xuất hiện trong đầu ra của lượt lỗi, ví dụ "429.000đ", là lượt đó bị gán mã 75.
- **Sửa:**
  - Bỏ `\b429\b` trần.
  - Chỉ nhận khi có tín hiệu có cấu trúc (`api_error_status` / `status` = 429, `api_error_type`), hoặc khi có cụm từ báo giới hạn: `rate limit`, `usage limit`, `5-hour limit`, `limit reached`, `too many requests`.
- **Test:** lượt lỗi có "giá 429.000đ" trong log → mã 1, không phải 75.

### N2. Lấy cellId làm draftId nên đóng nhầm cảnh báo
- **Chỗ lỗi:** `extractEscalationDraftId` trong `src/autopilot/owner-inbox.ts`, khoảng dòng 130.
- **Sửa:** bỏ nhánh "tiêu đề chỉ có 1 dấu ngoặc thì lấy luôn". Chỉ nhận token bắt đầu bằng `draft-`.
- **Test:** 2 cảnh báo cũ cùng `[MA-H1-A]` ở 2 ngày khác nhau; giải quyết 1 cái thì cái kia vẫn `PENDING`.

### N3. Giờ chạy thử đã qua thì lượt thử không bao giờ chạy
- **Chỗ lỗi:** `register-schedule.ps1`, phần `-ChayThuLuc`.
- **Sửa:** nếu giờ đã qua trong ngày thì báo lỗi rõ ràng (`CHAY_THU_DA_QUA_GIO`) và không đăng ký.
- **Test:** kiểm nội dung script có bước so sánh giờ này.

### N4. Chạy dự phòng qua cmd.exe escape sai dấu ngoặc kép
- **Chỗ lỗi:** `prepareWin32SpawnTarget` trong `src/llm/claude-cli-provider.ts`, khoảng dòng 347.
- **Lỗi:** escape bằng `\"` không đúng với cmd. Tham số có `"` cùng `|`, `&`, `<`, `>`, `^`, `%` có thể bị cmd tách sai.
- **Sửa:** escape theo quy tắc của cmd: thêm `^` trước các ký tự đặc biệt khi đi qua `cmd /s /c`, và nhân đôi `%`. Nếu khó làm chắc chắn, từ chối chạy shim kiểu `cmd_script` kèm thông báo rõ, thay vì chạy sai.
- **Test:** tham số có `"a|b"` được truyền nguyên vẹn, hoặc có thông báo từ chối rõ ràng.

## Luật

- Mỗi mục S1–S5, N1–N4 là 1 commit trên `fix/vong-2-dot-1`, tiêu đề ghi mã mục (ví dụ `[S1]`). Không push. Không commit `docs/`.
- Không tạo, sửa hay xoá Scheduled Task thật trên máy.
- Trước mỗi commit: `npx tsc --noEmit` sạch, `npm test` đạt hết.
- Không nới lằn ranh nào trong `CLAUDE.md`.

Báo cáo cuối gồm:
- danh sách commit (mã, tiêu đề, mục);
- test mới;
- mốc test sau khi sửa;
- mục chưa làm được và lý do.
