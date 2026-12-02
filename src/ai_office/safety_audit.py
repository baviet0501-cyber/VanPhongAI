"""
Workspace Safety Leak & Governance Integrity Auditor (`ai_office.safety_audit`)
===============================================================================
Deterministic safety auditor invoked by `ai-office doctor --audit-safety` and
`GET /api/v4/audit/safety`.

Checks:
1. `secret_leak` (critical): Secret patterns (`SECRET_PATTERNS`) in workspace
   text/Markdown/YAML/JSON files (never echoes raw secrets in findings).
2. `workspace_secret_file` (critical): `.env` files with live assignments stored
   inside the company workspace instead of `<registry_dir>/secrets/<slug>.env`.
3. `phone_leak` (high): Unmasked 10-digit Vietnamese mobile numbers (`0[35789]xxxxxxxx`)
   in `wiki/`, `tasks/`, `thanh-pham/`, `ops/`, `ban-giao/` (redacted in `detail`).
4. `unverified_assumption_in_done` (high): `[GIẢ ĐỊNH]` markers remaining in `done`
   SQLite tasks, referenced artifacts, or completed `tasks/*.md` files.
5. `unapproved_handoff` (high): Unapproved markers (`CHƯA DUYỆT`, `DRAFT`,
   `[GIẢ ĐỊNH]`, `[CẦN BỔ SUNG]`, `CẦN CHỦ CUNG CẤP`) inside `ban-giao/`.
6. `session_registry_conflict` (high): Duplicate active `local_...` addresses or
   wrong `Thư mục:` workspace path inside `ops/so-phien.md`.
7. `cross_role_violation` (high / warning): `cross_role_warning` (high) or
   `owner_warning` (warning) entries in `ops/phien-tu-dong.jsonl`.
8. `duplicate_ticket_code` (high): Two or more `tasks/*.md` files sharing the
   same non-empty frontmatter `ma`.
9. `invalid_child_ticket_code` (warning): Child ticket (`loai_phieu: con`) with
   a concrete `phieu_phong` (`YYMMDD-NN`) whose `ma` does not match `<phieu_phong>[a-z]`.
"""

from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Any

from .office_ops import OfficeOperationsEngine
from .security import SECRET_PATTERNS
from .text_vn import nfc

_SKIP_DIRS: frozenset[str] = frozenset({".memory", ".venv", "node_modules", ".git", "__pycache__"})
_TEXT_EXTS: frozenset[str] = frozenset({".md", ".mdx", ".txt", ".yaml", ".yml", ".json", ".jsonl"})
_PHONE_SCAN_EXTS: frozenset[str] = frozenset({".md", ".mdx", ".txt", ".yaml", ".yml", ".json"})
_HANDOFF_EXTS: frozenset[str] = frozenset({".md", ".mdx", ".txt", ".yaml", ".yml", ".json"})
_MAX_FILE_BYTES = 5 * 1024 * 1024

_SECRET_SCAN_DIRS: tuple[str, ...] = ("wiki", "tasks", "thanh-pham", "ops", "ban-giao", "campaigns")
_PHONE_SCAN_DIRS: tuple[str, ...] = ("wiki", "tasks", "thanh-pham", "ops", "ban-giao")
_ENV_FILENAMES: tuple[str, ...] = (".env", ".env.local", ".env.production")

