# Báo Cáo Kiểm Toán Mã Nguồn & Khảo Sát Kiến Trúc Điều Phối Đa Tác Tử (Track 1: Multi-Agent "AI Office" Orchestrators 2026)

**Đối tượng thiết kế:** Founder Việt Nam xây dựng "Văn phòng AI" đa phòng ban (**Marketing, Content, Research, Strategy**) vận hành trên gói thuê bao **Claude 20x (Max/Ultra)**, cần giải quyết triệt để hội chứng **"mất trí nhớ" (forgetting / context drop)** từng gặp phải trên **MausBot (`OpenMausBot`)**.  
**Phương pháp nghiên cứu:** Kiểm toán trực tiếp mã nguồn TypeScript/SQL thực tế của 4 kho mã nguồn (`OpenMausBot`, `openmausbot-teams`, `paperclipai/paperclip`, `paperclipai/companies`), kiểm chứng thực nghiệm hành vi bộ lọc tiếng Việt trên `node:sqlite` FTS5 + Unicode Regex, và khảo sát toàn cảnh hệ sinh thái điều phối năm 2026 hậu chính sách khóa OAuth bên thứ ba của Anthropic (04/04/2026).

---

## Tóm Tắt Điều Hành (Executive Summary)

1. **Vì sao OpenMausBot "quên sạch" kiến thức trong môi trường đa phòng ban tiếng Việt?**  
   Hiện tượng mất trí nhớ trên `OpenMausBot` **không phải lỗi của mô hình Claude**, mà là hệ quả cộng hưởng của **5 quyết định kiến trúc & 6 lỗi xử lý tiếng Việt chí mạng ngay trong tầng mã nguồn TypeScript**:
   - **Tắt cứng bộ nhớ gốc của Claude Code & áp trần ngân sách cực hẹp:** Khi spawn `claude` CLI ở chế độ mặc định (`isolated = true`), `OpenMausBot` truyền `CLAUDE_CODE_DISABLE_AUTO_MEMORY="1"` (`server/drivers/claude-own-memory.ts:13`) và `--setting-sources project`, vô hiệu hóa hoàn toàn auto-memory gốc của Claude Code để thay bằng `MEMORY.md` riêng bị giới hạn cứng `MEMORY_MAX_LINES = 200` / `MEMORY_MAX_BYTES = 24_000` (`server/workspace.ts:30-31`). Khi vượt trần, dữ liệu cũ bị đẩy sang `memory/archive.md` — file nằm trong danh sách cấm `NOT_RECALLED = new Set(["MEMORY.md", "memory/archive.md"])` (`server/recall.ts:33`), tức **không bao giờ được tự động gợi nhớ lại**.
   - **Bẫy cô lập hội thoại phụ (`Thread-Scoped Memory Silo`):** Trong `server/thread-notes.ts:44-52`, chỉ duy nhất luồng chat 1:1 đầu tiên (`memoryHomeThread`) được ghi vào `MEMORY.md`. Mọi cuộc chat 1:1 mới ("New chat" cho từng chiến dịch/chủ đề) đều bị giam vào `memory/threads/<threadId>.md` (`12,000` bytes), **không được đánh chỉ mục SQLite FTS5, không được auto-recall sang luồng khác, và bị loại khỏi tiến trình `capture` + `dream`** (`server/index.ts:5089`).
   - **6 lỗi xử lý Unicode tiếng Việt & từ ghép đa âm tiết (đã kiểm chứng thực nghiệm):** Không chuẩn hóa `.normalize("NFC")` khiến văn bản tiếng Việt hệ NFD (từ macOS, PDF, bộ gõ dựng sẵn/tổ hợp) làm regex `/^[\p{L}\p{N}]+$/u` trả về `false` cho **100% từ có dấu** (liệt hoàn toàn auto-recall!); danh sách `STOP_WORDS` chỉ có tiếng Anh kết hợp trần `16` âm tiết (`server/message-db.ts:771`) cắt cụt câu tiếng Việt sau ~8 từ ghép; `topicWords` (`server/memory-topics.ts:59`) xóa sạch mọi âm tiết 2 ký tự (`"dự"`, `"án"`, `"kế"`, `"tỷ"`, `"lệ"`, `"số"`); SQLite `unicode61` không gộp dấu `đ, ê, ô, ơ, ư, ă`; `TeamMemory.search` dùng `terms.every()` (`server/team-memory.ts:320`) trả về `0` kết quả nếu câu hỏi chứa hư từ (`"là"`, `"gì"`); và bộ quy tắc dọn dẹp ban đêm `PERSON_RULE` / `ALWAYS_CORE` chỉ khớp tiếng Anh nên tự động bốc các quy tắc tiếng Việt (`"Luôn luôn..."`, `"Không bao giờ..."`) ném ra khỏi `MEMORY.md` lúc 3 giờ sáng!
   - **Xung đột phiên trong phòng họp chung (`Group Rooms`) trên cùng 1 gói Claude 20x:** Mặc định `roomMemoryCapture = false` (bot không học gì từ phòng chung) và `roomSessions = false` (mỗi lượt nói là phiên tạm thời chỉ nhìn thấy 30 tin nhắn chữ gần nhất). Ngay cả khi bật `roomSessions = true`, toàn bộ các bot dùng chung một instance `"claude"` sẽ giết tiến trình ấm (warm process) của nhau trong `RoomContextTracker.dispatched` (`server/room-context.ts:84`) và làm điều kiện `spokeLast` (`server/host/room-sessions.ts:275,305`) luôn sai khi Bot B nói nối tiếp Bot A — ép tạo phiên mới liên tục!

2. **Paperclip AI (`paperclipai/paperclip`) giải quyết được gì và vẫn còn điểm mù nào?**
   - **Ưu thế vượt trội:** Paperclip là **Control Plane quản trị doanh nghiệp thực thụ** trên PostgreSQL (Org Chart phân cấp, chuỗi mục tiêu `Mission -> Goal -> Project -> Issue`, khóa nguyên tử `409 Conflict` chống 2 bot giẫm chân nhau, Governance/Approvals, theo dõi chi phí). Adapter `claude_local` gọi trực tiếp binary `claude` chính thức (hợp lệ 100% với gói Claude 20x), **giữ nguyên auto-memory gốc của Claude Code và tự nạp `CLAUDE.md`**.
   - **Điểm mù cần gia cố:** Phiên làm việc của Paperclip (`agent_task_sessions`) được khóa cứng theo bộ bốn `(company_id, agent_id, adapter_type, task_key)` với `task_key = issueId`. Khi đóng Issue `#101` để sang Issue `#102`, Claude khởi tạo phiên mới hoàn toàn. Tài liệu `issue_documents` cũng gắn 1-1 với từng Issue (`issue_documents_document_uq`). Do đó, **nếu không thiết lập một Shared Project Workspace (`cwd` chung chứa `CLAUDE.md` + kho tri thức Markdown chuẩn hóa NFC)**, ngay cả Paperclip cũng sẽ "quên" tri thức liên chiến dịch! Ngoài ra, tính năng đăng nhập `claude setup-token` trên giao diện web của Paperclip **chủ động chặn lỗi HTTP `503` khi chạy ở môi trường `local` hoặc `ssh` không có sandbox** (`setup-token-transport-binding.ts:407-411`), đòi hỏi quy trình xác thực CLI trực tiếp trên VPS.

3. **Ranh giới sống còn hậu lệnh cấm OAuth ngày 04/04/2026 của Anthropic:**
   - Từ 04/04/2026, mọi công cụ trích xuất OAuth token từ gói Claude Pro/Max/20x để gọi trực tiếp REST API hoặc Python/TS SDK (**OpenClaw** chế độ OAuth cũ, **CrewAI**, **LangGraph**, **Agency Swarm**, **MetaGPT**, **n8n** node Anthropic mặc định) đều bị chặn sử dụng hạn mức thuê bao (hoặc bị khóa tài khoản).
   - Chỉ các hệ điều phối **spawn trực tiếp tiến trình `claude` CLI chính thức (`claude -p` / ACP)** như **Paperclip (`claude_local`)**, **Rowboat (qua ACP `Code Mode` / `Spaces`)**, **OpenMausBot (`claudeAgent`)**, hoặc **`claude-office`** (lớp hiển thị qua Claude Code Hooks) mới khai thác hợp pháp 100% sức mạnh gói **Claude 20x**.

---

## Phần 1: Kiểm Toán Mã Nguồn OpenMausBot (`milind-soni/OpenMausBot`) & `openmausbot-teams`

### 1.1. Kiến trúc Bộ nhớ, Các Hằng Số Trần Ngân Sách & Cơ Chế Đẩy Tràn (`Eviction`)

Trong `OpenMausBot`, mỗi nhân sự AI (`botId`) có một thư mục làm việc độc lập tại `~/.openmausbot/workspaces/<botId>/`. Bộ nhớ không phải một cơ sở dữ liệu tri thức thống nhất mà bị chia cắt thành **5 lớp riêng biệt** với các trần cắt cụt rất gắt gao trong mã nguồn:

| Lớp bộ nhớ | Đường dẫn lưu trữ | Hằng số giới hạn trong mã nguồn | Tệp nguồn & Dòng lệnh | Hành vi nạp vào ngữ cảnh (Prompt Loading) |
| :--- | :--- | :--- | :--- | :--- |
| **1. Core Memory (`MEMORY.md`)** | `<workspace>/MEMORY.md` | `MEMORY_MAX_LINES = 200`<br>`MEMORY_MAX_BYTES = 24_000`<br>`MEMORY_ENTRY_MAX_CHARS = 1_000`<br>`MEMORY_ENTRY_MAX_LINES = 20` | `server/workspace.ts:30-31`<br>`server/memory-store.ts:36-37` | Nạp tự động mỗi lượt vào phần `volatile` (`<system-reminder>`), **chỉ khi luồng không bị thread-scoped** (hoặc chỉ đọc 1 chiều). |
| **2. Thread Notes (Ghi chú luồng lẻ)** | `<workspace>/memory/threads/<threadId>.md` | `THREAD_NOTES_MAX_LINES = 100`<br>`THREAD_NOTES_MAX_BYTES = 12_000` | `server/thread-notes.ts:15-16` | **Cô lập tuyệt đối:** Chỉ nạp trong đúng 1 `threadId` đó; các luồng khác, phòng họp chung và FTS5 hoàn toàn mù! |
| **3. Topic Files & Daily Logs** | `<workspace>/memory/<topic>.md`<br>`<workspace>/memory/log/YYYY-MM-DD.md` | `TOPIC_INDEX_MAX_TOPICS = 40`<br>`TOPIC_INDEX_MAX_CHARS = 2_000` | `server/memory-topics.ts:7-8` | **Không bao giờ tự nạp nội dung.** Prompt chỉ nhận danh sách tiêu đề tối đa 40 file (`2,000` ký tự); muốn đọc phải trúng `auto-recall` hoặc bot tự gọi tool đọc file. |
| **4. Archive (`archive.md`)** | `<workspace>/memory/archive.md` | Không giới hạn dung lượng đĩa | `server/workspace.ts:423-446`<br>`server/recall.ts:33` | **Nghĩa địa dữ liệu:** Nằm trong `NOT_RECALLED` — không nạp vào prompt và **bị cấm khỏi auto-recall**. |
| **5. Team Memory (Bộ nhớ chung toàn đội)** | `~/.openmausbot/team-memory.json` (hoặc DB) | `TEAM_MEMORY_PROMPT_MAX_BYTES = 6_000`<br>`TEAM_MEMORY_NAME_MAX = 120`<br>`TEAM_MEMORY_DETAIL_MAX = 600` | `server/team-memory.ts:19-21` | Chỉ nạp các mục có `status === "accepted"`. Cắt cụt âm thầm ngay khi tổng độ dài vượt `~5,800` bytes (`+ 200 > 6_000`). |
| **6. Auto-Recall (`<recalled-context>`)** | Truy vấn từ SQLite `messages.db` (`memory_fts` + `messages_fts`) | `MEMORY_HITS = 4`<br>`CONVERSATION_HITS = 4`<br>`RECALL_MAX_CHARS = 6_000` | `server/recall.ts:29-31` | Chèn tối đa 4 đoạn ghi chú + 4 đoạn hội thoại cũ vào `<recalled-context>` đầu lượt nói của user. |

#### A. Cơ chế đẩy tràn `makeRoom()` và "Hố đen" `memory/archive.md`
Khi `MEMORY.md` chạm ngưỡng `200` dòng hoặc `24,000` bytes (~6.000 tokens — chỉ tương đương 3–4 trang brief chiến dịch Marketing tiếng Việt có dấu UTF-8 vốn tốn 2–3 bytes/ký tự!), hàm `updateMemory` gọi `makeRoom()` trong `server/workspace.ts:423-446`:
1. Thứ tự trục xuất (`evictable` trong `server/memory-entries.ts:88-115`): Xóa các dòng gạch ngang (`~~struck~~`) trước -> các dòng hết hạn (`expires: YYYY-MM-DD`) -> **các ghi chú đang sống cũ nhất (`oldest live dated entries`)** trừ khi khớp biểu thức chính quy `ALWAYS_CORE`.
2. Các mục bị trục xuất được ghi nối đuôi vào `memory/archive.md`.
3. **Điểm chí mạng nằm ở `server/recall.ts:33`:**
   ```ts
   const NOT_RECALLED = new Set(["MEMORY.md", "memory/archive.md"]);
   ```
   Tác giả đưa `MEMORY.md` vào `NOT_RECALLED` vì nghĩ nó đã có sẵn trong prompt, nhưng lại đưa luôn cả `memory/archive.md` vào tập hợp này để "tránh lôi lại kiến thức cũ". Hệ quả là: **ngay khoảnh khắc một định hướng thương hiệu hay insight khách hàng bị đẩy từ `MEMORY.md` sang `memory/archive.md` do hết chỗ 200 dòng, nó biến mất khỏi cả system prompt lẫn cơ chế `auto-recall`!** Nếu người dùng không chủ động nhắc bot chạy công cụ `session_search`, thông tin đó coi như bị xóa vĩnh viễn.

