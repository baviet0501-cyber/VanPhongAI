# Sửa nhánh C (`feat/trang-xem-cloudflare`) sau review của Claude

Làm trong `D:\Viet\VanPhongAI-C`, trên nhánh `feat/trang-xem-cloudflare`. Luật chung vẫn theo `D:\Viet\VanPhongAI\docs\tasks\2026-11-26-song-song-00-dieu-phoi.md`: mỗi mục 1 commit, `git add` từng file, không push, không merge, không sửa `docs/`.

## Phải sửa

### 1. Đọc sai đường dẫn file đối thủ
- `src/viewer-server/viewer-snapshot.ts` đang đọc `<brandRoot>/campaigns/competitors.json`. File thật nằm ở `<brandRoot>/competitors.json` (xem `competitorsFilePath()` trong `src/brain/competitors-registry.ts`). Trên máy thật, mục đối thủ của trang xem sẽ luôn rỗng.
- Test trong `tests/viewer/viewer-server.test.ts` cũng ghi fixture vào đúng chỗ sai đó nên vẫn đạt.
- Sửa: đọc qua hàm có sẵn `readBrandCompetitors()` (chỉ đọc), không tự ghép đường dẫn. Sửa fixture test về đúng chỗ thật.
- Rà các file khác mà snapshot đọc (`autonomy.json`, `ads-ledger.json`, `owner-inbox.json`, `runtime-status.json`, nháp, bản tin). Chỗ nào repo đã có hàm đọc thì dùng hàm đó. Fixture test phải dựng bằng hàm ghi thật của repo hoặc đúng đường dẫn mà hàm thật dùng.

### 2. Xóa tài khoản không đá phiên đang đăng nhập
- `viewer remove-user` chỉ xóa khỏi `viewer-auth.json`. Phiên đã đăng nhập vẫn xem được tới 12 giờ.
- Sửa: mỗi lần kiểm phiên (`verifySessionFromHeader`), đọc lại `viewer-auth.json`. Nếu tài khoản không còn, hoặc mã băm mật khẩu đã đổi so với lúc đăng nhập, thì hủy phiên và trả 401.
- Test: đăng nhập → xóa tài khoản bằng hàm của CLI → gọi snapshot phải ra 401.

### 3. Số "chi hôm nay" sai nghĩa
- `spendTodayVnd` đang cộng toàn bộ tiền đã chi tích lũy của chiến dịch ACTIVE nếu sổ cập nhật hôm nay. Đó không phải chi trong ngày.
- Sửa: bỏ `spendTodayVnd`. Chỉ hiện `totalSpendVnd` (ghi rõ "đã chi tích lũy"), số chiến dịch đang chạy, trần ngày, trần tổng. Sửa UI cho khớp.

### 4. Lộ nội dung lệnh của Chủ
- Dòng thời gian đang hiện nguyên văn lệnh Chủ gửi (`ownerCommands[].text`, tới 160 ký tự). Người xem không phải Chủ, và lệnh có thể chứa thông tin riêng.
- Sửa: chỉ hiện "Chủ gửi lệnh" kèm thời gian, không hiện nội dung.

### 5. "Đang làm gì" lấy từ dòng log thô
- `inferRoleStepFromLog` lấy dòng log có chứa mã vai rồi hiện ra.
- Nhánh B đổi `run-tang1.ps1` sang `--output-format json`, nên log thành một dòng JSON dài. Trang xem sẽ hiện mảnh JSON thô.
- Sửa: bỏ suy luận từ dòng log. "Đang làm gì" chỉ lấy từ dữ liệu có cấu trúc (khóa đang chạy, `last-vp-chay.json`, thời điểm của nháp, bản tin, đối thủ, Ads). Vẫn hiện tên file log trong dòng thời gian như hiện nay, không hiện nội dung log.

### 6. Script Quick Tunnel nhận bất kỳ cổng nào
- `scripts/start-quick-tunnel.ps1 -Port <số>` có thể bị trỏ nhầm vào máy chủ văn phòng.
- Sửa: chỉ chấp nhận đúng cổng trang xem (lấy từ `workspace/viewer.json`, mặc định 4186). Cổng khác thì báo lỗi và thoát.
- Test tĩnh: script có đoạn từ chối cổng khác.

## Nên sửa (nhỏ)
- Đăng nhập với tên không tồn tại trả lời nhanh hơn hẳn tên có thật (không chạy scrypt), nên dò được tên tài khoản. Sửa: khi không có tên, vẫn chạy scrypt với một mã băm giả.
- Lỗi 500 đang trả `err.message` ra ngoài. Sửa: chỉ trả `INTERNAL_ERROR`, ghi chi tiết vào log máy.

## Kiểm cuối
- `npx tsc --noEmit` sạch, `npm test` đạt 5 lần liên tiếp, số test không giảm.
- Báo cáo: danh sách commit, file đã sửa, test mới, mục "chưa kiểm".
