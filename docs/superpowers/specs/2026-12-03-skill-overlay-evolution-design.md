# Thiết Kế Kiến Trúc Vòng Đời Tiến Hóa Kỹ Năng Doanh Nghiệp (`Company Skill Overlay & Governed Evolution`)

- **Ngày thiết kế:** `2026-12-03`
- **Phạm vi dự án:** `VanPhongAI` (`src/ai_office/`, `templates/`, `pixel-office/webview-ui/src/portal-v2/`)
- **Tài liệu nghiên cứu nền tảng:** `docs/19-nghien-cuu-vong-doi-tien-hoa-skill-doanh-nghiep-2026.md`
- **Trạng thái:** Chờ chủ duyệt thiết kế (`Brainstorming Spec`)

---

## 1. Mục Đích & Bối Cảnh (`Intent & Why`)

Khi khởi tạo doanh nghiệp mới bằng `VanPhongAI`, đội ngũ nhân sự AI nhận bộ `65–85+` kỹ năng khởi điểm (`.claude/skills/<slug>/SKILL.md`) kế thừa chuẩn SOP 10 mục và ví dụ mẫu của thương hiệu cà phê hư cấu *"Rang Sớm"*.

Trong quá trình vận hành thực tế cho từng doanh nghiệp, kỹ năng khởi điểm chưa phản ánh đặc thù ngành hàng, quy trình bàn giao nội bộ, những lỗi chấm trượt lặp đi lặp lại của công ty đó, hay những bài thành phẩm thực tế đạt `9–10/10` của chính thương hiệu. Tuy nhiên, nếu cho AI hoặc hệ thống sửa thẳng vào tệp `.claude/skills/<slug>/SKILL.md` (như cách `all1-company@main` `v0.14.0` đang làm), doanh nghiệp sẽ rơi vào 4 rủi ro vận hành nghiêm trọng đã được kiểm chứng từ mã nguồn `NousResearch/hermes-agent`, `microsoft/SkillOpt` và `coreyhaines31/marketingskills`:

1. **Bẫy đóng băng nâng cấp (`Fork Trap`):** Ngay lần đầu sửa `.claude/skills/<slug>/SKILL.md`, mã băm `SHA-256` lệch khỏi `luu-tru/khuon-goc/.claude/skills/<slug>/SKILL.md`. Mọi đợt nâng cấp Engine về sau (`ai-office upgrade-company`) sẽ gắn nhãn `custom_modified` và bỏ qua kỹ năng đó vĩnh viễn.
2. **Phình to & Trôi ngữ cảnh (`Prompt Bloat & Drift`):** Nếu chỉ nối đuôi (`append-only`) quy tắc mới sau mỗi lần sửa bài, tệp kỹ năng nhanh chóng vượt ngưỡng đọc hiệu quả của mô hình, sinh ra các dòng dặn dò mâu thuẫn nhau.
3. **Ô nhiễm dữ kiện thời vụ vào quy trình (`Fact-vs-Procedure Confusion`):** Giá bán, mã giảm giá, phí giao hàng theo đợt bị chép nhầm vào kỹ năng thay vì nằm ở `wiki/san-pham.md`, khiến các chiến dịch tháng sau tiếp tục dùng giá cũ.
4. **Đứt mạch giữa Web CRM và Agent Desktop:** `coaching.py` hiện ghi vào `departments/<dept>/LESSONS_LEARNED.md` và `ops/LESSONS_BOOK.md`, trong khi nhân sự Claude Desktop v5 đọc `wiki/so-bai-hoc.md`, và giao diện Web (`Portal v2`) chưa hiển thị nội dung thật của `SKILL.md`, chưa có thẻ duyệt `Trước -> Sau` cho đề xuất tinh chỉnh kỹ năng, và chưa có nút khôi phục 1 chạm (`Rollback`).

Thiết kế này giải quyết trọn vẹn bài toán trên để mỗi doanh nghiệp vận hành càng lâu thì bộ kỹ năng càng sắc bén theo đúng chuẩn riêng của mình, dưới sự kiểm soát minh bạch của chủ doanh nghiệp không rành kỹ thuật, đồng thời giữ `100%` khả năng nâng cấp mượt từ Engine trung tâm.

---

## 2. Mục Tiêu, Ngoài Phạm Vi & Điều Cấm Kỵ (`Goals, Non-Goals, Anti-Goals`)

