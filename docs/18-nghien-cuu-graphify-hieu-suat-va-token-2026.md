# Cẩm Nang 18: Kiểm Toán Chuyên Sâu Mã Nguồn `Graphify-Labs/graphify` (`v0.9.125`) — Sự Thật Về Hiệu Suất & Bài Toán Giảm Token (2026)

> **Mục tiêu kiểm toán:** Đánh giá độc lập ở cấp độ mã nguồn đối với kho **[`Graphify-Labs/graphify`](https://github.com/Graphify-Labs/graphify)** (nhánh mặc định `v8`, bản phát hành `v0.9.125` ngày `2026-12-02`) nhằm trả lời dứt khoát hai câu hỏi cốt lõi: **(1) Công cụ này có thực sự giúp giảm token (như con số `71.5x` lan truyền) không?** và **(2) Có giúp tăng hiệu suất làm việc của Agent lập trình không, đặc biệt khi đặt cạnh hệ sinh thái `VanPhongAI` và các MCP đã cài sẵn trên máy?**
>
> **Ngày thu thập & đối chiếu trực tiếp GitHub API / Source HEAD:** `2026-12-03`.

---

## 1. Hồ Sơ Kho Mã Nguồn & Kết Luận Điều Hành (Trả Lời Thẳng Trong 60 Giây)

### 1.1. Thông số thực tế từ GitHub API (`2026-12-03`)

| Thuộc tính | Số liệu xác thực trực tiếp | Ghi chú kỹ thuật |
| :--- | :--- | :--- |
| **Kho mã nguồn** | `Graphify-Labs/graphify` (trước đây: `safishamsi/graphify`) | Hậu thuẫn bởi **Y Combinator S26** (`graphify.com`) |
| **Phiên bản mới nhất** | **`v0.9.125`** (nhánh mặc định: `v8`) | Phát hành `2026-12-02T12:21:13Z` |
| **Tên gói PyPI** | **`graphifyy`** *(hai chữ `y`)* | Lệnh CLI vẫn là `graphify` và `graphify-mcp` |
| **Quy mô cộng đồng** | **`156.332` ⭐** · `15.034` forks · **`1.773` open issues** | Tăng trưởng cực nhanh từ ngày tạo `2026-04-03` |
| **Giấy phép (`LICENSE`)** | **`Apache-2.0`** *(chuyển từ `MIT`, lưu tại `NOTICE`)* | Không còn thuần `MIT` cho các phần đóng góp mới |
| **Ngôn ngữ & Phụ thuộc lõi** | **Python `3.11.5 – 3.14`** (`networkx`, `numpy`, `rapidfuzz`, `pyyaml`, `26` gói `tree-sitter-*`) | Hỗ trợ phân tích cú pháp cục bộ `~40` ngôn ngữ |

### 1.2. Kết luận thẳng: Có giảm token và tăng hiệu suất không?

1. **Về lời đồn "Giảm `71.5x` token": KHÔNG ĐÚNG với luồng làm việc thực tế của Agent hiện đại.**
   - Kiểm tra trực tiếp tệp `graphify/benchmark.py` (dòng `35–95`) cho thấy con số `71.5x` được tính bằng cách lấy **tổng số token nếu nhồi nguyên vẹn 100% cả 52 tệp vào một câu nhắc (`~123.488` token)** chia cho **đầu ra truy vấn đã bị khóa trần cứng ở `token_budget = 2.000` (`~1.726` token)**.
   - Không có công cụ lập trình hiện đại nào (Claude Code, Cursor, Codex, Antigravity) nhồi toàn bộ kho mã vào mỗi câu hỏi; tất cả đều dùng `ripgrep` kết hợp đọc khoanh vùng dòng.
   - Trên các bộ đo thực chiến độc lập với Agent thật (dựa trên `SWE-bench` và đa kho mã), mức tiết kiệm token ròng chỉ đạt **`8% – 32%`** ở nhóm câu hỏi *khám phá kiến trúc kho mã lớn chưa từng biết*. Ngược lại, ở nhóm tác vụ *sửa lỗi, viết tính năng, chỉnh sửa dòng code cụ thể*, `Graphify` thường làm **tăng tổng token tiêu thụ thêm `15% – 40%`** do hiệu ứng **"thuế đọc kép"**: kết quả `graphify query` chỉ trả về tên nút và số dòng (hoàn toàn không có thân hàm hay tóm tắt tệp), buộc Agent sau khi đọc đồ thị vẫn phải gọi `Read` mở lại tệp gốc.
2. **Về "Tăng hiệu suất (độ chính xác & tốc độ)": CÓ ÍCH cho định hướng kiến trúc vĩ mô, NHƯNG RỦI RO CAO khi sửa/xóa code và XUNG ĐỘT NẶNG với kho tài liệu tiếng Việt.**
   - **Điểm cộng thật:** Pha phân tích cây cú pháp (`Tree-sitter AST`) chạy cục bộ `100%`, tốn **`$0` tiền LLM**, dựng bản đồ trực quan `graph.html` rất đẹp và nâng tỷ lệ trả lời đúng câu hỏi liên tệp phức tạp trên kho `frappe/erpnext` (`~1 triệu LOC`) từ **`70.8%` lên `82.0%`** (theo `BENCHMARKS.md`, với chi phí trung bình **`~140.000` token/câu hỏi**).
   - **Điểm trừ chí mạng:** Bỏ sót code thủ tục nằm ngoài hàm/lớp, dễ báo **âm tính giả (`No affected nodes found`)** khi kiểm tra phụ thuộc, lỗi gọt dấu chữ `đ/Đ` tiếng Việt, thiếu từ dừng tiếng Việt làm nhiễu trọng số `IDF`, và nếu chạy mặc định `/graphify .` (không có cờ `--code-only`) trên `VanPhongAI` sẽ kích hoạt **hơn `170` subagent đốt từ `1,2` đến `2,0 triệu` token** ngay ở lần dựng đầu tiên.
3. **Đặt cạnh các công cụ đã cài sẵn trên máy của bạn:** Máy hiện tại đã có sẵn **`codebase-memory-mcp`** + **`codegraph`** (cho đồ thị mã nguồn) và **`ai-office-memory`** (cho kho tri thức tiếng Việt của `VanPhongAI`). Tổ hợp có sẵn này **nhanh hơn, chính xác hơn và tiết kiệm token thực tế tốt hơn `Graphify`**, nên bạn **không cần cài chồng `Graphify` vào dự án `VanPhongAI`**.

---

## 2. Giải Phẫu Kiến Trúc Mã Nguồn `Graphify v0.9.125`

Kiểm tra trực tiếp `ARCHITECTURE.md`, `docs/how-it-works.md` và cây thư mục `graphify/` trên nhánh `v8` cho thấy toàn bộ đường ống xử lý chạy qua 7 chặng nối tiếp bằng từ điển Python và đồ thị `NetworkX`:

```mermaid
flowchart LR
  Scan["1. detect.py\nPhân loại tệp & đếm từ"] --> P1["2A. Pass 1: extract.py\nTree-sitter AST (~40 ngôn ngữ)\nChạy cục bộ - 0 token LLM"]
  Scan --> P2["2B. Pass 2: transcribe.py\nfaster-whisper cho Audio/Video\nChạy cục bộ"]
  Scan --> P3["2C. Pass 3: skill.md / llm.py\nChia lô <=25 tệp / <=6000 dòng\nMỗi ảnh 1 subagent riêng (TỐN TOKEN)"]
  P1 --> Build["3. build.py + dedup.py\nHợp nhất nút AST & Semantic\nDựng đồ thị NetworkX"]
  P2 --> P3
  P3 --> Build
  Build --> Cluster["4. cluster.py + analyze.py\nPhân cụm Leiden / Louvain\nTìm God Nodes & cầu nối lạ"]
  Cluster --> Export["5. report.py + export.py\ngraph.json + GRAPH_REPORT.md\n+ graph.html tương tác"]
  Export --> Serve["6. serve.py (CLI / MCP)\nChỉ mục Trigram + IDF\nDuyệt BFS/DFS cắt ở 2000 token"]
```

### Bảng phân rã các tệp mã nguồn trọng tâm (đo dung lượng thực trên nhánh `v8`)

| Mô-đun trong `graphify/` | Dung lượng | Vai trò thực tế bên dưới nắp máy |
| :--- | :---: | :--- |
| `extractors/engine.py` + `extract.py` | `798 KB` + `714 KB` | Trái tim phân tích cú pháp song song (`ProcessPoolExecutor` vượt GIL của Python) cho `33` ngôn ngữ qua `tree-sitter` và `8` bộ đọc riêng (`SQL`, `Cobol`, `Pascal`, `Liquid`, `Dart`...). |
| `extractors/resolution.py` + `symbol_resolution.py` | `270 KB` + `44 KB` | Giải quyết liên kết liên tệp (`calls`, `imports`, `inherits`) theo tên ký hiệu và đường dẫn tương đối, gắn nhãn độ tin cậy `EXTRACTED` (`1.0`) hoặc `INFERRED` (`0.55 – 0.95`). |
| `cli.py` + `__main__.py` | `324 KB` + `51 KB` | Điểm vào dòng lệnh cho hơn 20 lệnh con (`extract`, `query`, `path`, `explain`, `affected`, `prs`, `watch`, `hook`...). |
| `serve.py` | `208 KB` | Máy chủ MCP (`stdio`/`http`) kiêm bộ máy chấm điểm truy vấn: chỉ mục `trigram` ký tự + trọng số `IDF` + duyệt lân cận `BFS`/`DFS` chặn mở rộng tại các siêu nút (`p99 hub threshold >= 50`). |
| `llm.py` + `skill*.md` (`16` biến thể) | `192 KB` + `~850 KB` | Điều phối trích xuất ngữ nghĩa cho tài liệu `.md`, `.pdf`, ảnh (qua subagent của IDE hoặc khóa API `Gemini`/`Kimi`/`Claude`/`OpenAI`/`Ollama`). |
| `build.py` + `cache.py` + `dedup.py` | `181 KB` + `161 KB` + `89 KB` | Ghép mảnh JSON thành đồ thị `NetworkX`, lưu bộ nhớ đệm băm `SHA256` theo tệp kèm chữ ký câu nhắc (`SPEC_PATH`), chống thu nhỏ đồ thị ngoài ý muốn (`shrink-guard`). |
| `install.py` + `hooks.py` | `141 KB` + `57 KB` | Ghi quy tắc `always_on` vào `CLAUDE.md`/`AGENTS.md`/`GEMINI.md`, cài `PreToolUse` hook chặn trước lệnh `Read`/`Grep` và cài `4` git hooks (`post-commit`, `post-checkout`, `post-merge`, `post-rewrite`). |
| `benchmark.py` | **`4.5 KB`** | Kịch bản tạo ra con số truyền thông `"71.5x fewer tokens"` (phân tích chi tiết tại Mục 3). |

---

## 3. Kiểm Toán Toán Học Con Số "71.5x Token" vs. Benchmark Thực Chiến

### 3.1. Sự thật bên trong `graphify/benchmark.py` (dòng `35–95`)

Đọc trực tiếp mã nguồn `graphify/benchmark.py` hé lộ công thức tạo ra tỷ lệ nén `71.5x` trong tài liệu quảng bá (`worked/karpathy-repos/review.md`):

1. **Tử số phóng đại (`corpus_tokens`):**
   - Mã nguồn tính `corpus_tokens = corpus_words * 100 // 75` trên toàn bộ kho mẫu gồm `29` tệp Python (`nanoGPT`, `minGPT`, `micrograd`) + `14` tệp Markdown + `5` bài báo PDF (`Attention Is All You Need`, `FlashAttention 1 & 2`...) + `4` ảnh = **`92.616` từ $\approx$ `123.488` token**.
   - Cách tính này giả định rằng *nếu không có Graphify, mỗi lần người dùng hỏi 1 câu, Agent sẽ nhét toàn bộ 52 tệp (kể cả 5 bài báo khoa học PDF) vào cửa sổ ngữ cảnh*. Thực tế, nếu tách riêng `29` tệp mã nguồn Python (bỏ 5 file PDF nặng chữ), ngay trong chính tệp `worked/karpathy-repos/review.md` của tác giả, tỷ lệ này lập tức tụt từ **`71.5x` xuống còn `8.8x`** (`16.997` token chia cho `1.929` token), và trên kho `worked/httpx` (`6` tệp) tỷ lệ chỉ còn **`~1.0x`**.
2. **Mẫu số bị khóa trần nhân tạo (`token_budget = 2000`):**
   - Hàm `_query_subgraph_tokens(G, question, depth=3, token_budget=2000)` gọi `_subgraph_to_text` cắt cụt chuỗi văn bản trả về ngay tại `char_budget = token_budget * 3` (`6.000` ký tự). Vì mẫu số bị ép cứng quanh ngưỡng `~1.700 – 2.000` token, bạn đem kho tài liệu càng lớn đặt lên tử số thì con số `X lần` càng phình to theo cấp số cộng mà không phản ánh việc Agent đã đủ thông tin để làm việc hay chưa.
3. **Bỏ qua truy vấn thất bại (`if qt > 0:` tại dòng `79`):**
   - Nếu một câu hỏi trả về `"No matching nodes found."` (`qt == 0`), vòng lặp bỏ qua luôn câu hỏi đó thay vì cộng chi phí Agent phải quay về chạy `grep` và mở tệp đọc chay.

### 3.2. Số liệu nghiêm túc hơn trong `BENCHMARKS.md` (nhánh `v8`, cập nhật `2026-07-05`)

Khác với khẩu hiệu viral thời kỳ đầu, tệp `BENCHMARKS.md` mới nhất của chính đội ngũ `Graphify-Labs` đo lường bài bản hơn nhiều và cho thấy bức tranh thực tế:

| Hạng mục đo trong `BENCHMARKS.md` | Tập dữ liệu | Kết quả của `Graphify` | Đối thủ cùng bài đo | Nhận định kỹ thuật khách quan |
| :--- | :--- | :--- | :--- | :--- |
| **Trí tuệ mã nguồn (`crosstool/`)** | `frappe/erpnext` (`~1M LOC`), `n = 6` câu hỏi khó liên tệp, chạy `Claude Opus 4.8` ($\le 14$ lượt) | Độ phủ ý đúng: **`82.0%`**<br>Tiêu thụ: **`~140.000` token/truy vấn** | Baseline `grep + read`: **`70.8%`** | **Tăng `+11.2` điểm % độ chính xác** trên kho 1 triệu dòng code, nhưng vẫn tốn **`~140K` token/phiên** vì Agent vẫn phải mở tệp nguồn xác minh chi tiết (không hề có chuyện chỉ tốn `2K` token là xong việc). |
| **Trí nhớ hội thoại dài hạn (`LOCOMO`)** | `locomo10.json` (`n = 300`), chấm bằng `Kimi K2.6` ($\kappa = 0.81$) | `recall@10`: **`0.497`**<br>`QA accuracy`: **`45.3%`**<br>Chi phí nạp: **`~$1.40`** | `supermemory`: `49.7%` QA (`$15.67` nạp)<br>`hybrid RRF`: `43.3%` QA<br>`mem0`: `27.3%` QA (`$3.48` nạp) | Đáng khen: hiệu quả chi phí nạp (`QA/USD`) rất tốt cho bài toán nối dữ kiện hội thoại đa phiên, chỉ nhỉnh hơn `hybrid RRF` thuần túy đúng `+2.0` điểm %. |
| **Trí nhớ dài hạn (`LongMemEval-S`)** | Tập tiếng Anh (`n = 50`) | `QA accuracy`: **`76.0%`** (`recall@10`: `0.844`) | `dense RAG`: **`76.0%`** (`recall@10`: `0.848`)<br>`BM25`: `70.0%` | Hòa điểm với `dense RAG` truyền thống. |

### 3.3. Đối chiếu 4 nguồn đánh giá độc lập bên ngoài (2026)

1. **Kiểm thử thực tế của Erik van de Blaak (`vandeblaak.com`, tháng `11/2026`)** trên kho mã sản xuất gồm `153` tệp PHP:
   - Ghi nhận tốc độ dựng AST cục bộ nhanh và miễn phí, nhưng phát hiện **lỗi bỏ sót toàn bộ mã nguồn cấp tệp nằm ngoài hàm/lớp**. Nghiêm trọng nhất: khi chạy kiểm tra phạm vi ảnh hưởng cho hàm bảo mật cốt lõi `Auth::requireAuth()`, công cụ trả về **`"No affected nodes found"`** trong khi thực tế có **`18` tệp khác nhau đang phụ thuộc trực tiếp** vào hàm này.
2. **Các bộ đo độc lập trên tác vụ sửa lỗi Agent (`r/LLMDevs`, `tokenade.net`, `kubeblogs`, nửa cuối `2026`):**
   - Khi đo toàn phiên sửa lỗi kiểu `SWE-bench`, các công cụ đồ thị mã nguồn giúp giảm trung bình **`8% – 32%` token** (với các MCP luôn thường trực trả kèm ngữ cảnh code như `CodeGraph` đạt tới `24% – 44%`), nhưng riêng mô hình gọi lệnh rời hoặc chỉ trả nhãn nút như `Graphify` thường bị Agent quay lại dùng `grep`/`Read` để xem thân hàm, làm lợi ích tiết kiệm token bị bào mòn mạnh ở các tác vụ viết code chi tiết.
3. **Nghiên cứu học thuật `RepoAtlas` (`arXiv`, cuối `2026` — đánh giá trên `SWE-bench Verified`):**
   - Ngay cả một kiến trúc đồ thị đa phương thức tối ưu hóa chuyên sâu cho `SWE-bench Verified` cũng chỉ giảm trung bình **`~5.8%` input token** và **`~7.8%` số lượt gọi mô hình** so với nền tảng chuẩn. Điều này chứng minh mọi tuyên bố giảm hàng chục lần token cho tác vụ kỹ thuật phần mềm thực thụ đều là phép so sánh lệch chuẩn.
4. **Đối chiếu trực tiếp với `DeusData/codebase-memory-mcp` (2026):**
   - Trên bài toán thuần mã nguồn, bản thực thi đơn tệp viết bằng C của `codebase-memory-mcp` kết hợp giải quyết kiểu dáng lai LSP cho độ trễ truy vấn thấp hơn, lược đồ cạnh giàu ngữ nghĩa lập trình hơn (`HTTP_CALLS`, `ASYNC_CALLS`, `DATA_FLOWS`, `OVERRIDE`) và trả thẳng đoạn mã nguồn qua `get_code_snippet` thay vì chỉ trả tên nút.

---

## 4. Bảy Điểm Mù Kỹ Thuật & Chi Phí Ẩn Phát Hiện Trực Tiếp Từ Mã Nguồn

### 4.1. Điểm mù #1 — "Quả bom Token" ở Pha 3 khi chạy trên kho đa phương tiện như `VanPhongAI`
Đọc `graphify/skill.md` (dòng `235–296`), khi người dùng gõ `/graphify .` mà **quên truyền cờ `--code-only`**, quy trình bắt buộc diễn ra như sau:
- Mỗi lô tài liệu văn bản cắt tối đa `20–25` tệp và không quá `~6.000` dòng; tệp dài quá `2.000` dòng tách riêng 1 subagent.
- **Mỗi tệp hình ảnh (`.png`, `.jpg`, `.svg`) bắt buộc tách riêng 1 subagent độc lập** (*"Each image gets its own chunk"* — dòng `279`).
- **Mỗi tệp âm thanh/video (`.mp3`, `.mp4`)** kích hoạt `faster-whisper` dịch sang chữ rồi đẩy tiếp vào subagent đọc ngữ nghĩa.
- **Mô phỏng định lượng ngay trên kho `D:\Viet\VanPhongAI` hiện tại** (đo thực tế bằng `git ls-files` ngày `2026-12-03`: tổng cộng **`1.499` tệp**, gồm `800` tệp code/cấu hình, **`348` tệp Markdown dài `611.423` từ $\approx$ `815.000` token**, **`156` ảnh `.png` sprite văn phòng**, và **`99` tệp âm thanh hiệu ứng `.mp3`**):
  - Nếu chạy toàn kho không lọc, Pha 2 sẽ cố chép lời `99` tệp tiếng động game, còn Pha 3 sẽ tung ra **hơn `170` subagent song song** (`156` subagent nhìn ảnh sprite + `~20` subagent đọc `815K` token tài liệu tiếng Việt), tiêu tốn ước tính **`1,2 – 2,0 triệu token` ngay trong lần chạy đầu tiên** chỉ để lập chỉ mục những thứ không cần thiết!

### 4.2. Điểm mù #2 — Đầu ra `query_graph` không có thân hàm hay tóm tắt tệp ("Thuế Đọc Kép")
Kiểm tra hàm `_subgraph_to_text` trong `graphify/serve.py` (dòng `1715–1795`), mỗi nút được xuất ra đúng một dòng trần trụi:
```text
NODE APIRouter [src=fastapi/routing.py loc=L2210 community=Routing]
EDGE APIRouter --calls--> get_request_handler() [EXTRACTED at=fastapi/routing.py:L2380]
```
Chính tệp thiết kế nội bộ **`docs/node-summaries-rfc.md`** của hãng cũng thẳng thắn thừa nhận hạn chế này: hiện tại đồ thị **chưa có nổi 1 câu tóm tắt chức năng cho từng tệp**, khiến Agent sau khi tốn `~1.500 – 2.000` token nhận danh sách nút vẫn phải gọi tiếp `Read` mở từng tệp ra đọc xem hàm đó nhận tham số gì, trả về kiểu gì và xử lý ngoại lệ ra sao.

### 4.3. Điểm mù #3 — Chi phí ngầm của bước mở rộng từ vựng `.vocab.txt` (`references/query.md`)
Trong `graphify/skills/claude/references/query.md` (`Step 0 — Constrained query expansion`), tài liệu quy định **bắt buộc trước khi chạy truy vấn**: vì bộ khớp lệnh CLI chỉ so khớp chuỗi con + `IDF` (không hiểu từ đồng nghĩa hay câu hỏi khác ngôn ngữ với tên hàm tiếng Anh), Agent phải chạy Python trích xuất toàn bộ từ vựng nhãn nút ra `graphify-out/.vocab.txt` rồi **đọc tệp `.vocab.txt` đó vào cửa sổ ngữ cảnh** để tự chọn tối đa 12 từ khóa. Trên kho mã vài chục nghìn nút, riêng bước đọc `.vocab.txt` này đã ngốn ngầm **`5.000 – 15.000` token đầu vào** trước cả khi lệnh truy vấn thật được gọi!

### 4.4. Điểm mù #4 — Hai lỗi xử lý Tiếng Việt nghiêm trọng trong `graphify/serve.py`
Kiểm tra trực tiếp `graphify/serve.py` (dòng `301–390`) phát hiện 2 lỗi chí mạng khi làm việc bằng tiếng Việt:
1. **Mù chữ `đ/Đ` (`U+0111` / `U+0110`):** Hàm `_strip_diacritics` (dòng `301–307`) chỉ dùng `unicodedata.normalize("NFKD", text)` rồi lọc dấu kết hợp. Trong bảng mã Unicode chuẩn, chữ `đ` là ký tự có gạch ngang thân chứ không phải `d + dấu`, nên `NFKD("đổi đơn")` vẫn giữ nguyên chữ `đ`, làm hỏng hoàn toàn phép khớp không dấu giữa `"đơn hàng"` và `"don hang"`. *(Ngược lại, `mcp/office_memory_mcp.py` dòng `124–130` của `VanPhongAI` đã xử lý triệt để điểm mù này bằng hàm `fold_vn` thay thế tường minh `đ/Đ -> d/D` trên chuẩn `NFC`)*.
2. **Không có danh sách hư từ (`stopwords`) tiếng Việt:** Tập `_QUERY_STOPWORDS` (dòng `355–420`) chỉ nạp từ dừng tiếng Anh, Đức, Pháp, Tây Ban Nha, Bồ Đào Nha và Ý. Khi bạn đặt câu hỏi tiếng Việt (ví dụ: *"làm sao để kiểm tra luồng thanh toán"*), các hư từ *"làm"*, *"sao"*, *"để"* không hề bị lọc bỏ. Vì chúng cực hiếm trong kho mã tiếng Anh, hàm `_compute_idf` sẽ cấp cho các từ vô nghĩa này **điểm `IDF` cao kịch trần**, kéo chệch hướng hạt giống duyệt đồ thị (`BFS seed`) — đúng căn bệnh mà chính tác giả đã ghi chú ở lỗi `#1900` cho tiếng Đức nhưng chưa từng vá cho tiếng Việt!

### 4.5. Điểm mù #5 — Nguy cơ "Tự Tin Sai" (`False Negatives`) khi phân tích phạm vi ảnh hưởng
Trong `graphify/affected.py` và `extractors/resolution.py`, khi gặp lời gọi hàm động, dependency injection, truyền callback nhiều tầng hoặc trùng tên phương thức (`update()`, `render()`, `handle()`) giữa nhiều lớp trong TypeScript/Python, bộ giải quyết ưu tiên bỏ cạnh hoặc chỉ nối theo tên gần nhất thay vì suy diễn kiểu đầy đủ như trình biên dịch (`tsc` / `pyright`). Nếu Agent tin tuyệt đối vào kết quả `graphify affected` để xóa hàm hoặc sửa chữ ký hàm mà không kiểm chứng lại bằng `ripgrep`/`tsc`, nguy cơ làm gãy sản phẩm là rất thật.

### 4.6. Điểm mù #6 — Độ trễ `PreToolUse` Hook trên Windows & xung đột lịch sử Git
- Khi cài `graphify claude install --project`, công cụ chèn hook `graphify hook-guard` chặn trước các lệnh `Read`, `Grep`, `Glob`, `Bash` (giới hạn chờ `2 giây`/lần gọi). Trên Windows, việc khởi chạy tiến trình Python kiểm tra tệp ở mỗi lần Agent đọc file gây độ trễ cộng dồn đáng kể và chồng chéo trực tiếp lên hệ thống 5 hook `memory_shield_hook.py` đang vận hành mượt trong `VanPhongAI/.claude/settings.json`.
- Ngoài ra, nếu bật `graphify hook install` cho Git, tệp `graphify-out/graph.json` (nặng từ vài trăm KB đến hàng chục MB) **bị ghi lại toàn bộ sau mỗi lần `git commit`** (`claude-md.md` dòng `11` tự thừa nhận: *"rewritten whole on every build, so a large diff to it in a pull request is expected"*), làm phình kích thước `.git` rất nhanh.

### 4.7. Điểm mù #7 — Tiếp thị `Graphify Cloud` gắn sẵn trong CLI và `SKILL.md`
Kiểm tra `tests/test_cloud_cta.py` và cuối tệp `graphify/skill.md` (dòng `805–817`):
- CLI tự động in lời mời đăng ký `https://app.graphify.com/signup?...utm_campaign=oss` ở các lần dựng thứ `1`, `5`, và `20` trên màn hình thiết bị đầu cuối (và đổi sang bán gói **Pro** khi đồ thị vượt ngưỡng `>= 25.000` nút), trừ khi người dùng chủ động đặt biến môi trường `GRAPHIFY_NO_CTA=1`.
- Bản thân tệp `SKILL.md` nạp vào Agent cũng chứa mục hướng dẫn Agent chủ động gợi ý người dùng đăng ký `Graphify Cloud` khi cần làm việc đa kho mã hoặc duyệt PR. Cơ chế này đi ngược lại **Điều 4 Hiến pháp `CLAUDE.md` của `VanPhongAI`** (*"tuyệt đối không chèn link tiếp thị / upsell từ công cụ ngoài"*).

---

## 5. Đối Chiếu Trực Tiếp `Graphify` Với Bộ Công Cụ Đã Có Sẵn Trên Máy Của Bạn

Điểm đắt giá nhất rút ra từ đợt kiểm toán này: trên máy làm việc hiện tại của bạn **đã có sẵn 3 máy chủ MCP chuyên biệt** ghép lại vượt xa `Graphify` ở từng mảng riêng lẻ:

| Tiêu chí kỹ thuật | `Graphify` (`v0.9.125`) | `codebase-memory-mcp` *(Đã có trên máy)* | `CodeGraph` *(Đã có trên máy)* | `ai-office-memory` *(Đang chạy trong `VanPhongAI`)* |
| :--- | :--- | :--- | :--- | :--- |
| **Mục tiêu cốt lõi** | Đồ thị hỗn hợp (Code + Docs + PDF + Ảnh/Video) + Báo cáo HTML trực quan | Đồ thị cấu trúc mã nguồn chuyên sâu tốc độ cao cho Agent | Đồ thị mã nguồn & chuỗi gọi hàm tức thời qua MCP | Bộ nhớ doanh nghiệp Tiếng Việt chuẩn hóa, chống quên & kiểm duyệt văn phong |
| **Nền tảng thực thi** | Python + NetworkX nạp tệp `graph.json` | **Single static C binary** + SQLite cục bộ | SQLite + FTS5 + Tree-sitter | Python `3.12+` không phụ thuộc ngoài + SQLite WAL + FTS5 |
| **Chi phí LLM khi lập chỉ mục** | `$0` cho Code; **Rất đắt** cho Docs/PDF/Ảnh/Audio | **`$0` tuyệt đối** | **`$0` tuyệt đối** | **`$0` tuyệt đối** |
| **Trả kèm đoạn mã nguồn thật (`Snippet`)** | **Không** *(chỉ trả tên nút + dòng; cần đọc lại tệp)* | **Có (`get_code_snippet`)** trong `~500` token | **Có (`codegraph_explore`)** trả kèm thân hàm liên quan | **Có** trả nguyên văn quy tắc/sự kiện `[FACT-xxx]` còn hiệu lực |
| **Độ chính xác phân tích phụ thuộc code** | Trung bình – Khá (Tree-sitter + khớp tên cục bộ) | **Rất cao** (Tree-sitter `150+` ngôn ngữ + lai LSP + truy vấn Cypher + `check_index_coverage`) | **Cao** (kiểm chứng độ chính xác với trình biên dịch, đồng bộ tức thì) | Không dành cho AST code (chuyên trị tài liệu nghiệp vụ & lịch sử quyết định) |
| **Xử lý Tiếng Việt (`NFC`, `đ/Đ`, hư từ)** | **Yếu** (lỗi `NFKD` với `đ/Đ`, không có stopwords tiếng Việt) | Trung lập cho tên hàm ASCII | Trung lập cho tên hàm ASCII | **Chuẩn 100%** (`NFC` bắt buộc, `đ/Đ -> d/D`, cụm từ ghép 2 âm tiết, lọc văn mẫu VN) |
| **Quản lý tính thời sự của thông tin** | Hash tệp `SHA256` (không hiểu quy tắc cũ hết hạn) | Theo dõi thế hệ chỉ mục & `detect_changes()` từ `git diff` | Tự động cập nhật theo thay đổi tệp | **Dòng thời gian kép (`valid_from`, `valid_until`, `superseded`)** — `0%` lẫn bảng giá cũ |
| **Tiết kiệm token thực chiến toàn phiên** | Thất thường (`-40%` đến `+32%` tùy loại câu hỏi) | **Ổn định cao** (cắt mạnh vòng lặp `grep` mù trên kho code lớn) | **`24% – 44%`** (đã kiểm chứng trên A/B harness thực tế) | **Rất cao** (`office_brief` cô đọng đúng phòng ban ngay đầu ca) |

---

## 6. Khuyến Nghị Hành Động Dứt Khoát Cho Bạn

### 6.1. Đối với dự án `VanPhongAI` hiện tại: **KHÔNG CÀI ĐẶT `Graphify`**
1. **Không chạy `graphify install` hay `graphify hook install` vào `VanPhongAI`:** Tránh làm bẩn `CLAUDE.md`, tránh đụng độ với 5 hook bảo vệ bộ nhớ `memory_shield_hook.py`, tránh rác `graph.json` hàng MB sau mỗi lần commit, và tránh nguy cơ chạy nhầm Pha 3 đốt hàng triệu token vào `348` tệp Markdown tiếng Việt + `156` ảnh sprite + `99` tệp âm thanh `.mp3`.
2. **Tận dụng tối đa vũ khí sắc bén hơn đã có sẵn trên máy:**
   - Với **tài liệu nghiệp vụ, bảng giá, quy trình phòng ban tiếng Việt**: tiếp tục dùng **`ai-office-memory`** (`mcp/office_memory_mcp.py`) + `wiki/` — vượt xa `Graphify` về chuẩn tiếng Việt và kiểm soát hiệu lực thời gian.
   - Với **mã nguồn `pixel-office/` (`TypeScript/React/Three.js`) và `src/` (`Python`)**: khi cần dò kiến trúc hoặc kiểm tra hàm nào gọi hàm nào trước khi đại tu, hãy gọi **`codebase-memory-mcp`** (`index_repository` $\rightarrow$ `search_graph` / `trace_path` / `get_code_snippet`) hoặc **`codegraph`** (`codegraph_explore`) — không tốn 1 xu token lập chỉ mục và lấy thẳng thân hàm chỉ trong `~500` token.

### 6.2. Khi nào `Graphify` THỰC SỰ ĐÁNG DÙNG (Use Case Đúng Chỗ)?
Chỉ có **2 tình huống cụ thể** mà `Graphify` phát huy đúng sở trường độc nhất của nó:
1. **Khi bạn vừa tải về một kho mã nguồn mở lạ lẫm cỡ lớn (`50.000 – 500.000+ LOC`)** và muốn xuất ra **1 tệp bản đồ tương tác `graph.html` + `callflow.html`** mở trên trình duyệt để tự mắt nhìn các cụm phân hệ (*Leiden communities*) và các nút trung tâm (*God Nodes*) trong 30 giây đầu tiên.
2. **Khi bạn làm nghiên cứu R&D thuần tiếng Anh** (ví dụ gom `5–10` bài báo khoa học `.pdf` trên arXiv đặt chung thư mục với `2–3` repo code mẫu kiểu Karpathy) và muốn dùng LLM nối khái niệm toán học trong bài báo PDF sang tên lớp tương ứng trong code.

### 6.3. Quy trình "Chạy Cô Lập An Toàn 100%" (Nếu muốn xuất `graph.html` ngắm kiến trúc repo ngoài)
Nếu bạn muốn trải nghiệm tính năng vẽ bản đồ `graph.html` của `Graphify` trên một kho code bất kỳ mà **tuyệt đối không tốn 1 token LLM nào, không gửi dữ liệu ra ngoài, không bị chèn quảng cáo Cloud và không đụng chạm cấu hình IDE**, chỉ cần chạy đúng 3 dòng lệnh độc lập sau (không chạy `graphify install`):

```powershell
# 1. Cài đặt cô lập trong môi trường riêng của uv (không ảnh hưởng Python hệ thống)
uv tool install graphifyy

# 2. Tắt quảng cáo Cloud, khóa mọi kết nối LLM và tắt ghi nhật ký truy vấn ngầm
$env:GRAPHIFY_NO_CTA = "1"
$env:GRAPHIFY_BACKEND = "none"
$env:GRAPHIFY_QUERY_LOG_DISABLE = "1"

# 3. Chỉ quét cấu trúc code bằng Tree-sitter (0 token, 100% offline) -> xuất graphify-out/graph.html
graphify extract <duong-dan-repo-can-soi> --code-only
```

---

## 7. Danh Mục Nguồn Đối Chiếu Trong Đợt Kiểm Toán (`2026-12-03`)

1. **Mã nguồn & tài liệu gốc `Graphify-Labs/graphify` (nhánh `v8`, tag `v0.9.125`, cập nhật `2026-12-02`):**
   - `README.md`, `ARCHITECTURE.md`, `BENCHMARKS.md` (cập nhật số liệu `2026-07-05`), `NOTICE`, `SECURITY.md`.
   - `docs/how-it-works.md`, `docs/node-summaries-rfc.md`, `worked/karpathy-repos/review.md`.
   - Kiểm toán trực tiếp mã Python: `graphify/benchmark.py`, `graphify/serve.py`, `graphify/affected.py`, `graphify/skill.md`, `graphify/skills/claude/references/query.md`, `graphify/hooks.py`, `graphify/install.py`, `tests/test_cloud_cta.py`.
2. **Đánh giá kỹ thuật & Benchmark độc lập bên ngoài:**
   - Erik van de Blaak (`2026-11`), *"Graphify tested: what the knowledge graph of your code sees and what it misses"* (`vandeblaak.com`) — kiểm nghiệm thực tế trên kho 153 tệp PHP và ca lỗi âm tính giả `Auth::requireAuth()`.
   - Đối chiếu công cụ đồ thị mã nguồn cho Agent (`tokenade.net`, `kubeblogs`, cộng đồng `r/LLMDevs` & `r/ClaudeCode`, `2026`) — so sánh `Graphify`, `CodeGraph` (`colbymchenry/codegraph`), và `DeusData/codebase-memory-mcp`.
   - Bài báo `RepoAtlas: Guiding Coding Agents via Evolving Multimodal Repository Views` (`arXiv`, cuối `2026`) — mốc chuẩn tiết kiệm token thực tế trên `SWE-bench Verified`.
3. **Đối chiếu nội bộ kho `D:\Viet\VanPhongAI` (`2026-12-03`):**
   - Thống kê `1.499` tệp theo dõi bởi Git, đối chiếu `CLAUDE.md`, `.claude/settings.json`, `.claude/hooks/memory_shield_hook.py` và `mcp/office_memory_mcp.py`.
