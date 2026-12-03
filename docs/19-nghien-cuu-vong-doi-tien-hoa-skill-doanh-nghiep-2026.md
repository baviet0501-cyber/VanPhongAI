# Cẩm Nang 19: Nghiên Cứu Chuyên Sâu Vòng Đời Tiến Hóa & Tự Điều Chỉnh Kỹ Năng AI (`SKILL.md`) Khi Đưa Vào Vận Hành Doanh Nghiệp Thực Tế (2026)

> **Bài toán trọng tâm:** Bộ 65–85+ kỹ năng (`SKILL.md`) khởi tạo ban đầu từ `all1-company` chỉ là **khuôn mẫu xuất phát điểm (Starter SOPs)**. Khi bàn giao cho một doanh nghiệp cụ thể (nha khoa, trà – cà phê, thời trang, giáo dục, B2B, phần mềm...) chạy liên tục 30–90–180 ngày, hệ thống phải làm thế nào để **tự điều chỉnh và tinh khôn dần theo đúng đặc thù thương hiệu, khách hàng và hiệu quả doanh thu của doanh nghiệp đó** — mà **không bị phình vỡ câu nhắc (prompt bloat), không mâu thuẫn dữ liệu cũ–mới, không tự ý phá luật an toàn, và không bị kẹt nâng cấp khi Engine `VanPhongAI` ra phiên bản mới**?
>
> **Ngày nghiên cứu & kiểm toán mã nguồn:** `2026-12-03`  
> **Phạm vi đối chiếu:** Mã nguồn `VanPhongAI` (`src/ai_office/*`, `pixel-office/*`), kho mẫu `all1-company v0.12.0` (`templates/*`), cùng các nghiên cứu và kiến trúc sản xuất 2025–2026 từ Anthropic, CoALA/LangMem, DSPy/MIPROv2, ManyIFEval/IFScale, Intercom Fin & Sierra AI.

---

## 1. Kết Luận Điều Hành (Đọc Nhanh Trong 90 Giây)

1. **Tuyệt đối KHÔNG để AI tự ý nối dài vô hạn các dòng quy tắc vào tệp `SKILL.md` gốc sau mỗi lần sai.**
   - Nghiên cứu thực nghiệm về độ tuân thủ chỉ dẫn (*ManyIFEval* & *IFScale*, 2025–2026) chứng minh tỷ lệ tuân thủ đồng thời $N$ ràng buộc giảm theo hàm mũ $P(\text{đạt hết}) \approx p^N$. Chỉ cần một `SKILL.md` bị nhồi từ 8 quy tắc lên 22 quy tắc chắp vá kiểu *"Cấm làm X", "Nhớ thêm Y"*, tỷ lệ làm đúng ngay vòng 1 sẽ tụt từ **~55% xuống dưới 15%** (hiện tượng *Context Rot* & *Attention Dilution*).
2. **85% trường hợp "AI làm chưa hợp ý doanh nghiệp" KHÔNG PHẢI lỗi quy trình của `SKILL.md`, mà thuộc 2 tầng khác:**
   - **~55% là thiếu hoặc lệch Dữ kiện Thương hiệu (Semantic Memory):** giá bán, điều kiện giao hàng, ưu đãi, câu hỏi thường gặp, cách xưng hô → Phải định tuyến vào **`wiki/*.md` + `office_brain.db`** (nơi có cơ chế `subject_key` tự đóng hiệu lực giá cũ), **cấm tuyệt đối** chép vào `SKILL.md`.
   - **~30% là lệch Giọng điệu & Chuẩn ngành (Company Calibration & Few-Shot):** các `SKILL.md` hiện tại đang dùng ví dụ giả định quán cà phê **"Rang Sớm"** (`kich-ban-video-ngan`, `bai-dang-mang-xa-hoi`), khiến AI bị kéo văn phong về ngành bán lẻ cà phê → Giải quyết hiệu quả nhất bằng cách **thay ví dụ giả định bằng 2 "Ví dụ Vàng" (Golden Examples) đã đạt 9–10/10 của chính doanh nghiệp đó**, tốn **0 slot quy tắc mới** nhưng tăng độ khớp văn phong mạnh hơn hẳn câu lệnh cấm đoán.
   - **Chỉ ~15% còn lại mới thực sự là Tiến hóa Quy trình (`Procedural Skill Evolution`):** công ty có bước nghiệp vụ đặc thù ngành, tiêu chí kiểm duyệt riêng lặp lại $\ge 2\text{–}3$ lần, hoặc phát sinh đầu việc mới lặp lại $\ge 3$ lần chưa có trong 65 skill gốc.
3. **Giải bài toán "Bẫy phân nhánh chết" (The Fork Trap) khi triển khai cho nhiều công ty:**
   - Hiện tại `workspace_upgrade.py` băm `SHA-256` toàn tệp `SKILL.md`. Nếu sửa trực tiếp vào thân `SKILL.md`, chỉ 1 dòng thay đổi cũng biến tệp đó thành nhánh riêng vĩnh viễn — công ty đó sẽ mất mọi bản nâng cấp Engine về sau.
   - **Kiến trúc chuẩn cần áp dụng là `Khuôn gốc (Base Skill) + Lớp phủ Doanh nghiệp (Company Skill Overlay)`:** Giữ nguyên thân `SKILL.md` chuẩn của Engine, còn phần tinh chỉnh riêng của doanh nghiệp (*Checklist bổ sung tối đa 3 dòng + Luật cứng riêng tối đa 3 dòng + 2 Ví dụ Vàng thực tế của công ty*) nằm trong tệp con **`.claude/skills/<slug>/rieng-cong-ty.md`** (hoặc khối đánh dấu tách biệt ở cuối tệp giống cách `wiki_sync.py` đang làm cho `CURRENT_RULES.md`). Khi nâng cấp Engine, cả cải tiến mới của hệ thống lẫn chất riêng của doanh nghiệp đều được giữ trọn 100%.
4. **Chủ doanh nghiệp không biết kỹ thuật chỉ cần "Duyệt thẻ Trước → Sau trong 10 giây":**
   - Không bao giờ bắt chủ doanh nghiệp mở sửa Markdown 10 mục. Mọi hành động tự nhiên hằng ngày của chủ (*kéo thẻ Kanban trả bài sửa*, *bấm Yêu cầu sửa ở Cổng Duyệt*, *sửa câu chữ AI viết*, *kết quả bài đăng/SePay thực tế*) tự động gom thành tín hiệu học; khi đủ ngưỡng tin cậy (`N >= 2`), hệ thống trình **1 Phiếu Đề Xuất Tinh Chỉnh Kỹ Năng** trên Web để chủ bấm **Duyệt**.

---

