# Cẩm Nang 15: Thiết Kế Trang Quản Trị Trực Quan Kiểu CRM Cho AI Agents, Cầu Nối Câu Hỏi Tương Tác (`Claude Cowork <-> Web`) & Tích Hợp Không Gian 2D/3D

> **Bản thiết kế kiến trúc đã chốt (Confirmed Architecture Spec):** Xây dựng **một Trang Quản Trị trực quan kiểu phần mềm CRM doanh nghiệp** đặt làm màn hình điều khiển trung tâm duy nhất tại `pixel-office/webview-ui` (`:3100`), dùng tông **Sáng chuẩn SaaS (`Be Vietnam Pro`) + nút gạt Sáng/Tối**. Hệ thống bao gồm: **(1) Bộ câu hỏi trắc nghiệm tương tác (`Question Picker` kiểu `1-2-3 + Recommended + Other + Skip/Submit`)** chạy ngay lúc mới vào lần đầu và **bắt trực tiếp mọi câu hỏi `AskUserQuestion` từ Claude Cowork / Claude Code lên Web để trả lời ngay trên Web**; **(2) 6 phân hệ quản trị** khai thác trọn vẹn 100% API repo đã làm sẵn (loại bỏ hoàn toàn chấm công/bảng lương con người); và **(3) Tích hợp không gian Văn phòng 2D/3D** (chuyển toàn màn hình + cửa sổ nổi Mini PiP + nhảy hai chiều từ nhân sự/phòng ban tới đúng bàn làm việc) sau khi hoàn thiện xong phần CRM.

---

## 1. Phạm Vi Đã Chốt & Quyết Định Kiến Trúc Cốt Lõi

### 1.1. Tuyên Ngôn Phạm Vi (In-Scope vs Out-of-Scope)

| Hạng mục | Quyết định đã chốt |
| :--- | :--- |
| **Định vị sản phẩm** | Trang **Quản Trị Doanh Nghiệp kiểu CRM dành riêng cho đội ngũ AI Agents** — chủ doanh nghiệp ngồi tại **một màn hình Web duy nhất (`:3100`)** để khảo sát khởi tạo, trả lời câu hỏi của AI, quản lý phòng ban, giao việc, đọc/sửa/duyệt bài và xem báo cáo tiền thật. |
| ** Tái sử dụng Backend** | Khai thác **100% nghiệp vụ và API đã hoàn thiện** trong `src/ai_office/webapp/server.py`, `office_ops.py`, `roster_catalog.py`, `memory_store.py`, `wiki_sync.py`, `sales_enablement.py`, `sepay_bridge.py`. Chỉ bổ sung duy nhất **cầu nối hàng đợi câu hỏi tương tác (`AskUserQuestion` Bridge)** giữa `office_hook.py` <-> `:8080` <-> `:3100`. |
| **Giao diện & Thị giác** | Mặc định **Tông Sáng chuẩn phần mềm CRM doanh nghiệp** (như Base / Lark / HubSpot) dùng bộ font tiếng Việt cục bộ **`Be Vietnam Pro`** sẵn có trong repo + có nút chuyển **Sáng / Tối (`Light / Dark`)**. Tách biệt hoàn toàn CSS của CRM khỏi CSS pixel-art của màn game. |
| **Loại trừ (Out of Scope)** | **Không có chấm công, tính lương, xin nghỉ phép hay quản lý nhân sự con người**; không tự bịa thêm quy trình AI ngoài những gì repo đã định nghĩa; không tạo thêm thư mục frontend rời ở gốc repo làm vỡ kịch bản đóng gói `.zip`. |

### 1.2. Đánh Giá Ưu / Nhược Điểm 3 Hướng Đặt Giao Diện & Lý Do Chốt Hướng 1

Đối chiếu trực tiếp với trình đóng gói thương mại `scripts/package_release.py`, kịch bản chạy dịch vụ `deploy/windows-vps/start-office.ps1` và máy chủ `pixel-office/server/src/vnOfficeBridge.ts`:

