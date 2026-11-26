# Điều phối 3 phiên song song: Văn phòng 3D + skill, Chọn model, Trang xem qua Cloudflare

File này dành cho **chủ dự án** (người điều phối) và cả **3 phiên**. Mỗi phiên đọc file này trước, rồi đọc file việc của mình.

| Phiên | File việc | Nhánh | Thư mục làm việc |
|---|---|---|---|
| A | `docs/tasks/2026-11-26-song-song-A-van-phong-3d-skill.md` | `feat/van-phong-3d-skill` | `D:\Viet\VanPhongAI-A` |
| B | `docs/tasks/2026-11-26-song-song-B-chon-model.md` | `feat/chon-model` | `D:\Viet\VanPhongAI-B` |
| C | `docs/tasks/2026-11-26-song-song-C-trang-xem-cloudflare.md` | `feat/trang-xem-cloudflare` | `D:\Viet\VanPhongAI-C` |

---

## 1. Chủ dự án mở 3 phiên như thế nào

Mỗi phiên làm trong **một thư mục riêng** (git worktree), trên **một nhánh riêng**. Nếu 3 phiên cùng sửa một thư mục, chúng sẽ ghi đè file và lẫn commit của nhau.

Chạy trong PowerShell, tại `D:\Viet\VanPhongAI`:

```powershell
git worktree add ..\VanPhongAI-A -b feat/van-phong-3d-skill
```
```powershell
git worktree add ..\VanPhongAI-B -b feat/chon-model
```
```powershell
git worktree add ..\VanPhongAI-C -b feat/trang-xem-cloudflare
```

Sau đó vào từng thư mục và chạy `npm ci`. Mở mỗi thư mục trong một cửa sổ anti riêng và dán câu giao việc tương ứng:

- A: `Đọc docs/tasks/2026-11-26-song-song-00-dieu-phoi.md rồi làm docs/tasks/2026-11-26-song-song-A-van-phong-3d-skill.md, phần A1.`
- B: `Đọc docs/tasks/2026-11-26-song-song-00-dieu-phoi.md rồi làm docs/tasks/2026-11-26-song-song-B-chon-model.md.`
- C: `Đọc docs/tasks/2026-11-26-song-song-00-dieu-phoi.md rồi làm docs/tasks/2026-11-26-song-song-C-trang-xem-cloudflare.md.`

**Thư mục chạy thử tuần test** (bản clone từ GitHub) **không bị ảnh hưởng**: nó chỉ nhận code mới khi chủ chạy `git pull` ở đó. Đừng pull trong tuần test nếu chưa review xong.

## 2. Thứ tự

```
Đợt 1 (song song):  A1 (hiển thị skill)   ‖   B (chọn model)   ‖   C (trang xem)
Gộp:                B → main
Đợt 2:              A2 (gắn skill / superpower) trên nhánh A, sau khi rebase lên main có B
Gộp:                A → main, rồi C → main
Đợt 3:              docs/tasks/2026-11-26-nang-cap-goi.md (zod 4, vitest 5, csv-parse 7)
```

- A2 cần module do B viết (mục 4), nên phải chờ B gộp.
- Nâng cấp gói làm cuối, vì zod 4 đụng tới khoảng 20 file.
- Mỗi lần gộp, Claude review nhánh trước. Chủ dự án báo "xong A1" / "xong B" / ... để Claude review.

## 3. Phân quyền file — mỗi file chỉ một phiên được sửa

| Khu vực | Chủ sở hữu | Ghi chú |
|---|---|---|
| `src/agents/agent-roster.ts` (mới) | A | Bảng nối robot 3D ↔ vai chạy thật |
| `src/agents/skill-catalog.ts` (mới) | A | Đọc danh mục skill (chỉ đọc) |
| `src/office-ui/app.js`, `robots-and-motion.js`, `scene-architecture.js`, `styles.css` | A | B và C **không** sửa |
| `src/office-server/routes-skills.ts` (mới) | A | |
| `src/agents/agent-runtime-config.ts` (mới) | B | Hợp đồng chung, xem mục 4 |
| `src/llm/*` (kể cả `codex-cli-provider.ts` mới) | B | |
| `scripts/run-tang1.ps1` | B | A2 và C không sửa |
| `src/office-ui/model-panel.js` (mới) | B | Panel riêng, không sửa `app.js` |
| `src/office-server/routes-models.ts` (mới) | B | |
| `src/viewer-server/*`, `src/viewer-ui/*` (mới) | C | |
| `scripts/register-schedule.ps1` | C | Thêm task chạy trang xem |
| `src/office-server/server.ts` | cả 3, **chỉ thêm** | Mỗi phiên chỉ thêm 1–2 dòng gọi module route của mình. Không sửa route có sẵn |
| `src/office-ui/index.html` | A; B được thêm đúng 1 thẻ `<script>` và 1 nút mở panel | |
| `src/onboarding/vp-doctor.ts` | cả 3, **chỉ thêm** | Mỗi phiên thêm bước kiểm của mình thành 1 hàm riêng |
| `.claude/settings.json` (danh sách chặn) | cả 3, **chỉ thêm** | Chỉ thêm chuỗi vào cuối mảng, không xóa hay đổi mục cũ |
| `README.md` | cả 3, **chỉ thêm** | Mỗi phiên một mục riêng ở cuối |
| `src/cli/index.ts` | cả 3, **chỉ thêm** | Mỗi phiên thêm lệnh con riêng |
| `package.json`, `package-lock.json` | C (chỉ thêm `jose`) | A và B không thêm gói. Cần gói mới thì dừng và báo |
| `src/mcp/*` | B (chỉ thêm trường **chỉ đọc** về lượt dùng model vào báo cáo) | A và C không sửa MCP |

