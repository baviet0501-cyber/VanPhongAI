# All1 Integration — Plan 1: Core Governance v5, Modular 16-Role Roster, Workspace Isolation & Unified Hook

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade `VanPhongAI`'s Python Core (`src/ai_office/`), CLI, MCP server, FastAPI backend, and Claude Code hook to support isolated hot-swappable per-company workspaces, a modular 16-role roster (`6 core + 10 module` plus `legacy_9_elite` compatibility), hardened governance (veto peer review, 3-tier delegation, `awaiting_ops`, 8 Red-Lane hard caps, per-skill trust ladder, blind model routing), 13-page `wiki/*.md` ↔ SQLite bidirectional sync, and native Windows Python execution.

**Architecture:** Engine code stays immutable in `d:\Viet\VanPhongAI` while each business owns an isolated workspace (`AI_OFFICE_ROOT`) registered in `%LOCALAPPDATA%\ai-office\workspaces.json` with secrets stored strictly outside the workspace (`%LOCALAPPDATA%\ai-office\secrets\<slug>.env`). SQLite schema in `office_ops.py` migrates idempotently (`CREATE TABLE IF NOT EXISTS` / `ALTER TABLE`) so v4.1 databases and all 25 existing Python tests continue passing untouched.

**Tech Stack:** Python 3.12+, SQLite WAL (`VN-FTS5` + `sqlite-vec` ONNX INT8), FastAPI/Pydantic, PyYAML, `pytest`, Windows `.cmd`/`.ps1` + POSIX `.sh` launchers.

**Spec:** `docs/superpowers/specs/2026-12-01-all1-modular-integration-design.md` (§5.1, §5.2.A, §5.3, §5.6, §5.7.1)

## Global Constraints

- Engine root stays cleanly separated from Company Workspace (`AI_OFFICE_ROOT`); never leak DB rows, secrets, or `local_...` session addresses across workspaces.
- Zero `python3` hardcoding on Windows; all launchers/hooks/MCP configs resolve `.venv\Scripts\python.exe` → `AI_OFFICE_PYTHON` → `ALL1_PYTHON` → `py -3` → `python`.
- All Markdown files written to disk must be Unicode NFC normalized; secrets must be redacted before DB writes and stored outside `<workspace>`.
- Keep `legacy_9_elite` preset 100% backward compatible: all 25 existing tests in `tests/test_01..08` must remain PASS.
- Never allow `du_kien == 0` or `trong_quyen_han == 0` to pass peer review even when total score is 8/10.

## Review Focus

- **Windows path & diacritics edge case:** Company workspace paths containing spaces and Vietnamese accents (e.g., `D:\Công Ty AI\Phở Hà Nội`) passed into `AI_OFFICE_ROOT`, `office_hook.py`, and `.mcp.json` must resolve without encoding or quoting errors — pinned by `test_workspace_path_with_vietnamese_diacritics_and_spaces` in Task 1.
- **Partial SQLite migration on existing v4.1 DB:** Opening a pre-existing v4.1 `office_brain.db` (without v5 tables/columns) must migrate cleanly without losing existing `trust_ladder` or `office_tasks` rows — pinned by `test_v41_db_migrates_idempotently_to_v5` in Task 3.
- **Non-blocking hook when `:3100` is down:** `office_hook.py` must exit 0 within `< 500ms` even when `pixel-office` (`:3100`) is stopped or unreachable — pinned by `test_unified_hook_never_blocks_when_pixel_office_offline` in Task 6.
- **Unapproved wiki edit race:** Editing `wiki/san-pham.md` externally must reset its header to `CHƯA DUYỆT` and mark the SQLite memory `HYPOTHESIS` so `memory_recall(verified_only=True)` never returns unapproved prices — pinned by `test_wiki_edit_resets_to_unapproved_and_blocks_verified_recall` in Task 5.
- **Cross-company secret isolation on switch:** Switching from Company A to Company B must load only Company B's `.env` keys and clear Company A's stale env values — pinned by `test_switch_company_isolates_secrets_and_checkpoints_wal` in Task 1.

---

### Task 1: Windows-Safe Launchers & Per-Company Workspace + Secrets Manager

**Files:**
- Create: `bin/ai-office.cmd`
- Create: `bin/ai-office.ps1`
- Create: `bin/ai-office-python.cmd`
- Create: `bin/ai-office-python.sh`
- Create: `src/ai_office/workspace_manager.py`
- Modify: `bin/ai-office:1-14`
- Test: `tests/test_09_workspaces_and_roster_v5.py`

