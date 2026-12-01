#!/usr/bin/env python3
"""
Backward-Compatible Claude Code Hook Shim (.claude/hooks/memory_shield_hook.py)
===============================================================================
Bootstraps `REPO_ROOT/src` onto `sys.path` (so minimal subprocess environments
without `PYTHONPATH` or editable installs work cleanly on Windows/Linux/macOS)
and delegates all 9 Claude Code lifecycle hooks to `ai_office.hooks.office_hook`.
"""

from __future__ import annotations

import sys
from pathlib import Path

_REPO_ROOT = Path(__file__).resolve().parents[2]
_SRC_DIR = _REPO_ROOT / "src"
if _SRC_DIR.is_dir():
    _src_str = str(_SRC_DIR)
    if _src_str not in sys.path:
        sys.path.insert(0, _src_str)

from ai_office.hooks.office_hook import (  # noqa: E402
    MAX_INJECT_CHARS,
    extract_transcript_signals,
    get_db_brief,
    handle_post_compact,
    handle_post_tool_use,
    handle_pre_compact,
    handle_session_start,
    handle_stop,
    main,
    nfc,
    now_iso,
    process_hook_event,
    resolve_project_root,
)

__all__ = [
    "MAX_INJECT_CHARS",
    "extract_transcript_signals",
    "get_db_brief",
    "handle_post_compact",
    "handle_post_tool_use",
    "handle_pre_compact",
    "handle_session_start",
    "handle_stop",
    "main",
    "nfc",
    "now_iso",
    "process_hook_event",
    "resolve_project_root",
]

if __name__ == "__main__":
    main()
