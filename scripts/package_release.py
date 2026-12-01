#!/usr/bin/env python3
"""Commercial `.zip` release packager for VanPhongAI OS (`scripts/package_release.py`).

Builds a deterministic, leak-free commercial delivery archive under
`VanPhongAI-v<version>/` with a sibling `.sha256` checksum file.

Uses only the Python standard library and delegates template validation to
`scripts/validate_templates.py`.
"""

from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
import os
import re
import sys
import zipfile
from pathlib import Path
from typing import Any

try:
    import tomllib  # Python 3.11+ stdlib
except ModuleNotFoundError:  # pragma: no cover
    tomllib = None  # type: ignore[assignment]

REPO_ROOT = Path(__file__).resolve().parents[1]

ROOT_FILES: tuple[str, ...] = (
    "CAI-DAT-NHANH.cmd",
    "README.md",
    "THIRD-PARTY-NOTICES.md",
    "pyproject.toml",
    ".gitattributes",
)

INCLUDE_DIRS: tuple[str, ...] = (
    ".claude-plugin",
    "LICENSES",
    "bin",
    "src",
    "mcp",
    "templates",
    "deploy/windows-vps",
)

PIXEL_OFFICE_FILES: tuple[str, ...] = ("pixel-office/package.json",)
PIXEL_OFFICE_OPTIONAL_FILES: tuple[str, ...] = ("pixel-office/package-lock.json",)
PIXEL_OFFICE_DIST_DIR = "pixel-office/dist"

REQUIRED_PREFLIGHT_FILES: tuple[str, ...] = (
    ".claude-plugin/marketplace.json",
    ".claude-plugin/plugin.json",
    "CAI-DAT-NHANH.cmd",
    "README.md",
    "THIRD-PARTY-NOTICES.md",
    "pyproject.toml",
    ".gitattributes",
    "pixel-office/package.json",
    "pixel-office/dist/cli.js",
    "pixel-office/dist/webview/index.html",
)

REQUIRED_AUDIT_ENTRIES: tuple[str, ...] = (
    ".claude-plugin/marketplace.json",
    ".claude-plugin/plugin.json",
    "CAI-DAT-NHANH.cmd",
    "README.md",
    "THIRD-PARTY-NOTICES.md",
    "LICENSES/Apache-2.0.txt",
    "pyproject.toml",
    ".gitattributes",
    "bin/ai-office.cmd",
    "src/ai_office/cli.py",
    "mcp/office_memory_mcp.py",
    "deploy/windows-vps/cai-dat.ps1",
    "deploy/windows-vps/cai-dat.sh",
    "templates/LUAT-CHUNG.md",
    "pixel-office/package.json",
    "pixel-office/dist/cli.js",
    "pixel-office/dist/webview/index.html",
)

FORBIDDEN_DIR_SEGMENTS_ANYWHERE: frozenset[str] = frozenset(
    {
        ".git",
        ".venv",
        ".memory",
        ".superpowers",
        "node_modules",
        "tests",
        "verification",
        "research",
        "tasks",
        "departments",
        ".claude",
        "__pycache__",
        "secrets",
        ".pytest_cache",
    }
)

FORBIDDEN_TOP_LEVEL_DIRS: frozenset[str] = frozenset(
    {
        "campaigns",
        "ops",
        "wiki",
        "dist",
    }
)

FORBIDDEN_SUFFIXES: frozenset[str] = frozenset({".pyc", ".pyo", ".map", ".env"})
DETERMINISTIC_ZIP_TIME: tuple[int, int, int, int, int, int] = (2026, 1, 1, 0, 0, 0)
PYPROJECT_VERSION_RE = re.compile(r'^\s*version\s*=\s*["\']([^"\']+)["\']', re.MULTILINE)


def read_release_version(repo_root: Path) -> str:
    """Read release version from `pyproject.toml`, falling back to `.claude-plugin/plugin.json`."""
    pyproject_path = repo_root / "pyproject.toml"
    if pyproject_path.is_file():
        raw_text = pyproject_path.read_text(encoding="utf-8")
        if tomllib is not None:
            try:
                data = tomllib.loads(raw_text)
                ver = str(data.get("project", {}).get("version", "")).strip()
                if ver:
                    return ver
            except Exception:
                pass
        match = PYPROJECT_VERSION_RE.search(raw_text)
        if match and match.group(1).strip():
            return match.group(1).strip()

    plugin_path = repo_root / ".claude-plugin" / "plugin.json"
    if plugin_path.is_file():
        data = json.loads(plugin_path.read_text(encoding="utf-8"))
        ver = str(data.get("version", "")).strip()
        if ver:
            return ver

    raise ValueError("Unable to determine release version from pyproject.toml or .claude-plugin/plugin.json")


