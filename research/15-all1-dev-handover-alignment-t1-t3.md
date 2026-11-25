# 15. Đồng Bộ Kiến Trúc Theo Bản Bàn Giao Dev `ALL1` — Trọng Tâm Phụ Trách **Tầng 1 & Tầng 3**

> **Nguồn đối chiếu chính thức:** File bàn giao Dev `slide_kien_truc_ai_all1_dev.html` (10 Slides: *ALL1 AI Ecosystem — Dev Architecture & Skill Blueprint*).

Tài liệu này khớp nối toàn bộ nghiên cứu trước đó của chúng ta vào đúng **chuẩn kỹ thuật bàn giao cho đội Dev ALL1**, khóa rõ phạm vi mà bạn trực tiếp đảm nhận chính: **Tầng 1 (`AI Brain` — Chiến lược, Đối thủ, Ma trận Content + Điều phối `CAO`)** và **Tầng 3 (`Phân phối Đa kênh & Tối ưu Quảng cáo Ads`)**, đồng thời định nghĩa chuẩn đầu ra nối sang Tầng 2 (`ALL1 WorkFlow`) và Tầng 4 (`ALL1 Chat`).

---

## 1. Phân Định Rõ Phạm Vi Triển Khai Ở Tầng 1 & Tầng 3 (Và Ranh Giới An Toàn Chính Sách)

Để quá trình phối hợp làm việc minh bạch ngay từ đầu và không bị vướng chính sách an toàn của nền tảng AI:

| Khu vực trong Slide Dev `ALL1` | Các Hạng Mục Chúng Ta Xây Trọn Gói Từ A–Z (Trong Repo Này) | Hạng Mục Đội Dev `ALL1 Browser` Tự Xử Lý Riêng (Ngoài Phạm Vi AI Này) |
| :--- | :--- | :--- |
| **TẦNG 0 — Bộ Điều Phối (`CAO` + Onboarding + Industry Packs)** | - Màn hình/luồng Onboarding: **`Auto-Recon` quét Brand tự động → Gợi ý `Industry Pack #01..#04` (hoặc lai ghép) → Hỏi `Delta Quiz` bù khuyết 3–5 câu**.<br/>- Con `CAO` điều phối chuỗi việc, tự chấm & chấm chéo thang 10đ, `Skill Factory` mở rộng theo ngành.<br/>- Quản lý kho `brand_context.json` (`TenantBrandProfile`) dùng chung xuyên suốt. | — |
| **TẦNG 1 — Chiến Lược & Trí Tuệ Thương Hiệu (`Agents 01, 02, 03`)** | - **`Agent 01 (Brand Architect)`:** Khảo sát Brand/USP, tâm lý học ICP, quy chuẩn giọng văn & từ cấm, xuất `brand_context.json` + gói tri thức cho `ALL1 Chat`.<br/>- **`Agent 02 (Competitor Spy)`:** Giải phẫu bài Ads công khai của đối thủ (`Lightpanda`/Ad Library), đào bình luận tìm nỗi đau thật, đề xuất 5–10 góc đánh phản công (`winning_angles.json`).<br/>- **`Agent 03 (Content Matrix)`:** Lịch 30 ngày (`40% Viral – 35% Trust – 25% Sale`), 18 công thức giật Hook 3s, chuyển thể đa kênh, bộ lọc khử sạch văn mẫu AI (`content_scripts.json`) + đóng gói `storyboard_batch.json` đẩy sang `ALL1 WorkFlow`. | — |
| **TẦNG 3 — Phân Phối Đa Kênh & Tối Ưu Quảng Cáo (`Agents 05 & 06`)** | - **`Agent 05 (Authorized Browser Publisher & Multi-Page Manager)`:** Điều khiển trình duyệt hợp pháp trên kênh chính chủ đã đăng nhập (qua **Claude / Antigravity Browser / `Chrome DevTools MCP` / `ALL1 Browser`** hoặc API `Buffer`/`Zernio`/Graph API) để tải media, điền bài biến thiên ngữ nghĩa không trùng lặp và **hẹn lịch đăng** lên hệ thống Fanpage/TikTok/IG chính danh; tự động đăng bình luận đầu tiên chứa link/FAQ của Shop (`Link-in-reply` tránh bị giảm 30–50% reach) và phân loại phản hồi bình luận khách thật theo 6 bậc ưu tiên.<br/>- **Toàn bộ `Agent 06 (Ads Performance)`:** Tạo ma trận biến thể bài Ads định danh `MA-H{1-4}-{A-C}`, kết nối tài khoản **Meta Ads thật** (`Read-Only API + CSV` + hỗ trợ tạo chiến dịch nháp ở trạng thái **`PAUSED` tốn 0đ** chờ người bấm bật), chạy `skill-ads-doctor` & `skill-scaling-rules` xuất `ad_diagnostics.json`. | - Chỉ loại trừ nhánh giả danh nhiều tài khoản người lạ tung hứng ảo (`crowd-seeding` nick ảo) hoặc lách cổng bảo mật/CAPTCHA chống bot của nền tảng. |

