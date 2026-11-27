---
description: Xem báo cáo tổng hợp trạng thái bài đăng, hàng nháp chờ duyệt, chi tiêu Meta Ads, hạn mức Claude và bộ nhớ (chỉ đọc, không sửa dữ liệu).
allowed-tools: mcp__vanphongai-mcp__report_summary, mcp__vanphongai-mcp__autonomy_get
---

Thực hiện lệnh **Báo Cáo Nhanh Chỉ Đọc (`/vp-baocao`)** cho thương hiệu đang mở:

## Quy tắc bắt buộc
1. Gọi `mcp__vanphongai-mcp__report_summary` (và `mcp__vanphongai-mcp__autonomy_get` nếu cần đối chiếu lịch sử quyền).
2. **Tuyệt đối không gọi subagent phụ, không sửa bất kỳ file hay trạng thái nào.**
3. Trình bày bằng **tiếng Việt ngắn gọn, súc tích**, bắt buộc đặt mục **"1. Việc chờ Chủ quyết định"** lên **đầu tiên**:
   - **1. Việc chờ Chủ quyết định:** Nháp đang chờ Chủ duyệt (`pendingDrafts`), cảnh báo chưa xử lý trong Owner Inbox (`pendingEscalations`), số câu hỏi mở / mâu thuẫn trong bộ nhớ (`openQuestionsCount`, `conflictsCount`), nhắc nếu **còn N số giả định chưa xác nhận** trong SSOT 02 (`unconfirmedEconomicAssumptionsCount` / `unconfirmedEconomicAssumptionsNote` — vì quyết định trần CPA của Ads), và cảnh báo nếu có agent cũ đang bật lịch chạy song song (`legacyScheduledAgents`).
   - **2. Bài đã đăng (Hôm nay & 7 ngày qua):** Số lượng, đường dẫn `postUrl`, trạng thái và điểm Reviewer độc lập.
   - **3. Quyền tự động & Quảng cáo Meta Ads:** Trạng thái `autoPublish` / `autoAds`, chi tiêu thực tế so với trần ngày (`dailyCapVnd`) và trần tổng (`totalCapVnd`), số chiến dịch `ACTIVE`, danh sách chiến dịch đã tắt kèm lý do.
   - **4. Vận hành hệ thống & Hạn mức gói Max:** Số lượt gọi Claude hôm nay / `maxClaudeCallsPerDay`, thời điểm chạy gần nhất của Bộ trực gác (`lastGuardRunAt`) và `/vp-chay` (`lastVpChayRunAt`).
