"""Test Suite 12: Core Templates, 16 Role Profiles, 13 Wiki Templates, 6 Industry Models & Legal Notices."""

from __future__ import annotations

import re
import shutil
import unicodedata
from pathlib import Path

import yaml

from ai_office.memory_store import OfficeMemoryStore
from ai_office.roster_catalog import SIXTEEN_CANONICAL_ROLES
from ai_office.wiki_sync import (
    CANONICAL_WIKI_PAGES,
    STATUS_APPROVED,
    STATUS_UNAPPROVED,
    _extract_approval_status,
    approve_canonical_wiki_page,
    ingest_canonical_wiki_page,
)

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
