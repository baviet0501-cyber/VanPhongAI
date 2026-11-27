---
description: Phỏng vấn Chủ doanh nghiệp từng câu một (dạng trắc nghiệm có phương án Khuyến nghị) để thiết lập Brand Bible (ssot/), Quyền tự động (autonomy.json) và tự động tìm đối thủ lần đầu.
allowed-tools: Agent, mcp__vanphongai-mcp__brand_setup_status, mcp__vanphongai-mcp__autonomy_get, mcp__vanphongai-mcp__brand_setup_submit, mcp__vanphongai-mcp__autonomy_setup_submit, mcp__vanphongai-mcp__brand_init_and_switch
---

Thực hiện quy trình **Thiết Lập Thương Hiệu & Quyền Tự Động Lần Đầu (`/vp-setup`)** cho thương hiệu đang mở trong `workspace/brands/active.json`:

## Quy tắc phỏng vấn bắt buộc
1. Gọi `mcp__vanphongai-mcp__brand_setup_status` và `mcp__vanphongai-mcp__autonomy_get` trước tiên để kiểm tra trạng thái hiện tại của thương hiệu đang mở:
   - Nếu `ssot/` đã tồn tại, báo rõ ngay từ đầu: mọi thay đổi thông tin thương hiệu sẽ được tạo thành **bản đề xuất chờ Chủ duyệt trên Web UI**, không ghi đè trực tiếp `ssot/`.
   - Nếu `autonomy.json` đã tồn tại, báo rõ: qua MCP chỉ có thể giữ nguyên hoặc tắt quyền; muốn bật quyền mới hoặc nâng trần ngân sách thì Chủ thao tác trên Web UI hoặc lệnh Telegram (`/batdang`, `/batads`).
