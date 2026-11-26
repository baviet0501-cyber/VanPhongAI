# Phiên A: Văn phòng 3D hiển thị skill của từng agent, gắn thêm skill / superpower

Đọc trước:
- `docs/tasks/2026-11-26-song-song-00-dieu-phoi.md` (phân quyền file, mã vai, hợp đồng `agent-runtime.json`);
- `CLAUDE.md`.

Việc chia 2 phần:
- **A1** làm ngay, song song với B và C.
- **A2** chỉ làm sau khi nhánh B đã gộp vào `main` và nhánh A đã rebase lên `main`.

---

## Hiện trạng (đã kiểm trên code ngày 26/11/2026)

- Văn phòng 3D (`src/office-ui/robots-and-motion.js`) có robot `cao` và 8 robot `agent_01_brand_architect` … `agent_08_care_bowtie`.
- Chuỗi chạy thật (`/vp-chay`) dùng 5 subagent trong `.claude/agents/`: `doi-thu`, `tin-tuc`, `noi-dung`, `dang-bai`, `quang-cao`. **Chưa có bảng nối** giữa robot và subagent. `tin-tuc` chưa có robot.
- `skills/` có 26 `SKILL.md`, xếp lồng 2 cấp (`skills/<nhóm>/<tên>/SKILL.md`). Mỗi skill có `tools.json` ghi `agentOwner` (dạng `agent_0X_...`).
- `src/onboarding/brand-compiler.ts` có `allowedSkills` cho từng agent.
- **Quan trọng:**
  - 5 subagent thật **không nạp skill nào**: frontmatter không có trường `skills`, danh sách `tools` không có `Skill`.
  - Claude Code nạp skill dự án từ `.claude/skills/`, không phải từ `skills/` (A2 phải kiểm lại điều này).

  Vì vậy hiện tại 26 skill chỉ là tài liệu, agent thật chưa dùng. Giao diện **phải nói đúng điều này**, không được hiện như thể agent đang dùng.
- "Superpower" là bộ skill `superpowers` (cài dạng plugin Claude Code). Thư mục `research/` có nhắc tới, ví dụ `superpowers/writing-skills`. Chủ muốn gắn được các skill này vào agent.