def _load_validate_template_tree(repo_root: Path):
    script_path = repo_root / "scripts" / "validate_templates.py"
    if not script_path.is_file():
        raise FileNotFoundError(f"Missing template validator: {script_path}")
    spec = importlib.util.spec_from_file_location("vanphongai_validate_templates", script_path)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Cannot load validator module from {script_path}")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod.validate_template_tree


def is_forbidden_rel_path(rel_posix: str) -> str | None:
    """Return a non-empty reason string if `rel_posix` (repo-relative POSIX path) is forbidden."""
    parts = [p for p in rel_posix.split("/") if p]
    if not parts:
        return "empty_path"

    if parts[0] in FORBIDDEN_TOP_LEVEL_DIRS:
        return f"forbidden_top_level:{parts[0]}"

    for idx, part in enumerate(parts):
        lower = part.lower()
        if part in FORBIDDEN_DIR_SEGMENTS_ANYWHERE or lower in FORBIDDEN_DIR_SEGMENTS_ANYWHERE:
            return f"forbidden_segment:{part}"
        if lower.endswith(".egg-info"):
            return f"forbidden_egg_info:{part}"
        if part == "dist" and not (idx == 1 and parts[0] == "pixel-office"):
            return f"forbidden_dist:{rel_posix}"

    filename = parts[-1]
    lower_name = filename.lower()
    if lower_name == ".env" or lower_name.startswith(".env.") or lower_name.endswith(".env"):
        return f"forbidden_env_file:{filename}"
    for suffix in FORBIDDEN_SUFFIXES:
        if lower_name.endswith(suffix):
            return f"forbidden_suffix:{suffix}"

    return None


def _collect_dir_files(repo_root: Path, rel_dir: str) -> list[str]:
    base = repo_root / rel_dir
    if not base.is_dir():
        raise FileNotFoundError(f"Required commercial directory missing: {rel_dir}")

    collected: list[str] = []
    for root, dirs, files in os.walk(base, topdown=True, followlinks=False):
        root_path = Path(root)
        # Prune forbidden subdirectories in-place so walk stays fast and leak-free
        pruned_dirs: list[str] = []
        for d in sorted(dirs):
            rel_sub = (root_path / d).relative_to(repo_root).as_posix()
            if is_forbidden_rel_path(rel_sub) is None:
                pruned_dirs.append(d)
        dirs[:] = pruned_dirs

        for fname in sorted(files):
            fpath = root_path / fname
            if fpath.is_symlink():
                continue
            rel_posix = fpath.relative_to(repo_root).as_posix()
            if is_forbidden_rel_path(rel_posix) is None:
                collected.append(rel_posix)
    return collected


def collect_release_files(repo_root: Path) -> list[str]:
    """Collect and deterministically sort all repo-relative POSIX paths for the commercial zip."""
    missing = [rel for rel in REQUIRED_PREFLIGHT_FILES if not (repo_root / rel).is_file()]
    if missing:
        raise FileNotFoundError(f"Missing required release files: {', '.join(missing)}")

    entries: set[str] = set()
    for rel in ROOT_FILES:
        entries.add(rel)
    for rel in PIXEL_OFFICE_FILES:
        entries.add(rel)
    for rel in PIXEL_OFFICE_OPTIONAL_FILES:
        if (repo_root / rel).is_file():
            entries.add(rel)
    for rel_dir in INCLUDE_DIRS:
        entries.update(_collect_dir_files(repo_root, rel_dir))
    entries.update(_collect_dir_files(repo_root, PIXEL_OFFICE_DIST_DIR))

    return sorted(entries)


def audit_archive_entries(arcnames: list[str], top_dir: str) -> list[str]:
    """Self-audit archive entry names for forbidden leaks and missing required files."""
    errors: list[str] = []
    prefix = f"{top_dir}/"
    stripped: set[str] = set()

    for name in arcnames:
        if "\\" in name:
            errors.append(f"non_posix_separator:{name}")
            continue
        if not name.startswith(prefix):
            errors.append(f"unexpected_prefix:{name}")
            continue
        rel = name[len(prefix) :]
        if not rel or rel.endswith("/"):
            continue
        reason = is_forbidden_rel_path(rel)
        if reason is not None:
            errors.append(f"forbidden_entry:{rel} ({reason})")
        stripped.add(rel)

    for req in REQUIRED_AUDIT_ENTRIES:
        if req not in stripped:
            errors.append(f"missing_required_entry:{req}")

    return errors