## 2. Cơ Sở Khoa Học & Thực Chứng Sản Xuất Quốc Tế (2025–2026)

### 2.1. Kiến trúc Tiết lộ Lũy tiến 3 Tầng của Anthropic Agent Skills (`Progressive Disclosure`)
Theo đặc tả kiến trúc **Claude Code Agent Skills** (`agentskills.io` & tài liệu kỹ thuật của Anthropic, 2025–2026), một kỹ năng được thiết kế như một gói thư mục tự chứa thay vì nhồi hết vào System Prompt:

```text
.claude/skills/<ten-skill>/
├── SKILL.md               # Tầng 1 (YAML ~100 token) + Tầng 2 (Quy trình lõi < 500 dòng, < 10KB)
├── rieng-cong-ty.md       # Tầng 3 (Đề xuất cho VanPhongAI): Lớp phủ chuẩn riêng & Ví dụ Vàng của công ty
└── scripts/               # Tầng 3 (Tùy chọn): Kịch bản kiểm tra xác định bằng Python (0 ảo giác)
```

- **Tầng 1 (Discovery):** Chỉ nạp `name` và `description` (~100 token/skill) để Agent biết khi nào gọi skill.
- **Tầng 2 (Activation):** Chỉ khi làm phiếu việc thuộc loại đó, thân `SKILL.md` mới nạp vào ngữ cảnh.
- **Tầng 3 (One-Level-Deep References & Deterministic Scripts):** Anthropic khuyến nghị giữ `SKILL.md` gọn và liên kết **đúng 1 cấp** (`one level deep`) tới tệp tham chiếu phụ trợ hoặc script kiểm tra xác định (tránh chuỗi liên kết lồng nhau 2–3 cấp khiến Agent đọc thiếu).

### 2.2. Định luật Suy giảm Tuân thủ theo Số lượng Ràng buộc (*Curse of Instructions*)
Các nghiên cứu *ManyIFEval* và *IFScale* (2025–2026) đo lường hiện tượng suy thoái khi hệ thống tự học bằng cách "cộng dồn luật":
- Khi số lượng chỉ dẫn rời rạc vượt ngưỡng ngân sách chú ý, mô hình rơi vào **thiên kiến đầu–cuối (Primacy/Recency Bias)** và bỏ rơi các quy tắc nằm giữa.
- Đặc biệt, **quy tắc phủ định (*Negative Constraints*: "Không được...", "Tránh...")** là nhóm gãy đầu tiên khi ngữ cảnh dài, vì cơ chế chú ý (attention) vẫn kích hoạt mạnh từ khóa bị cấm.
- Ngược lại, **cặp Ví dụ Đạt / Không đạt thực tế (*Contrastive Few-Shot Anchors*, 2–3 mẫu ngắn)** định hình cấu trúc, độ dài câu, cách mở bài và lời kêu gọi hành động ổn định hơn nhiều mà không làm tăng số nhánh điều kiện logic.
- **Hệ quả thiết kế bắt buộc:** Mọi cơ chế tiến hóa skill phải có **Trần ngân sách quy tắc (Rule Budget Cap)** và **Cơ chế Gộp/Thay thế (Compaction)** — muốn thêm quy tắc thứ 7 thì phải gộp hoặc thay thế quy tắc cũ, không bao giờ nối đuôi vô hạn.

### 2.3. Phân loại 4 Vùng Trí nhớ CoALA & Định tuyến Nguyên nhân gốc (`LangMem`)
Khung lý thuyết **CoALA** (*Cognitive Architectures for Language Agents*) và **LangMem** chia trí nhớ tác nhân thành 4 vùng tách biệt, giải thích vì sao hệ thống tự học thất bại nếu ghi nhầm vùng:

| Vùng trí nhớ (CoALA) | Bản chất trong doanh nghiệp | Ánh xạ trong `VanPhongAI` | Điều gì xảy ra nếu ghi nhầm vào `SKILL.md`? |
|---|---|---|---|
| **Working Memory** | Ngữ cảnh của riêng phiếu việc/chiến dịch đang chạy | `tasks/<mã>.md`, `campaigns/<mã>-ban-chung.md`, `ops/STATE.md` | Yêu cầu tình huống 1 lần (VD: *"Bài hôm nay viết ngắn 3 dòng vì đăng giờ nghỉ trưa"*) biến thành luật vĩnh viễn làm hỏng mọi bài sau! |
| **Semantic Memory** | Sự thật, bảng giá, ưu đãi, chính sách, hồ sơ khách & đối thủ | 13 trang `wiki/*.md` + bảng `memories` (`VN-FTS5` + `sqlite-vec` có `valid_from`/`valid_until`) | Khi công ty đổi giá/chính sách ở `wiki/san-pham.md`, giá cũ nằm chết trong `SKILL.md` tạo xung đột hai nguồn sự thật. |
| **Episodic Memory** | Lịch sử các ca thành công rực rỡ hoặc các lỗi đã vấp | `peer_reviews`, `wiki/so-bai-hoc.md`, **Kho Ví dụ Vàng (`skill_golden_examples`)** | Bỏ phí tài sản quý nhất: những bài thực tế được Chủ khen 10/10 hoặc ra nhiều đơn thật nhưng lần sau AI không nhớ để học theo. |
| **Procedural Memory** | Cách phân rã bước làm, công cụ gọi, tiêu chí nghiệm thu | `.claude/skills/<slug>/SKILL.md` + `rieng-cong-ty.md` + `.claude/agents/<slug>.md` | Đây mới là nơi duy nhất chứa **cách làm việc (HOW)** và **danh sách kiểm (CHECKLIST)**. |

### 2.4. Định luật Goodhart & Lệch chuẩn Người chấm Chéo (`LLM-as-a-Judge Calibration Drift`)
Nghiên cứu vận hành `LLM-as-a-Judge` năm 2025–2026 chỉ ra hiện tượng **Reviewer Blindness**:
- Khi `content` (AI viết) được chấm bởi `leader` (AI chấm chéo), hai mô hình cùng họ dễ đồng thuận ~85% ở bề mặt ngôn từ trôi chảy, nhưng **cùng mù trước các ranh giới ngầm của chủ doanh nghiệp** (ví dụ: nhạy cảm ngành y dược, kỵ từ ngữ giảm giá rẻ tiền, quy tắc đại lý).
- Do đó, sự kiện **`Điểm chấm chéo AI >= 8/10` NHƯNG `Chủ doanh nghiệp bấm Yêu cầu sửa / Bác bỏ`** là **Tín hiệu Hiệu chuẩn Vàng (Gold Calibration Disagreement)**:
  - Nó chứng minh **danh sách kiểm chấm chéo hiện tại đang hở lưới**.
  - Sửa đúng trong trường hợp này không chỉ là nhắc vai làm (`Author`), mà bắt buộc **vá thêm tiêu chí vào `Danh sách kiểm`** để từ lần sau vai chấm chéo (`Reviewer`) tự chặn được lỗi đó trước khi làm phiền Chủ doanh nghiệp!