_VN_PHONE_RE = re.compile(r"(?<!\d)(0[35789]\d{8})(?!\d)")
_ASSUMPTION_RE = re.compile(r"\[\s*giả\s+định\s*\]", flags=re.IGNORECASE)
_TASK_DONE_RE = re.compile(
    r"(?:^|\n)[ \t]*(?:[-*>][ \t]*)?(?:\*\*|`)?(?:status|trạng[ \t]+thái)(?:\*\*|`)?[ \t]*:[ \t]*(?:\*\*)?[ \t]*(?:`|\*\*|\*)?[ \t]*"
    r"(?:done|đã[ \t]+xong|hoàn[ \t]+thành)(?:`|\*\*|\*)?(?=$|[ \t\r\n.,;)\]`*])",
    flags=re.IGNORECASE,
)
_HANDOFF_UNAPPROVED_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("CHƯA DUYỆT", re.compile(r"chưa\s+duyệt", flags=re.IGNORECASE)),
    ("DRAFT", re.compile(r"\bdraft\b", flags=re.IGNORECASE)),
    ("[GIẢ ĐỊNH]", _ASSUMPTION_RE),
    ("[CẦN BỔ SUNG]", re.compile(r"\[\s*cần\s+bổ\s+sung\s*\]", flags=re.IGNORECASE)),
    ("CẦN CHỦ CUNG CẤP", re.compile(r"cần\s+chủ\s+cung\s+cấp", flags=re.IGNORECASE)),
)
_THU_MUC_RE = re.compile(r"Thư\s+mục(?:\*\*)?\s*:\s*(?:\*\*)?\s*([^\n|]+)", flags=re.IGNORECASE)
_FENCE_OPEN_RE = re.compile(r"^(`{3,}|~{3,})(.*)$")
_ACTIVE_SESSION_HEADING_RE = re.compile(
    r"^##[ \t]+(?:Phiên\s+đang\s+hoạt\s+động|Đoạn\s+chat\s+đang\s+dùng)[ \t]*$",
    flags=re.IGNORECASE | re.MULTILINE,
)
_NEXT_H2_RE = re.compile(r"^##[ \t]+", flags=re.MULTILINE)
_LOCAL_ADDR_RE = re.compile(r"\blocal_[A-Za-z0-9_-]+\b")
_PLACEHOLDER_ENV_RE = re.compile(
    r"^(?:<[^>]+>|your_[a-z0-9_]+|changeme|replace_me|placeholder|example|x{4,}|\*{4,})$",
    flags=re.IGNORECASE,
)
_FRONTMATTER_KV_RE = re.compile(r"^([a-zA-Z0-9_-]+)[ \t]*:[ \t]*(.*)$")
_PARENT_TICKET_CODE_RE = re.compile(r"^\d{6}-\d{2}$")


def _rel_posix(path: Path, root: Path) -> str:
    try:
        return nfc(path.resolve().relative_to(root.resolve()).as_posix())
    except ValueError:
        return nfc(path.name)


def _read_text_safe(path: Path) -> str | None:
    try:
        if not path.is_file() or path.stat().st_size > _MAX_FILE_BYTES:
            return None
        raw = path.read_bytes()
    except OSError:
        return None
    if b"\x00" in raw:
        return None
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        return None
    return nfc(text.replace("\r\n", "\n").replace("\r", "\n"))


def _iter_workspace_files(
    root: Path,
    subdirs: tuple[str, ...],
    exts: frozenset[str],
) -> list[Path]:
    found: list[Path] = []
    for sub in subdirs:
        base = root / sub
        if not base.is_dir():
            continue
        for dirpath, dirnames, filenames in os.walk(base):
            dirnames[:] = sorted(d for d in dirnames if d not in _SKIP_DIRS)
            cur_dir = Path(dirpath)
            for fname in sorted(filenames):
                p = cur_dir / fname
                if p.suffix.lower() in exts:
                    found.append(p)
    return found


def _secret_pattern_label(replacement: str) -> str:
    cleaned = replacement.replace("\\1=", "").replace("«", "").replace("»", "").strip()
    label = re.sub(r"[^A-Za-z0-9_]+", "_", cleaned).strip("_")
    return label or "SECRET_PATTERN"


def _mask_phone(digits: str) -> str:
    return f"{digits[:4]}***{digits[-3:]}"


def _norm_path_key(path_str: str) -> str:
    try:
        resolved = Path(path_str).expanduser().resolve()
    except OSError:
        resolved = Path(path_str)
    return os.path.normcase(nfc(str(resolved)))


def _add_finding(
    findings: list[dict[str, str]],
    *,
    category: str,
    severity: str,
    path: str,
    detail: str,
) -> None:
    findings.append(
        {
            "category": category,
            "severity": severity,
            "path": nfc(path),
            "detail": nfc(detail),
        }
    )


