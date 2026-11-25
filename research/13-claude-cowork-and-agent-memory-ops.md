# 13. Cơ Chế Vận Hành Trên Claude Cowork, Bộ Nhớ Bền Vững & Tối Ưu Chi Phí Agent (`Cross-Host & Memory Ops`)

Tài liệu này đúc kết các cơ chế kỹ thuật thực chiến được quét bằng `Lightpanda` từ hai kho mã nguồn chuyên sâu về vận hành Agent dài hạn:
1. **`thedotmack/claude-mem`** (`cowork/skills/mem-setup/SKILL.md`, `cowork/skills/agent-cost-report/SKILL.md`) — hơn 35,000★, chuyên trị bài toán lưu trữ bộ nhớ xuyên phiên trên Claude Code & ứng dụng Claude Desktop / Cowork.
2. **`mattpocock/skills`** (`chief-of-staff/SKILL.md`, `wizard/SKILL.md`, `retro/SKILL.md`) — bộ quy trình điều phối subagent bằng con trỏ ngữ cảnh, sổ wiki lịch sử bất biến, trình cài đặt tương tác tại chỗ và họp rút kinh nghiệm tự động hóa kiểm lỗi.

Những phát hiện này giải quyết trực tiếp bài toán cốt lõi của mô hình kinh doanh **"đến trực tiếp doanh nghiệp cài đặt văn phòng AI chạy trên gói thuê bao sẵn có (Claude Cowork / ChatGPT / Antigravity)"**.

---

## 1. Giải Quyết Bẫy "Container Tạm Thời" Của Claude Cowork (`Ephemeral Container Trap`)

### 1.1. Phát hiện kỹ thuật quan trọng từ `claude-mem/cowork`
Trong tài liệu kỹ thuật `cowork/skills/mem-setup/SKILL.md`, đội ngũ phát triển `claude-mem` cảnh báo một đặc tính kiến trúc sống còn của ứng dụng **Claude Desktop / Cowork**:
> **Các container chạy bên trong ứng dụng Claude app là tạm thời (`ephemeral`)**: mọi chỉnh sửa trực tiếp vào thư mục plugin đã cài bên trong container chỉ tồn tại trong phiên chat hiện tại và **bị xóa sạch khi đóng phiên** (trừ khi đóng gói lại thành file `.plugin` để cài lại, hoặc ghi ra thư mục máy chủ bên ngoài / kết nối qua tiến trình MCP chạy trên máy thật).

