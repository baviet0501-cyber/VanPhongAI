"""Test Suite 12: Core Templates, 16 Role Profiles, 13 Wiki Templates, 6 Industry Models & Legal Notices."""

from __future__ import annotations

import importlib.util
import json
import logging
import re
import shutil
import unicodedata
from pathlib import Path

import pytest
import yaml

from ai_office.memory_store import OfficeMemoryStore
from ai_office.office_ops import OfficeOperationsEngine
from ai_office.roster_catalog import SIXTEEN_CANONICAL_ROLES
from ai_office.wiki_sync import (
    CANONICAL_WIKI_PAGES,
    STATUS_APPROVED,
    STATUS_UNAPPROVED,
    _extract_approval_status,
    approve_canonical_wiki_page,
    ingest_canonical_wiki_page,
)
from ai_office.workspace_manager import init_company_workspace

REPO_ROOT = Path(__file__).resolve().parents[1]
TEMPLATES_ROOT = REPO_ROOT / "templates"

STALE_BRAIN_RE = re.compile(r"(?<![a-zA-Z0-9_-])brain/")
STALE_ALL1_CMD_RE = re.compile(r"/all1-company:[a-zA-Z0-9_-]+")
VALID_MODELS = {"haiku", "sonnet", "opus"}

EXPECTED_INDUSTRY_MODELS = {
    "README.md",
    "an-uong.md",
    "b2b-dich-vu.md",
    "ban-hang-online.md",
    "dich-vu-dia-phuong.md",
    "giao-duc-chuyen-gia.md",
    "phan-mem-ung-dung.md",
}

EXPECTED_FORMS = {
    "ban-chung-muc-tieu.md",
    "bao-cao-ngay.md",
    "bao-cao-tuan.md",
    "de-xuat-skill.md",
    "goi-ban-giao.md",
    "ho-so-nhan-su.md",
    "khao-sat-thuong-hieu.md",
    "lich-6-thong-tin.md",
    "muc-tieu-6-dong.md",
    "phieu-viec.md",
    "quyet-dinh.md",
}


def _parse_frontmatter(path: Path) -> dict:
    raw = path.read_text(encoding="utf-8")
    assert raw.startswith("---\n"), f"{path} must start with YAML frontmatter '---\\n'"
    parts = raw.split("---\n", 2)
    assert len(parts) >= 3, f"{path} missing closing '---' YAML frontmatter delimiter"
    parsed = yaml.safe_load(parts[1])
    assert isinstance(parsed, dict), f"{path} frontmatter must parse to a mapping"
    return parsed


