---
paths:
  - "departments/content/**/*"
  - "campaigns/**/drafts/**/*"
  - "campaigns/**/approved/**/*"
---
# Quy Chuẩn Viết Tiếng Việt Tự Nhiên & Chống Văn Mẫu AI (`content-vn-anti-slop`)

1. **Danh sách cụm từ CẤM TUYỆT ĐỐI (Văn mẫu dịch máy):**
   - Cấm mở bài: *"Trong bối cảnh ... hiện nay"*, *"Thời đại công nghệ 4.0 / kỷ nguyên số"*, *"Bạn có bao giờ tự hỏi..."*, *"Hãy cùng khám phá / tìm hiểu"*.
   - Cấm cấu trúc lặp: *"Không chỉ X mà còn Y"*, *"Từ A đến B, mọi thứ đều..."*.
   - Cấm từ sáo rỗng: *"chìa khóa vàng"*, *"bí quyết vàng"*, *"bức tranh toàn cảnh"*, *"góc nhìn đa chiều"*, *"nâng tầm trải nghiệm"*, *"giải pháp toàn diện"*, *"tối ưu hóa vượt trội"*, *"siêu phẩm"*.
   - Cấm kết bài: *"Tóm lại, việc..."*, *"Nhìn chung, có thể thấy..."*.
2. **Dấu câu & Nhịp điệu tiếng Việt:**
   - Cấm dùng dấu gạch ngang dài `—` quá 1 lần trong cả bài. Thay bằng dấu phẩy, dấu chấm hoặc tách câu.
   - Mỗi câu văn tối đa 25 chữ; mỗi đoạn trên Facebook/Blog tối đa 3–4 dòng.
   - Với kịch bản TikTok/Reels/Shorts: Mỗi câu thoại không quá **16–18 âm tiết** (1 hơi thở tự nhiên), câu đầu tiên (3 giây đầu) phải đánh thẳng vào xung đột hoặc con số gây tò mò.
3. **Bằng chứng & Kiểm định trước khi nộp:**
   - Mọi số liệu thống kê, giá bán, kết quả case study phải gắn mã `[FACT-xxx]` từ `ops/FACT_LEDGER.md` và ưu tiên dùng nguyên văn từ ngữ đời thực của khách từ `ops/VOC_BANK.md` (`[VOC-xxx]`).
   - BẮT BUỘC gọi MCP tool `verify_vietnamese_copy` đạt `passed_qa: true` trước khi chuyển sang `brand-qa-guardian`.
