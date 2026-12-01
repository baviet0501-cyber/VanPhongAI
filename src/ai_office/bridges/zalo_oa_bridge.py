"""
Zalo OA v3 & ZBS 2026 Bridge + OS-Mutex Single-Use Token Vault (`ai_office.bridges.zalo_oa_bridge`)
==================================================================================================
1. `verify_zalo_webhook_signature`: Verifies `X-ZEvent-Signature: mac=<sha256(appId+raw+ts+secret)>`
   while preserving 64-bit+ Zalo `user_id`/`msg_id` strings without IEEE-754 float truncation.
2. `ZaloAtomicTokenVault`: Protects Zalo OAuth v4 **Single-Use Refresh Tokens** across concurrent
   multi-process workers via `fcntl.flock` + SQLite WAL + webhook event deduplication.
3. `build_zbs_2026_template_payload`: Enforces 2026 Zalo Business Solutions (ZBS) rules (Tag 2
   Customer Care vs Tag 3 Promotion Business-Box / `< 0.1%` daily report guardrail).
4. `handle_zalo_ceo_command`: Allows authorized CEO Zalo UID to approve/reject Red-Lane items via
   `#duyet DEC-001` / `#sua DEC-001 <ghi chú>` / `#bacbo DEC-001`.
"""

from __future__ import annotations

from contextlib import contextmanager
import hashlib
import hmac
import json
import re
import sqlite3
import time
from pathlib import Path
from typing import Any, Callable, Iterator

try:
    import fcntl
except ImportError:  # Windows
    fcntl = None  # type: ignore[assignment]
    import msvcrt

from ..text_vn import nfc
from .decision_writer import apply_ceo_decision_to_blackboard


@contextmanager
def _exclusive_file_lock(lock_path: str) -> Iterator[None]:
    with open(lock_path, "a+b") as lf:
        if fcntl is not None:
            fcntl.flock(lf.fileno(), fcntl.LOCK_EX)
            try:
                yield
            finally:
                fcntl.flock(lf.fileno(), fcntl.LOCK_UN)
        else:
            lf.seek(0)
            msvcrt.locking(lf.fileno(), msvcrt.LK_LOCK, 1)
            try:
                yield
            finally:
                lf.seek(0)
                msvcrt.locking(lf.fileno(), msvcrt.LK_UNLCK, 1)

ZALO_CEO_CMD_RE = re.compile(
    r"^#(duyet|duyệt|sua|sửa|bacbo|huy)\s+([A-Za-z0-9_-]+)(?:\s+(.*))?$",
    flags=re.IGNORECASE,
)


def verify_zalo_webhook_signature(
    app_id: str,
    raw_body: bytes,
    oa_secret_key: str,
    header_signature: str,
) -> tuple[bool, dict[str, Any]]:
    raw_str = raw_body.decode("utf-8")
    payload: dict[str, Any] = json.loads(raw_str, parse_int=lambda s: s if len(s) > 15 else int(s))
    timestamp = str(payload.get("timestamp", ""))
    if not timestamp:
        return False, {}

    expected_input = f"{app_id}{raw_str}{timestamp}{oa_secret_key}".encode("utf-8")
    expected_hash = hashlib.sha256(expected_input).hexdigest()
    clean_sig = header_signature.removeprefix("mac=").strip()
    return hmac.compare_digest(expected_hash, clean_sig), payload