#### B. Cái bẫy chết người nhất: `Thread-Scoped Memory` (`server/thread-notes.ts`)
Rất nhiều người dùng (đặc biệt là Founder làm Marketing/Strategy) có thói quen bấm **"New Chat"** với cùng một bot (ví dụ `CMO` hoặc `Content Lead`) cho mỗi chiến dịch mới để giữ giao diện gọn gàng. Trong `OpenMausBot`, hành động này kích hoạt cơ chế cô lập trong `server/thread-notes.ts:44-52`:
- Mỗi bot chỉ có **duy nhất một `memoryHomeThread`** (mặc định là luồng chat 1:1 đầu tiên được tạo từ lúc cài bot, trừ khi người dùng bấm thủ công *"Set as main thread"* trên UI).
- Mọi luồng chat 1:1 thứ hai trở đi đều trả về `threadScoped(botId, threadId) === true`!
- Khi `threadScoped === true`:
  1. Công cụ `memory_update` bị chuyển hướng ghi vào `memory/threads/<threadId>.md` thay vì `MEMORY.md` (trừ khi bot cố tình truyền tham số `scope: "shared"`, điều rất hiếm xảy ra tự động).
  2. File `memory/threads/<threadId>.md` **không được đánh chỉ mục vào bảng `memory_fts`** (`server/message-db-memory-index.ts` chỉ quét các file `.md` cấp 1 trong `memory/` và `memory/log/`, bỏ qua thư mục con `memory/threads/`!).
  3. Tại `server/index.ts:5089`, cả hai tiến trình tự động học ngầm (`capture` sau khi nghỉ chat và `dream` lúc 3 giờ sáng) đều có điều kiện chặn cứng:
     ```ts
     if (!threadScoped(botId, threadId)) { /* mới cho phép chạy capture và dream vào MEMORY.md */ }
     ```
  **Hệ quả thực tế:** Nếu Founder bàn bạc suốt 3 tiếng về "Chiến lược Ra mắt Sản phẩm Q4" trong một cửa sổ chat mới với bot Chiến lược, sau đó mở một cửa sổ chat khác (hoặc vào Phòng Họp Chung) hỏi lại về Q4 — **bot hoàn toàn không biết cuộc thảo luận đó từng tồn tại!**

#### C. Ngân sách `TeamMemory` (`6,000` bytes) & Trạng thái treo `"proposed"`
Trong `server/team-memory.ts:19-21`, bộ nhớ dùng chung giữa các phòng ban có trần `TEAM_MEMORY_PROMPT_MAX_BYTES = 6_000` (~1.500 tokens cho toàn công ty!). Nguy hiểm hơn:
- Khi một bot dùng tool `propose_team_memory` để chia sẻ quyết định liên phòng ban, bản ghi mới mang trạng thái `status: "proposed"` (`server/team-memory.ts:197-217`).
- Hàm dựng prompt `formatForPrompt()` (`server/team-memory.ts:334`) **chỉ lấy các bản ghi `status === "accepted"`**! Nếu Founder không vào giao diện duyệt tay từng đề xuất, các phòng ban khác không bao giờ nhìn thấy tri thức đó.
- Ngay cả khi đã `"accepted"`, vòng lặp nối chuỗi kiểm tra `if (used + block.length + 200 > TEAM_MEMORY_PROMPT_MAX_BYTES) break;` (`server/team-memory.ts:365`) — mọi ghi chú không được ghim (`pinned`) vượt quá ~5.800 bytes bị cắt bỏ không báo trước.

#### D. Vòng đời Upkeep (`captureQuietMs`, `tidy`, `dream`) & Nén hội thoại (`Compaction`)
- **Memory Capture (`server/memory-capture.ts` & `server/memory-upkeep.ts`):** Khi cuộc hội thoại im lặng đủ `captureQuietMs = 120_000` ms (2 phút, cấu hình tại `server/config.ts:594`) hoặc tích lũy đủ `CAPTURE_MAX_TURNS = 6` lượt chưa trích xuất, hệ thống gọi mô hình phụ trích xuất sự kiện vào `MEMORY.md` hoặc `memory/<topic>.md`.
- **Nightly Tidy & Dream (`server/memory-organize.ts`, `server/memory-dream.ts`):** Chạy mặc định vào `tidyHour = 3` (3 giờ sáng). `organize` gom các dòng trong `MEMORY.md` đẩy sang `memory/<topic>.md` (gây mất khả năng tự nạp vào prompt!), còn `dream` đọc nhật ký các cuộc trò chuyện trong ngày để đúc kết thêm ghi chú.
- **Conversation Compaction (`server/host/conversation-compaction.ts`, `server/compaction-summary.ts`, `server/context-rebuild.ts`):**
  - Khi token đầu vào chạm `DEFAULT_COMPACT_AT = 0.8` (80% cửa sổ ngữ cảnh, mặc định `200,000` tokens -> nén ở `160,000` tokens) hoặc lỗi `prompt is too long` (`server/too-long.ts`), `OpenMausBot` sinh bản tóm tắt tối đa `16,000` ký tự (`SUMMARY_INPUT_BUDGET_BYTES = 80_000`) và **hủy phiên Claude hiện tại**.
  - Khi dựng lại ngữ cảnh cho phiên mới (`buildConversationContext` trong `server/context-rebuild.ts:22-35`), nó chỉ lấy tối đa `DEFAULT_REBUILD_BYTES = 24_000` bytes và `maxMessages = 40` tin nhắn gần nhất, trong đó lịch sử gọi công cụ bị ép xuống `REPLAY_TOOL_LINE_CAP = 20` dòng tiêu đề cụt ngủn (120 ký tự/dòng) và **xóa sạch 100% kết quả trả về của công cụ (`tool outputs` — bao gồm toàn bộ nội dung tài liệu nghiên cứu, bảng số liệu web search vừa đọc ở các lượt trước!)**.

---

### 1.2. Sáu (06) Lỗi Xử Lý Tiếng Việt Chí Mạng Trong Auto-Recall & Phân Tách Từ (Đã Kiểm Chứng Thực Nghiệm)

Chúng tôi đã kiểm tra trực tiếp mã nguồn bộ tìm kiếm trong `server/message-db.ts`, `server/recall.ts`, `server/memory-topics.ts`, `server/cjk-search.ts`, `server/team-memory.ts` và chạy thực nghiệm trực tiếp với module `node:sqlite` (SQLite FTS5 `unicode61`) trên môi trường Linux. Kết quả phơi bày **6 lỗi ngôn ngữ học nghiêm trọng** khiến tiếng Việt bị tê liệt trên `OpenMausBot`:

#### Lỗi 1: Không chuẩn hóa `.normalize("NFC")` — Liệt hoàn toàn 100% từ có dấu ở chuẩn Unicode tổ hợp (`NFD`)
Trong tiếng Việt, dữ liệu copy từ macOS Finder/Notes, file PDF thiết kế, Google Docs xuất ra hoặc một số bộ gõ thường nằm ở dạng **Unicode NFD** (ký tự gốc + dấu thanh tổ hợp thuộc lớp `\p{M}`, ví dụ `"chiến"` gồm `e` + `\u0302` + `\u0301`).
- Tại `server/message-db.ts:758`, hàm tách từ truy vấn `recallTerms(text)` viết:
  ```ts
  const cleaned = text.toLowerCase().replace(/[^\p{L}\p{N}\s]+/gu, " ");
  ```
  Và tại `server/message-db.ts:741`, hàm dựng toán tử FTS5 `recallMatchTerm(term)` kiểm tra:
  ```ts
  function recallMatchTerm(term: string): string | null {
    if (!/^[\p{L}\p{N}]+$/u.test(term)) return null;
    return term.length >= 5 ? `${term}*` : `"${term}"`;
  }
  ```
- **Chuyện gì xảy ra với chuỗi tiếng Việt NFD?**
  1. Trong `cleaned`, dấu thanh tổ hợp `\p{M}` **không thuộc `\p{L}` (Letter) hay `\p{N}` (Number)**, nên `.replace(/[^\p{L}\p{N}\s]+/gu, " ")` **xóa sạch mọi dấu thanh và biến chúng thành dấu cách**! Chuỗi NFD `"Chiến lược thương hiệu"` bị xé nát thành `["chi", "n", "l", "c", "th", "ng", "hi", "u"]`!
  2. Tệ hơn nữa, nếu một chuỗi NFD đi thẳng vào `recallMatchTerm(term)` hoặc `topicWords(text)` (`text.toLowerCase().split(/[^\p{L}\p{N}]+/u)` tại `server/memory-topics.ts:57`), biểu thức `/^[\p{L}\p{N}]+$/u.test(term)` trả về **`false` (`null`) cho 100% từ có dấu**! Khi toàn bộ từ bị trả về `null`, `ftsQuery` bằng `null` và **Auto-Recall tắt ngấm hoàn toàn!**

#### Lỗi 2: `STOP_WORDS` & `RECALL_FILLER` thuần tiếng Anh + Trần cứng `16` âm tiết (`server/message-db.ts:721,751,771`)
- `OpenMausBot` có bộ xử lý riêng cho tiếng Trung/Nhật (`server/cjk-search.ts` dùng bigram cho `\p{Script=Han}`), và có tập `STOP_WORDS` + `RECALL_FILLER` rất kỹ cho tiếng Anh (`"the"`, `"what"`, `"should"`, `"please"`, `"about"`, v.v.). **Nhưng tiếng Việt có 0 hư từ nào được lọc!**
- Tiếng Việt là ngôn ngữ đơn lập phân tiết: mỗi từ ghép gồm 2–3 âm tiết cách nhau bởi khoảng trắng (ví dụ `"khách hàng mục tiêu"` = 4 tokens).
- Tại `server/message-db.ts:771`, hàm `recallTerms` cắt cứng:
  ```ts
  return out.slice(0, 16);
  ```
- Với một câu giao việc bình thường của Founder:  
  *"Hãy kiểm tra lại cho anh những thông tin quan trọng của bản **kế hoạch truyền thông thương hiệu quý bốn năm nay**"*  
  16 vị trí đầu tiên bị nuốt trọn bởi: `["hãy", "kiểm", "tra", "lại", "cho", "anh", "những", "thông", "tin", "quan", "trọng", "của", "bản", "kế", "hoạch", "truyền"]`!  
  Toàn bộ phần từ khóa cốt lõi phía sau (**`"thông"`, `"thương"`, `"hiệu"`, `"quý"`, `"bốn"`, `"năm"`, `"nay"`**) **bị vứt bỏ hoàn toàn khỏi truy vấn tìm kiếm ký ức!**

#### Lỗi 3: Bẫy `MIN_TERMS_FOR_TWO = 5` kết hợp nhiễu hư từ tiếng Việt (`server/recall.ts:32,71-75`)
- Trong `server/recall.ts:32,71-75`, khi câu hỏi của người dùng sinh ra từ `5` âm tiết trở lên (`terms.length >= MIN_TERMS_FOR_TWO`), bộ xếp hạng hậu kiểm (`matchedRecallTerms`) bắt buộc đoạn ký ức phải chứa **ít nhất 2 từ khóa trùng khớp** mới được giữ lại.
- Do SQLite FTS5 chạy truy vấn nối bằng toán tử `OR` và chỉ lấy tối đa `MEMORY_HITS = 4` và `CONVERSATION_HITS = 4` kết quả đầu tiên theo điểm BM25 (`server/recall.ts:29-30`), các hư từ tiếng Việt xuất hiện dày đặc như `"của"`, `"cho"`, `"trong"`, `"những"`, `"với"` đẩy các đoạn hội thoại rác lên chiếm hết 4 slot đầu tiên, làm rớt các đoạn ghi chú chuyên môn thực sự.

#### Lỗi 4: SQLite FTS5 `unicode61` không gộp dấu các nguyên âm mũ/móc tiếng Việt (`đ, ê, ô, ơ, ư, ă`)
Tại `server/message-db.ts:207` và `server/message-db-memory-index.ts:35`, bảng FTS5 được khởi tạo với `tokenize='unicode61'` (mặc định `remove_diacritics=1`). Kiểm chứng thực nghiệm trên `node:sqlite` cho thấy:
- `remove_diacritics=1` chỉ bóc dấu thanh sắc/huyền/hỏi/ngã/nặng, **NHƯNG KHÔNG gộp các chữ cái biến thể của tiếng Việt (`đ`, `ê`, `ô`, `ơ`, `ư`, `ă`) về chữ Latin gốc (`d`, `e`, `o`, `u`, `a`)**!
- Ví dụ thực nghiệm đã chạy: Truy vấn `"chien"*` hoặc `"dat"*` (khi người dùng gõ không dấu hoặc tên file slug `chien-luoc-q4.md`, `doi-tac-dat-viet.md`) trả về **`0` kết quả** đối với văn bản chứa `"Chiến lược"` hay `"Đạt Việt"`! Thêm vào đó, `recallMatchTerm` chỉ gắn toán tử tiền tố `*` cho từ dài `>= 5` ký tự (`term.length >= 5`), trong khi **>75% âm tiết tiếng Việt chỉ dài 2–4 ký tự** (`"quý"`, `"vốn"`, `"giá"`, `"bán"`, `"kênh"`, `"mẫu"`).