| Tiêu chí kỹ thuật | **Hướng 1 (ĐÃ CHỐT): Đặt trong `pixel-office/webview-ui` (`:3100`)** | **Hướng 2: Làm trên `src/ai_office/webapp` (`:8080`)** | **Hướng 3: Tạo thư mục mới (`crm-ui/`)** |
| :--- | :--- | :--- | :--- |
| **Công nghệ có sẵn** | Sẵn **React 19 + TypeScript + Tailwind CSS v4 + Vite 8**, có sẵn reverse-proxy đồng nguồn sang `:8080` và WebSocket `/ws` thời gian thực. | Đang là HTML/JS thuần thế hệ `v3.0` cũ; muốn lên CRM hiện đại phải gắn thêm pipeline build tĩnh vào `src/ai_office/webapp/static/`. | Sạch từ đầu nhưng phải duy trì 2 bộ `node_modules` và 2 cấu hình bundler song song. |
| **Độ mượt khi ghép 2D/3D ở bước cuối** | **Tuyệt đối liền mạch (chung 1 cây React, chung cổng `:3100`):** Bật toàn màn hình hoặc thu nhỏ cửa sổ nổi **Mini PiP 2D/3D** trực tiếp bằng state React, `0` cần `iframe`, `0` lệch token WebSocket, `0` nhân đôi bộ nhớ WebGL. | **Bị ngăn cách bởi 2 cổng (`:8080` vs `:3100`):** Bắt buộc nhúng 2D/3D qua `<iframe>` chéo cổng và đồng bộ bằng `postMessage`, nặng và dễ lệch trạng thái. | Vướng bài toán nhúng chéo cổng y hệt Hướng 2. |
| **Tương thích bộ đóng gói `.zip`** | **Giữ nguyên 100%:** `package_release.py` đã đóng gói sẵn `pixel-office/dist/`, lệnh `/vanphong-ai:van-phong` mở sẵn `http://127.0.0.1:3100`. | Giữ được đường dẫn nếu xuất file build vào `webapp/static/`, nhưng sinh ra 2 địa chỉ web gây rối cho người dùng cuối. | **Phá vỡ hợp đồng đóng gói:** Phải sửa `package_release.py`, `cai-dat.ps1`, `cai-dat.sh` và `start-office.ps1`. |
| **Điểm cần lưu ý & Cách xử lý** | Cần tránh xung đột CSS pixel và giữ bộ test E2E cũ -> **Giải pháp:** Tách thư mục `src/crm/` độc lập CSS (`data-crm-theme`), mặc định trình duyệt mở CRM Shell, giữ nguyên đường mount Canvas khi chạy VS Code extension hoặc cờ `isE2E`. | Chạy lẻ được khi tắt Node `:3100`, nhưng thiệt hại lớn ở khâu tích hợp 2D/3D và realtime WebSocket. | Chi phí bảo trì cao nhất, không mang lại lợi ích thêm so với Hướng 1. |

---

## 2. Thiết Kế Hệ Thống Bộ Câu Hỏi Tương Tác (`Question Picker`) & Cầu Nối `Claude Cowork <-> Web`

Đây là cơ chế giao tiếp cốt lõi biến **Web CRM thành màn hình điều khiển trung tâm duy nhất**, giúp người dùng trả lời mọi câu hỏi thiết lập ban đầu lẫn câu hỏi phát sinh từ AI ngay trên giao diện chọn trực quan.

### 2.1. Đặc Tả Component Hộp Câu Hỏi Chuẩn (`QuestionPickerCard`)

Giao diện hộp câu hỏi trên Web được thiết kế đồng nhất cho cả **Khảo sát khởi tạo** lẫn **Câu hỏi bắt từ Claude Cowork**:

```text
┌──────────────────────────────────────────────────────────────────────────────────┐
│ [?]  Phòng Chiến Lược (leader) đang hỏi · Bước làm rõ mục tiêu          [Thu gọn]│
│      Bạn muốn ưu tiên kênh phân phối nào cho chiến dịch tuần này?                │
├──────────────────────────────────────────────────────────────────────────────────┤
│  [1] (Khuyên dùng) TikTok & Reels khung dọc 1080x1920                            │
│      Tận dụng dây chuyền autovideo có sẵn, đo tỷ lệ xem hết sau 24–48h.          │
│                                                                                  │
│  [2] Bài viết sâu SEO/GEO trên Website + Chuỗi ảnh Carousel Facebook             │
│      Phù hợp sản phẩm B2B cần giải thích kỹ bảng giá và hóa đơn VAT.             │
│                                                                                  │
│  [3] Kết hợp đồng bộ 1 nghiên cứu ra đủ 4 kênh                                   │
│      Tốn thêm lượt chấm chéo của Trưởng phòng trước khi lên lịch tuần.           │
│                                                                                  │
│  [4] Khác (tự nhập câu trả lời của bạn...)                                       │
│                                                                                  │
│  Hỗ trợ phím tắt 1..4 · Enter để gửi                     [Bỏ qua]  [Gửi trả lời] │
└──────────────────────────────────────────────────────────────────────────────────┘
```

- **Quy tắc hành vi UI:**
  1. Hỗ trợ cả **Chọn 1 (`multiSelect: false` — radio đánh số `1..N`)** và **Chọn nhiều (`multiSelect: true` — checkbox đánh số `1..N`)**.
  2. Phương án đề xuất luôn nằm ở vị trí `[1]` gắn nhãn **`(Khuyên dùng)`** nổi bật.
  3. Luôn tự động sinh dòng cuối **`Khác (nhập câu trả lời riêng)`**: khi bấm hoặc gõ phím số tương ứng, ô nhập văn bản mở ra ngay bên dưới.
  4. Nếu một lượt có nhiều câu hỏi (`1..4` câu trong cùng mảng `questions`), hiển thị thanh chấm tiến độ `Câu 1/3` và chuyển mượt từng câu trước khi gửi trọn gói.

### 2.2. Luồng 1 — Bộ Câu Hỏi Khởi Tạo Ngay Khi Mở Web Lần Đầu (`Initial Onboarding Flow`)

Khi mở `http://127.0.0.1:3100`, Web CRM đọc mảng `onboarding` và `wiki_status` từ `GET /api/v4/state`:

