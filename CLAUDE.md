# CLAUDE.md — Hệ Điều Hành Văn Phòng AI (`VanPhongAI` × Hệ Sinh Thái `ALL1`)

Khi vận hành trong kho mã nguồn này, mọi AI Agent tuân thủ nghiêm ngặt **4 Quy Luật Bất Biến**:

1. **Cách ly Bộ Não Theo Từng Thương Hiệu (`workspace/brands/<slug>/`):**
   - Kiểm tra `workspace/brands/active.json` trước khi đọc/ghi dữ liệu.
   - Tuyệt đối không đọc hoặc lấy thông tin từ thư mục Brand khác sang Brand đang mở.
2. **4 Lằn Ranh Đỏ & Chống Tự Học Sai (`Anti-Poisoning`):**
   - Không bao giờ tự ý sửa trực tiếp các file trong `ssot/` hoặc `skills/*/SKILL.md` khi chưa được Chủ doanh nghiệp duyệt.
   - Meta Ads: chiến dịch do agent tạo mặc định `status: "PAUSED"`. Chỉ được tạo `ACTIVE` khi chủ đã bật quyền `autoAds` trong `autonomy.json` của brand (qua setup, UI hoặc Telegram của chủ), kèm trần ngân sách ngày và trần tổng; code chặn cứng khi vượt trần.
   - Đăng bài qua All1 Browser: bắt buộc `humanApproved: true` HOẶC chứng nhận Autopilot ký số khi chủ đã bật quyền `autoPublish` trong `autonomy.json`; chỉ chạy trên profile nhân Chrome đang `live`, tải ảnh bằng `dataBase64`, dừng ngay khi gặp Checkpoint / CAPTCHA / 2FA. Tuyệt đối không seeding, không nick ảo, không tương tác giả.
   - Claude Code và mọi AI agent chỉ thao tác đăng bài / Ads qua tool MCP của repo (`vanphongai-mcp`); không gọi trực tiếp All1 Browser MCP hay Meta Graph API.
3. **Kỷ Luật Cổng Chặn Cơ Học (`Floor Gates`):**
   - Trước khi bàn giao kịch bản hoặc xuất lô `storyboard_batch` sang `ALL1 WorkFlow`, bắt buộc chạy `npm run vp -- lint-copy` (chặn nhịp văn mẫu AI *"Không phải X mà là Y"*, từ cấm `Nghị định 38/2021/NĐ-CP`, bằng chứng chưa xác thực và lặp chữ 3 kênh video).
4. **Dư Chấn Tự Học (`4 Vòng Lặp Tiến Hóa`):**
   - Đọc `memory/winning-priors.json`, `memory/voc-bank.json` và `memory/lessons-and-checks.md` trước khi lập `Content Matrix` hoặc viết bài mới (70% khai thác góc đã thắng tiền thật, 30% thử nghiệm góc mới).