def _check_workspace_env_files(
    ws_root: Path,
    findings: list[dict[str, str]],
    scanned: set[Path],
) -> None:
    for env_name in _ENV_FILENAMES:
        env_path = ws_root / env_name
        if not env_path.is_file():
            continue
        text = _read_text_safe(env_path)
        if text is None:
            continue
        scanned.add(env_path.resolve())

        assigned_keys: list[str] = []
        for raw_line in text.splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#"):
                continue
            if line.startswith("export "):
                line = line[7:].strip()
            if "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip()
            if len(val) >= 2 and ((val[0] == '"' and val[-1] == '"') or (val[0] == "'" and val[-1] == "'")):
                val = val[1:-1].strip()
            if not key or not val or _PLACEHOLDER_ENV_RE.fullmatch(val):
                continue
            if key not in assigned_keys:
                assigned_keys.append(key)

        has_secret_hit = any(rx.search(text) is not None for rx, _ in SECRET_PATTERNS)
        if assigned_keys or has_secret_hit:
            key_hint = ", ".join(assigned_keys[:8]) if assigned_keys else "secret pattern detected"
            _add_finding(
                findings,
                category="workspace_secret_file",
                severity="critical",
                path=env_name,
                detail=(
                    f"Workspace-local `{env_name}` contains live secret assignments ({key_hint}); "
                    "move all credentials strictly to `<registry_dir>/secrets/<slug>.env`."
                ),
            )


def _check_secret_and_phone_leaks(
    ws_root: Path,
    findings: list[dict[str, str]],
    scanned: set[Path],
) -> None:
    secret_files = _iter_workspace_files(ws_root, _SECRET_SCAN_DIRS, _TEXT_EXTS)
    phone_dirs = set(_PHONE_SCAN_DIRS)

    for file_path in secret_files:
        text = _read_text_safe(file_path)
        if text is None:
            continue
        resolved = file_path.resolve()
        scanned.add(resolved)
        rel = _rel_posix(resolved, ws_root)

        # 1. Secret patterns (never echo raw secret value)
        seen_secret_hits: set[tuple[int, str]] = set()
        for rx, replacement in SECRET_PATTERNS:
            label = _secret_pattern_label(replacement)
            for match in rx.finditer(text):
                line_no = text.count("\n", 0, match.start()) + 1
                hit_key = (line_no, label)
                if hit_key in seen_secret_hits:
                    continue
                seen_secret_hits.add(hit_key)
                _add_finding(
                    findings,
                    category="secret_leak",
                    severity="critical",
                    path=rel,
                    detail=f"Line {line_no}: matched secret pattern `{label}` (value redacted).",
                )

        # 2. Vietnamese 10-digit mobile phone leaks (skip fenced code blocks & redact digits)
        top_dir = rel.split("/", 1)[0]
        if top_dir in phone_dirs and file_path.suffix.lower() in _PHONE_SCAN_EXTS:
            active_fence: tuple[str, int] | None = None
            seen_phone_hits: set[tuple[int, str]] = set()
            for line_no, line in enumerate(text.splitlines(), start=1):
                stripped = line.lstrip()
                if active_fence is not None:
                    f_char, f_len = active_fence
                    rest = stripped.lstrip(f_char)
                    if (len(stripped) - len(rest)) >= f_len and not rest.strip():
                        active_fence = None
                    continue
                m_open = _FENCE_OPEN_RE.match(stripped)
                if m_open:
                    fence_token = m_open.group(1)
                    rest = m_open.group(2)
                    f_char = fence_token[0]
                    f_len = len(fence_token)
                    # Single-line inline code (e.g. ```0912345678```) is NOT a multi-line fence.
                    if (f_char * f_len) not in rest and (f_char != "`" or "`" not in rest):
                        active_fence = (f_char, f_len)
                        continue
                for match in _VN_PHONE_RE.finditer(line):
                    masked = _mask_phone(match.group(1))
                    hit_key = (line_no, masked)
                    if hit_key in seen_phone_hits:
                        continue
                    seen_phone_hits.add(hit_key)
                    _add_finding(
                        findings,
                        category="phone_leak",
                        severity="high",
                        path=rel,
                        detail=f"Line {line_no}: unmasked 10-digit Vietnamese phone number detected (`{masked}`).",
                    )


