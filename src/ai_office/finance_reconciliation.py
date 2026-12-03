# python ~3.12 / src/ai_office/finance_reconciliation.py / Deterministic SME Statement, Reconciliation & Conversational Accountant Engine
"""
SME Cashflow, Bank Statement (SePay + CSV), & Conversational Accountant Engine
==============================================================================
Implements Option 1 (Full SME Accounting & Reconciliation Suite):
1. Captures 100% of bank/SePay inflows & outflows in `bank_statement_lines` — zero dropped
   transactions when customers omit `DH...` codes or send partial deposits (`cọc`).
2. Multi-bank CSV statement import (SePay / Vietcombank / MB / Techcombank / generic VN CSV)
   and Excel-safe UTF-8-BOM CSV export for tax accountants / MISA handoff.
3. Conversational Accountant (`13. Kế Toán & Số Liệu ROI` + human accountant notes) with
   Deterministic Adjustment Preview Cards (`Trước -> Sau`) — LLMs never mutate ledger math blindly.
4. Immutable `ledger_adjustments` audit trail recording before/after snapshots, actor, and reason.
"""

from __future__ import annotations

import csv
import hashlib
import io
import json
import re
import sqlite3
from datetime import datetime, timezone
from typing import TYPE_CHECKING, Any

from .bridges.sepay_bridge import extract_order_code_from_transfer_content
from .text_vn import nfc

if TYPE_CHECKING:
    from .office_ops import OfficeOpsEngine


def _now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def _today_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def _fmt_vnd(amount: int) -> str:
    sign = "-" if amount < 0 else ""
    return f"{sign}{abs(int(amount)):,}".replace(",", ".") + "đ"


_COST_REF_RE = re.compile(r"\bCOST[-_#]?(\d+)\b", re.IGNORECASE)
_STMT_REF_RE = re.compile(r"\bSTMT[-_#]?(\d+)\b", re.IGNORECASE)
_HASH_ID_RE = re.compile(r"#(\d+)\b")
_ORDER_REF_RE = re.compile(r"\b(DH[0-9A-Z]{3,16})\b", re.IGNORECASE)

# Matches e.g. "2tr5", "1,5 triệu", "510k", "510.000đ", "510000"
_VND_TR_COMPOUND_RE = re.compile(r"\b(\d{1,4})\s*(?:tr|triệu|trieu)\s*(\d{1,2})\b", re.IGNORECASE)
_VND_UNIT_RE = re.compile(
    r"\b(\d+(?:[.,]\d+)?)\s*(tỷ|ty|triệu|trieu|tr|nghìn|nghin|ngàn|ngan|k|đ|vnd|vnđ)\b",
    re.IGNORECASE,
)
_VND_DOT_GROUPED_RE = re.compile(r"\b(\d{1,3}(?:[.,]\d{3})+)\s*(?:đ|vnd|vnđ)?\b", re.IGNORECASE)
_VND_PLAIN_BIG_RE = re.compile(r"\b(\d{5,11})\b")


def parse_all_vnd_amounts(raw_text: str) -> list[int]:
    """Extract VND integer amounts from natural Vietnamese text deterministically."""
    # Strip reference codes first so `DH261202` or `COST-12` digits are never misread as money!
    cleaned = _ORDER_REF_RE.sub(" ", nfc(raw_text or ""))
    cleaned = _COST_REF_RE.sub(" ", cleaned)
    cleaned = _STMT_REF_RE.sub(" ", cleaned)
    cleaned = _HASH_ID_RE.sub(" ", cleaned)

    amounts: list[int] = []

    for m in _VND_TR_COMPOUND_RE.finditer(cleaned):
        millions = int(m.group(1))
        frac_str = m.group(2)
        frac_val = int(frac_str) * (100_000 if len(frac_str) == 1 else 10_000)
        amounts.append(millions * 1_000_000 + frac_val)
    cleaned = _VND_TR_COMPOUND_RE.sub(" ", cleaned)

    # Check dot-grouped thousands BEFORE decimal units (e.g. "5.100.000đ" vs "5.1tr")
    for m in _VND_DOT_GROUPED_RE.finditer(cleaned):
        digits = re.sub(r"[.,]", "", m.group(1))
        if digits.isdigit():
            val = int(digits)
            if val >= 1_000:
                amounts.append(val)
    cleaned = _VND_DOT_GROUPED_RE.sub(" ", cleaned)

    for m in _VND_UNIT_RE.finditer(cleaned):
        num_raw = m.group(1).replace(",", ".")
        unit = m.group(2).lower()
        try:
            num = float(num_raw)
        except ValueError:
            continue
        if unit in ("tỷ", "ty"):
            amounts.append(round(num * 1_000_000_000))
        elif unit in ("triệu", "trieu", "tr"):
            amounts.append(round(num * 1_000_000))
        elif unit in ("nghìn", "nghin", "ngàn", "ngan", "k"):
            amounts.append(round(num * 1_000))
        else:
            if num >= 1_000 or num == 0:
                amounts.append(round(num))
    cleaned = _VND_UNIT_RE.sub(" ", cleaned)

    for m in _VND_PLAIN_BIG_RE.finditer(cleaned):
        amounts.append(int(m.group(1)))

    return amounts