#### Lỗi 5: `topicWords()` xóa sổ 100% âm tiết tiếng Việt dài 2 ký tự (`server/memory-topics.ts:59`)
Khi chọn đoạn văn trong các file `memory/<topic>.md` để nạp vào ngữ cảnh, hàm `topicWords` viết:
```ts
export function topicWords(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(word => word.length >= (hasCjk(word) ? 2 : 3) && !TOPIC_STOP.has(word));
}
```
Vì tiếng Việt dùng chữ Quốc ngữ (Latin, `hasCjk(word) === false`), điều kiện `word.length >= 3` **loại bỏ sạch sẽ toàn bộ các âm tiết 2 chữ cái cực kỳ quan trọng trong kinh doanh tiếng Việt**: `"dự"`, `"án"`, `"kế"`, `"tỷ"`, `"lệ"`, `"số"`, `"mỹ"`, `"đồ"`, `"cổ"`, `"sự"`, `"vụ"`, `"lễ"`, `"tết"`, `"ấm"`, `"ăn"`, `"ở"`, `"in"`, `"ai"`! Một file chủ đề mang tên `"Dự án Mỹ Phẩm"` (`du-an.md`) bị rút rỗng từ khóa `"dự"` và `"án"` về **con số 0**!

#### Lỗi 6: `TeamMemory.search` dùng `.every()` & Các Regex bảo vệ ký ức thuần tiếng Anh
1. **Tìm kiếm Team Memory (`server/team-memory.ts:320`):** Khi bot chạy `session_search(scope="team", query="quy chuẩn màu sắc thương hiệu là gì")`, hàm `search` kiểm tra `terms.every(term => words.has(term))` (phép `AND` tuyệt đối mọi âm tiết!). Chỉ cần trong câu truy vấn có chữ `"là"` hoặc `"gì"` không nằm trong bản ghi ngắn gọn của Team Memory, kết quả trả về ngay lập tức là **`[]` (rỗng)**!
2. **Trục xuất nhầm quy tắc sống còn lúc 3 giờ sáng (`server/memory-organize.ts:14` & `server/memory-entries.ts:9`):**
   - Trong `server/memory-entries.ts:9`, hằng số bảo vệ ghi chú không bao giờ bị đẩy sang `archive.md` là:
     ```ts
     const ALWAYS_CORE = /\b(always|never|must|do not|don't|prefer|rule|important)\b/i;
     ```
   - Trong `server/memory-organize.ts:14`, biểu thức giữ lại quy tắc cá nhân trong `MEMORY.md` khi dọn dẹp ban đêm (`tidy` lúc 3h sáng) là:
     ```ts
     const PERSON_RULE = /\b(always|never|from now on|every time|prefer|call me|timezone|pronoun|tone|style)\b/i;
     ```
   - Một quy tắc bằng tiếng Việt do Founder dặn kỹ: *"Luôn luôn xưng hô chuyên nghiệp, không bao giờ dùng từ ngữ phóng đại sai sự thật trong bài quảng cáo Dược mỹ phẩm"* **không khớp bất kỳ từ tiếng Anh nào ở trên**! Kết quả: Đúng 3 giờ sáng, tiến trình `organize` coi đây là dữ liệu sự kiện thông thường và **di chuyển nó ra khỏi `MEMORY.md` sang file phụ `memory/<topic>.md` (không tự nạp)**, hoặc `makeRoom()` thẳng tay tống nó vào `memory/archive.md`!

---

### 1.3. Cơ Chế Spawn `claude` CLI, Biến Môi Trường `OMB_*` & Session Resumption vs Transcript Replay

Trong `server/drivers/claude.ts`, `server/drivers/claude-spawn-contract.ts`, và `server/drivers/claude-own-memory.ts`, `OpenMausBot` điều khiển gói thuê bao Claude 20x bằng cách spawn tiến trình con `claude` ở chế độ streaming JSON qua stdin/stdout:

#### A. Dòng lệnh CLI & Cơ chế cô lập (`isolated = true`)
Mặc định (khi không đặt `OMB_CLAUDE_INHERIT_USER_CONFIG=1`), `ClaudeDriver` khởi chạy binary `claude` với bộ cờ:
```bash
claude -p \
  --output-format stream-json \
  --input-format stream-json \
  --verbose \
  --include-partial-messages \
  --permission-mode <bypassPermissions|default|...> \
  --replay-user-messages \
  --strict-mcp-config \
  --mcp-config <bot-mcp.json> \
  --setting-sources project \
  --settings <bot-settings.json> \
  --append-system-prompt-file <stable-prompt.txt>
```
Cùng các biến môi trường bị ép cứng tại `server/drivers/claude-own-memory.ts` và `server/drivers/claude.ts`:
- `CLAUDE_CODE_DISABLE_AUTO_MEMORY="1"`: **Tắt hoàn toàn cơ chế tự ghi nhớ `~/.claude/projects/.../memory/MEMORY.md` của chính Claude Code**, buộc phụ thuộc 100% vào hệ thống bộ nhớ lỗi tiếng Việt của `OpenMausBot`!
- `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS="1"` và `CLAUDE_CODE_DISABLE_CRON="1"`.
- Loại bỏ `ANTHROPIC_API_KEY` khỏi `env` (khi dùng chế độ đăng nhập subscription) để tránh vô tình trừ tiền API.
- Trong `<bot-settings.json>` (`server/drivers/claude-bot-settings.ts`), `claudeMdExcludes` chặn không cho Claude đọc `~/.claude/CLAUDE.md` và `~/.claude/rules/**` của người dùng máy chủ.

#### B. Tách System Prompt (`stable` vs `volatile`) & Nút thắt `--resume`
Tại `server/drivers/prompt-split.ts`, `OpenMausBot` tách prompt hệ thống thành 2 nửa:
1. **`stable`** (`IDENTITY.md`, `INSTRUCTIONS.md`, hướng dẫn công cụ cố định): Ghi ra file tạm truyền vào `--append-system-prompt-file`.
2. **`volatile`** (`MEMORY.md`, `threadNotes`, `teamMemory`, `recentWork`, thời gian hiện tại): Nhúng vào tin nhắn `user` qua stdin bên trong thẻ `<system-reminder>...</system-reminder>`.
- **Rủi ro mất phiên khi Resume (`server/resume-plan.ts`):** Nếu phiên bản `claude` CLI trên máy không hỗ trợ cờ `--system-prompt-snapshot`, bất kỳ sự thay đổi dù chỉ 1 ký tự trong phần `stable` (ví dụ sửa nhẹ `INSTRUCTIONS.md`, bật/tắt 1 skill hoặc đổi danh sách thành viên phòng ban) sẽ làm lệch mã băm `promptHash`, khiến `OpenMausBot` **hủy bỏ `--resume <sessionId>` và khởi tạo phiên mới từ đầu bằng bản chép lời rút gọn (`24,000` bytes, mất toàn bộ tool outputs)**!

#### C. Sự thật về cấu hình Helper Model (`OMB_HELPER_INSTANCE` / `OMB_HELPER_MODEL`) & Ngốn Quota ngầm
Bảng các biến môi trường `OMB_*` quan trọng trong `server/config.ts`, `server/side-jobs.ts`, `server/room-context-settings.ts`, `server/runtime/handoff-limits.ts`:

| Biến môi trường | Mặc định | Tệp nguồn | Ý nghĩa thực tế & Bẫy tiềm ẩn |
| :--- | :--- | :--- | :--- |
| `OMB_CLAUDE_INHERIT_USER_CONFIG` | `0` (tắt) | `server/drivers/claude.ts` | Đặt `=1` mới bỏ `--strict-mcp-config` và cho phép thừa kế `~/.claude/CLAUDE.md`, MCP cá nhân. |
| `OMB_ROOM_SESSIONS` | `false` | `server/room-context-settings.ts:18` | Bật giữ phiên trong Group Room (nhưng vẫn dính lỗi đụng độ `instanceId` bên dưới!). |
| `OMB_ROOM_COMPACT_AT` | `0.9` | `server/room-context-settings.ts` | Ngưỡng đầy context của Room (chạm 90% là xóa trắng phiên Room, không tóm tắt!). |
| `OMB_HANDOFF_MAX_TURNS` | `300` | `server/runtime/handoff-limits.ts` | Trần số lượt phối hợp bot-sang-bot trong một chuỗi giao việc (`HANDOFF_MAX_FAILURES = 5`). |
| `OMB_HELPER_INSTANCE` / `OMB_HELPER_MODEL` | Không đặt | `server/side-jobs.ts:306` | **BẪY LỚN:** Chỉ dùng làm fallback khi engine chính *không* có hàm `generateText`! Vì `ClaudeDriver` có sẵn `generateReview`, mọi tác vụ ngầm (`capture`, `dream`, `compaction`, đặt tên thread) **vẫn spawn `claude -p --model claude-haiku-5-5 --no-session-persistence`** trong `/tmp/omb-claude-background-*`, âm thầm tiêu thụ hạn mức request của gói Claude 20x! |

---

### 1.4. Group Rooms, Bot-to-Bot Handoffs (`coordinate_bots`), Chief of Staff & Routines — Giải Mã Hiện Tượng "Tam Sao Thất Bản" Giữa Các Phòng Ban

Khi vận hành một quy trình đa phòng ban (ví dụ: `Research` nghiên cứu đối thủ -> chuyển `Strategy` lập định vị -> chuyển `Content` viết chuỗi bài -> `CMO` duyệt trong Group Room), ngữ cảnh trong `OpenMausBot` bị đứt gãy tại **4 nút thắt mã nguồn**:

1. **Group Rooms tắt học ký ức & chạy chế độ mất trí nhớ mặc định (`ephemeral`):**
   - Trong `server/config.ts:621-622`, `features.roomMemoryCapture` mặc định là **`false`**. Mọi quyết định chốt trong phòng họp chung hoàn toàn không được ghi vào bộ nhớ dài hạn của bất kỳ bot nào!
   - Trong `server/room-context-settings.ts:18`, `context.roomSessions` mặc định là **`false`** (`mode: "legacy"`). Mỗi khi một bot được `@mention` trong phòng chung, nó khởi tạo một tiến trình tạm thời (`ephemeral: true`), chỉ được đọc đúng **`GROUP_CONTEXT_MESSAGES = 30` tin nhắn văn bản gần nhất** (`server/admission.ts:23` / `server/host/room-transcript.ts:47`) — toàn bộ lịch sử tra cứu web, đọc tài liệu, phân tích dữ liệu ở lượt trước đều biến mất!
2. **Lỗi kiến trúc nghiêm trọng ngay cả khi bật `roomSessions: true` trên 1 gói Claude 20x:**
   - Giả sử người dùng đã biết và bật `"context": { "roomSessions": true }` trong `config.json`.
   - Tại `server/drivers/claude.ts:743`, `ClaudeDriver` quản lý map tiến trình ấm (`warmSessions`) theo khóa đơn `threadId` (không kèm `botId`!). Đồng thời `RoomContextTracker.dispatched()` (`server/room-context.ts:84`) ghi nhận người nói cuối cùng theo khóa `instanceId` (`"claude"`).
   - Tại `server/host/room-sessions.ts:275,305`, điều kiện để một bot được `--resume` phiên cũ của nó trong phòng họp là:
     ```ts
     const spokeLast = speakers.get(instance.instanceId)?.botId === botId;
     ```
   - Vì cả `CMO`, `Content`, `Research`, `Strategy` đều chạy trên cùng một gói thuê bao Claude 20x nên tất cả đều chung `instance.instanceId === "claude"`! Hệ quả:
     - Lượt 1: `Research` phát biểu -> `speakers.get("claude") = Research`.
     - Lượt 2: `Strategy` phát biểu -> `RoomContextTracker` **bắn tín hiệu giết chết warm process của `Research`**, ghi đè `speakers.get("claude") = Strategy`.
     - Lượt 3: `Research` trả lời lại -> `spokeLast` bằng **`false`**! Hệ thống hủy quyền `--resume` và bắt `Research` tạo phiên mới từ đầu! Trong cuộc thảo luận qua lại giữa 2–4 phòng ban, **100% các lượt xen kẽ đều bị mất warm session!**
   - Chưa hết, khi phiên phòng họp chạm ngưỡng `DEFAULT_ROOM_COMPACT_AT = 0.9`, nó chỉ đơn giản xóa sạch session ID để quay lại đọc 30 dòng chat cuối chứ không hề sinh bản tóm tắt như chat 1:1.
3. **Giao việc Bot-sang-Bot (`coordinate_bots` / Chief of Staff):**
   - Trong `server/bot-link/protocol.ts:37`, gói tin giao việc bị cắt cứng ở `BRIEF_MAX = 12_000` ký tự (trích dẫn trả lời tiếp nối `RESUME_QUOTE_MAX = 2_000` ký tự tại `server/runtime/envelope.ts:233`).
   - Tại `server/index.ts:8282`, mọi lượt chạy do bot khác ủy quyền (`peerAsk`) bị ép cờ `conversations: false` trong `auto-recall` — bot nhận việc **không được tự động nhớ lại các cuộc trò chuyện lịch sử với sếp con người**!
   - Tại `server/index.ts:5117`, `captureTurnFor` có dòng `if (!asked || asked.peerAsk) return null;` — nghĩa là toàn bộ quá trình làm việc cực nhọc khi bot cấp dưới thực thi lệnh của `Chief of Staff` **không bao giờ được lưu vào bộ nhớ dài hạn (`memory-capture`)** của bot cấp dưới đó!
   - Mỗi bot nằm trong một thư mục `~/.openmausbot/workspaces/<botId>` riêng biệt; nếu bot `Research` lưu báo cáo vào `./competitor-report.md` (đường dẫn tương đối), bot `Content` ở workspace khác sẽ báo lỗi `File not found`!
