"""Test Suite 14: Private Commercial Claude Plugin (`vanphong-ai`), 1-Click Installer & `.zip` Release Packager."""

from __future__ import annotations

import ast
import hashlib
import json
import os
import shutil
import subprocess
import sys
import unicodedata
import zipfile
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]

EXPECTED_GLOBAL_SKILLS: frozenset[str] = frozenset(
    {
        "autovideo",
        "cai-dat",
        "dang-da-kenh-tu-dong",
        "khoi-tao",
        "kiem-tra",
        "nang-cap",
        "them-nhan-su",
        "van-phong",
        "xuat-tai-lieu",
    }
)


def _find_working_bash() -> str | None:
    """Locate a working bash executable on Windows (avoiding broken WSL stub) or POSIX."""
    candidates: list[str] = []
    if os.name == "nt":
        # Prefer Git Bash / MSYS2 bash over System32 WSL stub
        for env_key in ("PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA"):
            base = os.environ.get(env_key)
            if not base:
                continue
            for rel in (
                r"Git\bin\bash.exe",
                r"Git\usr\bin\bash.exe",
                r"hermes\git\bin\bash.exe",
                r"hermes\git\usr\bin\bash.exe",
            ):
                p = Path(base) / rel
                if p.is_file():
                    candidates.append(str(p))
        for path_dir in os.environ.get("PATH", "").split(os.pathsep):
            if not path_dir:
                continue
            cand = Path(path_dir) / "bash.exe"
            if cand.is_file():
                s = str(cand)
                if "system32" not in s.lower() and "windowsapps" not in s.lower():
                    candidates.append(s)
    found = shutil.which("bash")
    if found:
        candidates.append(found)

    seen: set[str] = set()
    for exe in candidates:
        norm = os.path.normcase(os.path.abspath(exe))
        if norm in seen:
            continue
        seen.add(norm)
        try:
            probe = subprocess.run(
                [exe, "-c", "true"],
                capture_output=True,
                text=True,
                timeout=10,
                check=False,
            )
            if probe.returncode == 0:
                return exe
        except OSError:
            continue
    return None


def _resolve_exposed_plugin_skills(repo_root: Path, skill_entries: list[str]) -> set[str]:
    exposed: set[str] = set()
    for entry in skill_entries:
        target = (repo_root / entry).resolve()
        assert target.is_dir(), f"Plugin skills entry does not exist on disk: {entry} -> {target}"
        if (target / "SKILL.md").is_file():
            exposed.add(target.name)
        else:
            child_skills = sorted(p.parent.name for p in target.glob("*/SKILL.md"))
            assert child_skills, f"Plugin skills container directory has no child SKILL.md: {entry}"
            exposed.update(child_skills)
    return exposed