def test_core_templates_exist_and_match_canonical_catalog() -> None:
    # 1. Constitution naming rule: LUAT-CHUNG.md MUST exist, CLAUDE.md MUST NOT exist
    luat_chung = TEMPLATES_ROOT / "LUAT-CHUNG.md"
    assert luat_chung.is_file(), "templates/LUAT-CHUNG.md must exist"
    assert not (TEMPLATES_ROOT / "CLAUDE.md").exists(), "templates/CLAUDE.md must NEVER exist"

    luat_text = luat_chung.read_text(encoding="utf-8")
    for required_token in (
        "office_brief",
        "memory_recall",
        "memory_remember",
        "verify_vietnamese_copy",
        "approve_wiki_page",
        "office_brain.db",
        "ops/phien-tu-dong.jsonl",
        "RED_LANE_HARD_CAPPED_ACTIONS",
        "spend_money",
        "modify_rules_agents_skills",
        "use_real_person_likeness_or_quote",
        "skill_trust_levels",
        "secrets",
    ):
        assert required_token in luat_text, f"templates/LUAT-CHUNG.md must reference {required_token!r}"
    assert not STALE_ALL1_CMD_RE.search(luat_text), "templates/LUAT-CHUNG.md must rewrite /all1-company:<cmd> to /<cmd>"

    # 2. Legal notices & Apache-2.0 license
    notices_path = TEMPLATES_ROOT / "THIRD-PARTY-NOTICES.md"
    license_path = TEMPLATES_ROOT / "LICENSES" / "Apache-2.0.txt"
    assert notices_path.is_file() and notices_path.stat().st_size > 1000
    assert license_path.is_file() and "Apache License" in license_path.read_text(encoding="utf-8")

    # 3. All 16 canonical role profiles
    agents_dir = TEMPLATES_ROOT / "agents"
    assert agents_dir.is_dir(), "templates/agents/ directory must exist"
    expected_slugs = {role["slug"] for role in SIXTEEN_CANONICAL_ROLES}
    actual_agent_files = {p.stem for p in agents_dir.glob("*.md")}
    assert actual_agent_files == expected_slugs, (
        f"templates/agents mismatch: missing={expected_slugs - actual_agent_files}, "
        f"extra={actual_agent_files - expected_slugs}"
    )
    for role in SIXTEEN_CANONICAL_ROLES:
        slug = role["slug"]
        p = agents_dir / f"{slug}.md"
        assert p.is_file(), f"Missing agent profile {p}"
        assert p.stat().st_size <= 24_000, f"Agent profile {p.name} exceeds 24,000 bytes ({p.stat().st_size})"
        fm = _parse_frontmatter(p)
        assert fm.get("name") == slug, f"{p.name}: frontmatter name={fm.get('name')!r} != {slug!r}"
        assert isinstance(fm.get("description"), str) and fm["description"].strip(), f"{p.name}: missing description"
        assert fm.get("model") in VALID_MODELS, f"{p.name}: invalid model={fm.get('model')!r}"
        assert fm.get("model") == role["default_model"], (
            f"{p.name}: model={fm.get('model')!r} != canonical default_model={role['default_model']!r}"
        )
        assert "tools" in fm or "skills" in fm, f"{p.name}: frontmatter must declare tools or skills"

    # 4. All 13 canonical wiki templates
    wiki_dir = TEMPLATES_ROOT / "wiki"
    assert wiki_dir.is_dir(), "templates/wiki/ directory must exist"
    actual_wiki_files = {p.name for p in wiki_dir.glob("*.md")}
    assert actual_wiki_files == set(CANONICAL_WIKI_PAGES.keys()), (
        f"templates/wiki mismatch: missing={set(CANONICAL_WIKI_PAGES) - actual_wiki_files}, "
        f"extra={actual_wiki_files - set(CANONICAL_WIKI_PAGES)}"
    )
    for wiki_name, owner_role in CANONICAL_WIKI_PAGES.items():
        p = wiki_dir / wiki_name
        text = p.read_text(encoding="utf-8")
        assert "Trạng thái: CHƯA DUYỆT" in text, f"{wiki_name} must include 'Trạng thái: CHƯA DUYỆT'"
        assert _extract_approval_status(text) == STATUS_UNAPPROVED, (
            f"{wiki_name} status line must parse as CHƯA DUYỆT via wiki_sync._extract_approval_status"
        )
        assert f"`{owner_role}`" in text, f"{wiki_name} must declare its canonical owner_role `{owner_role}`"

    # 5. 6 Industry models + README.md (>= 7 files)
    industry_dir = TEMPLATES_ROOT / "mau-doanh-nghiep"
    assert industry_dir.is_dir(), "templates/mau-doanh-nghiep/ directory must exist"
    industry_files = {p.name for p in industry_dir.glob("*.md")}
    assert len(industry_files) >= 7
    assert EXPECTED_INDUSTRY_MODELS.issubset(industry_files), (
        f"Missing industry templates: {EXPECTED_INDUSTRY_MODELS - industry_files}"
    )

    # 6. All 11 operational forms
    forms_dir = TEMPLATES_ROOT / "forms"
    assert forms_dir.is_dir(), "templates/forms/ directory must exist"
    form_files = {p.name for p in forms_dir.glob("*.md")}
    assert len(form_files) >= 11
    assert EXPECTED_FORMS.issubset(form_files), f"Missing operational forms: {EXPECTED_FORMS - form_files}"

    # 7. External skill registry
    kho_skill = TEMPLATES_ROOT / "kho-skill-ngoai.md"
    assert kho_skill.is_file() and kho_skill.stat().st_size > 1000
    assert not STALE_ALL1_CMD_RE.search(kho_skill.read_text(encoding="utf-8"))

    # 8. Global hygiene across EVERY file under templates/: UTF-8 no BOM, LF, NFC, zero stale brain/ refs
    all_files = sorted(p for p in TEMPLATES_ROOT.rglob("*") if p.is_file())
    assert len(all_files) >= 51, f"Expected at least 51 template files, got {len(all_files)}"
    for file_path in all_files:
        raw_bytes = file_path.read_bytes()
        assert not raw_bytes.startswith(b"\xef\xbb\xbf"), f"UTF-8 BOM found in {file_path}"
        text = raw_bytes.decode("utf-8")
        assert "\r" not in text, f"CRLF line ending found in {file_path}"
        assert unicodedata.is_normalized("NFC", text), f"NFD (non-NFC) Unicode found in {file_path}"
        stale_match = STALE_BRAIN_RE.search(text)
        assert stale_match is None, f"Stale 'brain/' reference in {file_path}: {stale_match.group(0)!r}"
        if file_path.name != "THIRD-PARTY-NOTICES.md":
            cmd_match = STALE_ALL1_CMD_RE.search(text)
            assert cmd_match is None, f"Stale '/all1-company:' command in {file_path}: {cmd_match.group(0)!r}"


