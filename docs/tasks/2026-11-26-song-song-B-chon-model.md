# Phiên B: Chọn AI và model cho từng agent (Claude, Codex), đo lượt dùng để tối ưu chi phí

Đọc trước:
- `docs/tasks/2026-11-26-song-song-00-dieu-phoi.md` (phân quyền file, 7 mã vai, hợp đồng `agent-runtime.json`);
- `CLAUDE.md`;
- `docs/intent/tang-1-claude-dang-bai-ads.md`.

Mục tiêu của chủ:
- chọn được AI (Claude hoặc Codex) và model (opus, sonnet, haiku…) cho từng agent;
- chạy thử, so sánh;
- giảm hao hạn mức gói Max.

**Mặc định không đổi gì:** khi chưa có `agent-runtime.json`, hệ thống chạy y như hiện nay.

---

## Hiện trạng (đã kiểm trên code ngày 26/11/2026)

- `scripts/run-tang1.ps1` chạy:

  ```
  claude -p "/vp-chay" --strict-mcp-config --mcp-config ... --tools "Agent,Skill,WebSearch" --allowedTools ... --permission-prompts none --no-session-persistence
  ```

  Nếu cấu hình chung có `claudeCli.model` thì thêm `--model`. Chưa dùng `--output-format json`, nên chưa có số liệu lượt dùng.
- `src/llm/claude-cli-provider.ts`:
  - nhận `model` (từ tham số hoặc biến `CLAUDE_MODEL`);
  - có `maxClaudeCallsPerDay`;
  - dùng cho reviewer độc lập (`--tools ""`).
- 5 subagent trong `.claude/agents/*.md` chưa có trường `model`, nên dùng model của phiên chính.

## Tài liệu đã kiểm (26/11/2026)

