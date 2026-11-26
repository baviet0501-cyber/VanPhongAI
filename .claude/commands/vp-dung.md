---
description: Dừng khẩn cấp — tắt ngay mọi chiến dịch Meta Ads của hệ thống, khóa quyền tự đăng & tự chạy Ads, và reset thang tin cậy.
allowed-tools: mcp__vanphongai-mcp__emergency_stop, mcp__vanphongai-mcp__autonomy_get
---

Thực hiện lệnh **Dừng Khẩn Cấp Toàn Hệ Thống (`/vp-dung`)** cho thương hiệu đang mở:

## Quy trình bắt buộc
1. Gọi ngay `mcp__vanphongai-mcp__emergency_stop({})` (thao tác một chiều an toàn: tắt toàn bộ chiến dịch Meta Ads do hệ thống tạo, tắt cả `autoPublish` lẫn `autoAds` trong `autonomy.json` với `via: "OWNER_CLAUDE"`, và reset thang tin cậy về `0`).
2. Báo cáo ngắn gọn bằng tiếng Việt cho Chủ doanh nghiệp:
   - Số lượng và mã chiến dịch quảng cáo đã chuyển sang `PAUSED` (`pausedCount`, `pausedCampaignIds`);
   - Xác nhận cả 2 quyền tự động (`autoPublish`, `autoAds`) đã tắt và thang tin cậy đã reset;
   - Hướng dẫn cách bật lại khi cần: **chỉ có thể bật lại trên Giao diện Web Văn Phòng (`http://127.0.0.1:4173`) hoặc qua lệnh Telegram của Chủ (`/batdang`, `/batads`)** — Claude không có quyền tự bật lại.