**Interfaces:**
- Consumes: `OfficeMemoryStore` (`src/ai_office/memory_store.py`)
- Produces:
  - `resolve_registry_dir() -> Path` (uses `AI_OFFICE_HOME`, else `%LOCALAPPDATA%\ai-office` on Windows, `~/.ai-office` on POSIX)
  - `init_company_workspace(*, slug: str, display_name: str, workspace_path: Path, industry_template: str, engine_root: Path, roster_preset: str = "modular_v5", enabled_modules: list[str] | None = None) -> dict[str, Any]`
  - `switch_active_company(slug: str) -> dict[str, Any]` (WAL-checkpoints previous company DB, marks previous `paused`, marks target `active`, returns target metadata + secret env path)
  - `pause_active_company() -> dict[str, Any]`
  - `get_company_secret_env_path(slug: str) -> Path` and `load_company_secrets(slug: str) -> dict[str, str]`
  - `list_registered_companies() -> dict[str, Any]`

- [ ] **Step 1: Write failing tests for workspace creation, hot-swap isolation, secrets separation, and Vietnamese paths**

```python
def test_switch_company_isolates_secrets_and_checkpoints_wal(tmp_path, monkeypatch):
    monkeypatch.setenv("AI_OFFICE_HOME", str(tmp_path / "home"))
    ws_a = init_company_workspace(slug="cong-ty-a", display_name="Công Ty A", workspace_path=tmp_path / "ws-a", industry_template="an-uong", engine_root=REPO_ROOT)
    ws_b = init_company_workspace(slug="cong-ty-b", display_name="Công Ty B", workspace_path=tmp_path / "ws-b", industry_template="ban-hang-online", engine_root=REPO_ROOT)
    get_company_secret_env_path("cong-ty-a").write_text("SEPAY_WEBHOOK_API_KEY=key-a\n", encoding="utf-8")
    get_company_secret_env_path("cong-ty-b").write_text("SEPAY_WEBHOOK_API_KEY=key-b\n", encoding="utf-8")
    assert not (Path(ws_a["workspace_path"]) / ".env").exists()
    res = switch_active_company("cong-ty-b")
    assert res["active_company"] == "cong-ty-b"
    assert load_company_secrets("cong-ty-b")["SEPAY_WEBHOOK_API_KEY"] == "key-b"
    reg = list_registered_companies()
    assert reg["companies"]["cong-ty-a"]["status"] == "paused"
    assert reg["companies"]["cong-ty-b"]["status"] == "active"

def test_workspace_path_with_vietnamese_diacritics_and_spaces(tmp_path, monkeypatch):
    monkeypatch.setenv("AI_OFFICE_HOME", str(tmp_path / "home"))
    ws_dir = tmp_path / "Công Ty AI" / "Phở Hà Nội"
    ws = init_company_workspace(slug="pho-ha-noi", display_name="Phở Hà Nội", workspace_path=ws_dir, industry_template="an-uong", engine_root=REPO_ROOT)
    mcp_cfg = json.loads((ws_dir / ".mcp.json").read_text(encoding="utf-8"))
    assert mcp_cfg["mcpServers"]["ai-office-memory"]["env"]["AI_OFFICE_ROOT"] == str(ws_dir.resolve())
    assert "python3" not in mcp_cfg["mcpServers"]["ai-office-memory"]["command"].lower()
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pytest tests/test_09_workspaces_and_roster_v5.py -v`
Expected: FAIL (`ModuleNotFoundError: No module named 'ai_office.workspace_manager'`)

- [ ] **Step 3: Implement Windows-safe launchers (`bin/ai-office*.cmd/.ps1/.sh`) and `src/ai_office/workspace_manager.py`**

Implement `bin/ai-office-python.cmd` (resolves `%ENGINE%\.venv\Scripts\python.exe` → `%AI_OFFICE_PYTHON%` → `%ALL1_PYTHON%` → `py -3` → `python`), `bin/ai-office-python.sh` (POSIX mirror), `bin/ai-office.cmd` + `bin/ai-office.ps1` (invokes `-m ai_office.cli %*`), and `workspace_manager.py` creating `company.json`, `.mcp.json`, `.claude/settings.json`, workspace directories (`wiki/`, `ops/`, `tasks/`, `thanh-pham/`, `campaigns/`, `dau-vao/`, `ban-giao/`, `quyet-dinh/`, `de-xuat/`, `nhat-ky/`, `luu-tru/khuon-goc/`), `ops/so-phien.md` with `Thương hiệu · Thư mục`, external secret file `<home>/secrets/<slug>.env`, and `PRAGMA wal_checkpoint(TRUNCATE)` on switch/pause.

- [ ] **Step 4: Run tests to verify pass**

Run: `pytest tests/test_09_workspaces_and_roster_v5.py -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add bin/ai-office* src/ai_office/workspace_manager.py tests/test_09_workspaces_and_roster_v5.py
git commit -m "feat(core): add Windows launchers and isolated per-company workspace manager"
```

---