4. **Lịch trình tự động (`Routines` — `server/routines.ts`, `server/routine-execution.ts`):**
   - Mặc định mỗi lần cron/routine chạy (ví dụ "8h sáng tổng hợp tin tức thị trường"), nó tạo một `conversationId` mới tinh, tắt `conversations: false` khi recall, bị loại trừ khỏi `capture` và `dream` (`server/index.ts:5081,5089`), nên ngày hôm sau nó viết trùng lặp y hệt tin ngày hôm trước!
   - Ngay cả khi bật `continuity: true`, nó chỉ chép đúng `CONTINUITY_CHARS = 2_000` ký tự cuối của lần chạy liền trước vào thẻ `<previous-run>` (`server/routine-execution.ts:28`). Chỉ khi bật cờ ẩn `sameConversation: true` (`server/routine-same-conversation.ts`) thì các lần chạy mới nối vào cùng một luồng.

#### Cấu hình "Cứu thương" tối đa nếu vẫn phải chạy OpenMausBot tạm thời
Nếu chưa kịp chuyển sang kiến trúc mới, bắt buộc phải cấu hình `~/.openmausbot/config.json` và quy tắc vận hành như sau:
```json
{
  "features": {
    "roomMemoryCapture": true
  },
  "memory": {
    "capture": true,
    "captureQuietMs": 60000,
    "tidy": false
  },
  "context": {
    "roomSessions": true,
    "compactAt": 0.85
  }
}
```
> **Lưu ý sống còn khi cấu hình như trên:**  
> 1. Phải đặt `"tidy": false` để ngăn tiến trình 3 giờ sáng tự ý bốc các quy tắc tiếng Việt rời khỏi `MEMORY.md` sang `memory/<topic>.md`!  
> 2. Tạo một thư mục dùng chung tuyệt đối trên máy chủ (ví dụ `/srv/ai-office/vault/`) và ghi rõ đường dẫn tuyệt đối này vào `INSTRUCTIONS.md` của mọi bot để truyền tài liệu qua đĩa cứng thay vì nhồi qua `coordinate_bots` (`12,000` chars).  
> 3. Luôn chat với từng trưởng bộ phận trên **duy nhất 1 luồng `Main Thread`** (tuyệt đối không bấm *New Chat* bừa bãi nếu chưa bấm *Set as main thread*), và luôn đảm bảo văn bản đầu vào được chuẩn hóa Unicode **NFC**.

---

### 1.5. Kiểm Toán Kho Mẫu Đội Ngũ `openmausbot-teams` (72 Templates & Case Study Doanh Nghiệp Việt Nam `phu-loc`)

Kho `milind-soni/openmausbot-teams` chứa `catalog.json` gồm **72 gói cấu hình cộng đồng** theo chuẩn `FORMAT.md` (đóng gói nhiều bot + `SKILL.md` + `INSTRUCTIONS.md` + `routines` trong một tệp Markdown/frontmatter duy nhất để import một chạm). Khảo sát các mẫu phi kỹ thuật tiêu biểu:

1. **`packages/100x-marketing.md` & `teams/marketing/team.md`:**
   - Tổ chức đội 4–5 vai trò: `CMO / Marketing Lead` (điều phối, giữ Brand Voice), `Content Strategist / Copywriter`, `SEO & Growth Specialist`, `Social Media Manager`, `Market Researcher`.
   - Kèm các skill playbook thực dụng (lập lịch nội dung đa kênh, công thức hook/copywriting PAS/AIDA, phân tích từ khóa SEO), nhưng **100% hướng dẫn lưu trữ đều dựa vào `MEMORY.md` và `propose_team_memory`** — tức là sẽ đụng trần `24KB` / `6KB` chỉ sau vài tuần vận hành thật.
2. **`packages/seo-growth.md` (`teams/seo-growth-2/team.md`) & `packages/competitor-watch.md`:**
   - Thiết kế tốt phần `routines` định kỳ quét đối thủ cạnh tranh, bảng giá, SERP và gửi tóm tắt sáng. Tuy nhiên các routine trong template **không bật `sameConversation: true`**, dẫn đến việc theo dõi đối thủ bị mất dấu lịch sử biến động qua nhiều tuần nếu bot không tự ghi file log riêng trên đĩa.
3. **Phát hiện đặc biệt — Mẫu doanh nghiệp Việt Nam thực tế `teams/phu-loc/team.md` (Phú Lộc International):**
   - Trong kho `openmausbot-teams` có sẵn một template thực tế của doanh nghiệp thương mại quốc tế Việt Nam (**Phú Lộc International**), tổ chức đội ngũ điều hành & kinh doanh/marketing bằng tiếng Việt và song ngữ Anh–Việt.
   - Kiểm tra `teams/phu-loc/team.md` cho thấy người thiết kế đã cố gắng nhồi thông tin công ty, danh mục sản phẩm và quy trình phối hợp trực tiếp vào `INSTRUCTIONS.md` (tức phần `stable` system prompt) để chống quên. Đây chính là một "bản vá tự phát" của người dùng Việt Nam nhằm lách lỗi mất trí nhớ của `MEMORY.md`, nhưng khi `INSTRUCTIONS.md` phình to cho cả 4–5 phòng ban, nó ăn lẹm vào cửa sổ ngữ cảnh của mọi lượt chat và làm tăng tốc độ chạm ngưỡng nén `compactAt`!

---

## Phần 2: Kiểm Toán Mã Nguồn Paperclip AI (`paperclipai/paperclip`) & Kho Doanh Nghiệp Mẫu (`paperclipai/companies`)

Khác hoàn toàn với triết lý "nhóm chat nhiều bot" của `OpenMausBot`, **Paperclip AI** được thiết kế ngay từ đầu như một **Control Plane quản trị doanh nghiệp (Zero-Human Company Control Plane)** trên nền cơ sở dữ liệu quan hệ **PostgreSQL + Drizzle ORM** (`packages/db/src/schema/index.ts` gồm hơn **110 bảng chuyên biệt**).

### 2.1. Mô Hình Tổ Chức Doanh Nghiệp, Chuỗi Mục Tiêu, Nhịp Tim (`Heartbeats`), Ngân Sách & Quản Trị

#### A. Sơ đồ phân cấp thực thể trong PostgreSQL (`Mission -> Goal -> Project -> Issue`)
Kiểm tra trực tiếp `packages/db/src/schema/` cho thấy Paperclip mô hình hóa công ty chặt chẽ theo cấu trúc quản trị thực tế:
1. **`companies` (`packages/db/src/schema/companies.ts`):** Lưu thông tin pháp nhân/công ty ảo, tiền tố mã công việc (`issuePrefix`, mặc định `"PAP"`, ví dụ `MKT-104`), trạng thái hoạt động/tạm dừng (`status`, `pauseReason`, `pausedAt`), ngân sách tháng (`budgetMonthlyCents`, `spentMonthlyCents`), và cờ quản trị hội đồng (`requireBoardApprovalForNewAgents`, `defaultDecisionOwnerUserId`, `budgetOwnerUserId`).
2. **`agents` (`packages/db/src/schema/agents.ts`):** Lưu sơ đồ tổ chức cây phân cấp (`reportsTo` trỏ về `agents.id` của cấp trên — ví dụ `Content Creator -> CMO -> CEO`), loại adapter (`adapterType = "claude_local"`), cấu hình runtime (`adapterConfig`, `runtimeConfig`), và trạng thái khóa vòng đời (`lifecycleHolds`).
3. **`goals` (`packages/db/src/schema/goals.ts`):** Cây mục tiêu phân tầng tự tham chiếu qua `parentId`, phân loại theo `level` (`company`, `team`, `agent`, `task`), gắn người chịu trách nhiệm `ownerAgentId`.
4. **`projects` & `project_workspaces` (`packages/db/src/schema/projects.ts`, `project_workspaces.ts`):** Liên kết mục tiêu với không gian làm việc thực thi (thư mục cục bộ `cwd` hoặc Git repository).
5. **`issues` (`packages/db/src/schema/issues.ts`):** Đơn vị công việc nguyên tử (Task/Ticket). Mỗi `issue` mang đầy đủ phả hệ: `goalId`, `projectId`, `parentId` (cho phép `CMO` tách 1 chiến dịch mẹ thành 5 `issues` con giao cho `Research`, `Copywriter`, `SEO`, `Designer`), `assigneeAgentId`, `status` (`backlog`, `todo`, `in_progress`, `in_review`, `blocked`, `done`, `cancelled`), và `requestDepth` (chống đệ quy giao việc vô tận).

#### B. Giao thức Nhịp Tim (`Heartbeat Protocol`), Đánh Thức Theo Sự Kiện & Khóa Nguyên Tử `409 Conflict`
Các nhân sự AI trong Paperclip **không chạy tiến trình daemon ngâm RAM 24/7**, mà vận hành theo từng lượt thực thi ngắn gọi là **Heartbeat Run** (`heartbeat_runs` & `docs/guides/agent-developer/heartbeat-protocol.md`):
- **4 nguồn đánh thức (`Wakeup Sources`):**
  1. `timer`: Đánh thức định kỳ theo `runtimeConfig.heartbeat.intervalSec` (ví dụ `CEO` 4 tiếng/lần kiểm tra tiến độ, `Research` mỗi sáng).
  2. `assignment`: Kích hoạt tức thì (`issue-assignment-wakeup.ts`) ngay khi một `issue` được giao cho agent đó.
  3. `on_demand` / `@mention`: Kích hoạt ngay khi sếp (Board Operator) hoặc một agent phòng ban khác viết bình luận `@cmo` / trả lời câu hỏi trong `issue_comments` (`issue-comment-wakeup.ts`) hoặc khi một `issue` phụ thuộc vừa hoàn thành (`issue-dependency-wakeups.ts`).
  4. `automation` / `routines`: Đánh thức theo lịch trình lặp lại hoặc webhook bên ngoài (`packages/db/src/schema/routines.ts`).
- **Khóa công việc nguyên tử (`Atomic Checkout`):** Trước khi bắt đầu làm bất kỳ `issue` nào, agent bắt buộc gọi `POST /api/issues/:id/checkout`. Máy chủ kiểm tra và khóa cột `checkoutRunId` / `executionRunId` trong giao dịch PostgreSQL. Nếu một agent khác vừa nhận việc đó trước 1 mili-giây, API trả về ngay **`409 Conflict`** — theo quy tắc cứng trong skill `paperclip`, agent nhận `409` phải dừng ngay không được thử lại, triệt tiêu hoàn toàn lỗi 2 bot làm trùng một đầu việc!
- **Truyền ngữ cảnh mục tiêu từ gốc đến ngọn (`Goal Lineage`):** Trong `server/src/services/heartbeat/task-context.ts:80`, hàm `prepareHeartbeatTaskContext` tự động gọi `issuesSvc.getAncestors(issueRef.id)` để dựng toàn bộ chuỗi cha–con từ nhiệm vụ hiện tại ngược lên Chiến dịch mẹ và Sứ mệnh công ty (`Mission -> Goal -> Parent Issue -> Sub-task`). Nhờ vậy, một nhân viên `Copywriter` viết bài Facebook vẫn luôn nhìn thấy mục tiêu doanh thu Q4 của `CEO` mà không bị chệch hướng!

#### C. Quản trị Phê duyệt (`Governance / Approvals`) & Bẫy Ngân Sách Gói Thuê Bao (`Budgets`)
- **Governance (`packages/db/src/schema/approvals.ts`, `decisions.ts`):** Mọi quyết định nhạy cảm (tuyển thêm agent mới khi bật `requireBoardApprovalForNewAgents`, đề xuất chiến lược của CEO, hoặc yêu cầu quyền truy cập công cụ nhạy cảm qua `toolActionRequests`) đều tạo bản ghi `status = "pending"` trong bảng `approvals` / hàng đợi `"For you"` của Founder. Agent bị chặn chuyển trạng thái cho tới khi Founder bấm Approve/Reject kèm `decisionNote`.
- **Cơ chế Ngân sách (`packages/db/src/schema/budget_policies.ts` & `server/src/services/budgets.ts`) — LƯU Ý QUAN TRỌNG CHO CLAUDE 20x:**
  - Paperclip hỗ trợ đặt hạn mức chi tiêu theo `company`, `project`, hoặc từng `agent` (`warnPercent = 80`, `hardStopEnabled = true` tự động tạm dừng agent khi chạm 100% trần).
  - **Bẫy cấu hình với gói Claude 20x:** Khi chạy bằng gói thuê bao (`billingType = "subscription"`), adapter `claude_local` ghi nhận `costUsd = 0` / `billed_cents = 0` (`packages/adapters/claude-local/src/server/execute.ts:1165`). Tuy nhiên trong bảng `budget_policies` (`budget_policies.ts:18` & `budgets.ts:915`), cột `unpricedUsagePolicy` mặc định là **`"block"`**!
  - Nếu Founder tạo một `budget_policy` tính bằng USD cho công ty/agent đang chạy gói thuê bao không có đơn giá API, chính sách `unpricedUsagePolicy: "block"` có thể chặn lượt chạy hoặc ngược lại nếu để `"allow"` thì `billed_cents` luôn bằng `0` nên trần USD không cản được việc đốt cạn hạn mức 5-giờ của gói Claude 20x! **Cách kiểm soát quota đúng trên gói Claude 20x trong Paperclip** là điều chỉnh `maxTurnsPerRun`, `maxConcurrentRuns`, và giãn nhịp `heartbeat.intervalSec` kết hợp module đọc hạn mức thực `packages/adapters/claude-local/src/server/quota.ts`.

---

### 2.2. Giải Phẫu Adapter `claude_local`: Thư Mục Làm Việc, Tiêm `CLAUDE.md`/`AGENTS.md`, Phục Hồi Phiên & 5 Cạm Bẫy `claude setup-token`

