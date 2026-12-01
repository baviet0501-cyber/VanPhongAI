"""Test Suite 13: Real Video Pipeline (`autovideo` + `san-xuat` + Remotion) & Windows VPS 24/7 Runtime."""

from __future__ import annotations

import importlib.util
import re
import unicodedata
from pathlib import Path

import yaml

REPO_ROOT = Path(__file__).resolve().parents[1]
TEMPLATES_ROOT = REPO_ROOT / "templates"

STALE_BRAIN_RE = re.compile(r"(?<![a-zA-Z0-9_-])brain/")
STALE_ALL1_CMD_RE = re.compile(r"/all1-company:[a-zA-Z0-9_-]+")
STALE_CAI_DAT_CMD_RE = re.compile(r"(?<![a-zA-Z0-9_./-])/cai-dat(?![a-zA-Z0-9_.-])")
BINARY_SUFFIXES: frozenset[str] = frozenset(
    {".mp3", ".wav", ".ogg", ".png", ".jpg", ".jpeg", ".webp", ".gif", ".mp4", ".mov", ".woff", ".woff2", ".ttf", ".otf", ".ico", ".pdf", ".glb"}
)


def _load_validate_template_tree():
    script_path = REPO_ROOT / "scripts" / "validate_templates.py"
    assert script_path.is_file(), f"Missing template validator script: {script_path}"
    spec = importlib.util.spec_from_file_location("validate_templates", script_path)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod.validate_template_tree