class ZaloAtomicTokenVault:
    """Multi-process safe vault (`fcntl.flock` + SQLite WAL) for Zalo OAuth v4 Single-Use Refresh Tokens."""

    def __init__(self, db_path: Path | str) -> None:
        self.db_path = str(db_path)
        self.lock_path = f"{self.db_path}.lock"
        Path(self.db_path).parent.mkdir(parents=True, exist_ok=True)
        self._init_db()

    def _init_db(self) -> None:
        with sqlite3.connect(self.db_path, timeout=15.0) as conn:
            conn.execute("PRAGMA journal_mode=WAL;")
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS zalo_tokens (
                    oa_id TEXT PRIMARY KEY,
                    access_token TEXT NOT NULL,
                    refresh_token TEXT NOT NULL,
                    expires_at INTEGER NOT NULL,
                    updated_at INTEGER NOT NULL
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS webhook_dedup (
                    event_key TEXT PRIMARY KEY,
                    received_at INTEGER NOT NULL
                )
                """
            )
            conn.commit()

    def seed_initial_tokens(
        self,
        *,
        oa_id: str,
        access_token: str,
        refresh_token: str,
        expires_at: int,
    ) -> None:
        with _exclusive_file_lock(self.lock_path):
            with sqlite3.connect(self.db_path, timeout=15.0) as conn:
                conn.execute(
                    """
                    INSERT OR REPLACE INTO zalo_tokens (oa_id, access_token, refresh_token, expires_at, updated_at)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (oa_id, access_token, refresh_token, int(expires_at), int(time.time())),
                )
                conn.commit()

    def get_valid_access_token(
        self,
        oa_id: str,
        refresh_fn: Callable[[str], tuple[str, str, int]],
    ) -> str:
        with _exclusive_file_lock(self.lock_path):
            with sqlite3.connect(self.db_path, timeout=15.0) as conn:
                row = conn.execute(
                    "SELECT access_token, refresh_token, expires_at FROM zalo_tokens WHERE oa_id = ?",
                    (oa_id,),
                ).fetchone()
                if not row:
                    raise RuntimeError(f"Chưa khởi tạo token Zalo cho OA `{oa_id}`")

                access_token, refresh_token, expires_at = row
                now = int(time.time())
                # Refresh proactively 1h before Zalo's 25h access_token expiry
                if now < int(expires_at) - 3600:
                    return str(access_token)

                new_access, new_refresh, expires_in = refresh_fn(str(refresh_token))
                conn.execute(
                    """
                    UPDATE zalo_tokens
                    SET access_token = ?, refresh_token = ?, expires_at = ?, updated_at = ?
                    WHERE oa_id = ?
                    """,
                    (new_access, new_refresh, now + int(expires_in), now, oa_id),
                )
                conn.commit()
                return str(new_access)

    def register_webhook_event_once(self, event_key: str) -> bool:
        with sqlite3.connect(self.db_path, timeout=15.0) as conn:
            cur = conn.execute(
                "INSERT OR IGNORE INTO webhook_dedup (event_key, received_at) VALUES (?, ?)",
                (str(event_key), int(time.time())),
            )
            conn.commit()
            return cur.rowcount == 1


def build_zbs_2026_template_payload(
    *,
    template_id: str,
    template_data: dict[str, Any],
    zbs_tag: str = "TAG_2_CUSTOMER_CARE",
    recipient_uid: str | None = None,
    recipient_phone: str | None = None,
    user_follows_oa: bool = False,
    current_daily_report_rate_pct: float = 0.0,
) -> dict[str, Any]:
    """
    Build compliant Zalo ZBS Template Message (2026 unified ZNS + UID standard) with
    automatic OA report-rate circuit breaker (`< 0.1%`) and Tag-3 Business Box protection.
    """
    if current_daily_report_rate_pct >= 0.1:
        raise PermissionError(
            f"[ZALO OA CIRCUIT BREAKER] Tỷ lệ báo xấu hôm nay ({current_daily_report_rate_pct:.2f}%) >= 0.1%. "
            "Tự động tạm ngưng gửi tin ZBS để bảo vệ hạng mức OA!"
        )
    if zbs_tag == "TAG_3_PROMOTION" and not user_follows_oa:
        raise PermissionError(
            "[ZALO ZBS TAG-3 GUARDRAIL] Khách chưa nhấn Follow OA: gửi Tag 3 (Hậu mãi) sẽ rơi vào Business Box "
            "và tăng nguy cơ bị báo xấu. Chỉ dùng Tag 2 xác nhận giao dịch/lịch hẹn!"
        )
    if not recipient_uid and not recipient_phone:
        raise ValueError("Phải cung cấp `recipient_uid` (ưu tiên giá rẻ) hoặc `recipient_phone`")

    clean_data = {k: nfc(str(v)) for k, v in template_data.items()}
    delivery_mode = "uid_subsidized" if recipient_uid else "phone_fallback"
    payload: dict[str, Any] = {
        "template_id": str(template_id),
        "template_data": clean_data,
        "tracking_id": f"zbs_{int(time.time())}",
        "_meta": {"zbs_tag": zbs_tag, "delivery_mode": delivery_mode},
    }
    if recipient_uid:
        payload["uid"] = str(recipient_uid)
    else:
        payload["phone"] = str(recipient_phone)
    return payload


def handle_zalo_ceo_command(
    webhook_payload: dict[str, Any],
    *,
    decisions_file: Path,
    allowed_ceo_uids: set[str],
) -> dict[str, Any]:
    sender_uid = str(webhook_payload.get("sender", {}).get("id", ""))
    if sender_uid not in allowed_ceo_uids:
        return {"ok": False, "error": "Unauthorized Zalo sender UID"}

    text = nfc(str(webhook_payload.get("message", {}).get("text", ""))).strip()
    m = ZALO_CEO_CMD_RE.match(text)
    if not m:
        return {"ok": False, "error": "Not a CEO approval command"}

    raw_cmd, decision_id, note = m.group(1).lower(), m.group(2), m.group(3) or ""
    if raw_cmd in ("duyet", "duyệt"):
        act = "approve"
    elif raw_cmd in ("sua", "sửa"):
        act = "revise"
    else:
        act = "reject"

    return apply_ceo_decision_to_blackboard(
        decisions_file,
        decision_id=decision_id,
        action=act,
        actor_name=f"CEO Zalo ({sender_uid[-4:]})",
        note=note,
    )
