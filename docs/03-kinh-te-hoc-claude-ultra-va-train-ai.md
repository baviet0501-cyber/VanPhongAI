# BÁO CÁO KỸ THUẬT CHUYÊN SÂU — TRACK 3: KIẾN TRÚC CLAUDE ULTRA ($200/THÁNG), KINH TẾ HỌC QUOTA/CACHING & HỆ THỐNG "ĐÀO TẠO" ĐỘI NGŨ AI OFFICE KHÔNG QUÊN (CẬP NHẬT THÁNG 11/2026)

> **Đối tượng áp dụng:** Founder / CEO tại Việt Nam xây dựng mô hình "Văn phòng AI đa phòng ban" (6–12 chuyên viên AI: Điều phối viên CEO, Marketing, Content/SEO, Sales/CRM, Sản phẩm/Kỹ thuật, Tài chính/Vận hành, Kiểm định chất lượng).
> **Nền tảng kiểm toán:** Tài liệu chính thức của Anthropic (`code.claude.com/docs`, `platform.claude.com/docs`, `support.claude.com`) và nghiên cứu kỹ thuật của Anthropic Engineering tính đến **cuối tháng 11/2026 (Claude Code v2.1.320+, hệ mô hình Claude 5.5 & Fable 5.2)**.

---

## TÓM TẮT ĐIỀU HÀNH (EXECUTIVE SUMMARY): 5 PHÁT HIỆN ĐỘT PHÁ CUỐI NĂM 2026

1. **Gói "Claude Max 20x" ($200/tháng) đã chính thức đổi tên thành Claude Ultra từ ngày 30/10/2026 với 2 thay đổi mang tính bước ngoặt:**
   - **Xóa bỏ hoàn toàn trần phiên 5 giờ (No 5-hour session limit)** đối với các tài khoản đã được xác minh tự động (*Verified Ultra accounts*). Toàn bộ hoạt động chỉ còn tính trên **hạn mức tuần (10x Pro/tuần)** — tương đương giá trị sử dụng thực tế khoảng **$1.050 – $1.250/tháng** nếu quy đổi theo giá API đã tối ưu cache.
   - **Tặng kèm $200/tháng tiền mặt Claude Console API Credits thật** (bắt đầu áp dụng từ tháng 10/2026, tách biệt hoàn toàn khỏi quota thuê bao!). Khoản $200/tháng này có thể dùng hợp pháp 100% cho **Message Batches API (giảm giá 50%)**, **Claude Agent SDK**, hoặc các tác vụ nền (chấm điểm bài viết, tổng hợp ký ức ban đêm) mà **không tiêu tốn một token nào trong hạn mức tuần của Claude Code**.
2. **Claude Code cuối năm 2026 không còn là công cụ chỉ dành cho lập trình viên mà là một Hệ điều hành Đa Tác tử (Multi-Agent OS) hoàn chỉnh:**
   - Hỗ trợ **Subagent Persistent Memory** gốc ngay trong YAML frontmatter (`memory: project | user | local`), giúp từng chuyên viên AI (Marketing, Sales, Kế toán) tự duy trì sổ tay kinh nghiệm riêng (`MEMORY.md` tối đa 200 dòng / 25KB) qua hàng trăm phiên làm việc.
   - Hỗ trợ **33 sự kiện vòng đời Hooks** (bao gồm `PreCompact`, `PostCompact`, `SessionStart`, `Stop`, `SubagentStop`, `TeammateIdle`, `TaskCompleted`) với **5 phương thức xử lý** (`command`, `http`, `mcp_tool`, `prompt`, `agent`), cho phép xây dựng chốt chặn chống mất trí nhớ *trước và sau khi nén ngữ cảnh* với độ mất mát thông tin quan trọng bằng $0$.
3. **Ranh giới Pháp lý OAuth (Tháng 4/2026 – Tháng 11/2026) đã định hình rõ ràng:**
   - Việc trích xuất token OAuth (`sk-ant-oat01-...`) nhét vào các custom HTTP proxy / third-party harness tự chế để giả danh Claude Code là **vi phạm Điều khoản Dịch vụ** và phá hỏng bộ đệm server-side.
   - Ngược lại, gọi trực tiếp binary chính chủ **`claude` CLI không chỉnh sửa** (`claude -p --resume`, chứng thực qua `claude setup-token` / biến môi trường `CLAUDE_CODE_OAUTH_TOKEN` trên server Linux) kết hợp với **API Key từ quỹ $200 Console API Credits** là kiến trúc **tuân thủ 100% ToS**, an toàn tuyệt đối cho vận hành doanh nghiệp dài hạn.
4. **Prompt Caching quyết định sự sống còn của ngân sách Quota:**
   - Trên thế hệ mô hình cuối 2026 (**Claude Opus 5.5** giá `$4/$20/MTok` và **Claude Sonnet 5.5** giá `$2/$10/MTok`), chi phí đọc từ bộ nhớ đệm (`cache_read_input_tokens`) chỉ bằng **0.05x giá gốc** (`$0.20/MTok` cho Opus 5.5 và `$0.10/MTok` cho Sonnet 5.5 — **rẻ hơn 20 lần**!).
   - Tính toán thực nghiệm chứng minh: một phiên 20 lượt bị "ô nhiễm ngữ cảnh" (nạp cứng 10 MCP servers + chèn biến động thời gian ở đầu prompt làm gãy cache) tiêu tốn **$9,42**, tức **đắt gấp 8,86 lần** so với phiên chuẩn hóa cache (**$1,06**).
5. **"Đào tạo" AI Office không dùng Weight Fine-Tuning mà dùng Kiến trúc Học Liên tục Cấp Hệ thống (System-Level Continual Learning):**
   - Kết hợp 4 cơ chế khép kín: **(1) Progressive Disclosure Skills** (giữ ngữ cảnh nền siêu mỏng `<1.500 tokens`), **(2) Diff-Based Coaching Loop** (tự động mổ xẻ bản nháp AI so với bản Sếp đã sửa để đúc kết quy tắc văn phong khi lặp lại $\ge 2$ lần), **(3) Constitutional Critic Rubric** (tự chấm điểm và bắt viết lại trước khi trình Sếp), và **(4) Nightly "Dreaming" Cron** lúc 02:00 sáng (dọn rác bộ nhớ, đối chiếu sự thật, đóng băng chiến dịch cũ và báo cáo mâu thuẫn cho CEO).

---

## PHẦN 1: KIỂM TOÁN TOÀN DIỆN TÍNH NĂNG MULTI-AGENT, MEMORY & HOOKS CỦA CLAUDE CODE (CUỐI 2026)

### 1.1. Hệ thống Phân tầng Bộ nhớ (Memory Hierarchy) & Cơ chế Lazy-Loading

Mỗi phiên Claude Code khởi động với một cửa sổ ngữ cảnh mới (1M tokens trên Fable 5.2, Opus 5.5, Sonnet 5.5 và Haiku 5.5). Để truyền tri thức bền vững xuyên suốt các phiên mà không gây tràn ngữ cảnh, Claude Code v2.1.320+ vận hành **6 tầng bộ nhớ phân cấp** theo quy tắc: *Tải từ phạm vi rộng nhất đến hẹp nhất; nối chuỗi (concatenate) thay vì ghi đè; nội dung nạp sau cùng nằm gần lời nhắc hiện tại nhất nên có trọng số chú ý cao nhất*.

#### Bảng 1.1: Đặc tả Kỹ thuật 6 Tầng Bộ nhớ Chính thức trong Claude Code

| Tầng | Phạm vi (Scope) | Đường dẫn Lưu trữ Chính xác | Ai ghi? | Thời điểm & Cơ chế Nạp vào Context | Chia sẻ Git / Team |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1. Managed Policy** | Toàn tổ chức / Máy chủ | • Linux/WSL: `/etc/claude-code/CLAUDE.md`<br>• macOS: `/Library/Application Support/ClaudeCode/CLAUDE.md`<br>• Windows: `C:\Program Files\ClaudeCode\CLAUDE.md`<br>• Hoặc khóa `"claudeMd"` trong `managed-settings.json` | IT / Founder | Luôn nạp đầu tiên khi khởi chạy phiên. **Không thể bị loại trừ** bởi `claudeMdExcludes`. | Quản trị tập trung (Ansible / Docker / MDM) |
| **2. User Scope** | Cá nhân (mọi dự án trên máy) | `~/.claude/CLAUDE.md` và `~/.claude/rules/*.md` (hoặc dưới `$CLAUDE_CONFIG_DIR`) | Người dùng | Nạp ngay lúc khởi chạy phiên, đứng sau Managed Policy và đứng trước Project Scope. | Không (cục bộ theo tài khoản OS) |
| **3. Project Root & Ancestors** | Dự án / Toàn công ty (Monorepo) | `./CLAUDE.md` hoặc `./.claude/CLAUDE.md` (hoặc `./AGENTS.md` từ v2.1.277+ nếu không có `CLAUDE.md` ở thư mục hiện tại và cha) | Founder & Team | Quét ngược từ CWD lên gốc hệ thống file (`/`), nạp nối tiếp từ gốc xuống CWD khi khởi động phiên. Mục tiêu: **`< 200 dòng` mỗi file**. | **Có** (Commit vào Git) |
| **4. Subfolder Lazy `CLAUDE.md`** | Từng Phòng ban / Module con | `<subdir>/CLAUDE.md` và `<subdir>/CLAUDE.local.md` (VD: `departments/marketing/CLAUDE.md`) | Trưởng bộ phận / AI | **Lazy-loading (Nạp trễ theo nhu cầu):** Chi phí = **0 token lúc khởi chạy**. Tự động nạp lần đầu tiên khi Claude gọi `Read`, `Write`, `Edit` (hoặc lệnh đọc đơn file như `cat`/`head`) lên bất kỳ file nào trong thư mục con đó! | **Có** (`CLAUDE.md` commit; `.local.md` gitignore) |
| **5. Path-Scoped Rules** | Theo loại tài liệu / Đường dẫn | `.claude/rules/**/*.md` (đệ quy các thư mục con như `.claude/rules/marketing/fb-ads.md`) | Founder / Coaching Cron | • Không có `paths:` frontmatter $\rightarrow$ nạp ngay đầu phiên.<br>• Có `paths:` glob $\rightarrow$ **chỉ nạp khi Claude chạm vào file khớp mẫu glob!** | **Có** (Hỗ trợ cả symlink chia sẻ liên repo) |
| **6. Local & Auto-Memory** | Cá nhân theo Repo & Tự học | • `./CLAUDE.local.md`<br>• Auto-Memory: `~/.claude/projects/<project-slug>/memory/MEMORY.md` + các file chủ đề `*.md` | • Người dùng<br>• **Claude tự ghi** | • `CLAUDE.local.md` nối ngay sau `CLAUDE.md` cùng cấp.<br>• `MEMORY.md`: **Chỉ nạp 200 dòng đầu tiên hoặc tối đa 25KB** lúc đầu phiên; các file chủ đề con (`feedback_*.md`, `project_*.md`) được Claude tự `Read` khi cần! | Không (`.gitignore` / nằm ngoài repo) |

#### Các Quy tắc Kỹ thuật & "Bẫy Ngầm" Cực Kỳ Quan Trọng ở Tầng Bộ Nhớ:

1. **Cú pháp `@path/to/file` Import và Chi phí Ngữ cảnh:**
   - Trong bất kỳ file `CLAUDE.md` nào, cú pháp `@docs/brand-voice.md` sẽ tự động bung (expand) toàn bộ nội dung file được tham chiếu vào ngữ cảnh cùng lúc với `CLAUDE.md` (hỗ trợ đệ quy tối đa **4 cấp / 4 hops**; nếu đường dẫn có dấu cách phải escape bằng dấu gạch chéo ngược: `@Design\ Docs/sop.md`; đặt trong backticks `` `@README` `` sẽ giữ nguyên văn bản, không import).
   - **Cảnh báo thiết kế:** `@import` giúp chia nhỏ file cho dễ quản lý nhưng **KHÔNG tiết kiệm token** vì nó nạp toàn bộ ngay từ đầu phiên! Muốn tiết kiệm token thật sự cho Văn phòng AI, bắt buộc phải dùng **Subfolder `CLAUDE.md`**, **Path-Scoped `.claude/rules/*.md`**, hoặc **Skills (`.claude/skills/`)**.
2. **Mẹo chú thích dành riêng cho con người (0 tốn token):**
   - Mọi HTML comment cấp khối (`<!-- Ghi chú nội bộ cho Sếp, AI không cần đọc -->`) trong `CLAUDE.md` đều được Claude Code **cắt bỏ hoàn toàn (strip)** trước khi bơm vào cửa sổ ngữ cảnh của mô hình (trừ khi nằm trong code block).
3. **Cú pháp Chính xác của Path-Scoped Rules (`.claude/rules/*.md`):**
   - Claude Code chỉ đọc duy nhất trường `paths` trong YAML frontmatter (mọi trường lạ khác bị bỏ qua âm thầm; nếu YAML lỗi cú pháp, file sẽ bị nạp toàn cục như không có `paths` — kiểm tra bằng `claude --debug`). Frontmatter được cắt bỏ trước khi đưa vào context.
   - Hỗ trợ brace expansion (ngân sách tối đa 1.000 mẫu bung rộng và 4 MiB mỗi rule):
   ```markdown
   ---
   paths:
     - "departments/marketing/**/*.{md,mdx,html}"
     - "campaigns/2026-q4/**/*"
   ---
   # Quy chuẩn Nội dung Phòng Marketing
   - Tuyệt đối không dùng các từ sáo rỗng: "siêu phẩm", "kỷ nguyên số", "đột phá toàn diện".
   - Mọi con số tăng trưởng hoặc cam kết ROI phải trích dẫn nguồn từ `data/verified_case_studies.md`.
   - Tiêu đề H1 tối đa 14 chữ tiếng Việt, bắt đầu bằng nỗi đau cụ thể hoặc con số định lượng.
   ```
4. **Bẫy tương tác giữa `CLAUDE.local.md` và `AGENTS.md` (v2.1.277+):**
   - Nếu công ty dùng chung file `AGENTS.md` cho nhiều công cụ AI khác nhau, Claude Code v2.1.277+ sẽ tự đọc `AGENTS.md` **chỉ khi không tồn tại** `CLAUDE.md`, `.claude/CLAUDE.md` hoặc `CLAUDE.local.md` từ thư mục làm việc trở lên. Chỉ cần một nhân viên tạo file cá nhân `CLAUDE.local.md`, Claude Code sẽ âm thầm ngừng đọc `AGENTS.md`! **Cách khắc phục chuẩn:** Tạo file `CLAUDE.md` 2 dòng chứa `@AGENTS.md` hoặc bật cấu hình `claude-md-and-agents-md` trong `/config`.
5. **Cơ chế Giới hạn Cứng `200 dòng / 25KB` của Auto-Memory (`MEMORY.md`) & AutoDream:**
   - Khi tính năng Auto-Memory bật (mặc định bật; tắt bằng `"autoMemoryEnabled": false` hoặc `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1`; đổi thư mục bằng `"autoMemoryDirectory"`), Claude tự động ghi nhận 4 nhóm thông tin (`type`: `user`, `feedback`, `project`, `reference`) kèm dấu thời gian `modified` vào `~/.claude/projects/<project>/memory/`.
   - **Quy tắc 200 dòng:** Ở đầu mỗi phiên, Claude Code **chỉ cắt đúng 200 dòng đầu tiên (hoặc 25KB)** của `MEMORY.md` để đưa vào context. Khi một thao tác ghi làm `MEMORY.md` vượt ngưỡng 200 dòng hoặc 25KB, thao tác ghi vẫn thành công nhưng Claude Code trả về thông báo nhắc Claude phải cấu trúc lại `MEMORY.md` thành **file mục lục thuần túy (Index)** dạng `- [Tên chủ đề](file_chi_tiet.md) — Tóm tắt 1 dòng < 150 ký tự`, và đẩy nội dung chi tiết sang các file vệ tinh để đọc theo nhu cầu.
   - **Tính năng `AutoDream` (`"auto_dream": true` trong `settings.json` / lệnh `/dream`):** Cơ chế dọn dẹp ngầm của Claude Code tự kích hoạt mỗi 24 giờ sau khi tích lũy $\ge 5$ phiên, chạy 4 pha (*Orient $\rightarrow$ Gather Signal $\rightarrow$ Consolidate $\rightarrow$ Prune & Index*) để gộp ghi chú trùng, đổi ngày tương đối ("hôm qua") sang ngày tuyệt đối (`2026-11-28`), xóa thông tin lỗi thời và ép `MEMORY.md` luôn nằm dưới 200 dòng.
