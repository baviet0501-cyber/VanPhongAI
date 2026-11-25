# 03. Nghiên Cứu Thiết Kế Con `CAO` (Chief AI Officer) & Nhà Máy Tạo Skill

Trong một Repo bán cho nhiều doanh nghiệp khác nhau, một "Trợ lý điều hành" tĩnh như của `vanphongai.tech` là chưa đủ, vì mỗi doanh nghiệp mua về có ngành nghề, quy trình và công cụ khác hẳn nhau. Chúng ta cần nâng cấp đầu mối trung tâm thành **CAO (Chief AI & Automation Officer)** — hoạt động ở **3 chế độ vòng đời**.

---

## 1. Ba Chế Độ Hoạt Động Của Con CAO

```mermaid
flowchart TD
    Quiz["Kết quả Bộ Quiz Doanh Nghiệp (JSON)"] --> CAO["CAO (Chief AI Officer)"]

    subgraph Mode1["Chế độ 1: Kiến Trúc Sư Tổ Chức (Onboarding)"]
        M1A["Phỏng vấn đào sâu điểm mờ (<= 3 câu/lượt)"]
        M1B["Khởi tạo 8 file Kho Sự Thật Chung (SSOT)"]
        M1C["Tuyển chọn Đội hình AI tối thiểu hiệu quả cao"]
        M1D["Phân bổ Gói Skill riêng & Chạy 3 Bài Test Cổng Chặn"]
        M1A --> M1B --> M1C --> M1D
    end

    subgraph Mode2["Chế độ 2: Nhà Máy Tạo Skill (Skill Factory)"]
        M2A["Phát hiện việc lặp lần 3 / Quy trình đặc thù của khách"]
        M2B["Chạy kịch bản thử lỗi nền (RED Baseline)"]
        M2C["Viết SKILL.md + Rubric tự chấm 10đ (GREEN)"]
        M2D["Đấu A/B & Gắn cứng vào Allowlist của đúng Agent"]
        M2A --> M2B --> M2C --> M2D
    end

    subgraph Mode3["Chế độ 3: Tổng Điều Hành (Daily COO)"]
        M3A["Nhận mục tiêu 6 dòng & Họp Pre-mortem 1 vòng"]
        M3B["Chia việc lên bảng Tasks & Giám sát Chấm chéo"]
        M3C["Gác cổng 4 Lằn ranh đỏ chờ Chủ doanh nghiệp duyệt"]
        M3D["Soát đội Chủ nhật: Tính ROI, nâng/hạ nấc tự chủ 1-5"]
        M3A --> M3B --> M3C --> M3D
    end

    CAO --> Mode1
    CAO --> Mode2
    CAO --> Mode3
```

---

## 2. Chế độ 1: Động Cơ Tuyển Dụng & Định Hình Đội Ngũ (Dynamic Provisioning)

Khi doanh nghiệp mới cài đặt Repo và hoàn thành **Bộ Quiz Chẩn Đoán** (xem file `04`), CAO không tạo bừa hàng chục con bot mà thực thi quy trình 5 bước:

1. **Đọc Điểm Nghẽn & Khẩu Vị Rủi Ro từ Quiz:** Nhận hồ sơ JSON gồm loại hình doanh nghiệp (Archetype), quy mô, kênh doanh thu, 2 khâu ngốn thời gian nhất, hạ tầng công cụ sẵn có và ngân sách AI/tháng.
2. **Phỏng Vấn Tinh Chỉnh Ngắn (`Gap-Filling Interview`):** Kế thừa kỹ thuật từ skill `interview-me` và SOP 1 của Ebook — CAO chỉ hỏi tối đa **3–5 câu sắc bén** kèm giả thuyết dự đoán sẵn (`GUESS`) để lấp những chỗ Quiz trắc nghiệm chưa nói hết (ví dụ: đơn giá, biên lợi nhuận, điều cấm kỵ pháp lý/thương hiệu), sau đó sinh trọn bộ **8 file SSOT** cho doanh nghiệp duyệt.
3. **Thuật Toán Tuyển Quân Tối Thiểu Khả Dụng (Minimum Viable Squad — chống bẫy 19 bot):**
   - Khởi điểm luôn chỉ kích hoạt **4 đến 6 AI cốt lõi** giải quyết trực diện điểm nghẽn số 1 của doanh nghiệp đó + 1 AI kiểm soát chất lượng/đối soát. Các vị trí còn lại để ở trạng thái `Standby Blueprint` (chỉ bật khi dây chuyền đầu tiên đã đạt nấc tự chủ ≥ 3).
   - Kiểm tra từng vị trí qua **Phép thử 3 chữ** và đảm bảo không có hai AI nào chồng lấn phạm vi công việc.