### 2.1. Mục tiêu (`Goals`)
1. **Bảo toàn tuyệt đối khuôn gốc `SKILL.md`:** Toàn bộ tệp `.claude/skills/<slug>/SKILL.md` do Engine cấp giữ nguyên `SHA-256` khớp `luu-tru/khuon-goc/`, đảm bảo `ai-office upgrade-company` nâng cấp sạch `100%`.
2. **Lớp phủ Chuẩn Riêng Công Ty (`rieng-cong-ty.md`) gọn nhẹ, có trần cứng:** Mọi tinh chỉnh theo doanh nghiệp của kỹ năng có sẵn được ghi vào `.claude/skills/<slug>/rieng-cong-ty.md` với trần cứng `<= 2.500 byte` (`<= 3` lưu ý bước làm, `<= 3` tiêu chí kiểm bổ sung, `<= 2` ví dụ vàng thực tế đã ẩn thông tin nhạy cảm).
3. **Khóa kép đảm bảo Nhân sự AI luôn đọc `rieng-cong-ty.md`:** Vừa quy định trong `templates/LUAT-CHUNG.md` (Mục 5 Bước 3) và `templates/skills/vong-doi-skill/SKILL.md`, vừa tự động tiêm tóm tắt các chuẩn riêng đang hiệu lực vào `build_startup_brief()` (`src/ai_office/memory_store.py`).
4. **Bộ định tuyến 4 hướng (`4-Way CoALA Attribution Router`) + Bộ lọc vệ sinh (`Hygiene Linter`):**
   - Chặn tự động dữ kiện thời vụ (giá tiền, `%` giảm giá, ngày khuyến mãi, freeship) không cho chui vào `rieng-cong-ty.md`, hướng dẫn cập nhật đúng trang `wiki/*.md`.
   - Phát hiện **Lệch chuẩn Chấm điểm (`Gold Calibration Disagreement`)**: khi chấm chéo AI cho `>= 8/10` (Đạt) nhưng Chủ doanh nghiệp bấm `Yêu cầu sửa` hoặc `Bác bỏ`, hệ thống lập tức sinh đề xuất bổ sung dòng kiểm vào `rieng-cong-ty.md` (trọng số `occurrences + 2`).
   - Tự động trích xuất **Ví dụ Vàng (`Golden Examples`)** khi bài đạt `>= 9/10` và được Chủ duyệt hoàn tất (`done` / `awaiting_ops`), tối đa giữ 2 mẫu tốt nhất mỗi kỹ năng, tự động che số điện thoại/email/bí mật.
   - Lưu bảng băm đề xuất đã từ chối (`skill_rejected_hashes`) để không bao giờ gợi ý lặp lại điều Chủ đã bác bỏ.
5. **Đồng bộ hai chiều `coaching.py` ⇄ `wiki/so-bai-hoc.md` + Tái xác thực nhanh 3 phiếu (`Fast Re-verification`):**
   - Mọi bài học thăng cấp qua `coaching.py` hoặc sự cố cầu chì đều đồng bộ dòng chuẩn 9 cột vào `wiki/so-bai-hoc.md` (chuẩn NFC + LF).
   - Khi một kỹ năng đang ở `Lv.4` hoặc `Lv.5` vừa áp dụng bản cập nhật `rieng-cong-ty.md`, cặp `(agent_slug, skill_name)` chuyển sang chế độ **thử thách nhanh 3 phiếu (`canary_remaining = 3` ở `Lv.3`)**: Chủ duyệt 3 phiếu liên tiếp đạt `>= 8/10` là khôi phục ngay lại nấc `Lv.4`/`Lv.5` trước đó thay vì phải cày lại từ đầu 13 phiếu.
6. **Trải nghiệm Chủ Doanh Nghiệp Không Rành Kỹ Thuật trên `Portal v2`:**
   - **Trang Cần Chủ Duyệt (`ApprovalsPage.tsx`):** Thẻ **Đề xuất Tinh chỉnh Kỹ năng (`Trước -> Sau`)** bằng ngôn ngữ kinh doanh dễ hiểu, nêu rõ căn cứ từ mã phiếu nào, bấm `Duyệt áp dụng` hoặc `Bỏ qua`.
   - **Trang Phòng Ban & Nhân Sự (`WorkforcePage.tsx`):** Huy hiệu sức khỏe vận hành trên từng thẻ kỹ năng (`Chuẩn riêng công ty` / `Bản chuẩn`, tỷ lệ đạt `%`, số phiếu đã chấm, `Ví dụ Vàng X/2`, cảnh báo `30 ngày chưa dùng`).
   - **Trang Tủ Tài Liệu & Sao Lưu (`KnowledgeBackupPage.tsx`):** Mở đọc nội dung thật đầy đủ của `SKILL.md` và `rieng-cong-ty.md`, xem lịch sử phiên bản tinh chỉnh, tạo đề xuất lưu ý riêng trực tiếp trên giao diện, và nút **Khôi phục bản trước (`1-Click Rollback`)**.

### 2.2. Ngoài phạm vi (`Non-Goals`)
- Không dùng LLM ngầm chạy nền tốn token tự động viết lại hàng loạt kỹ năng vào ban đêm khi chủ chưa yêu cầu; toàn bộ bộ phân loại, trích xuất diff và kiểm tra vệ sinh chạy tất định (`0-token` Python rules/regex/difflib).
- Không thay đổi cấu trúc 10 mục chuẩn của các tệp `templates/skills/*/SKILL.md` hiện hữu (trừ cập nhật hướng dẫn trong `templates/skills/vong-doi-skill/SKILL.md` và `templates/LUAT-CHUNG.md`).