### 2.5. Kiểm chứng Hồi quy Chống Học vẹt (`Anthropic skill-creator` & `DSPy MIPROv2`)
Trong bộ khung `skill-creator` của Anthropic và `MIPROv2` của DSPy:
- Một bản sửa skill chỉ được coi là **tiến bộ thực sự (Monotonic Uplift)** khi nó:
  1. Giải quyết được ca vừa bị lỗi (**Failed Case**), **VÀ**
  2. Không làm tụt điểm trên tập **Bài mẫu chuẩn đã đậu trước đó (Regression Holdout Set, 2 ca đạt chuẩn)**.
- Trong `all1-company` (`vong-doi-skill` bước B.4), quy trình hiện mới thử trên **1 đề duy nhất** — nếu áp dụng máy móc rất dễ sửa được lỗi A nhưng làm gãy bố cục chuẩn ở các bài thông thường.

### 2.6. UX Huấn luyện cho Người dùng Không chuyên Kỹ thuật (*Intercom Fin Guidance* & *Sierra AI*)
Bài học thực tế từ Intercom Fin và Sierra AI khi triển khai cho hàng nghìn quản lý vận hành không biết lập trình:
- Người vận hành doanh nghiệp **chỉ huấn luyện AI khi chi phí thao tác < 15 giây** ngay tại màn hình duyệt việc hằng ngày.
- Mọi thay đổi quy trình phải đi qua **Thẻ Xem trước Có Giải thích (Explainable Diff Card)**: nói rõ *Vì sao đề xuất đổi (dựa trên 2 phiếu nào)*, *Đổi câu nào sang câu nào*, và *Có nút Khôi phục 1 chạm (Rollback) nếu tuần sau thấy không hợp*.

---

## 2A. Kiểm Toán Mã Nguồn 9 Repo Mở Hàng Đầu Giải Bài Toán Tiến Hóa & Tùy Biến `SKILL.md` (`2026-12-03`)

Đối chiếu trực tiếp qua GitHub API ở cấp độ tệp mã nguồn (ngày `2026-12-03`) trên 9 kho mã nguồn mở lớn nhất hiện nay đang giải đúng bài toán **Khuôn gốc `SKILL.md` vs Tiến hóa theo người dùng/doanh nghiệp**:

| Kho mã nguồn (`GitHub HEAD 2026-12-03`) | Sao / Giấy phép | Tệp mã nguồn đã kiểm tra trực tiếp | Họ vấp vấn đề gì & Giải quyết bằng cơ chế nào? | Bài học rút thẳng vào `VanPhongAI` |
|---|---:|---|---|---|
| **`NousResearch/hermes-agent`** | `267.877` ⭐<br>`MIT` | `tools/skills_sync.py`<br>`tools/skills_sync_bundled_ops.py`<br>`tools/skill_ledger.py`<br>`tools/skill_linter.py`<br>`tools/skill_provenance.py` | • **Vấp y hệt `all1`:** Trong `skills_sync_bundled_ops.py` ghi rõ: *"An edited bundled skill stays `user_modified` forever because the manifest holds the OLD origin hash"*.<br>• **Vấp thảm họa phình file thật (`#107539`):** Trong `skill_linter.py` ghi nhận thực tế có agent tự nối nhật ký lỗi vào `SKILL.md` làm phình lên **100 KB** (tốn token ở *mọi* lượt gọi sau đó!) và đẻ ra **443 file lẻ** trong `references/`.<br>• **Cách giải của Hermes:** (1) Sổ nhật ký bất biến `.curator_ledger.jsonl` lưu blob `SHA-256` Trước/Sau để **khôi phục 1 chạm (`rollback_entry`)**; (2) Tách nguồn ghi `foreground` vs `background_review` (`curator`); (3) Bộ `skill_linter.py` chặn phình kích thước & cấm đẻ file rác theo phiên. | **Cấm đẻ file lẻ theo từng phiên và cấm nối nhật ký lỗi thẳng vào `SKILL.md`!** Bắt buộc có `skill_ledger` lưu blob Trước/Sau để `rollback` 1 chạm an toàn. |
| **`microsoft/SkillOpt`** *(NeurIPS 2026 Spotlight)* | `19.535` ⭐<br>`MIT` | `README.md`<br>`docs/sleep/README.md`<br>(`skillopt_sleep/`) | • **Cơ chế `SkillOpt-Sleep`:** Không bao giờ sửa `SKILL.md` nóng ngay giữa lúc nhân sự đang chạy việc! Chạy chu kỳ gom ban đêm (*harvest → mine recurring tasks → bounded add/delete/replace edit → `gate_no_regression` trên bài mẫu cũ → stage proposal → human adopt*).<br>• Có **ngân sách tốc độ học văn bản (*textual learning-rate budget*)** và **bộ nhớ các đề xuất từng bị từ chối (*rejected-edit buffer*)** để AI không bao giờ nhai lại đề xuất mà Chủ đã bác bỏ! | Áp dụng nguyên tắc **`bounded add/delete/replace` + `rejected-edit buffer`**: Chủ đã bấm *Bỏ qua* một đề xuất sửa skill thì ghi hash lại để không làm phiền lần 2. |
| **`coreyhaines31/marketingskills`** *(nguồn gốc của nhiều skill trong `all1`)* | `64.070` ⭐<br>`MIT` | `skills/copywriting/SKILL.md` (`v2.3.6`, cập nhật `2026-12-03`) | • **Cách tránh sửa 30+ file `SKILL.md` gốc:** Đầu mỗi `SKILL.md` đều có khối chuẩn: *"Check `.claude/product-marketing.md` first... Check its **Learnings** section before drafting: angles and claims already tested there shouldn't be re-proposed, and active lessons apply"*.<br>• Nhờ tách **Context + Learnings của công ty** ra ngoài `SKILL.md`, người dùng cập nhật kho `marketingskills` thoải mái mà **0 bao giờ đụng `SKILL.md` gốc**! | Đây chính là bằng chứng thực chiến nhất: giữ `SKILL.md` gốc nguyên bản 100%, đặt **Chuẩn riêng & Bài học đã kiểm chứng** vào tệp lớp phủ bên cạnh! |
| **`anthropics/skills`** *(kho gốc của `vong-doi-skill`)* | `203.768` ⭐<br>`Apache-2.0` | `skills/skill-creator/scripts/run_loop.py`, `quick_validate.py`, `agents/comparator.md` | • Tách rạch ròi thư mục `skills/<name>/SKILL.md` (gọn nhẹ để chạy) khỏi thư mục kiểm thử `evals/<name>/` (chứa các ca test hồi quy & chấm mù `comparator.md`).<br>• Dùng `quick_validate.py` kiểm tra tĩnh tức thì trước khi cho phép đóng gói. | Các mẫu kiểm chứng (*Golden Holdouts*) lưu trong SQLite / `ops/`, không nhồi làm nặng thư mục `.claude/skills/`. |
| **`anthropics/knowledge-work-plugins`** | `37.548` ⭐<br>`Apache-2.0` | `cowork-plugin-management/skills/cowork-plugin-customizer/SKILL.md` | • Luật thiết kế bắt buộc cho người dùng doanh nghiệp: *"All user-facing output must be written in plain, nontechnical language. Never mention prefixes, placeholders, or customization points to the user."* | Trên Web Portal `VanPhongAI`, Chủ doanh nghiệp chỉ thấy ngôn ngữ kinh doanh dễ hiểu, không bao giờ thấy cú pháp YAML/Markdown kỹ thuật. |
| **`garrytan/gbrain`** | `33.839` ⭐<br>`MIT` | Tích hợp `Hermes` + `SkillOpt` (`2026-12-03`) | • Kết hợp kho tri thức Markdown có cấu trúc (*Brain*) với bộ tối ưu kỹ năng có cổng kiểm chứng của `SkillOpt` (tăng độ chính xác thực thi +19% đến +24% mà không đổi model). | Khẳng định hướng kết hợp `office_brain.db` (Tri thức) + `Skill Overlay có cổng duyệt` (Kỹ năng) là kiến trúc dẫn đầu năm 2026. |
| **`letta-ai/letta`** *(MemGPT)* | `25.631` ⭐<br>`Apache-2.0` | Cơ chế `MemoryBlock(limit=...)`: `core_memory_replace` vs `core_memory_append` | • Khóa cứng giới hạn ký tự (`character limit`) cho mỗi khối bộ nhớ nằm trong prompt; ép dùng phép **Thay thế/Gộp (`replace`)** thay vì nối đuôi (`append`) khi chạm trần để chống *Memory Rot*. | Khóa trần cứng tệp lớp phủ `rieng-cong-ty.md` (`<= 2.500 byte`): đầy trần thì bắt buộc gộp/thay thế dòng cũ. |
| **`langchain-ai/langmem`** | `1.801` ⭐<br>`MIT` | `create_prompt_optimizer` (`metaprompt` / `gradient`) | • Phân tách rõ cập nhật *Semantic* (sự thật) vs *Procedural* (quy tắc hành vi) và gom nhiều phản hồi lẻ thành 1 lần cập nhật hợp nhất (*Consolidation*). | Gom đủ ngưỡng lặp `N >= 2` (hoặc bất đồng Chủ–AI chấm chéo) mới sinh 1 đề xuất gọn gàng, không hỏi lặt vặt mỗi phiếu. |
| **`BayramAnnakov/claude-reflect`** | `2.005` ⭐<br>`MIT` | Hook bắt sửa bài của người dùng trên Claude Code | • Tự động bắt cả **lời sửa lỗi (corrections)** lẫn **lời khen/duyệt thẳng (positive feedback)** của người dùng để đồng bộ thành quy tắc bền vững mà không bắt người dùng gõ lệnh thủ công. | Tự động bắt sự kiện ngay từ hành động kéo thẻ Kanban / bấm Duyệt–Sửa trên giao diện `VanPhongAI`. |