Mã nguồn thực thi của adapter nằm tại `packages/adapters/claude-local/src/server/` (`execute.ts`, `acp.ts`, `claude-config.ts`, `auth-check.ts`, `setup-token-runner.ts`, `setup-token-parse.ts`, `skills.ts`, `prompt-cache.ts`).

#### A. Cách `claude_local` spawn CLI, Tiêm chỉ dẫn & Tương tác với `CLAUDE.md`
1. **Dòng lệnh thực thi (`execute.ts:870-945`):**  
   Ở chế độ chuẩn (hoặc qua engine ACP `acp.ts`), Paperclip khởi chạy tiến trình chính chủ:
   ```bash
   claude --print - \
     --output-format stream-json \
     --verbose \
     --max-turns <maxTurnsPerRun (mặc định 300)> \
     --dangerously-skip-permissions \
     --add-dir <managed-skills-tmpdir> \
     --append-system-prompt-file <instructions-bundle.md>   # CHỈ truyền ở lượt tạo phiên đầu tiên!
   ```
   Và đẩy nội dung đánh thức của nhịp tim (`wakePrompt` + `taskContextNote`) qua `stdin`.
2. **Khác biệt vàng so với `OpenMausBot` — Giữ nguyên trí nhớ gốc của Claude Code:**
   - Kiểm tra toàn bộ `packages/adapters/claude-local/src/` xác nhận: Paperclip **KHÔNG HỀ đặt `CLAUDE_CODE_DISABLE_AUTO_MEMORY="1"`**, và ở môi trường thực thi cục bộ (`local`), nó **KHÔNG truyền `--setting-sources project` để chặn cấu hình dự án** (cờ `--setting-sources user` chỉ xuất hiện duy nhất tại `acp.ts:762` khi dùng `managedAiConnection` trên đám mây).
   - Điều này có nghĩa là khi `claude_local` chạy bên trong thư mục dự án `cwd`, **Claude Code tự động đọc nguyên vẹn tệp `CLAUDE.md` (và các tệp `@import` bên trong `CLAUDE.md`) tại thư mục gốc dự án, đồng thời duy trì bộ nhớ tự động `~/.claude/projects/<encoded-cwd>/memory/MEMORY.md` của chính Anthropic!**
3. **Gói chỉ dẫn định danh theo nội dung (`Content-Addressed Prompt Bundle` — `execute.ts` & `skills.ts`):**
   - Tệp vai trò của từng nhân sự (`instructionsFilePath`, tức `AGENTS.md` của `CMO`, `Research Lead`, `Content Creator`) cùng danh mục kỹ năng (`SKILL.md` được tạo symlink vào `.claude/skills` qua `--add-dir`) được băm SHA-256 thành khóa `promptBundleKey`.
   - Ở lượt đầu tiên của một `issue`, Paperclip truyền `--append-system-prompt-file`. Ở các nhịp tim tiếp theo của cùng `issue` đó (`--resume <sessionId>`), Paperclip **bỏ cờ `--append-system-prompt-file`** để tận dụng tối đa bộ nhớ đệm ngữ cảnh (Anthropic Prompt Cache) của phiên đang mở!

#### B. Cơ chế lưu & khôi phục phiên (`Session Resumption`) và các điều kiện tự Reset phiên
Paperclip lưu trạng thái phiên trong bảng PostgreSQL `agent_task_sessions` (`packages/db/src/schema/agent_task_sessions.ts:16-57`) với ràng buộc duy nhất:
```sql
UNIQUE INDEX agent_task_sessions_company_agent_adapter_task_uniq
  ON agent_task_sessions (company_id, agent_id, adapter_type, task_key);
```
(trong đó `task_key` chính là `issue.id` hoặc khóa hội thoại).
- **Chính sách nén phiên (`packages/adapter-utils/src/session-compaction.ts:52-57`):** Khác với các adapter phụ bị xoay phiên sau 200 lần chạy hoặc 72 giờ, `claude_local` được đánh dấu `nativeContextManagement: "confirmed"` với `ADAPTER_MANAGED_SESSION_POLICY` (`maxSessionRuns: 0`, `maxSessionAgeHours: 0`) — tức Paperclip tin tưởng giao quyền tự nén ngữ cảnh bên trong 1 nhiệm vụ cho chính binary `claude`!
- **Khi nào phiên vẫn bị Reset sang phiên mới?**
  1. Tại `server/src/services/heartbeat/session-preparation.ts:89-211`, hàm `prepareHeartbeatSession` tính toán dấu vân tay `sessionConfigMetadata.fingerprint` từ: `adapterConfig`, mã băm `AGENTS.md` (`managedInstructions.contentHash`), cấu hình workspace, biến môi trường, danh sách `runtimeSkills`, và `agentConfigRevision`. Nếu Founder chỉnh sửa `AGENTS.md` hoặc thêm/bớt skill khiến `promptBundleKey` (`execute.ts:815-824`) hoặc `fingerprint` không khớp, Paperclip tự động đặt `resetTaskSession = true`, bỏ phiên cũ và gọi `hydrateFreshSessionHandoff()` (`packages/adapter-utils/src/server-utils.ts:2220`) để bơm bản tóm tắt bàn giao vào phiên mới!
  2. **Tự chữa lỗi hỏng phiên của Claude (`execute.ts`):** Nếu `--resume <sessionId>` gặp lỗi nổi tiếng của Claude API là `claude_poisoned_previous_message_id` (HTTP 400 do một lượt chạy trước bị ngắt giữa chừng) hoặc lỗi `unknown session`, `claude_local` tự động bắt lỗi, xóa `sessionId` hỏng, gọi `hydrateFreshSessionHandoff` nạp lại tóm tắt công việc và chạy lại ngay lập tức bằng phiên mới mà không làm gãy tiến trình công ty!
  3. Nếu một lượt chạy chạm trần `maxTurnsPerRun` (`max_turns_exhausted`), `clearSessionOnMaxTurns` xóa phiên để nhịp tim kế tiếp không bị kẹt cứng.

#### C. Năm (05) Cạm Bẫy Sống Còn Khi Xác Thực Gói Claude 20x Bằng `claude setup-token` Trên Headless VPS
Kiểm toán các tệp `setup-token-runner.ts`, `setup-token-parse.ts`, `server/src/services/setup-token-session.ts`, `server/src/services/setup-token-transport-binding.ts`, và `server/src/routes/agents.ts` phát hiện **5 quy tắc ngầm cực kỳ quan trọng** mà tài liệu bề nổi ít nhắc tới:

1. **CẠM BẪY #1 — Chặn cứng HTTP `503` khi bấm Login trên Web UI ở môi trường `local` / `ssh` (`setup-token-transport-binding.ts:407-411`):**
   - Paperclip có luồng đăng nhập `claude setup-token` qua giao diện Web (mở PTY ngầm, trích xuất URL OAuth bằng `setup-token-parse.ts`, nhận mã xác thực từ trình duyệt và lưu vào `CLAUDE_CODE_OAUTH_TOKEN`).
   - **TUY NHIÊN**, tại `server/src/services/setup-token-transport-binding.ts:407-411`, hàm `createProductionSetupTokenSandboxProvider` kiểm tra:
     ```ts
     if (environment.driver === "local" || environment.driver === "ssh") {
       throw new SetupTokenSessionError(503, "Claude setup-token login is unavailable: the selected environment has no sandbox");
     }
     ```
   - Nghĩa là nếu Founder tự cài Paperclip trên máy Mac/Linux cá nhân hoặc một **Headless VPS thông thường (`driver = "local"` hoặc `"ssh"`, không gắn cloud sandbox kiểu Daytona/E2B)**, nút đăng nhập Claude trên Web UI sẽ **báo lỗi `503` (Fail-Closed theo thiết kế bảo mật)**!
   - **Cách làm đúng trên Headless VPS:** SSH trực tiếp vào VPS dưới đúng tài khoản hệ điều hành chạy tiến trình Paperclip (ví dụ user `paperclip`), chạy lệnh tương tác `claude login` (ưu tiên số 1) hoặc `claude setup-token` ngay trên terminal SSH!
2. **CẠM BẪY #2 — Sự khác biệt giữa `claude login` (Tự gia hạn) và `claude setup-token` (Hết hạn cứng sau 1 năm):**
   - Trong `packages/adapters/claude-local/src/server/setup-token-parse.ts`, lệnh `claude setup-token` sinh ra chuỗi token tĩnh dạng `sk-ant-oat01-...` kèm thông báo `"Your OAuth token (valid for 1 year)"` và truyền qua biến môi trường `CLAUDE_CODE_OAUTH_TOKEN`. Token này **không đi kèm refresh token tự xoay vòng** và sẽ chết cứng sau 365 ngày (hoặc sớm hơn nếu đăng xuất phiên).
   - Ngược lại, nếu chạy `claude login` trên VPS (copy đường link xác thực sang trình duyệt máy cá nhân rồi dán code về VPS), binary `claude` lưu cả `accessToken` và `refreshToken` vào `~/.claude/.credentials.json` (trên Linux) và tự động làm mới ngầm xuyên suốt vòng đời thuê bao!
3. **CẠM BẪY #3 — Biến `ANTHROPIC_API_KEY` âm thầm cướp quyền gói thuê bao (`claude-config.ts` & `acp.ts:931-933`):**
   - Trong `resolveClaudeBillingType` (`claude-config.ts`) và `auth-check.ts`, nếu trong biến môi trường của hệ điều hành máy chủ hoặc cấu hình dự án vô tình tồn tại `ANTHROPIC_API_KEY` (dù từng khai báo cho một công cụ khác trong `.bashrc`/`.env`), Claude CLI và Paperclip sẽ **lập tức ưu tiên dùng API Key trả tiền theo từng token thay vì gói thuê bao Claude 20x**! Bắt buộc kiểm tra `unset ANTHROPIC_API_KEY` trong systemd service của Paperclip.
4. **CẠM BẪY #4 — Cảnh báo kênh truyền không mã hóa TLS (`agents.ts:6843-6852`):**
   - Hàm `assessSetupTokenTransport` kiểm tra `req.socket.encrypted` và `x-forwarded-proto`. Nếu truy cập bảng điều khiển Paperclip trên VPS qua IP trần HTTP (không qua Tailscale cục bộ hoặc HTTPS reverse proxy như Caddy/Nginx), hệ thống gắn cảnh báo `SETUP_TOKEN_TRANSPORT_ADVISORY_CODE` (không chặn cứng theo yêu cầu sản phẩm tại dòng `6833`, nhưng có nguy cơ lộ JWT/session trên mạng công cộng — nên luôn bọc qua Tailscale hoặc HTTPS).
5. **CẠM BẪY #5 — Đụng độ hạn mức đồng thời (Rate-Limit Storm) trên 1 tài khoản Claude 20x:**
   - Gói Claude 20x có hạn mức rất lớn nhưng vẫn áp giới hạn tốc độ theo cửa sổ 5 giờ và số luồng gọi đồng thời. Nếu import một công ty mẫu 30–50 agents và để tất cả cùng bật `timer` heartbeat mỗi 15 phút (`intervalSec: 900`), cả 30 tiến trình `claude --print` sẽ nổ cùng lúc và chạm lỗi `429 Rate Limit`!
   - **Quy tắc cấu hình bắt buộc cho Claude 20x:** Chỉ bật `timer` định kỳ cho `CEO` / `Chief of Staff` (ví dụ 2–4 giờ/lần) và 1–2 `Routines` nghiên cứu đầu ngày; toàn bộ các chuyên viên (`Copywriter`, `SEO`, `Brand`, `Analyst`) **tắt `timer` định kỳ và chỉ đánh thức theo sự kiện (`wakeOnAssignment: true`, `wakeOnMention: true`)**, đồng thời giới hạn `maxConcurrentRuns` toàn cục ở mức `2–3` luồng song song.

---

### 2.3. Chia Sẻ Ngữ Cảnh Liên Phòng Ban, Điểm Mù "Mất Trí Nhớ Dài Hạn" Của Chính Paperclip & Kho `paperclipai/companies`

#### A. Các phòng ban chia sẻ thông tin trong Paperclip bằng cách nào?
Paperclip cung cấp 3 kênh trao đổi chính thức:
1. **Luồng bình luận & Giao việc trên PostgreSQL (`issue_comments` + `issues`):** Các phòng ban trao đổi qua bình luận Markdown có gắn thẻ `@slug` (kích hoạt nhịp tim của người được gọi), bàn giao bằng cách tạo sub-issue con hoặc chuyển `assigneeAgentId` (`docs/guides/agent-developer/comments-and-communication.md`).
2. **Tài liệu đính kèm & Sản phẩm đầu ra (`documents`, `issue_documents`, `issue_work_products`):** Mỗi nhiệm vụ có tài liệu kế hoạch (`key = "plan"`) và danh sách sản phẩm bàn giao (`issue_work_products` lưu tiêu đề, tóm tắt, đường dẫn URL/file, trạng thái nghiệm thu `reviewState`).
3. **Hệ thống tệp dùng chung (`project_workspaces` / `cwd`):** Nhiều agents thuộc cùng một dự án có thể dùng chung một thư mục đĩa cứng hoặc kho Git.

#### B. PHÁT HIỆN QUAN TRỌNG: Vì sao ngay cả Paperclip VẪN SẼ "QUÊN" kiến thức dài hạn nếu không ghép thêm Tầng Bộ Nhớ Có Cấu Trúc?
Kiểm toán sâu `agent_task_sessions.ts`, `issue_documents.ts`, `task-context.ts`, và `task-search.ts` chứng minh rằng **Paperclip là hệ quản trị công việc (Task/Org Control Plane), KHÔNG PHẢI hệ cơ sở dữ liệu trí nhớ ngữ nghĩa dài hạn (Long-Term Semantic Memory Engine)**:

