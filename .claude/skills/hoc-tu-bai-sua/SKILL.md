---
name: hoc-tu-bai-sua
description: Huấn luyện nhân sự AI từ bản sửa bài hoặc góp ý của CEO. Đối chiếu bản nháp AI (v1) với bản CEO đã sửa (final) để tự động đúc kết quy tắc văn phong/nghiệp vụ qua Cổng tin cậy N >= 2.
argument-hint: "[phong-ban] [duong-dan-ban-nhap-v1] [duong-dan-ban-ceo-sua]"
---

# Quy Trình Tự Huấn Luyện Từ Bản Sửa Của CEO (`/hoc-tu-bai-sua`)

Khi CEO vừa sửa một bản nháp hoặc đưa ra nhận xét sửa lỗi:
1. Đọc file bản nháp gốc của AI (`v1`) và file bản chốt CEO đã sửa (`final`) — hoặc đọc trực tiếp nhận xét của CEO trong hội thoại.
2. Phân tích sự khác biệt cốt lõi:
   - Cụm từ nào bị CEO gạch bỏ? (Từ sáo rỗng, cách mở bài dài dòng, sai xưng hô, sai trọng tâm).
   - CEO đã viết lại theo cấu trúc nào sắc bén hơn?
3. Gọi MCP tool `learn_from_feedback`:
   - Truyền `department`, `rule_summary`, `wrong_pattern`, `right_pattern`, `ai_draft`, `ceo_final`.
   - Nếu CEO nhấn mạnh đây là quy định bắt buộc áp dụng ngay lập tức (*"Từ nay cấm tuyệt đối..."*, *"Luôn luôn..."*), đặt `force_promote=true`. Nếu là chỉnh sửa văn phong thông thường, để `force_promote=false` để Cổng tin cậy `N >= 2` chống học vẹt từ một tình huống cá biệt.
4. Nếu bản `final` đạt chất lượng xuất sắc, sao chép một bản vào `departments/<dept>/golden_examples/` để làm mẫu chuẩn cho các chiến dịch tiếp theo.