def test_claude_plugin_manifests_valid_and_expose_only_9_global_skills() -> None:
    plugin_dir = REPO_ROOT / ".claude-plugin"
    mkt_path = plugin_dir / "marketplace.json"
    plg_path = plugin_dir / "plugin.json"

    for mf in (mkt_path, plg_path):
        assert mf.is_file(), f"Missing plugin manifest: {mf}"
        raw = mf.read_bytes()
        assert not raw.startswith(b"\xef\xbb\xbf"), f"UTF-8 BOM not allowed in {mf.name}"
        text = raw.decode("utf-8")
        assert "\r" not in text, f"CRLF not allowed in {mf.name}"
        assert unicodedata.is_normalized("NFC", text), f"NFD Unicode found in {mf.name}"

    mkt = json.loads(mkt_path.read_text(encoding="utf-8"))
    assert mkt["name"] == "vanphong-ai"
    assert mkt["owner"]["name"] == "VanPhongAI"
    assert isinstance(mkt["plugins"], list) and len(mkt["plugins"]) == 1
    entry = mkt["plugins"][0]
    assert entry["name"] == "vanphong-ai"
    assert entry["source"] == "./"
    assert entry["category"] == "productivity"
    assert isinstance(entry.get("description"), str) and len(entry["description"].strip()) >= 20
    assert isinstance(entry.get("tags"), list) and len(entry["tags"]) >= 3

    plg = json.loads(plg_path.read_text(encoding="utf-8"))
    assert plg["name"] == "vanphong-ai"
    assert plg["displayName"] == "VanPhongAI OS v5.0"
    assert plg["version"] == "5.0.0"
    assert isinstance(plg.get("description"), str) and len(plg["description"].strip()) >= 20
    assert isinstance(plg.get("keywords"), list) and len(plg["keywords"]) >= 3
    assert plg["skills"] == ["./templates/lifecycle-skills", "./templates/skills/autovideo"]

    exposed = _resolve_exposed_plugin_skills(REPO_ROOT, plg["skills"])
    assert exposed == EXPECTED_GLOBAL_SKILLS, (
        f"Expected exact 9 global plugin skills, got {sorted(exposed)}"
    )

    # Company-scoped 40 core skills (non-autovideo) and 45 module skills must NOT be exposed globally
    all_core_non_av = {
        p.parent.name
        for p in (REPO_ROOT / "templates" / "skills").glob("*/SKILL.md")
        if p.parent.name != "autovideo"
    }
    all_module_skills = {
        p.parent.name for p in (REPO_ROOT / "templates" / "modules").glob("*/skills/*/SKILL.md")
    }
    assert len(all_core_non_av) == 40
    assert len(all_module_skills) == 45
    # Only `xuat-tai-lieu` intentionally exists in both core & lifecycle; all other 39 core + 45 module stay scoped
    assert (all_core_non_av - {"xuat-tai-lieu"}).isdisjoint(exposed)
    assert all_module_skills.isdisjoint(exposed)

    # Verify lifecycle skills support ${CLAUDE_PLUGIN_ROOT}, pure-Markdown fallback, and commercial .zip upgrades
    khoi_tao = (REPO_ROOT / "templates" / "lifecycle-skills" / "khoi-tao" / "SKILL.md").read_text(encoding="utf-8")
    assert "${CLAUDE_PLUGIN_ROOT}" in khoi_tao
    assert "AI_OFFICE_ENGINE_ROOT" in khoi_tao
    assert "Đầy đủ" in khoi_tao
    assert "Nhẹ tức thì" in khoi_tao
    assert "/vanphong-ai:cai-dat" in khoi_tao

    cai_dat_skill = (REPO_ROOT / "templates" / "lifecycle-skills" / "cai-dat" / "SKILL.md").read_text(encoding="utf-8")
    assert "CAI-DAT-NHANH.cmd" in cai_dat_skill
    assert "-DangKyPlugin" in cai_dat_skill

    nang_cap_skill = (REPO_ROOT / "templates" / "lifecycle-skills" / "nang-cap" / "SKILL.md").read_text(encoding="utf-8")
    assert ".zip" in nang_cap_skill
    assert "CAI-DAT-NHANH.cmd" in nang_cap_skill