def _posix_mode_for_entry(rel_posix: str) -> int:
    if rel_posix.endswith(".sh") or rel_posix == "bin/ai-office":
        return 0o100755
    return 0o100644


def build_release_package(
    repo_root: Path,
    out_path: Path | None = None,
    *,
    dry_run: bool = False,
) -> dict[str, Any]:
    """Validate templates, package commercial `.zip` + `.sha256`, and self-audit."""
    root = Path(repo_root).resolve()

    validate_template_tree = _load_validate_template_tree(root)
    tpl_report = validate_template_tree(root / "templates")
    if not tpl_report.get("ok"):
        return {
            "ok": False,
            "error": "validate_template_tree failed",
            "template_report": tpl_report,
            "dry_run": dry_run,
        }

    version = read_release_version(root)
    top_dir = f"VanPhongAI-v{version}"
    zip_path = Path(out_path).resolve() if out_path is not None else (root / "dist" / f"{top_dir}.zip").resolve()
    sha256_path = Path(f"{zip_path}.sha256")

    rel_files = collect_release_files(root)
    planned_arcnames = [f"{top_dir}/{rel}" for rel in rel_files]

    preflight_errors = audit_archive_entries(planned_arcnames, top_dir)
    if preflight_errors:
        return {
            "ok": False,
            "error": "archive_self_audit_failed",
            "audit_errors": preflight_errors,
            "version": version,
            "zip_path": str(zip_path),
            "dry_run": dry_run,
        }

    if dry_run:
        total_raw_bytes = sum((root / rel).stat().st_size for rel in rel_files)
        return {
            "ok": True,
            "version": version,
            "top_dir": top_dir,
            "zip_path": str(zip_path),
            "sha256_path": str(sha256_path),
            "sha256": "",
            "files_count": len(rel_files),
            "size_bytes": total_raw_bytes,
            "dry_run": True,
        }

    zip_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_zip = zip_path.with_name(f"{zip_path.name}.tmp")
    try:
        with zipfile.ZipFile(tmp_zip, mode="w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
            for rel in rel_files:
                src_file = root / rel
                arcname = f"{top_dir}/{rel}"
                zinfo = zipfile.ZipInfo(filename=arcname, date_time=DETERMINISTIC_ZIP_TIME)
                zinfo.compress_type = zipfile.ZIP_DEFLATED
                zinfo.create_system = 3  # Unix permissions portability
                zinfo.external_attr = _posix_mode_for_entry(rel) << 16
                zf.writestr(zinfo, src_file.read_bytes())

        # Self-audit the actual written ZIP archive before promoting it into place
        with zipfile.ZipFile(tmp_zip, mode="r") as zf_check:
            bad_member = zf_check.testzip()
            if bad_member is not None:
                raise RuntimeError(f"Corrupt ZIP member detected: {bad_member}")
            actual_entries = zf_check.namelist()

        audit_errors = audit_archive_entries(actual_entries, top_dir)
        if audit_errors:
            raise RuntimeError(f"Archive self-audit failed: {'; '.join(audit_errors)}")

        tmp_zip.replace(zip_path)
    finally:
        if tmp_zip.exists():
            tmp_zip.unlink(missing_ok=True)

    hasher = hashlib.sha256()
    with zip_path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            hasher.update(chunk)
    digest = hasher.hexdigest()

    sha256_path.write_text(f"{digest}  {zip_path.name}\n", encoding="utf-8", newline="\n")

    return {
        "ok": True,
        "version": version,
        "top_dir": top_dir,
        "zip_path": str(zip_path),
        "sha256_path": str(sha256_path),
        "sha256": digest,
        "files_count": len(rel_files),
        "size_bytes": zip_path.stat().st_size,
        "dry_run": False,
    }


def main(argv: list[str] | None = None) -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")

    parser = argparse.ArgumentParser(
        description="Package VanPhongAI OS into a deterministic commercial .zip release archive."
    )
    parser.add_argument(
        "--out",
        default=None,
        help="Destination .zip path (default: dist/VanPhongAI-v<version>.zip)",
    )
    parser.add_argument(
        "--repo-root",
        default=str(REPO_ROOT),
        help="Path to VanPhongAI Engine repository root",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Validate and audit release file list without writing the .zip or .sha256 files",
    )
    args = parser.parse_args(argv)

    try:
        result = build_release_package(
            Path(args.repo_root),
            Path(args.out) if args.out else None,
            dry_run=args.dry_run,
        )
    except Exception as exc:
        result = {
            "ok": False,
            "error": str(exc),
            "dry_run": bool(args.dry_run),
        }

    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0 if result.get("ok") else 1


if __name__ == "__main__":
    raise SystemExit(main())