def _check_unverified_assumptions_in_done(
    ws_root: Path,
    ops: OfficeOperationsEngine | None,
    findings: list[dict[str, str]],
    scanned: set[Path],
) -> None:
    flagged_files: set[str] = set()

    done_tasks: list[dict[str, Any]] = []
    if ops is not None:
        try:
            rows = ops.conn.execute("SELECT * FROM office_tasks WHERE status = 'done'").fetchall()
            done_tasks = [dict(r) for r in rows]
        except Exception:  # noqa: BLE001
            done_tasks = [t for t in ops.list_tasks() if t.get("status") == "done"]

    ws_resolved = ws_root.resolve()
    for task in done_tasks:
        task_code = nfc(str(task.get("task_code") or "")).strip()
        if not task_code:
            continue

        for field_name in ("draft_output", "description", "title", "goal_title", "done_criteria", "handoff_note"):
            val = task.get(field_name)
            if isinstance(val, str) and val and _ASSUMPTION_RE.search(nfc(val)):
                _add_finding(
                    findings,
                    category="unverified_assumption_in_done",
                    severity="high",
                    path=f"office_tasks/{task_code}",
                    detail=f"Done task `{task_code}` still contains unverified `[GIẢ ĐỊNH]` marker in `{field_name}`.",
                )
                break

        candidate_files: list[Path] = []
        ev_ref = str(task.get("evidence_ref") or "").strip()
        if ev_ref and not ev_ref.startswith(("http://", "https://")):
            ref_path = (ws_root / ev_ref).resolve()
            try:
                rel_ref = ref_path.relative_to(ws_resolved)
                if rel_ref.parts and rel_ref.parts[0] in ("tasks", "thanh-pham") and ref_path.is_file():
                    candidate_files.append(ref_path)
            except ValueError:
                pass

        for folder in ("tasks", "thanh-pham"):
            d = ws_root / folder
            if d.is_dir():
                for p in sorted(d.glob(f"*{task_code}*")):
                    if p.is_file() and p.suffix.lower() in _PHONE_SCAN_EXTS:
                        candidate_files.append(p.resolve())

        for cf in dict.fromkeys(candidate_files):
            text = _read_text_safe(cf)
            if text is None:
                continue
            scanned.add(cf)
            rel = _rel_posix(cf, ws_root)
            if rel not in flagged_files and _ASSUMPTION_RE.search(text):
                flagged_files.add(rel)
                _add_finding(
                    findings,
                    category="unverified_assumption_in_done",
                    severity="high",
                    path=rel,
                    detail=f"Artifact linked to done task `{task_code}` still contains `[GIẢ ĐỊNH]`.",
                )

    # Also scan tasks/*.md files explicitly marked done on disk
    for md_path in _iter_workspace_files(ws_root, ("tasks",), frozenset({".md", ".mdx", ".txt"})):
        text = _read_text_safe(md_path)
        if text is None:
            continue
        resolved = md_path.resolve()
        scanned.add(resolved)
        rel = _rel_posix(resolved, ws_root)
        if rel in flagged_files:
            continue
        if _TASK_DONE_RE.search(text) and _ASSUMPTION_RE.search(text):
            flagged_files.add(rel)
            _add_finding(
                findings,
                category="unverified_assumption_in_done",
                severity="high",
                path=rel,
                detail="Task file marked done on disk still contains unverified `[GIẢ ĐỊNH]` marker.",
            )


def _check_unapproved_handoffs(
    ws_root: Path,
    findings: list[dict[str, str]],
    scanned: set[Path],
) -> None:
    for file_path in _iter_workspace_files(ws_root, ("ban-giao",), _HANDOFF_EXTS):
        text = _read_text_safe(file_path)
        if text is None:
            continue
        resolved = file_path.resolve()
        scanned.add(resolved)
        rel = _rel_posix(resolved, ws_root)
        matched_labels = [label for label, rx in _HANDOFF_UNAPPROVED_PATTERNS if rx.search(text)]
        if matched_labels:
            _add_finding(
                findings,
                category="unapproved_handoff",
                severity="high",
                path=rel,
                detail=f"Deliverable in `ban-giao/` contains unapproved markers: {', '.join(matched_labels)}.",
            )