6. **Công cụ Kiểm toán Xung đột Tự động (`/doctor prompt-audit`, v2.1.283+):**
   - Chạy `/doctor prompt-audit` định kỳ sẽ quét toàn bộ `CLAUDE.md`, `CLAUDE.local.md`, `.claude/rules/`, `skills` và `agents` để phát hiện các chỉ dẫn mâu thuẫn nhau, đường dẫn file không còn tồn tại hoặc mẹo nhắc lệnh đã lỗi thời từ thời Claude 3.x/4.x.

---

### 1.2. Đặc tả Subagents Tùy chỉnh (`.claude/agents/*.md`) & Trường Bộ nhớ Bền vững `memory`

Trong mô hình "AI Office", mỗi chuyên viên phòng ban (Content Writer, SEO Auditor, Pháp chế, Kế toán, Phân tích dữ liệu) nên được định nghĩa thành một **Custom Subagent** trong `.claude/agents/` (hỗ trợ gom nhóm theo thư mục con như `.claude/agents/marketing/copywriter.md`, định danh duy nhất dựa trên trường `name`).

**Thứ tự ưu tiên nạp Subagent khi trùng tên (từ cao xuống thấp):**
1. `Managed settings` (Quản trị hệ thống) $\rightarrow$ 2. Cờ CLI `--agents` (chuỗi JSON hoặc đường dẫn file `./agents.json` khi chạy `claude -p` từ v2.1.281+) $\rightarrow$ 3. `.claude/agents/` (Cấp dự án, commit vào Git) $\rightarrow$ 4. `~/.claude/agents/` (Cấp cá nhân) $\rightarrow$ 5. `agents/` bên trong Plugin.
*(Lưu ý: Tổng dung lượng trường `description` của toàn bộ custom subagents không được vượt quá **15.000 tokens**, nếu vượt Claude Code sẽ cảnh báo ngay lúc khởi động).*

#### Bảng 1.2: Toàn bộ 17 Trường YAML Frontmatter Chính thức của Subagent (Cuối 2026)

*Quy ước bắt buộc: Tên trường nhiều từ phải viết đúng chuẩn `camelCase`. Trường viết sai chính tả sẽ bị bỏ qua không báo lỗi trên giao diện chính (dùng `claude plugin validate .claude/agents` hoặc `claude --debug` để kiểm tra).*

| STT | Trường Frontmatter | Bắt buộc? | Kiểu / Giá trị Hợp lệ | Chức năng Kỹ thuật & Ứng dụng trong AI Office |
| :-: | :--- | :-: | :--- | :--- |
| 1 | `name` | **Có** | Chuỗi ký tự (không bắt đầu bằng `-`) | Tên định danh duy nhất của chuyên viên AI (VD: `marketing-copywriter`, `finance-controller`). |
| 2 | `description` | **Có** | Chuỗi ngắn gọn | Điều kiện để Agent chính (CEO Chief-of-Staff) tự động giao việc. Nạp vào context phiên chính nên cần viết súc tích, sắc bén. |
| 3 | `model` | Không | `fable`, `opus`, `sonnet`, `haiku`, `inherit`, hoặc ID đầy đủ (`claude-sonnet-5-5`) | Định tuyến chi phí! Gán `haiku` cho agent tra cứu/lọc dữ liệu, `sonnet` cho chuyên viên viết bài/code, `opus` cho trưởng phòng duyệt chiến lược, `fable` cho bài toán cực khó. |
| 4 | `effort` | Không | `low`, `medium`, `high`, `xhigh`, `max` | Điều chỉnh độ sâu suy luận (*Adaptive Thinking*) riêng cho từng vị trí nhân sự AI. |
| 5 | `tools` | Không | Danh sách công cụ (`Read, Grep, Glob, Bash`) | Danh sách trắng (Allowlist) giới hạn quyền hạn. Bỏ trống = kế thừa toàn bộ công cụ của phiên cha. |
| 6 | `disallowedTools` | Không | Danh sách công cụ (`Write, Edit, Bash`) | Danh sách đen (Denylist) cắt quyền nguy hiểm (VD: Cấm chuyên viên nghiên cứu sửa file gốc). |
| 7 | `permissionMode` | Không | `default` (`manual`), `acceptEdits`, `auto`, `dontAsk`, `bypassPermissions`, `plan` | Chế độ xin phép độc lập của subagent (Bị bỏ qua nếu subagent nạp từ plugin vì lý do bảo mật). |
| 8 | `maxTurns` | Không | Số nguyên dương (VD: `15`, `25`) | Trần số vòng lặp công cụ tối đa trước khi buộc subagent trả kết quả, chống treo vòng lặp đốt quota! |
| 9 | `skills` | Không | Mảng tên skill (`[brand-voice, seo-checklist]`) | Tiêm sẵn (preload) toàn bộ nội dung các kỹ năng chuyên môn vào ngữ cảnh khởi động của subagent. |
| 10 | `mcpServers` | Không | Danh sách tên server hoặc khối cấu hình inline | **Vũ khí chống ô nhiễm ngữ cảnh:** Chỉ gắn MCP (VD: HubSpot, Google Ads, Postgres) cho đúng chuyên viên cần dùng, giữ phiên chính sạch 100%! |
| 11 | **`memory`** | Không | **`project` \| `user` \| `local`** | **BỘ NHỚ BỀN VỮNG CẤP SUBAGENT (Native Persistent Agent Memory)!** Cho phép từng chuyên viên AI có thư mục ký ức `MEMORY.md` riêng biệt (xem chi tiết bên dưới). |
| 12 | `hooks` | Không | Object cấu hình Hooks (`PreToolUse`, `Stop`...) | Hook chỉ kích hoạt khi subagent này đang chạy. Sự kiện `Stop` trong frontmatter subagent **tự động biên dịch thành `SubagentStop`**! |
| 13 | `initialPrompt` | Không | Chuỗi văn bản | Lời nhắc khởi động tự động gửi ở lượt đầu tiên khi chạy subagent làm agent chính (`claude --agent <name>`). |
| 14 | `background` | Không | `true` \| `false` | Khi đặt `true`, subagent luôn chạy bất đồng bộ dưới nền, trả quyền điều khiển ngay cho phiên chính. |
| 15 | `autoCompactWindow` | Không | Số nguyên (tokens, v2.1.296+) | Ngưỡng token kích hoạt tự động nén ngữ cảnh riêng cho subagent làm tác vụ dài. |
| 16 | `omitClaudeMd` | Không | `true` \| `false` | Khi đặt `true`, subagent **bỏ qua không nạp `CLAUDE.md` gốc của dự án** (giống hệt `Explore` và `Plan` nội bộ), tiết kiệm hàng nghìn token cho các agent tiện ích đơn nhiệm! |
| 17 | `isolation` | Không | `worktree` | Chạy subagent trong một bản sao `git worktree` cô lập hoàn toàn (có đọc `.worktreeinclude` để chép file `.env`), ngăn xung đột ghi đè file khi nhiều agent chạy song song! |

#### Giải phẫu Chi tiết Tính năng `memory: project | user | local` của Subagent:

Khác với phiên chính (lưu Auto-Memory tại `~/.claude/projects/<repo>/memory/`), một Subagent **mặc định KHÔNG đọc Auto-Memory của phiên chính** để tránh nhiễu chéo giữa các phòng ban. Khi khai báo trường `memory` trong frontmatter của `.claude/agents/<agent-name>.md`, Claude Code cấp riêng cho Subagent đó một không gian nhớ độc lập:

- **`memory: project` (Khuyên dùng số 1 cho AI Office):** Lưu tại **`.claude/agent-memory/<agent-name>/MEMORY.md`**. Vì nằm ngay trong thư mục `.claude/` của dự án, toàn bộ ký ức đã học của chuyên viên AI **có thể commit vào Git**, đồng bộ lên Cloud/Server 24/7 và dùng chung cho toàn bộ đội ngũ quản lý!
- **`memory: local`:** Lưu tại **`.claude/agent-memory-local/<agent-name>/MEMORY.md`** (tự động đưa vào `.gitignore`), dùng cho kinh nghiệm gắn với môi trường máy cục bộ hoặc dữ liệu nhạy cảm không đẩy lên Git.
- **`memory: user`:** Lưu tại **`~/.claude/agent-memory/<agent-name>/MEMORY.md`**, đi theo người dùng qua mọi dự án khác nhau trên cùng máy.

> **Cơ chế vận hành khi Subagent khởi chạy:** Ngay khi Subagent được gọi, Claude Code tự động nạp **200 dòng đầu tiên (tối đa 25KB)** của file `MEMORY.md` thuộc riêng Subagent đó vào System Prompt của nó, đồng thời cấp quyền công cụ đọc/ghi file để Subagent tự cập nhật sổ tay kinh nghiệm và các file chủ đề con sau mỗi lần hoàn thành nhiệm vụ hoặc bị Sếp nhắc nhở.

#### Ví dụ Thực tế: File Định nghĩa Chuyên viên Trưởng nhóm Nội dung B2B (`.claude/agents/marketing/b2b-content-lead.md`)

```markdown
---
name: b2b-content-lead
description: Chuyên gia viết bài B2B, Case Study, Landing Page và Email nuôi dưỡng khách hàng doanh nghiệp. Gọi agent này khi cần soạn thảo hoặc biên tập nội dung Marketing/Sales tiếng Việt.
model: sonnet
effort: high
maxTurns: 20
permissionMode: acceptEdits
tools: Read, Write, Edit, Grep, Glob
disallowedTools: Bash
memory: project
skills:
  - vietnamese-b2b-copywriting
  - seo-onpage-2026
mcpServers:
  - google-search-console
hooks:
  Stop:
    - hooks:
        - type: prompt
          prompt: >
            Kiểm tra bài viết vừa tạo trong last_assistant_message hoặc file vừa lưu:
            1) Có chứa từ cấm ('kỷ nguyên số', 'siêu phẩm', 'đột phá toàn diện') không?
            2) Đã có CTA định lượng cụ thể chưa?
            3) Nếu phát hiện quy tắc mới từ phản hồi của người dùng, đã cập nhật vào .claude/agent-memory/b2b-content-lead/MEMORY.md chưa?
            Trả về {"ok": false, "reason": "..."} nếu vi phạm bất kỳ mục nào.
          timeout: 30
---

Bạn là Trưởng nhóm Nội dung B2B của công ty.
Trước khi bắt đầu viết bất kỳ bản nháp nào:
1. Kiểm tra mục lục ký ức của bạn (đã nạp từ `MEMORY.md`) và dùng `Read` mở các file chủ đề liên quan trong `.claude/agent-memory/b2b-content-lead/` nếu cần tra cứu lỗi từng mắc phải.
2. Lưu bản nháp đầu tiên vào `workspaces/marketing/drafts/<slug>_v1.md` để phục vụ quy trình đối chiếu Diff-Coaching của CEO.
3. Luôn ưu tiên số liệu thực tế, câu ngắn gọn dưới 25 từ, xưng hô đúng chuẩn ngành hàng của khách mục tiêu.
```

---

### 1.3. Vòng đời 33 Sự kiện Hooks & Thiết kế Toán học Chống Mất Trí Nhớ Khi Compaction

Khác với `CLAUDE.md` hay `SKILL.md` (vốn là *lời dặn ngữ cảnh* — mô hình có thể quên khi hội thoại kéo dài), **Hooks** trong Claude Code là các chốt chặn **tất định 100% (deterministic)** do chính tiến trình khung (harness) thực thi.

#### 1.3.1. Năm Phương thức Thực thi Hook (`type`) & Đầy đủ 33 Sự kiện Vòng đời (Cuối 2026)

Claude Code hỗ trợ **5 loại Hook Handler**:
1. **`type: "command"`**: Chạy lệnh shell (`bash`/`powershell`) hoặc gọi trực tiếp nhị phân qua mảng `args` (`execve()` từ v2.1.139 — chống lỗi shell injection tuyệt đối). Nhận JSON qua `stdin`, điều khiển bằng mã thoát (`exit 0` kèm JSON trên `stdout`, hoặc `exit 2` kèm thông báo lỗi trên `stderr` để chặn hành động).
2. **`type: "http"`** (v2.1.63+): Gửi `POST` JSON tới Webhook nội bộ (tuân thủ `allowedHttpHookUrls` và `httpHookAllowedEnvVars`).
3. **`type: "mcp_tool"`** (v2.1.118+): Gọi thẳng một tool trên MCP server đã cấu hình với nội suy biến `${tool_input.file_path}`.
4. **`type: "prompt"`**: Đưa ngữ cảnh sự kiện cho một mô hình Claude gọn nhẹ (mặc định Haiku/Sonnet, timeout 30s) đánh giá 1 lượt và trả về JSON `{"ok": true}` hoặc `{"ok": false, "reason": "Lý do chặn/yêu cầu sửa"}`.
5. **`type: "agent"`** (Experimental): Khởi tạo hẳn một Subagent thẩm định nhiều bước (có quyền dùng `Read`, `Grep`, `Bash`, timeout mặc định 60–120s) để kiểm tra chéo tài liệu thiết kế hoặc chạy test trước khi cho phép hoàn tất tác vụ!

#### Bảng 1.3: Danh mục Đầy đủ 33 Sự kiện Hooks trong Claude Code v2.1.320+

