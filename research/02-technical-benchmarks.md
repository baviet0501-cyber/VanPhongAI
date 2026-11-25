# 02. Đối Chiếu Kỹ Thuật Các Kiến Trúc Đa Agent Mở

Để xây dựng một Repo thương mại đủ chắc chắn bán cho nhiều doanh nghiệp, chúng ta đối chiếu 4 kiến trúc kỹ thuật tiêu biểu nhất hiện nay: **HarnessMD/munder-difflin**, **Paperclip (`companies.sh`)**, **Agency Swarm**, và **Hệ sinh thái Antigravity**.

---

## 1. Phân tích sâu `HarnessMD/munder-difflin` (MIT, ~9.7k Stars)

`munder-difflin` là ứng dụng Desktop (Electron + React + Pixi.js 2D + `xterm.js` + `node-pty`) biến các CLI AI sẵn có trên máy (Claude Code, Antigravity `agy`, Codex, Gemini CLI, Cursor, Grok...) thành một văn phòng nhân sự trực quan.

### 1.1. Kiến trúc 2 Mặt Phẳng (Dual-Plane Architecture)
- **Terminal Plane (`pty.ts`):** Mỗi nhân sự AI là một tiến trình CLI thật chạy độc lập với thư mục làm việc riêng (hoặc Git worktree riêng), dùng chính gói thuê bao sẵn có của doanh nghiệp (BYOS — Bring Your Own Subscriptions, không đội phí trung gian).
- **Event & Hive Plane (`hive.ts`, `hooks.ts`):** Lớp điều phối sự kiện qua Lifecycle Hooks (`Stop`, `PreToolUse`, `PostToolUse`, `UserPromptSubmit`) kết nối về tiến trình trung tâm.

### 1.2. Thiết kế Bộ nhớ & Hộp thư "The Hive" (`HIVE.md`)
Toàn bộ trạng thái văn phòng nằm trong một kho Git cục bộ phẳng, không cần cài đặt Vector DB phức tạp cho quy mô 5–15 nhân sự:

```text
hive/
├── PROTOCOL.md            # Quy ước giao tiếp & ghi nhớ chung cho mọi Agent
├── registry.json          # Danh bạ nhân sự: vai trò bền vững, năng lực (capabilities), trạng thái
├── board.md               # Bảng kế hoạch chung (chỉ duy nhất Orchestrator được quyền ghi)
├── tasks.json             # Sổ cái công việc, người nhận, phụ thuộc, kết quả
├── log.jsonl              # Luồng sự kiện chỉ-ghi-thêm (append-only) phục vụ kiểm toán & UI
└── agents/<agentId>/
    ├── identity.md        # Bản sắc, vai trò, giới hạn (tương đương SOUL)
    ├── memory.md          # Trí nhớ dài hạn riêng của từng vai
    ├── inbox/             # Thư đến (mỗi tin nhắn là 1 file JSON độc lập)
    ├── inbox/.done/       # Thư đã xử lý (giữ lại để hậu kiểm)
    ├── outbox/            # Thư gửi đi (Router trung tâm quét và chuyển phát)
    └── cursor.json        # Con trỏ chống xử lý trùng lặp (idempotent)
```

- **Quy tắc Single-Writer & Single-Committer:** Không bao giờ có 2 tiến trình cùng ghi chung 1 file. Agent chỉ ghi vào `memory.md` và `outbox/` của chính nó; chỉ tiến trình trung tâm mới chuyển thư sang `inbox/` đích và thực hiện `git commit` tuần tự (tránh lỗi `.git/index.lock`).
- **Giao thức FIPA-lite chống lặp vô hạn:** Tin nhắn định nghĩa rõ hành vi (`request`, `inform`, `propose`, `query`, `agree`, `refuse`, `done`) kèm bộ đếm `hops`. Chỉ `request/query/propose` mới bắt buộc phản hồi; vượt trần `hops` → ngắt mạch đẩy lên Orchestrator/Người dùng.

### 1.3. Cơ chế Chọn Lọc & Cô Lập Skill Cho Từng AI (`agentSkills.ts`, `skillsOff.ts`, `hire.ts`)
Đây là lời giải kỹ thuật trực tiếp cho bài toán **"mỗi AI chọn lọc những bộ skill khác nhau"**:
1. **Vấn đề thực tế:** Khi cài nhiều skill vào thư mục chung của máy (`~/.claude/skills` hoặc `.agents/skills`), mọi Agent khởi chạy đều đọc thấy tất cả skill → tràn ngữ cảnh, tốn token, và dễ tự ý dùng nhầm skill của phòng ban khác.
2. **Cách `munder-difflin` xử lý:**
   - Duy trì bản đồ cấu hình riêng cho từng Agent (`agentSkillsOff` / Per-Agent Settings).
   - Khi khởi chạy một Agent, hệ thống sinh file `--settings` riêng cho phiên của Agent đó: vừa chặn thực thi ở tầng quyền (`permissions.deny: ["Skill(<name>)", "Skill(<name> *)"]`), vừa ẩn hoàn toàn khỏi danh sách nhận diện của model (`skillOverrides: { "<name>": "off" }`) cho cả tên thư mục lẫn trường `name` trong frontmatter `SKILL.md`.
3. **Chuẩn `HireManifest` (`munder-difflin/hire@1`):**
   - Đóng gói mỗi vị trí nhân sự thành một file JSON di động, an toàn bảo mật: khai báo `name`, `description` (chức danh bền vững tách khỏi trạng thái nhất thời trong `agentRole.ts`), `goal`, `provider`, `model`, `capabilities` (nhãn định tuyến công việc), `skills` (chỉ tham chiếu tới danh mục cho phép, cấm chèn đường dẫn thực thi tùy tiện) và `mcpServers` (phân tách rõ nhóm `safe-readonly` tự bật và nhóm `write/secret` bắt buộc con người bấm duyệt khi tuyển dụng).

