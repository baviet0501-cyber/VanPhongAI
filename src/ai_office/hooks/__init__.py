"""Cross-platform Claude Code lifecycle hooks for `ai_office`."""

from __future__ import annotations

from .office_hook import (
    MAX_INJECT_CHARS,
    _push_choreography,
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
    resolve_role_label,
    sanitize_session_id,
)

__all__ = [
    "MAX_INJECT_CHARS",
    "_push_choreography",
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
    "resolve_role_label",
    "sanitize_session_id",
]