- **Điều kiện kích hoạt tự động:** Nếu Bước 1 (*Khảo sát & Phỏng vấn chủ doanh nghiệp*) hoặc Bước 2 (*Duyệt đội hình lõi + module*) trong `onboarding` còn ở trạng thái `pending` / `in_progress` (hoặc chủ bấm nút **"Khảo sát / Thiết lập lại"** trên Header).
- **Cấu trúc câu hỏi từng bước (chuyển hóa trực tiếp từ `templates/forms/khao-sat-thuong-hieu.md` và `templates/lifecycle-skills/khoi-tao/SKILL.md`):**
  - **Chặng A — Định hình Ngành & Mô hình Kinh doanh:** Chọn 1 trong 6 mẫu ngành chuẩn của repo (`Ăn uống`, `Bán hàng Online`, `B2B Dịch vụ`, `Dịch vụ Địa phương`, `Giáo dục / Chuyên gia`, `Phần mềm / Ứng dụng` + ô `Khác`), tệp khách hàng chính và kênh bán hiện hữu.
  - **Chặng B — Sản phẩm, Giá bán & Luật Cấm Thương hiệu (tối đa 3 câu/lượt):** Nhập/chọn sản phẩm chủ lực, chính sách bảo hành/đổi trả, cách xưng hô thương hiệu và các từ khóa/lời hứa cấm tuyệt đối.
  - **Chặng C — Đề xuất & Chốt Đội Hình AI (`6 vai lõi` + gợi ý `vai module` theo mẫu ngành vừa chọn) + Mức gói Claude:** Bấm tích chọn các vai muốn bật ngay và ngân sách/mục tiêu 90 ngày.
- **Lưu trữ bền vững & Chống mất dữ liệu giữa chừng:**
  - Mỗi lượt bấm `Gửi trả lời` đều ghi lưu ngay vào `.memory/office_brain.db` + cập nhật bản thảo `wiki/ho-so-doanh-nghiep.md` (chuẩn UTF-8 NFC) và trạng thái `onboarding_steps` (`/api/v4/onboarding/step`). Tắt trình duyệt mở lại sẽ tiếp tục đúng câu đang dở.
  - Ở bước cuối khi chủ bấm **`Duyệt Hồ sơ & Đội hình`**, Web gọi thẳng `/api/v4/wiki/approve` (`ho-so-doanh-nghiep.md` -> `VERIFIED`) và `/api/v4/roster/enable` để đồng bộ toàn bộ nhân sự vào cả CRM lẫn phòng 2D/3D.

### 2.3. Luồng 2 — Cầu Nối Bắt Câu Hỏi `AskUserQuestion` Từ Claude Cowork / Claude Code Lên Web CRM

Khi bất kỳ phiên AI nào đang chạy trong **Claude Cowork (Claude Desktop)** hoặc **Claude Code CLI** gọi công cụ hỏi người dùng `AskUserQuestion`, hệ thống bắt giữ và định tuyến thẳng lên Web CRM để chủ doanh nghiệp bấm chọn tại một nơi duy nhất:

```mermaid
sequenceDiagram
    autonumber
    participant Claude as Claude Cowork / Claude CLI
    participant Hook as office_hook.py (PreToolUse: AskUserQuestion)
    participant Core as Python FastAPI (:8080)
    participant Bridge as Fastify WS Bridge (:3100)
    participant Web as Trang Quản Trị Web CRM (:3100)

    Claude->>Hook: Gọi tool AskUserQuestion (JSON stdin: session_id, tool_input.questions)
    Hook->>Hook: Tra vai nhân sự từ .claude/state/session_roles.json (vd: leader / ceo)
    Hook->>Core: POST /api/v4/questions/enqueue (session_id, role_slug, questions)
    Core->>Bridge: Đẩy sự kiện nội bộ (question_pending) + lưu SQLite pending_questions
    Bridge-->>Web: Broadcast WebSocket { type: "vnQuestionPending", item }
    Web->>Web: Bật ngay Hộp chọn QuestionPickerCard nổi trên màn hình CRM (+ âm báo nhẹ)
    Note over Hook,Core: Hook giữ kết nối chờ (long-poll / poll nhẹ mỗi 400ms) tới khi có câu trả lời

    Web->>Bridge: Chủ chọn phương án (1..N hoặc Khác) -> POST /api/v4/questions/{id}/answer
    Bridge->>Core: Chuyển tiếp câu trả lời của Chủ doanh nghiệp
    Core-->>Hook: Trả JSON kết quả { status: "answered", answers: [...] }
    Hook-->>Claude: Ghi ra stdout: hookSpecificOutput (permissionDecision: "allow", updatedInput có answers)
    Bridge-->>Web: Broadcast { type: "vnQuestionResolved", id } -> Đóng hộp câu hỏi & lưu lịch sử
    Claude->>Claude: Nhận câu trả lời như gõ trực tiếp, tự động chạy tiếp công việc!
```

#### Chi Tiết Kỹ Thuật Đảm Bảo Chạy Ổn Định 100%

1. **Cấu hình Hook trong `.claude/settings.json` (`src/ai_office/workspace_manager.py`):**
   Bổ sung matcher riêng cho `AskUserQuestion` trong `PreToolUse` với `timeout: 600` (10 phút chờ chủ bấm chọn trên Web mà không ảnh hưởng tới `timeout: 10` của các hook khác):
   ```json
   {
     "matcher": "AskUserQuestion",
     "hooks": [
       {
         "type": "command",
         "command": "\"<python>\" \"<engine>/src/ai_office/hooks/office_hook.py\"",
         "timeout": 600
       }
     ]
   }
   ```