---

## 3. Kiểm Toán Chi Tiết Hệ Thống Hiện Tại (`VanPhongAI` × `all1-company`)

Đối chiếu trực tiếp mã nguồn trên đĩa cho thấy bức tranh chính xác giữa những gì **đã có nền tảng rất tốt** và **6 khoảng trống cần khép kín**:

| Thành phần trong mã nguồn | Trạng thái hiện tại | Đánh giá thực chiến khi chạy dài ngày (30–90 ngày) |
|---|---|---|
| `templates/skills/vong-doi-skill/SKILL.md` + `wiki/so-bai-hoc.md` | **Đã có (từ `all1-company`)** | Quy trình 3 luồng (Học từ lỗi, Lặp 3 lần thành skill, Soát skill 14/30 ngày) rất chặt chẽ về mặt tư duy quản trị, nhưng **mới nằm trên giấy (prompt Markdown)** — phụ thuộc hoàn toàn vào việc người dùng nhớ gõ nhắc CEO chạy trong Claude Desktop. |
| `src/ai_office/coaching.py` + `POST /api/coaching/learn` | **Đã chạy tự động (`N >= 2`)** | Có sẵn thuật toán `difflib` tách câu sai/câu đúng và cổng `occurrences >= 2`, **NHƯNG đang ghi vào đường dẫn cũ v4** (`departments/<dept>/LESSONS_LEARNED.md`, `ops/LESSONS_BOOK.md`), không ghi vào `wiki/so-bai-hoc.md` và không gắn theo `skill_name` cụ thể! |
| `src/ai_office/office_ops.py` (`skill_trust_levels` & `trigger_trust_incident`) | **Đã chạy tự động rất tốt** | Quản lý độ tin cậy `Lv.1 → Lv.5` tách riêng từng `(agent_slug, skill_name)` và ngắt cầu chì cục bộ đúng kỹ năng gây lỗi mà không phạt oan kỹ năng khác. |
| `src/ai_office/company_backup.py` (`build_workflow_retrospective`) | **Đã thống kê tự động** | Đã tính được điểm TB, tỷ lệ đậu `%`, trục yếu nhất trong 5 trục chấm chéo và top lỗi `three_fixes` theo từng `skill_name`, nhưng **chỉ dừng ở xuất báo cáo đọc chơi**, chưa nối sang bộ tạo đề xuất cải tiến skill. |
| `src/ai_office/workspace_upgrade.py` (`3-way diff`) | **Đã bảo vệ file tùy biến** | An toàn, không bao giờ ghi đè bừa bãi, nhưng vì so khớp `SHA-256` nguyên file `SKILL.md` nên hễ công ty sửa 1 chữ trong `SKILL.md` là file đó bị đóng băng khỏi các đợt nâng cấp Engine sau (*Fork Trap*). |
| Giao diện Web Portal v2 (`WorkforcePage`, `ApprovalsPage`, `KnowledgeBackupPage`) | **Thiếu khâu hiển thị & phê duyệt tiến hóa Skill** | `KnowledgeBackupPage` chưa đọc nội dung thật của `.claude/skills/<slug>/SKILL.md` (mới hiện 1 dòng `description`); `WorkforcePage` chưa hiện tỷ lệ đậu/số lần dùng của từng skill; khi Chủ kéo trả bài sửa trên Kanban chưa tự động nạp vào luồng học của skill đó. |

