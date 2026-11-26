---
description: Chỉ soi các trang công khai của đối thủ theo danh sách URL truyền vào bằng subagent doi-thu (hỗ trợ --luu để lưu vào danh sách theo dõi, không viết bài, không đăng, không chạy Ads).
argument-hint: <url...> [--luu]
allowed-tools: Agent, mcp__vanphongai-mcp__competitors_add
---

Thực hiện lệnh **Soi Trang Đối Thủ Độc Lập (`/vp-doithu`)** với tham số đầu vào: `$ARGUMENTS`.

## Quy tắc bắt buộc
1. **Kiểm tra URL đầu vào:**
   - Nếu `$ARGUMENTS` trống hoặc không chứa URL hợp lệ (`http://...` hoặc `https://...`), **dừng ngay lập tức**, không tự ý chọn hay tìm kiếm đối thủ mới, và hướng dẫn ngắn gọn cách dùng:
     `Cách dùng: /vp-doithu <url-1> [url-2 ...] [--luu]` (Ví dụ: `/vp-doithu https://doi-thu-a.vn/san-pham --luu`).
2. **Lưu vào `competitors.json` nếu có cờ `--luu`:**
   - Nếu trong `$ARGUMENTS` có cờ `--luu`, gọi `mcp__vanphongai-mcp__competitors_add({ url })` cho từng URL được truyền để lưu với `addedVia: "MANUAL_CMD"`.
3. **Chỉ gọi duy nhất subagent `doi-thu`:**
   - Giao danh sách URL trong `$ARGUMENTS` cho subagent **`doi-thu`** đọc trang và trích xuất nhận định kèm trích dẫn nguyên văn (bỏ qua bước tự tìm đối thủ mới).
   - **Tuyệt đối không gọi** `tin-tuc`, `noi-dung`, `dang-bai` hay `quang-cao`.
4. **Báo cáo ngắn gọn bằng tiếng Việt:**
   - Số nhận định đạt trích dẫn nguyên văn (`acceptedCount`);
   - Số trích dẫn bị loại kèm lý do nếu có (`rejectedCount`);
   - Đường dẫn file báo cáo đối thủ đã lưu (`reportPath`) và trạng thái lưu `--luu` (nếu có);
   - Tối đa 3 điểm chính rút ra từ trang đối thủ.