### 2.3. Điều cấm kỵ (`Anti-Goals` — Vi phạm là thất bại thiết kế)
- **Tuyệt đối không tự ý ghi vào `.claude/skills/**`** khi chưa có thao tác duyệt Làn Đỏ `modify_rules_agents_skills` của Chủ doanh nghiệp.
- **Tuyệt đối không chạm sửa `.claude/skills/<slug>/SKILL.md` của kỹ năng gốc** khi áp dụng tinh chỉnh vận hành (chỉ ghi vào `.claude/skills/<slug>/rieng-cong-ty.md`).
- **Tuyệt đối không để `ai-office upgrade-company` xóa hoặc ghi đè `.claude/skills/<slug>/rieng-cong-ty.md`.**
- **Tuyệt đối không dùng ký tự Emoji** trong toàn bộ mã giao diện `src/portal-v2/**` và `src/vn/**` (tuân thủ nghiêm bài test `humanizeBusinessText.test.ts`, chỉ dùng biểu tượng `lucide-react`).
- **Tuyệt đối không dùng CRLF (`\r\n`), BOM hoặc từ khóa cấm (`brain/`, `/all1-company:`)** trong `templates/`.

---

## 3. Ràng Buộc Kỹ Thuật & Bất Biến Hệ Thống (`Constraints`)

1. **Bất biến `scripts/validate_templates.py`:**
   - `templates/LUAT-CHUNG.md` và `templates/skills/vong-doi-skill/SKILL.md` phải lưu ở chuẩn UTF-8 không BOM, xuống dòng `LF` (`\n`), Unicode `NFC`, không chứa chuỗi `brain/` hay `/all1-company:`, và `description:` của `SKILL.md` là 1 dòng `<= 1.024` ký tự.
2. **Bảo vệ tệp khi nâng cấp (`src/ai_office/workspace_upgrade.py`):**
   - Bổ sung kiểm tra đường dẫn khớp mẫu `.claude/skills/<slug>/rieng-cong-ty.md` vào `_assert_not_protected()` để mọi thao tác nâng cấp Engine không bao giờ ghi đè hoặc xóa lớp phủ riêng của doanh nghiệp.
3. **Đóng gói tự động vào bản sao lưu `.zip` (`src/ai_office/company_backup.py`):**
   - Hàm `_find_customized_claude_files()` hiện quét `.claude/skills/**` và tự động nhận diện mọi tệp không nằm trong `luu-tru/khuon-goc/` (tức bao gồm toàn bộ `.claude/skills/*/rieng-cong-ty.md`). Báo cáo `HO-SO-CAI-TIEN-LUONG.md` sẽ hiển thị rõ số lượng kỹ năng có `rieng-cong-ty.md` tách biệt với kỹ năng sửa tay `SKILL.md`.
4. **Cổng Làn Đỏ & Bước 10 Triển khai:**
   - Mọi đề xuất tinh chỉnh `rieng-cong-ty.md` khi tạo ra đều gắn mã quyết định `RED-SKILL-<id>` trong `ops/DECISIONS.md` (nhóm Làn Đỏ `modify_rules_agents_skills`). Khi Chủ bấm `Duyệt áp dụng` lần đầu tiên, hệ thống tự động đánh dấu hoàn tất **Bước 10 (`Soát và cải tiến kỹ năng đầu tiên từ Sổ bài học`)** trong `ops/tien-do-trien-khai.md` nếu tệp này tồn tại.

---

## 4. Các Phương Án Đã Cân Nhắc (`Approaches Considered`)

| Tiêu chí | Phương án A: Sửa trực tiếp `SKILL.md` (Kiểu `all1-company` hiện tại) | Phương án B (ĐÃ CHỌN): Kiến trúc 2 Tầng `SKILL.md` Nguyên Bản + Lớp phủ `rieng-cong-ty.md` Có Trần & Khôi Phục 1 Chạm | Phương án C: Dùng LLM biên dịch lại toàn bộ `SKILL.md` định kỳ hằng đêm |
| :--- | :--- | :--- | :--- |
| **Tương thích `/nang-cap`** | Kém — dính `custom_modified`, đóng băng nâng cấp kỹ năng đó | **Tuyệt đối (`100%`)** — `SKILL.md` giữ nguyên mã băm gốc, `rieng-cong-ty.md` độc lập | Kém — ghi đè toàn bộ tệp, mất dấu vết so khớp 3 chiều |
| **Chống phình Prompt (`Bloat`)** | Không có trần, dễ phình trên `20–100KB` sau vài tháng | **Trần cứng `<= 2.500 byte`** (`3` lưu ý + `3` dòng kiểm + `2` ví dụ vàng; đầy thì thay thế/gộp) | Phụ thuộc chất lượng tóm tắt của LLM, dễ làm rơi quy tắc cứng |
| **Chi phí Token vận hành** | `0` token nền | **`0` token nền** (phân loại tất định, trích xuất tự động từ chấm chéo & phán quyết chủ) | Tốn chi phí API LLM định kỳ cho từng kỹ năng |
| **Độ an toàn cho Chủ không rành kỹ thuật** | Khó đọc diff dài `150` dòng Markdown | **Rất cao** — Thẻ `Trước -> Sau` 1–3 dòng rõ ràng + Khôi phục bản cũ 1 chạm | Khó kiểm chứng vì toàn bộ văn bản bị viết lại |

