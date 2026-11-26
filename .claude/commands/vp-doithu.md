---
description: Chỉ soi các trang công khai của đối thủ theo danh sách URL truyền vào bằng subagent doi-thu (không viết bài, không đăng, không chạy Ads).
argument-hint: <url...>
allowed-tools: Agent
---

Thực hiện lệnh **Soi Trang Đối Thủ Độc Lập (`/vp-doithu`)** với tham số đầu vào: `$ARGUMENTS`.

## Quy tắc bắt buộc
1. **Kiểm tra URL đầu vào:**
   - Nếu `$ARGUMENTS` trống hoặc không chứa URL hợp lệ (`http://...` hoặc `https://...`), **dừng ngay lập tức**, không tự ý chọn hay đoán trang đối thủ, và hướng dẫn ngắn gọn cách dùng:
     `Cách dùng: /vp-doithu <url-1> [url-2 ...]` (Ví dụ: `/vp-doithu https://doi-thu-a.vn/san-pham`).
2. **Chỉ gọi duy nhất subagent `doi-thu`:**
   - Giao danh sách URL trong `$ARGUMENTS` cho subagent **`doi-thu`**.
   - **Tuyệt đối không gọi** `noi-dung`, `dang-bai` hay `quang-cao`.
3. **Báo cáo ngắn gọn bằng tiếng Việt:**
   - Số nhận định đạt trích dẫn nguyên văn (`acceptedCount`);
   - Số trích dẫn bị loại kèm lý do nếu có (`rejectedCount`);
   - Đường dẫn file báo cáo đối thủ đã lưu (`reportPath`);
   - Tối đa 3 điểm chính rút ra từ trang đối thủ.