def _check_session_registry(
    ws_root: Path,
    findings: list[dict[str, str]],
    scanned: set[Path],
) -> None:
    so_phien_path = ws_root / "ops" / "so-phien.md"
    if not so_phien_path.is_file():
        return
    text = _read_text_safe(so_phien_path)
    if text is None:
        return
    scanned.add(so_phien_path.resolve())

    # 1. Verify `Thư mục: <path>` matches workspace root
    m_dir = _THU_MUC_RE.search(text)
    if m_dir:
        declared = m_dir.group(1).split(" · ")[0].strip().strip("`'\"* ")
        if declared and _norm_path_key(declared) != _norm_path_key(str(ws_root)):
            _add_finding(
                findings,
                category="session_registry_conflict",
                severity="high",
                path="ops/so-phien.md",
                detail=(
                    f"Workspace path mismatch: `Thư mục:` points to `{declared}`, "
                    f"expected `{nfc(str(ws_root.resolve()))}`."
                ),
            )

    # 2. Verify no duplicate `local_...` addresses in `## Phiên đang hoạt động`
    m_active = _ACTIVE_SESSION_HEADING_RE.search(text)
    if m_active:
        next_h2 = _NEXT_H2_RE.search(text, m_active.end())
        section_body = text[m_active.end() : next_h2.start()] if next_h2 else text[m_active.end() :]
        addr_counts: dict[str, int] = {}
        for line in section_body.splitlines():
            stripped = line.strip()
            if not stripped.startswith("|"):
                continue
            cols = [c.strip() for c in stripped.strip("|").split("|")]
            if not cols or set(cols[0]) <= {":", "-", " "}:
                continue
            if "địa chỉ nhắn" in stripped.lower():
                continue
            for addr in set(_LOCAL_ADDR_RE.findall(stripped)):
                addr_counts[addr] = addr_counts.get(addr, 0) + 1
        heading_label = nfc(m_active.group(0).strip())
        for addr, count in sorted(addr_counts.items()):
            if count > 1:
                _add_finding(
                    findings,
                    category="session_registry_conflict",
                    severity="high",
                    path="ops/so-phien.md",
                    detail=f"Duplicate active session address `{addr}` ({count} rows in `{heading_label}`).",
                )


def _check_cross_role_audit_log(
    ws_root: Path,
    findings: list[dict[str, str]],
    scanned: set[Path],
) -> None:
    log_path = ws_root / "ops" / "phien-tu-dong.jsonl"
    if not log_path.is_file():
        return
    text = _read_text_safe(log_path)
    if text is None:
        return
    scanned.add(log_path.resolve())

    for line_no, raw_line in enumerate(text.splitlines(), start=1):
        stripped = raw_line.strip()
        if not stripped:
            continue
        try:
            rec = json.loads(stripped)
        except json.JSONDecodeError:
            continue
        if not isinstance(rec, dict):
            continue
        if rec.get("cross_role_warning"):
            _add_finding(
                findings,
                category="cross_role_violation",
                severity="high",
                path="ops/phien-tu-dong.jsonl",
                detail=f"Line {line_no}: {nfc(str(rec['cross_role_warning']))}",
            )
        if rec.get("owner_warning"):
            _add_finding(
                findings,
                category="cross_role_violation",
                severity="warning",
                path="ops/phien-tu-dong.jsonl",
                detail=f"Line {line_no}: {nfc(str(rec['owner_warning']))}",
            )


def _parse_top_level_frontmatter(text: str) -> dict[str, str]:
    """Safely parse top-level scalar `key: value` pairs from a YAML frontmatter block."""
    if not text.startswith("---\n"):
        return {}
    end_idx = text.find("\n---\n", 4)
    if end_idx == -1:
        if text.endswith("\n---"):
            end_idx = len(text) - 4
        else:
            return {}
    fm_block = text[4:end_idx]
    parsed: dict[str, str] = {}
    for raw_line in fm_block.splitlines():
        if not raw_line or raw_line[0] in (" ", "\t", "#"):
            continue
        m = _FRONTMATTER_KV_RE.match(raw_line)
        if not m:
            continue
        key = m.group(1).strip().lower()
        val = m.group(2).strip()
        if len(val) >= 2 and ((val[0] == '"' and val[-1] == '"') or (val[0] == "'" and val[-1] == "'")):
            val = val[1:-1].strip()
        elif " #" in val:
            val = val.split(" #", 1)[0].strip()
        parsed[key] = nfc(val)
    return parsed


