"""
Per-Company Isolated Workspace & External Secrets Manager (`ai_office.workspace_manager`)
=========================================================================================
Separates the immutable VanPhongAI Engine from per-company workspaces (`AI_OFFICE_ROOT`)
registered under `%LOCALAPPDATA%\\ai-office\\workspaces.json` (Windows) or `~/.ai-office/workspaces.json`
(POSIX), while keeping secrets strictly outside the workspace directory under `secrets/<slug>.env`.
"""

from __future__ import annotations

import datetime as dt
import json
import os
import re
import sqlite3
from pathlib import Path
from typing import Any

from .text_vn import nfc

SCHEMA_VERSION = "5.0.0"

WORKSPACE_SUBDIRS: tuple[str, ...] = (
    "wiki",
    "ops",
    "tasks",
    "thanh-pham",
    "campaigns",
    "dau-vao",
    "ban-giao",
    "quyet-dinh",
    "de-xuat",
    "nhat-ky",
    "luu-tru/khuon-goc",
    ".claude/agents",
    ".claude/skills",
    ".claude/state",
)

_SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,63}$")


def _now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()


def _validate_slug(slug: str) -> str:
    clean = nfc(slug).strip()
    if not _SLUG_RE.fullmatch(clean):
        raise ValueError(f"Invalid company slug {slug!r}; expected lowercase ASCII kebab/snake identifier.")
    return clean


def resolve_registry_dir() -> Path:
    """Resolve the host-level AI Office registry directory outside any company workspace."""
    env_home = os.environ.get("AI_OFFICE_HOME", "").strip()
    if env_home:
        return Path(env_home).expanduser()
    if os.name == "nt":
        local_app_data = os.environ.get("LOCALAPPDATA", "").strip()
        base = Path(local_app_data) if local_app_data else (Path.home() / "AppData" / "Local")
        return base / "ai-office"
    return Path.home() / ".ai-office"


def get_company_secret_env_path(slug: str) -> Path:
    """Return `<registry_dir>/secrets/<slug>.env`, strictly outside the company workspace."""
    clean_slug = _validate_slug(slug)
    secrets_dir = resolve_registry_dir() / "secrets"
    secrets_dir.mkdir(parents=True, exist_ok=True)
    return secrets_dir / f"{clean_slug}.env"


def get_runtime_secret_env_path() -> Path:
    """Return `<registry_dir>/secrets/_runtime.env` for host-level OAuth/runtime tokens."""
    secrets_dir = resolve_registry_dir() / "secrets"
    secrets_dir.mkdir(parents=True, exist_ok=True)
    return secrets_dir / "_runtime.env"


def load_company_secrets(slug: str) -> dict[str, str]:
    """Parse `KEY=VALUE` lines from `<registry_dir>/secrets/<slug>.env`, ignoring blanks and `#` comments."""
    secret_path = get_company_secret_env_path(slug)
    if not secret_path.exists():
        return {}
    secrets: dict[str, str] = {}
    for raw_line in secret_path.read_text(encoding="utf-8-sig").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[7:].strip()
        if "=" not in line:
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        if not key:
            continue
        val = val.strip()
        if len(val) >= 2 and ((val[0] == '"' and val[-1] == '"') or (val[0] == "'" and val[-1] == "'")):
            val = val[1:-1]
        secrets[key] = val
    return secrets


def _registry_file_path() -> Path:
    return resolve_registry_dir() / "workspaces.json"