**Claude Code** (https://code.claude.com/docs/en/sub-agents, `/cli-reference`, `/model-config`, `/headless`, `/costs`):
- Frontmatter `model` của subagent nhận: `sonnet`, `opus`, `haiku`, `fable`, tên đầy đủ (ví dụ `claude-opus-5-5`), hoặc `inherit`.
- Thứ tự ưu tiên model của subagent:
  1. tham số `model` lúc gọi;
  2. trường `model` trong định nghĩa;
  3. `CLAUDE_CODE_SUBAGENT_MODEL`;
  4. model của phiên chính.
- `--agents`:
  - định nghĩa subagent bằng JSON; khi chạy `-p`, nhận được **đường dẫn file JSON** (từ bản 2.1.281);
  - nhận các trường như frontmatter: `description`, `prompt`, `tools`, `disallowedTools`, `model`, `skills`…;
  - **ưu tiên hơn `.claude/agents/`** khi trùng tên.
- `--model` đặt model cho phiên chính. `--fallback-model sonnet,haiku` là danh sách model dự phòng khi model chính quá tải hoặc không dùng được.
- `--output-format json` trả `total_cost_usd` và bảng chi phí theo model (`modelUsage`). Docs gọi đây là **ước tính phía máy**, có thể khác hóa đơn thật. Với gói Max, con số này chỉ dùng để so sánh tương đối.
- Gói Max có giới hạn riêng theo dòng model (có thông báo "You've hit your Opus limit"). Giới hạn phiên và giới hạn tuần thì dùng chung cho mọi model.
- Bản `[1m]` (1 triệu token ngữ cảnh) **tốn credit dùng thêm, kể cả gói Max**. Repo phải chặn.

**Codex CLI** (docs chính thức, các trang `/codex/...` chuyển hướng về learn.chatgpt.com):
- `codex exec` là chế độ không tương tác:
  - `--json` cho luồng sự kiện JSONL;
  - `--output-schema <file>` ép câu trả lời cuối theo JSON Schema;
  - `-o <file>` ghi câu trả lời cuối ra file;
  - `--sandbox` mặc định `read-only`;
  - `--skip-git-repo-check`.
- MCP cấu hình trong `.codex/config.toml` của dự án (hoặc `~/.codex/config.toml`), có `enabled_tools` / `disabled_tools`.
- **Chưa kiểm được** (phải tự đọc docs, ghi link vào báo cáo): cờ chọn model (`-m`?), lệnh xem trạng thái đăng nhập, danh sách tên model hiện có, cách tắt hẳn tool shell / đọc file của Codex.

---

## 1. Cấu hình theo vai: `src/agents/agent-runtime-config.ts` (bạn làm chủ, hợp đồng chung)

- Schema zod và các hàm `readAgentRuntime()`, `writeAgentRuntime()`, `updateRoleModel()`, `updateRoleSkills()` (A2 sẽ dùng hàm cuối), theo đúng hợp đồng trong file điều phối.
- Ghi file bằng khóa và ghi nguyên tử (ghi file tạm rồi đổi tên), giống các file trạng thái khác trong repo.
- Danh sách model cho phép:
  - Claude: `sonnet`, `opus`, `haiku`, `fable`, `inherit` (chỉ subagent), hoặc khớp `^claude-[a-z0-9-]+$`.
  - **Chặn** mọi tên có `[1m]`, và `opusplan`.
  - Codex: theo danh sách bạn kiểm được từ docs, để trong config, không đoán.
- `provider: "CODEX"` **chỉ được** cho vai `reviewer` ở đợt này (lý do ở mục 4). Vai khác chọn Codex thì báo lỗi rõ ràng: "Chạy chuỗi bằng Codex: đợt sau".
- Bộ cài sẵn cho chủ chọn nhanh (chỉ là gợi ý, chủ đổi được từng vai):

  | Bộ | `orchestrator` | `doi-thu` | `tin-tuc` | `noi-dung` | `dang-bai` | `quang-cao` | `reviewer` |
  |---|---|---|---|---|---|---|---|
  | Tiết kiệm | sonnet | sonnet | haiku | sonnet | haiku | haiku | sonnet |
  | Cân bằng | sonnet | sonnet | sonnet | opus | haiku | sonnet | sonnet |
  | Chất lượng | opus | opus | sonnet | opus | sonnet | opus | opus |

- Chỉ chủ đổi được: giao diện văn phòng (session token) hoặc CLI trên máy. **Không thêm tool MCP hay lệnh `/vp-`** nào đổi model.

## 2. Đưa vào lúc chạy chuỗi `/vp-chay`

- Hàm `renderClaudeLaunch(rootDir)` trả về danh sách tham số thêm cho `claude -p`:
  - `--model <model orchestrator>`;
  - `--agents <workspace/.runs/agents.generated.json>`.

  File JSON sinh từ `.claude/agents/*.md` (giữ nguyên `description`, `prompt`, `tools`) và thêm `model`, `skills` từ cấu hình.
- **Không sửa** `.claude/agents/*.md` lúc chạy. Đây là file trong git; sửa sẽ làm `git pull` trên VPS bị xung đột.
- `tools` trong file sinh ra phải **giống hệt** bản `.md`. Test so từng subagent.
- Chưa có `agent-runtime.json` thì không thêm gì (giữ hành vi cũ). Test cho trường hợp này.
- `scripts/run-tang1.ps1`:
  - gọi một lệnh CLI (ví dụ `npm run vp -- agents render`) để lấy tham số;
  - thêm `--output-format json` để đọc số liệu lượt dùng;
  - giữ nguyên lọc token trong log, khóa chạy đơn, thoát 124 khi quá giờ.
- Kiểm phiên bản Claude CLI hỗ trợ `--agents <file>` (theo docs, từ 2.1.281). Bản cũ hơn thì `vp doctor` báo LỖI khi có cấu hình theo vai, và lúc chạy bỏ qua cấu hình theo vai, ghi cảnh báo. Không âm thầm chạy sai model.
- `--fallback-model`: thêm tùy chọn trong cấu hình (mặc định tắt). Chỉ nhận model rẻ hơn hoặc bằng model chính.

## 3. Reviewer dùng model theo cấu hình

- `ClaudeCliProvider` lấy model của vai `reviewer`.
- Giữ nguyên `--tools ""`, `--strict-mcp-config`, `--no-session-persistence` và trần lượt gọi mỗi ngày.

## 4. Codex cho vai `reviewer` và chế độ so sánh

### Vì sao đợt này Codex chỉ làm reviewer
- Chuỗi Claude an toàn vì chỉ được dùng `Agent,Skill,WebSearch` và tool MCP của repo: không đọc file, không chạy lệnh.
- Codex có sẵn tool shell. Ở `read-only` vẫn **đọc được file** trên máy, kể cả file chứa token trong `workspace/`.
- Nếu Codex điều khiển chuỗi, một trang đối thủ có câu lệnh độc có thể dụ nó đọc token rồi đưa vào bài đăng.
- Chưa có cách tắt shell của Codex đã kiểm bằng docs, nên **chưa cho Codex chạy chuỗi**. Nếu bạn tìm được cách tắt hẳn shell và đọc file, có docs dẫn chứng, ghi vào báo cáo để đợt sau xét.

### `src/llm/codex-cli-provider.ts`
- Cùng giao diện `completeStructured()` với `ClaudeCliProvider`, gọi `codex exec`:
  - `--sandbox read-only`, `--skip-git-repo-check`;
  - `--output-schema <file tạm>`, `-o <file tạm>`, `--json`;
  - thư mục làm việc là **thư mục tạm rỗng**;
  - biến môi trường đã lọc (không truyền token của repo);
  - prompt đưa qua stdin nếu Codex hỗ trợ (kiểm docs).
- Tìm file chạy trên Windows giống cách đã làm cho Claude (shim `.cmd` → file thật).
- Mã lỗi `CODEX_CLI_NOT_FOUND` và `CODEX_NOT_LOGGED_IN`. Có trần `maxCodexCallsPerDay`.
- Lọc token (cùng mẫu với `run-tang1.ps1`) trên **mọi chuỗi** Codex trả về, trước khi lưu hoặc hiển thị. Các trường chữ trong schema đầu ra phải có độ dài tối đa.

### Chế độ so sánh
- Lệnh: `npm run vp -- models compare --role reviewer --mau <n>`.
- Lấy n bản nháp cũ đã chấm, chấm lại bằng cả 2 bên (Claude theo cấu hình và Codex). Báo:
  - tỉ lệ cùng kết luận đạt / không đạt;
  - chênh điểm;
  - thời gian;
  - token.
- Chỉ đọc, kết quả **không** đi vào chuỗi đăng bài.

## 5. Sổ lượt dùng và báo cáo chi phí

- Ghi `workspace/.runs/usage/<yyyy-mm-dd>.jsonl`, mỗi dòng gồm:
  - thời điểm, loại chạy (`vp-chay` hoặc `structured-call:<mục đích>`), vai, provider;
  - model; số token vào / ra / cache nếu có;
  - `total_cost_usd` (ước tính), `modelUsage`;
  - thời gian chạy, số lượt, kết quả (đạt / lỗi / dừng sớm).
- Với `/vp-chay`, `modelUsage` chia theo model chứ không theo subagent. Ghi đúng như vậy, không tự chia theo vai.
- Codex: lấy token từ sự kiện `--json`. Tên sự kiện phải kiểm docs hoặc output thật.
- Báo cáo:
  - `report_summary` (chỉ đọc) thêm phần "Lượt dùng 7 ngày": theo model, có số lượt, token, chi phí ước tính, điểm reviewer trung bình của bài viết bằng model đó;
  - ghi rõ chữ "ước tính, gói Max không tính tiền theo số này".
- Lọc token trước khi ghi sổ.

## 6. Giao diện và CLI

- Panel mới `src/office-ui/model-panel.js` (không sửa `app.js`). Trong `index.html` chỉ thêm 1 thẻ `<script>` và 1 nút mở panel. Route ở `src/office-server/routes-models.ts`.
- Nội dung panel:
  - bảng 7 vai: chọn provider, model (chỉ trong danh sách cho phép), bộ cài sẵn;
  - nút Lưu (cần session token);
  - bảng lượt dùng 7 ngày.
- CLI:
  - `npm run vp -- models show`;
  - `npm run vp -- models set <mã vai> <provider>:<model>`;
  - `npm run vp -- models preset <tiet-kiem|can-bang|chat-luong>`;
  - `npm run vp -- models compare ...`.
- `vp doctor`, 1 hàm kiểm riêng:
  - cấu hình hợp lệ;
  - phiên bản Claude CLI đủ mới cho `--agents <file>`;
  - nếu có vai dùng Codex thì Codex đã cài và đã đăng nhập.
- README: mục "Chọn model" ở cuối.

---

## Test tối thiểu

1. Không có `agent-runtime.json` thì tham số chạy giống hệt hiện nay.
2. Schema từ chối: mã vai lạ, model ngoài danh sách, `opus[1m]`, `opusplan`, `CODEX` cho vai khác `reviewer`.
3. File `--agents` sinh ra có `tools` giống hệt `.claude/agents/*.md`, có `model` đúng theo cấu hình.
4. `.claude/agents/*.md` không bị sửa sau khi render (so hash).
5. Route lưu cấu hình từ chối khi không có session token.
6. Không có tool MCP nào đổi model: test liệt kê tool.
7. Codex provider:
   - tham số có `--sandbox read-only` và `--output-schema`;
   - thư mục làm việc là thư mục tạm;
   - báo đúng mã lỗi khi chưa cài hoặc chưa đăng nhập (giả lập);
   - token trong câu trả lời bị lọc.
8. Đọc đúng số liệu từ mẫu output JSON của Claude (để mẫu trong `tests/fixtures/`, lấy từ output thật nếu máy đã đăng nhập, ghi rõ nguồn) và ghi sổ đúng.
9. Trần `maxCodexCallsPerDay` chặn đúng.

## Phải kiểm thật nếu máy đã đăng nhập (không thì ghi "chưa kiểm")

- Chạy `/vp-chay` với bộ "Tiết kiệm". Từ `modelUsage`, xác nhận subagent chạy đúng model đã chọn.
- Chạy `models compare --role reviewer --mau 3`, nếu máy có Codex đã đăng nhập.
