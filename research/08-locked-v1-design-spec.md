# 08. Bản Thiết Kế Đã Chốt Cho Phiên Bản V1 (`Locked V1 Design Specification`)

Tài liệu này là **Nguồn Sự Thật Duy Nhất (`Master Spec`)** khóa toàn bộ các quyết định kiến trúc, ranh giới hệ sinh thái `ALL1`, cơ chế Quiz đa chiều và lộ trình kiểm thử thực chiến sau các vòng phỏng vấn thiết kế (`/grill-me`).

---

## 1. Bối Cảnh Sản Phẩm & Định Vị Trong Hệ Sinh Thái `ALL1`

- **Vai trò cốt lõi của Repo `VanPhongAI`:** Đóng vai trò **Tầng 1 — Bộ Não Chiến Lược & Điều Hành Trung Tâm (`AI Brain`)** có thể áp dụng tổng quát cho **mọi loại hình doanh nghiệp**, đồng thời kết nối trực tiếp với các nền tảng trong hệ sinh thái `ALL1`:
  1. **Nối xuống Tầng 2 (`ALL1 WorkFlow` — Tạo Hình ảnh & Video hàng loạt):** Văn Phòng AI khóa `Master Brand Bible`, săn nỗi đau khách hàng, viết kịch bản `Hook–Story–Offer` và đóng gói thành lệnh sản xuất chuẩn (`workflow-job.json` + bảng phân cảnh) đẩy sang `ALL1 WorkFlow`, sau đó nghiệm thu chất lượng.
  2. **Nối 2 chiều với Tầng 4 (`ALL1 Chat` — Gom tin nhắn Zalo, Zalo OA, FB, Web & Chốt đơn 24/7):**
     - *Chiều đi:* Đúc trọn bộ `Brand Knowledge Base` (Giọng thương hiệu, Bảng giá SSOT, FAQ chuẩn, 8 kịch bản xử lý từ chối, 5 còi báo động chuyển người thật, Chăm sóc sau mua) nạp xuống huấn luyện AI Sale trên `ALL1 Chat`.
     - *Chiều về:* Đọc dữ liệu câu hỏi thật, thắc mắc chưa trả lời được và lý do khách từ chối từ `ALL1 Chat` đổ về để vá lại `FAQ` và tối ưu ngược lại `Content & Meta Ads`.
  3. **Kết nối Tài khoản `Meta Ads` thật (`Read-Only API + CSV`):** Đọc trực tiếp chỉ số chiến dịch, giá tin nhắn/chuyển đổi, tần suất bão hòa và tỉ lệ giữ chân video để đề xuất cắt lỗ/nhân bản định lượng theo ngưỡng hòa vốn thực tế (an toàn tuyệt đối — AI chỉ đọc và lập phương án, người thật bấm chi tiền).
  4. **Linh hoạt theo đặc thù từng doanh nghiệp:** Vừa phục vụ luồng chốt inbox trên `ALL1 Chat`, vừa giữ đầy đủ năng lực đóng gói Offer/Báo giá B2B, dựng `Sales Page 9 khối`, thanh toán tự động `SePay` và đối soát tiền thật/ROI như Ebook gốc.

---

## 2. Lộ Trình Phân Pha & Những Phần Chủ Động Gác Lại Ở V1

### Giai đoạn 1 (Trọng tâm thi công ngay — Bộ Não Văn Phòng AI + Bộ 20 Skill + Quiz + Cầu Nối `ALL1` & `Meta Ads`)
1. **Cơ chế Khởi tạo 2 Pha (`Auto-Scan Thư Mục Sản Phẩm` → `Bộ Quiz Lắp Ghép 5 Trục`):**
   - Tách riêng thư mục `workspace/` (`workspace/input/`, `workspace/hive/`, `.env` — nằm trong `.gitignore`) khỏi mã nguồn khung của Repo.
   - Bất kể công ty giao sản phẩm thuộc ngành nào để test (hoặc khi đi cài cho khách hàng mới), chỉ cần thả bộ tài liệu sản phẩm vào `workspace/input/` → `CAO` tự quét tài liệu điền nháp trước → chạy **12 câu Quiz Lắp Ghép Đa Chiều** (chi tiết tại [04-b2b-diagnostic-quiz-engine.md](./04-b2b-diagnostic-quiz-engine.md)) → sinh kho `SSOT` và bật đúng đội hình 4–8 AI.
2. **Trọn bộ 20 Skill Chính Tự Chủ (`5 Meta-Skills cho CAO` + `15 Domain Skills cô lập cho 7 AI chuyên môn`):**
   - Tuân thủ chuẩn đa nền tảng (chạy ngay trên **Claude Cowork / Claude Code, ChatGPT / Codex và Google Antigravity** để tận dụng gói thuê bao sẵn có).
   - Nhúng sẵn công thức toán học cắt lỗ Ads (`TCPL`, `Gross-Margin Payback`, trừ hoàn COD), từ điển diệt văn mẫu AI song ngữ, bộ lọc từ cấm quảng cáo Việt Nam (`Nghị định 38` & chính sách Meta Ads) và cơ chế chấm chéo 3 lớp thang 10 điểm.