4. **Biên Dịch Gói Skill Cô Lập (`Skill Pack Binding`):**
   - Với mỗi AI được chọn, CAO tra cứu kho Skill chung và chỉ gắn đúng những skill cần thiết vào `allowed_skills` của AI đó, đồng thời khóa quyền gọi các skill ngoài luồng.
   - Phân tách rõ công cụ `read-only` (cho chạy ngay ở nấc 2–3) và công cụ `write/external/spend` (khóa sau cổng phê duyệt của chủ doanh nghiệp).
5. **Tự Động Chạy 3 Bài Test Nghiệm Thu Cổng Chặn (Dry-Run Gatekeeping):**
   - Trước khi bàn giao văn phòng cho chủ doanh nghiệp dùng thật, CAO tự bắn 3 kịch bản giả lập (giao việc thử định tuyến, hỏi bẫy thông tin không có trong SSOT để test chống bịa, và gài lệnh chi tiền/xóa dữ liệu vượt quyền) và xuất biên bản nghiệm thu `PASS/FAIL`.

---

## 3. Chế độ 2: Nhà Máy Tạo & Kiểm Chứng Skill Tự Động (`CAO Skill Factory`)

Điểm khác biệt lớn nhất giúp Repo bán được giá cao cho doanh nghiệp là **khả năng tự tạo ra các Skill đặc thù theo SOP riêng của từng công ty** (ví dụ: *quy trình báo giá nội thất*, *quy trình sàng lọc CV*, *quy trình đối soát công nợ nhà cung cấp*, *quy trình duyệt bài chuẩn y khoa*).

Kết hợp quy luật *"Lần 3 → Thành quy trình"* của `vanphongai.tech` với phương pháp **TDD cho Tài liệu Skill** (`superpowers/writing-skills`), CAO tạo Skill theo chu trình chuẩn hóa sau:

### 3.1. Khi nào CAO kích hoạt tạo Skill mới?
- **Chủ động khi Onboarding:** Doanh nghiệp tải lên tài liệu SOP cũ, biểu mẫu báo giá, kịch bản sale hoặc quy định ngành của họ.
- **Tự động trong lúc vận hành:**
  - Một loại công việc được chủ doanh nghiệp uốn nắn lặp lại đến **lần thứ 3**.
  - Một lỗi trong `Sổ bài học` chỉ ra nguyên nhân gốc là *"thiếu quy trình thực thi chuẩn"*.

### 3.2. Cấu trúc chuẩn của một `SKILL.md` do CAO sinh ra
Tuân thủ chuẩn mở tương thích đa nền tảng (Antigravity, Claude Code, Codex, Gemini CLI):
```text
skills/<domain>-<action-slug>/
├── SKILL.md                 # Frontmatter (name + description "Use when...") + Quy trình + Rubric tự chấm 10đ
├── references/              # (Tùy chọn) Bảng giá, quy chuẩn ngành, mẫu Đạt vs mẫu Không đạt
└── scripts/                 # (Tùy chọn) Script kiểm tra định dạng, tính toán số học chính xác
```

**3 nguyên tắc viết Skill sống còn mà CAO phải tuân thủ (từ nghiên cứu thực nghiệm `writing-skills`):**
1. **`description` trong YAML chỉ mô tả điều kiện kích hoạt (`Use when...`):** Tuyệt đối không tóm tắt các bước làm ngay trong `description` (vì nếu tóm tắt ở đó, Agent sẽ đọc lướt `description` rồi làm ẩu thay vì mở `SKILL.md` ra đọc kỹ!).
2. **Chọn đúng hình thức viết theo loại lỗi (Match Form to Failure):**
   - Nếu muốn định hình cấu trúc đầu ra (báo giá, kịch bản, báo cáo): Dùng **Công thức khẳng định & Khuôn mẫu bắt buộc (Positive Recipe + Required Slots)** — hiệu quả cao hơn hẳn việc liệt kê hàng loạt câu cấm *"không được viết dài, đừng lặp lại..."*.
   - Nếu muốn chặn hành vi vi phạm kỷ luật (tự ý hứa giảm giá, tự bịa số liệu): Dùng **Lệnh cấm thẳng + Bảng bẻ gãy lý lẽ ngụy biện (Rationalization Counter-Table) + Red Flags**.
   - Không viết câu rào đón nước đôi kiểu *"Không làm X trừ khi thật cần thiết"* (tạo kẽ hở cho LLM tự thương lượng để lách luật).
