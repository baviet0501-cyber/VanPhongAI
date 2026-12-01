# Mẫu cấu hình đăng bài theo thương hiệu

Ở lần chạy đầu tiên: hỏi gộp chủ doanh nghiệp (kênh và tên tài khoản hiển thị; khung giờ đăng; giọng văn, hashtag, liên kết; thư mục lưu lượt) rồi ghi tệp `cau-hinh/dang-bai.md` trong thư mục workspace đang mở theo mẫu bên dưới. Ô nào chưa rõ ghi `chưa có dữ liệu`.

**Cấm tuyệt đối ghi mật khẩu, cookie, mã OTP hay mã truy cập vào tệp cấu hình.** Chủ tự đăng nhập sẵn trên trình duyệt của mình (và mọi khóa API của công ty chỉ lưu ngoài workspace trong `secrets/<slug>.env`). Nếu người dùng dán bí mật vào chat, không chép lại và nhắc họ xóa/đổi ngay.

```markdown
# Cấu hình đăng bài: [tên thương hiệu]

Cập nhật: [YYYY-MM-DD] · Múi giờ: [UTC+7, khớp giờ máy]
Đã xác nhận rủi ro thao tác tự động: [chưa | đồng ý ngày YYYY-MM-DD]

## Kênh

Tên tài khoản hiển thị là tên nhìn thấy trực tiếp trên trang đăng, dùng để đối chiếu tránh đăng nhầm tài khoản/Trang.

| Mã | Kênh | Bật | Tên tài khoản hiển thị | Link hồ sơ (để kiểm bài) | Giờ đăng | Danh sách phát / chủ đề | Chế độ hiển thị | Ghi chú |
|---|---|---|---|---|---|---|---|---|
| fb | Facebook (Trang) | | | | | | | |
| ig | Instagram | | | | | | | |
| yt | YouTube | | | | | | | khai "dành cho trẻ em": [có / không] |
| tt | TikTok | | | | | | | |
| th | Threads | | | | | | | |
| x | X | | | | | | | |
| zl | Zalo Video | | | | | | | |

Kênh khác: thêm dòng mới.

- Khoảng cách tối thiểu giữa hai bài cùng kênh: [số giờ]
- Hồ sơ trình duyệt Chrome dùng để đăng (tên do chủ đặt): [ ]

## Caption

- Xưng hô và giọng văn: [ ]
- Từ cấm, điều không được hứa: [ ]
- Dòng lưu ý bắt buộc (nếu ngành yêu cầu): [ ]
- Hashtag cố định: [ ]
- Lời mời hành động hay dùng: [ ]
- Liên kết theo kênh (trang đích, liên kết rút gọn): [ ]
- Bài mẫu khớp giọng (link hoặc tệp trong workspace): [ ]

## Nhãn công khai

- Nội dung thường là quảng cáo hoặc tài trợ: [có / không / tùy bài]
- Nội dung có gương mặt hoặc giọng nói do AI tạo: [có / không / tùy bài]

## Lưu trữ lượt đăng

- Thư mục lưu lượt (nằm trong workspace đang mở): `dang-bai/`
  Mỗi lượt một thư mục `dang-bai/<YYYY-MM-DD>/`.
```

Chủ doanh nghiệp có thể chỉnh cấu hình bất cứ lúc nào. Bảng đã duyệt trước đó không tự động đổi theo: thay đổi bất kỳ mục nào đều phải trình bảng duyệt lại.