def test_ported_wiki_templates_roundtrip_with_wiki_sync(tmp_path: Path) -> None:
    wiki_dst = tmp_path / "wiki"
    wiki_dst.mkdir(parents=True, exist_ok=True)
    for wiki_name in CANONICAL_WIKI_PAGES:
        shutil.copy2(TEMPLATES_ROOT / "wiki" / wiki_name, wiki_dst / wiki_name)

    store = OfficeMemoryStore(office_root=tmp_path, enable_neural=False, sync_wiki=True)
    try:
        for wiki_name, owner_role in CANONICAL_WIKI_PAGES.items():
            page_path = wiki_dst / wiki_name
            ing = ingest_canonical_wiki_page(
                store,
                page_path,
                reset_unapproved=True,
                editor_role=owner_role,
            )
            assert ing["ok"] is True
            assert ing["owner_role"] == owner_role
            assert ing["owner_warning"] is None
            assert ing["approval_status"] == STATUS_UNAPPROVED
            assert ing["confidence_tier"] == "HYPOTHESIS"

            app = approve_canonical_wiki_page(store, wiki_name, approver="CEO", note="Duyệt mẫu khởi tạo")
            assert app["ok"] is True
            assert app["approval_status"] == STATUS_APPROVED
            assert app["confidence_tier"] == "VERIFIED"

            updated_text = page_path.read_text(encoding="utf-8")
            assert _extract_approval_status(updated_text) == STATUS_APPROVED
            assert updated_text.count("Trạng thái:") == 1, f"{wiki_name} should not duplicate status lines on approve"
            assert "CEO: ĐÃ DUYỆT (Duyệt mẫu khởi tạo)" in updated_text
    finally:
        store.close()


def _load_validate_template_tree():
    script_path = REPO_ROOT / "scripts" / "validate_templates.py"
    assert script_path.is_file(), f"Missing template validator script: {script_path}"
    spec = importlib.util.spec_from_file_location("validate_templates", script_path)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod.validate_template_tree


def test_no_stale_brain_paths_or_nfd_in_templates() -> None:
    validate_template_tree = _load_validate_template_tree()
    report = validate_template_tree(TEMPLATES_ROOT)
    assert report["ok"] is True, f"validate_template_tree failed: {report}"
    assert report["core_skills_count"] >= 40
    assert report["module_skills_count"] >= 45
    assert report["agents_count"] == 16
    assert report["wiki_count"] == 13
    assert report["stale_brain_refs"] == []
    assert report["nfd_files"] == []
    assert report["invalid_skill_descriptions"] == []
    assert report["oversized_agents"] == []

    # Vietnamese copywriting & content skills must reference verify_vietnamese_copy & memory_recall(verified_only=True)
    for skill_slug in (
        "bai-dang-mang-xa-hoi",
        "bien-tap-giong-that",
        "kich-ban-video-ngan",
        "goi-dang-da-kenh",
        "tai-che-noi-dung",
    ):
        skill_text = (TEMPLATES_ROOT / "skills" / skill_slug / "SKILL.md").read_text(encoding="utf-8")
        assert "verify_vietnamese_copy" in skill_text, f"{skill_slug} must reference verify_vietnamese_copy"
        assert "memory_recall(verified_only=True)" in skill_text, (
            f"{skill_slug} must reference memory_recall(verified_only=True)"
        )