1. **Rào chắn phiên theo từng Issue (`Per-Issue Session Silo`):**  
   Do bảng `agent_task_sessions` khóa phiên theo `task_key = issueId`, trí nhớ hội thoại của Claude **chỉ sống trong vòng đời của đúng 1 Issue**. Khi phòng Marketing đóng thẻ `MKT-10` (*"Nghiên cứu chân dung khách hàng GenZ ngành F&B"*) và tuần sau mở thẻ mới `MKT-25` (*"Lên kịch bản TikTok Tết cho tệp GenZ"*), tiến trình `claude_local` của thẻ `MKT-25` khởi chạy với **`sessionId = null` (trắng tinh, 0% ký ức từ `MKT-10`)**!
2. **Tài liệu `issue_documents` bị khóa 1-1 vào Issue cũ (`issue_documents.ts:23`):**  
   Trong `packages/db/src/schema/issue_documents.ts:23`, chỉ mục `uniqueIndex("issue_documents_document_uq").on(table.documentId)` ép mỗi tài liệu trong bảng `documents` chỉ gắn với một `issue` duy nhất. Khi thẻ `MKT-25` thức dậy, hàm `prepareHeartbeatTaskContext` (`server/src/services/heartbeat/task-context.ts:78-83`) **chỉ tự động nạp**: mô tả của `MKT-25`, cây cha–con trực tiếp của `MKT-25` (`getAncestors`), tài liệu `plan` + `continuationSummary` của riêng `MKT-25`, và các bình luận mới trên `MKT-25`. Toàn bộ kết quả nghiên cứu nằm ở thẻ `MKT-10` đã đóng **không bao giờ được tự động tiêm vào prompt của `MKT-25`**!
3. **Điểm yếu tiếng Việt trong công cụ tìm kiếm nội bộ `task-search.ts` của Paperclip:**  
   Nếu agent ở thẻ `MKT-25` chủ động gọi API tìm lại các công việc/tài liệu cũ, truy vấn đi qua `server/src/services/task-search.ts`:
   - Dòng `8`: `const FILLER = new Set(["a", "an", "the", "and", "of", "to", "for", "in", "on", "with"]);` — **chỉ lọc hư từ tiếng Anh**, không lọc hư từ tiếng Việt!
   - Dòng `14`: Không gọi `.normalize("NFC")` (nếu thẻ cũ lưu chuẩn NFC mà truy vấn ở chuẩn NFD hoặc ngược lại, toán tử `ILIKE` và chỉ mục `gin_trgm_ops` của PostgreSQL sẽ trượt hoàn toàn!). Đồng thời PostgreSQL không bật extension `unaccent`, nên gõ không dấu không tìm ra có dấu.
   - Dòng `180`: Điều kiện lọc kết quả chính quy là **`WHERE token_coverage = ${n}`** — đòi hỏi **100% mọi âm tiết trong câu tìm kiếm phải cùng xuất hiện** trong Issue/Comment/Document đó! Nếu agent tìm kiếm câu tự nhiên tiếng Việt *"báo cáo chân dung khách hàng GenZ tháng trước"* (`n = 8`), chỉ cần tài liệu gốc viết *"nghiên cứu chân dung khách hàng GenZ Q3"* (thiếu chữ `"tháng"` và `"trước"`), `token_coverage = 6 < 8` nên **trả về 0 kết quả khớp chính xác**!
4. **Rủi ro cô lập nhánh nếu bật `git_worktree` cho phòng ban phi kỹ thuật:**  
   Paperclip hỗ trợ tạo `executionWorkspaces` dạng Git worktree riêng cho từng Issue để lập trình viên không đụng code nhau. Nhưng nếu bật chế độ worktree cô lập cho phòng Marketing/Research mà nhân viên viết nội dung không chạy lệnh `git merge` vào nhánh `main`, tệp Markdown nghiên cứu tạo ở `MKT-10` sẽ nằm chết trong thư mục worktree riêng của `MKT-10`!

> **Kết luận kiến trúc cho Paperclip:** Muốn Paperclip đạt trạng thái **"Không bao giờ quên"**, bắt buộc phải cấu hình tất cả các phòng ban cùng trỏ vào một **Shared Persistent Workspace (`cwd` cố định chung, không tách worktree rời rạc)** có tệp `CLAUDE.md` đóng vai trò **Bản đồ Tri thức Công ty (Company Knowledge Index)** kết hợp quy trình bắt buộc ghi kết quả đúc kết ra cây thư mục Markdown chuẩn NFC (hoặc gắn thêm MCP Memory như QMD / Mem0 / Obsidian vault).

#### C. Kiểm toán Kho Doanh Nghiệp Mẫu `paperclipai/companies` (16 Công ty, 440+ Agents, 500+ Skills)
Kho `paperclipai/companies` tuân thủ đặc tả mở `agentcompanies/v1` (`COMPANY.md` + `.paperclip.yaml` + `agents/<slug>/AGENTS.md` + `skills/<slug>/SKILL.md`, cài đặt qua `npx paperclipai company import` hoặc `npx companies.sh add`). Bốn (04) mẫu giá trị nhất cho bài toán Marketing / Content / Research / Strategy của Founder:

1. **`agency-agents` (167 Agents, 10 Khối phòng ban — Nguồn: `msitarzewski/agency-agents`):**
   - Sở hữu khối **Marketing & Paid Media đồ sộ nhất (34 chuyên viên)** báo cáo trực tiếp cho `cmo` (`agents/cmo/AGENTS.md`), bên dưới `ceo` và song hành cùng `chief-of-staff`, `creative-director`, `design-brand-guardian`.
   - Đầy đủ vị trí chuyên sâu: `marketing-content-creator`, `marketing-growth-hacker`, `marketing-seo-specialist`, `marketing-social-media-strategist`, `marketing-tiktok-strategist`, `marketing-linkedin-content-creator`, `marketing-ai-citation-strategist` (GEO/AEO), `paid-media-ppc-strategist`, `paid-media-paid-social-strategist`, `paid-media-creative-strategist`, `product-trend-researcher`.
   - **Lưu ý kỹ thuật rất quan trọng khi dùng `agency-agents`:** Kiểm tra tệp `companies/agency-agents/agents/marketing-content-creator/AGENTS.md` cho thấy nội dung tệp chỉ dài 20 dòng với `metadata.sources[0].usage: referenced` trỏ đường link về repo gốc `msitarzewski/agency-agents`! Ngoài ra quy mô 167 agents là **quá lớn cho 1 gói Claude 20x**. Không nên import nguyên xi cả 167 agents mà chỉ nên **chắt lọc 6–8 vai trò cốt lõi** và nhúng trực tiếp nội dung prompt đầy đủ (inline, việt hóa chuẩn NFC) vào từng `AGENTS.md`.
2. **`product-compass-consulting` (48 Agents, 65 Skills — Nguồn: `phuryn/pm-skills` của Pawel Huryn):**
   - Cực kỳ xuất sắc cho khối **Strategy, Market Research & Go-to-Market**: có sẵn `director-strategy` / `cpo`, `director-market-research` (`persona-specialist`, `journey-mapper`, `market-sizing-analyst`, `sentiment-analyst`, `competitive-intel-analyst`), `director-gtm` (`gtm-strategist`, `growth-strategist`, `pricing-strategist`), và `director-marketing` (`marketing-strategist`, `brand-specialist`, `north-star-analyst`, `editor`).
   - Đi kèm **65 `SKILL.md` khung tư duy bài bản**: `ideal-customer-profile`, `competitor-analysis`, `competitive-battlecard`, `gtm-strategy`, `growth-loops`, `ansoff-matrix`, `business-model`, `ab-test-analysis`, `customer-journey-map`.
3. **`taches-creative` (6 Agents gọn nhẹ, 35 Meta-Skills — Nguồn: `taches-cc-resources`):**
   - Tổ chức cực kỳ tinh gọn cho một đội **Chiến lược & Nghiên cứu Sáng tạo**: `ceo`, `strategy-director` (12 khung tư duy: First Principles, Inversion, Second-Order, SWOT, Pareto, 5 Whys...), `research-lead` (8 mẫu nghiên cứu: `research-competitive`, `research-deep-dive`, `research-landscape`, `research-feasibility`, `research-options`...), `quality-auditor`, `workflow-designer`, `skills-architect`.
   - Đặc biệt có sẵn kỹ năng **`skills/context-handoff/SKILL.md`** — chuyên tạo tài liệu bàn giao có cấu trúc (mục tiêu gốc, việc đã xong, việc còn lại, các hướng đã thử và thất bại, ngữ cảnh cốt lõi) để chuyển tiếp giữa các phiên mới mà không rơi rớt tri thức!
4. **`aeon-intelligence` (4 Agents, 32 Skills — Nguồn: `aaronjmars/aeon`):**
   - Cung cấp bộ kỹ năng **vệ sinh bộ nhớ và nhịp vận hành hàng ngày** rất đáng học hỏi: `morning-brief`, `weekly-review`, `goal-tracker`, `research-brief`, `article`, `reflect`, và đặc biệt là **`skills/memory-flush/SKILL.md`** (định kỳ cắt tỉa thông tin lỗi thời, hợp nhất các chủ đề và giữ cho chỉ mục bộ nhớ luôn gọn sạch).

---

## Phần 3: Khảo Sát Toàn Cảnh Các Hệ Điều Phối "AI Office" Đa Tác Tử Năm 2026

### 3.1. Bối Cảnh Pháp Lý & Kỹ Thuật Sống Còn: Lệnh Cấm OAuth Bên Thứ Ba Của Anthropic (04/04/2026)

Để chọn đúng nền tảng vận hành trên gói **Claude 20x ($200/tháng)** mà không bị khóa tài khoản hoặc phát sinh hóa đơn API hàng nghìn USD, cần nắm chính xác diễn biến chính sách xác thực của Anthropic trong năm 2026:

| Mốc thời gian | Sự kiện chính sách của Anthropic | Tác động kỹ thuật trực tiếp tới hệ thống Multi-Agent |
| :--- | :--- | :--- |
| **20/02/2026** | Cập nhật Điều khoản & Tài liệu xác thực | Cấm chính thức việc các ứng dụng/harness bên thứ ba trích xuất OAuth token của gói cá nhân (`Claude Pro / Max / 20x`) để giả lập gọi API trực tiếp. |
| **04/04/2026 (15:00 ET)** | **Thực thi chặn kỹ thuật & phân luồng thanh toán** | Các công cụ gọi thẳng endpoint Anthropic bằng OAuth token rút ruột (như **OpenClaw** chế độ OAuth cũ, `claude-max-api-proxy`, `NanoClaw`, `OpenCode`, Cursor/Cline dùng OAuth lậu) bị ngắt khỏi hạn mức thuê bao (báo lỗi xác thực hoặc chuyển sang trừ tiền *Extra Usage / API*). Chỉ còn **`Claude.ai`, `Claude Cowork` và binary chính chủ `Claude Code` (`claude` CLI)** được hưởng hạn mức thuê bao 20x. |
| **13/05/2026 -> 15/06/2026** | Thông báo rồi **tạm hoãn** tách hạn mức `claude -p` | Anthropic từng dự kiến tách riêng credit cho chế độ chạy không đầu (`claude -p` / Agent SDK) từ 15/06/2026 nhưng **đã chính thức tạm hoãn vô thời hạn ngay trong ngày 15/06/2026**. Nhờ đó, **mô hình CLI Subprocess (`claude -p` / ACP qua binary `@anthropic-ai/claude-code` chính thức) tiếp tục chạy 100% hợp lệ trên hạn mức gói Claude 20x** tính đến cuối năm 2026. |

> **Nguyên tắc phân loại bất di bất dịch:**  
> - **Nhóm HỢP LỆ 100% với Claude 20x (`CLI Subprocess / ACP Native`):** Hệ điều phối không chạm vào OAuth token để tự gọi HTTP tới `api.anthropic.com`, mà chỉ khởi chạy tiến trình `claude` chính thức trên máy chủ để binary tự xác thực bằng phiên đăng nhập của chính nó (**Paperclip `claude_local`**, **Rowboat ACP Teammates**, **OpenMausBot `claudeAgent`**, **`claude-office`**).  
> - **Nhóm KHÔNG DÙNG ĐƯỢC Claude 20x trực tiếp (`REST API / SDK Bound`):** Hệ điều phối gọi thẳng thư viện `anthropic` Python/JS SDK hoặc LiteLLM/LangChain (**OpenClaw** provider mặc định, **CrewAI**, **LangGraph**, **Agency Swarm**, **MetaGPT**, **n8n** node AI mặc định). Muốn dùng với Claude phải nạp thẻ trả tiền API theo token ($15/1M input – $75/1M output cho dòng Opus), hoặc phải tự viết lớp bọc gọi vòng qua `claude -p` / SSH rất cồng kềnh.

---

### 3.2. Ma Trận So Sánh 10 Hệ Điều Phối "AI Office" Tiêu Biểu Năm 2026

