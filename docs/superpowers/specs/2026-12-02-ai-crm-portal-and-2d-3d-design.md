# Thiết Kế Kiến Trúc — Trang Quản Trị Doanh Nghiệp Kiểu CRM Cho AI Agents, Cầu Nối `AskUserQuestion` + `claude/channel` Cho Claude Desktop App & Tích Hợp Không Gian 2D/3D

- **Ngày:** 2026-12-02
- **Quy mô công việc:** Dự án nhiều phân hệ (`Full Project` — chia 4 giai đoạn tuần tự: Cầu nối Câu hỏi & Kênh Claude App → Lõi Giao diện CRM → Phê duyệt/Báo cáo/Bán hàng → Ghép không gian 2D/3D)
- **Phạm vi mã nguồn chạm tới:**
  - `src/ai_office/hooks/office_hook.py`, `src/ai_office/workspace_manager.py`, `src/ai_office/office_ops.py`, `src/ai_office/company_backup.py`, `src/ai_office/cli.py`, `src/ai_office/webapp/server.py`
  - `src/ai_office/mcp_server.py` & `mcp/office_memory_mcp.py` (kênh đẩy `notifications/claude/channel` trên cả nhánh gói v3 lẫn nhánh fallback Windows/stdlib)
  - `pixel-office/server/src/vnOfficeBridge.ts`
  - `pixel-office/webview-ui/src/crm/*` & `pixel-office/webview-ui/src/App.tsx`

---

## 1. Ý Định & Lý Do Xây Dựng (Intent & Why)

`VanPhongAI OS v5.0` đã hoàn thiện toàn bộ nghiệp vụ lõi ở tầng Python/SQLite/Markdown (16 vai nhân sự chia 6 phòng ban, bậc tự chủ `Lv.1..Lv.5`, giao mục tiêu 6 dòng, chấm chéo `5×2=10`, cổng duyệt Làn Đỏ `ops/DECISIONS.md`, kiểm định văn mẫu tiếng Việt, đối soát tiền thật SePay/VietQR, bộ nhớ đa thời gian `VN-FTS5` + `wiki/*.md`) cùng engine không gian `2D Pixel / 3D Diorama` tại `pixel-office` (`:3100`).

Tuy nhiên hiện tại, toàn bộ phần quản trị bị ép vào ngăn kéo phụ `VnOfficeDrawer.tsx` rộng `448px` dùng font pixel nhỏ bên cạnh màn hình game, còn khi các vai AI chạy trong **Claude Desktop App (Cowork)** đặt câu hỏi trắc nghiệm (`AskUserQuestion`), chủ doanh nghiệp phải chuyển qua lại giữa nhiều cửa sổ.

Thiết kế này xây dựng **một Trang Quản Trị trực quan kiểu phần mềm CRM doanh nghiệp** ngay tại `:3100` làm **bàn điều khiển trung tâm duy nhất** cho chủ doanh nghiệp:
1. Mở lần đầu có **Bộ câu hỏi khởi tạo dạng thẻ chọn (`1-2-3 + Đề xuất + Khác + Skip/Submit`)**; trong quá trình vận hành, mọi biểu mẫu `AskUserQuestion` do AI bật trên Claude Desktop App đều được bắt đẩy thẳng lên Web để chủ bấm trả lời ngay trên Web.
2. Hiển thị đầy đủ **6 phân hệ quản trị** từ các API repo đã có sẵn (không làm phần chấm công/nhân sự con người).
3. Đẩy tín hiệu ngược từ Web sang phiên `＠[CEO]` trên Claude Desktop App qua giao thức **`claude/channel` MCP** (kèm nút copy lệnh 1 chạm dự phòng).
4. Sau khi hoàn thiện xong phần CRM, tích hợp mượt **Văn phòng Sống 2D/3D** (chuyển toàn màn hình + cửa sổ nổi Mini PiP + nhảy hai chiều từ nhân sự/phòng ban tới đúng bàn làm việc).

---

## 2. Mục Tiêu, Phi Mục Tiêu & Phản Mục Tiêu (Goals, Non-Goals & Anti-Goals)

