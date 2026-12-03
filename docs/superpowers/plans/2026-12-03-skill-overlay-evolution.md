# Company Skill Overlay & Governed Evolution Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the 2-tier Company Skill Overlay & Governed Evolution system so operational feedback refines company-specific `.claude/skills/<slug>/rieng-cong-ty.md` overlays (`<= 2,500` bytes) with Red-Lane `Trước -> Sau` owner approval, 1-click rollback, 3-task canary re-verification, and full non-tech Portal v2 visibility while keeping all starter `SKILL.md` files `100%` SHA-256 identical to `luu-tru/khuon-goc/` for seamless upgrades.

**Architecture:** A deterministic (`0-token`) Python module `src/ai_office/skill_evolution.py` manages four SQLite tables (`skill_overlay_proposals`, `skill_golden_examples`, `skill_mutation_ledger`, `skill_rejected_hashes`), enforces a seasonal-fact/secret Hygiene Linter, renders bounded 3-section `rieng-cong-ty.md` files, and hooks into `coaching.py`, `office_ops.py`, `memory_store.py`, `workspace_upgrade.py`, and FastAPI (`:8080`). On the frontend (`pixel-office/webview-ui/src/portal-v2`), `ApprovalsPage`, `WorkforcePage`, and `KnowledgeBackupPage` expose plain-Vietnamese `Trước -> Sau` approval cards, skill health badges, full `SKILL.md` + `rieng-cong-ty.md` inspection, and 1-click rollback.

