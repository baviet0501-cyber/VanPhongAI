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


# ---------------------------------------------------------------------------
# Task 2: Video Pipeline Python Wrapper, CLI (`ai-office video`) & MCP Tools
# ---------------------------------------------------------------------------


def test_resolve_video_python_priority_order(tmp_path: Path, monkeypatch) -> None:
    import os
    import sys

    from ai_office.video_pipeline import resolve_video_python

    fake_eng = tmp_path / "engine"
    venv_py = fake_eng / ".venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    venv_py.parent.mkdir(parents=True, exist_ok=True)
    venv_py.write_text("", encoding="utf-8")

    env_video_py = tmp_path / "custom_video_py.exe"
    env_video_py.write_text("", encoding="utf-8")
    env_all1_py = tmp_path / "custom_all1_py.exe"
    env_all1_py.write_text("", encoding="utf-8")

    # 1. AI_OFFICE_VIDEO_PYTHON wins over ALL1_PYTHON and .venv
    monkeypatch.setenv("AI_OFFICE_VIDEO_PYTHON", str(env_video_py))
    monkeypatch.setenv("ALL1_PYTHON", str(env_all1_py))
    assert Path(resolve_video_python(fake_eng)).resolve() == env_video_py.resolve()

    # 2. Missing AI_OFFICE_VIDEO_PYTHON falls through to ALL1_PYTHON
    monkeypatch.setenv("AI_OFFICE_VIDEO_PYTHON", str(tmp_path / "does_not_exist.exe"))
    assert Path(resolve_video_python(fake_eng)).resolve() == env_all1_py.resolve()

    # 3. Unset both env vars -> engine_root/.venv
    monkeypatch.delenv("AI_OFFICE_VIDEO_PYTHON", raising=False)
    monkeypatch.delenv("ALL1_PYTHON", raising=False)
    assert Path(resolve_video_python(fake_eng)).resolve() == venv_py.resolve()

    # 4. No .venv -> sys.executable fallback
    empty_eng = tmp_path / "empty_engine"
    empty_eng.mkdir()
    assert resolve_video_python(empty_eng) == sys.executable


def test_video_lint_prompt_handles_vietnamese_path_and_returns_json(tmp_path: Path) -> None:
    import pytest

    from ai_office.video_pipeline import video_lint_prompt

    p = tmp_path / "Dự Án Thử" / "C01.txt"
    p.parent.mkdir(parents=True)
    p.write_text(
        "Cinematic glossy commercial shot with studio lighting, 9:16 vertical.",
        encoding="utf-8",
    )

    res = video_lint_prompt(p, engine_root=REPO_ROOT)
    assert res["ok"] is True
    assert isinstance(res["exit_code"], int) and res["exit_code"] == 0
    assert bool(res["output"])
    assert "C01.txt" in res["prompt_file"]
    assert isinstance(res.get("report"), dict)
    assert res["report"].get("canh_bao") or res["report"].get("loi")

    # Strict mode passes --nghiem -> exit code 3 on warnings/errors
    res_strict = video_lint_prompt(p, max_chars=3700, strict=True, engine_root=REPO_ROOT)
    assert res_strict["ok"] is False
    assert res_strict["exit_code"] == 3

    with pytest.raises(FileNotFoundError):
        video_lint_prompt(tmp_path / "Dự Án Thử" / "khong_ton_tai.txt", engine_root=REPO_ROOT)

    # Running vendored scripts must never pollute templates/ with __pycache__
    assert not (REPO_ROOT / "templates" / "skills" / "autovideo" / "scripts" / "__pycache__").exists()