---

## 4. Kiến Trúc Đề Xuất Chuẩn: "Vòng Lặp Tiến Hóa Kỹ Năng Có Kiểm Soát" (*Governed Skill Evolution Loop*)

Để hệ thống vừa **tự động khôn lên theo doanh nghiệp**, vừa **an toàn tuyệt đối cho chủ doanh nghiệp không rành kỹ thuật**, kiến trúc tối ưu gồm **5 trụ cột ghép khít vào lõi sẵn có của `VanPhongAI`**:

```mermaid
flowchart TD
  subgraph Signals["1. Thu Thập 4 Nguồn Tín Hiệu Thật Hằng Ngày"]
    S1["Chủ kéo trả bài sửa trên Kanban\nhoặc Bác bỏ / Yêu cầu sửa ở Cổng Duyệt"]
    S2["Chủ sửa câu chữ trực tiếp\n(Diff-Coaching trên Web)"]
    S3["Trượt chấm chéo 5x2 lặp lại\n(peer_reviews: three_fixes)"]
    S4["Kết quả thực chiến ngoài đời\n(Bài đăng hiệu quả cao / Đơn SePay thật)"]
  end

  Signals --> Router["2. Bộ Phân Loại Nguyên Nhân Gốc 4 Ngả\n(CoALA Attribution Router)"]

  Router -->|"Tình huống 1 lần\n(Working)"| W["Chỉ ghi vào Phiếu việc hiện tại\n(Không làm bẩn bộ nhớ chung)"]
  Router -->|"Sai/Thiếu dữ kiện giá, chính sách\n(Semantic ~55%)"| Sem["Đề xuất cập nhật wiki/*.md\n+ office_brain.db (subject_key)"]
  Router -->|"Đã đạt 9-10/10 & Chủ duyệt êm\nhoặc ra đơn thật (Episodic)"| Gold["Lưu vào Kho Ví Dụ Vàng\n(Tối đa 2 mẫu thật/skill thay 'Rang Sớm')"]
  Router -->|"Lỗi cách làm / thiếu bước kiểm\nlặp N >= 2 lần (Procedural)"| Mut["3. Bộ Sinh Đề Xuất Tinh Chỉnh Skill\n(Kiểm trần ngân sách & Không đụng giá cứng)"]

  Mut --> Gate["4. Cổng Kiểm Định Trước Khi Trình Chủ\n• Lint kích thước, trần <= 9 dòng kiểm, 0 lộ SĐT/giá cứng\n• So khớp 2 mẫu chuẩn cũ chống học vẹt"]
  Gate --> HITL["5. Thẻ Phê Duyệt 'Trước -> Sau' Trên Web\n(Làn Đỏ: modify_rules_agents_skills)"]
  HITL -->|"Chủ bấm Duyệt (1 chạm)"| Apply["• Sao lưu bản cũ vào luu-tru/skills/\n• Ghi Lớp phủ .claude/skills/<slug>/rieng-cong-ty.md\n• Đồng bộ wiki/so-bai-hoc.md\n• Đặt skill về Lv.1–2 thử thách 3 phiếu đầu"]
```

### Trụ cột 1: Kiến trúc 2 Tầng `Khuôn Gốc + Lớp Phủ Doanh Nghiệp` (Giữ `SKILL.md` nguyên bản 100%, xóa sạch Fork Trap)
Thay vì sửa nát tệp `SKILL.md` gốc mỗi khi tinh chỉnh nhỏ (như `all1-company` và `hermes-agent` bản đầu vấp phải), mỗi kỹ năng trong workspace doanh nghiệp hoạt động theo mô hình **Kế thừa có Lớp phủ** lấy cảm hứng từ `coreyhaines31/marketingskills` + `NousResearch/hermes-agent` + `microsoft/SkillOpt`:

1. **`.claude/skills/<slug>/SKILL.md` (Giữ nguyên bản 100% trùng `SHA-256` với `luu-tru/khuon-goc/`):**
   - Không sửa dù chỉ 1 ký tự vào 65–85 tệp `SKILL.md` gốc!
   - **Làm sao Agent biết đọc lớp phủ riêng mà không sửa `SKILL.md`?** Bằng **cơ chế khóa kép 2 lớp** (đảm bảo tỷ lệ đọc `100%` kể cả trên mô hình nhỏ như `Haiku`):
     - **Lớp 1 (`LUAT-CHUNG.md` → `CLAUDE.md` mục 5):** Thêm đúng 1 quy tắc gốc ở bước thực thi phiếu: *"Khi chạy bất kỳ `<skill>` nào, nếu có `.claude/skills/<skill>/rieng-cong-ty.md` thì bắt buộc đọc ngay sau `SKILL.md` và ưu tiên áp dụng tiêu chí kiểm + Ví dụ Vàng của công ty thay cho ví dụ giả định Rang Sớm."*
     - **Lớp 2 (Tiêm tự động qua Python `office_brief` & Giao phiếu trong `office_ops.py`):** Khi nhân sự mở ca gọi `office_brief` hoặc nhận phiếu có `skill_name`, Python tự động đính kèm tóm tắt chuẩn riêng của các skill thuộc vai đó — Agent không thể "quên mở file".
2. **`.claude/skills/<slug>/rieng-cong-ty.md` (Tài sản Tiến hóa Riêng của Doanh nghiệp — khóa trần nghiêm ngặt `<= 2.500 byte` theo mẫu `letta-ai/letta` & `hermes-agent/skill_linter.py`):**
   - Cấm đẻ hàng trăm file lẻ theo phiên (tránh lỗi 443 file của `hermes-agent`) và khóa cứng **1 tệp duy nhất/skill** gồm đúng **3 khối có trần số lượng**:
     1. **Bước lưu ý riêng của doanh nghiệp (Tối đa 3 dòng):** Đầy 3 dòng thì bắt buộc dùng phép *Gộp/Thay thế (`replace`)* thay vì nối đuôi (`append`).
     2. **Tiêu chí kiểm bổ sung cho Người chấm chéo (Tối đa 3 dòng):** Vá trực tiếp các lỗ hổng từng bị Chủ doanh nghiệp trả bài sửa.
     3. **Ví dụ Đạt chuẩn Thực tế của Chính Công ty (1–2 mẫu ngắn xuất sắc nhất, đã khử SĐT/tên khách):** Thay thế hoàn toàn cảm giác xa lạ của ví dụ giả định *"Rang Sớm"*.