**Lý do chọn Phương án B:** Kết hợp trực tiếp 3 mẫu thiết kế tốt nhất đã kiểm chứng thực tế từ `coreyhaines31/marketingskills` (tách ngữ cảnh thương hiệu khỏi `SKILL.md`), `microsoft/SkillOpt` (trần số lượng mục + bộ nhớ đệm từ chối chống gợi ý lặp + kiểm định nhanh không tụt hạng) và `NousResearch/hermes-agent` (sổ cái bất biến lưu toàn văn trước/sau để khôi phục 1 chạm + bộ lọc vệ sinh chống dữ kiện rác).

---

## 5. Thiết Kế Chi Tiết Kiến Trúc & Giao Diện Dữ Liệu (`Detailed Design`)

### 5.1. Cấu trúc tệp Lớp phủ `.claude/skills/<slug>/rieng-cong-ty.md`

Mỗi tệp `rieng-cong-ty.md` được chuẩn hóa đúng 3 khối cố định, tổng dung lượng UTF-8 `<= 2.500 byte`:

```markdown
# Chuẩn riêng công ty — `<slug>`

> Lớp phủ vận hành riêng của doanh nghiệp (tự động bảo toàn khi nâng cấp Engine). Nhân sự AI bắt buộc áp dụng ưu tiên các quy tắc và tiêu chí kiểm dưới đây cùng với `SKILL.md` gốc.

## 1. Lưu ý bước làm riêng (tối đa 3 mục)
- [2026-12-03] Mở đầu kịch bản luôn xưng "Tụi mình" và đi thẳng vào tình huống thực tế của khách trong 3 giây đầu.

## 2. Tiêu chí kiểm bổ sung khi tự chấm & chấm chéo (tối đa 3 mục)
- [Đúng dữ kiện] Kiểm tra phạm vi giao hàng khớp đúng trang `wiki/san-pham.md`, không tự ghi "giao toàn quốc".

## 3. Ví dụ Vàng thực tế của công ty (tối đa 2 mẫu đạt >= 9/10)
### Mẫu #1 — Phiếu `261203-01` (9/10)
> (Trích đoạn tối đa 420 ký tự từ thành phẩm đã được Chủ duyệt và che thông tin cá nhân)
```

**Quy tắc trần cứng & Thay thế (`Bounded Consolidation` — `[Builder Call]`):**
- Phần 1 giữ tối đa `3` gạch đầu dòng (mỗi dòng `<= 220` ký tự). Khi thêm mục thứ 4, hệ thống thay thế mục cũ nhất ở đầu danh sách (bản cũ vẫn còn nguyên trong sổ cái `skill_mutation_ledger` để tra cứu hoặc khôi phục).
- Phần 2 giữ tối đa `3` gạch đầu dòng gắn nhãn 1 trong 5 trục chấm điểm (`[Đúng đề]`, `[Đúng dữ kiện]`, `[Đúng thương hiệu]`, `[Dùng được ngay]`, `[Đúng quyền hạn]`).
- Phần 3 giữ tối đa `2` trích đoạn thành phẩm thực tế đạt `>= 9/10` (mỗi trích đoạn `<= 420` ký tự, đã qua `redact_secrets` + che số điện thoại di động Việt Nam `09x***xx` và email). Ưu tiên giữ mẫu có điểm cao hơn và mới hơn.
- Nếu tổng kích thước vượt `2.500 byte`, bộ dựng tự động cắt gọn trích đoạn Ví dụ Vàng xuống `280` ký tự để luôn nằm dưới ngưỡng `2.500 byte`.

---

### 5.2. Lược đồ Cơ sở dữ liệu SQLite (`src/ai_office/skill_evolution.py`)

Tạo mô-đun mới `src/ai_office/skill_evolution.py`, khởi tạo tự động các bảng sau trong `.memory/office_brain.db` (gọi từ `OfficeOperationsEngine._init_ops_schema()`):

1. **`skill_overlay_proposals`** — Hàng đợi & lịch sử đề xuất tinh chỉnh kỹ năng:
   - `id INTEGER PRIMARY KEY AUTOINCREMENT`
   - `proposal_code TEXT NOT NULL UNIQUE` (ví dụ: `SKP-261203-001`)
   - `skill_slug TEXT NOT NULL`
   - `agent_slug TEXT NOT NULL DEFAULT ''`
   - `trigger_source TEXT NOT NULL` (`'gold_disagreement' | 'repeated_peer_fix' | 'incident_breaker' | 'owner_manual' | 'coaching_rule'`)
   - `root_cause_type TEXT NOT NULL` (`'workflow_step' | 'checklist_gap' | 'wiki_missing_fact'`)
   - `target_section TEXT NOT NULL` (`'workflow_notes' | 'extra_checks'`)
   - `axis_label TEXT NOT NULL DEFAULT 'Đúng đề'`
   - `summary_title TEXT NOT NULL`
   - `proposed_bullet TEXT NOT NULL`
   - `reason_evidence TEXT NOT NULL`
   - `source_task_codes_json TEXT NOT NULL DEFAULT '[]'`
   - `before_markdown TEXT NOT NULL DEFAULT ''`
   - `after_markdown TEXT NOT NULL DEFAULT ''`
   - `occurrences INTEGER NOT NULL DEFAULT 1`
   - `proposal_hash TEXT NOT NULL` (mã băm `SHA-256` rút gọn 16 ký tự trên `skill_slug + target_section + fold_vn(proposed_bullet)`)
   - `status TEXT NOT NULL DEFAULT 'staged'` (`'staged' | 'pending' | 'applied' | 'rejected' | 'rolled_back'`)
   - `decision_id TEXT` (ví dụ: `RED-SKILL-001` đồng bộ với `ops/DECISIONS.md` khi `status = 'pending'`)
   - `actor_name TEXT`
   - `created_at TEXT NOT NULL`
   - `updated_at TEXT NOT NULL`