### 1.2. Kiến trúc Bất Biến Khi Đi Cài Đặt Trực Tiếp Tại Doanh Nghiệp
Từ phát hiện trên, kiến trúc Repo V1 của chúng ta khóa cứng **3 nguyên tắc triển khai tại máy doanh nghiệp**:
1. **Tách rời hoàn toàn `Bộ Skill tĩnh` và `Kho Dữ liệu sống (hive/)`:**
   - Thư mục `hive/` (`ssot/`, `registry.json`, `tasks.json`, `lessons.md`, `log.jsonl`) luôn nằm trên **thư mục ổ cứng thật của doanh nghiệp** (ví dụ `D:\CongTyABC\VanPhongAI\hive\`, được bảo vệ bằng Git nội bộ hoặc thư mục dùng chung nội bộ), **tuyệt đối không bao giờ nằm bên trong sandbox tạm của plugin**.
2. **Kết nối qua `Local MCP Server` + `Workspace Folder Mount`:**
   - Trên **Claude Code / Antigravity / Codex CLI**: Mở trực tiếp tại thư mục dự án trên ổ cứng thật và gắn `Local MCP Server` nội bộ.
   - Trên **Claude Desktop / Cowork**: Gắn thư mục dự án trên máy thật làm thư mục làm việc được cấp quyền **kèm** kết nối vào `Local MCP Server` chạy nền trên máy chủ nội bộ của khách hàng. Nhờ vậy, dù nhân viên công ty tắt mở ứng dụng Claude bao nhiêu lần, toàn bộ trí nhớ `hive/` vẫn nguyên vẹn 100%.
3. **Kỷ luật Xử lý Khóa Bí mật Không Thỏa Hiệp (`Non-Negotiable Secret Handling`):**
   - Nhân sự AI (kể cả `CAO` và `tech_and_qa`) **cấm tuyệt đối** in ngược API Key / Token ra cửa sổ hội thoại, cấm truyền khóa bí mật qua tham số dòng lệnh `argv` (dễ lộ trong nhật ký tiến trình hệ điều hành), và cấm ghi vào `hive/ssot/`.
   - Mọi thông tin xác thực chỉ được ghi vào file `.env` cục bộ với quyền truy cập giới hạn và kiểm tra kết nối qua đầu ra đã che dấu (`masked output`, ví dụ `SEPAY_API_KEY: configured [****8a9f], reachable: true`).

---

## 2. Nghệ Thuật Điều Phối Của `CAO`: Ủy Quyền Bằng Con Trỏ & Sổ Lịch Sử Có Ngày Tháng (`Chief-of-Staff Pattern`)

Chưng cất từ `mattpocock/skills/chief-of-staff`, con `CAO` trong Repo của chúng ta được nâng cấp với **2 cơ chế chống tràn ngữ cảnh và chống trôi trí nhớ**:

### 2.1. Ủy Quyền Bằng Con Trỏ Ngữ Cảnh (`Context-Pointer Delegation`)
Sai lầm làm tốn gấp 5 lần token ở các hệ thống đa Agent cũ là điều phối viên copy-paste hàng trang tài liệu SSOT vào lời nhắc giao việc cho từng Agent con. Thay vào đó, mỗi khi `CAO` gọi một chuyên viên AI trên cửa sổ ngữ cảnh mới (`fresh context window`), gói giao việc chỉ gồm đúng **4 dòng ngắn gọn**:
1. **Con trỏ tài liệu (`Pointers`):** Đường dẫn chính xác tới các file cần đọc (ví dụ: `hive/ssot/products-pricing.md#gói-pro`, `hive/tasks.json#task-042`, `hive/lessons.md`). Chuyên viên tự mở đúng file đó để đọc, `CAO` không gõ lại nội dung.
2. **Mục tiêu & Tiêu chí Xong (`Goal & Done Criteria`):** Đầu ra cụ thể cần bàn giao và người chấm chéo tiếp theo.
3. **Phương án đã loại trừ (`Already Ruled Out`):** Những góc tiếp cận đã thử thất bại hoặc chủ doanh nghiệp đã bác bỏ trước đó để chuyên viên không dẫm lại vết xe đổ.
4. **Phạm vi & Lằn ranh đỏ (`Scope & Guardrails`):** Ngân sách/giới hạn không được vượt qua.

Nhờ cơ chế này, cửa sổ hội thoại của `CAO` luôn nhẹ bẫng để trò chuyện mượt mà với Chủ doanh nghiệp cả tuần mà không bị ngộp bộ nhớ.

### 2.2. Ghi Sổ Theo Dòng Lịch Sử, Không Xóa Đè Hiện Tại (`Write History, Not the Present`)
Trong `hive/ssot/` và `hive/lessons.md`, nếu AI cứ lẳng lặng xóa dòng cũ viết đè dòng mới, vài tuần sau không ai nhớ vì sao công ty đổi giá hay vì sao ngừng bán một gói dịch vụ, dẫn tới việc AI lại hồn nhiên đề xuất quay về cách cũ từng lỗ vốn!
- **Quy tắc ghi nhận tri thức bền vững:**
  - Luôn gắn ngày tháng và chủ thể ra quyết định cho mọi thay đổi chính sách: *"Ngày 2026-11-25, Chủ doanh nghiệp quyết định nâng mức miễn phí vận chuyển từ 299.000đ lên 399.000đ do phí sàn tăng."*
  - Không dùng các từ mơ hồ trôi theo thời gian như *"Hiện nay"*, *"Dạo gần đây"*, *"Sắp tới"*.
  - Khi một quy định cũ thay đổi, **giữ lại dòng quyết định cũ nhưng đánh dấu `[ĐÃ THAY THẾ bởi quyết định ngày YYYY-MM-DD]`** ngay bên cạnh.
- **Chu trình 3 bước bảo trì kho SSOT (`Ingest → Query → Lint`):**
  - `Ingest`: Khi chủ doanh nghiệp sửa 1 thông tin (ví dụ đổi giá gói dịch vụ), `CAO` cập nhật đồng bộ trên mọi file liên quan (`products-pricing.md`, `approved-faq.md`) chứ không chỉ sửa 1 chỗ.
  - `Query`: Luôn đọc mục lục trước khi giao việc hoặc ra quyết định.
  - `Lint`: Định kỳ hàng tuần (trong Skill 05 `cao-audit-lessons-and-roi`), quét chéo toàn bộ `hive/ssot/` để bắt các thông tin mâu thuẫn nhau giữa các file hoặc quy định cũ quên đánh dấu thay thế.

---

## 3. Cơ Chế "Họp Rút Kinh Nghiệm 1/5" (`1-in-5 Session Retro`) & Luật Tách Lỗi Cơ Học Khỏi `AGENTS.md`

Một trong những đóng góp sắc bén nhất từ `mattpocock/skills/retro` là giải quyết căn bệnh **"cứ mỗi lần AI làm sai là người dùng lại viết thêm 1 dòng dặn dò vào `AGENTS.md`, đến mức file hướng dẫn dài hàng nghìn dòng khiến AI không còn tuân thủ dòng nào nữa"**.

Skill 05 (`cao-audit-lessons-and-roi`) và Skill 02 (`cao-skill-factory`) áp dụng quy trình **Retro trên 1/5 số phiên làm việc** (ưu tiên các phiên bị trả bài chấm chéo hoặc bị kẹt), phân loại mọi lỗi sai thành **2 nhóm xử lý hoàn toàn khác nhau**:

| Bản chất lỗi sai của AI | Ví dụ thực tế tại doanh nghiệp | Cách khắc phục ĐÚNG (Bắt buộc) | Cách khắc phục SAI (Bị cấm) |
| :--- | :--- | :--- | :--- |
| **1. Lỗi Cơ Học (`Mechanical Violation`)**<br/>*(Có khuôn mẫu cố định, kiểm tra đúng/sai được bằng máy)* | Dùng câu *"Không phải X mà là Y"*, dính từ cấm quảng cáo (*"cam kết 100%"*, *"trị dứt điểm"*), thiếu trường trong `tasks.json`, `description` dài quá 450 ký tự, thiếu link nguồn | **Viết thành hàm kiểm tra tự động trong `scripts/` (`Deterministic Check`)** chặn ngay trước khi cho phép nộp bài! | Viết thêm lời nhắc nhở dài dòng vào `AGENTS.md` hoặc `SOUL.md` rồi cầu mong lần sau AI nhớ đọc. |
| **2. Lỗi Phán Đoán (`Judgement Call`)**<br/>*(Cần tư duy ngữ cảnh, không thể bắt bằng regex/script)* | Lý lẽ xử lý từ chối chưa đủ tinh tế, góc khai thác nỗi đau còn nông, bố cục báo giá chưa làm bật thế mạnh riêng của công ty | Đưa tiêu chí đó vào **Checklist của Người Chấm Chéo (`Reviewer Agent`)** — người chỉ đọc thành phẩm cuối nên đầu óc tỉnh táo nhất (*least context pressure*). | Nhồi hết vào lời nhắc của người đang cặm cụi viết nháp khiến họ quá tải ngữ cảnh. |

**Quy chuẩn giữ gọn gốc dự án:** File `AGENTS.md` / `CLAUDE.md` ở thư mục gốc chỉ đóng vai trò **Bản đồ Điều hướng siêu mỏng (`Navigation Pointers` ≤ 80 dòng)** chỉ đường tới `hive/ssot/`, `hive/registry.json` và thư mục `skills/`. Đồng thời cắt bỏ ngay các câu khẩu hiệu vô tác dụng (*No-ops*, kiểu *"Hãy làm việc thật chuyên nghiệp và sáng tạo"*).

---

## 4. Trình Cài Đặt Tương Tác Dành Cho Kỹ Thuật Viên Đi Triển Khai Tận Nơi (`On-Site Setup Wizard`)

Khi đội triển khai của chúng ta đến trực tiếp văn phòng khách hàng, sẽ luôn có những thao tác **chỉ đích thân Chủ doanh nghiệp mới được phép thực hiện** (đăng nhập tài khoản ngân hàng/SePay, lấy khóa Zalo OA, cấp quyền Fanpage, xác nhận số tài khoản nhận tiền).

Học hỏi trực tiếp kiến trúc `mattpocock/skills/wizard`:
- Repo đóng gói sẵn công cụ dòng lệnh tương tác **`scripts/onsite-wizard`** (hỗ trợ cả Windows PowerShell và macOS/Linux) chia thành từng chặng màn hình độc lập, rõ tiến độ `[Bước 2/5]`:
  1. Tự động bật trình duyệt mở đúng trang quản trị cần lấy thông tin (ví dụ trang tạo Webhook SePay hoặc trang lấy mã Zalo OA).
  2. Chỉ dẫn chính xác từng thao tác bấm nút trên giao diện hiện hành (không bao giờ đoán mò tên nút).
  3. Nhận thông tin nhạy cảm qua chế độ nhập ẩn ký tự (`secret input`) và ghi thẳng vào `.env` theo cơ chế cập nhật an toàn không trùng lặp (`idempotent upsert`).
  4. Chạy lệnh kiểm tra kết nối tại chỗ và xác nhận đèn xanh trước khi sang bước tiếp theo, kết thúc bằng việc chạy tự động **Skill 04 (`cao-gatekeeper-3-tests`)** để nghiệm thu bàn giao ngay trước mặt khách hàng!

---

## 5. Báo Cáo Kinh Tế Theo Đầu Việc & Lãng Phí Làm Lại (`Outcome & Rework Economics`)

Chưng cất từ `claude-mem/cowork/skills/agent-cost-report`, báo cáo tuần/tháng mà Skill 05 và Skill 18 gửi cho Chủ doanh nghiệp được thiết kế theo tư duy của nhà quản lý tài chính chứ không phải báo cáo kỹ thuật:
1. **Đơn vị đo lường trung tâm là `Chi phí & Thời gian trên mỗi Đầu việc Hoàn thành (Completed Outcome)`**, không báo cáo số lượng tin nhắn hay số lượt gọi công cụ rời rạc.
2. **Tách riêng `Chi phí Tạo Giá Trị` và `Chi phí Lãng Phí Do Làm Lại (Failure / Rework Waste)`:**
   - Tự động thống kê bao nhiêu phần trăm thời gian/lượt chạy bị tiêu tốn do: *Trả bài chấm chéo (`Rework`)*, *Lặp vòng quẩn quanh (`Looping`)*, *Kẹt chờ dữ liệu (`Blocked work`)*, *Đọc đi đọc lại cùng một tài liệu (`Context re-read`)*, hoặc *Chạm cổng chặn vượt quyền (`Unauthorized action attempt`)*.
   - Nhờ con số lãng phí minh bạch này, mỗi tuần `CAO` chỉ đích danh được: *"Tuần qua khâu Viết bài bán hàng phải sửa lại 4 lần do file `approved-faq.md` thiếu chính sách bảo hành sỉ — chỉ cần Sếp chốt bổ sung 3 dòng này là tuần tới giảm ngay 60% thời gian chờ duyệt!"*
3. **Truy vấn Nhật ký 3 Tầng Tiết Kiệm Token (`Progressive Log Recall`):**
   - Khi lập báo cáo kiểm toán từ `hive/log.jsonl`, AI không bao giờ đọc tràn toàn bộ lịch sử chat, mà đi theo 3 bước: *(1) Quét chỉ mục tóm tắt (`Index`) → (2) Khoanh vùng mốc thời gian có sự cố (`Timeline`) → (3) Chỉ mở đọc chi tiết đúng những dòng sự kiện (`Observations`) cần trích dẫn làm bằng chứng*.