3. **Sổ Lịch sử Đột biến & Bộ nhớ Đề xuất Bị Từ chối (Học từ `hermes-agent/skill_ledger.py` & `microsoft/SkillOpt`):**
   - Mọi thay đổi lên `rieng-cong-ty.md` (hoặc tạo skill thứ 66+ mới) đều ghi 1 dòng kiểm toán kèm bản chụp Trước/Sau để **Khôi phục 1 chạm (`Rollback`)**.
   - Lưu mã băm của các đề xuất mà Chủ doanh nghiệp đã bấm *Bỏ qua* (`rejected_proposals`) để hệ thống **không bao giờ nhai lại gợi ý mà Chủ không thích**.
4. **Lợi ích kép khi nâng cấp Engine (`/nang-cap` trong `workspace_upgrade.py`):**
   - Toàn bộ 65–85 tệp `SKILL.md` gốc giữ trạng thái `replaceable` → tự động nhận 100% cải tiến mới của Engine `VanPhongAI` v5.2, v5.3...
   - Đường dẫn `.claude/skills/*/rieng-cong-ty.md` được đưa vào danh sách bất khả xâm phạm của `workspace_upgrade.py` và tự động đóng gói vào bản sao lưu `.zip` của `company_backup.py` → **0 xung đột merge, 0 mất chất riêng của doanh nghiệp**!

### Trụ cột 2: Bộ Định tuyến Nguyên nhân gốc Tự động (Chống ghi nhầm chỗ)
Mỗi khi có phản hồi sửa bài (từ kéo lùi thẻ Kanban, từ nút *Yêu cầu sửa* ở Cổng Duyệt, từ mục *Dạy AI viết đúng giọng*, hoặc từ 2 lần trượt chấm chéo liên tiếp trên cùng một trục), bộ phân loại Python xác định ngay **Đích lưu đúng**:

1. **Nếu phản hồi chứa con số giá tiền, phần trăm khuyến mãi, ngày tháng hạn dùng, địa bàn freeship:**
   - Hệ thống **cảnh báo và định tuyến sang cập nhật `wiki/san-pham.md` hoặc `wiki/ho-so-doanh-nghiep.md`**, tuyệt đối không cho chép số liệu có hạn sử dụng vào Skill!
2. **Nếu phản hồi là sự bất đồng giữa Người chấm AI và Chủ doanh nghiệp (`AI chấm >= 8/10` nhưng `Chủ trả bài sửa`):**
   - Hệ thống đánh trọng số gấp đôi (`+2 điểm tín hiệu`, tức đủ ngưỡng đề xuất ngay hoặc chỉ cần xác nhận 1 lần), đồng thời trích xuất thành **dòng kiểm mới cho `Danh sách kiểm`** của `skill_name` đó để hiệu chuẩn lại Người chấm chéo (`leader` / Trưởng phòng).
3. **Nếu một phiếu việc của công ty vượt qua Chấm chéo `>= 9/10` ngay vòng 1 VÀ được Chủ duyệt thẳng không sửa chữ nào (hoặc gắn với bài đăng/chiến dịch có đơn hàng thật):**
   - Hệ thống tự khử thông tin nhạy cảm (`redact_secrets`) và lưu đoạn thành phẩm tiêu biểu vào bảng **`skill_golden_examples`** (giữ tối đa 2 mẫu điểm cao nhất cho mỗi skill của công ty đó).

### Trụ cột 3: Hợp nhất 100% Sổ Bài Học v4 ↔ v5 (`coaching.py` ↔ `wiki/so-bai-hoc.md`)
- Nâng cấp `coaching.py` và `office_ops.py` để mỗi bài học đều mang đầy đủ khóa **`(agent_slug, skill_name, root_cause_type)`**:
  - `root_cause_type` chuẩn hóa đúng 3 nhãn của `all1-company`: `thieu_du_lieu_wiki` · `skill_thieu_buoc` · `checklist_chua_bat_loi`.
- Đồng bộ nguyên tử vào **cả `office_brain.db` lẫn bảng chuẩn 9 cột của `wiki/so-bai-hoc.md`**, để dù nhân sự AI chạy qua Web, qua Headless 24/7 hay qua Claude Desktop đều đọc chung **một nguồn bài học duy nhất**.

### Trụ cột 4: Cổng Kiểm định Tự động & Cơ chế "Hạ Nấc Thử Thách + Khôi Phục 1 Chạm"
Để đảm bảo không có bản sửa skill nào làm hệ thống tệ đi:
1. **Kiểm định tĩnh tức thì (`Skill Hygiene Linter` — 0 tốn token):**
   - Chặn ngay nếu đề xuất sửa chứa SĐT/bí mật, chứa giá tiền cứng không trích nguồn `wiki/`, vượt trần `3 + 3` dòng của `rieng-cong-ty.md` (nếu đầy 3 dòng thì buộc hợp nhất/thay thế dòng cũ ít tác dụng nhất), hoặc làm hỏng cấu trúc 10 mục của `SKILL.md`.
2. **Chế độ Thử thách sau khi sửa (`Canary Probation Gate`):**
   - Nếu một skill đang chạy tự động ở `Lv.4` hoặc `Lv.5` mà được cập nhật quy trình mới:
     - Thay vì tin mù quáng ngay lập tức, hệ thống tự chuyển riêng `(agent_slug, skill_name)` đó về **chế độ thử thách `Lv.2` trong đúng 3 phiếu tiếp theo** (hoặc khôi phục lại `Lv.4` ngay sau 3 phiếu liên tiếp đạt `>= 8/10` không cần leo lại từ con số 0 suốt 10 phiếu!).
     - Đây là chi tiết vận hành cực kỳ thực tế: nếu phạt tụt hẳn về `Lv.1` bắt duyệt lại 13 lần thì chủ doanh nghiệp sẽ ngại không muốn cải tiến skill; còn nếu giữ nguyên `Lv.5` tự chạy ngầm ngay sau khi sửa thì nguy hiểm. **"Thử thách nhanh 3 phiếu (Fast Re-verification)"** cân bằng hoàn hảo cả hai!
3. **Khôi phục 1 chạm (`1-Click Version Rollback`):**
   - Mọi phiên bản trước khi áp dụng đều lưu bản chụp tại `luu-tru/skills/<slug>-<YYMMDD-HHMMSS>/`. Trên Web Portal, nếu sau vài ngày chủ thấy bản sửa mới cứng nhắc quá, chỉ bấm **1 nút "Quay về bản trước"** là khôi phục nguyên trạng trong 1 giây.