2. **`skill_golden_examples`** — Kho Ví dụ Vàng thực tế của doanh nghiệp:
   - `id INTEGER PRIMARY KEY AUTOINCREMENT`
   - `skill_slug TEXT NOT NULL`
   - `agent_slug TEXT NOT NULL`
   - `task_code TEXT NOT NULL UNIQUE`
   - `total_score INTEGER NOT NULL`
   - `excerpt_markdown TEXT NOT NULL`
   - `created_at TEXT NOT NULL`

3. **`skill_mutation_ledger`** — Sổ cái bất biến phục vụ kiểm toán & Khôi phục 1 chạm (`1-Click Rollback`):
   - `id INTEGER PRIMARY KEY AUTOINCREMENT`
   - `skill_slug TEXT NOT NULL`
   - `version_no INTEGER NOT NULL`
   - `action_type TEXT NOT NULL` (`'apply_proposal' | 'rollback' | 'sync_golden_example'`)
   - `proposal_code TEXT`
   - `actor_name TEXT NOT NULL`
   - `summary_note TEXT NOT NULL`
   - `before_content TEXT NOT NULL`
   - `after_content TEXT NOT NULL`
   - `archive_rel_path TEXT` (bản lưu tại `luu-tru/skills/<slug>-<YYMMDD>-v<N>.md`)
   - `created_at TEXT NOT NULL`

4. **`skill_rejected_hashes`** — Bộ đệm chống đề xuất lặp lại (`SkillOpt Rejected Buffer`):
   - `proposal_hash TEXT PRIMARY KEY`
   - `skill_slug TEXT NOT NULL`
   - `rejected_bullet TEXT NOT NULL`
   - `actor_name TEXT NOT NULL`
   - `reason_note TEXT NOT NULL DEFAULT ''`
   - `created_at TEXT NOT NULL`

5. **Mở rộng nhẹ bảng `skill_trust_levels` (Migration an toàn qua `ALTER TABLE ... ADD COLUMN` nếu chưa có — `[Builder Call]`):**
   - `canary_target_level INTEGER` (lưu nấc `4` hoặc `5` trước khi cập nhật `rieng-cong-ty.md`)
   - `canary_remaining INTEGER NOT NULL DEFAULT 0` (đếm ngược `3 -> 2 -> 1 -> 0` phiếu đạt liên tiếp để tự động trả lại `canary_target_level`).

---

### 5.3. Bộ Định Tuyến 4 Hướng (`4-Way Attribution Router`) & Kiểm Tra Vệ Sinh (`Hygiene Linter`)

Hàm `classify_and_stage_skill_feedback(...)` trong `src/ai_office/skill_evolution.py` xử lý mọi tín hiệu phản hồi theo đúng thứ tự ưu tiên:

1. **Chốt chặn Dữ kiện Thời vụ & Bí mật (`Hygiene Gate`):**
   - Quét `proposed_bullet`:
     - Nếu chứa chuỗi bí mật API key/token -> từ chối ngay (`status = 'blocked_secret'`).
     - Nếu chứa giá tiền cụ thể, phần trăm khuyến mãi, mã giảm giá hoặc mốc ngày chiến dịch (ví dụ: `199k`, `2.500.000đ`, `giảm 30%`, `freeship đơn từ`, `từ 01/12 đến 15/12`) và không phải là nguyên tắc kiểm tra nguồn chung -> **không tạo đề xuất sửa skill**, trả về `route = 'wiki_fact_redirect'` kèm gợi ý trang đích (`wiki/san-pham.md` hoặc `wiki/ho-so-doanh-nghiep.md`) để dữ kiện thời vụ không làm hỏng kỹ năng.
2. **Kiểm tra Bộ đệm Đã Từ Chối (`Rejected Buffer`):**
   - Tính `proposal_hash`. Nếu đã có trong `skill_rejected_hashes` (trừ khi Chủ tự bấm tạo thủ công `owner_manual`), bỏ qua ngay (`route = 'suppressed_rejected'`).
3. **Tính Trọng số Tín hiệu & Ngưỡng Trình Duyệt (`Confidence Gate`):**
   - Lỗi chấm chéo vòng 1 thông thường (`repeated_peer_fix`): `+1` lần (`status = 'staged'`). Khi lặp lại lần thứ `2` (`occurrences >= 2`) trên cùng mẫu lỗi của kỹ năng -> nâng lên `status = 'pending'`, sinh `before_markdown` / `after_markdown` và ghi `RED-SKILL-...` vào `ops/DECISIONS.md`.
   - **Lệch chuẩn Chấm điểm (`gold_disagreement` — AI chấm `>= 8/10` nhưng Chủ bấm `Sửa` / `Bác bỏ` kèm ghi chú):** Trọng số `+2` -> lên thẳng `status = 'pending'` ở mục `extra_checks` (`Tiêu chí kiểm bổ sung`) vì đây là khoảng mù trực tiếp trong danh sách kiểm hiện tại.
   - **Sự cố Cầu chì (`incident_breaker`) hoặc Chủ tạo trực tiếp (`owner_manual`):** Trọng số `+2` -> lên thẳng `status = 'pending'` chờ Chủ xác nhận áp dụng.