2. **Không hỏi Chủ danh sách URL đối thủ** (cuối buổi setup subagent `doi-thu` sẽ tự tìm 3–5 đối thủ cùng ngành, cùng khu vực).
3. **Hỏi từng câu một (`1 câu / lượt`)**, trình bày dạng **trắc nghiệm rõ ràng**, luôn đặt phương án **`(Khuyến nghị)`** lên đầu kèm giải thích ngắn gọn hệ quả của từng lựa chọn. Đợi Chủ trả lời xong câu hiện tại mới hỏi câu tiếp theo:
   - **Câu 1 — Tên thương hiệu, Khu vực phục vụ chính (Quận / Tỉnh thành / Toàn quốc), Website riêng (nếu có) & Điểm khác biệt cốt lõi (USP):** Nhắc Chủ nêu rõ khu vực địa lý để agent `doi-thu` tìm đối thủ sát nhất.
   - **Câu 2 — Danh mục sản phẩm chủ lực & Giá bán niêm yết (`VNĐ`):** Yêu cầu tên từng SKU và giá bán chính xác (mọi bài đăng sau này bắt buộc khớp đúng bảng giá này).
   - **Câu 3 — Tỷ lệ giá vốn (`COGS`), tỷ lệ hoàn COD & chu kỳ mua lặp lại:**
     - A. `(Khuyến nghị)` Giá vốn `30%`, hoàn COD `12%`, chu kỳ mua lại `30 ngày` (phù hợp bán lẻ D2C tiêu chuẩn).
     - B. Biên mỏng / Sàn TMĐT: Giá vốn `45%`, hoàn COD `15%`, không cố định chu kỳ.
     - C. Tự nhập con số riêng của doanh nghiệp.
     - **Quy tắc bắt buộc khi gọi `brand_setup_submit`:** Agent **bắt buộc** truyền `economicOrigins` (`cogsRatio`, `returnOrCancelRate`, `replenishmentCycleDays`): gắn `"GIA_DINH"` cho mọi chỉ số Chủ chọn từ phương án gợi ý (`A` hoặc `B`), và chỉ gắn `"DU_KIEN"` khi Chủ tự nhập số riêng (`C`).
   - **Câu 4 — Kênh chốt đơn chính, từ cấm riêng & bằng chứng thực tế đã kiểm chứng:**
     - A. `(Khuyến nghị)` Chốt qua Inbox Fanpage / `ALL1 Chat`, tuân thủ nghiêm `Nghị định 38/2021/NĐ-CP`.
     - B. Chốt qua Sàn Shopee / TikTok Shop hoặc Website Checkout.
   - **Câu 5 — Quyền Tự Động Đăng Bài Fanpage (`autoPublish`):**
     - A. `(Khuyến nghị khi mới chạy tuần đầu)` **Tắt tự đăng (`enabled: false`)** — Bài viết vượt cổng máy và Reviewer độc lập sẽ nằm trong Hàng nháp; Chủ chỉ cần bấm duyệt 1 chạm trên Web UI hoặc Telegram để đăng.
     - B. **Bật tự đăng (`enabled: true`)** — Bài đạt đủ cổng máy (lint sạch, khớp giá SSOT, Reviewer độc lập ≥ `8.0/10`, không có cờ kiểm chứng) sẽ **tự đăng ngay từ bài đầu tiên** (không cần đợi 10 bài duyệt), tối đa `maxPostsPerDay` bài/ngày (hỏi tiếp số bài tối đa/ngày từ `1–10`, khuyến nghị `1` cho lần chạy thử đầu).
   - **Câu 6 — Quyền Tự Động Chạy Quảng Cáo Meta Ads (`autoAds`):**
     - **Cảnh báo bắt buộc nguyên văn trước khi Chủ chọn:** *"Lưu ý quan trọng: Nếu bật Tự chạy Ads, agent sẽ tiêu tiền thật tới mức trần bạn nhập trên tài khoản quảng cáo của bạn."*
     - A. `(Khuyến nghị khi mới đấu nối)` **Tắt tự chạy Ads (`enabled: false`)** — Agent vẫn tạo sẵn cấu trúc chiến dịch hoàn chỉnh nhưng khóa ở trạng thái `PAUSED` để Chủ tự kiểm tra và bật tay.
     - B. **Bật tự chạy Ads (`enabled: true`)** — Agent tạo chiến dịch ở trạng thái `ACTIVE`, tự gắn `spend_cap` cứng trên Meta và tự tắt quảng cáo lỗ (`COST_KILL`). Nếu Chủ chọn B, **bắt buộc hỏi đủ 4 thông số (tuyệt đối không tự điền mặc định cho trần tiền)**:
       1. Trần ngân sách mỗi ngày (`dailyCapVnd`, số nguyên dương VNĐ);
       2. Trần ngân sách tổng cả đợt (`totalCapVnd`, số nguyên dương VNĐ ≥ trần ngày — gợi ý trần nhỏ ví dụ `100.000đ` cho vòng chạy thử đầu);
       3. Ngày bắt đầu (`startDate`: `YYYY-MM-DD`) và ngày kết thúc (`endDate`: `YYYY-MM-DD`);
       4. Số chiến dịch `ACTIVE` tối đa cùng lúc (`maxActiveCampaigns`, khuyến nghị `3`).
4. **Tổng hợp & Xác nhận cuối cùng:** Hiển thị bảng tóm tắt toàn bộ thông số Brand Bible + Quyền tự động để Chủ xác nhận `"Chốt"` trước khi ghi.
5. **Thực thi qua MCP & Tự tìm đối thủ lần đầu:**
   - Gọi `mcp__vanphongai-mcp__brand_setup_submit` với dữ liệu Brand Bible đã chốt (nhớ đưa thông tin Khu vực phục vụ vào `rawNotes` để lưu vào SSOT).
   - Gọi `mcp__vanphongai-mcp__autonomy_setup_submit` với cấu hình `autoPublish` và `autoAds` đã chốt.
   - **Cuối buổi setup:** Giao ngay cho subagent **`doi-thu`** chạy lượt tự động tìm 3–5 đối thủ đầu tiên (`AUTO_DISCOVERY`) dựa trên Brand Bible vừa biên dịch.
   - Trình bày danh sách đối thủ vừa tìm được và nhắc Chủ: nếu muốn gạch đối thủ nào không phù hợp, gạch trên Giao diện Web Văn Phòng hoặc gõ Telegram `/bodoithu <domain>` (agent sẽ không bao giờ tự thêm lại); kiểm tra tổng thể bằng `npm run vp -- doctor`.