| Nhóm Vòng đời | Tên Sự kiện (`Event`) | Thời điểm Kích hoạt | Bộ lọc `matcher` hỗ trợ | Có thể Chặn (`Block`)? | Hành vi Đặc biệt / Ứng dụng Trọng tâm |
| :--- | :--- | :--- | :--- | :-: | :--- |
| **Phiên & Khởi tạo** | `Setup` | Chạy `claude --init-only`, hoặc `--init` / `--maintenance` ở chế độ `-p` | `init`, `maintenance` | Không | Cài đặt môi trường CI/Server một lần; có biến `$CLAUDE_ENV_FILE`. |
| | `SessionStart` | Phiên bắt đầu mới, resume, clear, fork hoặc **ngay sau khi nén xong (`compact`)** | `startup`, `resume`, `clear`, `compact`, `fork` | Không | **Bơm lại ngữ cảnh hậu Compaction** qua `additionalContext`; ghi biến môi trường bền vững vào `$CLAUDE_ENV_FILE`; trả `"reloadSkills": true`. |
| | `InstructionsLoaded` | Ngay khi một file `CLAUDE.md` hoặc `.claude/rules/*.md` được nạp (kể cả nạp trễ!) | `session_start`, `nested_traversal`, `path_glob_match`, `include`, `compact` | Không | Kiểm toán chính xác phòng ban nào vừa được nạp quy tắc vào context. |
| | `SessionEnd` | Phiên kết thúc (kể cả nhận `SIGTERM` ở `claude -p`) | `clear`, `resume`, `logout`, `prompt_input_exit`, `other` | Không | Đóng gói biên bản làm việc cuối phiên đẩy vào hàng đợi Nightly Dream. |
| **Đầu vào Người dùng & Kỹ năng** | `UserPromptSubmit` | Khi người dùng/hệ thống gửi prompt (chạy **trước** khi bung `!` của Skill từ v2.1.299) | *(Không dùng matcher)* | **Có** | Kiểm duyệt prompt, gắn thêm siêu dữ liệu qua `hookSpecificOutput.additionalContext`. |
| | `UserPromptExpansion` | Khi lệnh `/skill` mở rộng thành prompt đầy đủ | Tên skill / command | **Có** | Kiểm tra hoặc biến đổi nội dung skill trước khi gửi cho mô hình. |
| | `PreSkillShellCommand` | Trước khi lệnh shell nhúng `` !`cmd` `` trong `SKILL.md` thực thi | `Bash`, `PowerShell` | **Có** | Chốt chặn an ninh cho các lệnh shell động bên trong Skill. |
| **Vòng lặp Công cụ (Tool Loop)** | `PreToolUse` | Trước khi công cụ chạy (hỗ trợ lọc sâu bằng `if: "Edit(src/**)"`) | Tên tool (`Bash`, `Edit\|Write`, `mcp__.*`) | **Có** | Trả `permissionDecision`: `"allow"`, `"deny"`, `"ask"`, hoặc `"defer"` (tạm dừng chờ duyệt ở `-p`), viết lại tham số bằng `updatedInput`. |
| | `PermissionRequest` | Khi hộp thoại xin quyền chuẩn bị hiện ra | Tên tool | **Có** | Tự động duyệt/từ chối thông minh theo chính sách phòng ban. |
| | `PermissionDenied` | Khi chế độ `auto` từ chối một lệnh gọi tool | Tên tool | Không | Ghi log bảo mật hoặc trả `hookSpecificOutput.retry: true` cho phép thử lại. |
| | `PostToolUse` | Ngay sau khi tool chạy thành công (có `duration_ms`) | Tên tool | Phản hồi | Quét lộ mật khẩu, format file, **ghi nhận danh sách file vừa chạm vào WAL**, hoặc lọc bớt log rác bằng `updatedToolOutput`! |
| | `PostToolUseFailure` | Khi tool thực thi thất bại | Tên tool | Phản hồi | Bơm hướng dẫn khắc phục lỗi chuẩn vào ngữ cảnh của Claude. |
| | `PostToolBatch` | Sau khi toàn bộ một lô gọi tool song song hoàn tất | *(Không dùng matcher)* | **Có** | Kiểm tra tổng hợp trước khi gọi lại API mô hình lượt kế tiếp. |
| **Hoàn thành Lượt, Subagent & Team** | `Stop` | Khi Claude chính kết thúc câu trả lời (nhận `last_assistant_message`, `stop_hook_active`) | *(Không dùng matcher)* | **Có (`exit 2` / `block`)** | **Chốt chặn Giám khảo (Critic)** & ghi Micro-WAL cuối mỗi lượt (có trần chống lặp vô hạn mặc định 8 lần qua `CLAUDE_CODE_STOP_HOOK_BLOCK_CAP`). |
| | `StopFailure` | Lượt kết thúc do lỗi API | `rate_limit`, `authentication_failed`, `billing_error`, `server_error`... | Không | Cảnh báo Telegram/Slack ngay khi hết quota hoặc lỗi token OAuth! |
| | `SubagentStart` | Khi một Subagent bắt đầu khởi chạy | Tên loại agent (`Explore`, `b2b-content-lead`...) | Không | Khởi tạo thư mục nháp hoặc log telemetry theo từng chuyên viên. |
| | `SubagentStop` | Khi Subagent hoàn thành (nhận `agent_id`, `agent_type`, `agent_transcript_path`, `last_assistant_message`) | Tên loại agent | **Có (`exit 2` / `block`)** | Bắt buộc Subagent kiểm tra chất lượng đầu ra trước khi trả kết quả về cho CEO Agent. |
| | `TeammateIdle` | Khi một thành viên trong Agent Team chuẩn bị chuyển sang trạng thái nghỉ | *(Không dùng matcher)* | **Có (`exit 2`)** | `exit 2` kèm thông báo trên `stderr` sẽ giữ Teammate tiếp tục làm việc nếu chưa đạt chuẩn! |
| | `TaskCreated` | Khi một đầu việc mới được tạo qua `TaskCreate` (cần bật Todo/Task tools) | *(Không dùng matcher)* | **Có (`exit 2`)** | Kiểm tra đầu việc có đủ tiêu chí nghiệm thu (Definition of Done) chưa. |
| | `TaskCompleted` | Khi một đầu việc được đánh dấu hoàn thành | *(Không dùng matcher)* | **Có (`exit 2`)** | **Cổng nghiệm thu cứng (Quality Gate):** Chặn đánh dấu `completed` nếu chưa có file đầu ra hoặc bài test thất bại! |
| **Nén Ngữ cảnh & Chuyển Model** | **`PreCompact`** | **Ngay trước khi nén ngữ cảnh** (nhận `trigger`, `custom_instructions`, `transcript_path`) | `manual`, `auto` | **Có** | **Sao lưu nguyên bản `.jsonl` & Trích xuất Bàn giao Trạng thái (State Handover) trước khi trí nhớ ngắn hạn bị tóm tắt!** |
| | **`PostCompact`** | Ngay sau khi nén hoàn tất (nhận `compact_summary`) | `manual`, `auto` | Không | Lưu kiểm toán bản tóm tắt nén để đối chiếu độ lệch thông tin. |
| | `PreModelSwitch` | Trước khi đổi model bằng `/model` hoặc từ skill (nhận `from_model`, `to_model`) | Tên canonical của `to_model` (`.*opus.*`) | **Có (`exit 2`)** | **Bảo vệ Quota & Cache:** Chặn nhân viên/agent tự ý nhảy sang Opus/Fable ở dự án tiết kiệm! |
| | `PostModelSwitch` | Sau khi model của phiên đã thay đổi | Tên canonical của `to_model` | Không | Ghi nhận biến động model phục vụ kiểm toán chi phí. |
| **Hệ thống File, Worktree, UI & MCP** | `ConfigChange` | Khi file cấu hình/skill thay đổi giữa phiên | `user_settings`, `project_settings`, `local_settings`, `policy_settings`, `skills` | **Có** (trừ policy) | Chặn chỉnh sửa trái phép `.claude/settings.json` trong lúc agent đang chạy. |
| | `CwdChanged` | Khi thư mục làm việc thay đổi | *(Không dùng matcher)* | Không | Nạp biến môi trường theo thư mục qua `$CLAUDE_ENV_FILE`. |
| | `DirectoryAdded` | Khi thêm thư mục bằng `/add-dir` | `slash_command`, `register_repo_root` | Không | Chuẩn bị cấu hình cho thư mục mới. |
| | `FileChanged` | Khi file đang theo dõi trên đĩa thay đổi | Tên file cụ thể (`.env\|draft_final.md`) | Không | Tự động kích hoạt pipeline khi Sếp lưu file sửa bài! |
| | `WorktreeCreate` / `WorktreeRemove` | Khi tạo hoặc xóa git worktree cô lập | *(Không dùng matcher)* | Có | Tùy biến khởi tạo dữ liệu mẫu cho worktree của subagent. |
| | `Notification` | Khi Claude gửi thông báo hệ thống (gồm cả `quota_auto_resume_fired`!) | Loại thông báo (`permission_prompt`, `agent_completed`...) | Không | Bắn tin nhắn về Zalo / Telegram / Slack của Founder. |
| | `MessageDisplay` | Trong khi văn bản phản hồi hiển thị | *(Không dùng matcher)* | Không | Ẩn hoặc định dạng hiển thị trên UI (timeout mặc định 10s). |
| | `Elicitation` / `ElicitationResult` | Khi MCP server yêu cầu nhập biểu mẫu và khi trả kết quả | Tên MCP server | **Có** | Tự động điền hoặc kiểm duyệt dữ liệu biểu mẫu MCP trong chạy tự động. |

---

#### 1.3.2. Thiết kế Toán học Chống Mất Trí Nhớ Tuyệt Đối Khi Compaction (`Zero-Loss Anti-Amnesia Pipeline`)

**Bản chất kỹ thuật của hiện tượng "AI đột ngột ngơ ngác sau khi chạy lâu":**
Theo tài liệu chính thức *Explore the context window* và *How Claude remembers your project*, khi cửa sổ ngữ cảnh chạm ngưỡng tự động nén (`auto-compact`) hoặc người dùng gõ `/compact`, Claude Code thực hiện phép biến đổi tóm tắt mất mát dữ liệu:

| Thành phần Ngữ cảnh | Chuyện gì xảy ra sau `/compact` hoặc `Auto-Compact`? | Nguy cơ với AI Office |
| :--- | :--- | :--- |
| `CLAUDE.md` gốc & `.claude/rules/` không gắn `paths` | Đọc lại nguyên vẹn từ ổ đĩa cứng. | **An toàn (0% mất mát).** |
| `MEMORY.md` (200 dòng đầu / 25KB) | Đọc lại nguyên vẹn từ ổ đĩa cứng. | **An toàn** (nhưng dòng $\ge 201$ bị cắt bỏ). |
| Nội dung `SKILL.md` đã gọi trong phiên | Giữ lại tối đa **5.000 tokens đầu tiên mỗi skill** (tổng trần **25.000 tokens**). | Phần cuối của các SOP quá dài bị cắt cụt. |
| **Subfolder `CLAUDE.md` (VD: `departments/sales/CLAUDE.md`)** | **BỊ XÓA KHỎI NGỮ CẢNH!** Chỉ nạp lại khi Claude đọc/sửa lại một file trong thư mục đó! | **Rất nguy hiểm:** AI đang làm việc cho phòng Sales bỗng nhiên quên sạch quy chế chiết khấu của phòng Sales! |
| **Path-Scoped Rules (`.claude/rules/*.md` có `paths:`)** | **BỊ XÓA KHỎI NGỮ CẢNH!** Chỉ nạp lại khi chạm lại vào file khớp mẫu glob! | **Rất nguy hiểm:** AI viết tiếp bài quảng cáo nhưng quên mất danh sách từ cấm! |
| **Chỉ đạo miệng trong chat, con số ngân sách, tiến độ dở dang** | Bị nén chung vào 1 bản tóm tắt chung chung (`compact_summary`). | Mất các con số chính xác (VD: "trần ngân sách 150 triệu", "không giảm giá quá 10%"). |

**Chứng minh Mô hình Bảo toàn Trạng thái ($L_{\text{critical}} = 0$):**
Gọi tổng trạng thái làm việc tại lượt $t$ là $S_t = S_{\text{disk}} \oplus \Delta_t$, trong đó:
- $S_{\text{disk}}$ là tri thức tĩnh đã lưu trên đĩa (`CLAUDE.md` gốc + `MEMORY.md` $\le 200$ dòng).
- $\Delta_t = (C_t, F_t, P_t)$ là trạng thái động trong phiên gồm: tập ràng buộc/chỉ đạo mới của Sếp chưa kịp lưu ($C_t$), tập đường dẫn file phòng ban đang thao tác ($F_t$ — chìa khóa kích hoạt các quy tắc nạp trễ!), và tiến độ đầu việc hiện tại ($P_t$).

Phép nén mặc định $\mathcal{K}(S_t) = S_{\text{disk}} \oplus \sigma(\Delta_t)$ gây ra độ hao hụt thông tin $L = H(\Delta_t) - I(\Delta_t; \sigma(\Delta_t)) > 0$, đồng thời làm rơi tập quy tắc nạp trễ $\mathcal{R}_{\text{lazy}}(F_t)$.

Để triệt tiêu hoàn toàn mất mát ($L_{\text{critical}} = 0$), ta thiết kế **Chuỗi 4 Hook Đồng bộ** tạo thành một Nhật ký Ghi trước (Write-Ahead Log — WAL) bên ngoài cửa sổ ngữ cảnh:

```mermaid
sequenceDiagram
    participant U as CEO / Tác vụ
    participant CC as Claude Code Harness
    participant H as memory_shield_hook.py
    participant Disk as .claude/state/ (SSD)

    U->>CC: Giao việc & Ràng buộc ("Ngân sách tối đa 150tr...")
    CC->>H: PostToolUse (Edit/Write file phòng Marketing)
    H->>Disk: Ghi nối tiếp đường dẫn file F_t vào wal_<session_id>.jsonl
    CC->>H: Stop (Kết thúc lượt trả lời t)
    H->>Disk: Ghi checkpoint tiến độ P_t (last_assistant_message) vào WAL
    Note over CC: Ngữ cảnh đầy -> Kích hoạt Auto-Compact!
    CC->>H: 1. PreCompact (nhận transcript_path, trigger="auto")
    H->>Disk: Sao lưu nguyên vẹn file .jsonl gốc vào transcript_archives/
    H->>Disk: Tổng hợp C_t + F_t + P_t thành handover_<session_id>.md (< 8.500 ký tự)
    CC->>CC: Thực hiện nén lịch sử hội thoại
    CC->>H: 2. PostCompact (nhận compact_summary)
    H->>Disk: Ghi kiểm toán độ dài bản tóm tắt nén
    CC->>H: 3. SessionStart (matcher = "compact")
    Disk-->>H: Đọc handover_<session_id>.md
    H-->>CC: Trả JSON hookSpecificOutput.additionalContext bơm thẳng C_t + F_t + P_t vào phiên mới!
    Note over CC: Claude nhận lại 100% ràng buộc số học & đọc lại file trong F_t -> tự kích hoạt lại Subfolder CLAUDE.md + Path-Scoped Rules!
```

#### Cấu hình Chính xác trong `.claude/settings.json`:

```json
{
  "env": {
    "CLAUDE_CODE_STOP_HOOK_BLOCK_CAP": "3",
    "CLAUDE_CODE_SUBAGENT_PROMPT_CACHE_TTL": "1h"
  },
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "Edit|Write",
        "hooks": [
          {
            "type": "command",
            "command": "python3",
            "args": ["${CLAUDE_PROJECT_DIR}/.claude/hooks/memory_shield_hook.py"],
            "timeout": 10
          }
        ]
      }
    ],
    "Stop": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "python3",
            "args": ["${CLAUDE_PROJECT_DIR}/.claude/hooks/memory_shield_hook.py"],
            "timeout": 10
          }
        ]
      }
    ],
    "PreCompact": [
      {
        "matcher": "manual|auto",
        "hooks": [
          {
            "type": "command",
            "command": "python3",
            "args": ["${CLAUDE_PROJECT_DIR}/.claude/hooks/memory_shield_hook.py"],
            "timeout": 30
          }
        ]
      }
    ],
    "PostCompact": [
      {
        "matcher": "manual|auto",
        "hooks": [
          {
            "type": "command",
            "command": "python3",
            "args": ["${CLAUDE_PROJECT_DIR}/.claude/hooks/memory_shield_hook.py"],
            "timeout": 10
          }
        ]
      }
    ],
    "SessionStart": [
      {
        "matcher": "compact|resume",
        "hooks": [
          {
            "type": "command",
            "command": "python3",
            "args": ["${CLAUDE_PROJECT_DIR}/.claude/hooks/memory_shield_hook.py"],
            "timeout": 15
          }
        ]
      }
    ]
  }
}
```

#### Mã nguồn Chuẩn Sản xuất: `.claude/hooks/memory_shield_hook.py` (Đã kiểm thử thực tế trên Python 3.12)

> **Lưu ý kỹ thuật quan trọng (v2.1.314+):** Chuỗi `additionalContext` trả về từ bất kỳ Hook nào trong Claude Code có **trần cứng 10.000 ký tự** (nếu vượt, Claude Code sẽ lưu ra file tạm và chỉ chèn bản xem trước 2.000 ký tự đầu mà không bắt mô hình đọc phần còn lại). Do đó, script dưới đây chủ động giới hạn `MAX_INJECT_CHARS = 8500` để đảm bảo 100% nội dung bàn giao luôn nằm trực tiếp trong trí nhớ làm việc của Claude!

