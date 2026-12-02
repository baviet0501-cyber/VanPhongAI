# python 3.12 / src/ai_office/channel_outbox.py / stdlib sqlite3 + json-rpc 2.0
"""
SQLite WAL Channel Outbox & MCP `notifications/claude/channel` Poller (`ai_office.channel_outbox`)
==================================================================================================
Bridges Web CRM actions (`goal_submitted`, `decision_verdict`, `wiki_approved`, `task_ops_completed`)
to active `＠[CEO]` sessions inside Claude Desktop App over MCP JSON-RPC 2.0 (`stdio`).
"""

from __future__ import annotations

import datetime as dt
import json
import os
from pathlib import Path
import re
import sqlite3
import sys
import threading
import unicodedata
from typing import Any

_META_KEY_CLEAN_RE = re.compile(r"[^A-Za-z0-9_]+")


def _nfc(text: str) -> str:
    return unicodedata.normalize("NFC", text)


def _now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()


def ensure_channel_outbox_schema(conn: sqlite3.Connection) -> None:
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS channel_outbox (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            target_role TEXT NOT NULL DEFAULT 'ceo',
            event_kind TEXT NOT NULL,
            content_text TEXT NOT NULL,
            meta_json TEXT NOT NULL DEFAULT '{}',
            created_at TEXT NOT NULL,
            delivered_at TEXT
        )
        """
    )
    conn.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_channel_outbox_pending
            ON channel_outbox(target_role, delivered_at, id)
        """
    )
    conn.commit()


def sanitize_channel_meta(meta: dict[str, Any] | None, *, event_kind: str) -> dict[str, str]:
    """Enforce Claude Code `claude/channel` contract: all `meta` keys match `^[A-Za-z0-9_]+$`."""
    clean_kind = _META_KEY_CLEAN_RE.sub("_", _nfc(str(event_kind or "crm_event"))).strip("_") or "crm_event"
    cleaned: dict[str, str] = {"event_kind": clean_kind}
    for raw_k, raw_v in (meta or {}).items():
        if raw_v is None:
            continue
        safe_k = _META_KEY_CLEAN_RE.sub("_", _nfc(str(raw_k))).strip("_")
        if not safe_k:
            continue
        cleaned[safe_k] = _nfc(str(raw_v))[:240]
    return cleaned


def enqueue_channel_notification(
    conn: sqlite3.Connection,
    *,
    event_kind: str,
    content_text: str,
    meta: dict[str, Any] | None = None,
    target_role: str = "ceo",
) -> int:
    ensure_channel_outbox_schema(conn)
    clean_role = _nfc(str(target_role or "ceo")).strip().lower() or "ceo"
    clean_kind = _META_KEY_CLEAN_RE.sub("_", _nfc(str(event_kind or "crm_event"))).strip("_") or "crm_event"
    clean_content = _nfc(str(content_text or "")).strip()
    safe_meta = sanitize_channel_meta(meta, event_kind=clean_kind)
    cur = conn.execute(
        """
        INSERT INTO channel_outbox (target_role, event_kind, content_text, meta_json, created_at, delivered_at)
        VALUES (?, ?, ?, ?, ?, NULL)
        """,
        (
            clean_role,
            clean_kind,
            clean_content,
            json.dumps(safe_meta, ensure_ascii=False),
            _now_iso(),
        ),
    )
    conn.commit()
    return int(cur.lastrowid or 0)


def build_ceo_copy_command(summary: str) -> str:
    clean = _nfc(summary).strip()
    return _nfc(f"[WEB-CRM] Kiểm tra và điều phối cập nhật mới từ Trang Quản Trị: {clean}")