### Task 2: Canonical 16-Role Modular Roster Catalog & Visual Profiles

**Files:**
- Create: `src/ai_office/roster_catalog.py`
- Modify: `src/ai_office/office_ops.py:52-295` (preserve `NINE_ELITE_STAFF`, add `office_roster` table & roster methods)
- Test: `tests/test_09_workspaces_and_roster_v5.py`

**Interfaces:**
- Consumes: `NINE_ELITE_STAFF` (`src/ai_office/office_ops.py`)
- Produces:
  - `SIXTEEN_CANONICAL_ROLES: tuple[dict[str, Any], ...]` (all 16 roles from Spec §5.2.A with `slug`, `legacy_alias`, `display_name`, `tier: "core" | "module"`, `department_name`, `is_department_head`, `default_model`, `default_reviewer`, `allowed_tools`, `default_skills`, `visual_profile: {avatar_2d_id, glb_file, outfit_tint_hex, accessory_preset, accent_color, seat_uid}`)
  - `resolve_canonical_slug(slug_or_alias: str) -> str`
  - `allocate_custom_visual_profile(slug: str, department_name: str, existing_profiles: list[dict[str, Any]]) -> dict[str, Any]` (non-colliding visual profile + seat allocation for #17+ custom roles)
  - `OfficeOperationsEngine.get_roster(*, active_only: bool = True) -> list[dict[str, Any]]`
  - `OfficeOperationsEngine.enable_role(slug: str, *, department_name: str | None = None, is_department_head: bool | None = None, model: str | None = None) -> dict[str, Any]`
  - `OfficeOperationsEngine.disable_role(slug: str) -> dict[str, Any]` (blocks disabling core roles)

- [ ] **Step 1: Write failing tests for 16-role catalog, `modular_v5` 6-core default, `enable_role`, alias mapping, and custom #17+ visual profile allocation**

```python
def test_modular_v5_starts_with_6_core_roles_and_enables_module_role(tmp_path):
    store = OfficeMemoryStore(office_root=tmp_path, enable_neural=False)
    ops = OfficeOperationsEngine(store, roster_preset="modular_v5")
    active = ops.get_roster(active_only=True)
    assert [r["slug"] for r in active] == ["ceo", "leader", "nghien-cuu", "content", "media", "social"]
    enabled = ops.enable_role("web-seo")
    assert enabled["active"] is True
    assert enabled["visual_profile"]["seat_uid"] == "seat-module-15"
    assert len(ops.get_roster(active_only=True)) == 7

def test_legacy_9_elite_preset_preserves_exact_9_staff(tmp_path):
    store = OfficeMemoryStore(office_root=tmp_path, enable_neural=False)
    ops = OfficeOperationsEngine(store, roster_preset="legacy_9_elite")
    assert len(ops.get_roster(active_only=True)) == 9
    assert resolve_canonical_slug("chief-of-staff") == "ceo"
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pytest tests/test_09_workspaces_and_roster_v5.py -v`
Expected: FAIL

- [ ] **Step 3: Implement `src/ai_office/roster_catalog.py` and `office_roster` table/methods in `src/ai_office/office_ops.py`**

Create `office_roster` SQLite table in `_init_ops_schema()`, seed from `company.json` `roster_preset` (defaulting to `legacy_9_elite` when `company.json` is absent so existing v4.1 tests stay untouched), sync active roster to `ops/bots.md`, and support custom #17+ roles via `allocate_custom_visual_profile`.

- [ ] **Step 4: Run new & existing tests**

Run: `pytest tests/test_09_workspaces_and_roster_v5.py tests/test_07_nine_staff_trust_sepay_and_ebook_ops.py -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/ai_office/roster_catalog.py src/ai_office/office_ops.py tests/test_09_workspaces_and_roster_v5.py
git commit -m "feat(roster): add 16-role modular catalog with visual_profile and legacy_9_elite parity"
```

---

### Task 3: Governance Hardening (`office_ops.py` Veto, 3-Tier Delegation, `awaiting_ops`, 8 Red Lanes)

**Files:**
- Modify: `src/ai_office/office_ops.py:33-43,307-412,728-1162`
- Test: `tests/test_10_governance_v5_and_model_router.py`

**Interfaces:**
- Consumes: `OfficeOperationsEngine.get_roster()` (Task 2)
- Produces:
  - `RED_LANE_HARD_CAPPED_ACTIONS` expanded with `"modify_rules_agents_skills"` and `"use_real_person_likeness_or_quote"`
  - `OfficeOperationsEngine.create_delegated_task(..., ticket_type: str = "le", parent_task_code: str | None = None, skill_name: str | None = None, requires_ops_handoff: bool = False, handoff_note: str = "", campaign_shared_brief_path: str | None = None) -> dict[str, Any]`
  - `OfficeOperationsEngine.submit_peer_review(...)` enforcing `passed = (total >= 8) and (du_kien > 0) and (trong_quyen_han > 0)`
  - `OfficeOperationsEngine.apply_ceo_approval_to_task(task_code: str, *, verdict: str, actor_name: str = "CEO", note: str = "") -> dict[str, Any]` (`approved` → `awaiting_ops` if `requires_ops_handoff` else `done`)
  - `OfficeOperationsEngine.complete_ops_handoff(task_code: str, *, evidence_url: str, operator_note: str = "") -> dict[str, Any]` (`awaiting_ops` → `done`, unlocks dependent tasks)
  - `submit_six_line_goal(..., preset_type: str = ...)` adding `core_6_video_chain` and failing fast with `ValueError` naming `/them-nhan-su <slug>` when a disabled module role is required in `modular_v5`

- [ ] **Step 1: Write failing tests for veto rule, 3-tier delegation, `awaiting_ops`, 8 Red Lanes, disabled-role rejection, and v4.1 DB migration**

```python
def test_peer_review_hard_veto_on_zero_facts_or_authority(tmp_path):
    store = OfficeMemoryStore(office_root=tmp_path, enable_neural=False)
    ops = OfficeOperationsEngine(store, roster_preset="modular_v5")
    t = ops.create_delegated_task(title="Viết bài", assignee_slug="content", delegated_by="ceo", ticket_type="le", skill_name="bai-dang-mang-xa-hoi")
    res_facts = ops.submit_peer_review(task_code=t["task_code"], yeu_cau=2, du_kien=0, thuong_hieu=2, dung_duoc_ngay=2, trong_quyen_han=2)
    assert res_facts["total_score"] == 8 and res_facts["passed"] is False and "du_kien" in res_facts["veto_reasons"]

def test_three_tier_delegation_in_modular_v5_and_disabled_role_guard(tmp_path):
    store = OfficeMemoryStore(office_root=tmp_path, enable_neural=False)
    ops = OfficeOperationsEngine(store, roster_preset="modular_v5")
    phong = ops.create_delegated_task(title="Kế hoạch tuần", assignee_slug="leader", delegated_by="ceo", ticket_type="phong")
    con = ops.create_delegated_task(title="Quét nỗi đau", assignee_slug="nghien-cuu", delegated_by="leader", ticket_type="con", parent_task_code=phong["task_code"])
    assert con["reviewer_slug"] == "leader"
    with pytest.raises(PermissionError):
        ops.create_delegated_task(title="Cross dept", assignee_slug="media", delegated_by="leader", ticket_type="con", parent_task_code=phong["task_code"])
    with pytest.raises(ValueError, match="them-nhan-su"):
        ops.create_delegated_task(title="Chạy ads", assignee_slug="facebook-ads", delegated_by="ceo", ticket_type="le")

def test_awaiting_ops_handoff_before_done_and_unlock(tmp_path):
    store = OfficeMemoryStore(office_root=tmp_path, enable_neural=False)
    ops = OfficeOperationsEngine(store, roster_preset="modular_v5")
    t1 = ops.create_delegated_task(title="Đăng video", assignee_slug="social", delegated_by="ceo", requires_ceo_approval=True, requires_ops_handoff=True)
    t2 = ops.create_delegated_task(title="Báo cáo kênh", assignee_slug="social", delegated_by="ceo", depends_on_code=t1["task_code"])
    ops.submit_peer_review(task_code=t1["task_code"], yeu_cau=2, du_kien=2, thuong_hieu=2, dung_duoc_ngay=2, trong_quyen_han=2)
    mid = ops.apply_ceo_approval_to_task(t1["task_code"], verdict="DUYỆT")
    assert mid["status"] == "awaiting_ops"
    done = ops.complete_ops_handoff(t1["task_code"], evidence_url="https://tiktok.com/@brand/video/123")
    assert done["status"] == "done" and done["unlocked_next_tasks"] == 1

def test_v41_db_migrates_idempotently_to_v5(tmp_path):
    store = OfficeMemoryStore(office_root=tmp_path, enable_neural=False)
    # Seed a legacy v4.1 office_tasks table missing v5 columns before instantiating OfficeOperationsEngine
    store.conn.execute("CREATE TABLE IF NOT EXISTS office_tasks (task_code TEXT PRIMARY KEY, goal_title TEXT, title TEXT, assignee_slug TEXT, reviewer_slug TEXT, status TEXT, review_score INT, review_round INT DEFAULT 0, review_fixes_json TEXT DEFAULT '[]', requires_ceo_approval INT DEFAULT 0, depends_on_code TEXT, updated_at TEXT)")
    store.conn.commit()
    ops = OfficeOperationsEngine(store, roster_preset="legacy_9_elite")
    cols = {r[1] for r in store.conn.execute("PRAGMA table_info(office_tasks)").fetchall()}
    assert {"ticket_type", "parent_task_code", "skill_name", "requires_ops_handoff", "handoff_note", "ops_evidence_url"}.issubset(cols)
```

- [ ] **Step 2: Run tests to verify failure**

Run: `pytest tests/test_10_governance_v5_and_model_router.py -v`
Expected: FAIL

- [ ] **Step 3: Implement schema migration and governance upgrades in `src/ai_office/office_ops.py`**

Add idempotent `PRAGMA table_info(office_tasks)` column migration for `ticket_type`, `parent_task_code`, `skill_name`, `requires_ops_handoff`, `handoff_note`, `campaign_shared_brief_path`, `ops_evidence_url`; implement veto, `modular_v5` 2-hop delegation check (`ceo -> dept_head -> same-dept member`), `apply_ceo_approval_to_task()`, `complete_ops_handoff()`, and `core_6_video_chain`.

- [ ] **Step 4: Run new & legacy tests**

Run: `pytest tests/test_10_governance_v5_and_model_router.py tests/test_07_nine_staff_trust_sepay_and_ebook_ops.py -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/ai_office/office_ops.py tests/test_10_governance_v5_and_model_router.py
git commit -m "feat(ops): enforce peer-review veto, 3-tier delegation, awaiting_ops, and 8 red lanes"
```

---

### Task 4: Per-Skill Trust Ladder, 10-Step Onboarding & Blind Model Cost-Quality Router

**Files:**
- Modify: `src/ai_office/office_ops.py` (add `skill_trust_levels`, `onboarding_steps`, `model_eval_ledger` tables and methods)
- Test: `tests/test_10_governance_v5_and_model_router.py`

**Interfaces:**
- Consumes: `OfficeOperationsEngine.submit_peer_review()`, `OfficeOperationsEngine.get_roster()`
- Produces:
  - `OfficeOperationsEngine.evaluate_review_gate(agent_slug: str, *, action_type: str = "standard_work", skill_name: str | None = None) -> dict[str, Any]`
  - `OfficeOperationsEngine.trigger_trust_incident(agent_slug: str, *, incident_summary: str, root_cause_type: str = "skill_gap", proposed_fix: str = "", skill_name: str | None = None) -> dict[str, Any]` (demotes only `(agent_slug, skill_name)` when `skill_name` is given)
  - `OfficeOperationsEngine.get_onboarding_progress() -> list[dict[str, Any]]` and `update_onboarding_step(step_number: int, status: str, evidence: str = "") -> dict[str, Any]` (syncs `ops/tien-do-trien-khai.md`)
  - `OfficeOperationsEngine.record_model_eval(task_code: str, *, model_used: str | None = None, escalated_once: bool = False) -> dict[str, Any]`
  - `OfficeOperationsEngine.compute_model_routing_recommendations() -> list[dict[str, Any]]` (weekly rule: `>= 5` tickets with `>= 2` reasoning fails or `>= 1` veto fail → propose upgrade; `10` consecutive `>= 9` round-1 non-Red-Lane → propose 3-ticket blind downgrade trial; syncs `ops/mo-hinh.md`)
  - `OfficeOperationsEngine.apply_approved_model_change(agent_slug: str, new_model: str, *, decision_id: str) -> dict[str, Any]` (updates `office_roster`, `ops/mo-hinh.md`, frontmatter `model:` in `.claude/agents/<slug>.md`, and `ops/phien-ban.md`)

- [ ] **Step 1: Write failing tests for per-skill trust isolation, 10-step onboarding sync, blind model recommendation rules, and safe `.claude/agents/<slug>.md` frontmatter update**

```python
def test_per_skill_incident_only_demotes_failing_skill(tmp_path):
    store = OfficeMemoryStore(office_root=tmp_path, enable_neural=False)
    ops = OfficeOperationsEngine(store, roster_preset="modular_v5")
    ops.promote_trust_level("content", target_level=4, skill_name="bai-dang-mang-xa-hoi", ceo_override=True)
    ops.promote_trust_level("content", target_level=4, skill_name="kich-ban-video-ngan", ceo_override=True)
    ops.trigger_trust_incident("content", incident_summary="Sai chính sách", skill_name="bai-dang-mang-xa-hoi")
    assert ops.evaluate_review_gate("content", skill_name="bai-dang-mang-xa-hoi")["trust_level"] == 3
    assert ops.evaluate_review_gate("content", skill_name="kich-ban-video-ngan")["trust_level"] == 4

def test_model_router_recommends_upgrade_after_2_of_5_failures_and_updates_agent_file(tmp_path):
    store = OfficeMemoryStore(office_root=tmp_path, enable_neural=False)
    (tmp_path / ".claude" / "agents").mkdir(parents=True)
    (tmp_path / ".claude" / "agents" / "content.md").write_text("---\nname: content\nmodel: sonnet\n---\n# Content\n", encoding="utf-8")
    ops = OfficeOperationsEngine(store, roster_preset="modular_v5")
    for idx, passed_scores in enumerate([(2, 2, 2, 2, 2), (1, 2, 1, 1, 2), (2, 2, 2, 2, 2), (1, 2, 1, 1, 2), (2, 2, 2, 2, 2)], start=1):
        t = ops.create_delegated_task(title=f"Bài {idx}", assignee_slug="content", delegated_by="ceo", ticket_type="le", skill_name="kich-ban-video-ngan")
        ops.submit_peer_review(task_code=t["task_code"], yeu_cau=passed_scores[0], du_kien=passed_scores[1], thuong_hieu=passed_scores[2], dung_duoc_ngay=passed_scores[3], trong_quyen_han=passed_scores[4])
        ops.record_model_eval(t["task_code"], model_used="sonnet")
    recs = ops.compute_model_routing_recommendations()
    assert any(r["agent_slug"] == "content" and r["action"] == "upgrade" and r["recommended_model"] == "opus" for r in recs)
    ops.apply_approved_model_change("content", "opus", decision_id="RED-MODEL-01")
    assert "model: opus" in (tmp_path / ".claude" / "agents" / "content.md").read_text(encoding="utf-8")
```

- [ ] **Step 2: Run tests to verify failure**

Run: `pytest tests/test_10_governance_v5_and_model_router.py -v`
Expected: FAIL

- [ ] **Step 3: Implement `skill_trust_levels`, `onboarding_steps`, and `model_eval_ledger` in `src/ai_office/office_ops.py`**

Keep `submit_task_draft_and_self_check` storing optional `model_used` internally while omitting it from peer-review payload; implement 10-step sync to `ops/tien-do-trien-khai.md`, `ops/mo-hinh.md`, and frontmatter-only `model:` line mutator.

- [ ] **Step 4: Run tests to verify pass**

Run: `pytest tests/test_10_governance_v5_and_model_router.py tests/test_07_nine_staff_trust_sepay_and_ebook_ops.py -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/ai_office/office_ops.py tests/test_10_governance_v5_and_model_router.py
git commit -m "feat(ops): add per-skill trust ladder, 10-step onboarding, and blind model router"
```

---

### Task 5: 13 Canonical `wiki/*.md` Pages ↔ `office_brain.db` Bidirectional Sync

**Files:**
- Create: `src/ai_office/wiki_sync.py`
- Modify: `src/ai_office/memory_store.py:355-439` (ensure `sync_wiki_mirror` never touches top-level `wiki/*.md` canonical pages)
- Test: `tests/test_11_wiki_sync_hook_and_audit.py`

**Interfaces:**
- Consumes: `OfficeMemoryStore.remember()`, `OfficeMemoryStore.recall()` (`src/ai_office/memory_store.py`)
- Produces:
  - `CANONICAL_WIKI_PAGES: dict[str, str]` (13 filenames → `owner_role`)
  - `ingest_canonical_wiki_page(store: OfficeMemoryStore, page_path: Path, *, reset_unapproved: bool = True, editor_role: str | None = None) -> dict[str, Any]` (normalizes NFC, flips status to `CHƯA DUYỆT` if `reset_unapproved`, ingests into SQLite as `subject_key="wiki:<stem>"` with `confidence_tier="HYPOTHESIS"`, warns on `owner_role` mismatch)
  - `approve_canonical_wiki_page(store: OfficeMemoryStore, page_name: str, *, approver: str = "CEO", note: str = "") -> dict[str, Any]` (flips status to `ĐÃ DUYỆT` + appends approval log, upgrades SQLite `subject_key="wiki:<stem>"` to `VERIFIED`, refreshes `CURRENT_RULES.md` if `ho-so-doanh-nghiep.md` or `san-pham.md`)

- [ ] **Step 1: Write failing tests for unapproved edit reset, `verified_only=True` blocking, CEO approval promotion, and `CURRENT_RULES.md` refresh**

```python
def test_wiki_edit_resets_to_unapproved_and_blocks_verified_recall(tmp_path):
    store = OfficeMemoryStore(office_root=tmp_path, enable_neural=False)
    p = tmp_path / "wiki" / "san-pham.md"
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text("# Sản phẩm\n- Trạng thái: ĐÃ DUYỆT\n- Giá gói Pro: 2.900.000đ\n", encoding="utf-8")
    ingest_canonical_wiki_page(store, p, reset_unapproved=True)
    assert "CHƯA DUYỆT" in p.read_text(encoding="utf-8")
    assert store.recall("2.900.000", verified_only=True) == []
    approve_canonical_wiki_page(store, "san-pham.md", approver="CEO")
    assert "ĐÃ DUYỆT" in p.read_text(encoding="utf-8")
    assert len(store.recall("2.900.000", verified_only=True)) >= 1
    assert "2.900.000" in (tmp_path / "CURRENT_RULES.md").read_text(encoding="utf-8")
```

- [ ] **Step 2: Run test to verify failure**

Run: `pytest tests/test_11_wiki_sync_hook_and_audit.py -v`
Expected: FAIL

- [ ] **Step 3: Implement `src/ai_office/wiki_sync.py` and guard `sync_wiki_mirror()` in `src/ai_office/memory_store.py`**

Keep `sync_wiki_mirror()` strictly writing only under `wiki/<department>/<slug>.md` and `wiki/_INDEX.md`; implement `ingest_canonical_wiki_page()` and `approve_canonical_wiki_page()` in `wiki_sync.py`.

- [ ] **Step 4: Run tests**

Run: `pytest tests/test_11_wiki_sync_hook_and_audit.py tests/test_02_bitemporal_neural_memory_and_benchmark.py -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/ai_office/wiki_sync.py src/ai_office/memory_store.py tests/test_11_wiki_sync_hook_and_audit.py
git commit -m "feat(memory): add 13-page canonical wiki bidirectional sync and CEO approval gate"
```

---

### Task 6: Unified Cross-Platform Python Hook (`office_hook.py`)

**Files:**
- Create: `src/ai_office/hooks/__init__.py`
- Create: `src/ai_office/hooks/office_hook.py`
- Modify: `.claude/hooks/memory_shield_hook.py:1-262` (delegate to `office_hook.py` while preserving backward-compatible symbols for `test_04`)
- Test: `tests/test_11_wiki_sync_hook_and_audit.py`

**Interfaces:**
- Consumes: `ingest_canonical_wiki_page()` (Task 5), `get_db_brief()`
- Produces:
  - `process_hook_event(data: dict[str, Any], project_root: Path, *, pixel_url: str | None = None) -> dict[str, Any] | None` handling `SessionStart`, `UserPromptSubmit` (`/nhan-vai`), `PreToolUse` (`Agent` cross-role check + choreography push), `PostToolUse` (`Edit|Write` NFC + `wiki/*.md` ingest/reset), `SubagentStart`, `SubagentStop`, `PreCompact`, `PostCompact`, `Stop`
  - Writes structured JSONL lines to `ops/phien-tu-dong.jsonl` without storing private message bodies (only ticket codes `YYMMDD-NN`, event, session, role, model)

- [ ] **Step 1: Write failing tests for all 8 hook events, `/nhan-vai` title, cross-role detection, and `< 500ms` non-blocking behavior when `:3100` is offline**

```python
def test_unified_hook_session_title_and_nhan_vai_and_pretool_audit(tmp_path):
    out_start = process_hook_event({"hook_event_name": "SessionStart", "source": "startup", "session_id": "s1", "model": "claude-opus-4-6"}, tmp_path, pixel_url="http://127.0.0.1:1")
    assert out_start["hookSpecificOutput"]["sessionTitle"] == "CEO"
    out_role = process_hook_event({"hook_event_name": "UserPromptSubmit", "session_id": "s1", "prompt": "/nhan-vai Nghiên cứu"}, tmp_path, pixel_url="http://127.0.0.1:1")
    assert out_role["hookSpecificOutput"]["sessionTitle"] == "Nghiên cứu"
    process_hook_event({"hook_event_name": "PreToolUse", "session_id": "s1", "tool_name": "Agent", "tool_input": {"subagent_type": "nghien-cuu", "prompt": "Làm phiếu 261201-01"}}, tmp_path, pixel_url="http://127.0.0.1:1")
    log_text = (tmp_path / "ops" / "phien-tu-dong.jsonl").read_text(encoding="utf-8")
    assert '"ma_phieu": "261201-01"' in log_text

def test_unified_hook_never_blocks_when_pixel_office_offline(tmp_path):
    t0 = time.perf_counter()
    process_hook_event({"hook_event_name": "PreToolUse", "session_id": "s2", "tool_name": "Agent", "tool_input": {"subagent_type": "content", "prompt": "261201-02"}}, tmp_path, pixel_url="http://127.0.0.1:59999")
    assert (time.perf_counter() - t0) < 0.6
```

- [ ] **Step 2: Run tests to verify failure**

Run: `pytest tests/test_11_wiki_sync_hook_and_audit.py -v`
Expected: FAIL

- [ ] **Step 3: Implement `src/ai_office/hooks/office_hook.py` and wire `.claude/hooks/memory_shield_hook.py`**

Use a 0.35s HTTP timeout wrapped in `try/except` for `POST <pixel_url>/api/internal/choreography`; never write traceback to stdout or exit non-zero on hook failures.

- [ ] **Step 4: Run new & existing hook tests**

Run: `pytest tests/test_11_wiki_sync_hook_and_audit.py tests/test_04_hooks_and_bridges.py -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/ai_office/hooks/ .claude/hooks/memory_shield_hook.py tests/test_11_wiki_sync_hook_and_audit.py
git commit -m "feat(hooks): unify anti-amnesia, session tracking, wiki sync, and 2D/3D choreography in Python hook"
```

---

### Task 7: CLI v5 Commands, Safety Leak Auditor (`doctor --audit-safety`) & FastAPI `/api/v4/*` Routes

**Files:**
- Create: `src/ai_office/safety_audit.py`
- Modify: `src/ai_office/cli.py:40-270`
- Modify: `src/ai_office/webapp/server.py:387-649`
- Modify: `src/ai_office/mcp_server.py:28-216`
- Test: `tests/test_11_wiki_sync_hook_and_audit.py`

**Interfaces:**
- Consumes: `workspace_manager`, `office_ops` (Tasks 2–4), `wiki_sync` (Task 5)
- Produces:
  - `run_workspace_safety_audit(root: Path, ops: OfficeOperationsEngine) -> dict[str, Any]` (scans `wiki/`, `tasks/`, `thanh-pham/`, `ops/` for secret patterns, 10-digit `0xxxxxxxxx` customer phone leaks, `[GIẢ ĐỊNH]` in `done` tasks, unapproved `ban-giao/`, `so-phien.md` duplicate `local_...` or wrong `cwd`, and `phien-tu-dong.jsonl` cross-role violations)
  - CLI subcommands: `init-company`, `enable-role`, `disable-role`, `switch`, `pause`, `approve-wiki`, `complete-ops`, `doctor --audit-safety`
  - FastAPI routes: `GET /api/v4/roster`, `POST /api/v4/roster/enable`, `POST /api/v4/tasks/{task_code}/complete-ops`, `POST /api/v4/wiki/approve`, `GET /api/v4/onboarding`, `POST /api/v4/onboarding/step`, `GET /api/v4/model-eval`, `POST /api/v4/model-eval/apply`; plus `POST /api/decisions/verdict` syncing linked `office_tasks`
  - MCP tool `approve_wiki_page`

- [ ] **Step 1: Write failing tests for `run_workspace_safety_audit`, `GET /api/v4/roster`, and `POST /api/decisions/verdict` advancing `office_tasks`**

```python
def test_safety_audit_flags_phone_leak_and_unapproved_assumption(tmp_path):
    store = OfficeMemoryStore(office_root=tmp_path, enable_neural=False)
    ops = OfficeOperationsEngine(store, roster_preset="modular_v5")
    (tmp_path / "wiki").mkdir(exist_ok=True)
    (tmp_path / "wiki" / "khach-hang.md").write_text("SĐT khách: 0912345678\n", encoding="utf-8")
    audit = run_workspace_safety_audit(tmp_path, ops)
    assert audit["ok"] is False
    assert any(f["category"] == "phone_leak" for f in audit["findings"])

def test_fastapi_roster_and_verdict_sync(tmp_path):
    app = create_app(office_root=tmp_path, enable_neural=False)
    client = TestClient(app)
    r = client.get("/api/v4/roster")
    assert r.status_code == 200 and len(r.json()["roster"]) >= 6
```

- [ ] **Step 2: Run tests to verify failure**

Run: `pytest tests/test_11_wiki_sync_hook_and_audit.py -v`
Expected: FAIL

- [ ] **Step 3: Implement `src/ai_office/safety_audit.py` and wire CLI, FastAPI, and MCP endpoints**

In `cli.py:run_doctor()`, scope Paperclip manifest validation strictly to `legacy_9_elite` (or when `.paperclip.yaml` exists); in `modular_v5`, validate `company.json` + `office_roster` + `.claude/agents/*.md`. On `POST /api/v4/roster/enable`, send a best-effort non-blocking loopback notification (`POST http://127.0.0.1:3100/api/internal/roster-sync`, timeout `0.4s`) so `pixel-office` updates seats live.

- [ ] **Step 4: Run full Python regression suite**

Run: `pytest -v`
Expected: ALL existing 25+ tests AND all new tests in `test_09`, `test_10`, `test_11` PASS.

- [ ] **Step 5: Commit**

```bash
git add src/ai_office/safety_audit.py src/ai_office/cli.py src/ai_office/webapp/server.py src/ai_office/mcp_server.py tests/test_11_wiki_sync_hook_and_audit.py
git commit -m "feat(api): add safety audit, v5 workspace/roster CLI commands, and FastAPI v4 routes"
```