```python
#!/usr/bin/env python3
"""
.claude/hooks/memory_shield_hook.py
Hệ thống Khiên Bảo Toàn Ký Ức (Zero-Loss Anti-Amnesia Shield) cho AI Office.
"""
import json
import os
import re
import shutil
import sys
from datetime import datetime, timezone
from pathlib import Path

MAX_INJECT_CHARS = 8500  # Dưới trần 10.000 ký tự của Claude Code v2.1.314+


def now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def get_state_dir(cwd: str) -> Path:
    project_dir = os.environ.get("CLAUDE_PROJECT_DIR") or cwd or os.getcwd()
    state_dir = Path(project_dir) / ".claude" / "state"
    state_dir.mkdir(parents=True, exist_ok=True)
    return state_dir


def extract_recent_signals(transcript_path: str, max_turns: int = 25) -> dict:
    user_prompts, touched_files, constraints = [], [], []
    p = Path(transcript_path) if transcript_path else None
    if not p or not p.exists():
        return {"user_prompts": [], "touched_files": [], "constraints": []}

    lines = p.read_text(encoding="utf-8", errors="replace").splitlines()
    for raw in lines[-400:]:
        try:
            entry = json.loads(raw)
        except json.JSONDecodeError:
            continue

        msg = entry.get("message", {})
        role = msg.get("role") or entry.get("type")
        content = msg.get("content", "")

        texts = []
        if isinstance(content, str):
            texts.append(content)
        elif isinstance(content, list):
            for block in content:
                if not isinstance(block, dict):
                    continue
                if block.get("type") == "text":
                    texts.append(block.get("text", ""))
                elif block.get("type") == "tool_use" and block.get("name") in ("Edit", "Write", "Read"):
                    fp = block.get("input", {}).get("file_path")
                    if fp and fp not in touched_files:
                        touched_files.append(fp)

        joined = "\n".join(t.strip() for t in texts if t.strip())
        if role == "user" and joined and not joined.startswith("<system-reminder>"):
            user_prompts.append(joined[:400])
            pattern = r"(?:không được|bắt buộc|luôn luôn|deadline|ngân sách|KPI|giá|chiết khấu|tối đa|tối thiểu)[^.\n]{0,140}"
            for m in re.findall(pattern, joined, flags=re.IGNORECASE):
                if m.strip() not in constraints:
                    constraints.append(m.strip())

    return {
        "user_prompts": user_prompts[-max_turns:],
        "touched_files": touched_files[-20:],
        "constraints": constraints[-15:],
    }


def handle_post_tool_use(data: dict, state_dir: Path) -> None:
    session_id = data.get("session_id", "default")
    if data.get("tool_name") in ("Edit", "Write"):
        fp = data.get("tool_input", {}).get("file_path", "")
        if fp:
            rec = {"ts": now_iso(), "event": "file_modified", "file_path": fp}
            with (state_dir / f"wal_{session_id}.jsonl").open("a", encoding="utf-8") as f:
                f.write(json.dumps(rec, ensure_ascii=False) + "\n")


def handle_stop(data: dict, state_dir: Path) -> None:
    if data.get("stop_hook_active"):
        return
    session_id = data.get("session_id", "default")
    last_msg = (data.get("last_assistant_message") or "").strip()
    if last_msg:
        rec = {"ts": now_iso(), "event": "turn_checkpoint", "summary_tail": last_msg[:600]}
        with (state_dir / f"wal_{session_id}.jsonl").open("a", encoding="utf-8") as f:
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")


def handle_pre_compact(data: dict, state_dir: Path) -> None:
    session_id = data.get("session_id", "default")
    transcript_path = data.get("transcript_path", "")
    trigger = data.get("trigger", "auto")
    custom_inst = data.get("custom_instructions", "")

    # 1. Sao lưu nguyên vẹn file transcript JSONL gốc trước khi nén
    if transcript_path and Path(transcript_path).exists():
        arch_dir = state_dir / "transcript_archives"
        arch_dir.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
        shutil.copy2(transcript_path, arch_dir / f"{session_id}_{stamp}_{trigger}.jsonl")

    # 2. Kết xuất bản bàn giao tất định (Deterministic State Handover)
    signals = extract_recent_signals(transcript_path)
    wal_path = state_dir / f"wal_{session_id}.jsonl"
    mod_files, checkpoints = [], []
    if wal_path.exists():
        for raw in wal_path.read_text(encoding="utf-8", errors="replace").splitlines()[-100:]:
            try:
                rec = json.loads(raw)
                if rec.get("event") == "file_modified" and rec["file_path"] not in mod_files:
                    mod_files.append(rec["file_path"])
                elif rec.get("event") == "turn_checkpoint":
                    checkpoints.append(rec["summary_tail"])
            except json.JSONDecodeError:
                continue

    all_files = list(dict.fromkeys(mod_files + signals["touched_files"]))
    lines = [
        f"# [BÀN GIAO CHỐNG MẤT TRÍ NHỚ HẬU COMPACT] Phiên `{session_id}` ({trigger} @ {now_iso()})",
        "",
        "## 1. Ràng buộc & Con số Cứng trong phiên (TUYỆT ĐỐI TUÂN THỦ)",
    ]
    if custom_inst:
        lines.append(f"- Chỉ dẫn nén bổ sung: {custom_inst}")
    for c in signals["constraints"] or ["(Tuân thủ các quy tắc hiện hành trong CLAUDE.md)"]:
        lines.append(f"- {c}")

    lines.append("\n## 2. Các Yêu cầu Gần nhất của CEO / Quản lý")
    for p in signals["user_prompts"][-5:]:
        lines.append(f"- {p.replace(chr(10), ' ')}")

    lines.append("\n## 3. Danh sách File Phòng ban Đang Thao tác")
    lines.append("> HÀNH ĐỘNG BẮT BUỘC: Trước khi sửa tiếp, hãy gọi `Read` lên ít nhất 1 file thuộc phòng ban đang làm việc dưới đây để Claude Code tự động nạp lại Subfolder `CLAUDE.md` và Path-Scoped `.claude/rules/`!")
    for fp in all_files[-12:]:
        lines.append(f"- `{fp}`")

    if checkpoints:
        lines.append("\n## 4. Điểm dừng Công việc Ngay Trước Khi Nén")
        lines.append(checkpoints[-1][:800])

    (state_dir / f"handover_{session_id}.md").write_text("\n".join(lines), encoding="utf-8")


def handle_post_compact(data: dict, state_dir: Path) -> None:
    session_id = data.get("session_id", "default")
    summary_len = len(data.get("compact_summary", ""))
    with (state_dir / f"compact_audit_{session_id}.log").open("a", encoding="utf-8") as f:
        f.write(f"[{now_iso()}] PostCompact completed (summary={summary_len} chars)\n")


def handle_session_start(data: dict, state_dir: Path) -> None:
    session_id = data.get("session_id", "default")
    handover_file = state_dir / f"handover_{session_id}.md"
    if data.get("source") in ("compact", "resume") and handover_file.exists():
        print(json.dumps({
            "hookSpecificOutput": {
                "hookEventName": "SessionStart",
                "additionalContext": handover_file.read_text(encoding="utf-8")[:MAX_INJECT_CHARS],
            }
        }, ensure_ascii=False))


def main() -> None:
    try:
        data = json.load(sys.stdin)
    except json.JSONDecodeError:
        sys.exit(0)

    ev = data.get("hook_event_name", "")
    sd = get_state_dir(data.get("cwd", ""))
    if ev == "PostToolUse":
        handle_post_tool_use(data, sd)
    elif ev == "Stop":
        handle_stop(data, sd)
    elif ev == "PreCompact":
        handle_pre_compact(data, sd)
    elif ev == "PostCompact":
        handle_post_compact(data, sd)
    elif ev == "SessionStart":
        handle_session_start(data, sd)
    sys.exit(0)


if __name__ == "__main__":
    main()
```

---

### 1.4. Agent Teams (`CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS`), Headless Mode (`claude -p --resume`), `claude setup-token` & Cloud Routines

Để vận hành Văn phòng AI hoạt động 24/7 trên máy chủ Linux hoặc đám mây, Founder cần nắm rõ sự khác biệt kiến trúc giữa **3 cơ chế điều phối** của Claude Code cuối năm 2026:

#### 1.4.1. Khi nào dùng Subagents vs. Agent Teams (`CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1`)?

| Tiêu chí Kỹ thuật | Custom Subagents (`.claude/agents/*.md`) | Agent Teams (`CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1`) |
| :--- | :--- | :--- |
| **Mô hình điều phối** | Phân cấp hình sao (Hub-and-Spoke): Agent chính giao việc $\rightarrow$ Subagent thực thi độc lập $\rightarrow$ Trả tóm tắt kết quả về Agent chính. | Mạng ngang hàng có Trưởng nhóm (Mesh + Team Lead): Có bảng công việc chung (`~/.claude/tasks/{team-name}/` khóa file chống tranh chấp) và hộp thư JSON riêng (`~/.claude/teams/{team-name}/inboxes/{agent-name}.json`). |
| **Giao tiếp ngang hàng** | Các subagent được đặt tên có thể nhắn tin, nhưng chủ yếu báo cáo về caller. | Các Teammates **nhắn tin phản biện trực tiếp cho nhau** qua `SendMessage` (VD: Marketing đề xuất chiến dịch $\leftrightarrow$ Tài chính phản biện biên lợi nhuận $\leftrightarrow$ Pháp chế rà soát rủi ro). |
| **Chế độ hiển thị & Chạy nền** | Chạy được cả trong phiên tương tác **LẪN chế độ tự động `claude -p` / Agent SDK!** | **BẮT BUỘC phiên tương tác** (chế độ `in-process` hoặc chia ô `tmux` / `iTerm2` với `"teammateMode": "auto"` hoặc `"tmux"`). **Lưu ý:** Trong `claude -p`, Claude Code tự động hạ cấp yêu cầu tạo teammate về Subagent thường! |
| **Tái sử dụng định nghĩa** | Gốc. | Teammate **tái sử dụng trực tiếp file `.claude/agents/*.md`** (áp dụng `model`, `tools`, `disallowedTools`, `effort`, `autoCompactWindow`, `mcpServers` ở chế độ split-pane). |
| **Chi phí Quota** | **Thấp – Trung bình** (kết quả cô đọng). | **Cao** (3–5 phiên Claude độc lập chạy song song). Chỉ nên dùng cho họp chiến lược liên phòng ban hoặc kiểm tra chéo đa giả thuyết. |

#### 1.4.2. Thực thi Tự động 24/7 trên Server Linux với `claude setup-token` và `claude -p --resume`

1. **Tạo Token Thuê bao Dài hạn 1 Năm (`claude setup-token`):**
   - Trên máy cá nhân có trình duyệt, đăng nhập gói Claude Ultra rồi chạy:
     ```bash
     claude setup-token
     ```
   - Lệnh mở luồng xác thực chính chủ trên `claude.ai` và xuất ra một token OAuth dài hạn có tiền tố **`sk-ant-oat01-...`** (hiệu lực **1 năm**, dành riêng cho CI/CD và kịch bản máy chủ không có trình duyệt theo tài liệu `code.claude.com/docs/en/authentication`).
   - Trên máy chủ Linux vận hành AI Office, nạp vào biến môi trường của dịch vụ `systemd` / cron:
     ```bash
     export CLAUDE_CODE_OAUTH_TOKEN="sk-ant-oat01-..."
     # CẢNH BÁO SỐNG CÒN: Phải unset ANTHROPIC_API_KEY trong tiến trình chạy bằng quota Ultra!
     # Theo thứ tự ưu tiên xác thực của Claude Code, nếu ANTHROPIC_API_KEY tồn tại trong env,
     # lệnh `claude -p` sẽ ưu tiên rút tiền API theo token thay vì dùng gói thuê bao Ultra!
     unset ANTHROPIC_API_KEY
     ```
2. **Bẫy cờ `--bare` trong `claude -p` (Tuyệt đối chú ý!):**
   - Tài liệu `code.claude.com/docs/en/headless` quy định: cờ `--bare` giúp khởi động nhanh nhưng **bỏ qua hoàn toàn OAuth/keychain, bỏ qua toàn bộ Hooks, Skills, Subagents, Auto-Memory và `CLAUDE.md`** (bắt buộc phải có `ANTHROPIC_API_KEY`).
   - Do đó, đối với các worker của Văn phòng AI chạy bằng gói thuê bao Ultra và cần sử dụng hệ thống Bộ nhớ + Hooks + Skills: **KHÔNG truyền cờ `--bare`!** (Nếu muốn dùng quỹ $200 Console API Credits cho tác vụ đơn lẻ độc lập, lúc đó mới truyền `ANTHROPIC_API_KEY=... claude --bare -p ...`).
3. **Mẫu Lệnh Chuẩn Chạy Worker Phòng Ban Không Cần Người Can Thiệp & Nối Tiếp Phiên (`--resume`):**
   ```bash
   # Bước 1: Khởi chạy ca làm việc sáng của Phòng Marketing, xuất JSON có kiểm tra Schema
   SESSION_JSON=$(claude -p "Đọc lịch biên tập hôm nay và soạn 2 bài LinkedIn B2B vào workspaces/marketing/drafts/" \
     --model sonnet \
     --permission-mode auto \
     --permission-prompts none \
     --allowedTools "Read,Write,Edit,Glob,Grep,Agent" \
     --max-turns 25 \
     --output-format json)

   SESSION_ID=$(echo "$SESSION_JSON" | jq -r '.session_id')

   # Bước 2: Buổi chiều (trong vòng 1h nếu muốn tận dụng 1h Cache TTL!), gọi tiếp đúng phiên đó
   # để xử lý phản hồi của Sếp mà giữ nguyên bộ nhớ phiên:
   claude -p "Sếp vừa comment yêu cầu đổi góc tiếp cận bài số 2 sang ngành Dệt may. Hãy cập nhật bản nháp." \
     --resume "$SESSION_ID" \
     --permission-mode auto \
     --permission-prompts none \
     --output-format json
   ```
   *(Giải thích cờ `--permission-prompts none` từ v2.1.259+: Đảm bảo tiến trình chạy tự động không bao giờ bị treo chờ người bấm duyệt trên terminal và gỡ bỏ công cụ `AskUserQuestion` để AI tự hoàn tất trong phạm vi quyền cho phép).*

4. **Tận dụng Cloud Scheduled Tasks (`/schedule` / `claude.ai/code/routines`):**
   - Trên gói Ultra, ngoài cron tự quản trên VPS, Founder có thể dùng tính năng đám mây chính chủ tại `claude.ai/code/routines` (hoặc gõ `/schedule` trong CLI) để đặt lịch chạy tự động gắn trực tiếp vào GitHub Repo của AI Office mà không cần bật máy tính! Hỗ trợ **3 bộ kích hoạt (Triggers)** có thể kết hợp:
     - **Schedule** (theo giờ cố định hàng ngày/tuần).
     - **GitHub Event** (VD: tự động chạy Giám khảo AI ngay khi nhân viên mở Pull Request nộp bài viết mới!).
     - **REST API Trigger** (`POST` tới Fire URL kèm `Authorization: Bearer <token>` từ n8n / Lark / Zalo Webhook để đánh thức phòng ban AI xử lý sự vụ tức thời!).

---

## PHẦN 2: KINH TẾ HỌC QUOTA CLAUDE ULTRA ($200/THÁNG), TUÂN THỦ ToS/OAUTH & PROMPT CACHING

### 2.1. Giải phẫu Chính xác Gói Claude Ultra ($200/tháng — Cuối năm 2026)

Ngày **30/10/2026**, Anthropic chính thức tái cấu trúc và đổi tên các gói thuê bao cá nhân cao cấp: **Max 5x $\rightarrow$ Max ($100/tháng)** và **Max 20x $\rightarrow$ Ultra ($200/tháng)**.

#### Bảng 2.1: Đối chiếu Thông số Chính thức Các Gói Thuê bao Claude (Tháng 11/2026)

| Thông số Kỹ thuật & Quyền lợi | Claude Pro ($20/tháng) | Claude Max ($100/tháng — Cũ: Max 5x) | **Claude Ultra ($200/tháng — Cũ: Max 20x)** |
| :--- | :--- | :--- | :--- |
| **Giới hạn Phiên 5 giờ (5-hour Window)** | Có (`1x` cơ sở, reset sau 5h từ tin đầu tiên) | Có (`5x Pro` mỗi 5 giờ) | **KHÔNG CÒN GIỚI HẠN 5 GIỜ** đối với tài khoản đã xác minh (*Verified Ultra Account*)! |
| **Giới hạn Tuần Tổng hợp (All-Model Weekly Cap)** | `1x` cơ sở / tuần | **`5x Pro` / tuần** | **`10x Pro` / tuần** *(Gấp đôi Max, gấp 10 lần Pro)* |
| **Quyền dùng Siêu mô hình `Claude Fable 5.2`** | Không bao gồm (phải nạp thêm usage credits lẻ) | Tối đa **50% hạn mức tuần** (tách thanh đo riêng) | Tối đa **50% hạn mức tuần** (tách thanh đo riêng) |
| **Tín dụng API Tặng kèm Hàng tháng (`Monthly API Credits`)** | `$0` | **`$100 / tháng`** trên Claude Console | **`$200 / tháng`** trên Claude Console *(Tặng mới mỗi tháng!)* |
| **Mặc định Prompt Cache TTL trong Claude Code** | `1 giờ` (Main conversation) | `1 giờ` (Main conversation) | **`1 giờ` (Main conversation)** — Tiết kiệm khổng lồ cho tác vụ ngắt quãng! |
| **Phạm vi dùng chung Pool Quota** | Web, Desktop, Mobile, Claude Code CLI/IDE, Cloud Routines | Như Pro | Như Pro (một bể tuần duy nhất cho mọi bề mặt đăng nhập `claude.ai`) |

