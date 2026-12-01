# All1 Integration — Plan 2: Production Skill Library (`templates/`), Lifecycle Commands & 18 Department Skills Upgrade

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Port all 85+ 10-section production skills, 16 role definitions, 6 industry templates, external vetted skill registry, forms, and 6 lifecycle commands (`/khoi-tao`, `/them-nhan-su`, `/kiem-tra`, `/nang-cap`, `/dang-da-kenh-tu-dong`, `/xuat-tai-lieu`) from `tathanhan-ai/all1-company` (commit `22ebb7c`) into `VanPhongAI/templates/`, implement the 3-way diff upgrade engine (`workspace_upgrade.py`), and replace all 18 six-line stub files in `departments/*/SKILL-*.md` with complete production SOPs.

**Architecture:** All reusable templates live under `d:\Viet\VanPhongAI\templates\` (using `LUAT-CHUNG.md`, never `CLAUDE.md`, so opening the Engine repo never pollutes Claude Code with a brand's rules). Paths are normalized from `all1-company`'s `brain/` to `VanPhongAI`'s workspace layout (`wiki/`, `ops/`, `tasks/`, `thanh-pham/`, `ban-giao/`, `dau-vao/`, `luu-tru/`) and wired directly to `ai-office-memory` MCP tools (`memory_recall(verified_only=True)`, `verify_vietnamese_copy`).

**Tech Stack:** Markdown (Unicode NFC), Python 3.12+, `pytest`, `hashlib` SHA-256 3-way diffing.

**Spec:** `docs/superpowers/specs/2026-12-01-all1-modular-integration-design.md` (§5.4)

## Global Constraints

- Source pin: port from `tathanhan-ai/all1-company` commit `22ebb7c` (v0.12.0), preserving `THIRD-PARTY-NOTICES.md` and `LICENSES/Apache-2.0.txt`.
- Never name the template constitution `CLAUDE.md` inside `templates/` (must be `templates/LUAT-CHUNG.md`).
- Keep skill descriptions single-line, `<= 1,024` chars, role files `<= 24,000` bytes, and each role `3..7` skills (hard cap `<= 30`).
- `/nang-cap` must always backup to `luu-tru/truoc-nang-cap-<YYMMDD>/`, never overwrite customized files, and always preserve `model:` lines, `.memory/office_brain.db`, and `wiki/*.md`.
- Every file under `templates/` and `departments/` must be Unicode NFC normalized.

## Review Focus

- **Stale `brain/` or Notion-only references after port:** Any unadapted `brain/wiki/` path left inside ported skills will cause agents to fail reading `wiki/` — pinned by `test_no_stale_brain_paths_or_nfd_in_templates` in Task 2.
- **3-way diff preserving custom `model:` line even when agent template updates:** Upgrading an unedited agent profile must apply new instructions while preserving a company's customized `model:` frontmatter — pinned by `test_upgrade_preserves_custom_model_and_edited_skills` in Task 3.
- **Selective skill installation on `init_company_workspace` & `enable_role`:** A fresh 6-core `modular_v5` workspace must NOT receive module skills (e.g., `web-seo`, `facebook-ads`) until `enable_role` runs — pinned by `test_modular_workspace_copies_only_active_role_skills` in Task 2.
- **Template missing `khuon-goc` fallback:** Running `plan_company_upgrade` on a workspace missing `luu-tru/khuon-goc/` must classify modified files as `"unknown"` (never silently overwrite) — pinned by `test_upgrade_classifies_missing_baseline_as_unknown` in Task 3.
- **18 legacy department skills no longer 6-line stubs:** Every `departments/*/SKILL-*.md` must have `>= 40` lines and include required sections (`Đầu vào bắt buộc`, `Danh sách kiểm`, `Luật cứng`) — pinned by `test_all_18_department_skills_are_complete_sops` in Task 4.

---

### Task 1: Port Core Templates, 16 Role Profiles, 13 Wiki Templates, 6 Industry Models & Legal Notices

**Files:**
- Create: `templates/LUAT-CHUNG.md`
- Create: `templates/THIRD-PARTY-NOTICES.md`
- Create: `templates/LICENSES/Apache-2.0.txt`
- Create: `templates/agents/*.md` (16 role profiles)
- Create: `templates/wiki/*.md` (13 canonical wiki templates with `CHƯA DUYỆT` + `owner_role`)
- Create: `templates/mau-doanh-nghiep/*.md` (6 industry templates + `README.md`)
- Create: `templates/forms/*.md` (11 operational forms including `muc-tieu-6-dong.md`, `phieu-viec.md`, `ban-chung-muc-tieu.md`, `goi-ban-giao.md`)
- Create: `templates/kho-skill-ngoai.md`
- Test: `tests/test_12_templates_and_upgrade.py`

**Interfaces:**
- Consumes: `SIXTEEN_CANONICAL_ROLES` (`src/ai_office/roster_catalog.py`), `CANONICAL_WIKI_PAGES` (`src/ai_office/wiki_sync.py`)
- Produces: Complete template filesystem contract read by `init_company_workspace()` and `workspace_upgrade.py`

- [ ] **Step 1: Write failing validation test checking all 16 role templates, 13 wiki templates, 6 industry models, and `LUAT-CHUNG.md` rules**

```python
def test_core_templates_exist_and_match_canonical_catalog():
    troot = REPO_ROOT / "templates"
    assert (troot / "LUAT-CHUNG.md").exists() and not (troot / "CLAUDE.md").exists()
    for role in SIXTEEN_CANONICAL_ROLES:
        p = troot / "agents" / f"{role['slug']}.md"
        assert p.exists() and p.stat().st_size <= 24_000
    for wiki_name in CANONICAL_WIKI_PAGES:
        assert (troot / "wiki" / wiki_name).exists()
    assert len(list((troot / "mau-doanh-nghiep").glob("*.md"))) >= 7
```

- [ ] **Step 2: Run test to verify failure**

Run: `pytest tests/test_12_templates_and_upgrade.py::test_core_templates_exist_and_match_canonical_catalog -v`
Expected: FAIL

- [ ] **Step 3: Port and adapt core templates from `all1-company` (`22ebb7c`) into `templates/`**

Rewrite `brain/wiki/` → `wiki/`, `brain/tasks/` → `tasks/`, `brain/doi-ngu/` → `ops/`, `brain/thanh-pham/` → `thanh-pham/`, `brain/ban-giao/` → `ban-giao/`, `brain/dau-vao/` → `dau-vao/`, `brain/luu-tru/` → `luu-tru/`; integrate `office_brief`, `memory_recall(verified_only=True)`, `verify_vietnamese_copy`, and 8 Red Lanes into `LUAT-CHUNG.md`; normalize all files to Unicode NFC.

- [ ] **Step 4: Run test to verify pass**

Run: `pytest tests/test_12_templates_and_upgrade.py::test_core_templates_exist_and_match_canonical_catalog -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add templates/LUAT-CHUNG.md templates/THIRD-PARTY-NOTICES.md templates/LICENSES/ templates/agents/ templates/wiki/ templates/mau-doanh-nghiep/ templates/forms/ templates/kho-skill-ngoai.md tests/test_12_templates_and_upgrade.py
git commit -m "feat(templates): port 16 role profiles, 13 wiki templates, 6 industry profiles, and constitution"
```

---

### Task 2: Port 40 Core Skills & 45 Module Skills + Selective Workspace Copy

**Files:**
- Create: `templates/skills/<skill>/SKILL.md` (40 core & shared skills: CEO 14, trưởng phòng/nhận vai 2, leader 6, nghien-cuu 4, content 5, media 3, social 6)
- Create: `templates/modules/<vai>/skills/<skill>/SKILL.md` (45 module skills across 10 module roles; `san-xuat` skills completed/linked in Plan 4)
- Create: `scripts/validate_templates.py`
- Modify: `src/ai_office/workspace_manager.py` (copy active role agents + active role skills + snapshot `luu-tru/khuon-goc/` on `init_company_workspace` and `enable_role`)
- Test: `tests/test_12_templates_and_upgrade.py`

**Interfaces:**
- Consumes: `init_company_workspace()` (`src/ai_office/workspace_manager.py`), `SIXTEEN_CANONICAL_ROLES`
- Produces:
  - `validate_template_tree(templates_root: Path) -> dict[str, Any]` (`scripts/validate_templates.py`)
  - `sync_role_files_to_workspace(workspace_path: Path, engine_root: Path, active_slugs: list[str]) -> dict[str, Any]`

- [ ] **Step 1: Write failing tests for skill count, stale path detection, NFC cleanliness, and selective module skill installation**

```python
def test_no_stale_brain_paths_or_nfd_in_templates():
    report = validate_template_tree(REPO_ROOT / "templates")
    assert report["ok"] is True
    assert report["core_skills_count"] >= 40
    assert report["module_skills_count"] >= 45
    assert report["stale_brain_refs"] == []
    assert report["nfd_files"] == []

def test_modular_workspace_copies_only_active_role_skills(tmp_path, monkeypatch):
    monkeypatch.setenv("AI_OFFICE_HOME", str(tmp_path / "home"))
    ws = init_company_workspace(slug="demo-fb", display_name="Demo F&B", workspace_path=tmp_path / "demo-fb", industry_template="an-uong", engine_root=REPO_ROOT)
    skills_dir = Path(ws["workspace_path"]) / ".claude" / "skills"
    assert (skills_dir / "quet-noi-dau" / "SKILL.md").exists()
    assert not (skills_dir / "ho-so-google-doanh-nghiep").exists()
    assert not (skills_dir / "ke-hoach-quang-cao-facebook").exists()
```

- [ ] **Step 2: Run tests to verify failure**

Run: `pytest tests/test_12_templates_and_upgrade.py -v`
Expected: FAIL

- [ ] **Step 3: Port all 85 core + module skills into `templates/`, write `scripts/validate_templates.py`, and wire `sync_role_files_to_workspace()`**

Adapt all paths from `brain/` to `VanPhongAI` workspace layout, wire Vietnamese copywriting skills to call `verify_vietnamese_copy` and `memory_recall(verified_only=True)`, and enforce single-line description `<= 1,024` chars in `validate_templates.py`.

- [ ] **Step 4: Run tests to verify pass**

Run: `pytest tests/test_12_templates_and_upgrade.py -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add templates/skills/ templates/modules/ scripts/validate_templates.py src/ai_office/workspace_manager.py tests/test_12_templates_and_upgrade.py
git commit -m "feat(skills): port 85 core and module skills with selective per-role installation"
```

---

### Task 3: 6 Lifecycle Commands & 3-Way Diff Safe Upgrade Engine (`workspace_upgrade.py`)

**Files:**
- Create: `templates/lifecycle-skills/khoi-tao/SKILL.md`
- Create: `templates/lifecycle-skills/them-nhan-su/SKILL.md`
- Create: `templates/lifecycle-skills/kiem-tra/SKILL.md`
- Create: `templates/lifecycle-skills/nang-cap/SKILL.md`
- Create: `templates/lifecycle-skills/dang-da-kenh-tu-dong/` (`SKILL.md`, `references/*.md`, `scripts/nen-ban-dang.sh`)
- Create: `templates/lifecycle-skills/xuat-tai-lieu/SKILL.md`
- Create: `src/ai_office/workspace_upgrade.py`
- Modify: `src/ai_office/cli.py` (add `ai-office upgrade-company [--apply]`)
- Test: `tests/test_12_templates_and_upgrade.py`

**Interfaces:**
- Consumes: `templates/` (Tasks 1–2), `workspace_manager`
- Produces:
  - `plan_company_upgrade(workspace_path: Path, engine_root: Path) -> dict[str, Any]` (classifies each managed file into `new | identical | replaceable | custom_modified | unknown` via 3-way hash against `luu-tru/khuon-goc/`, ignoring `model:` frontmatter diff on `.claude/agents/*.md`)
  - `apply_company_upgrade(workspace_path: Path, engine_root: Path, *, approved_paths: list[str] | None = None) -> dict[str, Any]` (backs up `CLAUDE.md`, `.claude/`, `ops/` to `luu-tru/truoc-nang-cap-<YYMMDD>/`, updates only `new` and `replaceable`, preserves `model:` line, refreshes `luu-tru/khuon-goc/`, records version in `ops/phien-ban.md`)

- [ ] **Step 1: Write failing tests for 3-way diff upgrade preserving custom edits, preserving `model:`, creating backup, and handling missing baseline**

```python
def test_upgrade_preserves_custom_model_and_edited_skills(tmp_path, monkeypatch):
    monkeypatch.setenv("AI_OFFICE_HOME", str(tmp_path / "home"))
    ws = init_company_workspace(slug="up-co", display_name="Up Co", workspace_path=tmp_path / "up-co", industry_template="b2b-dich-vu", engine_root=REPO_ROOT)
    wroot = Path(ws["workspace_path"])
    # Simulate user editing 1 skill and changing model on content agent
    custom_skill = wroot / ".claude" / "skills" / "bai-dang-mang-xa-hoi" / "SKILL.md"
    custom_skill.write_text(custom_skill.read_text(encoding="utf-8") + "\n<!-- custom brand rule -->\n", encoding="utf-8")
    agent_file = wroot / ".claude" / "agents" / "content.md"
    agent_file.write_text(agent_file.read_text(encoding="utf-8").replace("model: sonnet", "model: opus"), encoding="utf-8")
    plan = plan_company_upgrade(wroot, REPO_ROOT)
    assert any(item["rel_path"].endswith("bai-dang-mang-xa-hoi/SKILL.md") and item["category"] == "custom_modified" for item in plan["items"])
    res = apply_company_upgrade(wroot, REPO_ROOT)
    assert "<!-- custom brand rule -->" in custom_skill.read_text(encoding="utf-8")
    assert "model: opus" in agent_file.read_text(encoding="utf-8")
    assert Path(res["backup_dir"]).exists()

def test_upgrade_classifies_missing_baseline_as_unknown(tmp_path, monkeypatch):
    monkeypatch.setenv("AI_OFFICE_HOME", str(tmp_path / "home"))
    ws = init_company_workspace(slug="nobase", display_name="No Base", workspace_path=tmp_path / "nobase", industry_template="an-uong", engine_root=REPO_ROOT)
    shutil.rmtree(Path(ws["workspace_path"]) / "luu-tru" / "khuon-goc")
    plan = plan_company_upgrade(Path(ws["workspace_path"]), REPO_ROOT)
    assert any(item["category"] == "unknown" for item in plan["items"])
```

- [ ] **Step 2: Run tests to verify failure**

Run: `pytest tests/test_12_templates_and_upgrade.py -v`
Expected: FAIL

- [ ] **Step 3: Port 6 lifecycle skills and implement `src/ai_office/workspace_upgrade.py` + CLI `upgrade-company`**

Normalize line endings (`\r\n` → `\n`) before hashing so Windows/Linux CRLF differences never cause false `custom_modified` classifications.

- [ ] **Step 4: Run tests to verify pass**

Run: `pytest tests/test_12_templates_and_upgrade.py -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add templates/lifecycle-skills/ src/ai_office/workspace_upgrade.py src/ai_office/cli.py tests/test_12_templates_and_upgrade.py
git commit -m "feat(lifecycle): add 6 lifecycle commands and 3-way diff safe workspace upgrade engine"
```

---

### Task 4: Upgrade All 18 `departments/*/SKILL-*.md` Stubs in `legacy_9_elite`

**Files:**
- Modify: all 18 `departments/*/SKILL-*.md` files (`ads`, `content`, `creative`, `executive`, `finance`, `offer`, `research`, `sales`, `tech`)
- Test: `tests/test_12_templates_and_upgrade.py`

**Interfaces:**
- Consumes: Ported 10-section skills in `templates/skills/` and `templates/modules/`
- Produces: Full 10-section Vietnamese production SOPs in `departments/*/SKILL-*.md`

- [ ] **Step 1: Write failing test asserting none of the 18 `departments/*/SKILL-*.md` files remain 6-line stubs**

```python
def test_all_18_department_skills_are_complete_sops():
    files = sorted((REPO_ROOT / "departments").rglob("SKILL-*.md"))
    assert len(files) == 18
    for f in files:
        text = f.read_text(encoding="utf-8")
        assert len(text.splitlines()) >= 40, f"{f} is still too short"
        assert "Đầu vào bắt buộc" in text and "Danh sách kiểm" in text and "Luật cứng" in text
```

- [ ] **Step 2: Run test to verify failure**

Run: `pytest tests/test_12_templates_and_upgrade.py::test_all_18_department_skills_are_complete_sops -v`
Expected: FAIL (all 18 are 6 lines)

- [ ] **Step 3: Upgrade all 18 `departments/*/SKILL-*.md` files to full 10-section SOPs**

Map each of the 18 files to its matching domain expertise (combining `VanPhongAI`'s VietQR/SePay, `verify_vietnamese_copy`, `VN-CHAMP-BANT`, and `office_brain.db` rules with `all1-company`'s 10-section format, 5-axis checklists, pass/fail examples, and excuse-vs-reality tables).

- [ ] **Step 4: Run full Python test suite**

Run: `pytest -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add departments/ tests/test_12_templates_and_upgrade.py
git commit -m "feat(departments): replace all 18 six-line skill stubs with complete 10-section SOPs"
```