3. **Lõi điều phối `Local MCP Server` + Lớp `Adapter 2 Chế Độ (File hôm nay → API ngày mai)`:**
   - Gồm `workflow-bridge.ts` (sang `ALL1 WorkFlow`), `chat-bridge.ts` (2 chiều với `ALL1 Chat`) và `meta-ads-reader.ts` (`Marketing API Read-Only` + đọc file CSV xuất từ Ads Manager). Vì `ALL1 WorkFlow` và `ALL1 Chat` vẫn đang hoàn thiện song song, chế độ `File Mode` giúp hệ thống chạy kiểm thử thực chiến được ngay lập tức, khi 2 bên kia xong API chỉ cần bật công tắc sang `API Mode` mà không phải sửa lại bất kỳ Skill nào.

### Giai đoạn 2 & Các Hạng Mục Tạm Gác Lại (`Out of Scope` hiện tại)
- **Tạm gác Tầng 3 (`ALL1 Browser`):** Chưa tích hợp điều khiển công cụ trình duyệt đăng bài ở giai đoạn này (và không bao giờ can thiệp nghiệp vụ nuôi dàn nick ảo / seeding điều hướng đám đông).
- **Tạm gác Giao diện Văn Phòng Robot 3D (`Three.js`):** Đã hoàn tất nghiên cứu & bản mẫu nháp ở [07-threejs-3d-ai-office.md](./07-threejs-3d-ai-office.md), sẽ quay lại thiết kế hoàn chỉnh sau khi Bộ 20 Skill Chính đã chạy ra kết quả thật trên sản phẩm test và tài khoản Meta Ads.
- **Không phụ thuộc hạ tầng đám mây cồng kềnh:** Không cần Supabase hay n8n bắt buộc ở V1; toàn bộ trạng thái lưu bằng Markdown + JSON/JSONL phẳng trong `workspace/hive/`.

---

## 3. Sơ Đồ Kiến Trúc Tổng Thể Giai Đoạn 1 (Thực Chiến & Tinh Gọn)

```mermaid
flowchart TB
    subgraph HostAI["Bộ Não Chạy Thực Thi (Tận Dụng Thuê Bao Sẵn Có)"]
        Claude["Claude Cowork / Claude Code"]
        Codex["ChatGPT / Codex"]
        AGY["Google Antigravity"]
    end

    subgraph RepoCore["Vùng Khung Repo Tổng Quát (Dùng Chung Cho Mọi Doanh Nghiệp)"]
        Quiz["Bộ Quiz Đa Chiều 5 Trục + Trait Compiler"]
        Skills["Bộ 20 Core Skills (5 CAO + 15 Chuyên môn) + Scripts Kiểm Lỗi"]
        MCP["Local MCP Server (Điều phối Task, Khóa quyền Skill, Rèn Skill TDD)"]
        Bridges["3 Bộ Cổng Kết Nối: ALL1 WorkFlow | ALL1 Chat (2 chiều) | Meta Ads (Read-Only)"]
    end

    subgraph Workspace["Vùng Dữ Liệu Thực Tế Của Sản Phẩm Test / Doanh Nghiệp (workspace/ - Gitignored)"]
        Input["workspace/input/ (Thả tài liệu sản phẩm bất kỳ vào đây)"]
        Hive["workspace/hive/ (8 file SSOT, registry.json, tasks.json, lessons.md, log.jsonl)"]
        Exports["workspace/hive/exports/ (workflow-jobs/ & all1-chat-kb/)"]
        Imports["workspace/hive/imports/ (all1-chat-insights/ & meta-ads-csv/)"]
    end

    Claude & Codex & AGY <-->|"MCP + SKILL.md"| MCP
    Input -->|"Auto-Scan"| Quiz -->|"Sinh cấu hình"| Hive
    MCP <--> Skills
    MCP <-->|"Single-Writer"| Hive
    Hive <--> Exports & Imports <--> Bridges
```

---

## 4. Quy Trình Chạy Thử Nghiệm Thực Chiến Ngay Khi Code Xong Giai Đoạn 1

1. **Bước 1 — Nạp sản phẩm bất kỳ được giao:** Thả toàn bộ tài liệu sản phẩm được công ty giao vào `workspace/input/` và điền `META_ADS_ACCESS_TOKEN` (quyền chỉ đọc `ads_read` / `read_insights`) hoặc thả file báo cáo CSV vào `workspace/imports/meta-ads-csv/`.
2. **Bước 2 — Quét & Chốt Quiz trong 5 phút:** Gọi `CAO` chạy `Auto-Scan` + xác nhận 12 câu Quiz 5 trục → Hệ thống tự sinh `Master Brand Bible` + `8 file SSOT`, bật bộ lọc từ cấm phù hợp ngành hàng và kích hoạt đúng đội hình AI.
3. **Bước 3 — Vượt 3 Bài Test Cổng Chặn:** Chạy tự động 3 bài kiểm định kỷ luật (Không làm thay chuyên môn · Không bịa ưu đãi ngoài SSOT · Không tự chi tiền vượt quyền).
4. **Bước 4 — Chạy Vòng Lặp Thật & Tinh Chỉnh Repo:**
   - Xuất bộ `Brand Knowledge Base` nạp vào `ALL1 Chat`.
   - Đọc số liệu thật từ tài khoản `Meta Ads`, lọc mẫu thắng/lỗ theo `TCPL` và xuất gói kịch bản mới sang `ALL1 WorkFlow`.
   - Dựa trên kết quả thực chiến và dữ liệu khách hàng phản hồi từ `ALL1 Chat`, tinh chỉnh trực tiếp các quy tắc trong `skills/` và `quiz/` để bộ Repo ngày càng sắc bén cho mọi doanh nghiệp tiếp theo.