---

### 5.4. Các Điểm Đấu Nối Vào Luồng Hiện Hữu (`Integration Hooks`)

1. **`src/ai_office/coaching.py` + `wiki/so-bai-hoc.md`:**
   - Khi một bài học được thăng cấp (`should_promote == True`), ngoài `LESSONS_LEARNED.md` và `ops/LESSONS_BOOK.md`, tự động nối thêm dòng chuẩn 9 cột vào bảng `# Sổ bài học` trong `wiki/so-bai-hoc.md` (thay thế dòng giữ chỗ `| chưa có dữ liệu | ... |` nếu đây là bài học đầu tiên, chuẩn hóa NFC + LF).
2. **`src/ai_office/office_ops.py`:**
   - Trong `submit_peer_review`:
     - Khi bài trượt (`not passed`) và phiếu có `skill_name`: gọi `classify_and_stage_skill_feedback` với trục điểm thấp nhất và câu sửa đầu tiên trong `three_fixes`; đồng thời nếu cặp `(author, task_skill)` đang thử thách nhanh (`canary_remaining > 0`) thì hủy thử thách (`canary_remaining = 0`, `canary_target_level = NULL`) và giữ nguyên ở `Lv.3`.
     - Khi bài đạt (`passed`) và cặp `(author, task_skill)` đang có `canary_remaining > 0`: giảm `canary_remaining` đi `1`; khi về `0` thì tự động khôi phục `trust_level = canary_target_level` và xóa `canary_target_level = NULL`.
   - Trong `apply_ceo_approval_to_task`:
     - Khi `outcome == 'approved'` và phiếu có `skill_name` + `review_score >= 9` + `draft_output` không rỗng: gọi `capture_golden_example(...)` lưu mẫu thực tế đã ẩn thông tin cá nhân vào `skill_golden_examples` (và nếu kỹ năng đó đã có `rieng-cong-ty.md`, cập nhật khối `## 3. Ví dụ Vàng` an toàn).
     - Khi `outcome in ('revision', 'rejected')` và phiếu có `skill_name` + `review_score >= 8` + `clean_note`: kích hoạt tín hiệu `gold_disagreement` tạo đề xuất `pending` cho kỹ năng đó!
3. **`src/ai_office/memory_store.py` (`build_startup_brief`) & `templates/LUAT-CHUNG.md`:**
   - Trong `build_startup_brief()`: bổ sung mục `[4. Chuẩn riêng công ty theo Kỹ năng (rieng-cong-ty.md)]` liệt kê gọn các lưu ý/tiêu chí kiểm của các kỹ năng thuộc phòng ban đó (tối đa `900` ký tự để không chạm trần `max_chars`).
   - Trong `templates/LUAT-CHUNG.md` (Mục 5 Bước 3 & Mục 11) và `templates/skills/vong-doi-skill/SKILL.md`: bổ sung quy tắc rõ ràng — trước khi làm theo `.claude/skills/<tên>/SKILL.md`, nếu cùng thư mục có `rieng-cong-ty.md` thì bắt buộc đọc và ưu tiên áp dụng; khi tinh chỉnh kỹ năng gốc của Engine thì ghi vào `rieng-cong-ty.md` để bảo toàn nâng cấp `/nang-cap`.