def _write_text_nfc(path: Path, content: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(nfc(content), encoding="utf-8")


def _write_json_atomic(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    text = nfc(json.dumps(payload, ensure_ascii=False, indent=2) + "\n")
    tmp_path = path.with_name(f"{path.name}.{os.getpid()}.tmp")
    tmp_path.write_text(text, encoding="utf-8")
    os.replace(tmp_path, path)


def _load_registry() -> dict[str, Any]:
    reg_path = _registry_file_path()
    if not reg_path.exists():
        return {"engine_root": None, "active_company": None, "companies": {}}
    data = json.loads(reg_path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        return {"engine_root": None, "active_company": None, "companies": {}}
    data.setdefault("engine_root", None)
    data.setdefault("active_company", None)
    if not isinstance(data.get("companies"), dict):
        data["companies"] = {}
    return data


def _engine_python_launcher(engine_root: Path) -> Path:
    name = "ai-office-python.cmd" if os.name == "nt" else "ai-office-python.sh"
    return engine_root / "bin" / name


def _build_mcp_config(engine_root: Path, workspace_root: Path) -> dict[str, Any]:
    launcher = _engine_python_launcher(engine_root)
    mcp_script = engine_root / "mcp" / "office_memory_mcp.py"
    return {
        "mcpServers": {
            "ai-office-memory": {
                "command": str(launcher),
                "args": [str(mcp_script)],
                "env": {
                    "AI_OFFICE_ROOT": nfc(str(workspace_root)),
                },
            }
        }
    }


def _build_claude_settings(engine_root: Path, workspace_root: Path) -> dict[str, Any]:
    launcher = _engine_python_launcher(engine_root)
    hook_script = engine_root / "src" / "ai_office" / "hooks" / "office_hook.py"
    hook_cmd = f'"{launcher}" "{hook_script}"'
    return {
        "idleCompaction": False,
        "subagentPromptCacheTtl": "1h",
        "env": {
            "CLAUDE_CODE_STOP_HOOK_BLOCK_CAP": "3",
            "CLAUDE_CODE_SUBAGENT_PROMPT_CACHE_TTL": "1h",
            "ENABLE_TOOL_SEARCH": "auto",
            "AI_OFFICE_ROOT": nfc(str(workspace_root)),
        },
        "permissions": {
            "ask": [
                "Edit(CLAUDE.md)",
                "Write(CLAUDE.md)",
                "Edit(.claude/hooks/**)",
                "Write(.claude/hooks/**)",
                "Edit(.claude/settings.json)",
                "Write(.claude/settings.json)",
            ],
            "deny": [
                "Bash(rm -rf *)",
                "Bash(git push --force*)",
                "Bash(git reset --hard*)",
                "Bash(git clean -fd*)",
            ],
        },
        "hooks": {
            "SessionStart": [
                {
                    "matcher": "startup|compact|resume",
                    "hooks": [{"type": "command", "command": hook_cmd, "timeout": 15}],
                }
            ],
            "UserPromptSubmit": [
                {
                    "hooks": [{"type": "command", "command": hook_cmd, "timeout": 10}],
                }
            ],
            "PreToolUse": [
                {
                    "matcher": "Agent",
                    "hooks": [{"type": "command", "command": hook_cmd, "timeout": 10}],
                }
            ],
            "PostToolUse": [
                {
                    "matcher": "Edit|Write",
                    "hooks": [{"type": "command", "command": hook_cmd, "timeout": 10}],
                }
            ],
            "SubagentStart": [
                {
                    "hooks": [{"type": "command", "command": hook_cmd, "timeout": 10}],
                }
            ],
            "SubagentStop": [
                {
                    "hooks": [{"type": "command", "command": hook_cmd, "timeout": 10}],
                }
            ],
            "PreCompact": [
                {
                    "matcher": "manual|auto",
                    "hooks": [{"type": "command", "command": hook_cmd, "timeout": 25}],
                }
            ],
            "PostCompact": [
                {
                    "matcher": "manual|auto",
                    "hooks": [{"type": "command", "command": hook_cmd, "timeout": 10}],
                }
            ],
            "Stop": [
                {
                    "hooks": [{"type": "command", "command": hook_cmd, "timeout": 10}],
                }
            ],
        },
    }


def _render_so_phien_md(slug: str, display_name: str, workspace_root: Path) -> str:
    return (
        "# SỔ PHIÊN CLAUDE DESKTOP (`ops/so-phien.md`)\n\n"
        f"Thương hiệu: {display_name} · Thư mục: {workspace_root}\n\n"
        "> Quy tắc chống nhắn nhầm công ty: Luôn kiểm tra `cwd` khớp đúng `Thư mục` ở trên "
        "và chỉ gửi tin qua mã `Địa chỉ nhắn` (`local_...`), tuyệt đối không nhắn theo tên phòng.\n\n"
        "## Phiên đang hoạt động\n\n"
        "| Vai / Phòng | Tiêu đề phiên | Địa chỉ nhắn | Trạng thái | Ghi chú |\n"
        "|---|---|---|---|---|\n"
        f"| `ceo` | `CEO` | `local_{slug}_ceo` | `active` | Phiên điều hành chính của doanh nghiệp |\n\n"
        "## Phiên đã lưu trữ\n\n"
        "| Vai / Phòng | Tiêu đề phiên | Địa chỉ nhắn | Ngày lưu trữ | Ghi chú |\n"
        "|---|---|---|---|---|\n"
    )


def _render_current_rules_md(
    slug: str,
    display_name: str,
    industry_template: str,
    roster_preset: str,
) -> str:
    return (
        f"# QUY TẮC & THÔNG SỐ HIỆN HÀNH — {display_name} (`CURRENT_RULES.md`)\n\n"
        f"- **Mã doanh nghiệp:** `{slug}`\n"
        f"- **Mẫu ngành:** `{industry_template}`\n"
        f"- **Chế độ đội hình:** `{roster_preset}`\n\n"
        "## 1. Trọng Tâm Kinh Doanh Hiện Tại\n"
        "- **Mục tiêu số 1:** `[Cập nhật sau bước phỏng vấn wiki/ho-so-doanh-nghiep.md]`\n"
        "- **Khách hàng lý tưởng (ICP):** `[Cập nhật từ wiki/khach-hang.md]`\n\n"
        "## 2. Bảng Giá & Ưu Đãi Đang Hiệu Lực\n"
        "- **Sản phẩm / Dịch vụ chủ lực:** `[Chỉ sử dụng thông số đã ĐÃ DUYỆT trong wiki/san-pham.md]`\n"
        "- **Quy tắc Làn Đỏ:** Không tự ý giảm giá, cam kết ngoài bảng giá hoặc chi tiền khi chưa có chữ `DUYỆT`.\n\n"
        "## 3. Giọng Văn & Kỷ Luật Thực Thi\n"
        "- Không bịa số liệu, không giữ nhãn `[GIẢ ĐỊNH]` trong bản giao cuối, không lưu mật khẩu/OTP/SĐT thật vào wiki.\n"
    )


def _checkpoint_workspace_wal(workspace_path: Path, timeout: float = 15.0) -> bool:
    """Flush and truncate SQLite WAL for `<workspace>/.memory/office_brain.db` if present."""
    db_path = Path(workspace_path) / ".memory" / "office_brain.db"
    if not db_path.exists():
        return False
    conn = sqlite3.connect(str(db_path), timeout=timeout)
    try:
        row = conn.execute("PRAGMA wal_checkpoint(TRUNCATE);").fetchone()
        if row is None or int(row[0]) != 0:
            raise RuntimeError(
                f"SQLite WAL checkpoint busy for {db_path} (row={row}); close active writers before switching/pausing."
            )
        conn.commit()
        return True
    finally:
        conn.close()


def init_company_workspace(
    *,
    slug: str,
    display_name: str,
    workspace_path: Path,
    industry_template: str,
    engine_root: Path,
    roster_preset: str = "modular_v5",
    enabled_modules: list[str] | None = None,
) -> dict[str, Any]:
    """Initialize an isolated per-company workspace and register it in `<registry_dir>/workspaces.json`."""
    clean_slug = _validate_slug(slug)
    clean_name = nfc(display_name).strip() or clean_slug
    ws_root = Path(workspace_path).expanduser().resolve()
    eng_root = Path(engine_root).expanduser().resolve()
    modules = list(enabled_modules or [])

    for rel in WORKSPACE_SUBDIRS:
        (ws_root / rel).mkdir(parents=True, exist_ok=True)

    now = _now_iso()
    company_payload: dict[str, Any] = {
        "slug": clean_slug,
        "display_name": clean_name,
        "industry_template": industry_template,
        "roster_preset": roster_preset,
        "engine_root": str(eng_root),
        "schema_version": SCHEMA_VERSION,
        "enabled_modules": modules,
    }
    _write_json_atomic(ws_root / "company.json", company_payload)
    _write_json_atomic(ws_root / ".mcp.json", _build_mcp_config(eng_root, ws_root))
    _write_json_atomic(ws_root / ".claude" / "settings.json", _build_claude_settings(eng_root, ws_root))

    so_phien_path = ws_root / "ops" / "so-phien.md"
    if not so_phien_path.exists():
        _write_text_nfc(so_phien_path, _render_so_phien_md(clean_slug, clean_name, ws_root))

    current_rules_path = ws_root / "CURRENT_RULES.md"
    if not current_rules_path.exists():
        _write_text_nfc(
            current_rules_path,
            _render_current_rules_md(clean_slug, clean_name, industry_template, roster_preset),
        )

    secret_path = get_company_secret_env_path(clean_slug)
    if not secret_path.exists():
        _write_text_nfc(
            secret_path,
            f"# External secrets for {clean_slug} (stored strictly outside workspace)\n",
        )
        if os.name != "nt":
            try:
                os.chmod(secret_path, 0o600)
            except OSError:
                pass

    registry = _load_registry()
    registry["engine_root"] = str(eng_root)
    existing_active = registry.get("active_company")
    if existing_active is None:
        registry["active_company"] = clean_slug
        status = "active"
    elif existing_active == clean_slug:
        status = "active"
    else:
        status = "paused"

    prev_entry = registry["companies"].get(clean_slug, {})
    registry["companies"][clean_slug] = {
        "slug": clean_slug,
        "display_name": clean_name,
        "workspace_path": nfc(str(ws_root)),
        "industry_template": industry_template,
        "roster_preset": roster_preset,
        "enabled_modules": modules,
        "status": status,
        "engine_version": SCHEMA_VERSION,
        "created_at": prev_entry.get("created_at", now),
        "last_switched_at": now if status == "active" else prev_entry.get("last_switched_at"),
    }
    _write_json_atomic(_registry_file_path(), registry)

    return {
        "ok": True,
        "slug": clean_slug,
        "display_name": clean_name,
        "workspace_path": nfc(str(ws_root)),
        "industry_template": industry_template,
        "roster_preset": roster_preset,
        "enabled_modules": modules,
        "engine_root": str(eng_root),
        "status": status,
        "active_company": registry["active_company"],
        "secret_env_path": str(secret_path),
    }


def switch_active_company(slug: str) -> dict[str, Any]:
    """Checkpoint the previously active company's WAL, pause it, and activate `slug`."""
    clean_slug = _validate_slug(slug)
    registry = _load_registry()
    companies = registry["companies"]
    if clean_slug not in companies:
        raise KeyError(f"Company workspace not registered: {clean_slug}")

    prev_slug = registry.get("active_company")
    wal_checkpointed = False
    if prev_slug and prev_slug != clean_slug and prev_slug in companies:
        prev_ws = Path(companies[prev_slug]["workspace_path"])
        wal_checkpointed = _checkpoint_workspace_wal(prev_ws)
        companies[prev_slug]["status"] = "paused"

    for other_slug, entry in companies.items():
        if other_slug != clean_slug and isinstance(entry, dict):
            entry["status"] = "paused"

    now = _now_iso()
    target = companies[clean_slug]
    target["status"] = "active"
    target["last_switched_at"] = now
    registry["active_company"] = clean_slug
    _write_json_atomic(_registry_file_path(), registry)

    return {
        "ok": True,
        "active_company": clean_slug,
        "previous_company": prev_slug,
        "workspace_path": target["workspace_path"],
        "secret_env_path": str(get_company_secret_env_path(clean_slug)),
        "wal_checkpointed": wal_checkpointed,
    }


def pause_active_company() -> dict[str, Any]:
    """Checkpoint the active company's WAL, mark it paused, and clear `active_company`."""
    registry = _load_registry()
    companies = registry["companies"]
    prev_slug = registry.get("active_company")
    wal_checkpointed = False

    if prev_slug and prev_slug in companies:
        prev_ws = Path(companies[prev_slug]["workspace_path"])
        wal_checkpointed = _checkpoint_workspace_wal(prev_ws)
        companies[prev_slug]["status"] = "paused"

    registry["active_company"] = None
    _write_json_atomic(_registry_file_path(), registry)

    return {
        "ok": True,
        "active_company": None,
        "previous_company": prev_slug,
        "wal_checkpointed": wal_checkpointed,
    }


def list_registered_companies() -> dict[str, Any]:
    """Return the parsed host registry (`engine_root`, `active_company`, `companies`)."""
    return _load_registry()