def test_init_remotion_copies_kit_without_mutating_template(tmp_path: Path) -> None:
    import pytest

    from ai_office.video_pipeline import init_remotion_project

    src_kit = (REPO_ROOT / "templates" / "skills" / "autovideo" / "remotion-kit" / "kit").resolve()
    orig_pkg = (src_kit / "package.json").read_bytes()

    ws = tmp_path / "Công Ty Thử"
    res = init_remotion_project(ws, "chien-dich-01", engine_root=REPO_ROOT)
    assert res["ok"] is True
    assert res["campaign_slug"] == "chien-dich-01"
    assert res["files_copied"] > 0

    dest = Path(res["remotion_dir"]).resolve()
    assert (dest / "package.json").is_file()
    assert dest != src_kit
    assert dest == (ws / "campaigns" / "chien-dich-01" / "remotion").resolve()

    # Mutating copied file MUST NEVER mutate the template kit
    (dest / "package.json").write_text('{"name": "mutated-copy"}\n', encoding="utf-8")
    assert (src_kit / "package.json").read_bytes() == orig_pkg

    # Refuses overwrite by default; succeeds when overwrite=True
    with pytest.raises(FileExistsError):
        init_remotion_project(ws, "chien-dich-01", engine_root=REPO_ROOT)

    res_ow = init_remotion_project(ws, "chien-dich-01", engine_root=REPO_ROOT, overwrite=True)
    assert res_ow["ok"] is True
    assert (dest / "package.json").read_bytes() == orig_pkg

    # Rejects traversal and invalid slugs
    for bad_slug in ("../escape", "..\\escape", "a/b", "_leading", "UPPER", "", "a" * 65):
        with pytest.raises(ValueError):
            init_remotion_project(ws, bad_slug, engine_root=REPO_ROOT)


def test_run_autovideo_script_blocks_path_traversal_and_private_helpers() -> None:
    import pytest

    from ai_office.video_pipeline import run_autovideo_script, video_check_env

    for bad_script in (
        "../cli.py",
        "..\\x.py",
        "_chung.py",
        "_tong_hop.py",
        "mo_chrome.py",
        "sub/kiem_moi_truong.py",
        "README.md",
        "",
    ):
        with pytest.raises(ValueError):
            run_autovideo_script(bad_script, engine_root=REPO_ROOT)

    with pytest.raises(FileNotFoundError):
        run_autovideo_script("khong_ton_tai.py", engine_root=REPO_ROOT)

    env_res = video_check_env(engine_root=REPO_ROOT)
    assert env_res["ok"] is True
    assert env_res["exit_code"] == 0
    assert "KIỂM TRA MÔI TRƯỜNG AUTOVIDEO" in env_res["output"]