def test_modular_workspace_copies_only_active_role_skills(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("AI_OFFICE_HOME", str(tmp_path / "home"))
    ws = init_company_workspace(
        slug="demo-fb",
        display_name="Demo F&B",
        workspace_path=tmp_path / "demo-fb",
        industry_template="an-uong",
        engine_root=REPO_ROOT,
    )
    wroot = Path(ws["workspace_path"])
    skills_dir = wroot / ".claude" / "skills"
    agents_dir = wroot / ".claude" / "agents"
    baseline_dir = wroot / "luu-tru" / "khuon-goc"

    # Constitution, baseline, wiki, forms, external skill catalog
    assert (wroot / "CLAUDE.md").is_file()
    assert (baseline_dir / "CLAUDE.md").is_file()
    assert (wroot / "ops" / "kho-skill-ngoai.md").is_file()
    assert (wroot / "wiki" / "ho-so-doanh-nghiep.md").is_file()
    assert (wroot / "forms" / "phieu-viec.md").is_file()

    # Core role agents & core skills present; inactive module roles & skills strictly absent
    for core_slug in ("ceo", "leader", "nghien-cuu", "content", "media", "social"):
        assert (agents_dir / f"{core_slug}.md").is_file()
        assert (baseline_dir / ".claude" / "agents" / f"{core_slug}.md").is_file()
    assert not (agents_dir / "facebook-ads.md").exists()
    assert not (agents_dir / "web-seo.md").exists()

    assert (skills_dir / "quet-noi-dau" / "SKILL.md").is_file()
    assert (baseline_dir / ".claude" / "skills" / "quet-noi-dau" / "SKILL.md").is_file()
    assert not (skills_dir / "ho-so-google-doanh-nghiep").exists()
    assert not (skills_dir / "ke-hoach-quang-cao-facebook").exists()

    # Enabling facebook-ads via OfficeOperationsEngine installs ONLY facebook-ads agent, skills, danh-muc & baseline
    store = OfficeMemoryStore(office_root=wroot, enable_neural=False, sync_wiki=False)
    try:
        ops = OfficeOperationsEngine(store)
        ops.enable_role("facebook-ads")
    finally:
        store.close()

    assert (agents_dir / "facebook-ads.md").is_file()
    assert (baseline_dir / ".claude" / "agents" / "facebook-ads.md").is_file()
    assert (skills_dir / "ke-hoach-quang-cao-facebook" / "SKILL.md").is_file()
    assert (baseline_dir / ".claude" / "skills" / "ke-hoach-quang-cao-facebook" / "SKILL.md").is_file()
    assert (wroot / "ops" / "danh-muc" / "facebook-ads.md").is_file()

    # web-seo remains strictly absent
    assert not (skills_dir / "ho-so-google-doanh-nghiep").exists()
    assert not (agents_dir / "web-seo.md").exists()


def test_sync_role_files_preserves_existing_customizations(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from ai_office.workspace_manager import sync_role_files_to_workspace

    monkeypatch.setenv("AI_OFFICE_HOME", str(tmp_path / "home"))
    ws = init_company_workspace(
        slug="custom-co",
        display_name="Custom Co",
        workspace_path=tmp_path / "custom-co",
        industry_template="b2b-dich-vu",
        engine_root=REPO_ROOT,
    )
    wroot = Path(ws["workspace_path"])

    claude_md = wroot / "CLAUDE.md"
    skill_md = wroot / ".claude" / "skills" / "bai-dang-mang-xa-hoi" / "SKILL.md"
    agent_md = wroot / ".claude" / "agents" / "content.md"

    claude_md.write_text(claude_md.read_text(encoding="utf-8") + "\n<!-- custom-claude -->\n", encoding="utf-8")
    skill_md.write_text(skill_md.read_text(encoding="utf-8") + "\n<!-- custom-skill -->\n", encoding="utf-8")
    agent_md.write_text(agent_md.read_text(encoding="utf-8") + "\n<!-- custom-agent -->\n", encoding="utf-8")

    sync_role_files_to_workspace(
        wroot,
        REPO_ROOT,
        ["ceo", "leader", "nghien-cuu", "content", "media", "social"],
    )

    assert "<!-- custom-claude -->" in claude_md.read_text(encoding="utf-8")
    assert "<!-- custom-skill -->" in skill_md.read_text(encoding="utf-8")
    assert "<!-- custom-agent -->" in agent_md.read_text(encoding="utf-8")

    # Graceful no-op when engine_root has no templates/ directory
    skipped = sync_role_files_to_workspace(tmp_path / "no-tpl-ws", tmp_path / "missing-engine", ["ceo"])
    assert skipped["ok"] is True
    assert skipped["skipped"] is True
    assert skipped["reason"] == "no_templates_dir"


def test_sync_and_init_reject_path_traversal_slugs(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from ai_office.workspace_manager import sync_role_files_to_workspace

    monkeypatch.setenv("AI_OFFICE_HOME", str(tmp_path / "home"))
    ws_dir = tmp_path / "ws-sec"
    ws_dir.mkdir(parents=True, exist_ok=True)

    for bad_slug in ("..", "../LUAT-CHUNG", "a/b", "a\\b", ""):
        with pytest.raises(ValueError, match="Invalid role slug"):
            sync_role_files_to_workspace(ws_dir, REPO_ROOT, [bad_slug])
        with pytest.raises(ValueError, match="Invalid module slug"):
            init_company_workspace(
                slug="safe-co",
                display_name="Safe Co",
                workspace_path=tmp_path / "safe-co",
                industry_template="an-uong",
                engine_root=REPO_ROOT,
                enabled_modules=[bad_slug],
            )

    assert not (ws_dir / "CLAUDE.md").exists()
    assert not (ws_dir.parent / "LUAT-CHUNG.md").exists()


def test_engine_root_self_pollution_guard_and_legacy_no_v5_sync(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from ai_office.workspace_manager import sync_role_files_to_workspace

    monkeypatch.setenv("AI_OFFICE_HOME", str(tmp_path / "home"))

    # 1. sync_role_files_to_workspace skips cleanly when ws_root == eng_root
    fake_engine = tmp_path / "fake-engine"
    shutil.copytree(TEMPLATES_ROOT, fake_engine / "templates")
    skipped = sync_role_files_to_workspace(fake_engine, fake_engine, ["ceo", "facebook-ads"])
    assert skipped["ok"] is True
    assert skipped["skipped"] is True
    assert skipped["reason"] == "workspace_is_engine_root"
    assert not (fake_engine / "luu-tru").exists()
    assert not (fake_engine / "CLAUDE.md").exists()

    # 2. enable_role() with company.json pointing engine_root to itself does NOT pollute fake_engine
    (fake_engine / "company.json").write_text(
        json.dumps({"slug": "eng", "roster_preset": "modular_v5", "engine_root": str(fake_engine)}),
        encoding="utf-8",
    )
    store_eng = OfficeMemoryStore(office_root=fake_engine, enable_neural=False, sync_wiki=False)
    try:
        ops_eng = OfficeOperationsEngine(store_eng)
        ops_eng.enable_role("facebook-ads")
    finally:
        store_eng.close()
    assert not (fake_engine / "luu-tru").exists()
    assert not (fake_engine / "ops" / "danh-muc").exists()
    assert not (fake_engine / ".claude" / "agents" / "facebook-ads.md").exists()

    # 3. legacy_9_elite workspace with .claude/ dir and NO company.json does NOT trigger v5 template sync
    legacy_ws = tmp_path / "legacy-ws"
    (legacy_ws / ".claude" / "agents").mkdir(parents=True, exist_ok=True)
    store_leg = OfficeMemoryStore(office_root=legacy_ws, enable_neural=False, sync_wiki=False)
    try:
        ops_leg = OfficeOperationsEngine(store_leg)
        assert ops_leg.roster_preset == "legacy_9_elite"
        ops_leg.enable_role("web-seo")
    finally:
        store_leg.close()
    assert not (legacy_ws / ".claude" / "agents" / "web-seo.md").exists()
    assert not (legacy_ws / "luu-tru" / "khuon-goc").exists()
    assert not (legacy_ws / "ops" / "kho-skill-ngoai.md").exists()


def test_no_baseline_fabrication_when_khuon_goc_missing_for_modified_files(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from ai_office.workspace_manager import sync_role_files_to_workspace

    monkeypatch.setenv("AI_OFFICE_HOME", str(tmp_path / "home"))
    ws = init_company_workspace(
        slug="diff-co",
        display_name="Diff Co",
        workspace_path=tmp_path / "diff-co",
        industry_template="an-uong",
        engine_root=REPO_ROOT,
    )
    wroot = Path(ws["workspace_path"])
    baseline_root = wroot / "luu-tru" / "khuon-goc"

    # Customize CLAUDE.md and one skill, leave another skill unmodified, then delete khuon-goc
    claude_md = wroot / "CLAUDE.md"
    claude_md.write_text("# Custom Constitution\n", encoding="utf-8")
    mod_skill = wroot / ".claude" / "skills" / "quet-noi-dau" / "SKILL.md"
    mod_skill.write_text("---\nname: quet-noi-dau\ndescription: Custom\n---\nEdited\n", encoding="utf-8")
    shutil.rmtree(baseline_root)

    # Re-sync and enable a brand new module role (facebook-ads)
    sync_role_files_to_workspace(wroot, REPO_ROOT, ["ceo", "facebook-ads"])

    # Modified existing files MUST NOT get a fabricated baseline
    assert not (baseline_root / "CLAUDE.md").exists()
    assert not (baseline_root / ".claude" / "skills" / "quet-noi-dau" / "SKILL.md").exists()
    # Unmodified existing file matching normalized template byte-for-byte CAN restore baseline
    assert (baseline_root / ".claude" / "agents" / "ceo.md").is_file()
    # Newly installed role files MUST get baselines
    assert (baseline_root / ".claude" / "agents" / "facebook-ads.md").is_file()
    assert (baseline_root / ".claude" / "skills" / "ke-hoach-quang-cao-facebook" / "SKILL.md").is_file()
    assert (baseline_root / "ops" / "danh-muc" / "facebook-ads.md").is_file()


def test_enable_disable_syncs_company_json_model_override_and_logs_warning(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    monkeypatch.setenv("AI_OFFICE_HOME", str(tmp_path / "home"))
    ws = init_company_workspace(
        slug="sync-co",
        display_name="Sync Co",
        workspace_path=tmp_path / "sync-co",
        industry_template="an-uong",
        engine_root=REPO_ROOT,
    )
    wroot = Path(ws["workspace_path"])

    store = OfficeMemoryStore(office_root=wroot, enable_neural=False, sync_wiki=False)
    try:
        ops = OfficeOperationsEngine(store)
        enabled = ops.enable_role("facebook-ads", model="sonnet")
        assert enabled["model"] == "sonnet"

        cfg = json.loads((wroot / "company.json").read_text(encoding="utf-8"))
        assert cfg["slug"] == "sync-co"
        assert cfg["enabled_modules"] == ["facebook-ads"]

        agent_fm = _parse_frontmatter(wroot / ".claude" / "agents" / "facebook-ads.md")
        assert agent_fm["model"] == "sonnet"

        # Enabling core role must not add core slug into enabled_modules
        ops.enable_role("ceo")
        cfg_core = json.loads((wroot / "company.json").read_text(encoding="utf-8"))
        assert cfg_core["enabled_modules"] == ["facebook-ads"]

        # Disabling module role removes it from company.json["enabled_modules"]
        ops.disable_role("facebook-ads")
        cfg_after = json.loads((wroot / "company.json").read_text(encoding="utf-8"))
        assert cfg_after["enabled_modules"] == []

        # Warning is logged (not silently swallowed) if template sync raises
        def _boom(*args, **kwargs):
            raise RuntimeError("simulated sync failure")

        monkeypatch.setattr("ai_office.workspace_manager.sync_role_files_to_workspace", _boom)
        with caplog.at_level(logging.WARNING, logger="ai_office.office_ops"):
            ops.enable_role("web-seo")
        assert any("Failed to sync role files for web-seo" in rec.message for rec in caplog.records)
    finally:
        store.close()


def test_legacy_workspace_does_not_receive_kho_skill_ngoai(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("AI_OFFICE_HOME", str(tmp_path / "home"))
    ws = init_company_workspace(
        slug="legacy-co",
        display_name="Legacy Co",
        workspace_path=tmp_path / "legacy-co",
        industry_template="an-uong",
        engine_root=REPO_ROOT,
        roster_preset="legacy_9_elite",
    )
    wroot = Path(ws["workspace_path"])
    assert not (wroot / "ops" / "kho-skill-ngoai.md").exists()
    assert not (wroot / "luu-tru" / "khuon-goc" / "ops" / "kho-skill-ngoai.md").exists()


def test_validate_template_tree_yaml_ast_and_negative_cases(tmp_path: Path) -> None:
    validate_template_tree = _load_validate_template_tree()

    def _fresh_templates(name: str) -> Path:
        dst = tmp_path / name / "templates"
        shutil.copytree(TEMPLATES_ROOT, dst)
        return dst

    # 1. Valid single-line description followed by indented YAML comment MUST pass
    tpl_comment = _fresh_templates("valid-comment")
    skill_path = tpl_comment / "skills" / "quet-noi-dau" / "SKILL.md"
    skill_path.write_text(
        "---\nname: quet-noi-dau\ndescription: Single line valid\n  # indented comment\n---\n\n# Body\n",
        encoding="utf-8",
        newline="\n",
    )
    assert validate_template_tree(tpl_comment)["ok"] is True

    # 2. Column-0 multiline quoted string MUST fail
    tpl_col0 = _fresh_templates("col0-multiline")
    (tpl_col0 / "skills" / "quet-noi-dau" / "SKILL.md").write_text(
        '---\nname: quet-noi-dau\ndescription: "Hello\nworld"\n---\n\n# Body\n',
        encoding="utf-8",
        newline="\n",
    )
    rep_col0 = validate_template_tree(tpl_col0)
    assert rep_col0["ok"] is False
    assert any(item["path"] == "skills/quet-noi-dau/SKILL.md" for item in rep_col0["invalid_skill_descriptions"])

    # 3. Duplicate description keys MUST fail
    tpl_dup = _fresh_templates("dup-desc")
    (tpl_dup / "skills" / "quet-noi-dau" / "SKILL.md").write_text(
        "---\nname: quet-noi-dau\ndescription: First\ndescription: Second\n---\n\n# Body\n",
        encoding="utf-8",
        newline="\n",
    )
    rep_dup = validate_template_tree(tpl_dup)
    assert rep_dup["ok"] is False
    assert any(item["reason"] == "duplicate_description_key" for item in rep_dup["invalid_skill_descriptions"])

    # 4. Block scalar > and | MUST fail
    for idx, marker in enumerate((">", "|")):
        tpl_block = _fresh_templates(f"block-{idx}")
        (tpl_block / "skills" / "quet-noi-dau" / "SKILL.md").write_text(
            f"---\nname: quet-noi-dau\ndescription: {marker}\n  Line one\n---\n\n# Body\n",
            encoding="utf-8",
            newline="\n",
        )
        rep_block = validate_template_tree(tpl_block)
        assert rep_block["ok"] is False
        assert rep_block["invalid_skill_descriptions"]

    # 5. Description > 1024 chars MUST fail
    tpl_long = _fresh_templates("too-long")
    (tpl_long / "skills" / "quet-noi-dau" / "SKILL.md").write_text(
        f"---\nname: quet-noi-dau\ndescription: {'a' * 1025}\n---\n\n# Body\n",
        encoding="utf-8",
        newline="\n",
    )
    rep_long = validate_template_tree(tpl_long)
    assert rep_long["ok"] is False
    assert rep_long["invalid_skill_descriptions"]

    # 6. Stale brain/, forbidden CLAUDE.md, oversized agent, NFD & BOM MUST fail
    tpl_misc = _fresh_templates("misc-errors")
    (tpl_misc / "CLAUDE.md").write_text("# Forbidden\n", encoding="utf-8", newline="\n")
    (tpl_misc / "wiki" / "ho-so-doanh-nghiep.md").write_text(
        (tpl_misc / "wiki" / "ho-so-doanh-nghiep.md").read_text(encoding="utf-8") + "\nbrain/wiki/x.md\n",
        encoding="utf-8",
        newline="\n",
    )
    (tpl_misc / "agents" / "ceo.md").write_bytes(b"a" * 24_001)
    (tpl_misc / "forms" / "phieu-viec.md").write_bytes(
        b"\xef\xbb\xbf" + unicodedata.normalize("NFD", "# Phiếu\n").encode("utf-8")
    )
    rep_misc = validate_template_tree(tpl_misc)
    assert rep_misc["ok"] is False
    assert rep_misc["forbidden_claude_md_exists"] is True
    assert "wiki/ho-so-doanh-nghiep.md" in rep_misc["stale_brain_refs"]
    assert "agents/ceo.md" in rep_misc["oversized_agents"]
    assert "forms/phieu-viec.md" in rep_misc["nfd_files"]