2. **Định dạng JSON trả ngược từ `office_hook.py` về Claude Cowork (`stdout`):**
   Tuân thủ đúng đặc tả `PreToolUse` của Claude Code để điền câu trả lời vào `updatedInput` (giữ nguyên toàn bộ trường gốc `question`, `header`, `options`, `multiSelect` của từng phần tử nhằm tránh lỗi hỏng schema):
   ```json
   {
     "hookSpecificOutput": {
       "hookEventName": "PreToolUse",
       "permissionDecision": "allow",
       "updatedInput": {
         "questions": [
           {
             "question": "...",
             "header": "...",
             "options": [{ "label": "...", "description": "..." }],
             "multiSelect": false,
             "answers": ["Phương án chủ vừa chọn hoặc nội dung ô Khác"]
           }
         ]
       }
     }
   }
   ```
3. **Bền vững khi F5 trình duyệt hoặc nhiều AI hỏi cùng lúc:**
   - Bảng `office_questions` trong `.memory/office_brain.db` lưu đầy đủ trạng thái (`pending`, `answered`, `skipped`, `expired`). Nếu người dùng F5 trang Web CRM, `GET /api/v4/state` trả kèm danh sách `pending_questions` để hộp câu hỏi hiện lại ngay lập tức, không mất lượt chờ.
   - Nếu cùng lúc cả `Nghiên cứu` và `Content` đều đặt câu hỏi, hộp câu hỏi xếp hàng đợi theo tab nhân sự (`[1/2 đang chờ: Nghiên cứu]`, `[2/2: Content]`) kèm huy hiệu đếm đỏ trên thanh Header.
   - Nếu người dùng bấm **`Bỏ qua (Skip)`** hoặc hết thời gian chờ `timeout`, hook trả về trạng thái hủy an toàn để phiên Claude không bị treo cứng.

---

## 3. Thiết Kế Khung Giao Diện CRM & 6 Phân Hệ Nghiệp Vụ (Khớp 100% API Đã Có)

### 3.1. Bố Cục Khung Ứng Dụng (`CrmAppShell`)

```text
┌──────────────────────┬───────────────────────────────────────────────────────────────────┐
│  VANPHONG AI CRM     │ [Tìm kiếm nhanh...]   [? Câu hỏi chờ: 1] [🔴 Chờ duyệt: 2] [☀️/🌙]│
│  Công ty: Tên Thương │                       [Chế độ: Quản trị CRM | PiP 3D | Full 2D/3D]│
├──────────────────────┼───────────────────────────────────────────────────────────────────┤
│  1. Tổng quan        │                                                                   │
│  2. Phòng ban & AI   │   VÙNG NỘI DUNG CHÍNH RỘNG RÃI (FONT BE VIETNAM PRO SẮC NÉT)     │
│  3. Giao & Bảng việc │   • Thẻ số liệu (KPI Cards) / Bảng dữ liệu / Kanban               │
│  4. Phê duyệt   [2]  │   • Khung đọc chi tiết bài nháp, điểm QA, sửa bài dạy AI          │
│  5. Báo cáo & ROI    │                                                                   │
│  6. Tri thức & Sale  │                                     ┌───────────────────────────┐ │
├──────────────────────┤                                     │ [Mini PiP 2D/3D - Tùy bật]│ │
│  🏢 Văn phòng 2D/3D  │                                     │ Phòng sống thời gian thực │ │
│  ⚙️ Thiết lập ban đầu│                                     └───────────────────────────┘ │
└──────────────────────┴───────────────────────────────────────────────────────────────────┘
```

### 3.2. Bảng Ánh Xạ Chi Tiết 6 Phân Hệ $\leftrightarrow$ Các API Đã Có Sẵn Trong Repo

Tuyệt đối không có tính năng chấm công/nhân sự con người; mọi màn hình đều nối thẳng vào các endpoint thật trong `src/ai_office/webapp/server.py`:

| Phân hệ trên Sidebar | Màn hình & Thao tác trực quan trên CRM | Endpoint Backend có sẵn được sử dụng |
| :--- | :--- | :--- |
| **1. Tổng Quan (`Dashboard`)** | • 4 thẻ chỉ số chính: *Đầu việc đang chạy*, *Tờ trình Làn Đỏ chờ duyệt*, *Doanh thu tiền thật SePay*, *Sự thật VERIFIED*.<br>• Hộp **Câu hỏi AI đang chờ trả lời** (nếu có) & Tiến độ **Onboarding 10 bước** (bấm chuyển trạng thái từng bước).<br>• Khung **6 Lệnh Nhanh 1 Chạm** (*Báo cáo nhanh, Ai đang kẹt?, Duyệt gì hôm nay?, Tổng kết tuần*) + Đèn khám sức khỏe thanh toán 07:30. | • `GET /api/v4/state`<br>• `POST /api/v4/onboarding/step`<br>• `POST /api/v4/commands/quick`<br>• `GET /api/v4/health-checkout`<br>• `GET /api/v4/questions/pending` *(mới)* |
| **2. Phòng Ban & Nhân Sự AI (`Departments`)** | • Chia đúng **6 Phòng ban chuẩn** từ `roster_catalog.py`: *Ban Điều Hành*, *Chiến lược & Nội dung*, *Hình ảnh & Video*, *Quảng cáo & Số liệu*, *Kinh doanh*, *Kỹ thuật*.<br>• Bấm vào từng phòng xem: Trưởng phòng (`is_department_head`), danh sách nhân sự lõi & module, nút **Bật / Tắt vai module**, bậc tự chủ **`Lv.1..Lv.5`** (nút nâng bậc & nút test cầu chì hạ về `Lv.3`), danh sách kỹ năng `SKILL.md` kèm cấp độ, model đang chạy (`Opus / Sonnet / Haiku`), và nút *"Nhảy tới bàn 2D/3D"*. | • `GET /api/v4/roster?active_only=false`<br>• `POST /api/v4/roster/enable`<br>• `POST /api/v4/roster/disable`<br>• `POST /api/v4/trust/promote`<br>• `POST /api/v4/trust/incident` |
| **3. Giao Việc & Bảng Việc (`Tasks & Kanban`)** | • Nút/Form **Giao Mục Tiêu 6 Dòng** (có gợi ý chọn nhanh & kiểm tra lỗi đầu vào).<br>• Chuyển đổi xem dạng **Bảng Kanban** hoặc **Bảng Danh Sách** lọc theo Phòng ban / Người làm / Trạng thái (`queued`, `in_progress`, `in_review`, `awaiting_ceo`, `awaiting_ops`, `done`).<br>• Bấm vào 1 đầu việc mở ngăn đọc chi tiết: nộp/xem bản nháp (`draft_output`), chấm điểm **Chấm chéo 5 tiêu chí × 2đ = 10đ** (`yeu_cau`, `du_kien`, `thuong_hieu`, `dung_duoc_ngay`, `trong_quyen_han` + 3 điểm cần sửa), xác nhận dán **URL xuất bản thực tế (`awaiting_ops`)**, nút quét việc kẹt > 3h, và thư viện xem ảnh ấn phẩm trong `campaigns/`. | • `POST /api/v4/goals/submit`<br>• `POST /api/v4/tasks/submit-draft`<br>• `POST /api/v4/tasks/peer-review`<br>• `POST /api/v4/tasks/{code}/complete-ops`<br>• `POST /api/v4/tasks/scan-3h`<br>• `GET /api/overview` (`rendered_assets` + `/media/*`) |
| **4. Phê Duyệt (`Approvals & Coaching`)** | • Giao diện **2 cột (Danh sách chờ bên trái — Khung đọc & xử lý chi tiết bên phải)** gồm 3 tab con:<br>  1. **Tờ trình Làn Đỏ (`ops/DECISIONS.md`) & Việc chờ CEO (`awaiting_ceo`):** Đọc toàn văn bản nháp gắn với tờ trình, bấm chạy kiểm định chống văn mẫu tiếng Việt (`>= 85/100`, soi mã `[FACT-xxx]`), **sửa bài trực tiếp để dạy AI học quy tắc mới (`Diff-Coaching N >= 2`)**, nhập ghi chú chỉ đạo và bấm **`Duyệt` / `Yêu cầu sửa` / `Bác bỏ`** (hoặc tạo tờ trình mới).<br>  2. **Duyệt 13 Trang Chuẩn `wiki/*.md`:** Xem chủ trang (`owner_role`), số mục còn thiếu dữ liệu và bấm `Duyệt -> VERIFIED`.<br>  3. **Duyệt Đổi Bậc Model (`Opus / Sonnet / Haiku`):** Đối chiếu mã `DEC-xxx` đã duyệt để áp dụng khuyến nghị nâng/hạ model. | • `GET /api/decisions`<br>• `POST /api/decisions/verdict`<br>• `POST /api/decisions/enqueue`<br>• `POST /api/qa/verify-copy`<br>• `POST /api/coaching/learn`<br>• `GET /api/v4/wiki/status`<br>• `POST /api/v4/wiki/approve`<br>• `GET /api/v4/model-eval`<br>• `POST /api/v4/model-eval/apply` |
| **5. Báo Cáo & Tài Chính / ROI (`Reports & Finance`)** | • **Báo cáo Tối 21:00:** Trình bày dạng thẻ số liệu + bản tóm tắt chuẩn điện thoại dễ đọc.<br>• **Đối soát Kế toán 22:00 (3 Luật Thép SePay/VietQR):** Hiển thị rõ *Đơn đã vào tiền thật*, *Doanh thu thuần*, *Tổng chi phí tháng*, *ROI tháng* + biểu mẫu ghi nhận khoản chi mới.<br>• **Bảng Hiệu suất & ROI từng Nhân sự AI:** Thống kê số việc xong (`done_tasks`), số giờ tiết kiệm (`hours_saved`), chi phí phân bổ và chi phí trên mỗi đầu việc (`cost_per_task_vnd`) cho từng AI.<br>• **Phân bổ Model & Kiểm toán An toàn:** Biểu đồ tỷ trọng `Opus / Sonnet / Haiku` và nút chạy kiểm toán an toàn workspace. | • `GET /api/v4/state` (`daily_21h_report`, `finance_roi`)<br>• `POST /api/v4/finance/cost`<br>• `GET /api/v4/model-eval`<br>• `GET /api/v4/audit/safety` |
| **6. Kho Tri Thức & Bán Hàng (`Knowledge & Sales`)** | • **Tra cứu & Ghi nhớ Bộ nhớ Tiếng Việt Đa thời gian:** Tìm kiếm Hybrid (`VN-FTS5` hỗ trợ không dấu `đ/Đ` + Neural, lọc mốc thời gian `as_of`, lọc `VERIFIED`), thêm sự thật mới tự đồng bộ sang `wiki/`, xem chẩn đoán lỗ hổng tri thức (`knowledge_audit`) & danh sách bài học Sếp đã dạy (`lessons` / `candidates`).<br>• **Bộ công cụ Bán hàng & CSKH:** Tạo đơn hàng kèm mã **VietQR tự động** (hiển thị ảnh QR ngay trên màn hình), chấm điểm phân loại khách tiềm năng **VN-CHAMP-BANT** (`P1 / P2 / P3` + SLA phản hồi), và hộp thử nghiệm/soạn trả lời khách hàng theo **8 kịch bản xử lý từ chối tiếng Việt**. | • `POST /api/memory/recall`<br>• `POST /api/memory/remember`<br>• `POST /api/v4/orders/create`<br>• `POST /api/sales/score-lead`<br>• `POST /api/v4/sales/draft-reply` |