def test_video_cli_and_mcp_tools_dispatch(tmp_path: Path, monkeypatch, capsys) -> None:
    import json

    from ai_office import cli
    from ai_office.mcp_server import MCP_TOOLS_V3, dispatch_tool
    from ai_office.memory_store import OfficeMemoryStore

    tool_names = [t["name"] for t in MCP_TOOLS_V3]
    for expected in ("video_check_env", "video_lint_prompt", "video_qa_delivery", "approve_wiki_page"):
        assert expected in tool_names

    ws = tmp_path / "Văn Phòng Video"
    prompt_file = ws / "prompts" / "C01.txt"
    prompt_file.parent.mkdir(parents=True, exist_ok=True)
    prompt_file.write_text(
        "Cinematic glossy commercial shot with studio lighting, 9:16 vertical.",
        encoding="utf-8",
    )

    store = OfficeMemoryStore(
        db_path=ws / ".memory" / "office_brain.db",
        office_root=ws,
        enable_neural=False,
    )
    try:
        mcp_env = dispatch_tool(store, "video_check_env", {})
        assert mcp_env["ok"] is True
        assert "KIỂM TRA MÔI TRƯỜNG AUTOVIDEO" in mcp_env["output"]

        mcp_lint = dispatch_tool(
            store,
            "video_lint_prompt",
            {"prompt_file": str(prompt_file), "max_chars": 3700, "strict": False},
        )
        assert mcp_lint["ok"] is True
        assert mcp_lint["exit_code"] == 0
        assert bool(mcp_lint["output"])

        # Relative prompt_file resolves against store.office_root
        mcp_lint_rel = dispatch_tool(store, "video_lint_prompt", {"prompt_file": "prompts/C01.txt"})
        assert mcp_lint_rel["ok"] is True

        # Missing files return structured dicts cleanly without crashing MCP dispatch
        mcp_lint_missing = dispatch_tool(
            store,
            "video_lint_prompt",
            {"prompt_file": str(ws / "prompts" / "missing.txt")},
        )
        assert mcp_lint_missing["ok"] is False
        assert mcp_lint_missing.get("error")

        mcp_qa_missing = dispatch_tool(
            store,
            "video_qa_delivery",
            {"mp4_path": str(ws / "giao" / "missing.mp4")},
        )
        assert mcp_qa_missing["ok"] is False
        assert mcp_qa_missing.get("error")
    finally:
        store.close()

    # CLI: global --workspace + --slug flag
    rc_init = cli.main(["--workspace", str(ws), "video", "init-remotion", "--slug", "chien-dich-cli"])
    assert rc_init == 0
    out_init = json.loads(capsys.readouterr().out)
    assert out_init["ok"] is True
    assert (Path(out_init["remotion_dir"]) / "package.json").is_file()

    # CLI: positional slug + subcommand --workspace
    rc_init_pos = cli.main(["video", "init-remotion", "chien-dich-pos", "--workspace", str(ws)])
    assert rc_init_pos == 0
    out_init_pos = json.loads(capsys.readouterr().out)
    assert out_init_pos["ok"] is True
    assert out_init_pos["campaign_slug"] == "chien-dich-pos"

    # CLI: lint-prompt
    rc_lint = cli.main(["video", "lint-prompt", str(prompt_file), "--max-chars", "3700"])
    assert rc_lint == 0
    out_lint = json.loads(capsys.readouterr().out)
    assert out_lint["ok"] is True
    assert out_lint["exit_code"] == 0

    # CLI: check-env
    rc_env = cli.main(["video", "check-env"])
    assert rc_env == 0
    out_env = json.loads(capsys.readouterr().out)
    assert out_env["ok"] is True

    # CLI: run with -- separator and traversal blocking
    rc_run = cli.main(["video", "run", "kiem_prompt_anh.py", "--", str(prompt_file), "--toi-da", "3700"])
    assert rc_run == 0
    out_run = json.loads(capsys.readouterr().out)
    assert out_run["ok"] is True

    rc_bad = cli.main(["video", "run", "../cli.py"])
    assert rc_bad == 1
    out_bad = json.loads(capsys.readouterr().out)
    assert out_bad["ok"] is False

    # CLI: qa-delivery on missing mp4 returns exit 1 with structured JSON
    rc_qa = cli.main(["video", "qa-delivery", str(ws / "giao" / "missing.mp4")])
    assert rc_qa == 1
    out_qa = json.loads(capsys.readouterr().out)
    assert out_qa["ok"] is False


def test_video_qa_delivery_flags_validation_and_corrupt_mp4_handling(tmp_path: Path, monkeypatch) -> None:
    import pytest

    from ai_office import video_pipeline
    from ai_office.video_pipeline import video_qa_delivery

    dummy_mp4 = tmp_path / "Dự Án Video" / "ban-cuoi.mp4"
    dummy_mp4.parent.mkdir(parents=True, exist_ok=True)
    dummy_mp4.write_bytes(b"not-a-real-mp4-header")

    # Rejects missing file and malformed resolution
    with pytest.raises(FileNotFoundError):
        video_qa_delivery(tmp_path / "missing.mp4", engine_root=REPO_ROOT)
    with pytest.raises(ValueError):
        video_qa_delivery(dummy_mp4, resolution="--bad-flag", engine_root=REPO_ROOT)

    # Verify exact kiem_ban_giao.py CLI flags passed through run_autovideo_script
    captured: dict[str, object] = {}

    def _fake_run(script_name: str, extra_args=None, *, cwd=None, engine_root=None, timeout_sec=120):
        captured["script_name"] = script_name
        captured["extra_args"] = list(extra_args or [])
        return {
            "ok": True,
            "exit_code": 0,
            "script": script_name,
            "python": "python",
            "stdout": "OK",
            "stderr": "",
            "output": "OK",
        }

    monkeypatch.setattr(video_pipeline, "run_autovideo_script", _fake_run)
    res_mock = video_qa_delivery(
        dummy_mp4,
        resolution="1080x1920",
        fps=30,
        check_correlation=True,
        strict=True,
        engine_root=REPO_ROOT,
    )
    assert res_mock["ok"] is True
    assert captured["script_name"] == "kiem_ban_giao.py"
    args = captured["extra_args"]
    assert str(dummy_mp4.resolve()) == args[0]
    assert "--kich-thuoc" in args and "1080x1920" in args
    assert "--fps" in args and "30" in args
    assert "--tuong-quan" in args
    assert "--nghiem" in args
    assert "-o" in args

    # Restore real runner and confirm real kiem_ban_giao.py fails cleanly on corrupt MP4 without encoding crash
    monkeypatch.undo()
    res_real = video_qa_delivery(dummy_mp4, resolution="1080x1920", fps=24, engine_root=REPO_ROOT)
    assert res_real["ok"] is False
    assert isinstance(res_real["exit_code"], int) and res_real["exit_code"] != 0
    assert bool(res_real["output"])