---

## 2. Phân tích `paperclipai/paperclip` & Chuẩn `companies.sh`

Nếu `munder-difflin` mạnh về trải nghiệm bàn làm việc terminal, thì **Paperclip** và **`companies.sh`** giải quyết xuất sắc bài toán **đóng gói một "Công ty AI" thành gói Markdown di động để phân phối**:
- **Tư duy "Portable Markdown Company":** Toàn bộ sơ đồ tổ chức (org chart), tuyến báo cáo (reporting lines), ngân sách trần cho từng vị trí, lịch đánh thức định kỳ (heartbeat scheduling) và bộ `SKILL.md` của cả một doanh nghiệp mẫu được gói gọn trong một thư mục chuẩn hóa, cài đặt bằng 1 lệnh (`company import --from ./folder`).
- **Quản trị Ngân sách & Nhịp tim (Budget & Heartbeat Control):** Các Agent không chạy vĩnh viễn đốt tiền mà thức dậy theo chu kỳ hoặc sự kiện, kéo việc từ hàng đợi, thực thi, ghi nhận chi phí token vào sổ cái rồi ngủ.

---

## 3. Phân tích `VRSEN/agency-swarm` & Hệ sinh thái Antigravity

- **Đồ thị Giao tiếp Có hướng (`Agency Swarm`):** Thay vì cấm sạch giao tiếp ngang (gây nghẽn ở Orchestrator) hoặc mở tự do (gây hỗn loạn), hệ thống định nghĩa rõ các **cạnh giao tiếp hợp lệ** ngay trong cấu hình tổ chức, ví dụ: `[CAO -> All]`, `[Researcher -> Strategist]`, `[Copywriter -> Legal_Sales_Reviewer]`. Mọi tin nhắn đi lệch đồ thị bị từ chối ở tầng Router.
- **Cơ chế Progressive Disclosure & Plugin Bundle (`Antigravity`):**
  - Chuẩn `.agents/skills/<name>/SKILL.md` chỉ nạp `name` + `description` (vài chục token) vào ngữ cảnh ban đầu; chỉ khi công việc khớp điều kiện kích hoạt, Agent mới đọc nội dung chi tiết và thư mục `references/` hoặc `scripts/`.
  - Cho phép đóng gói trọn bộ `skills/` + `agents/` + `rules/` + `mcp_config.json` + `hooks.json` thành các **Plugin / Department Pack** độc lập, cộng thêm khả năng viết kịch bản điều phối đa luồng bằng Python (`run_workflow`: `parallel`, `pipeline`, `phase`) hoặc `google-antigravity-sdk` (`allowed_subagents`, `max_subagent_depth`, giới hạn ngân sách token).

---

## 4. Bảng Tổng Hợp Kế Thừa Kỹ Thuật Cho Repo Thương Mại Của Chúng Ta

```mermaid
flowchart LR
    subgraph Sources["4 Nguồn Tham Chiếu"]
        VP["vanphongai.tech (Ebook 78 tr.)"]
        MD["HarnessMD / munder-difflin"]
        PC["Paperclip / companies.sh"]
        AG["Agency Swarm & Antigravity"]
    end

    subgraph OurRepo["Kiến Trúc Repo B2B Của Chúng Ta"]
        G1["Quản trị: QA 3 lớp, Chấm chéo, Thang 5 nấc, 8 file SSOT"]
        G2["Hạ tầng: Local Git Hive, Single-Writer, FIPA-lite Hops"]
        G3["Cô lập Skill: Per-Agent Skill Allowlist & Consent Tier"]
        G4["Thương mại hóa: Quiz -> CAO lắp ghép Gói Phòng Ban Markdown"]
    end

    VP --> G1
    MD --> G2
    MD --> G3
    PC --> G4
    AG --> G3
    AG --> G4
```

| Bài toán cốt lõi của Repo B2B | Giải pháp kỹ thuật được chọn lọc | Nguồn kế thừa & Cải tiến |
| :--- | :--- | :--- |
| **Lưu trữ trí nhớ & bàn giao không xung đột** | Thư mục `hive/` (Markdown + JSONL + Git single-committer), tách `ssot/` chung và `agents/<id>/memory.md` riêng. | Kế thừa `munder-difflin` + cấu trúc 8 trang SSOT của `vanphongai.tech`. |
| **Mỗi AI một bộ Skill riêng biệt, không rò rỉ** | Khai báo `allowed_skills` trong manifest từng Agent → trình khởi chạy chỉ mount hoặc sinh cấu hình deny/off toàn bộ skill ngoài danh sách. | Kế thừa `agentSkills.ts` (`munder-difflin`) + Progressive Disclosure (`Antigravity`). |
| **Phối hợp chấm chéo không làm quá tải CAO** | Đồ thị bàn giao có hướng (`Producer -> Designated Peer Reviewer`) kèm trần `max_hops = 2` trước khi leo thang về CAO. | Kết hợp Ma trận chấm chéo (`vanphongai.tech`) + Directed Graph (`Agency Swarm`) + Hop Cap (`munder-difflin`). |
| **Triển khai nhanh cho mọi loại hình doanh nghiệp** | Đóng gói các Phòng ban & Nhân sự dưới dạng **Archetype Blueprints** bằng Markdown/JSON; dùng **Quiz + CAO** để lắp ghép tự động. | Kết hợp `HireManifest` (`munder-difflin`) + Portable Company (`companies.sh`) + Động cơ Quiz B2B mới. |