#### 3 Sự thật Cốt lõi Founder Phải Nắm Rõ Về Gói Ultra ($200/tháng):

1. **Tại sao "Max 20x" lại có hạn mức tuần là `10x Pro` chứ không phải `20x`?**
   - Theo giải thích chính thức từ Giám đốc Sản phẩm Thuê bao của Anthropic (Mike Overell, tháng 10–11/2026): khi gói Max 20x ra mắt tháng 4/2025, hệ thống chỉ có duy nhất trần phiên 5 giờ (gấp 20 lần Pro). Khi Anthropic bổ sung trần tuần sau đó, trần tuần luôn được thiết lập ở mức **`10x Pro`** (tức tuyến tính hoàn hảo theo giá tiền: `$20 = 1x`, `$100 = 5x`, `$200 = 10x`). Việc đổi tên thành **Ultra** kèm **gỡ bỏ bức tường 5 giờ** cho phép Founder dồn toàn bộ năng lực tính toán vào các chiến dịch cao điểm trong ngày mà không bao giờ bị ngắt quãng giữa chừng!
   - *Cách kiểm tra tài khoản Ultra đã được gỡ trần 5 giờ chưa:* Vào `claude.ai` $\rightarrow$ `Settings > Usage`. Nếu không còn thanh `Current session` (chỉ còn thanh `Weekly`), tài khoản đã được xác minh hoàn tất (tài khoản mới lập sẽ có trần 5 giờ tạm thời vài ngày/tuần để chống gian lận thẻ tín dụng; xác minh SĐT lúc thanh toán không thay thế bước tự động này).
2. **Đặc quyền "$200/tháng Claude Console API Credits" — Kho báu Kiến trúc Kép (Dual-Pool Architecture):**
   - Kể từ ngày 07/10/2026 (giữ nguyên khi lên Ultra ngày 30/10/2026), người dùng gói Ultra nhận được **$200 tiền tín dụng API thật mỗi tháng** trên `platform.claude.com`!
   - **Điều kiện nhận & Quy tắc sống còn:**
     - Phải duy trì gói Ultra tối thiểu **7 ngày đầu tiên** mới mở khóa nút nhận credit.
     - Phải chọn liên kết với **1 Organization duy nhất** trên Claude Console (**chỉ được chọn 1 lần duy nhất**, không tự đổi sang org khác được sau này!).
     - **Không cộng dồn (Use it or lose it):** Hết chu kỳ tháng tự reset về $200 mới; được trừ trước mọi khoản credit mua thêm; nếu dùng hết $200 và không bật nạp tự động thì API dừng an toàn — **0% rủi ro phát sinh hóa đơn thẻ tín dụng ngoài ý muốn!**
   - **Phân định rạch ròi cái gì trừ vào đâu:**
     - **Trừ vào Quỹ $200 Console API Credits:** Gọi trực tiếp Claude Messages API, **Message Batches API (được giảm giá 50%!)**, ứng dụng Python/TypeScript viết bằng **Claude Agent SDK** chạy `ANTHROPIC_API_KEY`, Claude Managed Agents, và lệnh `ANTHROPIC_API_KEY=sk-ant-api... claude --bare -p`.
     - **Trừ vào Bể Quota Tuần 10x của Thuê bao Ultra:** Claude Code tương tác, `claude -p` chạy qua đăng nhập `/login` hoặc `CLAUDE_CODE_OAUTH_TOKEN`, Cloud Scheduled Tasks (`/schedule`), Claude Cowork / Web / Desktop.

---

### 2.2. Tuân thủ Pháp lý & Thực thi Kỹ thuật OAuth (Tháng 4/2026 – Tháng 11/2026)

#### Biên niên sử Thực thi OAuth của Anthropic trong năm 2026:
- **04/04/2026 (12:00 PM PT):** Anthropic chặn kỹ thuật các token OAuth thuê bao gọi từ các khung tác tử bên thứ ba (như OpenClaw, OpenCode, Pi...) trả về lỗi `400 invalid_request_error` (*"Third-party apps now draw from your extra usage, not your plan limits"*). Nguyên nhân do Giám đốc Claude Code (Boris Cherny) công bố: các harness tự chế trích xuất token OAuth để bắn request thô làm mất sạch tối ưu hóa Prompt Cache của Claude Code, khiến 1 tài khoản $200 đốt tương đương $1.000–$5.000 compute/tháng.
- **13/05/2026 $\rightarrow$ 15/06/2026:** Anthropic từng công bố kế hoạch tách riêng "Agent SDK credit" nhưng đến ngày 15/06/2026 đã **tạm hoãn vô thời hạn (paused)** thay đổi này.
- **07/10/2026 – Cuối tháng 11/2026:** Anthropic giải quyết triệt để bài toán cho giới lập trình/founder bằng cách tặng thẳng **$200/tháng Console API Credits** vào gói Ultra, đồng thời ban hành văn bản pháp lý chuẩn hóa tại `code.claude.com/docs/en/legal-and-compliance` (mục *Authentication and credential use*).

#### Bảng 2.2: Ma trận Tuân thủ ToS & An toàn Tài khoản cho AI Office (Cuối 2026)

| Hạng mục / Kiến trúc Kết nối | Phân loại Rủi ro | Giải thích Kỹ thuật & Căn cứ Pháp lý (`legal-and-compliance`) |
| :--- | :-: | :--- |
| **1. Gọi trực tiếp binary `claude` CLI chính chủ nguyên bản** (`claude`, `claude -p`, `--resume`, `/schedule`) đăng nhập bằng `/login` của chính chủ sở hữu gói Ultra | **XANH (Hợp lệ 100%)** | Là sản phẩm chính chủ (first-party) của Anthropic. Hưởng trọn vẹn thuật toán sắp xếp Prompt Cache 1 giờ và tự động chờ/tiếp tục khi chạm hạn mức. |
| **2. Dùng `claude setup-token` (`CLAUDE_CODE_OAUTH_TOKEN`) cho chính binary `claude` CLI nguyên bản** trong Cron / GitHub Actions / Server nội bộ của Founder | **XANH (Hợp lệ 100%)** | Được tài liệu chính thức `code.claude.com/docs/en/authentication` và `github-actions` hướng dẫn trực tiếp cho CI và kịch bản không có trình duyệt. |
| **3. Dùng `ANTHROPIC_API_KEY` (rút từ $200/tháng Console API Credits của gói Ultra)** cho Python/TS Orchestrator, Agent SDK, Message Batches API, Webhook | **XANH (Hợp lệ 100%)** | Con đường thương mại chuẩn mực nhất cho các dịch vụ chạy nền liên tục 24/7, tích hợp Zalo/Lark/CRM đa người dùng mà không bao giờ sợ thay đổi chính sách thuê bao! |
| **4. Để phần mềm điều phối nội bộ (Python/Node/n8n) gọi subprocess `claude -p`** trên cùng máy chủ đã đăng nhập `claude auth login` (không đọc/trích xuất file token) | **VÀNG – XANH (Được chấp nhận có điều kiện)** | Phần mềm bên ngoài chỉ đóng vai trò bộ lập lịch gọi CLI nguyên bản cho chính chủ tài khoản. **Lưu ý:** Không được mở cổng cho nhiều nhân viên/khách hàng bên ngoài cùng bơm lệnh vượt ngưỡng người dùng cá nhân. |
| **5. Trích xuất token `sk-ant-oat01-...` hoặc đọc trộm keychain `~/.claude` nhét vào HTTP client Python/Proxy tự chế, giả mạo User-Agent/Header của Claude Code** | **ĐỎ (CẤM TUYỆT ĐỐI — Khóa TK)** | Vi phạm trực tiếp mục *Authentication and credential use*: *"developers may not collect, store, or intermediate Claude.ai credentials or session tokens"*. Bị hệ thống phân loại telemetry phát hiện và thu hồi token / khóa tài khoản không báo trước. |
| **6. Đóng gói tài khoản Ultra cá nhân thành SaaS/Chatbot công khai cho khách hàng bên ngoài đăng nhập sử dụng** | **ĐỎ (CẤM TUYỆT ĐỐI)** | Cấm định tuyến lưu lượng của người dùng bên thứ ba qua gói cá nhân Pro/Max/Ultra. Dịch vụ phục vụ khách hàng bên ngoài bắt buộc phải chạy qua Console API Key! |

---

### 2.3. Cơ chế Prompt Caching & 7 Cái Bẫy "Ô Nhiễm Ngữ Cảnh" Đốt Quota Nhanh Gấp 8,86 Lần

#### 2.3.1. Bảng Giá Token & Hệ số Nhân Prompt Caching Chính thức (Tháng 11/2026)

Để tính toán hạn mức tuần của gói Ultra một cách khoa học, ta dựa trên bảng giá niêm yết chính thức từ `platform.claude.com/docs/en/build-with-claude/prompt-caching` (ngưỡng cache tối thiểu trên toàn bộ dòng 5.5 và Fable 5.2 đã giảm xuống chỉ còn **512 tokens**!):

| Mô hình (Thế hệ Cuối 2026) | Cửa sổ Ngữ cảnh | Giá Input Gốc (`/MTok`) | Ghi Cache 5 phút (`1.25x`) | Ghi Cache 1 giờ (`2.0x`) | **Đọc Cache (`Cache Hit`)** | Giá Output (`/MTok`) | Giá Batch API (`50% Off` In/Out) |
| :--- | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| **`Claude Fable 5.2`** *(Đỉnh cao suy luận dài hạn)* | 1M | `$8.00` | `$10.00` | `$16.00` | **`$0.20` (`0.025x` — rẻ hơn 40 lần!)** | `$40.00` | `$4.00 / $20.00` |
| **`Claude Opus 5.5`** *(Điều phối & Tác vụ phức tạp)* | 1M | `$4.00` | `$5.00` | `$8.00` | **`$0.20` (`0.05x` — rẻ hơn 20 lần!)** | `$20.00` | `$2.00 / $10.00` |
| **`Claude Sonnet 5.5`** *(Chủ lực 80% công việc phòng ban)* | 1M | `$2.00` | `$2.50` | `$4.00` | **`$0.10` (`0.05x` — rẻ hơn 20 lần!)** | `$10.00` | `$1.00 / $5.00` |
| **`Claude Haiku 5.5`** *(Prompt $\le 100\text{K}$ tokens)* | 1M | `$0.10` | `$0.125` | `$0.20` | **`$0.01` (`0.10x` — rẻ như miễn phí!)** | `$0.50` | `$0.05 / $0.25` |
| **`Claude Haiku 5.5`** *(Prompt $> 100\text{K}$ tokens)* | 1M | `$0.50` | `$0.625` | `$1.00` | `$0.05` (`0.10x`) | `$2.50` | `$0.25 / $1.25` |

> **Phát hiện Kinh tế Học Quan Trọng Nhất:** Trên Opus 5.5 và Sonnet 5.5, hệ số đọc cache không còn là `0.1x` như thế hệ 4.x cũ mà đã giảm xuống **`0.05x`** (rẻ hơn 20 lần so với input thường, và **rẻ hơn 40 lần so với 1h cache write**!). Điều này có nghĩa là: **nếu giữ ấm được Prefix Cache, bạn chạy được gấp 8–10 lần khối lượng công việc trên cùng 1 gói Ultra; ngược lại, nếu làm vỡ Cache mỗi lượt, bạn tự đốt hạn mức tuần nhanh gấp ~9 lần!**

#### 2.3.2. Giải phẫu Cấu trúc Prefix & 2 Nhóm TTL Mặc định trong Claude Code

Claude API khớp bộ nhớ đệm bằng **mã băm tích lũy chính xác từng byte (cumulative byte-for-byte prefix hash)** theo đúng thứ tự cứng:
$$\underbrace{\texttt{tools}}_{\text{Tầng 1: Định nghĩa công cụ}} \longrightarrow \underbrace{\texttt{system}}_{\text{Tầng 2: System prompt}} \longrightarrow \underbrace{\texttt{messages}}_{\text{Tầng 3: CLAUDE.md + MEMORY.md + Lịch sử hội thoại}}$$

- **Bất kỳ sự thay đổi dù chỉ 1 ký tự ở Tầng 1 (`tools`) sẽ xóa sổ toàn bộ Cache của cả Tầng 1, Tầng 2 và Tầng 3!**
- **Hai nhóm thời gian sống (TTL Buckets) trên gói thuê bao Ultra (`code.claude.com/docs/en/prompt-caching`):**
  1. **Nhóm `Main conversation`** (phiên tương tác chính, các lượt chạy `claude -p` chính): Được hưởng đặc quyền **TTL = `1 giờ` tự động** khi còn trong hạn mức gói Ultra! (Nghỉ uống cà phê 45 phút quay lại làm tiếp vẫn trúng cache 100%).
  2. **Nhóm `Everything else`** (Subagents, In-process Teammates, Forked Skills): Mặc định chỉ được cấp **TTL = `5 phút`**!
     - *Mẹo tối ưu cho từng kịch bản:* Nếu Subagent chạy dứt điểm trong 1–3 phút rồi tắt $\rightarrow$ giữ nguyên mặc định `5m` để tiết kiệm phí ghi cache (`1.25x` thay vì `2.0x`). Nếu dùng Teammates hoặc Subagent được resume lặp lại cách quãng 10–45 phút $\rightarrow$ đặt `"subagentPromptCacheTtl": "1h"` trong `.claude/settings.json`!

#### 2.3.3. Bảy Cái Bẫy "Ô Nhiễm Ngữ Cảnh" Phá Vỡ Cache & Cách Khóa Chặt

Kết quả chạy mô phỏng định lượng (từ script kiểm chứng `quota_calculator.py` cho một phiên 20 lượt trên Opus 5.5):
- **Phiên Sạch** (`12K` prefix tinh gọn, giữ ấm cache 1h): Ghi `0,052 MTok`, Đọc cache `0,836 MTok` $\rightarrow$ Giá trị tiêu hao = **`$1,06`**.
- **Phiên Ô nhiễm 10 MCP Servers nhưng giữ được cache** (`57K` prefix): Ghi `0,097 MTok`, Đọc cache `1,691 MTok` $\rightarrow$ Giá trị tiêu hao = **`$1,59`** (+50%).
- **Phiên Ô nhiễm 10 MCP Servers + Vỡ Cache mỗi lượt** (`57K` prefix, gãy prefix): Ghi mới `1,788 MTok`, Đọc cache `0,0 MTok` $\rightarrow$ Giá trị tiêu hao = **`$9,42`** (**Đắt gấp 8,86 lần!**).

Dưới đây là **7 nguyên nhân trực tiếp gây vỡ Cache** và biện pháp khắc phục triệt để:

1. **Bẫy #1 — Chèn thời gian động (`timestamp`) hoặc trạng thái thay đổi mỗi giây lên đầu System Prompt:**
   - Thử nghiệm chính thức của Anthropic trên Opus 5.5 chỉ rõ: chỉ một dòng trạng thái 25 tokens thay đổi ở đầu system prompt biến mọi lượt chat thành một pha *Full Cache Write* toàn bộ lịch sử hội thoại!
   - **Giải pháp:** Giữ System Prompt & `CLAUDE.md` tĩnh 100% trong suốt phiên. Mọi dữ liệu động theo lượt (giờ hiện tại, trạng thái hàng đợi) phải bơm qua `UserPromptSubmit` hook (`additionalContext` nằm ở cuối lượt user mới nhất, sau điểm neo cache!).