def test_resolve_video_python_preserves_pep405_venv_symlink(tmp_path: Path, monkeypatch) -> None:
    import os

    from ai_office import video_pipeline

    monkeypatch.delenv("AI_OFFICE_VIDEO_PYTHON", raising=False)
    monkeypatch.delenv("ALL1_PYTHON", raising=False)

    base_py = tmp_path / "base_python" / ("python.exe" if os.name == "nt" else "python")
    base_py.parent.mkdir(parents=True, exist_ok=True)
    base_py.write_text("", encoding="utf-8")

    fake_eng = tmp_path / "engine"
    venv_py = fake_eng / ".venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    venv_py.parent.mkdir(parents=True, exist_ok=True)

    symlink_created = False
    try:
        os.symlink(base_py, venv_py)
        symlink_created = True
    except (OSError, NotImplementedError):
        venv_py.write_text("", encoding="utf-8")

    orig_resolve = Path.resolve

    def _guard_resolve(self: Path, strict: bool = False) -> Path:
        if self.name == venv_py.name and ".venv" in self.parts:
            raise AssertionError(f"resolve() must not dereference venv executable symlink: {self}")
        return orig_resolve(self, strict=strict)

    monkeypatch.setattr(Path, "resolve", _guard_resolve)

    resolved_venv = video_pipeline.resolve_video_python(fake_eng)
    assert resolved_venv == os.path.abspath(str(venv_py))
    if symlink_created:
        assert resolved_venv != os.path.abspath(str(base_py))

    # Env override executable also preserves symlink path without .resolve()
    env_link = tmp_path / "env_venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    env_link.parent.mkdir(parents=True, exist_ok=True)
    try:
        os.symlink(base_py, env_link)
    except (OSError, NotImplementedError):
        env_link.write_text("", encoding="utf-8")

    monkeypatch.setenv("AI_OFFICE_VIDEO_PYTHON", str(env_link))
    resolved_env = video_pipeline.resolve_video_python(fake_eng)
    assert resolved_env == os.path.abspath(str(env_link))


def test_init_remotion_rejects_regular_file_and_symlinks(tmp_path: Path, monkeypatch) -> None:
    import os

    import pytest

    from ai_office import video_pipeline
    from ai_office.video_pipeline import init_remotion_project

    ws = tmp_path / "ws"
    dest = ws / "campaigns" / "file-target" / "remotion"
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text("not-a-directory", encoding="utf-8")

    # Regular file at dest -> FileExistsError when overwrite=False, ValueError when overwrite=True
    with pytest.raises(FileExistsError):
        init_remotion_project(ws, "file-target", engine_root=REPO_ROOT, overwrite=False)
    with pytest.raises(ValueError, match="not a directory"):
        init_remotion_project(ws, "file-target", engine_root=REPO_ROOT, overwrite=True)
    assert dest.is_file() and dest.read_text(encoding="utf-8") == "not-a-directory"

    # Reject symlink/junction on any of campaigns/, campaigns/<slug>/, campaigns/<slug>/remotion/
    for blocked_name in ("campaigns", "sym-slug", "remotion"):
        monkeypatch.setattr(
            video_pipeline,
            "_is_symlink_or_junction",
            lambda p, target=blocked_name: p.name == target,
        )
        with pytest.raises(ValueError, match="Symlink or junction"):
            init_remotion_project(ws, "sym-slug", engine_root=REPO_ROOT, overwrite=True)
    monkeypatch.undo()

    # Real symlink check when OS permits symlink creation
    real_target = tmp_path / "outside_dir"
    real_target.mkdir()
    sym_dest = ws / "campaigns" / "real-sym" / "remotion"
    sym_dest.parent.mkdir(parents=True, exist_ok=True)
    try:
        os.symlink(real_target, sym_dest, target_is_directory=True)
    except (OSError, NotImplementedError):
        return
    with pytest.raises(ValueError, match="Symlink or junction"):
        init_remotion_project(ws, "real-sym", engine_root=REPO_ROOT, overwrite=True)


