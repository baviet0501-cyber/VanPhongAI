# CLAUDE.md — VanPhongAI v2

VanPhongAI v2 là lớp tuỳ biến chạy CẠNH OpenMausBot bản gốc, theo ebook "Đội quân AI Kiếm tiền".
Mọi AI agent làm việc trong repo này tuân thủ:

1. Không sửa, không fork, không chép mã OpenMausBot. Chỉ dùng những gì MausBot cho sẵn:
   API đọc, file đội (`openmausbot team apply`), skill, MCP server riêng.
2. Mã của repo chỉ ĐỌC MausBot (GET). Không gửi tin nhắn, không trả lời hay duyệt yêu cầu, không đổi
   bot nào trong MausBot. Lệnh ghi vào MausBot chỉ do Chủ tự chạy.
3. Riêng tư: không ghi nội dung tin nhắn, tham số tool, khoá hay token ra đĩa hoặc log.
4. Lằn ranh khi có tool đăng bài và Ads (GĐ3, GĐ4):
   - chiến dịch Ads tạo mới mặc định PAUSED, có trần ngân sách ngày và tổng, code chặn cứng khi vượt trần;
   - chỉ đăng bài khi Chủ duyệt; dừng ngay khi gặp Checkpoint / CAPTCHA / 2FA;
   - không seeding, không nick ảo, không tương tác giả;
   - bot MausBot chỉ đăng bài và chạy Ads qua tool MCP của repo này; không gắn All1 Browser MCP hay
     Meta API trực tiếp vào bot.
5. Tên OpenMausBot, MausBot và mascot là thương hiệu của Supamaus Software. Sản phẩm này tên
   VanPhongAI; chỉ ghi "chạy cùng OpenMausBot".