| Hệ điều phối | Tương thích gói Claude 20x (Hậu 04/04/2026) | Kiến trúc Bộ nhớ Dài hạn (Memory Persistence) | Hỗ trợ Tiếng Việt (Unicode / Tìm kiếm) | Độ phù hợp Phòng ban Phi kỹ thuật (MKT / Content / Research) | Đánh giá tổng thể cho bài toán Founder |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1. Paperclip AI** (`paperclipai/paperclip`) | **Hợp lệ 100%** qua adapter `claude_local` (CLI / ACP). | PostgreSQL (`issues`, `documents`, `comments`) + giữ nguyên Auto-Memory gốc của Claude Code & `CLAUDE.md` trên đĩa. *Cần thêm Shared Vault liên tác vụ.* | Tốt khi đọc/ghi file qua Claude Code; nhưng `task-search.ts` (`pg_trgm` `ILIKE`) đòi khớp đủ `n` từ và thiếu `.normalize("NFC")`. | **Rất cao:** Có sẵn UI Kanban, Org Chart, Inbox phê duyệt, Goals, kho 16 công ty mẫu (`agency-agents`, `product-compass`). | **Ứng viên Số 1 cho tầng Quản trị & Điều phối (Control Plane).** |
| **2. Rowboat** (`rowboatlabs/rowboat` v1.0.9+) | **Hợp lệ một phần / Lai:** Kết nối trực tiếp `Claude Code` vào `Spaces` / `Code Mode` qua giao thức ACP; nhưng lõi lập chỉ mục *Brain* cần API key rẻ hoặc Ollama nội bộ. | **Xuất sắc nhất ("The Brain"):** Đồ thị tri thức sống (Living Knowledge Graph) lưu bằng file Markdown chuẩn Obsidian ngay trên máy (`people/`, `projects/`, `topics/`, `meetings/`). | Rất tốt (lưu Markdown thuần UTF-8 do LLM tự cập nhật liên kết thực thể, không bị kẹt bởi bộ tách âm tiết cứng). | **Rất cao:** Giao diện Desktop/Web *Spaces* (nhóm chat đa người + đa bot), có trình duyệt cô lập, ghi chép họp, bảng To-do & *Work Surfaces*. | **Ứng viên Số 1 cho không gian Cộng tác & Đồ thị Tri thức (hoặc kết hợp cùng Paperclip).** |
| **3. OpenMausBot** (`milind-soni/OpenMausBot`) | **Hợp lệ 100%** qua `ClaudeDriver` (`claude -p`), nhưng ngốn ngầm quota cho Haiku review. | **Kém với dự án dài hơi:** Trần `MEMORY.md` 200 dòng / 24KB, đẩy sang `archive.md` bị cấm recall, cô lập `thread-notes`, tắt auto-memory gốc của Claude Code. | **Rất tệ (6 lỗi mã nguồn):** Vỡ NFD, trần 16 âm tiết không lọc hư từ Việt, xóa từ 2 ký tự, `unicode61` lệch dấu, `organize` vứt nhầm quy tắc Việt. | **Trung bình – Khá:** UI chat thân thiện, có kho `openmausbot-teams` (72 mẫu), nhưng phòng họp chung bị rớt phiên khi chung gói Claude. | **Không khuyến nghị tiếp tục mở rộng** nếu không fork sửa sâu mã nguồn TypeScript. |
| **4. OpenClaw** (`v2.0 / 2026.8.1+`) | **Bị chặn OAuth trực tiếp từ 04/04/2026.** Chỉ dùng được với Claude 20x nếu cấu hình ủy quyền qua CLI plugin/ACP phụ trợ thay vì provider gốc. | Khá tốt ở bản `2026.8+`: Workspace Markdown (`SOUL.md`, `MEMORY.md`, nhật ký ngày) + tích hợp tìm kiếm lai vector/BM25 (`QMD` / SQLite-vec). | Khá hơn OpenMausBot nếu bật vector embedding đa ngôn ngữ (`multilingual-e5` / `bge-m3`), nhưng BM25 mặc định vẫn thiên tiếng Anh. | **Trung bình:** Mạnh về trợ lý cá nhân đa kênh chat (Telegram, Zalo/WhatsApp, Discord), nhưng thiếu Org Chart, Kanban & phê duyệt cấp phòng ban. | Mạnh làm cổng giao tiếp tin nhắn, yếu khi quản trị công ty 4 phòng ban trên gói 20x. |
| **5. n8n AI Agent Teams** | **Không hỗ trợ gốc gói 20x** (Node Anthropic đòi API Key). Lách hợp lệ bằng Node `SSH` / `Execute Command` gọi `claude -p` (hoặc dùng `n8n-mcp` từ trong Claude Code). | Linh hoạt nhưng phải tự dựng: `Postgres Chat Memory`, `PGVector` / `Qdrant`, Google Docs / Notion. Không có trí nhớ tự tiến hóa mặc định. | **Tốt nếu tự cấu hình** vector DB đa ngôn ngữ (`text-embedding-3-large` / `bge-m3`) + chuẩn hóa NFC ở bước Code Node. | **Rất cao cho quy trình cố định (SOP):** Kết nối sẵn 400+ ứng dụng (Facebook Ads, WordPress, Google Sheets, Gmail, Slack). | **Tuyệt vời làm "Tay chân tự động hóa" (Execution Pipelines)** gọi từ Claude Code, không nên làm não bộ trung tâm. |
| **6. `claude-office`** (`W17ant` / `paulrobello`) | **Hợp lệ 100%** (chỉ gắn vào Claude Code Hooks chính thức, không đụng xác thực). | **Không có bộ nhớ riêng:** Chỉ đọc sự kiện thời gian thực (`PreToolUse`, `PostToolUse`, `SubagentStart/Stop`). | Không can thiệp ngôn ngữ. | **Chỉ là giao diện hiển thị (Visualizer):** Mô phỏng văn phòng Pixel-Art 2D vui mắt trên nền PixiJS/Next.js + WebSocket. | **Không phải hệ điều phối!** Chỉ dùng làm màn hình Dashboard trực quan gắn thêm cho vui/theo dõi trạng thái. |
| **7. OpenBot** (`CopilotKit/OpenBot` v1.0.2) | **Phụ thuộc cấu hình:** Mặc định nối API LLM chuẩn qua AG-UI; muốn dùng Claude 20x phải bọc runtime Claude Code qua cầu nối AG-UI/ACP. | Lưu trạng thái luồng làm việc + ổ đĩa máy tính ảo riêng cho từng nhân viên AI (Docker/VM sandbox per coworker). | Tốt ở tầng LLM, chưa tối ưu chuyên biệt cho tìm kiếm từ vựng tiếng Việt nội bộ. | **Khá cao:** Mỗi nhân viên AI có máy tính & trình duyệt riêng, cổng kiểm soát chính sách (Policy Gateway) và giao diện tương tác giàu thành phần (Generative UI). | Đáng chú ý nếu cần nhân viên AI thao tác trình duyệt web nặng, nhưng vận hành nặng hạ tầng Docker hơn Paperclip. |
| **8. Agency Swarm** (`VRSEN/agency-swarm` v1.11+) | **Không dùng được gói 20x** (Framework Python xây trên OpenAI Responses API / LiteLLM đòi API Key trả phí). | Dựa vào Thread State + Vector Store File Search / tích hợp ngoài (`Mem0`). | Phụ thuộc embedding của API trả phí. | **Thấp cho non-coder:** Phải viết code Python định nghĩa `Agent`, luồng giao tiếp có hướng `Agency([ceo, [ceo, mkt]])` và tự dựng UI. | Tư duy phân cấp giống phòng ban thật, nhưng bị loại do rào cản Python + bắt buộc trả phí API token. |
| **9. MetaGPT** (`FoundationAgents/MetaGPT`) | **Không dùng được gói 20x** (Gọi API trực tiếp, tiêu thụ lượng token khổng lồ). | Bộ nhớ vai trò ngắn hạn + xuất tài liệu SOP theo dây chuyền lắp ráp. Rất yếu về trí nhớ tích lũy xuyên suốt nhiều tháng. | Trung bình. | **Thấp cho Marketing/Content:** Toàn bộ SOP cứng của MetaGPT xoay quanh **Công ty Phần mềm** (`PM -> Architect -> Engineer -> QA`), không hợp sáng tạo nội dung. | **Loại bỏ** đối với bài toán AI Office phi lập trình. |
| **10. CrewAI & LangGraph** | **Không dùng được gói 20x** (Thư viện lập trình gọi API SDK; đặc biệt CrewAI ngốn gấp **~2.2x–3x lượng token** so với LangGraph do lặp lại `role/goal/backstory` mỗi bước). | **LangGraph:** Rất mạnh nếu lập trình viên tự dựng `PostgresSaver` + `BaseStore` (long-term namespace memory).<br>**CrewAI:** Tích hợp sẵn ChromaDB/SQLite + `Mem0`, nhưng hộp đen khó gỡ lỗi tiếng Việt. | Tốt nếu lập trình viên tự chọn embedding đa ngôn ngữ và viết bộ lọc NFC. | **Rất thấp nếu Founder không muốn duy trì đội kỹ sư Python/TS:** Cả hai là bộ khung lập trình (Developer SDK), không phải sản phẩm văn phòng mở lên dùng ngay. | Chỉ phù hợp khi xây sản phẩm SaaS thương mại dùng API Key, **sai bài toán** tối ưu gói thuê bao Claude 20x. |

---

### 3.3. Phân Tích Chuyên Sâu Từng Nhóm Giải Pháp Trên 3 Trục Đánh Giá Cốt Lõi

#### 1. Rowboat (`rowboatlabs/rowboat` — v1.0.9+, Apache-2.0, Y Combinator)
- **(1) Tương thích Claude 20x:** Từ các bản phát hành giữa và cuối năm 2026 (*Rowboat Knowledge* 02/2026, *Work Surfaces* 07/2026, *Rowboat Spaces* `v1.0.3–v1.0.9`), Rowboat đã tích hợp sẵn một **ACP (Agent Client Protocol) Client** cho phép kết nối trực tiếp các tiến trình **`Claude Code`** chạy trên máy của bạn vào phòng làm việc chung (*Spaces* và *Code Mode*). Nhờ đó các chuyên viên chạy bằng `Claude Code` tiêu thụ hợp lệ gói Claude 20x. Lưu ý duy nhất: tác vụ chạy nền tự động cập nhật đồ thị của *Rowboat Brain* mặc định gọi LLM qua cấu hình model (có thể cắm mô hình miễn phí chạy cục bộ qua `Ollama` / `LM Studio` hoặc một API key giá siêu rẻ như Gemini Flash chỉ tốn vài USD/tháng, trong khi toàn bộ việc nặng về Chiến lược, Nghiên cứu, Viết bài giao cho các agent `Claude Code` trên gói 20x).
- **(2) Độ bền bộ nhớ dài hạn:** Đây là điểm sáng lớn nhất của Rowboat trên thị trường 2026. Thay vì "tìm kiếm lạnh" (cold retrieval) trên các đoạn hội thoại vụn như OpenMausBot, Rowboat duy trì **"The Brain" — một kho tệp Markdown tương thích hoàn toàn với Obsidian** ngay trên ổ cứng cục bộ, tự động liên kết hai chiều giữa `Con người (People)`, `Dự án (Projects)`, `Chủ đề (Topics)`, `Biên bản họp (Meetings)` và `Giọng văn (Brand/Email Voice)`. Người dùng mở thư mục lên đọc, sửa tay bằng tiếng Việt bất cứ lúc nào — bộ nhớ tích lũy dày lên theo thời gian thay vì bị đẩy vào thùng rác `archive.md`.
- **(3) Phù hợp phòng ban Marketing/Content/Research:** Rất thân thiện. Có sẵn trình duyệt cô lập (đăng nhập sẵn tài khoản mạng xã hội/công cụ nghiên cứu mà không lộ cookie chính), bảng kế hoạch Markdown chuyển đổi trực tiếp sang Kanban, và khả năng tự dựng các *Work Surfaces* (ứng dụng web nội bộ nhỏ để quản lý chiến dịch quảng cáo, theo dõi phản hồi khách hàng). Điểm trừ so với Paperclip là thiên về cộng tác phẳng kiểu Slack/Notion hơn là quản trị phân cấp CEO -> Giám đốc -> Nhân viên kèm khóa nhiệm vụ nghiêm ngặt.

#### 2. OpenClaw (`v2.0 / 2026.8.1+`)
- **(1) Tương thích Claude 20x:** OpenClaw từng là công cụ phổ biến nhất đầu năm 2026 để chạy agent cá nhân qua OAuth Claude Max, nhưng chính sự phổ biến này cộng với sự cố bảo mật chợ kỹ năng *ClawHavoc* (02/2026) và việc tác giả chuyển giao dự án cho quỹ (14/02/2026) đã dẫn trực tiếp tới lệnh chặn OAuth ngày **04/04/2026** của Anthropic. Hiện tại, cấu hình Anthropic trực tiếp trên OpenClaw **bắt buộc dùng API Key trả phí**. (Một số người dùng nâng cao lách bằng cách định tuyến qua adapter ACP/CLI phụ trợ hoặc chính Paperclip cũng cung cấp `packages/adapters/openclaw-gateway` để điều khiển OpenClaw như một nút phụ).
- **(2) Bộ nhớ & (3) Độ phù hợp phi kỹ thuật:** Bản `2026.8+` cải tiến mạnh hệ thống file `SOUL.md` + `MEMORY.md` kèm công cụ tìm kiếm lai `QMD` (kết hợp BM25 và Vector Embeddings cục bộ). Tuy nhiên mô hình "một quản gia cá nhân nối Telegram/WhatsApp" không giải quyết tốt bài toán phân quyền, nghiệm thu sản phẩm đầu ra (`work_products`) và quản lý tiến độ song song của 4 phòng ban chuyên môn.