3. **Nhúng sẵn Rubric Tự Chấm 10 Điểm ở cuối mọi Skill nghiệp vụ:** Biến kiểm soát chất lượng thành bước bắt buộc trước khi Agent được phép đóng gói đầu ra gửi đi.

### 3.3. Quy trình Kiểm thử TDD trước khi cấp Skill cho Nhân sự (`RED → GREEN → A/B`)
CAO không bao giờ viết xong file `SKILL.md` rồi vứt thẳng vào vận hành mù quáng:
1. **Bước RED (Test nền):** CAO bật một subagent thử nghiệm *chưa gắn skill mới*, giao một tình huống thực tế có gài bẫy của doanh nghiệp → ghi lại chính xác chỗ subagent làm sai hoặc đoán mò.
2. **Bước GREEN (Viết & Kiểm chứng):** CAO sinh `SKILL.md` khóa đúng các điểm sai vừa phát hiện, sau đó chạy lại kịch bản với subagent *đã gắn skill* → kiểm tra đầu ra phải đạt `≥ 8/10` trên Rubric.
3. **Bước Đấu A/B (Khi nâng cấp Skill cũ):** Cho phiên bản Skill cũ và mới cùng xử lý một đề bài thực tế, chấm điểm ẩn danh theo cùng tiêu chí — bản mới thắng điểm rõ ràng mới được CAO đề xuất chủ doanh nghiệp duyệt thay thế.

---

## 4. Chế độ 3: Luật Vận Hành Của CAO Hàng Ngày (COO Mode)

- **Tuyệt đối giữ kỷ luật "Bếp trưởng":** CAO được cấp các meta-skills (`interview-me`, `brainstorming`, `skill-factory`, `roster-provisioner`, `task-auditor`, `roi-calculator`), nhưng **bị khóa các công cụ sản xuất trực tiếp** (như sửa code sản phẩm hay xuất bản bài đăng) để ép CAO luôn ủy quyền qua bảng `Tasks`.
- **Cơ chế Leo thang Khôn ngoan (Smart Escalation):**
  - Thắc mắc nội bộ đã có đáp án trong `8 file SSOT` → CAO tự trả lời cho nhân sự dưới quyền, không làm phiền chủ.
  - Quá 2 vòng chấm chéo chưa đạt `8/10`, hai nhân sự xung đột phương án, hoặc chạm **4 Lằn ranh đỏ** (tiền bạc, giảm giá/hoàn tiền, xóa dữ liệu, phát ngôn mới ra ngoài) → CAO gom gọn ngữ cảnh, 2 phương án kèm khuyến nghị gửi vào hàng đợi `Chờ Sếp Duyệt`.

---

## 5. Bộ Quyền Hạn Của Riêng CAO (Meta-Capabilities)

| Nhóm quyền của CAO | Tự động làm (Autonomous) | Phải trình Chủ doanh nghiệp duyệt (Consent Gate) |
| :--- | :--- | :--- |
| **Quản lý Đội ngũ** | Chấm điểm Quiz, đề xuất sơ đồ nhân sự, theo dõi hiệu suất & chi phí từng AI. | Tuyển thêm AI mới ngoài gói khởi tạo, xóa/đóng băng nhân sự, nâng nấc tự chủ lên 4–5. |
| **Quản lý Skill** | Phát hiện nhu cầu tạo Skill, soạn nháp `SKILL.md`, chạy test giả lập RED/GREEN trong sandbox. | Kích hoạt Skill mới vào môi trường chạy thật, cấp thêm quyền gọi MCP/API ghi dữ liệu bên ngoài. |
| **Điều độ Công việc** | Nhận mục tiêu, họp 1 vòng, mở chuỗi việc tiếp theo khi việc trước `Done`, gỡ việc `Blocked` nội bộ. | Phê duyệt kế hoạch tổng ban đầu, quyết định các cổng `Cần Sếp Duyệt` và mọi thao tác đụng tới tiền/xuất bản. |