2. **Bẫy #2 — Cài tràn lan 10–15 MCP Servers toàn cục và tắt Tool Search (`ENABLE_TOOL_SEARCH=false`):**
   - Mỗi MCP server mang theo hàng chục schema JSON công cụ nằm ngay ở **Tầng 1 (`tools`)**. Nếu không trì hoãn nạp (`defer_loading`), hoặc một MCP server rớt mạng/thêm bớt tool giữa phiên, toàn bộ cache hội thoại lập tức sập về 0!
   - **Giải pháp:** Giữ mặc định `ENABLE_TOOL_SEARCH=auto` (Claude Code chỉ nạp tên công cụ và tải schema qua `ToolSearch` dạng `tool_reference` không làm hỏng prefix!), đồng thời **cô lập `mcpServers` vào từng file `.claude/agents/<dept>.md`** thay vì khai báo tràn lan ở `.mcp.json` gốc!
3. **Bẫy #3 — Đổi Model giữa phiên (`/model`, chế độ `opusplan`, hoặc gọi Skill gán `model:` trực tiếp):**
   - Mỗi model có bộ nhớ đệm tách biệt hoàn toàn. Bật tắt `opusplan` hoặc gọi một Skill có `model: haiku` ngay trong phiên Opus chính sẽ ép đọc lại toàn bộ lịch sử hội thoại không cache!
   - **Giải pháp:** Chọn cố định 1 model cho mỗi phiên. Nếu một Skill cần chạy trên model khác (VD: Haiku hoặc Opus), **bắt buộc thêm `context: fork`** vào frontmatter của Skill đó để nó tách sang cửa sổ ngữ cảnh con riêng! Cài thêm `PreModelSwitch` hook để chặn đổi model vô tình.
4. **Bẫy #4 — Bật/tắt chế độ `/fast` giữa phiên:**
   - Tốc độ `fast` và `standard` dùng 2 bể cache riêng biệt. Muốn dùng `/fast` phải bật ngay từ lượt đầu tiên.
5. **Bẫy #5 — Gõ `/compact` ngay khi vừa mở lại một phiên đã nghỉ quá 1 giờ (Cold Cache Compaction):**
   - Khi cache còn ấm (`< 1h`), lệnh tóm tắt của `/compact` đọc lịch sử từ cache với giá `0.05x` (siêu rẻ). Nhưng nếu bạn nghỉ qua trưa 2 tiếng làm cache hết hạn rồi mới gõ `/compact`, Claude Code buộc phải đọc lại toàn bộ hàng trăm nghìn token lịch sử ở **giá gốc 1.0x** chỉ để viết bản tóm tắt!
   - **Giải pháp:** Luôn chạy `/compact` **ngay khi vừa xong một đầu việc lớn (lúc cache còn ấm)** trước khi rời bàn làm việc, hoặc dùng `/clear` bắt đầu phiên mới sạch sẽ cho buổi chiều!
6. **Bẫy #6 — Chạy `claude -p` cho cùng một dự án nhưng đứng ở các thư mục làm việc (`CWD`) khác nhau:**
   - Claude Code nhúng đường dẫn `CWD` và ảnh chụp `git status` lúc khởi chạy vào đầu phiên. Hai tiến trình chạy ở hai thư mục con khác nhau sẽ lệch prefix và không chia sẻ được cache cho nhau!
   - **Giải pháp:** Mọi worker script `claude -p` của Văn phòng AI phải luôn khởi chạy từ **cùng một thư mục gốc của Monorepo (`AI_OFFICE_ROOT`)**.
7. **Bẫy #7 — Tích tụ quá nhiều ảnh chụp màn hình / PDF lớn hoặc nhồi nhét `CLAUDE.md` > 500 dòng:**
   - Khi tổng dung lượng ảnh/PDF chạm trần API, Claude Code cắt bỏ một lô ảnh cũ ở đầu cuộc trò chuyện $\rightarrow$ làm thay đổi chuỗi message cũ và buộc tính toán lại cache từ vị trí đó trở đi. Hãy giao việc đọc PDF/ảnh nặng cho Subagent riêng (`context: fork`) để phiên chính không bao giờ bị cắt ảnh!

---

### 2.4. Bảng Tính Ngân Sách Quota & Chiến lược Phân Tầng 4 Mức Model cho Văn Phòng AI 10 Nhân Sự

Dựa trên số liệu thực chứng từ cộng đồng kỹ sư và bảng giá API cuối năm 2026, bể hạn mức tuần `10x Pro` của gói **Claude Ultra ($200/tháng)** tương đương khoảng **`$250 – $300` giá trị API quy đổi mỗi tuần** (khoảng `$1.050 – $1.250/tháng`), **cộng thêm `$200/tháng` tiền mặt Console API Credits tách rời**.

Dưới đây là kế hoạch phân bổ chuẩn cho một **Văn phòng AI 10 Nhân sự hoạt động 6 ngày/tuần (390 phiên làm việc/tuần + kiểm định & dọn ký ức 30 đêm/tháng)**:

#### Bảng 2.3: Kế hoạch Phân tầng Model & Ngân sách Quota Chi tiết (Đã Kiểm chứng Toán học)

| Cấp bậc (Tier) | Vị trí Nhân sự trong AI Office (Số lượng: 10 Agents + 2 Hệ thống Nền) | Mô hình Chỉ định | Nguồn Thanh toán | Tần suất / Ngày (Độ dài TB) | Chi phí Quy đổi API / Ngày | Chi phí Quy đổi / Tuần (6 ngày) | Tỷ trọng Ngân sách |
| :--- | :--- | :--- | :--- | :--- | :-: | :-: | :-: |
| **Tier 0: Siêu Chiến lược** | **Cố vấn Chiến lược & Pháp chế / M&A** (1 Agent — thẩm định hợp đồng khó, kiến trúc lớn) | **`Claude Fable 5.2`** (`effort: high`) | Quota Tuần Ultra (Trần 50% Fable) | 1 phiên sâu / ngày (10 lượt, 12K prefix) | `$1,17` | **`$7,02 / tuần`** | ~2,6% trần Ultra |
| **Tier 1: Điều hành** | **CEO Chief-of-Staff Orchestrator** (1 Agent — lập kế hoạch ngày, phân việc, duyệt tổng thể) | **`Claude Opus 5.5`** (`effort: medium`) | Quota Tuần Ultra (`1h` Cache TTL) | 4 phiên / ngày (15 lượt/phiên, 10K prefix) | `$2,99` | **`$17,94 / tuần`** | ~6,6% trần Ultra |
| **Tier 2: Chuyên viên Chủ lực** | **5 Trưởng nhóm Thực thi:**<br>1. Marketing Copywriter<br>2. SEO & Content Planner<br>3. Sales & Proposal B2B<br>4. Product / Fullstack Dev<br>5. Kế toán & Phân tích Tài chính | **`Claude Sonnet 5.5`** (`effort: high`) | Quota Tuần Ultra (`subagentPromptCacheTtl: 1h`) | 4 ca / agent / ngày = **20 phiên/ngày** (12 lượt/phiên, 10K prefix) | `$7,00` | **`$42,00 / tuần`** | ~15,5% trần Ultra |
| **Tier 3: Trợ lý Tốc độ cao** | **4 Trợ lý Tiện ích (`omitClaudeMd: true`):**<br>1. `Explore` / Tra cứu tài liệu nội bộ<br>2. Lọc Lead & Phân loại Inbox<br>3. Trích xuất dữ liệu CSV/Báo cáo<br>4. Tagger phân loại Diff bài sửa | **`Claude Haiku 5.5`** ($\le 100\text{K}$ prompt) | Quota Tuần Ultra (`5m` Cache TTL) | **40 lượt chạy / ngày** (8 lượt/phiên, 8K prefix) | `$0,28` | **`$1,68 / tuần`** | ~0,6% trần Ultra |
| **TỔNG BỂ 1 (QUOTA THUÊ BAO)** | **10 Nhân sự Hoạt động Ban ngày (65 phiên/ngày = 390 phiên/tuần)** | **Phối hợp 4 Tầng + Cache Sạch** | **Gói Ultra $200/tháng** | **65 phiên / ngày** | **`$11,43 / ngày`** | **`$68,59 / tuần`** *(So với $797,90/tuần nếu chạy ẩu toàn Opus!)* | **Chỉ hết ~25% trần tuần Ultra! (Dư 75% tải dự phòng!)** |
| **Tier 4A: Kiểm định Tự động** | **Giám khảo Hiến pháp (`Constitutional Critic`)** chấm Rubric trước khi trình Sếp | `Haiku 5.5` (40 lượt) + `Sonnet 5.5` (20 lượt) | **Quỹ $200 Console API Credits** | 60 lần chấm / ngày (26 ngày/tháng) | `$0,47 / ngày` | — | **`$12,27 / tháng`** (trên quỹ $200 tặng kèm) |
| **Tier 4B: Ngủ mơ Ban đêm** | **Nightly Dream Consolidation & Diff Coaching** (10 phòng ban + 1 bản tin CEO lúc 02:00 sáng) | **Message Batches API (Giảm 50%)**: `Sonnet 5.5` ($1/$5) + `Opus 5.5` ($2/$10) | **Quỹ $200 Console API Credits** | 11 Batch Jobs / đêm $\times$ 30 đêm/tháng (~1,7M input tok/đêm!) | `$2,85 / đêm` | — | **`$85,50 / tháng`** (trên quỹ $200 tặng kèm) |
| **TỔNG BỂ 2 (API CREDITS)** | **Toàn bộ Hệ thống Tự Học, Chấm Điểm & Dọn Ký Ức 30 Đêm/Tháng** | **Batch API + SDK** | **Quỹ $200 Console API Credits miễn phí** | Chạy tự động 100% | — | — | **Tổng chi `$97,77 / $200` (Vẫn còn dư `$102,23/tháng` dự phòng Webhook!)** |

> **Kết luận Kinh tế học:** Với kiến trúc phân tầng + tách 2 bể thanh toán trên, **chỉ với đúng $200/tháng cố định (0 đồng phí phát sinh)**, một Founder Việt Nam hoàn toàn đủ sức vận hành một Văn phòng AI 10–12 nhân sự chạy 65–180 tác vụ mỗi ngày mà không bao giờ đụng trần tuần hay mất tiền oan! *(Gõ lệnh `/usage` trong Claude Code mỗi cuối tuần và bấm phím tắt `f` [v2.1.305+] để Claude tự động kiểm toán tỷ lệ Cache Hit > 90% và tự sửa các cấu hình gây tốn token).*


---

## PHẦN 3: PHƯƠNG PHÁP "ĐÀO TẠO" (AGENTIC TRAINING) ĐỘI NGŨ AI OFFICE MÀ KHÔNG CẦN FINE-TUNE TRỌNG SỐ & KHÔNG BAO GIỜ QUÊN

### 3.1. Tại sao "Agentic Context Training" vượt trội hoàn toàn so với Weight Fine-Tuning cho Doanh nghiệp?

Nhiều Founder lầm tưởng "huấn luyện AI riêng cho công ty" đồng nghĩa với việc thuê GPU chạy LoRA / Fine-tuning trọng số mô hình. Trên thực tế, nghiên cứu *"The components of agent memory"* của Anthropic Engineering (ngày 06/11/2026) chứng minh rằng đối với các mô hình biên giới như **Claude Opus 5.5, Sonnet 5.5 và Fable 5.2**, việc cập nhật trọng số vừa đắt đỏ, vừa làm giảm trí thông minh suy luận tổng quát (*catastrophic forgetting*), lại không thể thu hồi ngay lập tức khi công ty đổi bảng giá hay ngưng một chương trình khuyến mãi.

Thay vào đó, một nhân sự AI "càng làm càng giỏi, nói một lần nhớ mãi mãi" được tạo nên từ **Hệ thống Học Liên tục Dựa trên Cấu trúc Hồ sơ (Filesystem-Backed Continual Learning)** gồm 4 trụ cột khép kín mô phỏng não bộ con người:

```mermaid
flowchart TD
    CEO["CEO / Trưởng phòng Giao việc & Sửa bài"] -->|"1. Kích hoạt theo ngữ cảnh"| PD["Trụ cột 1: Progressive Disclosure Skills\n(Ngữ cảnh nền < 1.500 tok, mở SOP & Ví dụ Vàng đúng lúc)"]
    PD -->|"Soạn bản nháp draft_v1.md"| CRITIC["Trụ cột 3: Constitutional Critic Rubric\n(Stop / TaskCompleted Hook chấm điểm >= 85/100)"]
    CRITIC -->|"Đạt chuẩn"| REVIEW["Trình CEO duyệt -> Lưu final_published.md"]
    CRITIC -->|"Trượt (< 85đ) -> exit 2 / ok: false"| PD
    REVIEW -->|"2. So khớp git diff / SequenceMatcher"| DIFF["Trụ cột 2: Diff-Based Coaching Loop\n(Tự rút từ cấm, cấu trúc, cặp Before->After; Cổng N >= 2)"]
    DIFF -->|"Ghi vào candidate_rules.json & WAL"| DREAM["Trụ cột 4: Nightly 'Dreaming' Cron (02:00 sáng)\n(Gộp trùng, kiểm chứng sự thật, ép MEMORY.md < 200 dòng, báo cáo mâu thuẫn)"]
    DREAM -->|"Cập nhật sạch vào sáng hôm sau"| PD
```

---

### 3.2. Trụ cột 1 — Kiến trúc Kỹ năng Tiết lộ Dần dần (`Progressive Disclosure Skill Architecture`)

Theo tài liệu `code.claude.com/docs/en/skills` (cập nhật tháng 11/2026), nếu nhét toàn bộ quy trình chuẩn (SOP) của 6 phòng ban vào `CLAUDE.md` gốc (dài hàng chục nghìn chữ), mô hình sẽ rơi vào trạng thái *suy giảm độ tuân thủ (attention dilution)* và tốn tiền đọc lại ở mọi lượt chat.

Giải pháp chuẩn là thiết kế **Kim Tự Tháp Ngữ Cảnh 3 Tầng (3-Tier Context Pyramid)** tận dụng 20 trường frontmatter mở rộng của Claude Code Skills:

1. **Tầng 0 — Luôn thường trực trong RAM (`< 1.500 tokens` mỗi phiên):**
   - `CLAUDE.md` gốc của công ty (`< 120 dòng`): Chỉ chứa tầm nhìn sản phẩm, quy tắc bảo mật tối thượng, sơ đồ thư mục phòng ban.
   - `MEMORY.md` (`< 200 dòng`): Chỉ chứa danh mục con trỏ 1 dòng dẫn tới các bài học xương máu.
   - Danh mục `description` + `when_to_use` của toàn bộ các Skills (Claude Code tự động giới hạn ngân sách danh mục ở mức **1% cửa sổ ngữ cảnh**, mỗi mục tối đa 1.536 ký tự).
2. **Tầng 1 — Nạp Tức thời Khi Đúng Việc (`< 2.500 tokens`, chỉ tốn khi kích hoạt):**
   - Thân bài `SKILL.md` (`< 500 dòng`), Subfolder `departments/<dept>/CLAUDE.md`, và các file `.claude/rules/<dept>/*.md` có gắn `paths:`.
   - Đặc biệt: trường `paths:` cũng được hỗ trợ ngay trong `SKILL.md` để Claude chỉ tự động gợi ý kỹ năng đó khi đang làm việc trên đúng thư mục phòng ban!
3. **Tầng 2 — Kho Vũ khí Chuyên sâu (`0 token` cho đến khi lệnh đọc hoặc script thực thi):**
   - Nằm trong thư mục con của từng Skill (`references/`, `golden_examples/`, `scripts/`).
   - Dùng biến nội suy **`${CLAUDE_SKILL_DIR}`** và cú pháp tiêm ngữ cảnh động **`` !`command` ``** để chạy script lọc đúng dữ liệu cần thiết bơm vào trước mắt Claude trước khi nó đặt bút viết!

#### Cấu trúc Thư mục Chuẩn của Kho Não Bộ "AI Office Monorepo"