---

## 2. Chuẩn Hóa Cấu Trúc 1 Skill Theo Đúng Slide 03 (`Dual-Mode: Chạy Được Cả App Chat Lẫn SaaS Engine`)

Điểm ăn khớp tuyệt vời giữa nghiên cứu chuẩn `agentskills.io` của chúng ta và **Slide 03** của bản bàn giao Dev là mỗi Skill sẽ được đóng gói thành **1 thư mục 4 file chuẩn**:

```text
skills/<agent-group>/<skill-name>/
├── SKILL.md              # Quy trình SOP từng bước, Công thức định lượng, Luật chống bịa & Rubric 10đ
├── input.schema.json     # JSON Schema kiểm tra đầu vào + khai báo các trường lấy từ brand_context.json
├── output.schema.json    # JSON Schema ép đầu ra định danh để chuyền thẳng sang Agent kế tiếp / phần mềm ALL1
├── tools.json            # Danh sách hàm / MCP được phép gọi (Strict Allowlist cô lập quyền từng Agent)
└── scripts/              # (Tùy chọn) Script kiểm lỗi cơ học: lọc từ cấm Nghị định 38, tính TCPL, Sloplint
```

**Lợi ích kép của cấu trúc 4 file này:**
1. Khi bạn test nhanh trên **Claude Code / Cowork / Codex / Antigravity**: AI tự động đọc `SKILL.md` và chạy `scripts/` ngay lập tức với `0đ` phí API phụ thêm.
2. Khi bàn giao cho **Đội Dev tích hợp lên nền tảng phần mềm `ALL1`**: Backend chỉ cần đọc `input.schema.json` → bơm `brand_context.json` → gọi LLM kèm `SKILL.md` → ép kiểu trả về theo `output.schema.json` mà không phải viết lại logic!

---

## 3. Dây Chuyền Móc Xích Dữ Liệu JSON Xuyên Suốt Tầng 1 → Tầng 2, 3, 4 (Khớp Slide 02 & 05)

Mọi đầu ra của Tầng 1 và Tầng 3 đều được khóa bằng JSON Schema tường minh để không Agent nào chạy rời rạc:

```mermaid
flowchart LR
    IN["Link Web / Thư mục SP<br/>+ Quiz Bù Khuyết"] --> A1["Agent 01: Brand Architect<br/>(+ Chốt Industry Pack #01..#04)"]
    A1 -->|"brand_context.json"| A2["Agent 02: Competitor Spy"]
    A1 -.->|"Đồng bộ Hồ sơ + FAQ + Từ chối"| T4["Tầng 4: ALL1 Chat<br/>(Agent 07 & 08)"]
    A2 -->|"winning_angles.json"| A3["Agent 03: Content Matrix<br/>(40% Viral - 35% Trust - 25% Sale)"]
    A3 -->|"content_scripts.json"| T2["Tầng 2: ALL1 WorkFlow<br/>(storyboard_batch.json)"]
    A3 -->|"publishing_schedule.json"| A5["Tầng 3 - Quản trị Hệ thống Page<br/>(Biến thiên nội dung theo tệp)"]
    A3 & T2 -->|"Ma trận biến thể Creative"| A6["Tầng 3 - Agent 06: Ads Performance<br/>(Đọc Meta Ads thật -> ad_diagnostics.json)"]
    A6 -.->|"Báo mẫu Thắng / Lỗ"| A3
    T4 -.->|"Câu hỏi thật & Lý do rớt đơn"| A1 & A2
```

### Chi tiết các gói JSON bàn giao chính của Tầng 1 & Tầng 3:
1. **`brand_context.json` (`TenantBrandProfile` — Đầu ra của Agent 01):**
   - Chứa trọn bộ: Định vị USP, bảng giá & biên lãi gộp/hoàn COD từng SKU, phân khúc `ICP` (nỗi đau, rào cản, câu chữ đời thường), quy chuẩn `Brand Voice` (cách xưng hô, tông giọng, từ cấm pháp lý ngành), mã nhận diện màu/font/giọng đọc cho `ALL1 WorkFlow`, và bộ `FAQ + 8 xử lý từ chối` cho `ALL1 Chat`.
