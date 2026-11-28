# CLAUDE.md — VanPhongAI v2

VanPhongAI v2 là lớp tuỳ biến chạy CẠNH OpenMausBot bản gốc, theo ebook "Đội quân AI Kiếm tiền".
Mọi AI agent làm việc trong repo này tuân thủ:

1. Không sửa, không fork, không chép mã OpenMausBot. Chỉ dùng những gì MausBot cho sẵn:
   API đọc, file đội (`openmausbot team apply`), skill, MCP server riêng.
2. Mã của repo chỉ ghi vào MausBot khi Chủ bấm nút: trên giao diện VanPhongAI trong VPS, hoặc trên
   Telegram của Chủ. Chỉ được ghi đúng các việc sau:
   - Cài đội: áp file đội bằng `openmausbot team apply` và tạo các lịch của ebook;
   - Gửi cho Trợ lý: gửi nội dung Chủ vừa điền hoặc vừa duyệt, chỉ tới bot Trợ lý điều hành.
   Không tự gửi tin theo lịch, không tự duyệt thay Chủ, không xoá bot, không đổi mức quyền của bot,
   không đọc hay xuất khoá AI.
3. Cổng duyệt theo ebook. Code VanPhongAI chặn cứng đúng Luật chung điều 10 và bảng "không bao giờ
   lên nấc 5": chi tiền hay đổi ngân sách Ads, hoàn tiền hay giảm giá, xoá dữ liệu hay đổi tài khoản
   nhận tiền, xuất bản hay gửi nội dung mới cho khách đều chỉ chạy khi Chủ duyệt cụ thể từng việc.
   Không có cấu hình nào mở được những việc này, kể cả khi bot đã lên nấc cao.
4. An toàn khi làm trên mạng thật. Chỉ làm trên Page thật của doanh nghiệp: không seeding, không nick
   ảo, không tương tác giả. All1 Browser báo một trong 7 mã dừng (checkpoint, captcha, not_logged_in,
   two_factor_required, payment_gate, off_domain, restricted) thì dừng ngay, không tự sửa, không thử
   lại, rồi báo Chủ. Không lưu khoá, token hay mật khẩu vào Bộ não, log hay git.
   Bot MausBot chỉ đăng bài và chạy Ads qua tool MCP của repo này; không gắn All1 Browser MCP hay
   Meta API trực tiếp vào bot.
5. Tên OpenMausBot, MausBot và mascot là thương hiệu của Supamaus Software. Sản phẩm này tên
   VanPhongAI; chỉ ghi "chạy cùng OpenMausBot".
6. Telegram chỉ nhận lệnh từ chat ID của Chủ; tin từ người khác bị bỏ qua. Token bot Telegram và token
   đẩy git lưu trên máy, không ghi ra log, không commit.
7. Bộ não của khách (thư mục bo-nao) chỉ VanPhongAI được `git commit` và `git push`; không bao giờ
   viết lại hay xoá lịch sử git của nó. Nội dung ebook trong file đội chép nguyên văn, không sửa chữ.