class ChannelOutboxPoller:
    """Thread-safe `stdio` writer & SQLite outbox poller shared across MCP entrypoints."""

    def __init__(
        self,
        *,
        db_path: Path | str,
        stdout_stream: Any = None,
        poll_interval_sec: float = 1.0,
    ) -> None:
        self.db_path_str = str(db_path)
        self._stdout = stdout_stream
        self.poll_interval_sec = max(0.1, float(poll_interval_sec))
        self._stdout_lock = threading.Lock()
        self._state_lock = threading.Lock()
        self._stop_event = threading.Event()
        self._thread: threading.Thread | None = None
        self._initialized = False
        env_role = _nfc(os.environ.get("AI_OFFICE_ROLE", "")).strip().lower()
        self._is_ceo_session = env_role in {"ceo", "executive", "chief-of-staff"}

    def _stream(self) -> Any:
        return self._stdout if self._stdout is not None else sys.stdout

    def write_jsonrpc_line(self, payload: dict[str, Any]) -> None:
        line = json.dumps(payload, ensure_ascii=False) + "\n"
        with self._stdout_lock:
            out = self._stream()
            out.write(line)
            out.flush()

    def mark_initialized(self) -> None:
        with self._state_lock:
            self._initialized = True

    def bind_department(self, department: str | None) -> None:
        dept = _nfc(str(department or "")).strip().lower()
        with self._state_lock:
            if dept in {"executive", "ceo", "chief-of-staff"}:
                self._is_ceo_session = True
            elif dept and dept != "global":
                self._is_ceo_session = False

    def is_ready(self) -> bool:
        with self._state_lock:
            return self._initialized and self._is_ceo_session

    def drain_once(self) -> int:
        if not self.is_ready():
            return 0
        if self.db_path_str == ":memory:":
            return 0
        db_file = Path(self.db_path_str)
        if not db_file.exists():
            return 0

        claimed: list[tuple[int, str, dict[str, str]]] = []
        conn = sqlite3.connect(self.db_path_str, timeout=5.0)
        conn.row_factory = sqlite3.Row
        try:
            ensure_channel_outbox_schema(conn)
            conn.execute("BEGIN IMMEDIATE")
            rows = conn.execute(
                """
                SELECT id, event_kind, content_text, meta_json
                  FROM channel_outbox
                 WHERE target_role = 'ceo' AND delivered_at IS NULL
                 ORDER BY id ASC
                 LIMIT 10
                """
            ).fetchall()
            if rows:
                now = _now_iso()
                ids = [int(r["id"]) for r in rows]
                placeholders = ",".join("?" for _ in ids)
                conn.execute(
                    f"UPDATE channel_outbox SET delivered_at = ? WHERE id IN ({placeholders})",
                    (now, *ids),
                )
                for r in rows:
                    try:
                        parsed_meta = json.loads(str(r["meta_json"] or "{}"))
                    except ValueError:
                        parsed_meta = {}
                    safe_meta = sanitize_channel_meta(
                        parsed_meta if isinstance(parsed_meta, dict) else {},
                        event_kind=str(r["event_kind"]),
                    )
                    claimed.append((int(r["id"]), _nfc(str(r["content_text"])), safe_meta))
            conn.commit()
        except Exception:  # noqa: BLE001
            try:
                conn.rollback()
            except Exception:  # noqa: BLE001
                pass
            return 0
        finally:
            conn.close()

        for _, content_text, safe_meta in claimed:
            self.write_jsonrpc_line(
                {
                    "jsonrpc": "2.0",
                    "method": "notifications/claude/channel",
                    "params": {
                        "content": content_text,
                        "meta": safe_meta,
                    },
                }
            )
        return len(claimed)

    def start_background(self) -> None:
        with self._state_lock:
            if self._thread is not None and self._thread.is_alive():
                return
            self._stop_event.clear()
            self._thread = threading.Thread(target=self._loop, name="claude-channel-outbox", daemon=True)
            self._thread.start()

    def _loop(self) -> None:
        while not self._stop_event.wait(self.poll_interval_sec):
            try:
                self.drain_once()
            except Exception:  # noqa: BLE001
                pass

    def stop(self) -> None:
        self._stop_event.set()
        t = self._thread
        if t is not None and t.is_alive():
            t.join(timeout=0.5)