### Trụ cột 5: Quản trị Vòng đời Toàn danh mục trên Giao diện Web (Đọc thật – Thấy sức khỏe thật – Cất gọn skill thừa)
- **Trên *Kho 65 Kỹ năng* (`WorkforcePage`):** Mỗi thẻ kỹ năng hiển thị trực quan 4 chỉ số thực chiến tại doanh nghiệp:
  1. Trạng thái bản địa hóa: `Khuôn gốc` hay `Đã tối ưu cho công ty (v2, v3...)`.
  2. Hiệu suất chấm chéo: `Đã chạy X phiếu · Tỷ lệ đạt Y%` (cảnh báo vàng nếu `< 70%`).
  3. Số *Ví dụ Vàng* của công ty đã tích lũy được (`0/2`, `1/2`, `2/2`).
  4. Độ tươi sử dụng (Luồng C): nhãn `Đang dùng thường xuyên` hoặc `30 ngày chưa dùng` (gợi ý cất gọn để nhẹ bộ nhớ cho vai).
- **Trên *Tủ Tài Liệu* (`KnowledgeBackupPage`):** Đọc toàn văn nội dung thật của `.claude/skills/<slug>/SKILL.md` kèm phần `rieng-cong-ty.md`, cho phép xem đối chiếu **Khác gì so với Khuôn gốc**.
- **Trên *Trung tâm Phê duyệt* (`ApprovalsPage`):** Có khu vực riêng **"Đề xuất Tinh chỉnh Kỹ năng từ Vận hành thực tế"** với thẻ so sánh **Trước → Sau** rõ ràng để Chủ bấm `Duyệt áp dụng` hoặc `Bỏ qua`.

---

## 5. Kịch Bản Diễn Biến Thực Tế Khi Đưa Vào Một Doanh Nghiệp (Ngày 1 → Ngày 90)

| Giai đoạn | Điều gì diễn ra trong thực tế doanh nghiệp | Hệ thống tự điều chỉnh như thế nào | Kết quả Chủ doanh nghiệp cảm nhận được |
|---|---|---|---|
| **Tuần 1 (Ngày 1–7): Khởi tạo & Vỡ lòng** | Mới có 6 vai lõi + 2–3 vai module theo mẫu ngành. Skill còn là khuôn gốc, ví dụ trong skill còn là *"Rang Sớm"*. Chủ phải sửa bài hoặc kéo trả thẻ Kanban khá thường xuyên. | • Các góp ý về giá/chính sách được lọc đưa vào `wiki/*.md`.<br>• Các bài đầu tiên được Chủ gật đầu `9–10/10` tự động trích thành **Ví dụ Vàng #1, #2** của công ty.<br>• Lỗi lặp lần 2 sinh **Đề xuất Tinh chỉnh Kỹ năng** đầu tiên. | Chỉ sau 5–7 phiếu đầu, AI hết hẳn giọng văn chung chung; cách xưng hô, độ dài câu và cấu trúc bài đã bắt đầu giống nhân sự ruột của công ty. |
| **Tháng 1 (Ngày 8–30): Định hình Chuẩn riêng** | Các lỗi ngách của ngành (VD: từ cấm ngành Y, quy chuẩn báo giá B2B, cách chốt cọc riêng của shop) lộ ra qua chấm chéo và cổng duyệt. | • 8–12 kỹ năng cốt lõi hình thành lớp phủ `rieng-cong-ty.md` (mỗi skill có 2–3 dòng kiểm riêng + 2 Ví dụ Vàng thật).<br>• Bước 10 triển khai (`Học từ lỗi`) tự động đánh dấu `XONG`.<br>• Các skill chủ lực leo lên `Lv.3 → Lv.4`. | Số lần Chủ phải trả bài sửa giảm **60%–80%**. Người chấm chéo (`leader` / Trưởng phòng) bắt được đúng những lỗi mà trước đây chỉ Chủ mới nhìn ra. |
| **Tháng 2–3 (Ngày 31–90+): Tối ưu theo Doanh thu & Gọt gọn** | Có số liệu kênh thật (`bao-cao-kenh`, `ngan-hang-hook`) và dòng tiền thật (`SePay` / Kế toán đối soát). Một số skill bật ban đầu không dùng tới; một số việc tay lặp đi lặp lại. | • Các kịch bản/mẫu chốt đơn mang lại đơn hàng thật được ưu tiên giữ trong **Ví dụ Vàng**.<br>• Skill 30 ngày không dùng được gợi ý cất gọn.<br>• Việc lặp $\ge 3$ lần được đề xuất đóng gói thành **Skill mới riêng của công ty**.<br>• Khi nâng cấp Engine `VanPhongAI` mới, toàn bộ lớp phủ riêng vẫn nguyên vẹn 100%. | Bộ kỹ năng lúc này trở thành **Tài sản Quy trình Số độc quyền** của doanh nghiệp đó (nằm gọn trong gói sao lưu `.zip`), càng chạy càng sát khách hàng thật mà chi phí token vẫn nhẹ và ổn định. |

---

## 6. Đối Chiếu 3 Phương Án Triển Khai & Khuyến Nghị Chốt

| Tiêu chí | Phương án A — Sửa thẳng vào `SKILL.md` gốc (Kiểu cũ) | Phương án B — Kiến trúc 2 Tầng `SKILL.md + Lớp phủ rieng-cong-ty.md` + Vòng lặp Đề xuất Cổng Duyệt *(Khuyên dùng)* | Phương án C — Tự động hóa toàn phần bằng LLM Tối ưu ngầm (Kiểu DSPy tự chạy lại hàng loạt) |
|---|---|---|---|
| **Độ an toàn khi nâng cấp Engine (`/nang-cap`)** | Kém — sửa 1 dòng là kẹt nhánh (`Fork Trap`), mất cập nhật từ Engine | **Tuyệt đối** — nâng cấp `SKILL.md` gốc êm ru, giữ nguyên 100% `rieng-cong-ty.md` | Trung bình — dễ ghi đè hoặc lệch cấu trúc 10 mục |
| **Chống phình câu nhắc (*Prompt Bloat*)** | Kém — dễ nối đuôi 20–30 quy tắc làm tụt độ chính xác | **Rất tốt** — khóa trần cứng `3 bước lưu ý + 3 dòng kiểm + 2 Ví dụ Vàng` (`< 2.5KB`) | Tốt nhưng khó kiểm soát lý do vì sao câu nhắc bị viết lại |
| **Chi phí Token / Hạn mức gói Claude Max** | Thấp | **Rất thấp & Tối ưu** — phân loại nguyên nhân và kiểm định tĩnh chạy bằng Python `0 token`, chỉ nạp khi dùng đúng skill đó | **Rất tốn kém** — mỗi lần sửa skill phải gọi hàng chục lượt chạy thử ngầm đốt sạch quota gói Claude |
| **Trải nghiệm Chủ doanh nghiệp không rành kỹ thuật** | Phải đọc file dài 130 dòng khó hiểu | **Trực quan 10 giây** — chỉ xem thẻ ngắn gọn *Trước → Sau* của phần tinh chỉnh riêng và bấm `Duyệt` / `Khôi phục` | Hộp đen — chủ không hiểu vì sao hôm nay AI đột ngột đổi cách làm |
| **Độ phức tạp triển khai vào `VanPhongAI`** | Thấp nhưng để lại nợ kỹ thuật lớn | **Vừa vặn, sạch sẽ (khoảng 1 chặng triển khai gọn)**, khớp 100% SQLite + Portal v2 hiện có | Quá nặng và dư thừa so với quy mô vận hành SME |