**Tech Stack:** Python 3.12+, SQLite WAL, FastAPI, React 19, TypeScript ~5.9, Tailwind CSS v4, `lucide-react`, `pytest`, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-03-skill-overlay-evolution-design.md`

## Global Constraints

- Base `.claude/skills/<slug>/SKILL.md` files managed by the Engine MUST remain byte-for-byte untouched when applying operational skill proposals; company refinements write strictly to `.claude/skills/<slug>/rieng-cong-ty.md` (`<= 2,500` UTF-8 bytes, `<= 3` workflow bullets, `<= 3` checklist items, `<= 2` PII-redacted Golden Examples).
- Zero writes to `.claude/skills/*/rieng-cong-ty.md` without an explicit owner approval verdict (`approve`) gated by Red-Lane `modify_rules_agents_skills` (`RED-SKILL-*` in `ops/DECISIONS.md`).
- `ai-office upgrade-company` (`workspace_upgrade.py`) MUST reject overwriting or deleting `.claude/skills/*/rieng-cong-ty.md` while continuing to upgrade untouched `.claude/skills/*/SKILL.md` cleanly.
- Every file written under `templates/` or a workspace (`rieng-cong-ty.md`, `wiki/so-bai-hoc.md`, `luu-tru/skills/*.md`) MUST be BOM-free UTF-8, `\n` (`LF`), and Unicode **NFC**, with zero `brain/` or `/all1-company:` tokens (`scripts/validate_templates.py` must pass `100%`).
- Zero Emoji characters anywhere in `pixel-office/webview-ui/src/portal-v2/**` or `src/vn/**` (`humanizeBusinessText.test.ts` Zero-Emoji Gate); use `lucide-react` icons only.

## Review Focus

- **Procedural source-check rule mistaken for a seasonal price fact:** Input like `"Luôn đối chiếu giá bán và phí freeship trên trang wiki/san-pham.md trước khi viết"` mentions `"giá"` and `"freeship"` without hardcoded numbers/dates and must be allowed as a valid procedural rule, whereas `"Giảm 30% còn 499k freeship đơn từ 2 hộp từ 01/12 đến 15/12"` must redirect to `wiki_fact_redirect` — pinned by `test_hygiene_gate_blocks_seasonal_prices_but_allows_procedural_wiki_check` in Task 1.
- **Dense Vietnamese multi-byte UTF-8 exceeding `2,500` bytes:** Because accented Vietnamese characters use 2–3 UTF-8 bytes (`"ệ"` = 3 bytes), `render_overlay_markdown` must enforce `len(md.encode("utf-8")) <= 2500` while trimming cleanly on Unicode character boundaries in NFC — pinned by `test_overlay_renderer_enforces_2500_utf8_byte_cap_on_dense_vietnamese_text` in Task 1.
- **False-positive `30 ngày chưa dùng` badge on newly initialized companies:** Starter skills with `last_used_at is None` must report `is_stale_30d: False` (`days_since_used: None`), flagging `is_stale_30d: True` only when `last_used_at` exists and is `>= 30` days old — pinned by `test_skills_api_marks_stale_30d_only_when_previously_used` in Task 3.
- **FastAPI route shadowing & path traversal on `/api/v4/skills/{slug}`:** Static `/api/v4/skills/proposals*` routes must be registered before `/api/v4/skills/{slug}`, and invalid traversal slugs (`../CLAUDE.md`, `a..b`, `proposals`) must return HTTP `400` — pinned by `test_skills_endpoints_prevent_route_shadowing_and_path_traversal` in Task 3.
- **Double-verdict race between `/api/decisions/verdict` (`RED-SKILL-*`) and `/api/v4/skills/proposals/{code}/verdict`:** Approving a skill proposal from either endpoint and then calling the other endpoint on the same proposal must return an idempotent success without duplicating bullets or incrementing `version_no` twice — pinned by `test_bidirectional_red_skill_decision_and_proposal_verdict_is_idempotent` in Task 3.

---

### Task 1: Core `skill_evolution.py` Store, 4-Way Hygiene Router, Bounded Overlay Renderer & Rollback Ledger

**Files:**
- Create: `src/ai_office/skill_evolution.py`
- Modify: `src/ai_office/office_ops.py:613-635` (call `ensure_skill_evolution_schema(self.conn)` in `_init_ops_schema`)
- Create: `tests/test_18_skill_overlay_evolution.py`

**Interfaces:**
- Consumes: `nfc`, `fold_vn` (`src/ai_office/text_vn.py`), `redact_secrets`, `scan_workspace_for_leaks` (`src/ai_office/security.py`), `enqueue_decision_request`, `apply_ceo_decision_to_blackboard` (`src/ai_office/decisions.py`)
- Produces (`src/ai_office/skill_evolution.py`):
  - `MAX_OVERLAY_BYTES = 2500`, `MAX_WORKFLOW_NOTES = 3`, `MAX_EXTRA_CHECKS = 3`, `MAX_GOLDEN_EXAMPLES = 2`
  - `ensure_skill_evolution_schema(conn: sqlite3.Connection) -> None` (creates `skill_overlay_proposals`, `skill_golden_examples`, `skill_mutation_ledger`, `skill_rejected_hashes` + idempotently adds `canary_target_level INTEGER` and `canary_remaining INTEGER NOT NULL DEFAULT 0` to `skill_trust_levels`)
  - `lint_skill_overlay_bullet(bullet_text: str) -> dict[str, Any]` (`{ok: bool, route: "overlay_ok" | "blocked_secret" | "wiki_fact_redirect", suggested_wiki_page: str | None, reason: str}`)
  - `render_overlay_markdown(skill_slug: str, *, workflow_notes: list[str], extra_checks: list[str], golden_examples: list[dict[str, Any]]) -> str`
  - `parse_overlay_markdown(markdown_text: str) -> dict[str, list[str]]` (`{"workflow_notes": [...], "extra_checks": [...]}`)
  - `classify_and_stage_skill_feedback(conn: sqlite3.Connection, office_root: Path, *, skill_slug: str, proposed_bullet: str, trigger_source: str, target_section: str = "extra_checks", axis_label: str = "Đúng đề", agent_slug: str = "", task_code: str = "", reason_evidence: str = "", is_memory_db: bool = False) -> dict[str, Any]`
  - `apply_skill_proposal_verdict(conn: sqlite3.Connection, office_root: Path, *, proposal_code: str, action: str, actor_name: str = "CEO", note: str = "", is_memory_db: bool = False, sync_blackboard: bool = True) -> dict[str, Any]`
  - `capture_golden_example(conn: sqlite3.Connection, office_root: Path, *, skill_slug: str, agent_slug: str, task_code: str, total_score: int, draft_output: str, is_memory_db: bool = False) -> dict[str, Any]`
  - `rollback_skill_overlay(conn: sqlite3.Connection, office_root: Path, *, skill_slug: str, actor_name: str = "CEO") -> dict[str, Any]`
  - `list_skill_proposals(conn: sqlite3.Connection, *, status: str | None = None) -> list[dict[str, Any]]`
  - `get_skill_detail(conn: sqlite3.Connection, office_root: Path, engine_root: Path, *, skill_slug: str) -> dict[str, Any]`

- [x] **Step 1: Write failing tests for Hygiene Gate, Confidence Gate, Rejected Buffer, `<= 2,500`-byte renderer, untouched `SKILL.md`, and 1-Click Rollback**

In `tests/test_18_skill_overlay_evolution.py`, write:
- `test_hygiene_gate_blocks_seasonal_prices_but_allows_procedural_wiki_check`:
  - Asserts `lint_skill_overlay_bullet("Giảm 30% còn 499k freeship đơn từ 2 hộp từ 01/12 đến 15/12")["route"] == "wiki_fact_redirect"` (`suggested_wiki_page == "wiki/san-pham.md"`).
  - Asserts `lint_skill_overlay_bullet("sk-ant-api03-1234567890abcdefghijklmnop")["route"] == "blocked_secret"`.
  - Asserts `lint_skill_overlay_bullet("Luôn đối chiếu giá bán và phí freeship trên trang wiki/san-pham.md trước khi viết")["route"] == "overlay_ok"`.
- `test_overlay_renderer_enforces_2500_utf8_byte_cap_on_dense_vietnamese_text`:
  - Passes 5 workflow notes, 5 extra checks, and 3 dense Vietnamese golden examples containing `"0912345678"` and `"khach@congty.vn"`.
  - Asserts `len(md.encode("utf-8")) <= 2500`, `"\r"` not in `md`, `md == unicodedata.normalize("NFC", md)`, max 3 bullets per section, max 2 golden examples, and phone/email redacted (`"091***78"`, `"k***@congty.vn"`).
- `test_proposal_lifecycle_preserves_base_skill_sha256_supports_rejected_buffer_and_rollback`:
  - Stages `repeated_peer_fix` once (`status == "staged"`), stages second time (`status == "pending"`, creates `RED-SKILL-...` in `ops/DECISIONS.md`).
  - Applies `approve`: verifies `.claude/skills/kich-ban-video-ngan/SKILL.md` SHA-256 is unchanged, `.claude/skills/kich-ban-video-ngan/rieng-cong-ty.md` exists (`<= 2500` bytes), `luu-tru/skills/` archive recorded on v2 update, `ops/tien-do-trien-khai.md` Step 10 marked `XONG`, and `rollback_skill_overlay` restores exact v1 content (and second rollback removes `rieng-cong-ty.md` cleanly).
  - Applies `reject` on another proposal: verifies `skill_rejected_hashes` suppresses future identical `repeated_peer_fix` signals (`route == "suppressed_rejected"`).

- [x] **Step 2: Run tests to verify failure**

Run: `.\.venv\Scripts\python.exe -m pytest tests/test_18_skill_overlay_evolution.py -v`
Expected: FAIL (`ModuleNotFoundError: No module named 'ai_office.skill_evolution'`)

- [x] **Step 3: Implement `src/ai_office/skill_evolution.py` and schema init hook in `src/ai_office/office_ops.py`**

Implement `skill_evolution.py` with:
- Seasonal fact regex detecting concrete currency/percentage/date-range promos (`\b\d[\d.,]*\s*(?:k|nghìn|ngàn|tr|triệu|đ|vnđ|vnd|%)\b`, `\b(?:mã\s+giảm|voucher|freeship\s+đơn\s+từ)\b`, `\b\d{1,2}/\d{1,2}(?:/\d{2,4})?\b`) unless no concrete number/date is present (so generic source-verification instructions pass cleanly).
- Atomic NFC + LF file writes (`_write_text_nfc`), PII masking for mobile phones (`0[35789]\d{8}` -> `09x***xx`) and emails (`([^@\s])[^@\s]*@([^\s]+)` -> `\1***@\2`) plus `redact_secrets`.
- Safe `PRAGMA table_info(skill_trust_levels)` check in `ensure_skill_evolution_schema` to add `canary_target_level` and `canary_remaining` idempotently.

- [x] **Step 4: Run tests to verify pass**

Run: `.\.venv\Scripts\python.exe -m pytest tests/test_18_skill_overlay_evolution.py -v`
Expected: PASS

- [x] **Step 5: Commit Task 1**

```powershell
git add src/ai_office/skill_evolution.py src/ai_office/office_ops.py tests/test_18_skill_overlay_evolution.py
git commit -m "feat(skill-evolution): add 2-tier rieng-cong-ty overlay store, hygiene linter, and rollback ledger"
```

---

### Task 2: Upgrade Protection, `coaching.py` ⇄ `wiki/so-bai-hoc.md` Sync, Canary Re-verification, `office_brief` Injection & Templates

**Files:**
- Modify: `src/ai_office/workspace_upgrade.py:90-98` (protect `.claude/skills/<slug>/rieng-cong-ty.md` in `_assert_not_protected`)
- Modify: `src/ai_office/company_backup.py:248-285` (report `overlay_skills` count in `build_workflow_retrospective`)
- Modify: `src/ai_office/coaching.py:203-235` (sync promoted lessons into 9-column table of `wiki/so-bai-hoc.md`)
- Modify: `src/ai_office/office_ops.py:2980-3260` (`submit_peer_review` canary countdown/reset + failure signal; `apply_ceo_approval_to_task` Golden Example capture + `gold_disagreement` proposal)
- Modify: `src/ai_office/memory_store.py:910-940` (inject `[4. Chuẩn riêng công ty theo Kỹ năng (rieng-cong-ty.md)]` into `build_startup_brief`)
- Modify: `templates/LUAT-CHUNG.md:120-128,221-227` (dual lock for `rieng-cong-ty.md` & upgrade preservation)
- Modify: `templates/skills/vong-doi-skill/SKILL.md:55-62,85-92` (write evolutions of starter skills to `rieng-cong-ty.md` instead of overwriting `SKILL.md`)
- Test: `tests/test_18_skill_overlay_evolution.py`

**Interfaces:**
- Consumes: `classify_and_stage_skill_feedback`, `capture_golden_example` (`src/ai_office/skill_evolution.py`)
- Produces:
  - `sync_lesson_to_wiki_so_bai_hoc(office_root: Path, *, lesson_date: str, error_summary: str, task_code: str, role_slug: str, impact: str, root_cause: str, fix_target: str, approved_date: str = "chưa có dữ liệu") -> Path | None` (`src/ai_office/skill_evolution.py`, called by `coaching.py` and `apply_skill_proposal_verdict`)
  - `collect_department_overlay_digest(conn: sqlite3.Connection, office_root: Path, *, department: str, max_chars: int = 900) -> str` (`src/ai_office/skill_evolution.py`, called by `OfficeMemoryStore.build_startup_brief`)

- [x] **Step 1: Write failing tests for `upgrade-company` preservation, 3-task Canary recovery & failure cancel, Gold Disagreement, `wiki/so-bai-hoc.md` sync, and `build_startup_brief` injection**

Append to `tests/test_18_skill_overlay_evolution.py`:
- `test_workspace_upgrade_updates_base_skill_md_while_preserving_rieng_cong_ty_overlay`:
  - Initializes a company workspace, applies a `rieng-cong-ty.md` overlay on a starter skill, updates the upstream Engine `templates/skills/<slug>/SKILL.md`, and runs `upgrade_company_workspace(..., apply=True)`.
  - Asserts `SKILL.md` upgrades cleanly (`upgraded`, zero `custom_modified` freeze!) while `rieng-cong-ty.md` remains `100%` intact, and `_assert_not_protected(".claude/skills/bai-dang-mang-xa-hoi/rieng-cong-ty.md")` raises `ValueError`.
- `test_gold_disagreement_golden_example_capture_and_three_task_canary_reverification`:
  - Sets `(content, bai-dang-mang-xa-hoi)` to `Lv.4`. Submits a task with peer review `9/10` (`awaiting_ceo` via Red-Lane or manual review), then calls `apply_ceo_approval_to_task(..., verdict="SỬA", note="Thiếu câu kêu gọi nhắn tin cuối bài")`: asserts a `pending` `gold_disagreement` proposal is immediately created.
  - Approves the proposal: asserts `(content, bai-dang-mang-xa-hoi)` moves to `Lv.3` with `canary_target_level == 4, canary_remaining == 3`.
  - Passes 3 consecutive peer-reviewed tasks (`9/10` + CEO approve): asserts `trust_level` automatically restores to `4` (`canary_remaining == 0`) AND `skill_golden_examples` captures the redacted `9/10` excerpt!
  - Also tests a second skill at `Lv.4` -> canary `3` -> fails 1 peer review (`6/10`): asserts `canary_remaining == 0`, `canary_target_level is None`, and `trust_level == 3`.
- `test_coaching_syncs_wiki_so_bai_hoc_and_startup_brief_injects_overlay`:
  - Calls `store.learn_from_feedback(..., force_promote=True)` and asserts `wiki/so-bai-hoc.md` contains a valid 9-column NFC row without `| chưa có dữ liệu |`.
  - Calls `store.build_startup_brief(department="content")` and asserts `[4. Chuẩn riêng công ty theo Kỹ năng (rieng-cong-ty.md)]` includes the active overlay bullet.

- [x] **Step 2: Run tests to verify failure**

Run: `.\.venv\Scripts\python.exe -m pytest tests/test_18_skill_overlay_evolution.py -v`
Expected: FAIL on the 3 new integration tests

- [x] **Step 3: Implement hooks across `workspace_upgrade.py`, `company_backup.py`, `coaching.py`, `office_ops.py`, `memory_store.py`, and update `templates/LUAT-CHUNG.md` + `templates/skills/vong-doi-skill/SKILL.md`**

Ensure `templates/LUAT-CHUNG.md` and `templates/skills/vong-doi-skill/SKILL.md` are written with `_write_text_nfc` (strict UTF-8 no BOM, `\n` LF, NFC, zero `brain/` or `/all1-company:`).

- [x] **Step 4: Run template validator and pytest suites to verify pass**

Run: `.\.venv\Scripts\python.exe scripts/validate_templates.py; .\.venv\Scripts\python.exe -m pytest tests/test_18_skill_overlay_evolution.py tests/test_12_templates_and_upgrade.py tests/test_03_coaching_copyqa_repurpose_and_sales.py -v`
Expected: `validate_templates.py` PASSED and all pytest cases PASS

- [x] **Step 5: Commit Task 2**

```powershell
git add src/ai_office/skill_evolution.py src/ai_office/workspace_upgrade.py src/ai_office/company_backup.py src/ai_office/coaching.py src/ai_office/office_ops.py src/ai_office/memory_store.py templates/LUAT-CHUNG.md templates/skills/vong-doi-skill/SKILL.md tests/test_18_skill_overlay_evolution.py
git commit -m "feat(ops): wire skill overlay upgrade guard, canary reverification, wiki lessons sync, and startup brief"
```

---

### Task 3: FastAPI `/api/v4/skills*` Endpoints, Health Stats Enrichment & Bidirectional `RED-SKILL-*` Verdict Sync

**Files:**
- Modify: `src/ai_office/webapp/server.py:392-435, 670-792, 1740-1752`
- Modify: `tests/test_18_skill_overlay_evolution.py`

**Interfaces:**
- Consumes: `list_skill_proposals`, `classify_and_stage_skill_feedback`, `apply_skill_proposal_verdict`, `get_skill_detail`, `rollback_skill_overlay` (`src/ai_office/skill_evolution.py`)
- Produces (HTTP JSON endpoints on `src/ai_office/webapp/server.py`):
  - `GET /api/v4/skills` -> `{ok, company_slug, total, customized_count, overlay_count, stale_30d_count, skills: [{slug, name, description, customized, has_overlay, base_modified, overlay_version, reviews_count, pass_rate_pct, avg_score, weakest_axis, golden_count, last_used_at, days_since_used, is_stale_30d, source}]}`
  - `GET /api/v4/skills/proposals` -> `{ok, pending_count, proposals: [...]}`
  - `POST /api/v4/skills/proposals` (body `{skill_slug, proposed_bullet, target_section?, axis_label?, reason_evidence?}`) -> `{ok, route, proposal?, suggested_wiki_page?, message}`
  - `POST /api/v4/skills/proposals/{proposal_code}/verdict` (body `{action: "approve" | "reject", actor_name?, note?}`) -> `{ok, status, proposal_code, skill_slug, version_no?, idempotent_noop?}`
  - `GET /api/v4/skills/{slug}` -> `{ok, slug, name, description, has_overlay, base_modified, overlay_version, skill_markdown, overlay_markdown, golden_examples, ledger_history, pending_proposals, stats}`
  - `POST /api/v4/skills/{slug}/rollback` (body `{actor_name?}`) -> `{ok, skill_slug, version_no, restored_has_overlay, overlay_markdown}`

- [x] **Step 1: Write failing API tests including stale-30d precision, route-shadowing/traversal guard, and bidirectional `RED-SKILL-*` idempotency**

Append to `tests/test_18_skill_overlay_evolution.py`:
- `test_skills_api_marks_stale_30d_only_when_previously_used`
- `test_skills_endpoints_prevent_route_shadowing_and_path_traversal`
- `test_bidirectional_red_skill_decision_and_proposal_verdict_is_idempotent`

- [x] **Step 2: Run tests to verify failure**

Run: `.\.venv\Scripts\python.exe -m pytest tests/test_18_skill_overlay_evolution.py -k "skills_api or skills_endpoints or bidirectional" -v`
Expected: FAIL (`404 Not Found` on new endpoints)

- [x] **Step 3: Implement enriched `_scan_workspace_skills`, `/api/v4/skills/proposals*`, `/api/v4/skills/{slug}`, `/rollback`, and `RED-SKILL-*` sync in `src/ai_office/webapp/server.py`**

Register `/api/v4/skills/proposals`, `/api/v4/skills/proposals` (`POST`), and `/api/v4/skills/proposals/{proposal_code}/verdict` strictly BEFORE `/api/v4/skills/{slug}`. Validate `slug` with `^[a-z0-9][a-z0-9_-]{0,63}$` and reject `"proposals"`. In `api_decision_verdict`, if `resolved_did.upper().startswith("RED-SKILL-")`, invoke `apply_skill_proposal_verdict(..., sync_blackboard=False)` for the linked proposal so both approval surfaces stay atomic and idempotent.

- [x] **Step 4: Run API tests and existing v2 skills suite to verify pass**

Run: `.\.venv\Scripts\python.exe -m pytest tests/test_18_skill_overlay_evolution.py tests/test_17_v2_workspaces_and_skills_api.py -v`
Expected: PASS

- [x] **Step 5: Commit Task 3**

```powershell
git add src/ai_office/webapp/server.py tests/test_18_skill_overlay_evolution.py
git commit -m "feat(api): add v4 skill proposals, full skill inspector, 1-click rollback, and health telemetry"
```

---

### Task 4: Portal v2 Non-Technical Owner UI (`ApprovalsPage`, `WorkforcePage`, `KnowledgeBackupPage`, `PortalV2App`)

**Files:**
- Modify: `pixel-office/webview-ui/src/portal-v2/api/portalApi.ts:30-120` (extend `SkillCatalogItem`, add `SkillOverlayProposalItem`, `SkillDetailPayload`, `fetchSkillProposalsApi`, `createSkillProposalApi`, `resolveSkillProposalApi`, `fetchSkillDetailApi`, `rollbackSkillOverlayApi`)
- Modify: `pixel-office/webview-ui/src/portal-v2/PortalV2App.tsx:70-260` (load `skillProposals` in `refreshAll`, add `selectedKnowledgePath` state + `onOpenSkillDoc(slug)` navigation callback on `PortalV2Context`)
- Modify: `pixel-office/webview-ui/src/portal-v2/features/approvals/ApprovalsPage.tsx` (add `Trước -> Sau` **Đề Xuất Tinh Chỉnh Kỹ Năng** section with `PaginationBar` `4/trang`, plus optional skill selector & seasonal-fact redirect banner in Guided Coaching)
- Modify: `pixel-office/webview-ui/src/portal-v2/features/workforce/WorkforcePage.tsx` (render `Chuẩn riêng công ty (vN)` / `Bản chuẩn gốc`, `Đạt X% · N phiếu`, `Ví dụ Vàng X/2`, `30 ngày chưa dùng` badges, filter chips, and `Xem & Tinh chỉnh` button)
- Modify: `pixel-office/webview-ui/src/portal-v2/features/knowledge-backup/KnowledgeBackupPage.tsx` (fetch `GET /api/v4/skills/{slug}` when viewing `.claude/skills/*/SKILL.md`, render 3 sub-tabs `Chuẩn riêng công ty`, `Quy trình chuẩn gốc (SKILL.md)`, `Lịch sử tinh chỉnh`, inline proposal form, and **Khôi phục bản trước** button)
- Create: `pixel-office/webview-ui/test/portalV2SkillEvolution.test.tsx`

**Interfaces:**
- Consumes: `/api/v4/skills`, `/api/v4/skills/proposals`, `/api/v4/skills/proposals/{code}/verdict`, `/api/v4/skills/{slug}`, `/api/v4/skills/{slug}/rollback`
- Produces:
  - `PortalV2Context.skillProposals: SkillOverlayProposalItem[]`
  - `PortalV2Context.selectedKnowledgePath: string | null`
  - `PortalV2Context.onOpenSkillDoc: (skillSlug: string) => void`

- [x] **Step 1: Write failing Vitest component tests for all 3 Portal v2 skill evolution flows**

Create `pixel-office/webview-ui/test/portalV2SkillEvolution.test.tsx` testing:
1. `ApprovalsPage` renders pending `SkillOverlayProposalItem` with humanized skill name, `Trước khi chỉnh` vs `Sau khi thêm chuẩn riêng` preview, and dispatches `POST /api/v4/skills/proposals/SKP-261203-001/verdict` with `{action: "approve"}` / `{action: "reject"}`; also surfaces friendly `wiki/san-pham.md` warning when Guided Coaching returns `route === "wiki_fact_redirect"`.
2. `WorkforcePage` (`Kho Vai Mở Rộng & Kỹ Năng` tab) renders `Chuẩn riêng công ty (v2)`, `Đạt 92% · 12 phiếu`, `Ví dụ Vàng 2/2`, filters by `Đã tối ưu riêng` / `Cần rà soát`, and invokes `ctx.onOpenSkillDoc("bai-dang-mang-xa-hoi")` on clicking `Xem & Tinh chỉnh`.
3. `KnowledgeBackupPage` fetches `GET /api/v4/skills/bai-dang-mang-xa-hoi` when `.claude/skills/bai-dang-mang-xa-hoi/SKILL.md` is selected, displays full `skill_markdown` and `overlay_markdown` tabs, submits a manual note proposal, and triggers `POST /api/v4/skills/bai-dang-mang-xa-hoi/rollback` when clicking `Khôi phục bản trước`.

- [x] **Step 2: Run Vitest to verify failure**

Run: `Set-Location d:\Viet\VanPhongAI\pixel-office\webview-ui; npx vitest run test/portalV2SkillEvolution.test.tsx`
Expected: FAIL (missing API helpers / UI elements)

- [x] **Step 3: Implement `portalApi.ts`, `PortalV2App.tsx`, `ApprovalsPage.tsx`, `WorkforcePage.tsx`, and `KnowledgeBackupPage.tsx`**

Follow `Portal v2` rules strictly: zero Emoji characters (`lucide-react` icons only), sorted imports (`simple-import-sort/imports`), semantic Tailwind tokens (no inline hex/rgba colors), and plain business Vietnamese copy.

- [x] **Step 4: Run Vitest + Zero-Emoji Gate + ESLint to verify pass**

Run: `Set-Location d:\Viet\VanPhongAI\pixel-office\webview-ui; npx vitest run test/portalV2SkillEvolution.test.tsx test/humanizeBusinessText.test.ts test/portalV2AppAndModules.test.tsx; npx eslint src/portal-v2 test/portalV2SkillEvolution.test.tsx`
Expected: All tests PASS and ESLint `0` errors / `0` warnings

- [x] **Step 5: Commit Task 4**

```powershell
git add pixel-office/webview-ui/src/portal-v2 pixel-office/webview-ui/test/portalV2SkillEvolution.test.tsx
git commit -m "feat(portal-v2): add non-tech skill proposal cards, health badges, full skill inspector, and 1-click rollback"
```

---

### Task 5: End-to-End Verification, Production Bundle Build & Live Retina 2x Visual Audit

**Files:**
- Test: `scripts/validate_templates.py`, `tests/test_18_skill_overlay_evolution.py`, `pixel-office/webview-ui/test/portalV2SkillEvolution.test.tsx`, `pixel-office/dist/webview/`

**Interfaces:**
- Consumes: Tasks 1–4 deliverables running on live `:8080` (Python Core) and `:3100` (`pixel-office` portal proxy)
- Produces: Verified production bundle and Retina 2x Desktop (`1520x920`) + Mobile (`390x844`) zero-overflow Playwright verification

- [x] **Step 1: Run full Python & Template verification suite**

Run: `.\.venv\Scripts\python.exe scripts/validate_templates.py; .\.venv\Scripts\python.exe -m pytest tests/test_03_coaching_copyqa_repurpose_and_sales.py tests/test_07_nine_staff_trust_sepay_and_ebook_ops.py tests/test_12_templates_and_upgrade.py tests/test_16_company_backup_and_hub_sync.py tests/test_17_v2_workspaces_and_skills_api.py tests/test_18_skill_overlay_evolution.py -v`
Expected: `100%` PASS

- [x] **Step 2: Build `pixel-office/webview-ui` production bundle (`tsc -b && vite build`)**

Run: `Set-Location d:\Viet\VanPhongAI\pixel-office\webview-ui; npm run build`
Expected: `0` TypeScript/Vite errors; `pixel-office/dist/webview/` updated

- [x] **Step 3: Restart `:8080` Python Core and verify live `:3100` Desktop & Mobile `390px` flows via Playwright**

Restart Python Core daemon (`:8080`) so new `/api/v4/skills*` routes are live, run a Playwright verification script exercising proposal creation -> `Trước -> Sau` card on `ApprovalsPage` -> `Duyệt áp dụng` -> `Chuẩn riêng công ty (v1)` badge on `WorkforcePage` -> full `SKILL.md` + `rieng-cong-ty.md` + `Khôi phục bản trước` on `KnowledgeBackupPage`, and assert `scrollWidth <= clientWidth` on both `1520px` desktop and `390px` mobile.
