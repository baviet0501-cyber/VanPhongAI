# CLAUDE.md — VanPhongAI v2

VanPhongAI v2 là lớp tuỳ biến chạy CẠNH OpenMausBot bản gốc, theo ebook "Đội quân AI Kiếm tiền".
Mọi AI agent làm việc trong repo này tuân thủ:

1. Không sửa, không fork, không chép mã OpenMausBot. Chỉ dùng những gì MausBot cho sẵn:
   API đọc, file đội (`openmausbot team apply`), skill, MCP server riêng.
2. Mã của repo chỉ ghi vào MausBot khi Chủ bấm: trên giao diện VanPhongAI trong VPS, hoặc trên
   Telegram của Chủ. Chỉ được ghi đúng các việc sau:
   - Cài đội: áp file đội bằng `openmausbot team apply` (không `--prune`) và tạo các lịch của ebook;
   - Gửi tin: gửi câu Chủ vừa gõ hoặc vừa bấm chọn, hoặc khối ebook Chủ vừa bấm gửi, tới đúng bot
     Chủ chọn;
   - Trả lời thẻ: chuyển câu trả lời Duyệt, Từ chối hoặc câu trả lời mà Chủ vừa bấm, cho đúng thẻ
     đang chờ đó.
   Không tự gửi tin theo lịch, không tự duyệt hay trả lời thay Chủ, không xoá bot, không đổi mức quyền
   của bot sau khi cài, không đọc hay xuất khoá AI.
3. Ai được quyết gì, theo ebook (Học phần 2, trang 21):
   - Bot tự làm, không hỏi Chủ: nghiên cứu, viết nháp, dựng bản nháp, cộng đơn, trả lời câu có sẵn
     trong FAQ đã duyệt.
   - Bot làm, Chủ duyệt kết quả: nội dung sản phẩm, kịch bản video, đề xuất chạy quảng cáo. Việc
     chuyển sang "Chờ duyệt" trong Tasks, Chủ duyệt trên văn phòng 3D hoặc Telegram. Loại việc nào đạt
     điều kiện nâng nấc (Nguyên tắc 6) thì Chủ có thể cho lên nấc 4–5.
   - Chỉ làm khi Chủ duyệt cụ thể từng việc, không bao giờ lên nấc 5: chi tiền hay đổi ngân sách Ads,
     hoàn tiền hay giảm giá, xoá dữ liệu hay đổi tài khoản nhận tiền, xuất bản hay gửi nội dung mới
     cho khách (trừ FAQ đã duyệt sẵn). Code VanPhongAI chặn cứng nhóm này. Không cấu hình nào mở được,
     kể cả khi bot đã lên nấc cao.
   Mức quyền "Tự động toàn quyền" trong MausBot (Chủ chọn cho mọi bot) chỉ bỏ các thẻ xin phép ghi
   file hay chạy lệnh, không đổi 3 nhóm trên. Vì bot chạy toàn quyền, nhóm cuối chỉ giữ được bằng
   khoá: All1 Browser, Meta và mọi tài khoản chi tiền hay đăng bài chỉ dùng được qua khoá mà bot
   không đọc được. Chưa cách ly được khoá thì chưa bật đăng bài và Ads.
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