---

## 4. Hệ Thống Giao Diện (`Design System`) — Tông Sáng CRM Chuẩn Doanh Nghiệp + Chế Độ Tối

Để giao diện mới mang đúng trải nghiệm phần mềm CRM hiện đại (như Base.vn, Lark, HubSpot) mà **không làm ảnh hưởng tới CSS pixel-art** của màn hình 2D/3D:

1. **Cô lập Scope CSS (`src/crm/crm-theme.css`):**
   - Toàn bộ giao diện CRM bọc trong thẻ `<div className="vn-crm-root" data-crm-theme={theme}>`.
   - Khai báo `@font-face` nạp trực tiếp bộ font **`Be Vietnam Pro`** (`Regular 400`, `SemiBold 600`, `Bold 700`) thông qua route `/fonts/*` chuyển tiếp từ `:3100` sang `:8080/fonts` (kèm fallback hệ thống `system-ui, sans-serif`).
   - Ghi đè `font-family`, `letter-spacing`, `border-radius: 8px..12px` và `box-shadow` mềm chỉ bên trong `.vn-crm-root`, giữ nguyên 100% biến toàn cục của `.pixel-panel` cho `OfficeCanvas` và `DioramaCanvas`.
2. **Bảng màu 2 chế độ (`Light Default` & `Dark Toggle`):**
   - **Tông Sáng (Mặc định):** Nền trang `#F8FAFC` / `#F6F5F1` dịu mắt khi đọc lâu, bề mặt thẻ trắng `#FFFFFF`, chữ chính `#0F172A` độ tương phản cao, viền mảnh `#E2E8F0`, màu nhấn thương hiệu `#2563EB` (xanh điều hành) và nhóm màu ngữ nghĩa rõ ràng cho 3 Làn (`Xanh #16A34A` · `Vàng #D97706` · `Đỏ khóa cứng #DC2626`).
   - **Tông Tối (Chuyển 1 chạm trên Header, lưu `localStorage`):** Nền `#0B1120`, bề mặt thẻ `#111827`, viền `#1F2937`, chữ `#F1F5F9` — đồng điệu mượt mà khi bật cửa sổ nổi 3D Ca Đêm.

---

## 5. Kiến Trúc Tích Hợp Không Gian Văn Phòng 2D & 3D (Giai Đoạn Sau Khi Xong CRM)

Vì cả **CRM Shell** và **Engine 2D/3D (`OfficeCanvas.tsx` + `DioramaCanvas.tsx`)** cùng nằm trong ứng dụng React tại `pixel-office/webview-ui`, việc ghép nối đạt độ mượt tối đa qua **3 chế độ hiển thị** và **cầu đồng bộ hai chiều**:

### 5.1. Ba Chế Độ Hiển Thị Linh Hoạt

1. **Chế độ Mặc định — `Quản Trị CRM Toàn Khung` (`viewLayout = 'crm'`):**
   - Khi mở `http://127.0.0.1:3100`, người dùng vào thẳng giao diện CRM sáng sủa, nhẹ máy.
   - Không mount WebGL `DioramaCanvas` khi chưa bật (`0%` tải GPU), nhưng WebSocket `/ws` vẫn chạy ngầm để cập nhật tức thì số lượng câu hỏi chờ, tờ trình Làn Đỏ và trạng thái nhân sự.
2. **Chế độ Cửa Sổ Nổi — `CRM + Mini PiP 2D/3D` (`viewLayout = 'crm_pip'`):**
   - Bấm nút **`PiP 2D/3D`** trên thanh Header: một khung cửa sổ nổi gọn gàng (`380×260px`, kéo giãn hoặc thu gọn được) hiện ở góc dưới bên phải màn hình CRM, cho phép đổi nhanh `2D Pixel <-> 3D Diorama`.
   - Khi đang duyệt bài ở mục Phê duyệt hoặc bấm giao mục tiêu 6 dòng, chủ doanh nghiệp nhìn thấy ngay nhân vật AI đứng dậy đi bộ bàn giao hồ sơ hoặc bật đèn hiệu trên bàn CEO theo thời gian thực.
3. **Chế độ Không Gian Toàn Màn Hình — `Văn Phòng 2D/3D` (`viewLayout = 'spatial'`):**
   - Bấm vào mục **`🏢 Văn phòng 2D/3D`** trên Sidebar (hoặc nút phóng to trên khung PiP): mở rộng toàn bộ sàn làm việc 16+ ghế (`2D Pixel`, `3D Chibi`, `3D Pixel Voxel`, 3 chế độ ánh sáng `Nắng Chiều / Hoàng Hôn / Ca Đêm`, tường tự hạ thấp `updateWallCutaway`), kèm nút 1 chạm quay về màn CRM.