### 2.1. Mục Tiêu (Goals)
- Mở `http://127.0.0.1:3100` trên trình duyệt vào thẳng **Trang Quản Trị CRM tông Sáng chuẩn doanh nghiệp** (font `Be Vietnam Pro` cục bộ + nút gạt Sáng/Tối).
- Bắt trọn 100% lệnh gọi `AskUserQuestion` từ Claude Desktop App đưa lên hộp chọn trên Web CRM và trả đáp án ngược lại để Claude App tự chạy tiếp không cần mở cửa sổ Claude.
- Vận hành trọn vẹn 6 phân hệ trên Sidebar (*Tổng quan · Phòng ban & Nhân sự AI · Giao việc & Bảng việc · Phê duyệt chi tiết · Báo cáo & Tài chính/ROI · Kho Tri thức & Bán hàng*) trên các endpoint sẵn có của `:8080`.
- Tự động thông báo sự kiện mới từ Web (mục tiêu mới, phán quyết duyệt/sửa) sang phiên `＠[CEO]` trên Claude Desktop App qua `notifications/claude/channel`, đồng thời hiển thị nút copy lệnh 1 chạm nếu kênh chưa bật.
- Ghép không gian `OfficeCanvas` (2D Pixel) và `DioramaCanvas` (3D Chibi / 3D Pixel Voxel) ở bước cuối dưới 3 chế độ: `CRM thuần (0% GPU)`, `CRM + Mini PiP 2D/3D`, và `Văn phòng 2D/3D toàn khung`.

### 2.2. Phi Mục Tiêu (Non-Goals — Không Làm)
- **Không có chấm công, bảng lương, ca kíp, nghỉ phép hay hồ sơ HR của nhân sự con người.**
- Không tự chế thêm quy trình hay chỉ số nghiệp vụ mới ngoài những gì `VanPhongAI v5.0` đã định nghĩa trong `office_ops.py`, `LUAT-CHUNG.md` và `webapp/server.py`.
- Không tạo thêm thư mục frontend độc lập ở gốc repo ngoài `pixel-office/webview-ui`.
- Không gọi `claude` CLI (`ptyManager` hay `headless_runner`) để spawn tiến trình từ Web CRM.

### 2.3. Phản Mục Tiêu (Anti-Goals — Chạy Được Nhưng Vẫn Tính Là Thất Bại Nếu Xảy Ra)
- Để rò rỉ viền răng cưa pixel, font pixel nhỏ hoặc nền tối của game vào các màn đọc văn bản/bảng biểu của CRM.
- Làm treo cứng phiên Claude Desktop App khi server `:8080` / `:3100` đang tắt, hoặc trả sai schema `updatedInput` khiến Claude Desktop báo lỗi công cụ `AskUserQuestion`.
- Làm gãy bất kỳ bài kiểm thử nào đang xanh của `scripts/validate_templates.py`, `scripts/package_release.py --dry-run`, pytest Python hoặc Vitest / Playwright E2E của `pixel-office`.

---

## 3. Ràng Buộc Kỹ Thuật Cứng (Constraints)