Tài liệu Claude Code đã kiểm (https://code.claude.com/docs/en/sub-agents, ngày 26/11/2026):
- Subagent có trường frontmatter `skills`, dùng để *nạp sẵn skill vào ngữ cảnh lúc khởi động*: nạp toàn bộ nội dung skill, không chỉ phần mô tả.
- Tối đa 32 skill. Skill có `disable-model-invocation: true` thì không nạp sẵn được.
- Docs **không nói** có ghi được tên skill của plugin dạng `plugin:skill` hay không. Phải thử thật.
- Cờ `--agents` (JSON, hoặc đường dẫn file JSON khi chạy `-p`, từ bản 2.1.281) ưu tiên hơn `.claude/agents/` khi trùng tên.
- `--plugin-dir` nạp một plugin cho riêng phiên chạy đó.

---

## A1 — Hiển thị (làm ngay)

### 1. Bảng nối robot ↔ vai: `src/agents/agent-roster.ts`
Mỗi robot có các trường:
- `robotId`;
- `roleId` (một trong 7 mã vai ở file điều phối, hoặc `null`);
- `trangThai`:
  - `CHAY_THAT`: nằm trong chuỗi `/vp-chay`;
  - `CHI_LUC_SETUP`: chạy trong `/vp-setup` do chủ ngồi trả lời;
  - `CHO_TANG_2`;
  - `CHO_TANG_4`;
- `moTaViec`: 1 câu tiếng Việt dễ hiểu.

Gợi ý nối, tự kiểm lại với code:

| Robot | Vai |
|---|---|
| `cao` | `orchestrator`; vai phụ `reviewer` hiện trên cùng bàn này, hoặc thêm robot "Giám khảo" |
| `agent_01` | `/vp-setup` |
| `agent_02` | `doi-thu` |
| **robot mới** | `tin-tuc` (mỗi agent một việc) |
| `agent_03` | `noi-dung` |
| `agent_04` | chờ tầng 2 |
| `agent_05` | `dang-bai` |
| `agent_06` | `quang-cao` |
| `agent_07`, `agent_08` | chờ tầng 4 |

Test:
- 7 mã vai, mỗi mã xuất hiện đúng 1 lần;
- không robot nào thuộc tầng 2/4 mang trạng thái `CHAY_THAT`.

### 2. Danh mục skill (chỉ đọc): `src/agents/skill-catalog.ts`
- Đọc frontmatter (`name`, `description`) của mọi `skills/**/SKILL.md` và `tools.json` đi kèm: `agentOwner`, `reviewerAgent`, `allowedMcpTools`, `redLineLocks`.
- Đọc thêm skill ngoài repo nếu máy có: skill người dùng ở `~/.claude/skills/`, skill của plugin đã cài (gồm `superpowers`).
  - Đường dẫn plugin trên máy: **tự tìm và ghi vào báo cáo**, không đoán. Không tìm thấy thì danh mục chỉ có skill repo và giao diện ghi "chưa thấy plugin nào".
- Mỗi mục có các trường:
  - `id`;
  - `nguon`: `REPO` | `USER` | `PLUGIN:<tên>`;
  - `ten`, `moTaGoc`;
  - `lamDuocGi`: 1–2 câu tiếng Việt dễ hiểu;
  - `chuSoHuu`, `toolDung`, `khoaDo`;
  - `sha256` của SKILL.md;
  - `dangNapVaoAgentThat: boolean`.
- **Không sửa `SKILL.md`** (luật đỏ). Câu "làm được gì" cho 26 skill repo viết trong file riêng `src/agents/skill-display.vi.json`, gồm `{ id, lamDuocGi, khiNaoDung, sha256CuaSkillLucViet }`.
  - Nếu sha256 hiện tại khác `sha256CuaSkillLucViet`, giao diện ghi "mô tả có thể đã cũ".
  - Skill ngoài repo hiển thị `description` gốc.
- Nội dung SKILL.md là văn bản không tin cậy. Giao diện chỉ hiển thị dạng chữ (`textContent`), **không dùng `innerHTML`** với nội dung skill.
- Test:
  - đọc đủ 26 skill;
  - đủ 26 mục trong `skill-display.vi.json` và sha256 khớp;
  - một `description` chứa `<img src=x onerror=alert(1)>` hiển thị đúng dạng chữ (test hàm dựng giao diện hoặc dữ liệu API).

### 3. API chỉ đọc: `src/office-server/routes-skills.ts`
- `GET /api/agents/roster` và `GET /api/skills/catalog`.
- Theo đúng cách xác thực của các route GET hiện có. Trong `server.ts` chỉ thêm 1–2 dòng gọi module này.

### 4. Giao diện 3D
- Bấm vào robot thì mở bảng bên, gồm:
  - tên và việc của agent (`moTaViec`);
  - trạng thái;
  - **danh sách skill**: mỗi skill là 1 thẻ có tên, "làm được gì", "khi nào dùng", tool dùng, khóa đỏ, nguồn;
  - nhãn rõ ràng "Đang dùng thật" hoặc "Chỉ là tài liệu — agent chưa nạp".
- Ô "Model": A1 chỉ để chỗ trống ghi "Cấu hình ở bảng Model". B làm panel riêng, A không làm phần chọn model.
- Thêm màn "Danh mục skill": tất cả skill, lọc theo nguồn, theo agent, theo trạng thái nạp.
- Robot `tin-tuc` mới: đặt bàn, màu, phụ kiện hợp với cảnh. Không làm vỡ bố cục đang có.
- Chữ trên giao diện bằng tiếng Việt, dễ hiểu với chủ doanh nghiệp, không dùng mã nội bộ làm tiêu đề.
- Kiểm bằng mắt: chạy `npm run vp -- office --port 4174 --open`, chụp màn hình bảng skill của 3 robot (`doi-thu`, `noi-dung`, `agent_04`) đưa vào báo cáo.

---

## A2 — Gắn skill / superpower (chỉ sau khi B đã gộp)

Trước khi làm: `git rebase main`, đọc `src/agents/agent-runtime-config.ts` do B viết.

### 1. Kiểm thật cách Claude Code nạp skill
Cần trả lời bằng thử nghiệm thật (cần máy đã `claude /login`), không suy đoán:
- Skill trong `skills/<nhóm>/<tên>/SKILL.md` của repo có được Claude Code nhận không?
- Nếu không thì dùng cách nào:
  - **Ưu tiên:** sinh plugin cục bộ trong `workspace/.runtime/vp-skills-plugin/` (`.claude-plugin/plugin.json` và `skills/<tên>/`). Các file chép **giống từng byte** với bản gốc, kiểm bằng sha256. Chạy với `--plugin-dir`.
  - Không chép tay; thư mục sinh ra nằm trong `workspace/` nên không lên git.
- Trường `skills` của subagent có nhận tên dạng `plugin:skill` không? Thử với 1 skill repo và 1 skill `superpowers`.
- Cách thử: tạo subagent tạm, nạp skill có một câu đánh dấu riêng, yêu cầu subagent nhắc lại câu đó.
- Máy chưa đăng nhập thì ghi "chưa kiểm". Khi đó giao diện ghi "đã gắn nhưng chưa xác minh nạp được".

### 2. Gắn / gỡ (chỉ chủ)
- Bảng bên của robot có nút "Gắn skill" (mở danh mục) và "Gỡ". Gọi `POST /api/agents/skills` (có session token).
- CLI:
  - `npm run vp -- agents skills list`;
  - `npm run vp -- agents skills add <mã vai> <id skill>`;
  - `npm run vp -- agents skills remove <mã vai> <id skill>`.
- Chỉ gắn được cho 5 subagent (`doi-thu`, `tin-tuc`, `noi-dung`, `dang-bai`, `quang-cao`). Không gắn cho `reviewer` (lượt chấm không có tool) và `orchestrator`.
- Ghi qua `updateRoleSkills()` của B. Không ghi thẳng vào `agent-runtime.json`.
- Kiểm trước khi ghi:
  - skill có trong danh mục;
  - không có `disable-model-invocation: true`;
  - tối đa **8 skill / agent** (giới hạn của repo, để tiết kiệm ngữ cảnh; docs cho tối đa 32).
- **Gắn skill không thêm tool.** Danh sách `tools` của subagent giữ nguyên.
  - Test: sau khi gắn skill, file `--agents` sinh ra có `tools` giống hệt `.claude/agents/<tên>.md`.
  - Giao diện ghi rõ: "Gắn skill không cấp thêm quyền cho agent".
- Chống thay đổi ngầm:
  - lúc gắn, lưu sha256 của SKILL.md;
  - trước mỗi lượt chạy, nếu sha256 khác (ví dụ plugin tự cập nhật), **không nạp skill đó**, báo Telegram / bảng chủ "skill X đã thay đổi, cần chủ xác nhận lại";
  - chủ bấm xác nhận thì cập nhật sha256.
- Skill ngoài repo là nội dung của bên thứ ba. Khi gắn, hiện cảnh báo "chỉ gắn skill bạn tin".
- Agent hay Claude **không tự cài** plugin `superpowers`. Chủ tự cài. README ghi cách cài theo hướng dẫn chính thức của plugin, có link.

### 3. Nối vào lúc chạy
- B đã viết phần sinh file `--agents` có trường `skills`.
- Nếu cần `--plugin-dir`: sau khi B đã gộp, A2 được thêm phần sinh `--plugin-dir` vào `agent-runtime-config.ts` và `scripts/run-tang1.ps1`. Ghi rõ trong báo cáo.
- `vp doctor` thêm 1 hàm kiểm: mọi skill đã gắn đều tìm thấy, sha256 khớp, plugin cần dùng có cài.

### 4. Giao diện
- Thẻ skill đã gắn có nhãn "Đã gắn — đang nạp vào agent thật" (đã xác minh) hoặc "Đã gắn — chưa xác minh".
- Lịch sử gắn/gỡ: ai, lúc nào, sha256.

---

## Test tối thiểu (A1 + A2)

1. Bảng nối: 7 mã vai, mỗi mã đúng 1 lần; tầng 2/4 không `CHAY_THAT`.
2. Danh mục đọc đủ 26 skill repo; đủ mô tả tiếng Việt; sha256 khớp.
3. Nội dung skill có HTML độc được hiển thị dạng chữ.
4. API gắn skill từ chối khi không có session token.
5. Không có tool MCP nào gắn hay gỡ skill: test liệt kê tool MCP.
6. Gắn skill không đổi `tools` của subagent trong file `--agents` sinh ra.
7. Sha256 skill đổi thì skill không được nạp và có cảnh báo.
8. Gắn quá 8 skill, hoặc gắn cho `reviewer`, bị từ chối.