### 5.2. Liên Kết Tương Tác Hai Chiều (`CRM <-> 2D/3D`)

- **Từ CRM nhảy sang 2D/3D:**
  - Trên mỗi thẻ **Phòng ban** hoặc thẻ **Nhân sự AI** trong CRM có nút **`Xem bàn 2D/3D`**: bấm vào sẽ mở khung PiP (hoặc chuyển sang sàn 2D/3D), tự động chọn (`selectAgent`) đúng nhân vật mang `seat_uid` đó và lia camera (`follow / orbit target`) thẳng tới bàn làm việc của họ.
- **Từ 2D/3D mở ngược về CRM:**
  - Bấm vào **Đèn hiệu Bàn CEO** trong không gian 3D -> chuyển thẳng sang phân hệ **`4. Phê duyệt`** mở sẵn tờ trình Làn Đỏ đang chờ.
  - Bấm vào một nhân vật đang có bong bóng **`Waiting for your answer` (`AskUserQuestion`)** -> bật ngay hộp **`QuestionPickerCard`** của nhân sự đó để trả lời.
  - Bấm đúp/chọn xem chi tiết nhân vật -> mở hồ sơ công việc & bậc tin cậy của đúng vai đó trong CRM.
- **Bảo toàn tương thích kiểm thử tự động (`Zero Regression`):**
  - Khi chạy trong môi trường VS Code Webview (`!isBrowserRuntime`) hoặc bộ kiểm thử Playwright E2E hiện hữu (`isE2E` hoặc query `?legacyOffice=1`), ứng dụng giữ nguyên chế độ hiển thị Canvas gốc để toàn bộ test unit & E2E sẵn có trong `pixel-office/` tiếp tục xanh 100%.

---

## 6. Tổ Chức Thư Mục Mã Nguồn & Lộ Trình Triển Khai Thực Chiến

### 6.1. Bản Đồ Tệp Nguồn Dự Kiến

```text
VanPhongAI/
├── src/ai_office/
│   ├── hooks/office_hook.py                  # [MỞ RỘNG NHẸ] Bắt PreToolUse(AskUserQuestion) đẩy sang :8080 & trả updatedInput
│   ├── workspace_manager.py                  # [MỞ RỘNG NHẸ] Thêm matcher AskUserQuestion (timeout 600s) vào .claude/settings.json
│   ├── office_ops.py                         # [MỞ RỘNG NHẸ] Lưu/đọc bảng office_questions (pending/answered/skipped)
│   └── webapp/server.py                      # [MỞ RỘNG NHẸ] Thêm /api/v4/questions/{enqueue,pending,answer}
├── pixel-office/
│   ├── server/src/vnOfficeBridge.ts          # [MỞ RỘNG NHẸ] Proxy /api/v4/questions/* + /fonts/* & phát WS vnQuestionPending
│   └── webview-ui/src/
│       ├── crm/                              # [MỚI] Toàn bộ Trang Quản Trị trực quan kiểu CRM
│       │   ├── crm-theme.css                 # Biến màu Light/Dark chuẩn SaaS + @font-face Be Vietnam Pro cô lập sạch
│       │   ├── CrmAppShell.tsx               # Sidebar 6 phân hệ + Header tìm kiếm/cảnh báo/gạt Sáng-Tối/chế độ PiP-Full
│       │   ├── questions/
│       │   │   ├── QuestionPickerModal.tsx   # Hộp chọn 1-2-3 + Recommended + Khác + Skip/Submit (bắt live từ Claude)
│       │   │   └── OnboardingWizard.tsx      # Bộ câu hỏi khởi tạo công ty & chọn đội hình AI ngay lần đầu mở Web
│       │   ├── views/
│       │   │   ├── OverviewDashboardView.tsx # 1. Tổng quan điều hành, 6 lệnh nhanh, Onboarding 10 bước, Sức khỏe 07:30
│       │   │   ├── DepartmentsRosterView.tsx # 2. 6 Phòng ban chuẩn, 16+ vai mô-đun, bật/tắt vai, bậc Lv.1..5 & cầu chì
│       │   │   ├── TasksAndGoalsView.tsx     # 3. Giao mục tiêu 6 dòng, Kanban/Bảng việc, chấm chéo 10đ, dán link Ops
│       │   │   ├── ApprovalsCenterView.tsx   # 4. Duyệt Làn Đỏ chi tiết, đọc nháp, Copy QA, sửa bài dạy AI, duyệt Wiki/Model
│       │   │   ├── ReportsAndFinanceView.tsx # 5. Báo cáo 21:00, Kế toán SePay 3 Luật Thép, chi phí & ROI từng AI
│       │   │   └── KnowledgeAndSalesView.tsx # 6. Bộ nhớ tiếng Việt đa thời gian + Tạo đơn VietQR, chấm điểm Lead, Inbox
│       │   └── spatial/
│       │       └── SpatialPipOverlay.tsx     # Khung cửa sổ nổi Mini PiP 2D/3D & cầu nhảy camera tới bàn nhân sự
│       ├── office/                           # [GIỮ NGUYÊN 100%] OfficeCanvas.tsx (2D) & DioramaCanvas.tsx (3D)
│       └── App.tsx                           # Điều phối chế độ hiển thị (CRM mặc định trên trình duyệt <-> Spatial 2D/3D)
```