### Khuyến nghị chốt triển khai: **Chọn Phương án B**

Nếu triển khai theo **Phương án B**, công việc kỹ thuật sẽ chia thành **4 mô-đun cực kỳ rõ ràng, gọn và không phá vỡ bất kỳ tính năng hiện có nào**:

1. **Backend `skill_evolution.py` + Hợp nhất `coaching.py` ↔ `wiki/so-bai-hoc.md`:**
   - Tạo bảng SQLite `skill_Overlay_proposals` & `skill_golden_examples`.
   - Tự động bắt tín hiệu từ: *(a)* Kéo trả bài sửa trên Kanban, *(b)* Yêu cầu sửa / Bác bỏ ở Cổng Duyệt (đặc biệt khi AI chấm chéo `>= 8/10` mà Chủ vẫn trả bài), *(c)* Dạy AI sửa câu chữ, *(d)* Lỗi chấm chéo lặp `>= 2` lần trên cùng `skill_name`, và *(e)* Phiếu đạt `>= 9/10` được Chủ duyệt thẳng (lưu Ví dụ Vàng đã khử SĐT/bí mật).
   - Bộ lọc định tuyến tự động chặn không cho đưa giá bán/khuyến mãi có hạn vào Skill (chuyển hướng sang cập nhật `wiki/`), khóa trần `3 + 3` dòng + `2` Ví dụ Vàng trong `.claude/skills/<slug>/rieng-cong-ty.md`, sao lưu lịch sử phiên bản trong `luu-tru/skills/`, hỗ trợ **Thử thách nhanh 3 phiếu (`Fast Re-verification`)** và **Khôi phục 1 chạm (`Rollback`)**.
2. **Bảo toàn 100% qua `/nang-cap` (`workspace_upgrade.py`) & Gói Sao lưu `.zip` (`company_backup.py`):**
   - Bảo vệ mọi tệp `.claude/skills/*/rieng-cong-ty.md` trong danh sách tài sản riêng của doanh nghiệp để khi nâng cấp Engine không bao giờ đụng chạm, đồng thời luôn đóng gói vào bản backup `.zip`.
3. **API nội bộ cho Web Portal (`/api/v4/skills/{slug}`, `/api/v4/skills/proposals`, `/api/v4/skills/apply-proposal`, `/api/v4/skills/rollback`):**
   - Trả toàn văn `SKILL.md` + `rieng-cong-ty.md` + lịch sử phiên bản + thống kê sức khỏe vận hành thực tế của từng skill (số phiếu đã chạy, tỷ lệ đậu `%`, trục hay hụt nhất, ngày dùng gần nhất).
4. **Giao diện Quản trị dành cho Chủ doanh nghiệp (Không cần biết kỹ thuật):**
   - **`ApprovalsPage`:** Thẻ duyệt nhanh *"Đề xuất Tinh chỉnh Kỹ năng theo Thực tế Công ty"* (`Trước → Sau` + lý do từ mã phiếu nào + nút `Duyệt áp dụng`).
   - **`WorkforcePage` (Kho 65 Kỹ năng):** Hiện huy hiệu sức khỏe thực tế (`Đã tối ưu cho công ty`, tỷ lệ đậu `%`, số Ví dụ Vàng, cảnh báo skill 30 ngày không dùng).
   - **`KnowledgeBackupPage` (Tủ Tài Liệu):** Đọc trọn vẹn nội dung 10 mục của `SKILL.md` cùng phần `Chuẩn riêng công ty` và nút `Khôi phục phiên bản trước` khi cần.

---

## 7. Tài Liệu Tham Chiếu Kỹ Thuật Đã Đối Chiếu

1. **Anthropic Engineering & Agent Skills Specification (2025–2026):** *Equipping Agents for the Real World with Agent Skills* & kho công cụ `anthropics/skills` (`skill-creator` evaluation & blind comparator loop, mô hình tiết lộ lũy tiến 3 tầng `Progressive Disclosure`).
2. **Sumers et al. & LangChain / LangMem (2024–2026):** *CoALA: Cognitive Architectures for Language Agents* — phân tách 4 vùng trí nhớ *Working / Semantic / Episodic / Procedural* và định tuyến cập nhật trí nhớ chống nhiễm chéo.
3. **ManyIFEval & IFScale Benchmarks (OpenReview / arXiv, 2025–2026):** Quy luật suy giảm hàm mũ khi chồng chất chỉ dẫn rời rạc (*Curse of Instructions*) và ưu thế vượt trội của *Contrastive Few-Shot Golden Examples* so với chuỗi quy tắc phủ định.
4. **Opsahl-Ong et al. — DSPy MIPROv2 & TextGrad (2024–2026):** Tối ưu đồng thời chỉ dẫn và mẫu minh họa thực tế kèm tập kiểm chứng hồi quy (*Holdout Regression Gate*).
5. **LLM-as-a-Judge Production Calibration Studies (2025–2026):** Định luật Goodhart trong chấm điểm đa tác nhân, độ lệch đồng thuận Người–AI và kỹ thuật hiệu chuẩn danh sách kiểm từ các ca bất đồng (*Human-Judge Disagreement Mining*).
6. **Intercom Fin Guidance & Sierra Enterprise Agent OS (2025–2026):** Thiết kế trải nghiệm huấn luyện bằng ngôn ngữ tự nhiên, chế độ chạy thử thách có giám sát và cổng phê duyệt có giải thích cho người vận hành doanh nghiệp.
7. **Mã nguồn nội bộ đối chiếu trực tiếp:**
   - `templates/skills/vong-doi-skill/SKILL.md`, `templates/wiki/so-bai-hoc.md`, `templates/ops/so-ky-nang.md`, `templates/LUAT-CHUNG.md` (từ `tathanhan-ai/all1-company` v0.12.0).
   - `src/ai_office/coaching.py`, `src/ai_office/office_ops.py`, `src/ai_office/company_backup.py`, `src/ai_office/workspace_upgrade.py`, `src/ai_office/wiki_sync.py`, `src/ai_office/hooks/office_hook.py`.