1. **Môi trường chạy AI:** Sử dụng **Claude Desktop App (Cowork)** làm runtime thực thi các phiên `＠[CEO]` và `＠[Phòng ...]`, tuyệt đối không phụ thuộc `claude` CLI.
2. **Quy chuẩn biểu mẫu câu hỏi mục 12 `LUAT-CHUNG.md`:** Tối đa 4 câu mỗi lượt, mỗi câu 2–4 lựa chọn, phương án đề xuất đứng đầu gắn `(Đề xuất)`, mỗi lựa chọn có `label` và `description`, luôn tự động có ô `Khác` để gõ câu trả lời tự do.
3. **Chuẩn văn bản & Bảo mật:** Mọi nội dung ghi xuống SQLite và Markdown (`wiki/*.md`, `ops/*.md`, `tasks/*.md`) phải chuẩn hóa **Unicode NFC** (UTF-8 không BOM, LF). Tuyệt đối không đọc/ghi bí mật từ `.env` trong workspace (chỉ nằm tại `%LOCALAPPDATA%\ai-office\secrets\` hoặc `~/.ai-office/secrets/`).
4. **Đóng gói phát hành `.zip`:** Giữ nguyên cấu trúc đầu ra `pixel-office/dist/` theo hợp đồng kiểm toán của `scripts/package_release.py`.

---

## 4. Các Phương Án Đã Cân Nhắc & Lựa Chọn Đã Chốt (Approaches)

### 4.1. Về Vị Trí Đặt Giao Diện Web CRM
- **Hướng A (Đã chọn):** Đặt trong `pixel-office/webview-ui` (`:3100`), tách mô-đun `src/crm/` có scope CSS riêng (`Be Vietnam Pro`, Light/Dark). *Lý do chọn:* Có sẵn React 19 + TypeScript + Tailwind v4 + proxy `vnOfficeBridge.ts` + WebSocket `/ws`; bước cuối ghép `OfficeCanvas` / `DioramaCanvas` ngay trong cùng cây React (`0` iframe, `0` lệch cổng, `0` sửa `package_release.py`).
- **Hướng B (Loại):** Nâng cấp HTML/JS tại `src/ai_office/webapp` (`:8080`). *Đánh đổi khiến loại:* Muốn ghép 2D/3D ở `:3100` phải nhúng `<iframe>` chéo cổng và sinh ra 2 địa chỉ web gây rối.
- **Hướng C (Loại):** Tạo thư mục `crm-ui/` mới ở gốc repo. *Đánh đổi khiến loại:* Phá vỡ danh sách kiểm toán cứng của `scripts/package_release.py` và các script cài đặt Windows/Linux.

### 4.2. Về Cơ Chế Đồng Bộ Giữa Claude Desktop App Và Web CRM (Không Dùng CLI)
- **Phương án 1:** Đồng bộ qua kho SQLite/Markdown chung + Hook `PreToolUse` bắt/trả lời `AskUserQuestion` + nút copy lệnh 1 chạm để dán sang `＠[CEO]` khi Claude App đang nghỉ.
- **Phương án 2 (Người dùng đã chọn):** Thực hiện toàn bộ Phương án 1 **CỘNG THÊM** nâng cấp máy chủ MCP `mcp/office_memory_mcp.py` phát thông báo đẩy **`notifications/claude/channel`** mỗi khi có mục tiêu mới hoặc phán quyết duyệt từ Web CRM để tự động đánh thức phiên `＠[CEO]` trên Claude Desktop App (vẫn giữ nút copy lệnh 1 chạm làm đường dự phòng an toàn nếu máy chưa bật quyền channel phát triển).

---

## 5. Chi Tiết Kiến Trúc Theo Các Quyết Định Đã Chốt

### 5.1. Cầu Nối Hai Chiều Giữa Claude Desktop App Và Web CRM

#### A. Chiều Claude App → Web CRM: Bắt & Trả Lời `AskUserQuestion` Qua `PreToolUse`
1. **Cấu hình `.claude/settings.json` (`src/ai_office/workspace_manager.py`):**
   Thêm mục `PreToolUse` với `"matcher": "AskUserQuestion"` gọi `office_hook.py` cùng `"timeout": 600` (10 phút).
2. **Luồng xử lý trong `src/ai_office/hooks/office_hook.py`:**
   - Khi nhận `hook_event_name == "PreToolUse"` và `tool_name == "AskUserQuestion"`:
     - Đọc `session_id` và `tool_input.questions` từ `stdin`; tra vai nhân sự (`role_slug`, `title`) từ `.claude/state/session_roles.json`.
     - Gọi `POST http://127.0.0.1:8080/api/v4/questions/enqueue` (timeout kết nối ngắn `0.5s`).
     - **`[Quyết định kỹ thuật của Builder — Fail-Open an toàn]`:** Nếu `:8080` đang tắt (không kết nối được), hook lập tức thoát `exit(0)` không in gì ra `stdout` trong `< 300ms` để Claude Desktop App mở hộp hỏi gốc bình thường, tuyệt đối không làm treo phiên làm việc.
     - Nếu `:8080` nhận thành công (`question_id`), `:8080` lưu vào bảng `office_questions` trong `.memory/office_brain.db` và bắn tín hiệu nội bộ sang `:3100` (`POST /api/internal/choreography` / `/api/internal/questions-sync`) để phát WebSocket `vnQuestionPending` tới mọi tab Web CRM đang mở.
     - `office_hook.py` chờ kết quả qua `GET /api/v4/questions/{question_id}/wait` (poll nhẹ mỗi `400ms` trên loopback).
   - Khi chủ doanh nghiệp chọn đáp án (hoặc nhập ô `Khác`) và bấm **`Gửi trả lời (Submit)`** trên Web CRM (`POST /api/v4/questions/{question_id}/answer`):
     - `office_hook.py` nhận bản đồ đáp án `answers: Record<string, string>` (key là chuỗi `question` gốc, value là `label` đã chọn — hoặc danh sách `label` nối bằng `", "` khi `multiSelect: true`, hoặc chuỗi tự gõ ở ô `Khác`).
     - Ghi ra `stdout` đúng chuẩn `AskUserQuestion` của Claude Code v2.1+:
       ```json
       {
         "hookSpecificOutput": {
           "hookEventName": "PreToolUse",
           "permissionDecision": "allow",
           "permissionDecisionReason": "Chủ doanh nghiệp đã trả lời trên Trang Quản Trị Web CRM",
           "updatedInput": {
             "questions": ["<giữ nguyên mảng tool_input.questions gốc>"],
             "answers": {
               "<nguyên văn chuỗi question>": "<lựa chọn hoặc nội dung Khác của chủ>"
             }
           }
         }
       }
       ```
     - **`[Quyết định kỹ thuật của Builder — Nút Bỏ qua / Hết giờ]`:** Nếu chủ bấm *"Chuyển sang trả lời trên Claude"* (`action = "delegate_to_claude"`) hoặc quá hạn chờ, hook thoát `exit(0)` rỗng để nhả hộp thoại về cửa sổ Claude Desktop App an toàn.

#### B. Chiều Web CRM → Claude App: Hàng Đợi `channel_outbox` & `notifications/claude/channel`
1. **`[Quyết định kỹ thuật của Builder — Đồng bộ liên tiến trình qua SQLite WAL]`:**
   Vì `mcp/office_memory_mcp.py` chạy dưới dạng tiến trình con `stdio` bên trong Claude Desktop App còn Web CRM gọi vào FastAPI `:8080`, hai bên giao tiếp không cần mở thêm port lẻ thông qua bảng **`channel_outbox`** trong `.memory/office_brain.db`:
   - Cột: `id`, `target_role` (mặc định `'ceo'`), `event_kind` (`'goal_submitted'`, `'decision_verdict'`, `'wiki_approved'`, `'task_ops_completed'`), `content_text`, `meta_json`, `created_at`, `delivered_at`.
2. **Cơ chế đẩy trong `src/ai_office/mcp_server.py` & `mcp/office_memory_mcp.py`:**
   - Do `mcp/office_memory_mcp.py` chuyển hướng sang `ai_office.mcp_server` khi có `.venv` hoặc tự chạy vòng lặp `run_stdio_mcp_server()` trên Windows/external workspace, logic lắng nghe `channel_outbox` được đặt thành hàm dùng chung cho cả hai entrypoint.
   - Khai báo `capabilities.experimental["claude/channel"] = {}` trong phản hồi `initialize`.
   - Sau khi nhận `notifications/initialized`, khi phiên gọi `office_brief(department="executive")` (hoặc biến môi trường vai là `ceo`), một luồng nền nhẹ kiểm tra `channel_outbox` mỗi `1.0s` (`WHERE target_role = 'ceo' AND delivered_at IS NULL`), đánh dấu nhận nguyên tử (`BEGIN IMMEDIATE`) và ghi thông báo JSON-RPC 2.0 ra `stdout` (có khóa `threading.Lock` bảo vệ `stdout` để không bao giờ trộn dòng với phản hồi `tools/call`):
     ```json
     {
       "jsonrpc": "2.0",
       "method": "notifications/claude/channel",
       "params": {
         "content": "[WEB-CRM] Mục tiêu 6 dòng mới #261202-01 vừa được chủ giao. Đọc phiếu và điều phối ngay.",
         "meta": {
           "event_kind": "goal_submitted",
           "ticket_code": "261202_01",
           "sender_role": "owner_web_crm"
         }
       }
     }
     ```
     *(Tuân thủ nghiêm ngặt luật khóa `meta` chỉ chứa `^[A-Za-z0-9_]+$` của Claude Code).*
3. **Đường dự phòng 100% tin cậy trên UI:** Ngay sau khi giao mục tiêu hoặc duyệt tờ trình trên Web CRM, thanh thông báo vẫn kèm nút **`Sao chép lệnh báo ＠[CEO]`** để dùng ngay trên các bản Claude Desktop chưa bật cờ channel.

---

### 5.2. Bộ Câu Hỏi Khởi Tạo Lần Đầu Mở Web (`OnboardingWizard`)

- Khi tải `GET /api/v4/state`, nếu bước 1 hoặc bước 2 trong `onboarding` chưa `done` (hoặc người dùng mở mục **`Thiết lập ban đầu`**), Web hiển thị trình hỏi từng bước dùng chung component **`QuestionPickerCard`** (`1-2-3 + (Đề xuất) + Khác + Bỏ qua / Tiếp tục`):
  1. **Chọn mẫu ngành** (6 mẫu chuẩn trong `templates/mau-doanh-nghiep/`: `an-uong`, `ban-hang-online`, `b2b-dich-vu`, `dich-vu-dia-phuong`, `giao-duc-chuyen-gia`, `phan-mem-ung-dung` + `Khác`).
  2. **6 lượt khảo sát thương hiệu** (tối đa 3 câu/lượt đúng `templates/forms/khao-sat-thuong-hieu.md`: Doanh nghiệp & kênh bán → Sản phẩm & chính sách → Nỗi đau khách & đối thủ → Xưng hô & từ cấm → Nguồn lực & ngân sách → Mục tiêu 90 ngày & giờ nhận báo cáo). Câu chưa có thông tin có sẵn lựa chọn `Chưa có` (tự ghi `"chưa có dữ liệu"` đúng `LUAT-CHUNG.md` mục 4).
  3. **Duyệt Hồ sơ `wiki/ho-so-doanh-nghiep.md` & Chốt Đội Hình AI** (`6 vai lõi` bật sẵn + tích chọn bật thêm từ `10 vai module` gợi ý theo ngành).
- **`[Quyết định kỹ thuật của Builder — API lưu khảo sát khởi tạo]`:** Thêm endpoint gọn `POST /api/v4/onboarding/brand-survey` trên `:8080` để ghi từng lượt trả lời vào `nhat-ky/phong-van-<YYYY-MM-DD>.md`, tổng hợp `wiki/ho-so-doanh-nghiep.md` (UTF-8 NFC), gọi `approve_canonical_wiki_page` khi chủ bấm duyệt và cập nhật bước 1–2 trong `onboarding_steps`.

---

### 5.3. Khung Giao Diện CRM & 6 Phân Hệ Nghiệp Vụ (`pixel-office/webview-ui/src/crm/`)

Toàn bộ giao diện bọc trong `.vn-crm-root[data-crm-theme="light" | "dark"]` (mặc định `light`, nạp font cục bộ `/fonts/BeVietnamPro-*.ttf` qua proxy `vnOfficeBridge.ts`), gồm thanh Header toàn cục (ô tìm kiếm nhanh, huy hiệu đếm **Câu hỏi chờ trả lời**, huy hiệu **Chờ duyệt Làn Đỏ**, nút chuyển **Sáng/Tối**, cụm nút chế độ **`CRM` / `PiP 2D-3D` / `Full 2D-3D`**) và Sidebar trái gồm **6 phân hệ**:

1. **Tổng Quan (`OverviewDashboardView`):**
   - 4 thẻ KPI thời gian thực (*Việc đang mở*, *Chờ duyệt Làn Đỏ*, *Doanh thu tiền thật SePay*, *Ký ức VERIFIED*).
   - Hộp nổi ưu tiên nếu đang có câu hỏi `AskUserQuestion` chờ chủ trả lời.
   - Danh sách tiến độ **Onboarding 10 bước** (`/api/v4/onboarding/step`), cụm **6 Lệnh Nhanh** (`/api/v4/commands/quick`) và thẻ trạng thái khám sức khỏe thanh toán 07:30 (`/api/v4/health-checkout`).
2. **Phòng Ban & Nhân Sự AI (`DepartmentsRosterView`):**
   - Hiển thị lưới & sơ đồ **6 Phòng ban chuẩn** từ `roster_catalog.py` (*Ban Điều Hành*, *Chiến lược & Nội dung*, *Hình ảnh & Video*, *Quảng cáo & Số liệu*, *Kinh doanh*, *Kỹ thuật* + phòng tùy chỉnh nếu có vai `#17+`).
   - Trong từng phòng: thẻ Trưởng phòng (`is_department_head`), danh sách nhân sự kèm công tắc **Bật/Tắt vai module** (`/api/v4/roster/enable|disable`), huy hiệu model (`Opus / Sonnet / Haiku`), thanh bậc tự chủ **`Lv.1..Lv.5`** kèm nút nâng bậc (`/api/v4/trust/promote`) và nút kiểm thử cầu chì hạ cấp (`/api/v4/trust/incident`), chip kỹ năng `SKILL.md` theo cấp độ, cùng nút **`Xem bàn 2D/3D`**.
3. **Giao Việc & Bảng Việc (`TasksAndGoalsView`):**
   - Biểu mẫu **Giao Mục Tiêu 6 Dòng** (`/api/v4/goals/submit` + ghi `channel_outbox` báo `＠[CEO]`).
   - Chế độ xem **Bảng Kanban** và **Bảng Danh Sách** lọc theo phòng ban / nhân sự / trạng thái, nút quét việc kẹt > 3h (`/api/v4/tasks/scan-3h`), và lưới xem ấn phẩm ảnh chiến dịch (`/media/*`).
   - Ngăn chi tiết công việc (Slide-over rộng rãi): đọc/nộp bản nháp (`/api/v4/tasks/submit-draft`), bảng chấm điểm **Chấm chéo 5 tiêu chí × 2đ = 10đ** kèm 3 ý sửa (`/api/v4/tasks/peer-review`), và ô nộp bằng chứng **URL xuất bản thực tế (`awaiting_ops`)** (`/api/v4/tasks/{code}/complete-ops`).
4. **Phê Duyệt Chi Tiết (`ApprovalsCenterView`):**
   - Bố cục **2 cột Master-Detail** xử lý 3 nhóm cổng duyệt:
     - **Cổng 1 — Tờ trình Làn Đỏ (`ops/DECISIONS.md`) & Việc `awaiting_ceo`:** Đọc toàn văn bản nháp liên kết, chạy kiểm định chống văn mẫu tiếng Việt tại chỗ (`/api/qa/verify-copy`, hiển thị điểm `/100` và lỗi vi phạm), khung **Sửa bài trực tiếp & Dạy AI (`Diff-Coaching`)** gửi cặp `(ai_draft, ceo_final)` vào `/api/coaching/learn`, ô ghi chú chỉ đạo CEO và 3 nút phán quyết **`Duyệt` / `Yêu cầu sửa` / `Bác bỏ`** (`/api/decisions/verdict`).
     - **Cổng 2 — Duyệt 13 Trang Chuẩn `wiki/*.md`:** Kiểm tra chủ trang, số mục thiếu dữ liệu và bấm `Duyệt -> VERIFIED` (`/api/v4/wiki/approve`) kèm xem nội dung trang wiki (`[Quyết định kỹ thuật của Builder]:` bổ sung `GET /api/v4/wiki/page?name=...` chỉ đọc an toàn trong thư mục `wiki/` để chủ đọc toàn văn trang trước khi bấm duyệt đúng luật mục 3 `LUAT-CHUNG.md`).
     - **Cổng 3 — Duyệt Đổi Bậc Model (`Opus / Sonnet / Haiku`):** Xem bảng đề xuất chấm mù và nhập mã `DEC-xxx` đã duyệt để áp dụng (`/api/v4/model-eval/apply`).
5. **Báo Cáo & Tài Chính / ROI (`ReportsAndFinanceView`):**
   - Thẻ trực quan hóa **Báo cáo Tối 21:00** (`daily_21h_report`).
   - Bảng **Đối soát 22:00 theo 3 Luật Thép Kế Toán** (`verified_paid_orders`, `net_revenue_vnd`, `total_cost_vnd`, `monthly_roi_pct`) + form nhập khoản chi phí mới (`/api/v4/finance/cost`).
   - Bảng xếp hạng **Hiệu suất & Giờ tiết kiệm từng Nhân sự AI** (`per_bot_roi`: việc hoàn tất, giờ tiết kiệm, chi phí phân bổ, chi phí/việc) + biểu đồ phân bổ bậc model & nút kiểm toán an toàn (`/api/v4/audit/safety`).
6. **Kho Tri Thức, Cải Tiến Luồng & Bán Hàng (`KnowledgeAndSalesView`):**
   - **Kho Tri thức Tiếng Việt Đa thời gian:** Ô tìm kiếm Hybrid `VN-FTS5 + Neural` hỗ trợ không dấu `đ/Đ`, chọn ngày `as_of`, lọc `VERIFIED` (`/api/memory/recall`); form lưu sự thật mới (`/api/memory/remember`); bảng bài học Sếp đã dạy (`lessons` & `candidates`).
   - **Chẩn đoán Cải tiến Luồng & Sao lưu Hub Trung tâm:** Bảng đọc nhanh điểm nghẽn chấm chéo theo `SKILL.md`, cặp `Diff-Coaching` Sếp sửa bài, lịch sử tụt bậc, hiệu suất `Model × Skill`, các `SKILL.md` đã tùy biến (`/api/v4/backup/retrospective`), kèm khung tạo bản chụp `.zip`, tải về máy và đồng bộ đẩy về Hub Backup của công ty mẹ (`/api/v4/backup/*`).
   - **Công cụ Bán hàng & CSKH:** Tạo đơn hàng & hiển thị ảnh **mã thanh toán VietQR** tại chỗ (`/api/v4/orders/create`), bộ chấm điểm khách tiềm năng **VN-CHAMP-BANT** (`/api/sales/score-lead`), và công cụ soạn câu trả lời inbox an toàn theo **8 kịch bản từ chối** (`/api/v4/sales/draft-reply`).

---

### 5.4. Hệ Thống Sao Lưu Bộ Não Doanh Nghiệp & Cổng Đẩy Về Hub Công Ty Mẹ (`company_backup.py`)

1. **Mục tiêu triển khai cho khách hàng:**
   Mỗi doanh nghiệp cài đặt `VanPhongAI` có định danh `company_slug` riêng trong `company.json`. Hệ thống chuẩn bị sẵn bộ đóng gói dữ liệu vận hành tích lũy và giao thức đẩy (`Upstream Backup Connector`) ngay từ bây giờ để khi công ty mẹ mở cổng nhận trung tâm, mọi bản cài đặt của khách tự động đẩy bản sao lưu DB + hồ sơ cải tiến luồng về kho trung tâm.
2. **Đóng gói Hot-Backup không khóa DB & Lưu trữ sạch ngoài Workspace:**
   - Sử dụng `sqlite3.Connection.backup()` tạo bản sao `office_brain.db` nguyên tử ngay khi FastAPI và Claude Desktop App đang ghi WAL (không khóa luồng, không dính file phụ `-wal`/`-shm`).
   - Lưu gói nén tại `<registry_dir>/backups/<company_slug>/<company_slug>-<YYYYMMDD-HHMMSS>.zip` (`%LOCALAPPDATA%\ai-office\backups\<slug>\` hoặc `~/.ai-office/backups/<slug>/` — nằm ngoài cả workspace lẫn thư mục gốc Engine để giữ sạch 100% kiểm toán `scripts/package_release.py`, tự giữ `10` bản cục bộ mới nhất):
     - `manifest.json`: `company_slug`, `display_name`, `industry_template`, `schema_version`, `snapshot_id`, `created_at`, thống kê số bản ghi từng bảng, danh sách `SKILL.md` đã tùy biến khác với `luu-tru/khuon-goc/`, và `sha256` từng tệp.
     - `HO-SO-CAI-TIEN-LUONG.md`: Báo cáo tiếng Việt chuẩn NFC rút trích tự động từ lịch sử vận hành thực tế (Top lỗi chấm chéo `three_fixes` và tiêu chí rớt điểm theo từng `SKILL.md`, các cặp `Diff-Coaching` AI viết sai → Sếp sửa đúng, lý do ngắt cầu chì tụt bậc `trust_ladder`, bảng điểm `model_eval_ledger` theo `Opus/Sonnet/Haiku`, danh mục `SKILL.md` tùy biến và ROI từng vai — toàn bộ đi qua `redact_secrets`).
     - `db/office_brain.db` + `wiki/**` + `CURRENT_RULES.md` + `company.json` + `ops/*.md` + `nhat-ky/*.md` + `.claude/{agents,skills}/**` *(tuyệt đối không kèm bất kỳ file `.env` hay `secrets/` nào)*.
3. **Giao thức Cổng Đẩy Về Hub Trung Tâm (Upstream Sync Contract):**
   - Khóa kết nối lưu **ngoài workspace** tại `<registry_dir>/secrets/<company_slug>.env`:
     - `AI_OFFICE_BACKUP_HUB_URL`: chỉ chấp nhận `https://...` (hoặc `http://127.0.0.1` / `http://localhost` phục vụ kiểm thử nội bộ — chặn SSRF sang dải nội bộ khác).
     - `AI_OFFICE_BACKUP_HUB_TOKEN`: khóa xác thực riêng của từng máy khách; trên API/UI chỉ trả trạng thái `token_configured: true/false` và chuỗi che `••••`, không bao giờ trả ngược khóa thô ra trình duyệt.
   - Bảng `backup_snapshots` trong SQLite theo dõi lịch sử bản chụp và trạng thái đồng bộ: `local_only` (khi chưa gắn URL Hub), `synced` (đã đẩy thành công), `failed_retry` (lưu lỗi khi đứt mạng để lần chạy sau tự đẩy bù).
   - Khi có `AI_OFFICE_BACKUP_HUB_URL`, hàm đồng bộ gửi `POST <HUB_URL>` (`application/zip` raw body) kèm bộ headers chuẩn hóa để Server công ty mẹ nhận và phân loại tự động theo từng khách hàng:
     - `Authorization: Bearer <AI_OFFICE_BACKUP_HUB_TOKEN>`
     - `X-VanPhongAI-Company-Slug: <company_slug>`
     - `X-VanPhongAI-Snapshot-Id: <snapshot_id>`
     - `X-VanPhongAI-SHA256: <bundle_sha256>`
     - `X-VanPhongAI-Schema-Version: 5.0.0`
   - Hỗ trợ cả 3 đường kích hoạt: bấm nút trên Web CRM (`POST /api/v4/backup/create`, `POST /api/v4/backup/sync`), tải `.zip` trực tiếp (`GET /api/v4/backup/download/{snapshot_id}`), hoặc gọi lệnh CLI `ai-office backup-sync` để gắn sẵn vào lịch chạy đêm `22:30` của máy khách.

---

### 5.5. Tích Hợp Không Gian Văn Phòng 2D & 3D (Thực Hiện Ở Giai Đoạn Cuối)

1. **Điều phối 3 chế độ trong `App.tsx`:**
   - **`crm` (Mặc định khi mở trình duyệt):** Chỉ render `CrmAppShell`, không mount canvas 2D/3D (`0%` tải WebGL).
   - **`crm_pip` (Cửa sổ nổi Mini PiP):** Vẫn giữ nguyên màn hình CRM đang làm việc, gắn thêm khung nổi góc dưới bên phải (`SpatialPipOverlay`, mặc định `380×260px`, có nút đổi `2D Pixel <-> 3D Diorama`, phóng to toàn khung, hoặc đóng lại) mount trực tiếp `officeRegion`.
   - **`spatial` (Văn phòng 2D/3D Toàn khung):** Hiển thị đầy đủ không gian 16+ bàn làm việc (`2D Pixel`, `3D Chibi`, `3D Pixel Voxel`, 3 ca ánh sáng, tường cắt tự động), gắn thêm nút **`← Về Quản Trị CRM`** nổi bật trên `VnTopControlBar`.
2. **Liên kết hai chiều:**
   - Bấm **`Xem bàn 2D/3D`** trên thẻ Phòng ban / Nhân sự trong CRM → tự bật `crm_pip` (nếu đang ở `crm`), chọn đúng `agentId` theo `roleSlug` / `seat_uid` và lia camera tới bàn đó.
   - Bấm vào **Đèn hiệu Bàn CEO** trong 2D/3D → chuyển về `crm` mở tab **`4. Phê duyệt`**.
   - Bấm vào nhân vật đang hiện bong bóng chờ trả lời câu hỏi → mở ngay hộp **`QuestionPickerModal`** của nhân vật đó.
3. **`[Quyết định kỹ thuật của Builder — Giữ xanh 100% bộ test cũ]`:** Khi `!isBrowserRuntime` (VS Code extension) hoặc `isE2E === true` hoặc URL có `?view=office`, ứng dụng vào thẳng `spatial` như cũ để toàn bộ Vitest & Playwright E2E hiện có không thay đổi hành vi.

---

## 6. Phần Giao Quyền Cho Người Triển Khai (Left to the Builder)

Các chi tiết hoàn thiện vi mô sau do người code chủ động quyết định miễn giữ đúng các ràng buộc trên:
- Bố cục lưới responsive chi tiết trên màn hình nhỏ / tablet (ẩn gọn Sidebar thành ngăn trượt trên mobile `< 768px`).
- Biểu tượng SVG nội tuyến (inline clean stroke icons) cho 6 mục Sidebar để không phải cài thêm thư viện icon nặng ngoài `package.json`.
- Thời gian hiệu ứng chuyển cảnh mượt (`150–200ms`) khi mở ngăn đọc bản nháp và khi bật/tắt khung Mini PiP 2D/3D.