def test_autovideo_and_san_xuat_assets_vendored_cleanly() -> None:
    av = TEMPLATES_ROOT / "skills" / "autovideo"
    assert av.is_dir(), "templates/skills/autovideo/ must exist"

    # 1. Core top-level markdown docs & valid single-line YAML frontmatter description (<= 1,024 chars)
    for top_doc in (
        "SKILL.md",
        "CAI-DAT.md",
        "GIOI-THIEU.md",
        "HUONG-DAN-CHI-TIET.md",
        "HUONG-DAN-SU-DUNG.md",
    ):
        assert (av / top_doc).is_file(), f"Missing autovideo top-level doc: {top_doc}"

    skill_text = (av / "SKILL.md").read_text(encoding="utf-8")
    assert skill_text.startswith("---\n"), "autovideo/SKILL.md must start with YAML frontmatter"
    fm_raw = skill_text.split("---\n", 2)[1]
    fm = yaml.safe_load(fm_raw)
    assert fm["name"] == "autovideo"
    desc = fm["description"]
    assert isinstance(desc, str) and "\n" not in desc and "\r" not in desc and 0 < len(desc) <= 1_024
    assert "ai-office video" in skill_text
    assert "campaigns/" in skill_text
    assert "thanh-pham/" in skill_text
    assert "deploy/windows-vps/cai-dat.ps1" in skill_text
    assert "${CLAUDE_PLUGIN_ROOT}" not in skill_text

    # 2. Required directories and script inventory (21 Python scripts + README.md; mo_chrome.py strictly ABSENT)
    for sub in ("formats", "phong-cach", "references", "tools", "scripts", "remotion-kit", "thu-vien-sfx"):
        assert (av / sub).is_dir(), f"Missing autovideo subdirectory: {sub}/"

    for script_name in (
        "kiem_ban_giao.py",
        "tao_giong.py",
        "kiem_moi_truong.py",
        "kiem_prompt_anh.py",
        "README.md",
    ):
        assert (av / "scripts" / script_name).is_file(), f"Missing autovideo script: scripts/{script_name}"

    py_scripts = sorted((av / "scripts").glob("*.py"))
    assert len(py_scripts) == 21, f"Expected 21 Python scripts under autovideo/scripts/, found {len(py_scripts)}"
    assert not (av / "scripts" / "mo_chrome.py").exists(), "scripts/mo_chrome.py must remain strictly excluded"
    assert not any(p.name in ("__pycache__", "node_modules") for p in av.rglob("*")), (
        "Vendored autovideo tree must not contain __pycache__ or node_modules"
    )

    # 3. Format recipes, tool profiles, Remotion kit template, and exact 86 SFX .mp3 files
    format_recipes = [p for p in (av / "formats").glob("*.md") if p.name not in ("MUC-LUC.md", "_mau-cong-thuc-dang-video.md")]
    assert len(format_recipes) == 15, f"Expected 15 format recipes, found {len(format_recipes)}"
    tool_profiles = [p for p in (av / "tools").glob("*.md") if p.name != "_mau-ho-so-cong-cu.md"]
    assert len(tool_profiles) == 5, f"Expected 5 tool profiles, found {len(tool_profiles)}"

    assert (av / "remotion-kit" / "kit" / "package.json").is_file()
    sfx_mp3s = sorted((av / "thu-vien-sfx").rglob("*.mp3"))
    assert len(sfx_mp3s) == 86, f"Expected exactly 86 SFX .mp3 files under thu-vien-sfx/, found {len(sfx_mp3s)}"
    assert (av / "thu-vien-sfx" / "MUC-LUC.csv").is_file()

    # 4. Voiceover architecture: edge-tts default in tao_giong.py; ZeroTTS optional offline fallback in san-xuat
    tao_giong_text = (av / "scripts" / "tao_giong.py").read_text(encoding="utf-8")
    assert "edge-tts" in tao_giong_text and "edge_tts" in tao_giong_text
    assert 'GIONG_MAC_DINH = "vi-VN-HoaiMyNeural"' in tao_giong_text

    san_xuat_root = TEMPLATES_ROOT / "modules" / "san-xuat"
    danh_muc_text = (san_xuat_root / "DANH-MUC-SKILL.md").read_text(encoding="utf-8")
    assert not STALE_CAI_DAT_CMD_RE.search(danh_muc_text), "san-xuat/DANH-MUC-SKILL.md must replace /cai-dat"
    assert "deploy/windows-vps/cai-dat.ps1" in danh_muc_text
    assert "ai-office video check-env" in danh_muc_text

    for sk in ("doc-loi-tieng-viet", "chuan-bi-hinh", "dung-video-khung-doc"):
        sk_path = san_xuat_root / "skills" / sk / "SKILL.md"
        assert sk_path.is_file(), f"Missing san-xuat module skill: {sk_path}"

    doc_loi_text = (san_xuat_root / "skills" / "doc-loi-tieng-viet" / "SKILL.md").read_text(encoding="utf-8")
    assert "edge-tts" in doc_loi_text, "doc-loi-tieng-viet must reference edge-tts default via autovideo"
    assert "ZeroTTS" in doc_loi_text, "doc-loi-tieng-viet must retain ZeroTTS as optional offline fallback"
    assert "autovideo" in doc_loi_text

    chuan_bi_text = (san_xuat_root / "skills" / "chuan-bi-hinh" / "SKILL.md").read_text(encoding="utf-8")
    assert "ai-office video" in chuan_bi_text and "autovideo" in chuan_bi_text

    dung_video_text = (san_xuat_root / "skills" / "dung-video-khung-doc" / "SKILL.md").read_text(encoding="utf-8")
    assert "ai-office video qa-delivery" in dung_video_text and "remotion-kit" in dung_video_text

    # 5. Legal notices retain Mixkit and Remotion
    notices_text = (TEMPLATES_ROOT / "THIRD-PARTY-NOTICES.md").read_text(encoding="utf-8")
    assert "Mixkit" in notices_text
    assert "Remotion" in notices_text

    # 6. Full hygiene across vendored autovideo and san-xuat text assets
    for scope_dir in (av, san_xuat_root):
        for file_path in sorted(p for p in scope_dir.rglob("*") if p.is_file()):
            if file_path.suffix.lower() in BINARY_SUFFIXES:
                continue
            raw_bytes = file_path.read_bytes()
            assert not raw_bytes.startswith(b"\xef\xbb\xbf"), f"UTF-8 BOM found in {file_path}"
            text = raw_bytes.decode("utf-8")
            assert "\r" not in text, f"CRLF found in {file_path}"
            assert unicodedata.is_normalized("NFC", text), f"NFD Unicode found in {file_path}"
            assert STALE_BRAIN_RE.search(text) is None, f"Stale brain/ ref in {file_path}"
            assert STALE_ALL1_CMD_RE.search(text) is None, f"Stale /all1-company: prefix in {file_path}"
            assert STALE_CAI_DAT_CMD_RE.search(text) is None, f"Stale /cai-dat ref in {file_path}"

    # 7. Global template validator passes cleanly with autovideo added (41 core + 45 module skills)
    validate_template_tree = _load_validate_template_tree()
    report = validate_template_tree(TEMPLATES_ROOT)
    assert report["ok"] is True, f"validate_template_tree failed: {report}"
    assert report["core_skills_count"] == 41
    assert report["module_skills_count"] == 45
    assert report["stale_brain_refs"] == []
    assert report["stale_all1_cmds"] == []
    assert report["nfd_files"] == []
    assert report["crlf_files"] == []
    assert report["invalid_skill_descriptions"] == []