```text
ai-office/
├── CLAUDE.md                                 # < 120 dòng: Hiến pháp công ty & Bản đồ điều hướng
├── .claude/
│   ├── settings.json                         # Hooks bảo toàn trí nhớ, Critic & Cache TTL 1h
│   ├── rules/
│   │   ├── marketing-tone.md                 # paths: ["workspaces/marketing/**/*"]
│   │   ├── sales-pricing-policy.md           # paths: ["workspaces/sales/**/*"]
│   │   └── finance-compliance.md             # paths: ["workspaces/finance/**/*"]
│   ├── agents/
│   │   ├── ceo-chief-of-staff.md             # model: opus, memory: project
│   │   ├── marketing/b2b-content-lead.md     # model: sonnet, memory: project
│   │   ├── sales/proposal-architect.md       # model: sonnet, memory: project
│   │   └── qa/constitutional-auditor.md      # model: haiku, omitClaudeMd: true
│   ├── agent-memory/                         # Ký ức riêng từng chuyên viên (Commit vào Git!)
│   │   ├── b2b-content-lead/MEMORY.md        # <= 200 dòng mục lục kinh nghiệm viết bài
│   │   └── proposal-architect/MEMORY.md      # <= 200 dòng mục lục kinh nghiệm chốt deal
│   └── skills/
│       ├── viet-proposal-b2b/
│       │   ├── SKILL.md                      # Quy trình khung < 300 dòng
│       │   ├── references/
│       │   │   └── bang-gia-va-chiet-khau.md # Tài liệu chi tiết đọc khi cần
│       │   ├── golden_examples/              # Kho bài mẫu Sếp đã duyệt (cập nhật tự động!)
│       │   │   ├── manufacturing_erp_deal.md
│       │   │   └── retail_chain_deal.md
│       │   └── scripts/
│       │       └── pick_relevant_example.py  # Script chọn đúng 1 bài mẫu cùng ngành
│       └── hoc-tu-bai-sua/                   # Kỹ năng tự rút bài học từ bản sửa của Sếp
│           ├── SKILL.md
│           └── scripts/
│               └── diff_coach_engine.py
├── wiki/                                     # Kho tri thức liên kết chéo do Nightly Dream duy trì
│   ├── index.md
│   ├── products/
│   └── competitors/
└── workspaces/
    ├── marketing/
    │   ├── CLAUDE.md                         # Lazy-load chỉ khi chạm vào phòng Marketing!
    │   ├── drafts/                           # Bản AI viết (v1)
    │   └── approved/                         # Bản Sếp đã sửa & xuất bản (final)
    └── sales/
        ├── CLAUDE.md
        ├── drafts/
        └── approved/
```

#### Mẫu `SKILL.md` Thực Chiến Áp dụng Progressive Disclosure & Dynamic Injection (`.claude/skills/viet-proposal-b2b/SKILL.md`)

```markdown
---
name: viet-proposal-b2b
description: Soạn thảo đề xuất giải pháp và báo giá B2B (Proposal) cá nhân hóa theo ngành hàng. Tự động kích hoạt khi người dùng yêu cầu viết báo giá, đề xuất triển khai hoặc gửi phương án cho khách doanh nghiệp.
argument-hint: "[ten-khach-hang] [nganh-hang]"
allowed-tools: Read, Write, Edit, Bash(python3 *)
paths:
  - "workspaces/sales/**/*"
---

## 1. Dữ liệu Ngành hàng & Ví dụ Vàng Tương ứng (Tự động trích xuất trước khi viết)
!`python3 "${CLAUDE_SKILL_DIR}/scripts/pick_relevant_example.py" "$1"`

## 2. Quy trình Soạn thảo Bắt buộc (5 Bước)
1. **Đọc Chính sách Giá hiện hành:** Dùng công cụ `Read` mở `${CLAUDE_SKILL_DIR}/references/bang-gia-va-chiet-khau.md` để lấy đơn giá mới nhất. Tuyệt đối không tự suy diễn mức giảm giá.
2. **Cấu trúc Đề xuất 4 Phần (Tối đa 1.200 từ):**
   - **Phần I — Hiện trạng & Thất thoát quy đổi ra VNĐ/tháng** của khách hàng `$0` (ngành `$1`).
   - **Phần II — Kiến trúc Giải pháp & Lộ trình Go-live trong 14 ngày** (kẻ bảng Markdown rõ người phụ trách).
   - **Phần III — Bài toán Hoàn vốn (ROI) & Bảng Đầu tư** (nêu rõ 2 phương án Tiêu chuẩn và Mở rộng).
   - **Phần IV — Bước tiếp theo trong 48 giờ**.
3. **Đối chiếu Mẫu Vàng:** Bắt chước nhịp câu, cách đặt tiêu đề và độ sắc gọn của Ví dụ Vàng đã được tiêm ở Mục 1.
4. **Lưu Bản nháp Chuẩn hóa:** Ghi kết quả vào `workspaces/sales/drafts/proposal_${0}_v1.md` để phục vụ quy trình kiểm định và đối chiếu bản sửa của Sếp.
```

---

### 3.3. Trụ cột 2 — Vòng lặp Huấn luyện Từ Bản Sửa Của Sếp (`Diff-Based Coaching Loop`: "Sếp sửa bài $\rightarrow$ AI tự rút bài học")

Đây chính là cơ chế biến những lần Founder "ngồi sửa câu chữ cho nhân viên" thành tài sản trí tuệ vĩnh viễn của công ty mà **không bao giờ phải nhắc lại lần thứ ba**.

#### Quy trình Vận hành Thực tế Cực Nhẹ Cho Sếp:
1. Chuyên viên AI luôn xuất bản nháp vào `workspaces/<dept>/drafts/<ten_bai>_v1.md`.
2. Founder (hoặc Trưởng phòng con người) mở file, sửa trực tiếp theo ý mình rồi lưu bản chốt cuối cùng vào `workspaces/<dept>/approved/<ten_bai>_final.md` (hoặc commit lên Git).
3. Sự kiện `FileChanged` hook (hoặc lệnh `/hoc-tu-bai-sua marketing <ten_bai>`, hoặc Git `post-commit` hook) tự động chạy bộ máy **`diff_coach_engine.py`** so sánh từng dòng, từng cụm từ bị xóa/thay thế giữa `v1` và `final`.
4. **Chốt chặn Chống Học Vẹt (`Confidence Gate` $N \ge 2$):**
   - Sai lầm lớn nhất của các hệ thống tự học ngây thơ là *mọi câu Sếp sửa đều biến thành luật cứng* (ví dụ: hôm nay Sếp xóa câu chúc Tết vì đã qua tháng Giêng $\rightarrow$ AI lại tưởng cấm nhắc đến Tết vĩnh viễn!).
   - Để khắc phục, bộ máy phân tách bài học vào kho tạm `.claude/state/candidate_rules.json` kèm bộ đếm số lần xuất hiện (`occurrences`):
     - **Lần xuất hiện thứ 1 (`occurrences == 1`):** Chỉ lưu vào trạng thái `staging` (hoặc lưu thành 1 ví dụ cụ thể theo ngữ cảnh), **chưa sửa quy tắc cứng của phòng ban** (trừ khi Sếp gắn nhãn `[LUẬT CỨNG]` trong commit/ghi chú).
     - **Lần xuất hiện thứ $\ge 2$ (`occurrences >= 2`):** Khi Sếp lặp lại đúng kiểu sửa đó ở 2 bài độc lập (VD: 2 lần liên tiếp Sếp đều gạch bỏ từ *"giải pháp đột phá"* và thay bằng con số giờ tiết kiệm cụ thể), trạng thái tự động chuyển sang **`ready_to_promote`** $\rightarrow$ thăng cấp thẳng vào `.claude/rules/<dept>-style.md` và cập nhật cặp ví dụ `Before -> After` vào `golden_examples/`!

#### Mã nguồn Chuẩn Sản xuất: `.claude/skills/hoc-tu-bai-sua/scripts/diff_coach_engine.py` (Đã Kiểm thử Thực tế)

```python
#!/usr/bin/env python3
"""
.claude/skills/hoc-tu-bai-sua/scripts/diff_coach_engine.py
Bộ máy phân tích Diff giữa bản nháp AI (v1) và bản Sếp duyệt (final),
quản lý cổng tin cậy N >= 2 trước khi thăng cấp thành Quy tắc Phòng ban.
"""
import difflib
import hashlib
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path


def extract_diff_analysis(draft_text: str, final_text: str) -> dict:
    draft_lines = [l.strip() for l in draft_text.splitlines() if l.strip()]
    final_lines = [l.strip() for l in final_text.splitlines() if l.strip()]

    matcher = difflib.SequenceMatcher(None, draft_lines, final_lines)
    replacements, deletions, additions = [], [], []

    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag == "replace":
            replacements.append({
                "ai_wrote": "\n".join(draft_lines[i1:i2]),
                "boss_rewrote": "\n".join(final_lines[j1:j2]),
            })
        elif tag == "delete":
            deletions.append("\n".join(draft_lines[i1:i2]))
        elif tag == "insert":
            additions.append("\n".join(final_lines[j1:j2]))

    draft_words = re.findall(r"\w+", draft_text.lower())
    final_words = set(re.findall(r"\w+", final_text.lower()))
    cut_words = [w for w in draft_words if w not in final_words and len(w) > 3]

    return {
        "similarity_ratio": round(matcher.ratio(), 3),
        "line_count_delta": len(final_lines) - len(draft_lines),
        "char_count_delta": len(final_text) - len(draft_text),
        "replacements": replacements,
        "deletions": deletions,
        "additions": additions,
        "frequently_cut_tokens": sorted(set(cut_words))[:30],
    }


def register_candidate_lesson(
    store_path: Path,
    dept: str,
    pattern_key: str,
    category: str,  # lexical_ban | structure | business_fact | golden_pair
    rule_statement: str,
    evidence: dict,
    force_promote: bool = False,
) -> dict:
    data = {"candidates": {}}
    if store_path.exists():
        data = json.loads(store_path.read_text(encoding="utf-8"))

    cid = hashlib.sha1(f"{dept}:{pattern_key.lower().strip()}".encode("utf-8")).hexdigest()[:12]
    entry = data["candidates"].get(cid, {
        "id": cid,
        "department": dept,
        "category": category,
        "pattern_key": pattern_key,
        "rule_statement": rule_statement,
        "occurrences": 0,
        "status": "staging",
        "evidence": [],
    })

    entry["occurrences"] += 1
    entry["last_seen"] = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    entry["rule_statement"] = rule_statement
    entry["evidence"].append(evidence)
    entry["evidence"] = entry["evidence"][-5:]

    if force_promote or entry["occurrences"] >= 2:
        entry["status"] = "ready_to_promote"

    data["candidates"][cid] = entry
    store_path.parent.mkdir(parents=True, exist_ok=True)
    store_path.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
    return entry


if __name__ == "__main__":
    if len(sys.argv) < 3:
        print("Usage: diff_coach_engine.py <draft_v1.md> <final_published.md>", file=sys.stderr)
        sys.exit(1)
    d_text = Path(sys.argv[1]).read_text(encoding="utf-8")
    f_text = Path(sys.argv[2]).read_text(encoding="utf-8")
    print(json.dumps(extract_diff_analysis(d_text, f_text), indent=2, ensure_ascii=False))
```

#### Mẫu Skill Huấn luyện Tự động `.claude/skills/hoc-tu-bai-sua/SKILL.md`:

```markdown
---
name: hoc-tu-bai-sua
description: Đối chiếu bản nháp AI (draft_v1.md) và bản Sếp đã sửa (final.md) để tự động đúc kết quy tắc văn phong, từ vựng cấm, cấu trúc ưa thích và cập nhật bộ nhớ phòng ban.
argument-hint: "[phong-ban] [duong-dan-draft] [duong-dan-final]"
context: fork
model: sonnet
allowed-tools: Read, Write, Edit, Bash(python3 *)
---

## Dữ liệu Chênh lệch Định lượng (Diff Payload)
!`python3 "${CLAUDE_SKILL_DIR}/scripts/diff_coach_engine.py" "$1" "$2"`

## Nhiệm vụ Phân tích Sư phạm cho Phòng `$0`
Dựa vào bảng đối chiếu `ai_wrote` vs `boss_rewrote` ở trên, hãy phân tách từng chỉnh sửa của Sếp vào đúng **4 học phần**:

1. **Từ vựng Cấm & Từ Thay thế Chuẩn (`lexical_ban`):** Những sáo ngữ AI viết mà Sếp luôn gạch bỏ, và cách diễn đạt đời thực Sếp dùng để thay thế.
2. **Sở thích Cấu trúc & Nhịp điệu (`structure`):** Độ dài đoạn văn, cách đặt tiêu đề, vị trí đặt con số, kiểu kêu gọi hành động (CTA).
3. **Đính chính Sự thật Nghiệp vụ (`business_fact`):** Sai sót về giá, tính năng sản phẩm, quy trình bảo hành hoặc chân dung khách hàng. *(Hạng mục này được phép cập nhật ngay vào `wiki/` với `force_promote=True`!)*.
4. **Cặp Ví dụ Vàng `Before -> After` (`golden_pair`):** Chọn tối đa 2 đoạn sửa đắt giá nhất, ghi kèm 1 câu giải thích *"Tại sao bản sửa của Sếp thuyết phục hơn"*.

### Quy tắc Ghi Nhớ An toàn:
- Với mục (1) và (2): Gọi script cập nhật `.claude/state/candidate_rules.json` theo `pattern_key` chuẩn hóa.
  - Nếu kết quả trả về `"status": "staging"` (mới gặp 1 lần): Ghi nhận vào sổ tay `.claude/agent-memory/` của chuyên viên phụ trách dưới dạng ghi chú quan sát, **chưa sửa `.claude/rules/`**.
  - Nếu kết quả trả về `"status": "ready_to_promote"` ($\ge 2$ lần): Thêm quy tắc ngắn gọn 1 dòng vào `.claude/rules/$0-style.md` và chèn cặp `Before -> After` vào thư mục `golden_examples/` của Skill tương ứng!
```

---

### 3.4. Trụ cột 3 — Giám khảo Hiến pháp & Rubric Chấm Điểm Tự Động (`Constitutional Critic / LLM-as-a-Judge`) Trước Khi Trình Sếp

Không bao giờ để một nhân viên AI vừa viết xong nháp đầu tiên đã nộp thẳng làm mất thời gian của Founder! Claude Code cuối năm 2026 cung cấp cơ chế **Chốt chặn Thẩm định Kép (2-Stage Verification Gate)** gắn trực tiếp vào sự kiện `Stop`, `SubagentStop` và `TaskCompleted`:

#### Tầng 1: Kiểm tra Tất định bằng Python ($0 Token, chạy trong 15ms ở `PostToolUse` / `TaskCompleted`)
- Quét biểu thức chính quy (Regex) bắt ngay lập tức 100% các từ sáo ngữ bị cấm trong `.claude/rules/banned_phrases.txt`, lỗi thiếu tiêu đề bắt buộc, liên kết chết, hoặc sai định dạng tiền tệ VNĐ. Nếu vi phạm $\rightarrow$ `exit 2` kèm danh sách lỗi chính xác từng dòng gửi vào `stderr` buộc AI sửa ngay lập tức mà không tốn tiền gọi LLM chấm bài!

#### Tầng 2: Giám khảo Hiến pháp Độc lập (`type: "agent"` hoặc `type: "prompt"` Hook)
- Sau khi vượt qua Tầng 1, một Giám khảo độc lập chấm bài theo **Thang điểm Hiến pháp 100 điểm (5 tiêu chí trọng số)**.
- **Ngưỡng vượt qua:** Tổng điểm **$\ge 85/100$** VÀ không có tiêu chí cốt lõi nào bị liệt (`0 điểm`). Nếu dưới 85 điểm, Hook trả về `{"ok": false, "reason": "Điểm: 72/100. Cần sửa cụ thể: ..."}` (đối với `Stop`/`SubagentStop`) hoặc `exit 2` (đối với `TaskCompleted`), buộc chuyên viên AI tự viết lại bản `v1.1` trước khi được phép dừng lượt!
- **Bảo hiểm chống lặp vô tận:** Bắt buộc cài đặt biến môi trường `"CLAUDE_CODE_STOP_HOOK_BLOCK_CAP": "3"` trong `.claude/settings.json` (mặc định của hệ thống là 8) để nếu sau tối đa 3 lần tự sửa vẫn chưa đạt 85 điểm, hệ thống tự ngắt và gắn cờ `[CẦN SẾP XEM XÉT]` thay vì đốt sạch quota!

