# Thao tác đăng và chống đăng trùng

## Khóa chống trùng

Mỗi bài cần đúng một tệp khóa, tạo trước khi mở kênh đầu tiên. Lệnh dưới sẽ thất bại ngay nếu khóa đã tồn tại:

```bash
( set -C; echo "bat dau $(date)" > "<thư mục lượt>/DANG-<bài>.lock" )
```

Trên Windows PowerShell:

```powershell
Set-Content -Path "<thư mục lượt>\DANG-<bài>.lock" -Value "bat dau $(Get-Date -Format o)" -NoClobber -Encoding utf8
```

- Khóa đã tồn tại: **dừng ngay, không đăng**. Đọc tệp khóa, `DA-DANG.md` và mở hồ sơ từng kênh để báo chủ. Chỉ tiếp tục các kênh còn thiếu khi chủ duyệt lại rõ ràng.
- Đăng xong vẫn giữ nguyên tệp khóa để chặn chạy lặp.
- Chỉ đúng một phiên Claude Desktop cầm trình duyệt để đăng. Trên Windows VPS đa doanh nghiệp, tuyệt đối không để hai công ty dùng chung một hồ sơ trình duyệt.

## Trước giờ đăng (khoảng T − 15 phút)

1. Có nhiều cửa sổ hoặc hồ sơ trình duyệt cùng kết nối: hỏi chủ và chọn đúng hồ sơ của thương hiệu.
2. Mỗi kênh mở một tab riêng: xác nhận đã đăng nhập và **tên tài khoản hiển thị khớp tuyệt đối với cấu hình**. Kiểm kỹ đang đăng ở vai Trang doanh nghiệp thay vì tài khoản cá nhân.
3. Mở trang hồ sơ kiểm tra bài này chưa xuất hiện. Một số nền tảng tự động chia sẻ chéo cùng chủ tài khoản: nếu kênh đích đã tự có bài thì không đăng lại, chỉ ghi link vào sổ. Đăng kênh nguồn trước, đợi vài phút, kiểm kênh đích rồi mới đăng.
4. Tải tệp video/ảnh, gắn ảnh bìa, dán caption, chọn danh sách phát, chủ đề, chế độ hiển thị và nhãn quảng cáo/AI.
5. Đọc lại trực tiếp chữ đang nằm trong ô soạn của trang (không chỉ nhìn lướt), đối chiếu với bảng `DUYET.md`: câu mở đầu, dòng cuối, độ dài, tệp đính kèm, các công tắc. Lệch thì sửa và đọc lại; chưa khớp thì không bấm Đăng.
6. Dừng toàn bộ tab ngay trước nút Đăng.

## Thời điểm bấm Đăng

- Kiểm tra giờ hệ thống bằng `Get-Date` (PowerShell) hoặc `date` (không tự đặt biến `TZ` trong Git Bash để tránh lệch múi giờ âm thầm). Chưa tới giờ đã duyệt thì không bấm.
- Từng kênh một: rà soát lần cuối, bấm Đăng **đúng một lần**, chụp màn hình xác nhận phản hồi. Nếu xuất hiện hộp xác nhận bổ sung thì đọc kỹ; gặp cảnh báo vi phạm, điều khoản hay bản quyền thì dừng kênh đó và báo chủ.
- Không chuyển trang hoặc đóng tab khi trình duyệt còn báo đang tải lên hoặc đang xử lý.
- Sau khi bấm, bài có thể xuất hiện chậm vài phút. Kiểm trực tiếp ở trang hồ sơ/quản lý nội dung: đúng câu mở đầu và thời điểm đăng mới xác nhận thành công.

## Xử lý sự cố giữa chừng

| Tình huống | Cách xử lý |
|---|---|
| Chưa bấm Đăng, tab bị treo hoặc mất | Kiểm tra mục bản nháp trên nền tảng; có thì tiếp tục từ bản nháp, không tạo bài thứ hai |
| Đã bấm Đăng, trang báo lỗi hoặc rớt mạng | Coi như có thể đã đăng; kiểm tra trang hồ sơ, tuyệt đối không bấm lại |
| Mất kết nối trình duyệt hoặc bị đăng xuất | Báo chủ xử lý; không tự đăng nhập |
| Trễ quá giờ đã duyệt | Dừng hỏi lại chủ khung giờ mới trước khi đăng |
| Phát hiện bài đăng sai nội dung | Báo chủ kèm link bài; chủ tự sửa hoặc xóa |

## Lưu ý thực chiến với giao diện web

- Ưu tiên thao tác theo phần tử DOM tìm thấy; hạn chế bấm theo tọa độ khi bố cục dễ xê dịch (tránh bấm nhầm công tắc quảng bá trả phí). Luôn kiểm tra công tắc quảng bá đang tắt trước khi bấm Đăng.
- Ô mô tả có thể tự điền tên tệp hoặc tách hộp soạn phụ: kiểm chắc tệp và caption nằm chung một hộp soạn.
- Sau khi dán văn bản luôn đọc lại nội dung thực tế trong ô (clipboard dùng chung dễ bị ứng dụng khác ghi đè hoặc làm mất xuống dòng).
- Danh sách gợi ý hashtag có thể che nút bấm; nhấn ra vùng chữ trống an toàn hơn nhấn phím Escape.
- Kiểm tra tỷ lệ khung cắt video (một số nền tảng mặc định cắt vuông, cần chọn tỷ lệ gốc).
- Một số tùy chọn (ảnh bìa, lịch chia sẻ) chỉ mở khóa sau khi video tải xử lý xong: chờ hoàn tất rồi mới thao tác tiếp.
- Với tệp lớn trên công cụ trình duyệt, tải từng video riêng và đảm bảo tệp nằm trong thư mục workspace (nén dưới 10 MB bằng `scripts/nen-ban-dang.sh` nếu cần).
- Đóng tab đã đăng hoàn tất để tránh phát âm thanh chồng chéo; giữ lại một tab cuối cùng của phiên.

## Mẫu sổ đã đăng (`DA-DANG.md`)

Lưu tại `<thư mục lượt>/DA-DANG.md`. Chỉ nối thêm dòng, không ghi đè dữ liệu của các lượt trước.

```markdown
# Đã đăng ngày <YYYY-MM-DD>
| Bài | Kênh | Tài khoản | Giờ bấm Đăng | Trạng thái (đã thấy bài / chờ kiểm / lỗi) | Link | Ghi chú |
|---|---|---|---|---|---|---|
```

## Ghi chú thao tác riêng của thương hiệu

Lưu tại `cau-hinh/ghi-chu-thao-tac.md` trong workspace đang mở (tuyệt đối không ghi vào thư mục Engine). Chưa có thì tạo theo khung trống sau và không bao giờ ghi mật khẩu, mã hay dữ liệu cá nhân:

```markdown
# Ghi chú thao tác
| Ngày | Kênh | Thấy gì khác | Cách xử lý đã hiệu quả |
|---|---|---|---|
```