4. **`src/ai_office/webapp/server.py` (`_scan_workspace_skills` & API v4):**
   - Sửa lỗi đường dẫn dự phòng trong `_scan_workspace_skills`: khi workspace chưa có `.claude/skills`, quét đúng `engine_root / "templates" / "skills"` và `engine_root / "templates" / "modules" / "*" / "skills"`.
   - Bổ sung trường giàu thông tin cho mỗi phần tử trong `GET /api/v4/skills`:
     - `has_overlay: bool` (có tệp `rieng-cong-ty.md` hay không)
     - `base_modified: bool` (`SKILL.md` có bị sửa khác `khuon-goc` hay không)
     - `customized: bool` (`has_overlay or base_modified`)
     - `overlay_version: int`
     - `reviews_count: int`, `pass_rate_pct: float | None`, `avg_score: float | None`, `weakest_axis: str | None`
     - `golden_count: int`
     - `last_used_at: str | None`, `days_since_used: int | None`, `is_stale_30d: bool`
   - Thêm các endpoint quản trị vòng đời kỹ năng (đăng ký các đường dẫn tĩnh `/api/v4/skills/proposals*` **trước** `/api/v4/skills/{slug}` và kiểm tra chặt `slug` theo biểu thức `^[a-z0-9][a-z0-9_-]{0,63}$` + chống thoát thư mục):
     - `GET /api/v4/skills/proposals` — Danh sách đề xuất tinh chỉnh kỹ năng (`pending`, `staged`, `history`) + tổng đếm.
     - `POST /api/v4/skills/proposals` — Tạo đề xuất tinh chỉnh mới từ giao diện Chủ doanh nghiệp (có kiểm tra `Hygiene Gate` trả thông báo thân thiện nếu nhập nhầm giá tiền/khuyến mãi).
     - `POST /api/v4/skills/proposals/{proposal_code}/verdict` — Chủ bấm `approve` (áp dụng vào `.claude/skills/<slug>/rieng-cong-ty.md`, ghi `skill_mutation_ledger`, lưu bản cũ vào `luu-tru/skills/`, đồng bộ `ops/DECISIONS.md`, kích hoạt `canary_remaining = 3` nếu kỹ năng đang `Lv.4–5`, và đánh dấu xong Bước 10 triển khai) hoặc `reject` (lưu `skill_rejected_hashes` để không gợi ý lặp).
     - `GET /api/v4/skills/{slug}` — Đọc toàn văn `skill_markdown`, `overlay_markdown`, `golden_examples`, `ledger_history`, `pending_proposals` và chỉ số vận hành của kỹ năng đó.
     - `POST /api/v4/skills/{slug}/rollback` — Khôi phục 1 chạm `rieng-cong-ty.md` về phiên bản liền trước trong `skill_mutation_ledger` (nếu `before_content` rỗng thì gỡ tệp `rieng-cong-ty.md` để quay về đúng chuẩn gốc ban đầu, vẫn lưu vết kiểm toán).
   - Đồng bộ tự động trong `POST /api/decisions/verdict`: nếu Chủ bấm duyệt/bác bỏ trực tiếp trên thẻ `RED-SKILL-...` ở bảng quyết định chung, hệ thống cũng tự động gọi sang bộ xử lý `verdict` của đề xuất kỹ năng tương ứng để hai nơi luôn nhất quán `100%` (`[Builder Call]`).

---

### 5.5. Giao Diện Chủ Doanh Nghiệp Trên `Portal v2` (`Non-Technical UI`)

1. **`ApprovalsPage.tsx` (Trung tâm Cần Chủ Duyệt):**
   - Bổ sung khu vực **Đề xuất Tinh chỉnh Kỹ năng từ Vận hành thực tế** (hiển thị ngay phía trên hoặc cạnh danh sách Làn Đỏ khi có đề xuất `pending`, kèm phân trang `PaginationBar` `4/trang`):
     - Hiển thị tên kỹ năng đã Việt hóa (`formatSkillDisplayName`), nguồn phát hiện (ví dụ: *"Rút ra từ 2 lần sửa bài ở phiếu 261203-01"* hoặc *"Chủ yêu cầu sửa dù chấm chéo đạt 8/10"*), thẻ so sánh trực quan **Trước khi chỉnh** vs **Sau khi thêm chuẩn riêng**, cùng 2 nút `Duyệt áp dụng cho công ty` và `Bỏ qua đề xuất này`.
   - Trong biểu mẫu **Dạy Đội AI Chuẩn Riêng Của Công Ty (`Guided Coaching`)**, thêm tùy chọn chọn kỹ năng cụ thể (không bắt buộc): nếu Chủ chọn một kỹ năng, ngoài lưu bài học phòng ban, hệ thống tạo luôn đề xuất cập nhật `rieng-cong-ty.md` (hoặc cảnh báo ngay nếu Chủ gõ nhầm giá bán thời vụ vào ô quy tắc).
2. **`WorkforcePage.tsx` (Tab `Kho Vai Mở Rộng & Kỹ Năng`):**
   - Trên mỗi thẻ kỹ năng trong thư viện đã phân trang:
     - Hiển thị huy hiệu trạng thái rõ ràng: `Chuẩn riêng công ty (vN)` (tông xanh/primary) hoặc `Bản chuẩn gốc`, kèm huy hiệu phụ khi có dữ liệu thật: `Đạt X% · N phiếu`, `Ví dụ Vàng X/2`, hoặc `30 ngày chưa dùng` (khi `is_stale_30d === true`).
     - Bổ sung bộ lọc nhanh `Tất cả` / `Đã tối ưu riêng` / `Cần rà soát (tỷ lệ đạt < 80% hoặc 30 ngày chưa dùng)` và nút `Xem & Tinh chỉnh quy trình` mở thẳng sang tài liệu kỹ năng đó ở `KnowledgeBackupPage`.
3. **`KnowledgeBackupPage.tsx` (Tab `Sổ Tay & Tài Liệu Chuẩn`):**
   - Khi người dùng chọn `.claude/skills/<slug>/SKILL.md` ở cây thư mục bên trái:
     - Gọi `GET /api/v4/skills/{slug}` để hiển thị **toàn văn thật sự** qua 3 thẻ con gọn gàng:
       1. `Chuẩn riêng công ty (rieng-cong-ty.md)` — hiển thị các lưu ý riêng, tiêu chí kiểm bổ sung, Ví dụ Vàng thực tế, nút **Khôi phục bản trước** (khi `ledger_history.length > 0`), và khung nhỏ **Thêm lưu ý riêng cho kỹ năng này** (gửi qua cổng đề xuất chuẩn).
       2. `Quy trình chuẩn gốc (SKILL.md)` — đọc trọn 10 mục hướng dẫn nghiệp vụ của Engine (xóa bỏ tình trạng chỉ hiện 1 dòng mô tả ngắn như trước).
       3. `Lịch sử tinh chỉnh (${ledger_history.length})` — danh sách từng lần cập nhật/khôi phục kèm người duyệt và thời gian.