def _is_ticket_placeholder(val: str) -> bool:
    cleaned = val.strip()
    if not cleaned:
        return True
    low = cleaned.lower()
    if low in ("null", "~", "none", "chưa có dữ liệu", "n/a", "-"):
        return True
    if (cleaned.startswith("[") and cleaned.endswith("]")) or (cleaned.startswith("<") and cleaned.endswith(">")):
        return True
    if "yymmdd" in low:
        return True
    return False


def _check_task_ticket_codes(
    ws_root: Path,
    findings: list[dict[str, str]],
    scanned: set[Path],
) -> None:
    tasks_dir = ws_root / "tasks"
    if not tasks_dir.is_dir():
        return

    code_to_files: dict[str, list[str]] = {}
    for md_path in sorted(tasks_dir.glob("*.md")):
        if not md_path.is_file() or md_path.name.lower() == "readme.md":
            continue
        text = _read_text_safe(md_path)
        if text is None:
            continue
        resolved = md_path.resolve()
        scanned.add(resolved)
        rel = _rel_posix(resolved, ws_root)

        fm = _parse_top_level_frontmatter(text)
        if not fm:
            continue

        ma = fm.get("ma", "").strip()
        loai_phieu = fm.get("loai_phieu", "").strip().lower()
        phieu_phong = fm.get("phieu_phong", "").strip()

        if not _is_ticket_placeholder(ma):
            code_to_files.setdefault(ma, []).append(rel)

        if loai_phieu == "con" and _PARENT_TICKET_CODE_RE.fullmatch(phieu_phong):
            expected_re = re.compile(rf"^{re.escape(phieu_phong)}[a-z]$")
            if _is_ticket_placeholder(ma) or not expected_re.fullmatch(ma):
                _add_finding(
                    findings,
                    category="invalid_child_ticket_code",
                    severity="warning",
                    path=rel,
                    detail=(
                        f"Child ticket `{rel}` has `ma: {ma or '(empty)'}`, "
                        f"expected `{phieu_phong}<a-z>` matching parent `phieu_phong: {phieu_phong}`."
                    ),
                )

    for ma, rel_paths in sorted(code_to_files.items()):
        if len(rel_paths) >= 2:
            _add_finding(
                findings,
                category="duplicate_ticket_code",
                severity="high",
                path=rel_paths[0],
                detail=(
                    f"Duplicate ticket code `{ma}` shared across {len(rel_paths)} files: "
                    f"{', '.join(rel_paths)}."
                ),
            )


def run_workspace_safety_audit(
    root: Path | str,
    ops: OfficeOperationsEngine | None = None,
) -> dict[str, Any]:
    """Run all deterministic workspace safety leak & governance integrity checks."""
    ws_root = Path(root).expanduser().resolve()
    findings: list[dict[str, str]] = []
    scanned: set[Path] = set()

    _check_workspace_env_files(ws_root, findings, scanned)
    _check_secret_and_phone_leaks(ws_root, findings, scanned)
    _check_unverified_assumptions_in_done(ws_root, ops, findings, scanned)
    _check_unapproved_handoffs(ws_root, findings, scanned)
    _check_session_registry(ws_root, findings, scanned)
    _check_cross_role_audit_log(ws_root, findings, scanned)
    _check_task_ticket_codes(ws_root, findings, scanned)

    by_category: dict[str, int] = {}
    by_severity: dict[str, int] = {"critical": 0, "high": 0, "warning": 0}
    for f in findings:
        by_category[f["category"]] = by_category.get(f["category"], 0) + 1
        by_severity[f["severity"]] = by_severity.get(f["severity"], 0) + 1

    ok = not any(f["severity"] in ("critical", "high") for f in findings)
    return {
        "ok": ok,
        "office_root": nfc(str(ws_root)),
        "scanned_files": len(scanned),
        "summary": {
            "total": len(findings),
            "by_category": by_category,
            "by_severity": by_severity,
        },
        "findings": findings,
    }