def ensure_finance_reconciliation_schema(conn: sqlite3.Connection) -> None:
    """Create statement, audit-adjustment, and accountant-chat tables + migrate legacy columns."""
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS bank_statement_lines (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            tx_ref TEXT NOT NULL UNIQUE,
            tx_date TEXT NOT NULL,
            direction TEXT NOT NULL DEFAULT 'in',
            amount_vnd INTEGER NOT NULL,
            description TEXT NOT NULL,
            counterparty TEXT NOT NULL DEFAULT '',
            bank_code TEXT NOT NULL DEFAULT 'MB',
            source TEXT NOT NULL DEFAULT 'sepay_webhook',
            reconcile_status TEXT NOT NULL DEFAULT 'unmatched',
            matched_order_code TEXT,
            matched_cost_id INTEGER,
            accountant_note TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS ledger_adjustments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            target_type TEXT NOT NULL,
            target_ref TEXT NOT NULL,
            action_type TEXT NOT NULL,
            before_json TEXT NOT NULL,
            after_json TEXT NOT NULL,
            reason TEXT NOT NULL,
            actor_name TEXT NOT NULL DEFAULT 'Chủ doanh nghiệp',
            decision_id TEXT,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS accountant_messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            sender_role TEXT NOT NULL,
            sender_name TEXT NOT NULL,
            message_text TEXT NOT NULL,
            linked_ref TEXT,
            proposal_json TEXT,
            proposal_status TEXT NOT NULL DEFAULT 'none',
            created_at TEXT NOT NULL
        );
        """
    )

    order_cols = {str(r[1]) for r in conn.execute("PRAGMA table_info(orders_ledger)").fetchall()}
    for col_name, ddl in (
        ("customer_name", "TEXT NOT NULL DEFAULT ''"),
        ("paid_amount_vnd", "INTEGER NOT NULL DEFAULT 0"),
        ("accountant_note", "TEXT NOT NULL DEFAULT ''"),
    ):
        if col_name not in order_cols:
            conn.execute(f"ALTER TABLE orders_ledger ADD COLUMN {col_name} {ddl}")

    cost_cols = {str(r[1]) for r in conn.execute("PRAGMA table_info(cost_entries)").fetchall()}
    for col_name, ddl in (
        ("status", "TEXT NOT NULL DEFAULT 'active'"),
        ("accountant_note", "TEXT NOT NULL DEFAULT ''"),
        ("evidence_ref", "TEXT NOT NULL DEFAULT ''"),
    ):
        if col_name not in cost_cols:
            conn.execute(f"ALTER TABLE cost_entries ADD COLUMN {col_name} {ddl}")

    # Backfill `paid_amount_vnd` on already-verified orders
    conn.execute(
        """
        UPDATE orders_ledger
        SET paid_amount_vnd = amount_vnd
        WHERE payment_status = 'paid_verified' AND paid_amount_vnd = 0
        """
    )

    msg_count = int(conn.execute("SELECT COUNT(*) FROM accountant_messages").fetchone()[0])
    if msg_count == 0:
        conn.execute(
            """
            INSERT INTO accountant_messages (
                sender_role, sender_name, message_text, linked_ref, proposal_json, proposal_status, created_at
            ) VALUES (?, ?, ?, NULL, NULL, 'none', ?)
            """,
            (
                "so-lieu",
                "13. Kế Toán & Số Liệu ROI",
                (
                    "Xin chào! Tôi trực đối soát sao kê & sổ dòng tiền tại đây. "
                    "Bạn có thể bấm chọn bất kỳ dòng Thu/Chi/Sao kê bên trái hoặc nhắn trực tiếp "
                    "(VD: 'Sửa khoản chi COST-1 xuống 510k do nhập nhầm', 'Khớp sao kê STMT-1 vào đơn DH...', "
                    "hoặc 'Giải thích vì sao đang âm tiền?') — tôi sẽ lập Phiếu xem trước để bạn xác nhận."
                ),
                _now_iso(),
            ),
        )

    conn.commit()


def record_statement_and_reconcile_inflow(
    ops_engine: OfficeOpsEngine,
    *,
    tx_ref: str,
    amount_vnd: int,
    description: str,
    tx_date: str | None = None,
    counterparty: str = "",
    bank_code: str = "MB",
    source: str = "sepay_webhook",
    direction: str = "in",
) -> dict[str, Any]:
    """
    Persist a bank statement line idempotently and reconcile against `orders_ledger`:
    - Exact / full payment (`>= order.amount_vnd`) -> `paid_verified` (`reconcile_status='matched'`)
    - Partial payment (`0 < incoming < order.amount_vnd`) -> `partial_deposit` (`reconcile_status='partial_matched'`)
    - Missing or unknown `DH...` -> kept safely as `reconcile_status='unmatched'` (NEVER dropped!)
    """
    conn = ops_engine.conn
    clean_ref = nfc(tx_ref).strip()
    if not clean_ref:
        return {"ok": False, "error": "Missing sepay transaction id"}

    dup_order = conn.execute(
        "SELECT order_code FROM orders_ledger WHERE sepay_tx_id = ?", (clean_ref,)
    ).fetchone()
    if dup_order:
        return {"ok": True, "idempotent_replay": True, "order_code": dup_order["order_code"]}

    existing_stmt = conn.execute(
        "SELECT id, reconcile_status, matched_order_code FROM bank_statement_lines WHERE tx_ref = ?",
        (clean_ref,),
    ).fetchone()
    if existing_stmt:
        return {
            "ok": existing_stmt["reconcile_status"] == "matched",
            "idempotent_replay": True,
            "statement_line_id": int(existing_stmt["id"]),
            "reconcile_status": str(existing_stmt["reconcile_status"]),
            "order_code": existing_stmt["matched_order_code"],
        }

    desc_nfc = nfc(description or "").strip()
    date_val = (tx_date or "").strip() or _today_iso()
    amt = abs(int(amount_vnd))
    dir_norm = "out" if str(direction).lower() in ("out", "debit", "chi") else "in"
    now = _now_iso()

    if dir_norm == "out":
        cur = conn.execute(
            """
            INSERT INTO bank_statement_lines (
                tx_ref, tx_date, direction, amount_vnd, description, counterparty, bank_code, source,
                reconcile_status, created_at
            ) VALUES (?, ?, 'out', ?, ?, ?, ?, ?, 'unmatched', ?)
            """,
            (clean_ref, date_val, amt, desc_nfc, nfc(counterparty), bank_code.upper(), source, now),
        )
        conn.commit()
        return {
            "ok": False,
            "error": "Outbound bank transfer recorded for expense matching",
            "statement_line_id": int(cur.lastrowid or 0),
            "reconcile_status": "unmatched",
        }

    order_code = extract_order_code_from_transfer_content(desc_nfc)
    if not order_code:
        cur = conn.execute(
            """
            INSERT INTO bank_statement_lines (
                tx_ref, tx_date, direction, amount_vnd, description, counterparty, bank_code, source,
                reconcile_status, accountant_note, created_at
            ) VALUES (?, ?, 'in', ?, ?, ?, ?, ?, 'unmatched', ?, ?)
            """,
            (
                clean_ref,
                date_val,
                amt,
                desc_nfc,
                nfc(counterparty),
                bank_code.upper(),
                source,
                "Thiếu mã đơn DH trong nội dung chuyển khoản — chờ Kế toán khớp lệnh",
                now,
            ),
        )
        conn.commit()
        return {
            "ok": False,
            "error": "No DH order code found in transfer content",
            "statement_line_id": int(cur.lastrowid or 0),
            "reconcile_status": "unmatched",
        }

    row = conn.execute("SELECT * FROM orders_ledger WHERE order_code = ?", (order_code,)).fetchone()
    if not row:
        cur = conn.execute(
            """
            INSERT INTO bank_statement_lines (
                tx_ref, tx_date, direction, amount_vnd, description, counterparty, bank_code, source,
                reconcile_status, accountant_note, created_at
            ) VALUES (?, ?, 'in', ?, ?, ?, ?, ?, 'unmatched', ?, ?)
            """,
            (
                clean_ref,
                date_val,
                amt,
                desc_nfc,
                nfc(counterparty),
                bank_code.upper(),
                source,
                f"Không tìm thấy mã đơn {order_code} trên sổ — chờ kiểm tra",
                now,
            ),
        )
        conn.commit()
        return {
            "ok": False,
            "error": f"Order {order_code} not found",
            "statement_line_id": int(cur.lastrowid or 0),
            "reconcile_status": "unmatched",
        }

    expected_amt = int(row["amount_vnd"])
    prev_paid = int(row["paid_amount_vnd"] or 0)
    new_total_paid = prev_paid + amt

    if new_total_paid < expected_amt:
        cur = conn.execute(
            """
            INSERT INTO bank_statement_lines (
                tx_ref, tx_date, direction, amount_vnd, description, counterparty, bank_code, source,
                reconcile_status, matched_order_code, accountant_note, created_at
            ) VALUES (?, ?, 'in', ?, ?, ?, ?, ?, 'partial_matched', ?, ?, ?)
            """,
            (
                clean_ref,
                date_val,
                amt,
                desc_nfc,
                nfc(counterparty),
                bank_code.upper(),
                source,
                order_code,
                f"Đã thu cọc {_fmt_vnd(new_total_paid)} / {_fmt_vnd(expected_amt)}",
                now,
            ),
        )
        conn.execute(
            """
            UPDATE orders_ledger
            SET payment_status = 'partial_deposit', paid_amount_vnd = ?
            WHERE order_code = ?
            """,
            (new_total_paid, order_code),
        )
        conn.commit()
        return {
            "ok": False,
            "error": f"Underpaid: received {amt}, expected {expected_amt}",
            "partial_deposit_recorded": True,
            "statement_line_id": int(cur.lastrowid or 0),
            "reconcile_status": "partial_matched",
            "order_code": order_code,
        }

    # Full payment verified!
    cur = conn.execute(
        """
        INSERT INTO bank_statement_lines (
            tx_ref, tx_date, direction, amount_vnd, description, counterparty, bank_code, source,
            reconcile_status, matched_order_code, accountant_note, created_at
        ) VALUES (?, ?, 'in', ?, ?, ?, ?, ?, 'matched', ?, 'Đã khớp tự động 100%', ?)
        """,
        (
            clean_ref,
            date_val,
            amt,
            desc_nfc,
            nfc(counterparty),
            bank_code.upper(),
            source,
            order_code,
            now,
        ),
    )
    conn.execute(
        """
        UPDATE orders_ledger
        SET payment_status = 'paid_verified',
            paid_amount_vnd = ?,
            sepay_tx_id = COALESCE(sepay_tx_id, ?),
            paid_at = ?
        WHERE order_code = ?
        """,
        (new_total_paid, clean_ref, now, order_code),
    )
    conn.commit()
    ops_engine.emit_choreography(
        event_type="order_paid_verified",
        from_slug="tech-payment-guardian",
        to_slug="finance-roi-auditor",
        bubble_text=f"SePay báo tiền về đơn {order_code} (+{amt:,}đ) → Giao hàng & ghi sổ!",
        badge_tone="success",
    )
    return {
        "ok": True,
        "idempotent_replay": False,
        "statement_line_id": int(cur.lastrowid or 0),
        "reconcile_status": "matched",
        "order_code": order_code,
        "amount_vnd": amt,
    }


def get_finance_ledger_snapshot(ops_engine: OfficeOpsEngine) -> dict[str, Any]:
    """Return full two-way ledger, bank statement lines, audit adjustments, and accountant chat."""
    conn = ops_engine.conn

    orders_raw = conn.execute(
        "SELECT * FROM orders_ledger ORDER BY id DESC LIMIT 1000"
    ).fetchall()
    costs_raw = conn.execute(
        "SELECT * FROM cost_entries ORDER BY id DESC LIMIT 1000"
    ).fetchall()
    stmts_raw = conn.execute(
        "SELECT * FROM bank_statement_lines ORDER BY id DESC LIMIT 1000"
    ).fetchall()
    adjs_raw = conn.execute(
        "SELECT * FROM ledger_adjustments ORDER BY id DESC LIMIT 1000"
    ).fetchall()
    msgs_raw = conn.execute(
        """
        SELECT * FROM (
            SELECT * FROM accountant_messages ORDER BY id DESC LIMIT 200
        ) recent_msgs
        ORDER BY id ASC
        """
    ).fetchall()

    orders = [
        {
            "id": int(r["id"]),
            "ref": str(r["order_code"]),
            "order_code": str(r["order_code"]),
            "customer_name": str(r["customer_name"] or ""),
            "product_name": str(r["product_name"]),
            "amount_vnd": int(r["amount_vnd"]),
            "paid_amount_vnd": int(r["paid_amount_vnd"] or 0),
            "payment_status": str(r["payment_status"]),
            "source_channel": str(r["source_channel"] or ""),
            "sepay_tx_id": r["sepay_tx_id"],
            "accountant_note": str(r["accountant_note"] or ""),
            "paid_at": r["paid_at"],
            "created_at": str(r["created_at"]),
        }
        for r in orders_raw
    ]

    costs = [
        {
            "id": int(r["id"]),
            "ref": f"COST-{int(r['id'])}",
            "cost_date": str(r["cost_date"]),
            "title": str(r["title"]),
            "cost_group": str(r["cost_group"]),
            "agent_slug": str(r["agent_slug"]),
            "amount_vnd": int(r["amount_vnd"]),
            "cost_type": str(r["cost_type"]),
            "status": str(r["status"] or "active"),
            "note": str(r["note"] or ""),
            "accountant_note": str(r["accountant_note"] or ""),
            "evidence_ref": str(r["evidence_ref"] or ""),
            "created_at": str(r["created_at"]),
        }
        for r in costs_raw
    ]

    statement_lines = [
        {
            "id": int(r["id"]),
            "ref": f"STMT-{int(r['id'])}",
            "tx_ref": str(r["tx_ref"]),
            "tx_date": str(r["tx_date"]),
            "direction": str(r["direction"]),
            "amount_vnd": int(r["amount_vnd"]),
            "description": str(r["description"]),
            "counterparty": str(r["counterparty"] or ""),
            "bank_code": str(r["bank_code"] or "MB"),
            "source": str(r["source"] or "sepay_webhook"),
            "reconcile_status": str(r["reconcile_status"]),
            "matched_order_code": r["matched_order_code"],
            "matched_cost_id": r["matched_cost_id"],
            "accountant_note": str(r["accountant_note"] or ""),
            "created_at": str(r["created_at"]),
        }
        for r in stmts_raw
    ]

    adjustments = []
    for r in adjs_raw:
        try:
            before_obj = json.loads(r["before_json"] or "{}")
        except json.JSONDecodeError:
            before_obj = {}
        try:
            after_obj = json.loads(r["after_json"] or "{}")
        except json.JSONDecodeError:
            after_obj = {}
        adjustments.append(
            {
                "id": int(r["id"]),
                "target_type": str(r["target_type"]),
                "target_ref": str(r["target_ref"]),
                "action_type": str(r["action_type"]),
                "before": before_obj,
                "after": after_obj,
                "reason": str(r["reason"]),
                "actor_name": str(r["actor_name"]),
                "decision_id": r["decision_id"],
                "created_at": str(r["created_at"]),
            }
        )

    messages = []
    for r in msgs_raw:
        proposal_obj = None
        if r["proposal_json"]:
            try:
                proposal_obj = json.loads(r["proposal_json"])
            except json.JSONDecodeError:
                proposal_obj = None
        messages.append(
            {
                "id": int(r["id"]),
                "sender_role": str(r["sender_role"]),
                "sender_name": str(r["sender_name"]),
                "message_text": str(r["message_text"]),
                "linked_ref": r["linked_ref"],
                "proposal": proposal_obj,
                "proposal_status": str(r["proposal_status"] or "none"),
                "created_at": str(r["created_at"]),
            }
        )

    rev_row = conn.execute(
        """
        SELECT
            COALESCE(SUM(CASE WHEN payment_status = 'paid_verified'
                THEN CASE WHEN COALESCE(paid_amount_vnd, 0) > 0 THEN paid_amount_vnd ELSE amount_vnd END
                ELSE 0 END), 0) AS verified_rev,
            COALESCE(SUM(CASE WHEN payment_status = 'partial_deposit'
                THEN COALESCE(paid_amount_vnd, 0) ELSE 0 END), 0) AS deposit_rev,
            COALESCE(SUM(CASE WHEN payment_status IN ('pending', 'partial_deposit')
                THEN 1 ELSE 0 END), 0) AS pending_cnt
        FROM orders_ledger
        """
    ).fetchone()
    cost_row = conn.execute(
        """
        SELECT COALESCE(SUM(amount_vnd), 0) AS active_cost
        FROM cost_entries
        WHERE COALESCE(status, 'active') != 'voided'
        """
    ).fetchone()
    stmt_row = conn.execute(
        """
        SELECT
            COALESCE(SUM(CASE WHEN reconcile_status = 'unmatched' THEN 1 ELSE 0 END), 0) AS unmatched_cnt,
            COALESCE(SUM(CASE WHEN reconcile_status = 'unmatched' AND direction = 'in'
                THEN amount_vnd ELSE 0 END), 0) AS unmatched_inflow
        FROM bank_statement_lines
        """
    ).fetchone()
    adj_cnt_row = conn.execute(
        "SELECT COUNT(*) AS cnt FROM ledger_adjustments"
    ).fetchone()

    verified_rev = int(rev_row["verified_rev"] if rev_row else 0)
    deposit_rev = int(rev_row["deposit_rev"] if rev_row else 0)
    pending_orders_cnt = int(rev_row["pending_cnt"] if rev_row else 0)
    active_cost = int(cost_row["active_cost"] if cost_row else 0)
    unmatched_cnt = int(stmt_row["unmatched_cnt"] if stmt_row else 0)
    unmatched_inflow_vnd = int(stmt_row["unmatched_inflow"] if stmt_row else 0)
    total_adjs_cnt = int(adj_cnt_row["cnt"] if adj_cnt_row else 0)

    return {
        "ok": True,
        "summary": {
            "net_revenue_vnd": verified_rev,
            "deposit_received_vnd": deposit_rev,
            "total_cost_vnd": active_cost,
            "net_profit_vnd": verified_rev - active_cost,
            "unmatched_count": unmatched_cnt,
            "unmatched_inflow_vnd": unmatched_inflow_vnd,
            "pending_orders_count": pending_orders_cnt,
            "adjustments_count": total_adjs_cnt,
        },
        "statement_lines": statement_lines,
        "orders": orders,
        "costs": costs,
        "adjustments": adjustments,
        "messages": messages,
    }


def _pick_col(row: dict[str, str], aliases: tuple[str, ...]) -> str:
    for k, v in row.items():
        norm_k = re.sub(r"[\s_-]+", "_", nfc(k or "").strip().lower())
        if norm_k in aliases and v is not None:
            return str(v).strip()
    return ""


def _parse_csv_number(raw: str) -> int:
    if not raw:
        return 0
    s = raw.strip().replace(" ", "").replace("đ", "").replace("Đ", "").replace("VND", "").replace("vnđ", "")
    negative = s.startswith("-") or (s.startswith("(") and s.endswith(")"))
    s = s.strip("-+()")
    # Remove thousands separators (`.` or `,` when followed by 3 digits)
    if re.fullmatch(r"\d{1,3}([.,]\d{3})+([.,]\d{1,2})?", s):
        if "." in s and "," in s:
            # Determine decimal separator by whichever comes last
            if s.rfind(",") > s.rfind("."):
                s = s.split(",")[0].replace(".", "")
            else:
                s = s.split(".")[0].replace(",", "")
        else:
            sep = "." if "." in s else ","
            parts = s.split(sep)
            if len(parts[-1]) == 3:
                s = "".join(parts)
            else:
                s = "".join(parts[:-1])
    else:
        s = re.sub(r"[^\d]", "", s)
    val = int(s) if s.isdigit() else 0
    return -val if negative else val


def import_bank_statement_csv_text(
    ops_engine: OfficeOpsEngine,
    *,
    csv_text: str,
    bank_code: str = "MB",
) -> dict[str, Any]:
    """Import bank/SePay CSV statement lines and auto-reconcile against pending orders."""
    clean_csv = nfc(csv_text or "").lstrip("\ufeff").strip()
    if not clean_csv:
        return {"ok": False, "error": "Nội dung file CSV trống"}

    first_line = clean_csv.splitlines()[0] if clean_csv.splitlines() else ""
    delimiter = ";" if first_line.count(";") > first_line.count(",") else ","
    reader = csv.DictReader(io.StringIO(clean_csv), delimiter=delimiter)

    imported = 0
    matched = 0
    partial = 0
    unmatched = 0
    duplicates = 0

    for idx, raw_row in enumerate(reader, start=1):
        row = {str(k or ""): str(v or "") for k, v in raw_row.items()}
        desc = _pick_col(
            row,
            (
                "noi_dung",
                "nội_dung",
                "dien_giai",
                "diễn_giải",
                "description",
                "content",
                "transaction_content",
                "memo",
            ),
        )
        tx_date = _pick_col(
            row,
            ("ngay", "ngày", "ngay_gd", "ngày_gd", "transaction_date", "date", "created_at"),
        ) or _today_iso()
        counterparty = _pick_col(
            row, ("doi_ung", "đối_ứng", "khach_hang", "counterparty", "sender", "account_name")
        )
        tx_ref = _pick_col(
            row, ("ma_gd", "mã_gd", "id", "sepay_tx_id", "reference", "tx_ref", "ref")
        )

        amt_in_str = _pick_col(
            row, ("tien_vao", "tiền_vào", "so_tien_vao", "credit", "amount_in", "inflow")
        )
        amt_out_str = _pick_col(
            row, ("tien_ra", "tiền_ra", "so_tien_ra", "debit", "amount_out", "outflow")
        )
        amt_single_str = _pick_col(
            row, ("so_tien", "số_tiền", "transferamount", "amount", "amount_vnd")
        )
        dir_col = _pick_col(row, ("loai", "loại", "direction", "transfertype", "type")).lower()

        amt_in = abs(_parse_csv_number(amt_in_str))
        amt_out = abs(_parse_csv_number(amt_out_str))
        amt_single = _parse_csv_number(amt_single_str)

        if amt_in > 0:
            direction = "in"
            amount = amt_in
        elif amt_out > 0:
            direction = "out"
            amount = amt_out
        elif amt_single != 0:
            if amt_single < 0 or dir_col in ("out", "debit", "chi", "tiền ra", "tien ra"):
                direction = "out"
            else:
                direction = "in"
            amount = abs(amt_single)
        else:
            continue

        if not tx_ref:
            digest = hashlib.sha1(
                f"{tx_date}|{direction}|{amount}|{desc}|{idx}".encode("utf-8")
            ).hexdigest()[:12]
            tx_ref = f"CSV-{digest.upper()}"

        res = record_statement_and_reconcile_inflow(
            ops_engine,
            tx_ref=tx_ref,
            amount_vnd=amount,
            description=desc or f"Giao dịch sao kê #{idx}",
            tx_date=tx_date[:10],
            counterparty=counterparty,
            bank_code=bank_code,
            source="csv_import",
            direction=direction,
        )
        if res.get("idempotent_replay"):
            duplicates += 1
            continue

        imported += 1
        st = res.get("reconcile_status")
        if st == "matched":
            matched += 1
        elif st == "partial_matched":
            partial += 1
        else:
            unmatched += 1

    summary_msg = (
        f"Đã nhập sao kê CSV ({imported} giao dịch mới, bỏ qua {duplicates} dòng trùng): "
        f"Khớp đủ {matched} đơn · Thu cọc một phần {partial} đơn · "
        f"Còn {unmatched} khoản chưa rõ mã cần kiểm tra."
    )
    ops_engine.conn.execute(
        """
        INSERT INTO accountant_messages (
            sender_role, sender_name, message_text, linked_ref, proposal_json, proposal_status, created_at
        ) VALUES ('so-lieu', '13. Kế Toán & Số Liệu ROI', ?, NULL, NULL, 'none', ?)
        """,
        (summary_msg, _now_iso()),
    )
    ops_engine.conn.commit()
    ops_engine.compute_finance_and_bot_roi()

    return {
        "ok": True,
        "imported": imported,
        "matched": matched,
        "partial_matched": partial,
        "unmatched": unmatched,
        "duplicates_skipped": duplicates,
        "summary_message": summary_msg,
    }


def export_finance_ledger_csv_bytes(ops_engine: OfficeOpsEngine) -> bytes:
    """Export unified UTF-8-BOM CSV for Excel / MISA / tax accountant reconciliation."""
    snap = get_finance_ledger_snapshot(ops_engine)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "Ngày ghi nhận",
            "Mã chứng từ",
            "Phân loại",
            "Nhóm nghiệp vụ",
            "Diễn giải chi tiết",
            "Khách hàng / Phụ trách",
            "Số tiền (VNĐ)",
            "Đã thực thu (VNĐ)",
            "Trạng thái đối soát",
            "Ghi chú Kế toán",
        ]
    )

    STATUS_VI = {
        "paid_verified": "Đã thu đủ (SePay/Sao kê)",
        "partial_deposit": "Đã thu cọc một phần",
        "pending": "Chờ khách chuyển khoản",
        "voided": "Đã hủy bút toán",
        "matched": "Sao kê đã khớp đơn",
        "partial_matched": "Sao kê khớp tiền cọc",
        "unmatched": "Chờ kế toán khớp lệnh",
        "ignored": "Đã bỏ qua",
        "active": "Chi phí hợp lệ",
    }

    for s in snap["statement_lines"]:
        signed_amt = int(s["amount_vnd"]) if s["direction"] == "in" else -int(s["amount_vnd"])
        writer.writerow(
            [
                s["tx_date"],
                s["ref"],
                "Sao kê Tiền vào" if s["direction"] == "in" else "Sao kê Tiền ra",
                f"Ngân hàng {s['bank_code']}",
                s["description"],
                s["counterparty"] or (s["matched_order_code"] or ""),
                signed_amt,
                int(s["amount_vnd"]) if s["direction"] == "in" else 0,
                STATUS_VI.get(s["reconcile_status"], s["reconcile_status"]),
                s["accountant_note"],
            ]
        )

    for o in snap["orders"]:
        writer.writerow(
            [
                o["created_at"][:10],
                o["order_code"],
                "Đơn bán hàng VietQR",
                o["source_channel"],
                o["product_name"],
                o["customer_name"],
                int(o["amount_vnd"]),
                int(o["paid_amount_vnd"]),
                STATUS_VI.get(o["payment_status"], o["payment_status"]),
                o["accountant_note"],
            ]
        )

    for c in snap["costs"]:
        writer.writerow(
            [
                c["cost_date"],
                c["ref"],
                "Phiếu chi vận hành",
                c["cost_group"],
                c["title"],
                c["agent_slug"],
                -int(c["amount_vnd"]) if c["status"] != "voided" else 0,
                0,
                STATUS_VI.get(c["status"], c["status"]),
                c["accountant_note"] or c["note"],
            ]
        )

    return ("\ufeff" + buf.getvalue()).encode("utf-8")


def _resolve_target_from_context(
    conn: sqlite3.Connection,
    text: str,
    linked_ref: str | None,
) -> tuple[str | None, str | None, sqlite3.Row | None]:
    """Identify `(target_type, target_ref, row)` from explicit ref or text."""
    combined = f"{linked_ref or ''} {text}".strip()

    cost_m = _COST_REF_RE.search(combined)
    if cost_m:
        cid = int(cost_m.group(1))
        row = conn.execute("SELECT * FROM cost_entries WHERE id = ?", (cid,)).fetchone()
        if row:
            return "cost", f"COST-{cid}", row

    stmt_m = _STMT_REF_RE.search(combined)
    if stmt_m:
        sid = int(stmt_m.group(1))
        row = conn.execute("SELECT * FROM bank_statement_lines WHERE id = ?", (sid,)).fetchone()
        if row:
            return "statement", f"STMT-{sid}", row

    order_m = _ORDER_REF_RE.search(combined)
    if order_m:
        ocode = order_m.group(1).upper()
        row = conn.execute("SELECT * FROM orders_ledger WHERE order_code = ?", (ocode,)).fetchone()
        if row:
            return "order", ocode, row

    # Natural-language fallback: e.g. "khoản chi Quảng cáo" or latest unmatched statement
    lower = text.lower()
    if any(k in lower for k in ("sao kê", "khoản treo", "chuyển khoản", "tiền cọc", "khớp")):
        stmt_row = conn.execute(
            "SELECT * FROM bank_statement_lines WHERE reconcile_status = 'unmatched' ORDER BY id DESC LIMIT 1"
        ).fetchone()
        if stmt_row:
            return "statement", f"STMT-{int(stmt_row['id'])}", stmt_row

    if any(k in lower for k in ("khoản chi", "chi phí", "quảng cáo", "ads", "sửa", "điều chỉnh", "hủy")):
        cost_row = conn.execute(
            "SELECT * FROM cost_entries WHERE status != 'voided' ORDER BY id DESC LIMIT 1"
        ).fetchone()
        if cost_row:
            return "cost", f"COST-{int(cost_row['id'])}", cost_row

    return None, None, None


def chat_with_accountant(
    ops_engine: OfficeOpsEngine,
    *,
    message_text: str,
    sender_role: str = "owner",
    sender_name: str = "Chủ doanh nghiệp",
    linked_ref: str | None = None,
) -> dict[str, Any]:
    """
    Process natural-language accounting conversation:
    - Records user / human-accountant message.
    - Generates deterministic Adjustment Proposal Preview Cards (`Trước -> Sau`) for edits,
      voids, or unmatched bank statement matching — never mutating ledger numbers silently.
    - Answers live cashflow / exception / ROI questions directly from SQLite.
    """
    conn = ops_engine.conn
    msg_clean = nfc(message_text or "").strip()
    if not msg_clean:
        return {"ok": False, "error": "Tin nhắn trống"}

    role_norm = "accountant_human" if sender_role == "accountant_human" else "owner"
    actor_label = (
        nfc(sender_name).strip()
        if sender_name
        else ("Kế toán viên" if role_norm == "accountant_human" else "Chủ doanh nghiệp")
    )
    ref_clean = nfc(linked_ref).strip().upper() if linked_ref else None
    now = _now_iso()

    conn.execute(
        """
        INSERT INTO accountant_messages (
            sender_role, sender_name, message_text, linked_ref, proposal_json, proposal_status, created_at
        ) VALUES (?, ?, ?, ?, NULL, 'none', ?)
        """,
        (role_norm, actor_label, msg_clean, ref_clean, now),
    )

    lower = msg_clean.lower()
    amounts = parse_all_vnd_amounts(msg_clean)
    target_type, target_ref, target_row = _resolve_target_from_context(conn, msg_clean, ref_clean)

    proposal: dict[str, Any] | None = None
    reply_text = ""

    is_void_intent = any(
        w in lower for w in ("hủy khoản", "xoá khoản", "xóa khoản", "nhập trùng", "hủy bút toán", "bỏ khoản")
    )
    is_match_intent = any(
        w in lower for w in ("khớp", "gắn vào đơn", "ghép vào đơn", "tiền cọc", "thanh toán cho đơn")
    )
    is_edit_intent = any(
        w in lower
        for w in ("sửa", "điều chỉnh", "đổi thành", "xuống còn", "thành ", "nhập nhầm", "dư số 0")
    )
    is_note_only = (
        any(w in lower for w in ("ghi chú:", "lưu ý kế toán", "nhắn kế toán", "bàn giao:"))
        and not is_edit_intent
        and not is_void_intent
        and not is_match_intent
    )

    # Case 1: Match unmatched bank statement line -> Order
    if is_match_intent:
        stmt_row = target_row if target_type == "statement" else None
        if stmt_row is None:
            stmt_row = conn.execute(
                "SELECT * FROM bank_statement_lines WHERE reconcile_status = 'unmatched' ORDER BY id DESC LIMIT 1"
            ).fetchone()
        order_m = _ORDER_REF_RE.search(f"{msg_clean} {ref_clean or ''}")
        order_row = None
        if order_m:
            order_row = conn.execute(
                "SELECT * FROM orders_ledger WHERE order_code = ?", (order_m.group(1).upper(),)
            ).fetchone()
        if order_row is None:
            order_row = conn.execute(
                "SELECT * FROM orders_ledger WHERE payment_status IN ('pending', 'partial_deposit') ORDER BY id DESC LIMIT 1"
            ).fetchone()

        if stmt_row and order_row:
            s_ref = f"STMT-{int(stmt_row['id'])}"
            o_code = str(order_row["order_code"])
            s_amt = int(stmt_row["amount_vnd"])
            o_amt = int(order_row["amount_vnd"])
            prev_paid = int(order_row["paid_amount_vnd"] or 0)
            after_paid = prev_paid + s_amt
            next_status = "paid_verified" if after_paid >= o_amt else "partial_deposit"
            proposal = {
                "target_type": "statement",
                "target_ref": s_ref,
                "action_type": "match_order",
                "title": f"Khớp sao kê {s_ref} vào đơn {o_code}",
                "before_summary": f"{s_ref} ({_fmt_vnd(s_amt)}) đang Chờ khớp · Đơn {o_code} đã thu {_fmt_vnd(prev_paid)}/{_fmt_vnd(o_amt)}",
                "after_summary": (
                    f"Đơn {o_code} → {'Đã thu đủ' if next_status == 'paid_verified' else 'Đã thu cọc'} "
                    f"({_fmt_vnd(after_paid)}/{_fmt_vnd(o_amt)})"
                ),
                "matched_order_code": o_code,
                "new_amount_vnd": s_amt,
                "reason": msg_clean,
            }
            reply_text = (
                f"Đã lập Phiếu đối soát ghép khoản sao kê {s_ref} (+{_fmt_vnd(s_amt)} · "
                f"\"{stmt_row['description']}\") vào đơn {o_code}. Mời bạn kiểm tra trước — sau và bấm Xác nhận ghi sổ."
            )
        else:
            reply_text = (
                "Hiện chưa tìm thấy cặp Sao kê chờ khớp hoặc Đơn hàng đang mở để ghép. "
                "Bạn có thể tạo mã đơn VietQR trước hoặc tải file CSV sao kê lên để tôi đối chiếu ngay."
            )

    # Case 2: Void / Cancel mistaken cost or pending order
    elif is_void_intent and target_row is not None and target_type in ("cost", "order"):
        if target_type == "cost":
            old_amt = int(target_row["amount_vnd"])
            proposal = {
                "target_type": "cost",
                "target_ref": target_ref,
                "action_type": "void_entry",
                "title": f"Hủy khoản chi {target_ref} ({target_row['title']})",
                "before_summary": f"{target_row['title']}: {_fmt_vnd(old_amt)} (Đang tính vào chi phí)",
                "after_summary": "0đ (Hủy bút toán — lưu vết kiểm toán, không xóa lịch sử)",
                "new_amount_vnd": 0,
                "reason": msg_clean,
            }
            reply_text = (
                f"Tôi đã soạn Phiếu hủy bút toán cho {target_ref} ({target_row['title']} · {_fmt_vnd(old_amt)}). "
                "Bấm Xác nhận ghi sổ để loại khoản này khỏi tổng chi phí mà vẫn giữ nguyên lịch sử kiểm toán."
            )
        else:
            old_amt = int(target_row["amount_vnd"])
            proposal = {
                "target_type": "order",
                "target_ref": target_ref,
                "action_type": "void_entry",
                "title": f"Hủy đơn {target_ref} ({target_row['product_name']})",
                "before_summary": f"Đơn {target_ref}: {_fmt_vnd(old_amt)} ({target_row['payment_status']})",
                "after_summary": "0đ (Đơn đã hủy)",
                "new_amount_vnd": 0,
                "reason": msg_clean,
            }
            reply_text = f"Đã lập Phiếu hủy đơn {target_ref}. Mời bạn bấm Xác nhận nếu đồng ý ghi sổ."

    # Case 3: Adjust amount on Cost or Order
    elif (is_edit_intent or (ref_clean and len(amounts) > 0)) and target_row is not None and len(amounts) > 0:
        # When user says "từ 5.100.000đ xuống 510k", the target new amount is the LAST mentioned amount!
        new_amt = amounts[-1]
        if target_type == "cost":
            old_amt = int(target_row["amount_vnd"])
            diff = new_amt - old_amt
            proposal = {
                "target_type": "cost",
                "target_ref": target_ref,
                "action_type": "update_amount",
                "title": f"Điều chỉnh số tiền {target_ref} ({target_row['title']})",
                "before_summary": f"Mức cũ: {_fmt_vnd(old_amt)} ({target_row['cost_group']})",
                "after_summary": f"Mức mới: {_fmt_vnd(new_amt)} (Chênh lệch: {'+' if diff >= 0 else ''}{_fmt_vnd(diff)})",
                "new_amount_vnd": new_amt,
                "reason": msg_clean,
            }
            reply_text = (
                f"Đã lập Phiếu điều chỉnh khoản chi {target_ref} ({target_row['title']}) "
                f"từ {_fmt_vnd(old_amt)} → {_fmt_vnd(new_amt)}. Bạn kiểm tra thông tin và bấm Xác nhận ghi sổ nhé."
            )
        elif target_type == "order":
            old_amt = int(target_row["amount_vnd"])
            proposal = {
                "target_type": "order",
                "target_ref": target_ref,
                "action_type": "update_amount",
                "title": f"Điều chỉnh giá trị đơn {target_ref}",
                "before_summary": f"Giá trị đơn cũ: {_fmt_vnd(old_amt)}",
                "after_summary": f"Giá trị đơn mới: {_fmt_vnd(new_amt)}",
                "new_amount_vnd": new_amt,
                "reason": msg_clean,
            }
            reply_text = (
                f"Đã soạn Phiếu điều chỉnh giá trị đơn {target_ref} từ {_fmt_vnd(old_amt)} → {_fmt_vnd(new_amt)}. "
                "Mời bạn xác nhận để cập nhật sổ đối soát."
            )
        else:
            reply_text = (
                f"Dòng sao kê ngân hàng {target_ref} là chứng từ gốc từ ngân hàng nên không sửa trực tiếp số tiền; "
                "bạn có thể nhắn 'Khớp sao kê vào đơn DH...' hoặc ghi chú giải trình cho kế toán."
            )

    # Case 4: Attach human accountant / owner note directly to a linked item
    elif is_note_only and target_row is not None and target_type is not None and target_ref is not None:
        if target_type == "cost":
            conn.execute(
                "UPDATE cost_entries SET accountant_note = ? WHERE id = ?",
                (f"[{actor_label}] {msg_clean}", int(target_row["id"])),
            )
        elif target_type == "order":
            conn.execute(
                "UPDATE orders_ledger SET accountant_note = ? WHERE order_code = ?",
                (f"[{actor_label}] {msg_clean}", target_ref),
            )
        elif target_type == "statement":
            conn.execute(
                "UPDATE bank_statement_lines SET accountant_note = ? WHERE id = ?",
                (f"[{actor_label}] {msg_clean}", int(target_row["id"])),
            )
        reply_text = f"Đã ghim ghi chú kế toán vào chứng từ {target_ref} trên Sổ dòng tiền."

    # Case 5: Live Cashflow Diagnosis & Q&A directly from SQLite!
    else:
        snap = get_finance_ledger_snapshot(ops_engine)
        s = snap["summary"]
        active_costs = [c for c in snap["costs"] if c["status"] != "voided"]
        top_costs = sorted(active_costs, key=lambda x: int(x["amount_vnd"]), reverse=True)[:3]
        top_cost_str = (
            "; ".join(f"{c['ref']} {c['title']} ({_fmt_vnd(c['amount_vnd'])})" for c in top_costs)
            if top_costs
            else "Chưa có khoản chi nào"
        )
        reply_text = (
            f"Báo cáo nhanh từ Sổ đối soát hiện tại:\n"
            f"• Thực thu đã xác nhận: {_fmt_vnd(s['net_revenue_vnd'])}"
            + (
                f" (+ {_fmt_vnd(s['deposit_received_vnd'])} tiền cọc đang chờ thu nốt)"
                if s["deposit_received_vnd"] > 0
                else ""
            )
            + f"\n• Tổng chi phí hiệu lực: {_fmt_vnd(s['total_cost_vnd'])} ({top_cost_str})"
            + f"\n• Dòng tiền ròng: {_fmt_vnd(s['net_profit_vnd'])}"
            + f"\n• Cần chú ý: {s['unmatched_count']} giao dịch sao kê chờ khớp ({_fmt_vnd(s['unmatched_inflow_vnd'])}) "
            f"và {s['pending_orders_count']} đơn VietQR đang chờ khách thanh toán.\n"
            "Muốn sửa khoản nào, bạn bấm nút 'Điều chỉnh' ngay trên dòng đó hoặc nhắn mã (VD: 'Sửa COST-1 thành 500k')."
        )

    proposal_status = "pending" if proposal else "none"
    cur = conn.execute(
        """
        INSERT INTO accountant_messages (
            sender_role, sender_name, message_text, linked_ref, proposal_json, proposal_status, created_at
        ) VALUES ('so-lieu', '13. Kế Toán & Số Liệu ROI', ?, ?, ?, ?, ?)
        """,
        (
            reply_text,
            proposal["target_ref"] if proposal else ref_clean,
            json.dumps(proposal, ensure_ascii=False) if proposal else None,
            proposal_status,
            _now_iso(),
        ),
    )
    conn.commit()

    return {
        "ok": True,
        "reply_message_id": int(cur.lastrowid or 0),
        "reply_text": reply_text,
        "proposal": proposal,
        "ledger": get_finance_ledger_snapshot(ops_engine),
    }


def apply_ledger_adjustment(
    ops_engine: OfficeOpsEngine,
    *,
    decision: str = "apply",
    proposal_message_id: int | None = None,
    target_type: str | None = None,
    target_ref: str | None = None,
    action_type: str | None = None,
    new_amount_vnd: int | None = None,
    matched_order_code: str | None = None,
    new_cost_group: str | None = None,
    accountant_note: str | None = None,
    reason: str = "",
    actor_name: str = "Chủ doanh nghiệp",
) -> dict[str, Any]:
    """
    Deterministically apply or reject a ledger adjustment with a permanent `ledger_adjustments` record.
    """
    conn = ops_engine.conn
    now = _now_iso()

    if proposal_message_id is not None:
        msg_row = conn.execute(
            "SELECT * FROM accountant_messages WHERE id = ?", (int(proposal_message_id),)
        ).fetchone()
        if not msg_row or not msg_row["proposal_json"]:
            return {"ok": False, "error": "Không tìm thấy phiếu đề xuất điều chỉnh"}
        if msg_row["proposal_status"] in ("applied", "rejected"):
            return {"ok": False, "error": "Phiếu điều chỉnh này đã được xử lý trước đó"}

        if decision == "reject":
            conn.execute(
                "UPDATE accountant_messages SET proposal_status = 'rejected' WHERE id = ?",
                (int(proposal_message_id),),
            )
            conn.commit()
            return {"ok": True, "status": "rejected", "ledger": get_finance_ledger_snapshot(ops_engine)}

        prop = json.loads(msg_row["proposal_json"])
        target_type = prop.get("target_type")
        target_ref = prop.get("target_ref")
        action_type = prop.get("action_type")
        if new_amount_vnd is None:
            new_amount_vnd = prop.get("new_amount_vnd")
        if matched_order_code is None:
            matched_order_code = prop.get("matched_order_code")
        if not reason:
            reason = str(prop.get("reason") or "Xác nhận từ phiếu đề xuất của Kế toán AI")

    t_type = str(target_type or "").strip().lower()
    t_ref = nfc(str(target_ref or "")).strip().upper()
    act = str(action_type or "").strip().lower()
    clean_reason = nfc(reason or "Điều chỉnh đối soát dòng tiền").strip()
    clean_actor = nfc(actor_name or "Chủ doanh nghiệp").strip()

    before_snap: dict[str, Any] = {}
    after_snap: dict[str, Any] = {}

    if t_type == "cost":
        m = _COST_REF_RE.search(t_ref)
        cid = int(m.group(1)) if m else (int(t_ref) if t_ref.isdigit() else 0)
        row = conn.execute("SELECT * FROM cost_entries WHERE id = ?", (cid,)).fetchone()
        if not row:
            return {"ok": False, "error": f"Không tìm thấy khoản chi {t_ref}"}
        before_snap = {
            "amount_vnd": int(row["amount_vnd"]),
            "cost_group": str(row["cost_group"]),
            "status": str(row["status"] or "active"),
            "accountant_note": str(row["accountant_note"] or ""),
        }
        next_amt = 0 if act == "void_entry" else int(new_amount_vnd if new_amount_vnd is not None else row["amount_vnd"])
        next_status = "voided" if act == "void_entry" else str(row["status"] or "active")
        next_group = nfc(new_cost_group).strip() if new_cost_group else str(row["cost_group"])
        next_note = (
            nfc(accountant_note).strip()
            if accountant_note is not None
            else f"Đã điều chỉnh ({clean_actor}): {clean_reason}"
        )
        conn.execute(
            """
            UPDATE cost_entries
            SET amount_vnd = ?, cost_group = ?, status = ?, accountant_note = ?
            WHERE id = ?
            """,
            (next_amt, next_group, next_status, next_note, cid),
        )
        after_snap = {
            "amount_vnd": next_amt,
            "cost_group": next_group,
            "status": next_status,
            "accountant_note": next_note,
        }
        t_ref = f"COST-{cid}"

    elif t_type == "order":
        row = conn.execute("SELECT * FROM orders_ledger WHERE order_code = ?", (t_ref,)).fetchone()
        if not row:
            return {"ok": False, "error": f"Không tìm thấy đơn {t_ref}"}
        before_snap = {
            "amount_vnd": int(row["amount_vnd"]),
            "paid_amount_vnd": int(row["paid_amount_vnd"] or 0),
            "payment_status": str(row["payment_status"]),
            "accountant_note": str(row["accountant_note"] or ""),
        }
        next_amt = int(new_amount_vnd if new_amount_vnd is not None else row["amount_vnd"])
        next_status = "voided" if act == "void_entry" else str(row["payment_status"])
        curr_paid = int(row["paid_amount_vnd"] or 0)
        if next_status != "voided" and curr_paid > 0:
            next_status = "paid_verified" if curr_paid >= next_amt else "partial_deposit"
        next_note = (
            nfc(accountant_note).strip()
            if accountant_note is not None
            else f"Đã điều chỉnh ({clean_actor}): {clean_reason}"
        )
        conn.execute(
            """
            UPDATE orders_ledger
            SET amount_vnd = ?, payment_status = ?, accountant_note = ?
            WHERE order_code = ?
            """,
            (next_amt, next_status, next_note, t_ref),
        )
        after_snap = {
            "amount_vnd": next_amt,
            "paid_amount_vnd": curr_paid,
            "payment_status": next_status,
            "accountant_note": next_note,
        }

    elif t_type == "statement":
        m = _STMT_REF_RE.search(t_ref)
        sid = int(m.group(1)) if m else (int(t_ref) if t_ref.isdigit() else 0)
        s_row = conn.execute("SELECT * FROM bank_statement_lines WHERE id = ?", (sid,)).fetchone()
        if not s_row:
            return {"ok": False, "error": f"Không tìm thấy dòng sao kê {t_ref}"}
        before_snap = {
            "reconcile_status": str(s_row["reconcile_status"]),
            "matched_order_code": s_row["matched_order_code"],
            "accountant_note": str(s_row["accountant_note"] or ""),
        }
        t_ref = f"STMT-{sid}"

        if act == "match_order" and matched_order_code:
            o_code = nfc(matched_order_code).strip().upper()
            o_row = conn.execute(
                "SELECT * FROM orders_ledger WHERE order_code = ?", (o_code,)
            ).fetchone()
            if not o_row:
                return {"ok": False, "error": f"Không tìm thấy mã đơn {o_code}"}
            s_amt = int(s_row["amount_vnd"])
            o_amt = int(o_row["amount_vnd"])
            next_paid = int(o_row["paid_amount_vnd"] or 0) + s_amt
            o_status = "paid_verified" if next_paid >= o_amt else "partial_deposit"
            s_status = "matched" if o_status == "paid_verified" else "partial_matched"
            note_txt = f"Khớp thủ công vào {o_code} ({clean_actor}): {clean_reason}"

            conn.execute(
                """
                UPDATE orders_ledger
                SET paid_amount_vnd = ?,
                    payment_status = ?,
                    sepay_tx_id = COALESCE(sepay_tx_id, ?),
                    paid_at = COALESCE(paid_at, ?),
                    accountant_note = ?
                WHERE order_code = ?
                """,
                (next_paid, o_status, str(s_row["tx_ref"]), now, note_txt, o_code),
            )
            conn.execute(
                """
                UPDATE bank_statement_lines
                SET reconcile_status = ?, matched_order_code = ?, accountant_note = ?
                WHERE id = ?
                """,
                (s_status, o_code, note_txt, sid),
            )
            after_snap = {
                "reconcile_status": s_status,
                "matched_order_code": o_code,
                "order_paid_amount_vnd": next_paid,
                "order_status": o_status,
            }
        elif act == "ignore_statement":
            note_txt = nfc(accountant_note or clean_reason).strip()
            conn.execute(
                "UPDATE bank_statement_lines SET reconcile_status = 'ignored', accountant_note = ? WHERE id = ?",
                (note_txt, sid),
            )
            after_snap = {"reconcile_status": "ignored", "accountant_note": note_txt}
        else:
            note_txt = nfc(accountant_note or clean_reason).strip()
            conn.execute(
                "UPDATE bank_statement_lines SET accountant_note = ? WHERE id = ?",
                (note_txt, sid),
            )
            after_snap = {**before_snap, "accountant_note": note_txt}
    else:
        return {"ok": False, "error": f"Loại chứng từ không hợp lệ: {t_type}"}

    conn.execute(
        """
        INSERT INTO ledger_adjustments (
            target_type, target_ref, action_type, before_json, after_json, reason, actor_name, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            t_type,
            t_ref,
            act,
            json.dumps(before_snap, ensure_ascii=False),
            json.dumps(after_snap, ensure_ascii=False),
            clean_reason,
            clean_actor,
            now,
        ),
    )

    if proposal_message_id is not None:
        conn.execute(
            "UPDATE accountant_messages SET proposal_status = 'applied' WHERE id = ?",
            (int(proposal_message_id),),
        )

    conn.execute(
        """
        INSERT INTO accountant_messages (
            sender_role, sender_name, message_text, linked_ref, proposal_json, proposal_status, created_at
        ) VALUES ('so-lieu', '13. Kế Toán & Số Liệu ROI', ?, ?, NULL, 'none', ?)
        """,
        (
            f"Đã ghi sổ bút toán điều chỉnh trên {t_ref} (Người xác nhận: {clean_actor} · Lý do: {clean_reason}). "
            "Số liệu Doanh thu, Chi phí và Lợi nhuận ròng đã được cập nhật tức thì.",
            t_ref,
            now,
        ),
    )
    conn.commit()

    roi_summary = ops_engine.compute_finance_and_bot_roi()
    return {
        "ok": True,
        "status": "applied",
        "target_ref": t_ref,
        "finance_roi": roi_summary,
        "ledger": get_finance_ledger_snapshot(ops_engine),
    }