def test_cai_dat_scripts_syntax_and_fast_installer_wrapper(tmp_path: Path) -> None:
    cmd_wrapper = REPO_ROOT / "CAI-DAT-NHANH.cmd"
    assert cmd_wrapper.is_file(), "CAI-DAT-NHANH.cmd must exist at repo root"
    cmd_raw = cmd_wrapper.read_bytes()
    assert not cmd_raw.startswith(b"\xef\xbb\xbf"), "CAI-DAT-NHANH.cmd must not have UTF-8 BOM"
    assert b"\r\n" in cmd_raw, "CAI-DAT-NHANH.cmd must use CRLF per .gitattributes (*.cmd)"
    cmd_text = cmd_raw.decode("utf-8")
    assert "-Muc 0 -DangKyPlugin" in cmd_text
    assert "AI_OFFICE_NO_PAUSE" in cmd_text

    vps_dir = REPO_ROOT / "deploy" / "windows-vps"
    ps1_scripts = sorted(vps_dir.glob("*.ps1"))
    assert len(ps1_scripts) == 7, f"Expected 7 .ps1 files in deploy/windows-vps/, found {len(ps1_scripts)}"

    for script in ps1_scripts:
        raw = script.read_bytes()
        assert raw.startswith(b"\xef\xbb\xbf"), f"{script.name} must keep UTF-8 BOM for PowerShell 5.1"
        assert b"\r" not in raw, f"{script.name} must keep LF line endings"
        text = raw[3:].decode("utf-8")
        assert unicodedata.is_normalized("NFC", text), f"NFD Unicode found in {script.name}"

        if os.name == "nt":
            ps_cmd = (
                "$err = $null; "
                f"[System.Management.Automation.Language.Parser]::ParseFile('{str(script)}', [ref]$null, [ref]$err) | Out-Null; "
                "if ($err -and $err.Count -gt 0) { $err | ForEach-Object { $_.ToString() }; exit 1 }"
            )
            proc = subprocess.run(
                ["powershell", "-NoProfile", "-Command", ps_cmd],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=30,
                check=False,
            )
            assert proc.returncode == 0, f"PowerShell AST parse error in {script.name}:\n{proc.stdout}\n{proc.stderr}"

    cai_dat_ps1 = vps_dir / "cai-dat.ps1"
    ps1_text = cai_dat_ps1.read_text(encoding="utf-8-sig")
    for token in (
        "[switch]$DangKyPlugin",
        "Register-LocalClaudePlugin",
        "AI_OFFICE_ENGINE_ROOT",
        "install --omit=dev",
        "claude plugin marketplace add",
        "vanphong-ai@vanphong-ai",
    ):
        assert token in ps1_text, f"cai-dat.ps1 missing expected token: {token!r}"

    cai_dat_sh = vps_dir / "cai-dat.sh"
    sh_raw = cai_dat_sh.read_bytes()
    assert not sh_raw.startswith(b"\xef\xbb\xbf"), "cai-dat.sh must not have UTF-8 BOM"
    assert b"\r" not in sh_raw, "cai-dat.sh must keep LF line endings"
    sh_text = sh_raw.decode("utf-8")
    assert unicodedata.is_normalized("NFC", sh_text), "cai-dat.sh must be Unicode NFC"
    for token in (
        "dang-ky-plugin",
        "AI_OFFICE_DANG_KY_PLUGIN",
        "AI_OFFICE_ENGINE_ROOT",
        "install --omit=dev",
        "vanphong-ai@vanphong-ai",
    ):
        assert token in sh_text, f"cai-dat.sh missing expected token: {token!r}"

    bash_exe = _find_working_bash()
    assert bash_exe is not None, "Working bash executable is required to verify `bash -n deploy/windows-vps/cai-dat.sh`"
    sh_check = subprocess.run(
        [bash_exe, "-n", str(cai_dat_sh)],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=30,
        check=False,
    )
    assert sh_check.returncode == 0, f"bash -n cai-dat.sh failed:\n{sh_check.stdout}\n{sh_check.stderr}"

    # Verify cai-dat.ps1 -Muc kiem and CAI-DAT-NHANH.cmd -Muc kiem remain 100% read-only on Windows
    if os.name == "nt":
        clean_cwd = tmp_path / "clean_cwd"
        clean_cwd.mkdir()
        ro_home = tmp_path / "ro_home"
        env = dict(os.environ)
        env["AI_OFFICE_HOME"] = str(ro_home)
        env["AI_OFFICE_NO_PAUSE"] = "1"

        proc_ps1 = subprocess.run(
            [
                "powershell",
                "-NoProfile",
                "-ExecutionPolicy",
                "Bypass",
                "-File",
                str(cai_dat_ps1),
                "-Muc",
                "kiem",
            ],
            cwd=str(clean_cwd),
            env=env,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=60,
            check=False,
        )
        assert proc_ps1.returncode == 0, f"cai-dat.ps1 -Muc kiem failed:\n{proc_ps1.stdout}\n{proc_ps1.stderr}"
        assert list(clean_cwd.iterdir()) == []
        assert not ro_home.exists()

        proc_cmd = subprocess.run(
            ["cmd", "/c", str(cmd_wrapper), "-Muc", "kiem"],
            cwd=str(clean_cwd),
            env=env,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=60,
            check=False,
        )
        assert proc_cmd.returncode == 0, f"CAI-DAT-NHANH.cmd -Muc kiem failed:\n{proc_cmd.stdout}\n{proc_cmd.stderr}"
        assert list(clean_cwd.iterdir()) == []
        assert not ro_home.exists()