### 6.2. Bốn (04) Giai Đoạn Triển Khai Tuần Tự (Làm Chắc CRM Trước $\rightarrow$ Ghép 2D/3D Sau)

1. **Giai đoạn 1 — Cầu nối Bộ Câu Hỏi Tương Tác (`Claude Cowork <-> Web Question Bridge`):**
   - Bổ sung bảng `office_questions` và 3 API `/api/v4/questions/{enqueue,pending,answer}` trên `:8080`, nối proxy + sự kiện WebSocket trên `vnOfficeBridge.ts`, và cập nhật `office_hook.py` bắt `PreToolUse` (`AskUserQuestion`).
   - Dựng component `QuestionPickerModal.tsx` (kiểu `1-2-3 + Khuyên dùng + Khác + Skip/Submit`) và `OnboardingWizard.tsx` cho lần đầu mở Web.
   - *Nghiệm thu:* Khi Claude hỏi bằng `AskUserQuestion`, hộp chọn nảy ngay trên Web, bấm chọn là Claude nhận được câu trả lời và chạy tiếp; mở workspace mới lần đầu hiện đúng luồng hỏi khởi tạo.
2. **Giai đoạn 2 — Dựng Khung CRM Sáng/Tối & 3 Phân Hệ Điều Hành Cốt Lõi (`Tổng quan`, `Phòng ban`, `Giao & Bảng việc`):**
   - Dựng `CrmAppShell.tsx` + `crm-theme.css` (`Be Vietnam Pro`, gạt Sáng/Tối).
   - Hoàn thiện màn **Tổng quan**, **6 Phòng ban & 16+ Nhân sự AI** (bật/tắt module, nâng/hạ bậc `Lv.1..5`) và **Giao mục tiêu 6 dòng & Bảng việc chấm chéo 5 tiêu chí**.
   - *Nghiệm thu:* Thao tác mượt trên toàn bộ dữ liệu thật từ `/api/v4/state` và `/api/v4/roster`, không dính bất kỳ thành phần chấm công con người nào.
3. **Giai đoạn 3 — Hoàn Thiện Phân Hệ `Phê duyệt Chi tiết`, `Báo cáo & ROI` và `Kho Tri thức & Bán hàng`:**
   - Dựng màn **Phê duyệt Master-Detail** (đọc toàn văn nháp, chạy Copy QA, sửa bài dạy AI `Diff-Coaching`, chốt Làn Đỏ, duyệt Wiki & đổi Model), màn **Báo cáo 21h & Kế toán SePay / ROI từng AI**, và màn **Bộ nhớ tiếng Việt + Đơn VietQR / Chấm điểm Lead / Kịch bản Inbox**.
   - *Nghiệm thu:* Đủ 6/6 phân hệ trên Sidebar hoạt động trọn vẹn 100% các API sẵn có của repo.
4. **Giai đoạn 4 — Tích Hợp Không Gian Văn Phòng 2D & 3D (`Full View + Mini PiP + Nhảy Bàn Hai Chiều`):**
   - Đấu nối `OfficeCanvas` (2D Pixel) và `DioramaCanvas` (3D Chibi / 3D Pixel Voxel) vào `CrmAppShell` với 3 chế độ (`CRM thuần 0% GPU` / `Cửa sổ nổi Mini PiP` / `Sàn 2D-3D toàn màn hình`).
   - Nối nút *"Xem bàn 2D/3D"* từ thẻ Phòng ban/Nhân sự sang camera 2D/3D và nối ngược sự kiện click đèn hiệu bàn CEO / bong bóng câu hỏi về lại màn Phê duyệt / Hộp câu hỏi trên CRM.
   - *Nghiệm thu:* Build sạch `pixel-office/dist/`, xanh toàn bộ bộ test Vitest + Playwright E2E hiện hữu và `scripts/package_release.py --dry-run`.

---

## 7. Tài Liệu & Chuẩn Kỹ Thuật Đối Chiếu

1. **Claude Code Hooks & `AskUserQuestion` Tool Specification (2025–2026):** Đặc tả sự kiện `PreToolUse` (`matcher: "AskUserQuestion"`), cấu trúc đầu vào `tool_input.questions` (`question`, `header`, `options`, `multiSelect`) và phản hồi điều khiển `hookSpecificOutput` (`permissionDecision: "allow"`, `updatedInput`) (`https://code.claude.com/docs/en/hooks`, đối chiếu tháng 12/2026).
2. **Paperclip AI Control Plane & Thực tiễn Quản trị Quy trình Doanh nghiệp Việt Nam (`Base.vn`, `Lark`, `MISA AMIS`, 2025–2026):** Mẫu bố cục SaaS CRM phân tách phòng ban, bảng việc Kanban, hộp thư phê duyệt kèm ngữ cảnh và đối soát doanh thu thực tế (`https://paperclip.ing`, `https://base.vn`, `https://amis.misa.vn`).
3. **Mã nguồn chuẩn `VanPhongAI OS v5.0`:** Đối chiếu trực tiếp với `src/ai_office/webapp/server.py`, `src/ai_office/office_ops.py`, `src/ai_office/roster_catalog.py`, `src/ai_office/hooks/office_hook.py`, `src/ai_office/workspace_manager.py`, `templates/lifecycle-skills/khoi-tao/SKILL.md`, `templates/forms/khao-sat-thuong-hieu.md`, `scripts/package_release.py` và `pixel-office/` (12/2026).