Cần sửa file của phiên khác thì **dừng và báo** trong báo cáo, không tự sửa.

## 4. Hợp đồng chung

### Mã vai (7 vai chạy thật)
Cả A, B, C dùng đúng các chuỗi này, không tự đặt tên khác:

| Mã vai | Là gì |
|---|---|
| `orchestrator` | Phiên chính chạy `/vp-chay` |
| `doi-thu` | Subagent tìm và đọc đối thủ |
| `tin-tuc` | Subagent bản tin ngành |
| `noi-dung` | Subagent ma trận content |
| `dang-bai` | Subagent đăng bài |
| `quang-cao` | Subagent Meta Ads |
| `reviewer` | Lượt chấm độc lập trong code (`ClaudeCliProvider`, không có tool) |

### File cấu hình chạy theo máy: `workspace/agent-runtime.json`
- Do B làm chủ. Schema zod và các hàm đọc/ghi nằm trong `src/agents/agent-runtime-config.ts`.
- File nằm trong `workspace/` nên không lên git: mỗi máy, mỗi brand có cấu hình riêng.

```
version: 1
updatedAt: ISO string
updatedBy: "OWNER_UI" | "OWNER_CLI" | "DEFAULT"
roles: {
  <mã vai>: {
    provider: "CLAUDE_CODE" | "CODEX",
    model: string,            // Claude: sonnet | opus | haiku | fable | inherit | claude-...; Codex: tên model
    skills?: string[]         // chỉ dùng cho subagent Claude; A2 ghi trường này
  }
}
```

- B viết sẵn trường `skills` trong schema và phần nạp vào lúc chạy (mục 4 file B), dù B không có giao diện gắn skill.
- A2 chỉ ghi trường `skills`, qua hàm `updateRoleSkills()` của B. Không ghi thẳng vào file.
- **Chỉ chủ** được đổi file này: qua giao diện văn phòng (có session token) hoặc CLI trên máy. **Không có tool MCP hay lệnh `/vp-` nào** đổi model hoặc gắn skill.
- Thêm `agent-runtime.json` vào danh sách chặn đọc/ghi trong `.claude/settings.json` và hook Bash, giống `autonomy.json`.

## 5. Quy tắc chung cho cả 3 phiên

- Đọc `CLAUDE.md` và `docs/intent/tang-1-claude-dang-bai-ads.md`. Các luật đỏ vẫn giữ nguyên:
  - không sửa `ssot/` hay `skills/*/SKILL.md`;
  - Ads tạo `PAUSED` trừ khi có `autoAds` kèm trần;
  - đăng bài cần duyệt hoặc chứng nhận ký số;
  - không seeding;
  - agent chỉ thao tác qua `vanphongai-mcp`.
- Không thêm tool MCP nào để duyệt bài, bật quyền tự động, nâng trần, gạch đối thủ, đổi model, gắn skill hay mở trang xem.
- Không đưa token, mật khẩu, session token ra giao diện, log hay file trong git.
- Mỗi mục 1 commit; `git add` từng file, không dùng `git add -A`. Không push, không merge vào `main`. Không sửa hay commit `docs/`.
- Chạy thử máy chủ văn phòng bằng cổng riêng để không đụng nhau: A dùng `--port 4174`, B dùng `4175`, C dùng `4176` cho văn phòng và `4186` cho trang xem.
- Trước khi báo xong:
  - `npx tsc --noEmit` sạch;
  - `npm test` đạt 5 lần liên tiếp;
  - không có test nào bị `.skip` hay bớt lệnh kiểm.
- Báo cáo gồm:
  - danh sách commit;
  - file đã sửa;
  - test mới;
  - mục đã kiểm thật và mục **chưa kiểm** (ghi rõ "chưa kiểm");
  - file nào của phiên khác cần đụng tới.