def test_mcp_workspace_containment_and_numeric_validation(tmp_path: Path, monkeypatch) -> None:
    import pytest

    from ai_office import video_pipeline
    from ai_office.mcp_server import _resolve_mcp_path, dispatch_tool
    from ai_office.memory_store import OfficeMemoryStore

    ws = tmp_path / "workspace"
    ws.mkdir()
    outside_dir = tmp_path / "outside"
    outside_dir.mkdir()
    outside_prompt = outside_dir / "secret.txt"
    outside_prompt.write_text("secret", encoding="utf-8")
    outside_mp4 = outside_dir / "secret.mp4"
    outside_mp4.write_bytes(b"fake")

    inside_mp4 = ws / "giao" / "ok.mp4"
    inside_mp4.parent.mkdir(parents=True, exist_ok=True)
    inside_mp4.write_bytes(b"fake")

    store = OfficeMemoryStore(
        db_path=ws / ".memory" / "office_brain.db",
        office_root=ws,
        enable_neural=False,
    )
    try:
        with pytest.raises(ValueError, match="escapes active workspace root"):
            _resolve_mcp_path(store, "../../escape.txt")
        with pytest.raises(ValueError, match="escapes active workspace root"):
            _resolve_mcp_path(store, str(outside_prompt))

        for bad_prompt in ("../../escape.txt", str(outside_prompt)):
            res_lint = dispatch_tool(store, "video_lint_prompt", {"prompt_file": bad_prompt})
            assert res_lint["ok"] is False
            assert "escapes active workspace root" in res_lint["error"]

        for bad_mp4 in ("../../escape.mp4", str(outside_mp4)):
            res_qa = dispatch_tool(store, "video_qa_delivery", {"mp4_path": bad_mp4})
            assert res_qa["ok"] is False
            assert "escapes active workspace root" in res_qa["error"]

        # Invalid max_chars & fps rejected cleanly (including bools, <= 0, NaN/Inf)
        inside_prompt = ws / "prompts" / "ok.txt"
        inside_prompt.parent.mkdir(parents=True, exist_ok=True)
        inside_prompt.write_text("9:16 vertical shot", encoding="utf-8")

        for bad_max in (0, -10, True, False):
            with pytest.raises(ValueError):
                video_pipeline.video_lint_prompt(inside_prompt, max_chars=bad_max, engine_root=REPO_ROOT)
            bad_mcp_lint = dispatch_tool(
                store, "video_lint_prompt", {"prompt_file": "prompts/ok.txt", "max_chars": bad_max}
            )
            assert bad_mcp_lint["ok"] is False

        for bad_fps in (0, -24, float("nan"), float("inf"), True, False):
            with pytest.raises(ValueError):
                video_pipeline.video_qa_delivery(inside_mp4, fps=bad_fps, engine_root=REPO_ROOT)
            bad_mcp_qa = dispatch_tool(
                store, "video_qa_delivery", {"mp4_path": "giao/ok.mp4", "fps": bad_fps}
            )
            assert bad_mcp_qa["ok"] is False

        # String float fps like "29.97" works in MCP dispatch_tool
        monkeypatch.setattr(
            video_pipeline,
            "run_autovideo_script",
            lambda *a, **kw: {
                "ok": True,
                "exit_code": 0,
                "script": "kiem_ban_giao.py",
                "python": "python",
                "stdout": "OK",
                "stderr": "",
                "output": "OK",
            },
        )
        ok_fps_qa = dispatch_tool(store, "video_qa_delivery", {"mp4_path": "giao/ok.mp4", "fps": "29.97"})
        assert ok_fps_qa["ok"] is True
        assert ok_fps_qa["fps"] == 29.97
    finally:
        store.close()