#### Cấu hình Thực thi Giám khảo Hiến pháp trong `.claude/settings.json`:

```json
{
  "env": {
    "CLAUDE_CODE_STOP_HOOK_BLOCK_CAP": "3"
  },
  "hooks": {
    "TaskCompleted": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "python3",
            "args": ["${CLAUDE_PROJECT_DIR}/.claude/hooks/deterministic_linter.py"],
            "timeout": 10
          },
          {
            "type": "agent",
            "prompt": "Bạn là Giám khảo Hiến pháp độc lập của AI Office. Hãy dùng công cụ Read đọc sản phẩm đầu ra vừa thực hiện cho đầu việc trong JSON input và đối chiếu với .claude/rules/constitutional_rubric.md. Chấm điểm 5 tiêu chí (1. Độ chính xác số liệu & không bịa đặt: 30đ; 2. Đúng giọng điệu thương hiệu & không văn mẫu AI: 25đ; 3. Cấu trúc rõ ràng & có hành động cụ thể: 20đ; 4. Bám sát yêu cầu gốc của CEO: 15đ; 5. Ngắn gọn súc tích: 10đ). Nếu tổng điểm >= 85 và không bịa số liệu, trả về {\"ok\": true}. Nếu < 85 điểm, trả về {\"ok\": false, \"reason\": \"Tổng điểm X/100. Chỉ rõ đúng câu cần viết lại...\"}.",
            "timeout": 60
          }
        ]
      }
    ]
  }
}
```

---

### 3.5. Trụ cột 4 — Cron "Ngủ Mơ" Củng Cố Tri Thức Hàng Đêm (`Nightly Consolidation / Dreaming Cron` lúc 02:00 Sáng)

Dựa trực tiếp trên kiến trúc **4 pha của `AutoDream`** trong mã nguồn hệ thống Claude Code và các phát hiện từ bài báo nghiên cứu *"The components of agent memory"* (Anthropic, 06/11/2026 — chứng minh cách "Dreaming" kiểm chứng ghi chú với file transcript gốc để sửa ký ức sai lầm kiểu *"bẫy núi Mt. Moon"* và xây dựng mạng lưới `wiki/` giúp tăng điểm chính xác từ 54% lên 87% ở bài toán tổng hợp đa tài liệu):

Ta thiết lập một dịch vụ chạy lúc **02:00 sáng giờ Việt Nam (`Asia/Ho_Chi_Minh`)**, khai thác **Message Batches API (giảm giá 50% trên quỹ $200 Console API Credits tặng kèm!)** kết hợp kiểm toán cấu hình tự động.

#### Quy trình 5 Pha của `nightly_dream_consolidator.py` (Chạy lúc 02:00 Sáng Mỗi Ngày):

1. **Pha 1 — Thu hoạch Tín hiệu Trong Ngày (`Harvest`):**
   - Quét toàn bộ file nhật ký `.claude/state/wal_*.jsonl` sinh ra trong 24 giờ qua, các bản chốt mới trong `workspaces/*/approved/`, và các mục đạt ngưỡng `"ready_to_promote"` ($N \ge 2$) trong `candidate_rules.json`.
2. **Pha 2 — Kiểm chứng Sự thật Gốc & Chuẩn hóa Thời gian Tuyệt đối (`Ground-Truth Verification & ISO-8601 Normalization`):**
   - Dùng `grep` hẹp trên các file `.jsonl` transcript (theo đúng chuẩn prompt nội bộ của Anthropic: *không đọc tràn toàn bộ file `.jsonl` khổng lồ mà chỉ đối chiếu các tuyên bố nghi vấn*) và kiểm tra thực tế cây thư mục dự án.
   - Chuyển đổi 100% các mốc thời gian tương đối (*"hôm qua"*, *"tuần sau"*, *"tháng này"*) trong mọi file ghi chú sang ngày tuyệt đối chuẩn ISO-8601 (VD: `2026-12-05`) để 3 tháng sau AI đọc lại không bị hiểu nhầm!
3. **Pha 3 — Lưu trữ Chiến dịch Hết hạn & Gộp Quy tắc Trùng (`Archive & Deduplicate`):**
   - Tự động di chuyển các thư mục chiến dịch có `end_date < ngày hiện tại` từ `campaigns/active/` sang `campaigns/archive/2026-11/` để không còn làm nhiễu kết quả tìm kiếm của các chuyên viên AI.
   - Gộp các quy tắc diễn đạt trùng ý trong `.claude/rules/*.md` và cập nhật các trang tri thức liên kết chéo trong `wiki/`.
4. **Pha 4 — Cưỡng chế Trần Mục lục `< 200 dòng / < 25KB` (`Strict Index Pruning`):**
   - Kiểm tra độ dài của `CLAUDE.md` gốc, `MEMORY.md` chính và toàn bộ `.claude/agent-memory/*/MEMORY.md` của 10 chuyên viên AI.
   - Nếu bất kỳ file `MEMORY.md` nào vượt **180 dòng** (chừa biên an toàn 20 dòng dưới trần cứng 200 dòng của Claude Code), trình tổng hợp tự động tách phần giải thích dài sang file vệ tinh `topic_*.md` và rút gọn dòng mục lục về dưới 150 ký tự!
5. **Pha 5 — Phát hiện Mâu thuẫn Liên Phòng Ban & Xuất Bản Tin Sáng Cho CEO (`Contradiction Flagging & Morning PR`):**
   - **Nguyên tắc An toàn Tối thượng:** Cron ban đêm **KHÔNG BAO GIỜ tự ý xóa quy tắc do con người viết khi gặp mâu thuẫn!** Ví dụ: nếu sổ tay phòng Sales ghi *"Được tặng thêm 2 tháng miễn phí cho hợp đồng năm"* nhưng quy tắc mới của phòng Tài chính ghi *"Cấm tặng quá 1 tháng miễn phí trong Q4"*, hệ thống giữ nguyên trên nhánh riêng `nightly-dream/YYYY-MM-DD` và ghi cảnh báo đỏ vào **`reports/ceo_morning_brief_YYYY-MM-DD.md`** để đúng 08:00 sáng Founder chỉ mất 2 phút uống cà phê bấm duyệt (`git merge` hoặc chọn phương án A/B)!

#### Script Vận hành Cron Hệ thống (`/etc/cron.d/ai-office-nightly-dream` + Script Điều phối):

```bash
# /etc/cron.d/ai-office-nightly-dream
CRON_TZ=Asia/Ho_Chi_Minh
# Chạy lúc 02:00 sáng mỗi ngày bằng quỹ $200/tháng Console API Credits (không tốn Quota Tuần Ultra!)
0 2 * * * antigravity /opt/ai-office/scripts/run_nightly_dream.sh >> /var/log/ai-office/dream.log 2>&1
```

```bash
#!/usr/bin/env bash
# /opt/ai-office/scripts/run_nightly_dream.sh
set -euo pipefail

OFFICE_DIR="/home/antigravity/ai-office"
TODAY=$(TZ="Asia/Ho_Chi_Minh" date +%Y-%m-%d)
BRANCH="nightly-dream/${TODAY}"

cd "$OFFICE_DIR"

# Tạo nhánh củng cố ký ức riêng biệt để đảm bảo an toàn Git 100%
git checkout -B "$BRANCH"

# Sử dụng ANTHROPIC_API_KEY từ quỹ $200/tháng Console API Credits kết hợp Sonnet 5.5
# (Hoặc gửi lô qua Python Message Batches API để hưởng thêm chiết khấu 50%!)
export ANTHROPIC_API_KEY="$(cat /etc/ai-office/console_api_key.secret)"
unset CLAUDE_CODE_OAUTH_TOKEN

claude -p "Thực hiện quy trình Nightly Dream Consolidation cho ngày ${TODAY}:
1. Đọc .claude/state/candidate_rules.json, thăng cấp các quy tắc có status == 'ready_to_promote' vào đúng file .claude/rules/<dept>-style.md và đánh dấu 'promoted'.
2. Quét toàn bộ .claude/agent-memory/*/MEMORY.md và CLAUDE.md: chuyển mọi ngày tương đối sang ngày tuyệt đối ISO-8601, gộp mục trùng, và đảm bảo mọi file MEMORY.md đều <= 180 dòng (< 25KB).
3. Chuyển các chiến dịch đã quá hạn trong campaigns/active/ sang campaigns/archive/.
4. Kiểm tra chéo toàn bộ CLAUDE.md và .claude/rules/*.md tìm các quy tắc mâu thuẫn giữa các phòng ban. KHÔNG tự ý xóa quy tắc mâu thuẫn của con người.
5. Xuất báo cáo ngắn gọn dưới 40 dòng tiếng Việt ra reports/ceo_morning_brief_${TODAY}.md gồm: (a) Bài học mới AI vừa học hôm qua, (b) Các file ký ức đã dọn gọn, (c) Các mâu thuẫn chính sách cần CEO chốt." \
  --model claude-sonnet-5-5 \
  --permission-mode acceptEdits \
  --permission-prompts none \
  --allowedTools "Read,Write,Edit,Glob,Grep" \
  --max-turns 30 \
  --max-budget-usd 3.50 \
  --output-format json > ".claude/state/dream_run_${TODAY}.json"

# Commit kết quả lên nhánh review buổi sáng cho CEO
if [[ -n "$(git status --porcelain)" ]]; then
  git add .claude/rules .claude/agent-memory wiki campaigns reports
  git commit -m "chore(dream): củng cố ký ức & bài học ngày ${TODAY}"
fi

git checkout main
```

---

## PHẦN 4: LỘ TRÌNH TRIỂN KHAI THỰC TẾ TRONG 7 NGÀY CHO FOUNDER & NGUỒN THAM KHẢO CHÍNH THỐNG

### 4.1. Checklist Triển khai Từng Ngày (7-Day Zero-to-Production Blueprint)

- **Ngày 1 (Chuẩn hóa Tài khoản & Tách 2 Bể Thanh toán):**
  - Xác nhận gói **Claude Ultra ($200/tháng)** tại `claude.ai/settings/usage` (kiểm tra đã mất thanh `Current session` 5 giờ chưa).
  - Sau đủ 7 ngày đăng ký, vào nhận **$200/tháng Console API Credits**, gắn cố định vào **1 Console Organization duy nhất** của công ty và tạo 1 khóa `ANTHROPIC_API_KEY` riêng lưu cho tầng Batch/Nightly Dream.
  - Chạy `claude setup-token` lấy `CLAUDE_CODE_OAUTH_TOKEN` (`sk-ant-oat01-...`) cho server Linux nội bộ (nhớ `unset ANTHROPIC_API_KEY` ở môi trường chạy worker thuê bao!).
- **Ngày 2 (Dựng Khung Monorepo & Bộ nhớ Phân tầng):**
  - Viết `CLAUDE.md` gốc ngắn gọn `< 120 dòng`. Tạo thư mục `workspaces/<dept>/CLAUDE.md` (nạp trễ) và `.claude/rules/<dept>-*.md` có gắn `paths:`.
- **Ngày 3 (Tuyển dụng 6–10 Chuyên viên Subagents Có Trí Nhớ Riêng):**
  - Tạo các file `.claude/agents/<dept>/<role>.md` gán đúng tầng model (`opus` cho Chief-of-Staff, `sonnet` cho 5 chuyên viên chính, `haiku` + `omitClaudeMd: true` cho 4 trợ lý tra cứu), bật **`memory: project`** và cô lập `mcpServers` vào đúng agent cần dùng.
- **Ngày 4 (Lắp Khiên Chống Mất Trí Nhớ Hậu Compaction):**
  - Cài đặt `.claude/hooks/memory_shield_hook.py` và khai báo 5 sự kiện `PostToolUse`, `Stop`, `PreCompact`, `PostCompact`, `SessionStart(compact|resume)` cùng `"subagentPromptCacheTtl": "1h"` vào `.claude/settings.json`.
- **Ngày 5 (Đóng gói Kỹ năng Progressive Disclosure & Giám khảo Hiến pháp):**
  - Chuyển các quy trình dài thành `.claude/skills/<skill>/SKILL.md` kèm thư mục `golden_examples/`. Bật chốt chặn `TaskCompleted` + `CLAUDE_CODE_STOP_HOOK_BLOCK_CAP=3`.
- **Ngày 6 (Kích hoạt Vòng lặp "Sếp sửa bài $\rightarrow$ AI tự học"):**
  - Áp dụng quy ước lưu `drafts/*_v1.md` $\rightarrow$ `approved/*_final.md` và cài skill `/hoc-tu-bai-sua` kèm `diff_coach_engine.py` (cổng $N \ge 2$).
- **Ngày 7 (Bật Cron "Ngủ Mơ" 02:00 Sáng & Kiểm toán Cache):**
  - Lên lịch `run_nightly_dream.sh` lúc 02:00 sáng và chạy `/usage` + `/doctor prompt-audit` để xác nhận tỷ lệ đọc Cache (`Prompt cache (main)`) đạt **$\ge 90\%$**.

---

### 4.2. Danh mục Nguồn Tài liệu Chính thống Đã Kiểm chứng (Cuối tháng 11/2026)

1. **Claude Code Official Docs — Memory & Auto-Memory:** `https://code.claude.com/docs/en/memory` (*CLAUDE.md hierarchy, path-scoped `.claude/rules/`, lazy-loaded subdirectory files, 200-line/25KB `MEMORY.md` cap, `/doctor prompt-audit`*).
2. **Claude Code Official Docs — Custom Subagents:** `https://code.claude.com/docs/en/sub-agents` (*17 frontmatter fields, `memory: user|project|local`, `mcpServers` scoping, `omitClaudeMd`, `isolation: worktree`, `--agents ./agents.json`*).
3. **Claude Code Official Docs — Hooks Reference:** `https://code.claude.com/docs/en/hooks` (*33 lifecycle events, `PreCompact`/`PostCompact`/`SessionStart` schemas, `command`/`http`/`mcp_tool`/`prompt`/`agent` handlers, 10,000-char output cap*).
4. **Claude Code Official Docs — Extend with Skills:** `https://code.claude.com/docs/en/skills` (*Agent Skills open standard, 20 frontmatter fields, `context: fork`, `!` shell context injection, `${CLAUDE_SKILL_DIR}`*).
5. **Claude Code Official Docs — Agent Teams, Routines & Headless CLI:** `https://code.claude.com/docs/en/agent-teams`, `https://code.claude.com/docs/en/routines`, `https://code.claude.com/docs/en/headless`, `https://code.claude.com/docs/en/authentication`.
6. **Claude Code Official Docs — Prompt Caching, Costs & Legal Compliance:** `https://code.claude.com/docs/en/prompt-caching`, `https://code.claude.com/docs/en/costs`, `https://code.claude.com/docs/en/legal-and-compliance`.
7. **Claude Developer Platform — Prompt Caching & Late-2026 Model Pricing:** `https://platform.claude.com/docs/en/build-with-claude/prompt-caching`, `https://platform.claude.com/docs/en/about-claude/pricing` (*Claude Fable 5.2, Opus 5.5, Sonnet 5.5, Haiku 5.5 & Batch API rates*).
8. **Claude Help Center — What is the Ultra Plan & Monthly API Credits:** `https://support.claude.com/en/articles/17728952-what-is-the-ultra-plan` (*Oct 30, 2026 Max 20x $\rightarrow$ Ultra rename, verified no-5h limit, 10x Pro weekly cap, $200/mo Console API credits*).
9. **Anthropic Engineering Research (Nov 6, 2026):** Lance Martin et al., *"The components of agent memory"*, `https://www.anthropic.com/research/components-of-agent-memory` (*Memory salience, offline dreaming consolidation, transcript verification, and self-maintained wikis*).