2. **`winning_angles.json` (Đầu ra của Agent 02 — Competitor Spy):**
   - Mổ xẻ cấu trúc Hook – Offer – Định dạng từ quảng cáo đang chạy của đối thủ + trích xuất nguyên văn bình luận khách phàn nàn đối thủ (có link nguồn & ngày quét) → xuất ra 5–10 góc đánh phản công có chấm điểm tiềm năng.
3. **`content_scripts.json` & `storyboard_batch.json` (Đầu ra của Agent 03 nối sang Tầng 2):**
   - Lịch nội dung 30 ngày cân bằng đúng tỉ lệ **40% Thu hút (Viral) – 35% Xây niềm tin (Trust) – 25% Chuyển đổi (Sale)**, áp dụng 18 công thức giật Hook 3s đầu, đã qua bộ lọc khử mùi văn mẫu AI (`Humanizer / Sloplint`), kèm mảng phân cảnh `scenes[]` và `hook_variants[]` khớp trực tiếp mẫu Slide 05 của `ALL1 WorkFlow`.
4. **`publishing_schedule.json` & `ad_diagnostics.json` (Đầu ra của Tầng 3 — Phân phối Page & Ads Performance):**
   - `publishing_schedule.json`: Đóng gói bài đăng đa kênh và phiên bản biến thiên ngữ nghĩa chính thống cho hệ thống Fanpage chuyên đề / chi nhánh của doanh nghiệp (tránh trùng lặp nội dung giữa các trang).
   - `ad_diagnostics.json`: Đọc dữ liệu thực tế từ tài khoản **Meta Ads** (`Read-Only API` hoặc file CSV), chẩn đoán theo phễu (*Hook rate 3s → Hold rate → CTR → Giá tin nhắn/QL → Tần suất bão hòa*), chỉ đích danh nhóm nào cần tắt cắt lỗ (`Kill`), nhóm nào đủ chuẩn nhân ngân sách `+20% / 5 ngày` (`Scale`), và cần sản xuất bù bao nhiêu biến thể Hook mới ở vòng lặp tiếp theo.

---

## 4. Kết Hợp 4 Gói Ngành Thương Mại (Slide 09) Vào Cơ Chế `Auto-Recon + Delta Quiz`

Thay vì để Bộ Quiz và 4 Gói Ngành (`Industry Skill Packs` ở Slide 09) tách rời nhau, chúng ta hợp nhất thành trải nghiệm **Onboarding 3 Bước cực nhanh**:

1. **Bước 1 — Quét Tự Động (`Auto-Recon`):** Người dùng nhập Link Web / Fanpage hoặc thả thư mục tài liệu sản phẩm vào `workspace/input/`.
2. **Bước 2 — Tự Động Khớp Gói Ngành Chuẩn (`Preset Pack`) + Cho Phép Tùy Biến Lai Ghép:**
   - Hệ thống tự nhận diện và đề xuất kích hoạt sẵn 1 trong **4 Gói Ngành Thương Mại của ALL1** (hoặc chế độ **Lai ghép `Custom Hybrid`** nếu doanh nghiệp kinh doanh đa mảng):
     - **`PACK #01` — Mỹ Phẩm • Thời Trang • Bán Lẻ:** Bật sẵn công thức biên lãi trừ hoàn COD/phí sàn, biến thể Hook review ngắn tốc độ cao, lọc từ cấm mỹ phẩm, kịch bản chốt nhanh SĐT + Địa chỉ.
     - **`PACK #02` — Nha Khoa • Spa • Thẩm Mỹ:** Bật sẵn khiên lọc từ cấm Y tế/Thẩm mỹ nghiêm ngặt (`Nghị định 38` + Meta Health Policy), tuyến bài định vị chuyên gia & ca thực tế, luồng tư vấn đặt lịch hẹn chống bùng lịch.
     - **`PACK #03` — Nội Thất • BĐS • Giáo Dục:** Bật sẵn chuỗi nội dung nuôi dưỡng niềm tin chu kỳ dài, ma trận câu hỏi lọc ngân sách (`Higher Intent`) và bàn giao tư vấn viên VIP.
     - **`PACK #04` — Nhà Xưởng • Phân Phối Sỉ B2B:** Bật sẵn khung bảng giá bậc thang theo sản lượng (`MOQ`), mẫu đề xuất hợp tác/báo giá sỉ và lịch chăm sóc đại lý định kỳ.
3. **Bước 3 — Hỏi `Quiz Bù Khuyết` (`3–5 câu` thông số nội bộ còn thiếu)** → Xuất ngay `brand_context.json` chuẩn mực để cả Tầng 1, Tầng 2, Tầng 3 và Tầng 4 cùng chạy!