def test_run_autovideo_script_timeout_whitespace_and_symlink_guard(tmp_path: Path, monkeypatch) -> None:
    import subprocess

    import pytest

    from ai_office import video_pipeline
    from ai_office.video_pipeline import run_autovideo_script

    def _raise_timeout(*args, **kwargs):
        raise subprocess.TimeoutExpired(
            cmd=["python", "kiem_moi_truong.py"],
            timeout=5,
            output=b"   \n  ",
            stderr=b"stderr trace",
        )

    monkeypatch.setattr(subprocess, "run", _raise_timeout)
    res_to = run_autovideo_script("kiem_moi_truong.py", engine_root=REPO_ROOT, timeout_sec=5)
    assert res_to["ok"] is False
    assert res_to["exit_code"] == 124
    assert "timed out after 5s" in res_to["stderr"]
    assert "stderr trace" in res_to["output"]
    assert "timed out after 5s" in res_to["output"]

    # Whitespace-only stdout with non-zero stderr surfaces stderr; both non-empty combines on failure
    class _FakeProc:
        def __init__(self, rc: int, out: str, err: str):
            self.returncode = rc
            self.stdout = out
            self.stderr = err

    monkeypatch.setattr(subprocess, "run", lambda *a, **kw: _FakeProc(1, "  \n ", "fatal error"))
    res_ws = run_autovideo_script("kiem_moi_truong.py", engine_root=REPO_ROOT)
    assert res_ws["ok"] is False
    assert res_ws["output"] == "fatal error"

    monkeypatch.setattr(subprocess, "run", lambda *a, **kw: _FakeProc(2, "partial stdout", "fatal stderr"))
    res_both = run_autovideo_script("kiem_moi_truong.py", engine_root=REPO_ROOT)
    assert res_both["ok"] is False
    assert res_both["output"] == "partial stdout\nfatal stderr"

    # Symlink guard in _validate_script_path
    monkeypatch.setattr(video_pipeline, "_is_symlink_or_junction", lambda p: True)
    with pytest.raises(ValueError, match="symlink or junction"):
        run_autovideo_script("kiem_moi_truong.py", engine_root=REPO_ROOT)


def test_video_cli_uses_video_pipeline_resolve_engine_root_and_explicit_cwd(tmp_path: Path, monkeypatch, capsys) -> None:
    import json

    from ai_office import cli, video_pipeline

    ws = tmp_path / "ws"
    ws.mkdir()

    seen_engine_calls: list[Path] = []
    seen_cwds: list[Path | str | None] = []

    def _spy_resolve_engine_root(ws_root=None, explicit_engine_root=None):
        seen_engine_calls.append(ws_root)
        return REPO_ROOT

    def _stub_run(script_name, extra_args=None, *, cwd=None, engine_root=None, timeout_sec=120):
        seen_cwds.append(cwd)
        return {
            "ok": True,
            "exit_code": 0,
            "script": script_name,
            "python": "python",
            "stdout": "OK",
            "stderr": "",
            "output": "OK",
        }

    monkeypatch.setattr(video_pipeline, "resolve_engine_root", _spy_resolve_engine_root)
    monkeypatch.setattr(cli, "run_autovideo_script", _stub_run)

    # Without --workspace: cwd is None
    rc_no_ws = cli.main(["video", "run", "kiem_moi_truong.py"])
    assert rc_no_ws == 0
    assert json.loads(capsys.readouterr().out)["ok"] is True
    assert seen_cwds[-1] is None
    assert len(seen_engine_calls) == 1

    # With --workspace: cwd is explicit ws Path and resolve_engine_root received ws.resolve()
    rc_with_ws = cli.main(["--workspace", str(ws), "video", "run", "kiem_moi_truong.py"])
    assert rc_with_ws == 0
    assert json.loads(capsys.readouterr().out)["ok"] is True
    assert Path(seen_cwds[-1]).resolve() == ws.resolve()
    assert seen_engine_calls[-1] == ws.resolve()



