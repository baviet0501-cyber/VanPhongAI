# Thiết kế Vòng đời 13 Trang Sổ tay (`wiki/*.md`) & Phê duyệt trên Web (Windows VPS + Claude Desktop Cố Định Từng Vai)

- **Ngày:** 2026-12-04
- **Môi trường đích:** Windows VPS (chạy nền App **Claude Desktop** giữ cây khung chat cố định từng nhân viên trong `ops/so-phien.md` + mở cổng Web Portal qua Cloudflare Tunnel cho chủ doanh nghiệp)
- **Phạm vi:** `src/ai_office/wiki_sync.py`, `src/ai_office/webapp/server.py`, `pixel-office/webview-ui/src/portal-v2/{PortalV2App.tsx, api/portalApi.ts, features/knowledge-backup/KnowledgeBackupPage.tsx, features/approvals/ApprovalsPage.tsx}`

---

## 1. Mục tiêu & Kiến trúc Tổng thể (Intent & Architecture)

Trên **Windows VPS**, quản trị viên mở sẵn **Claude Desktop** tại thư mục công ty (`D:\CongTyAI\<slug>\`) với cây khung chat cố định cho từng phòng và từng nhân viên (`＠[CEO]`, `＠[Phòng Chiến lược và Nội dung]` → `＠[Nghiên cứu]`, `＠[Content]`, `＠[Social]`, `＠[Phòng Hình ảnh và Video]`) ghi trong `ops/so-phien.md`.

**Chủ doanh nghiệp chỉ cần mở trình duyệt Web** (qua Cloudflare Tunnel trên máy tính/điện thoại, không cần RDP vào VPS mở Claude Desktop). Toàn bộ vòng đời 13 trang Sổ tay vận hành khép kín qua cầu nối hai chiều sẵn có:

```text
[Trình duyệt Web của Chủ]
   │ 1. Điền khảo sát / Bấm "Giao AI soạn trang" / Bấm "Sửa" / Bấm "Duyệt"
   ▼
[FastAPI :8080 + SQLite channel_outbox]
   │ 2. Bắn MCP `notifications/claude/channel` (< 1 giây) đánh thức `＠[CEO]`
   ▼
[Claude Desktop trên Windows VPS — Cây khung chat cố định `ops/so-phien.md`]
   │ 3. `＠[CEO]` tạo phiếu `tasks/<mã>.md` & nhắn địa chỉ `local_...` của đúng khung chat nhân viên
   │ 4. Nhân viên trong khung chat cố định của mình viết `wiki/<trang>.md` (hoặc hỏi qua `AskUserQuestion`)
   ▼
[Hook `office_hook.py` (< 100ms)]
   │ 5. Chuẩn hóa NFC, nạp `HYPOTHESIS`, đồng bộ sang Web: bật nhãn vàng `CHỜ DUYỆT` + hiện ở mục `Phê duyệt`
   ▼
[Trình duyệt Web của Chủ] -> Đọc bản dễ đọc & bấm `Xác nhận thông tin chuẩn` 1 chạm!
```

---

## 2. Giải quyết dứt điểm 4 điểm nghẽn hiện tại (Goals / Anti-Goals)

### Goals
1. **Tách bạch 4 trạng thái thật sự của 13 trang `wiki/*.md`** (chấm dứt tình trạng 12 file mẫu trống `chưa có dữ liệu` bị báo vàng `CHỜ DUYỆT` giả):
   - **`approved` (`ĐÃ DUYỆT` — Xanh lá):** Đã được chủ xác nhận chuẩn (`VERIFIED`).
   - **`drafting` (`ĐANG SOẠN` — Xanh dương):** Đã giao phiếu sang Claude Desktop (`office_tasks` đang mở cho trang này) và đang chờ khung chat nhân viên hoàn thành bản nháp.
   - **`pending_review` (`CHỜ DUYỆT` — Vàng cam):** Trạng thái `CHƯA DUYỆT` **VÀ đã có nội dung thực chất** (`has_substantive_content == True`).
   - **`empty_template` / `living_empty` (`CHƯA SOẠN` — Xám nhạt; hoặc `TỰ TÍCH LŨY` — Lam nhạt cho 3 sổ `ngan-hang-hook.md`, `bang-chung.md`, `so-bai-hoc.md`):** File còn nguyên mẫu trắng, chưa có nội dung.
2. **Tận dụng ngay dữ liệu Khảo sát ban đầu (`POST /api/v4/onboarding/brand-survey`):**
   - Ghi & duyệt `ho-so-doanh-nghiep.md`.
   - Tự động tách các mục chủ đã điền thật (*Sản phẩm & giá, Khách hàng, Đối thủ, Kênh*) thành bản nháp đầu tiên (`pending_review` — `CHỜ DUYỆT`) ở `san-pham.md`, `khach-hang.md`, `doi-thu.md`, `kenh-tai-nguyen.md` (chỉ điền khi trang đích còn trống, không bao giờ ghi đè trang đã viết).
   - Bắn thông báo qua `channel_outbox` tới `＠[CEO]` trên Claude Desktop để sẵn sàng điều phối tiếp Bước 4.
3. **Giao soạn & Sửa trực tiếp ngay trên Web (đẩy thẳng vào cây khung chat cố định trên Claude Desktop):**
   - Nút **`✨ Giao AI soạn trang này`** (hoặc **`✨ Giao đội AI soạn tiếp các trang trống — Bước 4`**): tạo phiếu `office_tasks` gắn đúng nhân sự phụ trách + bắn lệnh `[WEB-CRM]` qua `channel_outbox` tới `＠[CEO]` trong Claude Desktop kèm mã phiếu, tên trang `wiki/<trang>.md`, vai phụ trách và ghi chú của chủ để `＠[CEO]` chuyển thẳng vào khung chat cố định (`local_...` trong `ops/so-phien.md`) của nhân viên đó.
   - Nút **`Sửa trực tiếp`** ngay trên Web (`PUT /api/v4/wiki/page`): cho chủ tự gõ bổ sung/chỉnh câu chữ (hỗ trợ cả `Lưu nháp` lẫn `Lưu & Xác nhận chuẩn` 1 chạm).
4. **Hội tụ tại mục "Phê duyệt" (`ApprovalsPage.tsx`) & Khóa an toàn nút Duyệt:**
   - Mọi trang Sổ tay ở trạng thái **`pending_review` (`Chờ duyệt` thật sự)** tự động hiện thành thẻ duyệt ngay trong tab **Phê duyệt → Cần Bạn Quyết Định** (cộng vào con số thông báo trên menu trái), có khung đọc nhanh + nút **`Xác nhận chuẩn`**, **`Yêu cầu AI viết lại`**, **`Mở sửa trực tiếp`**.
   - Trên trang đã **`ĐÃ DUYỆT`**: góc phải đổi thành huy hiệu tĩnh **`✓ Đã xác nhận chuẩn`** (kèm nút phụ `Chỉnh sửa` / `Nhờ AI cập nhật`), không còn hiện nút xanh gây hiểu nhầm.
   - Trên trang **`CHƯA SOẠN`** (đang trống): ẩn nút duyệt ở UI và chặn cứng `400 Bad Request` ở `approve_canonical_wiki_page()` để không bao giờ đóng dấu `VERIFIED` cho chữ `"chưa có dữ liệu"`.

### Anti-Goals
- Không tạo cửa sổ chat giả tách rời làm lệch mạch với cây khung chat cố định trong **Claude Desktop** trên Windows VPS.
- Không để bất kỳ trang rỗng nào lọt vào mục **Cần Bạn Quyết Định**.
- Không tự ý giao việc cho vai module đang `TẮT` (`san-pham-dao-tao`, `sale-cskh`): với `san-pham.md` và `faq-da-duyet.md` khi vai module chưa bật thì giao về `ceo` đúng Bước 4a & 4f của `dua-doi-vao-viec/SKILL.md`.

---

## 3. Các phương án đã cân nhắc (Approaches)

1. **Phương án đã chọn (Cầu nối trực tiếp Web Portal ⇄ Cây khung chat cố định Claude Desktop trên Windows VPS qua `channel_outbox` + `office_hook.py`):**
   - Chủ doanh nghiệp thao tác 100% trên Web; mọi lệnh soạn/sửa lại đi qua `channel_outbox` đánh thức `＠[CEO]` điều phối đúng khung chat nhân viên cố định (`local_...` trong `ops/so-phien.md`) trên Windows VPS; kết quả tự đồng bộ ngược lên Web qua `office_hook.py`. Giữ trọn vẹn trí nhớ riêng từng khung chat nhân viên trong Claude Desktop mà chủ không phải mở RDP.
2. **Phương án loại bỏ 1 (Tạo tiến trình `claude -p` rời rạc bên ngoài Claude Desktop):**
   - Sinh phiên lẻ ngoài luồng, không nằm trong cây đoạn chat cố định của Claude Desktop trên Windows VPS và mất ngữ cảnh hội thoại của từng nhân viên.
3. **Phương án loại bỏ 2 (Chỉ làm form điền tay trên Web):**
   - Không tận dụng được đội nhân sự AI chuyên trách trên Claude Desktop.

---

## 4. Chi tiết kỹ thuật & Hiển thị trạng thái Sổ phiên (`ops/so-phien.md`)

1. **Phát hiện nội dung thực chất (`has_substantive_content` trong `wiki_sync.py`):**
   - Loại bỏ dòng `# Tiêu đề`, 3 dòng metadata đầu trang (`Chủ trang`, `Trạng thái`, `Cập nhật`), khối `## Lịch sử duyệt`, các dòng tiêu đề `## ...`, dòng hướng dẫn mẫu của template gốc và cụm `chưa có dữ liệu`. Chỉ khi phần nội dung thực chất còn lại $\ge 15$ ký tự mới tính `has_substantive_content = True` (`pending_review`). Kiểm chứng 13/13 file gốc trong `templates/wiki/*.md` đều trả `False`.
2. **API mới & nâng cấp trên `server.py`:**
   - `GET /api/v4/wiki/status` (và `v4State.wiki_pages`): trả thêm `content_state` (`approved` | `drafting` | `pending_review` | `empty_template` | `living_empty`), `has_substantive_content`, `effective_assignee`, `active_task_code`, và tóm tắt trạng thái kết nối Sổ phiên `ops/so-phien.md` (`active_desktop_sessions_count`).
   - `PUT /api/v4/wiki/page`: lưu chỉnh sửa trực tiếp từ Web (chuẩn NFC, LF), hạ về `CHƯA DUYỆT` (`HYPOTHESIS`), hoặc duyệt ngay nếu `approve_immediately=True` và trang không rỗng.
   - `POST /api/v4/wiki/request-draft`: tạo phiếu `office_tasks` cho trang (hoặc danh sách trang nền còn trống ở Bước 4), phát `vnChoreography`, và đẩy lệnh chi tiết vào `channel_outbox` (`event_kind="wiki_draft_requested"`) đánh thức `＠[CEO]` trên Claude Desktop giao thẳng cho khung chat cố định của nhân viên phụ trách.
   - Đồng bộ thêm route `/api/v4/sepay/webhook` song song `/api/v4/webhooks/sepay` để khớp mọi cấu hình Cloudflare Tunnel trên Windows VPS.