def test_package_release_builds_clean_commercial_zip_without_leaks(tmp_path: Path) -> None:
    script = REPO_ROOT / "scripts" / "package_release.py"
    assert script.is_file(), f"Missing packager script: {script}"

    raw = script.read_bytes()
    assert not raw.startswith(b"\xef\xbb\xbf"), "scripts/package_release.py must not have UTF-8 BOM"
    assert b"\r" not in raw, "scripts/package_release.py must keep LF line endings"
    source = raw.decode("utf-8")
    assert unicodedata.is_normalized("NFC", source), "scripts/package_release.py must be Unicode NFC"

    # Confirm package_release.py itself uses pure Python stdlib imports only
    tree = ast.parse(source)
    stdlib_names = getattr(sys, "stdlib_module_names", set())
    if stdlib_names:
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    top_mod = alias.name.split(".")[0]
                    assert top_mod in stdlib_names, f"Non-stdlib import in package_release.py: {top_mod}"
            elif isinstance(node, ast.ImportFrom) and node.module:
                top_mod = node.module.split(".")[0]
                assert top_mod in stdlib_names, f"Non-stdlib import in package_release.py: {top_mod}"

    # 1. Dry-run succeeds without writing files
    dry_zip = tmp_path / "VanPhongAI-dry.zip"
    proc_dry = subprocess.run(
        [sys.executable, str(script), "--out", str(dry_zip), "--dry-run"],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=120,
        check=False,
    )
    assert proc_dry.returncode == 0, f"package_release.py --dry-run failed:\n{proc_dry.stdout}\n{proc_dry.stderr}"
    dry_res = json.loads(proc_dry.stdout)
    assert dry_res["ok"] is True
    assert dry_res["dry_run"] is True
    assert dry_res["version"] == "5.0.0"
    assert dry_res["files_count"] > 100
    assert not dry_zip.exists()
    assert not Path(f"{dry_zip}.sha256").exists()

    # 2. Real build creates deterministic .zip + matching .sha256
    out_zip = tmp_path / "VanPhongAI-test.zip"
    proc = subprocess.run(
        [sys.executable, str(script), "--out", str(out_zip)],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=120,
        check=False,
    )
    assert proc.returncode == 0, f"package_release.py failed:\n{proc.stdout}\n{proc.stderr}"
    res = json.loads(proc.stdout)
    assert res["ok"] is True
    assert res["dry_run"] is False
    assert res["version"] == "5.0.0"
    assert Path(res["zip_path"]).resolve() == out_zip.resolve()
    assert res["files_count"] > 100
    assert res["size_bytes"] == out_zip.stat().st_size > 0
    assert len(res["sha256"]) == 64

    sha_file = Path(f"{out_zip}.sha256")
    assert sha_file.is_file(), f"Missing sibling .sha256 file: {sha_file}"
    actual_sha = hashlib.sha256(out_zip.read_bytes()).hexdigest()
    assert res["sha256"] == actual_sha
    sha_line = sha_file.read_text(encoding="utf-8").strip()
    assert sha_line == f"{actual_sha}  {out_zip.name}"

    # 3. Inspect every single archive entry for required assets and ZERO leaks
    top_prefix = f"VanPhongAI-v{res['version']}/"
    with zipfile.ZipFile(out_zip, "r") as zf:
        assert zf.testzip() is None
        names = zf.namelist()

    assert len(names) == res["files_count"]
    rel_entries: set[str] = set()
    forbidden_anywhere = {
        ".git",
        ".venv",
        ".memory",
        "node_modules",
        "tests",
        ".superpowers",
        ".claude",
        "secrets",
        "__pycache__",
        ".pytest_cache",
        "verification",
        "research",
        "tasks",
        "departments",
    }
    forbidden_top = {"campaigns", "ops", "wiki", "dist"}

    for name in names:
        assert name.startswith(top_prefix), f"Entry missing expected top-level prefix {top_prefix}: {name}"
        rel = name[len(top_prefix) :]
        parts = rel.split("/")
        assert parts[0] not in forbidden_top, f"Forbidden top-level directory leaked into zip: {rel}"
        for idx, part in enumerate(parts):
            low = part.lower()
            assert part not in forbidden_anywhere and low not in forbidden_anywhere, (
                f"Forbidden path segment leaked into zip: {rel}"
            )
            assert not low.endswith(".egg-info"), f"Egg-info leaked into zip: {rel}"
            if part == "dist":
                assert idx == 1 and parts[0] == "pixel-office", f"Unexpected dist/ leaked into zip: {rel}"
        fname = parts[-1].lower()
        assert not fname.endswith((".map", ".pyc", ".pyo", ".env")), f"Forbidden file suffix leaked: {rel}"
        assert fname != ".env" and not fname.startswith(".env."), f"Env file leaked into zip: {rel}"
        rel_entries.add(rel)

    required_entries = (
        ".claude-plugin/marketplace.json",
        ".claude-plugin/plugin.json",
        "CAI-DAT-NHANH.cmd",
        "README.md",
        "THIRD-PARTY-NOTICES.md",
        "LICENSES/Apache-2.0.txt",
        "bin/ai-office.cmd",
        "src/ai_office/cli.py",
        "mcp/office_memory_mcp.py",
        "deploy/windows-vps/cai-dat.ps1",
        "templates/LUAT-CHUNG.md",
        "pixel-office/dist/cli.js",
        "pixel-office/dist/webview/index.html",
        "pixel-office/package.json",
    )
    for req in required_entries:
        assert req in rel_entries, f"Missing required commercial release file in zip: {req}"