---

## 6. Phần Giao Cho Người Triển Khai Quyết Định (`Left to the Builder`)

Các chi tiết kỹ thuật nhỏ dưới đây đã được chốt theo quy chuẩn hiện có của mã nguồn (`[Builder Call]`) và giao cho bước lập kế hoạch / TDD thực thi:

1. **Định dạng lưu trữ bản sao lưu kỹ năng trước khi ghi (`luu-tru/skills/`):** Lưu tại `luu-tru/skills/<slug>-rieng-<YYYYMMDD-HHMMSS>-v<N>.md` (chuẩn NFC + LF) để không va chạm với thư mục `luu-tru/khuon-goc/`.
2. **Cách tính `days_since_used` và `is_stale_30d`:** Dựa trên `MAX(updated_at)` của bảng `office_tasks` theo `skill_name = slug`. Kỹ năng chưa từng gắn vào phiếu nào (`last_used_at = None`) được hiển thị là `Chưa giao phiếu`, chỉ gắn cờ `30 ngày chưa dùng` (`is_stale_30d = True`) khi kỹ năng **đã từng dùng ít nhất 1 lần** và lần gần nhất cách hiện tại `>= 30` ngày (tránh báo động giả toàn bộ 65 kỹ năng ngay ngày đầu mới mở công ty!).
3. **Chuyển trang mượt từ `WorkforcePage` sang đúng kỹ năng ở `KnowledgeBackupPage`:** Bổ sung state nhẹ `initialDocPath?: string` trong `PortalV2App.tsx` (hoặc callback `onOpenSkillDoc(slug: string)`) để khi Chủ bấm `Xem & Tinh chỉnh` ở thẻ kỹ năng bất kỳ, giao diện chuyển sang mục `Sổ tay & Sao lưu` và mở sẵn đúng `.claude/skills/<slug>/SKILL.md`.

---

## 7. Tiêu Chí Nghiệm Thu (`Verification & Acceptance Criteria`)

1. **Kiểm định Template & Bất biến Engine:**
   - `python scripts/validate_templates.py` đạt `PASSED` `100%` (0 lỗi CRLF, 0 BOM, 0 NFC, 0 từ khóa cấm).
2. **Kiểm định Backend (`pytest`):**
   - Bộ test mới `tests/test_20_skill_overlay_evolution.py` bao phủ đầy đủ:
     1. Bộ lọc vệ sinh chặn giá tiền/khuyến mãi thời vụ (`wiki_fact_redirect`) và chặn chuỗi bí mật.
     2. Tín hiệu chấm trượt lặp lại `N >= 2` và tín hiệu `Gold Disagreement` (AI chấm `>= 8/10` + Chủ bấm `Sửa`) tự sinh đề xuất `pending` kèm quyết định `RED-SKILL-...`.
     3. Bấm `reject` đưa mã băm vào `skill_rejected_hashes`, lần sau gặp lại đúng câu đó không sinh đề xuất lặp.
     4. Bấm `approve` tạo `.claude/skills/<slug>/rieng-cong-ty.md` chuẩn NFC `<= 2.500 byte`, **giữ nguyên `SHA-256` của `.claude/skills/<slug>/SKILL.md`**, ghi `skill_mutation_ledger`, và chạy `ai-office upgrade-company --apply` xác nhận `SKILL.md` vẫn nâng cấp bình thường trong khi `rieng-cong-ty.md` được bảo toàn nguyên vẹn `100%`.
     5. Cơ chế trần cứng (`<= 3` lưu ý, `<= 3` dòng kiểm, `<= 2` Ví dụ Vàng đã che SĐT/email) và cơ chế **Khôi phục 1 chạm (`Rollback`)** về bản trước.
     6. Thử thách nhanh 3 phiếu (`canary_remaining = 3`) cho kỹ năng `Lv.4`: sau 3 phiếu đạt liên tiếp tự động trả lại `Lv.4`.
     7. Đồng bộ bài học từ `coaching.py` vào bảng 9 cột của `wiki/so-bai-hoc.md` và tiêm tóm tắt `rieng-cong-ty.md` vào `build_startup_brief()`.
3. **Kiểm định Frontend (`Vitest` + `ESLint` + `tsc` + `Playwright`):**
   - `npx eslint` `0` lỗi / `0` cảnh báo; `humanizeBusinessText.test.ts` (Zero-Emoji Gate) xanh `100%`.
   - Unit test mới cho thẻ duyệt `Trước -> Sau`, huy hiệu sức khỏe kỹ năng và trình xem toàn văn + Rollback.
   - Chạy kiểm tra trực quan Playwright Retina 2x trên `:3100` xác nhận hiển thị sắc nét, không tràn khung ở cả Desktop và Mobile.