#### 3. n8n AI Agent Teams + Mô hình Kết hợp MCP (`n8n-mcp`)
- **(1) Tương thích Claude 20x:** Nếu kéo thả khối `AI Agent` + `Anthropic Chat Model` bên trong n8n, bạn **bắt buộc phải trả tiền API theo token** (không dùng được gói 20x). Tuy nhiên, kiến trúc cực kỳ thông minh đang được các đội Marketing hiện đại áp dụng năm 2026 là **đảo chiều điều khiển**: Đặt **Paperclip (`claude_local`)** làm bộ não suy luận và sáng tạo nội dung (chạy miễn phí thêm trên gói Claude 20x), sau đó gắn **n8n làm MCP Server / Webhook thực thi** để các agent Claude gọi n8n đi lấy số liệu Google Analytics, Meta Ads, cào dữ liệu đối thủ, đẩy bài nháp lên WordPress/CMS hoặc gửi báo cáo qua Telegram/Lark!
- **(2) Bộ nhớ & (3) Độ phù hợp:** n8n cực kỳ trực quan cho nhân sự vận hành Marketing khi xây dựng các đường ống dữ liệu lặp đi lặp lại (Data Pipelines), giúp tiết kiệm hàng chục nghìn token ngữ cảnh cho Claude vì Claude không phải tự xử lý JSON thô từ các API quảng cáo.

#### 4. `claude-office` (`W17ant/Claude-Office`, `paulrobello/claude-office`), OpenBot (`CopilotKit`), CrewAI, LangGraph, MetaGPT & Agency Swarm
- **`claude-office`:** Cần làm rõ một hiểu lầm phổ biến — `claude-office` **hoàn toàn không phải hệ điều phối đa tác tử và không có bất kỳ cơ chế bộ nhớ nào**. Nó là giao diện đồ họa Pixel-Art 2D (viết bằng PixiJS / Next.js + FastAPI/Node WebSocket) lắng nghe các sự kiện Hook của Claude Code (`SessionStart`, `PreToolUse`, `SubagentStart`) để vẽ hình nhân vật đi lại, gõ phím, đọc tài liệu trong văn phòng ảo. Bạn hoàn toàn có thể cài `claude-office` chạy song song trên cùng máy chủ với Paperclip để có màn hình quan sát trực quan sinh động mà không tốn thêm 1 token nào!
- **OpenBot (`CopilotKit/OpenBot` v1.0.2):** Nền tảng mã nguồn mở tự host cấp cho mỗi "đồng nghiệp AI" một máy tính & trình duyệt riêng kèm giao thức `AG-UI` và cổng kiểm duyệt `Policy Gateway`. Rất mạnh nếu phòng Research/Marketing cần tự động hóa thao tác trình duyệt web phức tạp (click, đăng nhập, chụp màn hình đối thủ), nhưng yêu cầu cấu hình hạ tầng container nặng hơn và cần cầu nối tùy chỉnh nếu muốn tận dụng trọn vẹn gói Claude 20x qua CLI.
- **CrewAI, LangGraph, Agency Swarm, MetaGPT:** Đều là các **thư viện lập trình Python/TypeScript phụ thuộc cứng vào API Key trả phí theo lượng dùng**. Đặc biệt kết quả benchmark độc lập năm 2026 trên cùng mô hình Claude Opus cho thấy một luồng *"1 Điều phối + 3 Chuyên viên"* trên **CrewAI tiêu tốn tới ~41.000 tokens/lượt (gấp ~2,2 lần LangGraph ở mức 18.500 tokens và gấp ~1,86 lần Claude Agent SDK)** do cơ chế nhồi lặp lại toàn bộ `role`, `goal`, `backstory` vào mọi bước gọi hàm. Với một Founder đã sở hữu gói thuê bao **Claude 20x**, việc chuyển sang các framework này vừa **mất quyền lợi gói 20x**, vừa gánh thêm chi phí API đắt đỏ hàng tháng và gánh nặng bảo trì code Python.

---

## Phần 4: Kiến Trúc Đề Xuất Thực Chiến Cho Founder Việt Nam (Văn Phòng AI 4 Phòng Ban Trên Gói Claude 20x)

Từ toàn bộ bằng chứng kiểm toán mã nguồn ở trên, kiến trúc tối ưu nhất để giải quyết **100% căn bệnh "mất trí nhớ" tiếng Việt** đồng thời khai thác **tối đa & hợp pháp gói Claude 20x** là mô hình **3 Tầng Tách Biệt Trách Nhiệm (Control Plane + Shared NFC Knowledge Vault + Automation Tools)**:

### 4.1. Sơ Đồ Kiến Trúc Tổng Thể

1. **Tầng Điều Phối & Quản Trị Tổ Chức (Control Plane): `Paperclip AI` với Adapter `claude_local`**
   - Chạy trên máy chủ Linux/macOS hoặc VPS bảo mật qua **Tailscale / HTTPS**.
   - Xác thực bằng lệnh **`claude login` trực tiếp trên terminal máy chủ** (lưu refresh token tự gia hạn vào `~/.claude/.credentials.json`, tuyệt đối `unset ANTHROPIC_API_KEY` trong môi trường chạy Paperclip, không dùng nút Web UI `setup-token` vốn bị chặn `503` trên môi trường `local`/`ssh`).
   - Thiết lập **6–7 nhân sự AI tinh gọn** (tránh import bừa 50–167 agents gây nghẽn rate limit 20x), chắt lọc tinh hoa từ 3 bộ mẫu `taches-creative`, `product-compass-consulting` và `agency-agents`:
     1. **`ceo` / `chief-of-staff` (Tổng Điều Phối & Quản Trị Tri Thức):** Nhận đề bài từ Founder, phân rã thành các `Issues` con gắn `Goal`, kiểm tra chất lượng đầu ra và **chịu trách nhiệm cập nhật Sổ cái Tri thức Công ty**. (Chỉ bật `timer` 4 giờ/lần + `wakeOnMention`).
     2. **`strategy-director` (Phòng Chiến Lược):** Định vị thương hiệu, mô hình kinh doanh, ma trận GTM, kế hoạch quý (kế thừa bộ khung tư duy từ `taches-creative` & `product-compass`).
     3. **`research-lead` (Phòng Nghiên Cứu Thị Trường & Đối Thủ):** Phân tích khách hàng mục tiêu (ICP/Persona), theo dõi đối thủ, tổng hợp xu hướng (kế thừa 8 mẫu nghiên cứu từ `taches-creative` + routine sáng).
     4. **`marketing-lead` / `cmo` (Trưởng Phòng Marketing & Growth):** Thiết kế chiến dịch đa kênh, phễu chuyển đổi, lịch biên tập (Content Calendar), phân bổ KPI/North Star Metric.
     5. **`content-creator` (Chuyên Viên Sáng Tạo Nội Dung Đa Kênh):** Viết bài chuyên sâu (Blog/PR/Email), kịch bản ngắn (TikTok/Reels/Shorts), bài đăng Social theo đúng chuẩn *Brand Voice Tiếng Việt*.
     6. **`seo-brand-auditor` (Kiểm Định SEO/AEO & Giữ Chuẩn Thương Hiệu):** Rà soát tối ưu tìm kiếm, kiểm tra tính nhất quán thông điệp và đối chiếu dữ kiện thực tế trước khi trình Founder duyệt (`approvals`).

2. **Tầng Bộ Nhớ Dài Hạn Chống Quên Tuyệt Đối (Shared Workspace + NFC Markdown Knowledge Graph):**
   - Khắc phục điểm mù "cô lập phiên theo từng Issue" của Paperclip bằng cách trỏ `cwd` (`project_workspace`) của **toàn bộ 6 nhân sự AI vào CÙNG MỘT THƯ MỤC DỰ ÁN CỐ ĐỊNH** (ví dụ `/srv/ai-office/company-hq/`, tắt chế độ tách `git_worktree` cô lập cho các phòng ban phi kỹ thuật).
   - Tại gốc `/srv/ai-office/company-hq/CLAUDE.md`, đặt một **Bản Đồ Tri Thức Tinh Gọn (<150 dòng)** được Claude Code tự động nạp vào **100% mọi phiên mới của mọi phòng ban**:
     ```markdown
     # HIẾN PHÁP & BẢN ĐỒ TRI THỨC VĂN PHÒNG AI (CHUẨN UNICODE NFC)

     ## 1. Quy Tắc Bộ Nhớ Bắt Buộc Trước & Sau Mỗi Nhiệm Vụ (Anti-Forgetting Protocol)
     - TRƯỚC khi thực hiện bất kỳ Issue mới nào, BẮT BUỘC đọc tệp chỉ mục của mảng liên quan trong `./knowledge/_INDEX.md` và `./knowledge/brand/brand-voice-vi.md`.
     - SAU khi hoàn thành nghiên cứu, chiến lược hoặc chiến dịch được duyệt, KHÔNG ĐƯỢC chỉ để kết quả nằm trong comment của Issue. BẮT BUỘC đúc kết các quyết định, số liệu, bài học cốt lõi ghi vào đúng thư mục `./knowledge/{strategy,research,marketing,content,decisions}/` với mã hóa UTF-8 chuẩn **Unicode NFC** và cập nhật 1 dòng tóm tắt vào `./knowledge/_INDEX.md`.
     - Khi chuyển giao công việc phức tạp hoặc đóng phiên dài, sử dụng kỹ năng `context-handoff` lưu biên bản vào `./knowledge/handoffs/<issue-identifier>.md`.

     ## 2. Cấu Trúc Kho Tri Thức Chung (`./knowledge/`)
     - `./knowledge/_INDEX.md` — Mục lục tổng hợp toàn bộ tài liệu sống của công ty
     - `./knowledge/brand/` — Định vị thương hiệu, chân dung ICP, quy chuẩn giọng văn & từ vựng cấm/khuyến nghị tiếng Việt
     - `./knowledge/strategy/` — OKRs quý, kế hoạch GTM, quyết định giá & sản phẩm (ADR kinh doanh)
     - `./knowledge/research/` — Hồ sơ đối thủ cạnh tranh, báo cáo thị trường, tổng hợp insight khách hàng
     - `./knowledge/marketing/` — Kế hoạch chiến dịch, lịch nội dung (Content Calendar), kết quả đo lường hiệu quả
     - `./knowledge/content/` — Thư viện bài mẫu đạt hiệu quả cao (Winning Hooks/Angles), khung kịch bản chuẩn
     ```
   - **Tích hợp tìm kiếm tiếng Việt chuẩn xác:** Gắn thêm một MCP Server tìm kiếm tri thức cục bộ vào `.claude.json` của workspace (như **QMD MCP** dùng mô hình embedding đa ngôn ngữ `bge-m3` / `multilingual-e5` hoặc đồng bộ thư mục `./knowledge/` này mở trực tiếp bằng **Obsidian / Rowboat** để Founder vừa đọc sửa bằng mắt thường, vừa có đồ thị liên kết hai chiều) — kèm một Git pre-commit hook 5 dòng lệnh Node/Python tự động ép `.normalize("NFC")` lên mọi tệp `.md` để xóa sổ vĩnh viễn lỗi lệch bảng mã NFD/NFC của tiếng Việt! (Phần thiết kế chi tiết hệ thống Memory/RAG tiếng Việt sẽ kết nối liền mạch với các Track chuyên sâu về Memory).

3. **Tầng Công Cụ & Tự Động Hóa Ngoài (Execution & Visualization Layer — Tùy chọn mở rộng):**
   - Gắn **n8n** (qua MCP hoặc Webhook) để thực thi các tác vụ đăng bài, kéo báo cáo số liệu quảng cáo, cào dữ liệu web định kỳ mà không làm bẩn cửa sổ ngữ cảnh của Claude.
   - Nếu thích trải nghiệm quan sát trực quan, chạy thêm **`claude-office`** lắng nghe Claude Code Hooks của thư mục `/srv/ai-office/company-hq/` để theo dõi trực tiếp 6 nhân sự đang đọc tài liệu hay viết bài theo thời gian thực.

---

### 4.2. Bảng Kiểm Tra Triển Khai Nhanh (Checklist Chống Mất Trí Nhớ & Chống Khóa Tài Khoản)

1. **Xác thực gói Claude 20x:** Dùng `claude login` trực tiếp qua SSH trên VPS chạy Paperclip; kiểm tra `env | grep ANTHROPIC` đảm bảo rỗng (`unset ANTHROPIC_API_KEY`) để `claude_local` chạy chuẩn chế độ `subscription`.
2. **Bảo vệ hạn mức 5-giờ của gói 20x:** Tắt `timer` định kỳ cho toàn bộ nhân viên cấp dưới (`intervalSec: 0`), chỉ bật đánh thức theo sự kiện giao việc/nhắc tên (`assignment` + `on_demand`); đặt trần đồng thời `maxConcurrentRuns = 2` hoặc `3`; gắn kỹ năng `memory-flush` chạy định kỳ cuối tuần (Chủ nhật) để cô đọng `./knowledge/_INDEX.md`.
3. **Ngăn chặn mất phiên ngẫu nhiên trên Paperclip:** Sau khi chốt nội dung `AGENTS.md` và bộ `SKILL.md` cho từng phòng ban, hạn chế sửa đổi lặt vặt hàng giờ vì mỗi lần đổi nội dung `AGENTS.md` hoặc danh sách skill sẽ làm đổi `promptBundleKey` (`execute.ts:815-824`) và `sessionConfigMetadata.fingerprint` (`session-preparation.ts:158`), gây reset phiên đang mở. Mọi kiến thức biến động hàng ngày phải đặt trong `./knowledge/*.md` để Claude đọc qua công cụ File Read thay vì nhồi vào `AGENTS.md`!
4. **Chuẩn hóa tiếng Việt tuyệt đối:** Mọi tệp Markdown trong kho tri thức chung đều lưu chuẩn **UTF-8 NFC**, đặt tên tệp không dấu gạch ngang rõ nghĩa (`icp-khach-hang-nu-25-35.md`) kèm mô tả tiếng Việt có dấu đầy đủ trong `./knowledge/_INDEX.md` để dù tìm theo tên file không dấu hay đọc ngữ nghĩa tiếng Việt có dấu, mọi agent của cả 4 phòng ban đều truy xuất chính xác 100%.
