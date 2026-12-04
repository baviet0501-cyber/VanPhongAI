# python 3.12 / src/ai_office/github_backup.py / per-company GitHub backup, ai-learning dataset exporter & VPS restore
"""
Per-Company Private GitHub Backup, `ai-learning/` Dataset Exporter & 2-Tier VPS Rescue (`ai_office.github_backup`)
==================================================================================================================
1. Separates `office_brain.db` tables into:
   - `ai-learning/*.jsonl`: De-identified, TRL/Context-Engineering ready datasets (`dpo_preferences.jsonl`,
     `sft_golden_examples.jsonl`, `skill_evolutions.jsonl`, `eval_rubrics.jsonl`, `domain_knowledge.jsonl`).
   - `company-ledger/*.jsonl`: Operational & financial continuity (`finance_ledger.jsonl`, `operations_state.jsonl`).
   - Drops ephemeral/binary noise (`memories_vec`, `memories_fts*`, `choreography_events`, `channel_outbox`,
     `backup_snapshots`).
2. Syncs deterministic text trees via GitHub REST API (`api.github.com`) without requiring `git.exe` or `.git/`
   inside the live workspace, and rotates `vps-migrate-*.zip` safely on `Releases/latest-backup`.
"""

from __future__ import annotations

import datetime as dt
import hashlib
import json
from pathlib import Path
import re
import sqlite3
import urllib.parse
from typing import Any

from .company_backup import build_workflow_retrospective, resolve_company_identity
from .memory_store import OfficeMemoryStore
from .office_ops import OfficeOperationsEngine
from .security import deidentify_training_text, redact_secrets
from .text_vn import nfc

_REPO_PART_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$")
_FORBIDDEN_WORKSPACE_SUFFIXES: frozenset[str] = frozenset({".env", ".key", ".pem", ".p12", ".pfx", ".db", ".sqlite", ".sqlite3"})
_TEXT_WORKSPACE_SUFFIXES: frozenset[str] = frozenset({".md", ".mdx", ".txt", ".json", ".yaml", ".yml", ".jsonl"})
_MAX_TREE_TEXT_FILE_BYTES = 512 * 1024
_LOG_RETENTION_DAYS = 30


def parse_github_repo_slug(raw: str) -> str:
    """
    Normalize `owner/repo`, `https://github.com/owner/repo(.git)`, or `git@github.com:owner/repo.git`
    into canonical `owner/repo`. Rejects non-GitHub hosts, embedded credentials, or path traversal.
    """
    clean = nfc(str(raw or "")).strip()
    if not clean:
        raise ValueError("Địa chỉ kho GitHub không được để trống.")

    if clean.startswith("git@github.com:"):
        path_part = clean[len("git@github.com:") :]
    elif "://" in clean:
        parsed = urllib.parse.urlsplit(clean)
        if parsed.scheme.lower() not in ("https", "http"):
            raise ValueError(f"Giao thức URL kho GitHub không hợp lệ: {parsed.scheme!r}")
        if parsed.username is not None or parsed.password is not None:
            raise ValueError("URL kho GitHub không được nhúng trực tiếp tài khoản/mật khẩu.")
        host = (parsed.hostname or "").strip().lower()
        if host not in ("github.com", "www.github.com"):
            raise ValueError(f"Chỉ hỗ trợ kho lưu trữ trên github.com (nhận được: {host!r}).")
        path_part = parsed.path
    else:
        path_part = clean

    path_part = path_part.strip().strip("/")
    if path_part.endswith(".git"):
        path_part = path_part[:-4]

    parts = [p for p in path_part.split("/") if p != ""]
    if len(parts) != 2 or ".." in parts:
        raise ValueError(f"Định dạng kho GitHub phải là 'owner/repo' (nhận được: {raw!r}).")

    owner, repo = parts[0], parts[1]
    if not _REPO_PART_RE.fullmatch(owner) or not _REPO_PART_RE.fullmatch(repo):
        raise ValueError(f"Tên chủ sở hữu hoặc kho GitHub không hợp lệ: '{owner}/{repo}'.")
    return f"{owner}/{repo}"


def compute_git_blob_sha1(data: bytes) -> str:
    """Compute exact Git blob SHA-1 (`sha1('blob <len>\\0' + data)`) without needing `git.exe`."""
    header = f"blob {len(data)}\x00".encode("ascii")
    h = hashlib.sha1()
    h.update(header)
    h.update(data)
    return h.hexdigest()


def _table_exists(conn: sqlite3.Connection, table_name: str) -> bool:
    row = conn.execute(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name = ? LIMIT 1",
        (table_name,),
    ).fetchone()
    return row is not None


def prune_ephemeral_tables(
    conn: sqlite3.Connection,
    *,
    max_choreo: int = 500,
    outbox_days: int = 7,
) -> dict[str, int]:
    """
    Bound ephemeral UI/IPC queues directly on the live SQLite connection so `office_brain.db`
    stays lean without requiring unsafe `VACUUM` across `vec0` virtual tables.
    """
    choreo_deleted = 0
    outbox_deleted = 0
    if _table_exists(conn, "choreography_events"):
        keep = max(50, int(max_choreo))
        cur = conn.execute(
            """
            DELETE FROM choreography_events
             WHERE id NOT IN (
                 SELECT id FROM choreography_events ORDER BY id DESC LIMIT ?
             )
            """,
            (keep,),
        )
        choreo_deleted = max(0, int(cur.rowcount or 0))

    if _table_exists(conn, "channel_outbox"):
        cutoff = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=max(1, int(outbox_days)))).replace(
            microsecond=0
        ).isoformat()
        cur = conn.execute(
            """
            DELETE FROM channel_outbox
             WHERE delivered_at IS NOT NULL AND delivered_at < ?
            """,
            (cutoff,),
        )
        outbox_deleted = max(0, int(cur.rowcount or 0))

    if choreo_deleted or outbox_deleted:
        conn.commit()
    return {"choreography_deleted": choreo_deleted, "outbox_deleted": outbox_deleted}


def _jsonl_bytes(records: list[dict[str, Any]]) -> bytes:
    if not records:
        return b""
    lines = [json.dumps(rec, ensure_ascii=False, sort_keys=True) for rec in records]
    return ("\n".join(lines) + "\n").encode("utf-8")


def _clean_train_val(val: Any) -> Any:
    if isinstance(val, str):
        return deidentify_training_text(val)
    if isinstance(val, list):
        return [_clean_train_val(x) for x in val]
    if isinstance(val, dict):
        return {str(k): _clean_train_val(v) for k, v in val.items()}
    return val


def _clean_ledger_val(val: Any) -> Any:
    if isinstance(val, str):
        return redact_secrets(val)
    if isinstance(val, list):
        return [_clean_ledger_val(x) for x in val]
    if isinstance(val, dict):
        return {str(k): _clean_ledger_val(v) for k, v in val.items()}
    return val


def _collect_safe_tree_workspace_files(office_root: Path) -> dict[str, bytes]:
    root = Path(office_root).resolve()
    files: dict[str, bytes] = {}
    cutoff_ts = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=_LOG_RETENTION_DAYS)).timestamp()

    for single_name in ("company.json", "CURRENT_RULES.md"):
        fp = root / single_name
        if fp.is_file():
            cleaned = redact_secrets(nfc(fp.read_text(encoding="utf-8-sig"))).replace("\r\n", "\n")
            files[single_name] = cleaned.encode("utf-8")

    for folder_rel in ("wiki", "ops", "nhat-ky", ".claude/skills", ".claude/agents"):
        folder = root / folder_rel
        if not folder.is_dir():
            continue
        for fp in sorted(p for p in folder.rglob("*") if p.is_file()):
            if fp.name.startswith(".env") or fp.suffix.lower() in _FORBIDDEN_WORKSPACE_SUFFIXES:
                continue
            rel_posix = fp.relative_to(root).as_posix()
            if "secrets/" in rel_posix or rel_posix.startswith(".claude/state/"):
                continue
            if fp.suffix.lower() not in _TEXT_WORKSPACE_SUFFIXES:
                continue
            try:
                st = fp.stat()
                if st.st_size > _MAX_TREE_TEXT_FILE_BYTES:
                    continue
                if (rel_posix.startswith("nhat-ky/") or rel_posix.startswith("ops/reports/")) and st.st_mtime < cutoff_ts:
                    continue
                cleaned = redact_secrets(nfc(fp.read_text(encoding="utf-8-sig"))).replace("\r\n", "\n")
                files[rel_posix] = cleaned.encode("utf-8")
            except (OSError, UnicodeDecodeError):
                continue
    return files


def _strip_volatile_retrospective_line(report_md: str) -> str:
    """Remove volatile extraction timestamp line from `HO-SO-CAI-TIEN-LUONG.md` so 0-change runs stay deterministic."""
    kept = [
        ln
        for ln in report_md.replace("\r\n", "\n").splitlines()
        if not ln.strip().startswith("- Thời điểm trích xuất:")
    ]
    return "\n".join(kept).strip() + "\n"


def _export_ai_learning_datasets(
    conn: sqlite3.Connection,
    *,
    industry_template: str,
) -> dict[str, bytes]:
    # 1. DPO Preferences (`coaching_lessons` + `coaching_candidates` + `skill_rejected_hashes`)
    dpo_rows: list[dict[str, Any]] = []
    if _table_exists(conn, "coaching_lessons"):
        for r in conn.execute("SELECT * FROM coaching_lessons ORDER BY id ASC").fetchall():
            rule = deidentify_training_text(str(r["rule_summary"] or ""))
            wrong = deidentify_training_text(str(r["wrong_pattern"] or ""))
            right = deidentify_training_text(str(r["right_pattern"] or ""))
            if wrong or right:
                dpo_rows.append(
                    {
                        "id": f"lesson-{r['id']}",
                        "source_table": "coaching_lessons",
                        "industry_template": industry_template,
                        "department": str(r["department"] or "global"),
                        "rule_summary": rule,
                        "prompt": [
                            {
                                "role": "system",
                                "content": f"Ngành: {industry_template} | Phòng ban: {r['department']} | Quy tắc bắt buộc: {rule}",
                            },
                            {"role": "user", "content": "Soạn nội dung tuân thủ đúng quy chuẩn doanh nghiệp."},
                        ],
                        "chosen": [{"role": "assistant", "content": right or rule}],
                        "rejected": [{"role": "assistant", "content": wrong}],
                        "diff_excerpt": deidentify_training_text(str(r["diff_excerpt"] or "")),
                        "created_at": str(r["created_at"] or ""),
                    }
                )
    if _table_exists(conn, "coaching_candidates"):
        for r in conn.execute("SELECT * FROM coaching_candidates ORDER BY pattern_hash ASC").fetchall():
            rule = deidentify_training_text(str(r["rule_summary"] or ""))
            wrong = deidentify_training_text(str(r["wrong_pattern"] or ""))
            right = deidentify_training_text(str(r["right_pattern"] or ""))
            if wrong and right:
                dpo_rows.append(
                    {
                        "id": f"cand-{r['pattern_hash']}",
                        "source_table": "coaching_candidates",
                        "industry_template": industry_template,
                        "department": str(r["department"] or "global"),
                        "occurrences": int(r["occurrences"] or 1),
                        "promoted": int(r["promoted"] or 0),
                        "rule_summary": rule,
                        "prompt": [
                            {
                                "role": "system",
                                "content": f"Ngành: {industry_template} | Phòng ban: {r['department']} | Quy tắc: {rule}",
                            },
                            {"role": "user", "content": "Soạn nội dung chuẩn xác theo phản hồi chủ doanh nghiệp."},
                        ],
                        "chosen": [{"role": "assistant", "content": right}],
                        "rejected": [{"role": "assistant", "content": wrong}],
                        "created_at": str(r["updated_at"] or ""),
                    }
                )
    if _table_exists(conn, "skill_rejected_hashes"):
        for r in conn.execute("SELECT * FROM skill_rejected_hashes ORDER BY proposal_hash ASC").fetchall():
            dpo_rows.append(
                {
                    "id": f"reject-{r['proposal_hash']}",
                    "source_table": "skill_rejected_hashes",
                    "industry_template": industry_template,
                    "department": "skill_evolution",
                    "skill_slug": str(r["skill_slug"] or ""),
                    "rule_summary": deidentify_training_text(str(r["reason_note"] or "Chủ doanh nghiệp bác bỏ quy tắc này")),
                    "prompt": [
                        {
                            "role": "system",
                            "content": f"Kỹ năng: {r['skill_slug']} | Ngành: {industry_template}",
                        },
                        {"role": "user", "content": "Đề xuất quy tắc vận hành bổ sung cho kỹ năng."},
                    ],
                    "chosen": [
                        {
                            "role": "assistant",
                            "content": deidentify_training_text(
                                str(r["reason_note"] or "Giữ quy chuẩn gốc, không thêm quy tắc sai lệch.")
                            ),
                        }
                    ],
                    "rejected": [
                        {"role": "assistant", "content": deidentify_training_text(str(r["rejected_bullet"] or ""))}
                    ],
                    "created_at": str(r["created_at"] or ""),
                }
            )

    # 2. SFT Golden Examples (`skill_golden_examples`)
    sft_rows: list[dict[str, Any]] = []
    if _table_exists(conn, "skill_golden_examples"):
        for r in conn.execute("SELECT * FROM skill_golden_examples ORDER BY id ASC").fetchall():
            excerpt = deidentify_training_text(str(r["excerpt_markdown"] or ""))
            sft_rows.append(
                {
                    "id": int(r["id"]),
                    "industry_template": industry_template,
                    "skill_slug": str(r["skill_slug"] or ""),
                    "agent_slug": str(r["agent_slug"] or ""),
                    "task_code": str(r["task_code"] or ""),
                    "score": int(r["total_score"] or 0),
                    "messages": [
                        {
                            "role": "system",
                            "content": f"Bạn là nhân sự AI phụ trách kỹ năng `{r['skill_slug']}` cho ngành `{industry_template}`.",
                        },
                        {"role": "user", "content": f"Thực hiện nhiệm vụ chuẩn mực cho kỹ năng `{r['skill_slug']}`."},
                        {"role": "assistant", "content": excerpt},
                    ],
                    "excerpt_markdown": excerpt,
                    "created_at": str(r["created_at"] or ""),
                }
            )

    # 3. Skill Evolutions (`skill_overlay_proposals` + `skill_mutation_ledger`)
    evo_rows: list[dict[str, Any]] = []
    if _table_exists(conn, "skill_overlay_proposals"):
        for r in conn.execute("SELECT * FROM skill_overlay_proposals ORDER BY id ASC").fetchall():
            rec = {k: _clean_train_val(r[k]) for k in r.keys()}
            rec["_record_type"] = "overlay_proposal"
            rec["industry_template"] = industry_template
            evo_rows.append(rec)
    if _table_exists(conn, "skill_mutation_ledger"):
        for r in conn.execute("SELECT * FROM skill_mutation_ledger ORDER BY id ASC").fetchall():
            rec = {k: _clean_train_val(r[k]) for k in r.keys()}
            rec["_record_type"] = "mutation_ledger"
            rec["industry_template"] = industry_template
            evo_rows.append(rec)

    # 4. Evaluation Rubrics (`peer_reviews` + `model_eval_ledger`)
    rubric_rows: list[dict[str, Any]] = []
    if _table_exists(conn, "peer_reviews"):
        for r in conn.execute("SELECT * FROM peer_reviews ORDER BY id ASC").fetchall():
            rec = {k: _clean_train_val(r[k]) for k in r.keys()}
            rec["_record_type"] = "peer_review"
            rec["industry_template"] = industry_template
            rubric_rows.append(rec)
    if _table_exists(conn, "model_eval_ledger"):
        for r in conn.execute("SELECT * FROM model_eval_ledger ORDER BY id ASC").fetchall():
            rec = {k: _clean_train_val(r[k]) for k in r.keys()}
            rec["_record_type"] = "model_eval"
            rec["industry_template"] = industry_template
            rubric_rows.append(rec)

    # 5. Domain Knowledge (`memories` without `norm_blob` + resolved `office_questions`)
    domain_rows: list[dict[str, Any]] = []
    if _table_exists(conn, "memories"):
        for r in conn.execute("SELECT * FROM memories ORDER BY id ASC").fetchall():
            rec = {k: _clean_train_val(r[k]) for k in r.keys() if k != "norm_blob"}
            rec["_record_type"] = "memory"
            rec["industry_template"] = industry_template
            domain_rows.append(rec)
    if _table_exists(conn, "office_questions"):
        for r in conn.execute(
            "SELECT * FROM office_questions WHERE status != 'pending' ORDER BY question_id ASC"
        ).fetchall():
            rec = {k: _clean_train_val(r[k]) for k in r.keys()}
            rec["_record_type"] = "resolved_owner_question"
            rec["industry_template"] = industry_template
            domain_rows.append(rec)

    return {
        "ai-learning/dpo_preferences.jsonl": _jsonl_bytes(dpo_rows),
        "ai-learning/sft_golden_examples.jsonl": _jsonl_bytes(sft_rows),
        "ai-learning/skill_evolutions.jsonl": _jsonl_bytes(evo_rows),
        "ai-learning/eval_rubrics.jsonl": _jsonl_bytes(rubric_rows),
        "ai-learning/domain_knowledge.jsonl": _jsonl_bytes(domain_rows),
    }


def _export_company_ledger_files(conn: sqlite3.Connection) -> dict[str, bytes]:
    finance_tables = (
        ("orders_ledger", "id ASC"),
        ("bank_statement_lines", "id ASC"),
        ("ledger_adjustments", "id ASC"),
        ("cost_entries", "id ASC"),
        ("accountant_messages", "id ASC"),
    )
    ops_tables = (
        ("office_tasks", "id ASC"),
        ("office_roster", "slug ASC"),
        ("trust_ladder", "agent_slug ASC"),
        ("skill_trust_levels", "agent_slug ASC, skill_name ASC"),
        ("onboarding_steps", "step_number ASC"),
        ("handoffs", "department ASC"),
    )

    fin_rows: list[dict[str, Any]] = []
    for tbl, order_clause in finance_tables:
        if not _table_exists(conn, tbl):
            continue
        for r in conn.execute(f"SELECT * FROM {tbl} ORDER BY {order_clause}").fetchall():
            row_dict = {k: _clean_ledger_val(r[k]) for k in r.keys()}
            fin_rows.append({"_table": tbl, "row": row_dict})

    ops_rows: list[dict[str, Any]] = []
    for tbl, order_clause in ops_tables:
        if not _table_exists(conn, tbl):
            continue
        for r in conn.execute(f"SELECT * FROM {tbl} ORDER BY {order_clause}").fetchall():
            row_dict = {k: _clean_ledger_val(r[k]) for k in r.keys()}
            ops_rows.append({"_table": tbl, "row": row_dict})

    return {
        "company-ledger/finance_ledger.jsonl": _jsonl_bytes(fin_rows),
        "company-ledger/operations_state.jsonl": _jsonl_bytes(ops_rows),
    }


def _build_repo_readme(ident: dict[str, str]) -> bytes:
    lines = [
        f"# Kho Sao Lưu Bộ Nhớ Doanh Nghiệp — {ident['display_name']} (`{ident['company_slug']}`)",
        "",
        f"- **Mẫu ngành**: `{ident['industry_template']}`",
        f"- **Phiên bản cấu trúc**: `{ident['schema_version']}`",
        "",
        "## Cấu trúc kho lưu trữ",
        "- `wiki/` & `.claude/`: 13 trang Sổ tay doanh nghiệp và quy trình nhân sự AI (đọc trực tiếp trên GitHub).",
        "- `ai-learning/`: Dữ liệu bài học thực chiến đã ẩn danh SĐT/Email/Khóa bí mật (chuẩn JSONL phục vụ nâng cấp kỹ năng AI & huấn luyện SFT/DPO).",
        "- `company-ledger/`: Sổ cái đơn hàng, đối soát tài chính và trạng thái phiếu việc nội bộ của doanh nghiệp.",
        "- **Mục `Releases -> latest-backup`**: Giữ gói `vps-migrate-*.zip` chứa sẵn `.memory/office_brain.db` chụp nóng nguyên vẹn.",
        "",
        "## Cách khôi phục nhanh khi đổi sang Windows VPS mới (1 phút)",
        "```powershell",
        f"ai-office restore-github --workspace D:\\CongTyAI\\{ident['company_slug']} --repo <owner/repo> --token <ma-token>",
        "```",
        "",
    ]
    return "\n".join(lines).encode("utf-8")


def export_github_tree_files(
    store: OfficeMemoryStore,
    ops: OfficeOperationsEngine,
) -> dict[str, bytes]:
    """
    Build the complete, deterministic POSIX-path -> UTF-8-bytes tree for a client's private GitHub `main` branch.
    """
    ident = resolve_company_identity(store.office_root)
    retro = build_workflow_retrospective(store, ops)

    tree_files = _collect_safe_tree_workspace_files(store.office_root)
    tree_files["README.md"] = _build_repo_readme(ident)
    tree_files["HO-SO-CAI-TIEN-LUONG.md"] = _strip_volatile_retrospective_line(
        str(retro.get("report_markdown") or "")
    ).encode("utf-8")

    ai_files = _export_ai_learning_datasets(store.conn, industry_template=ident["industry_template"])
    ledger_files = _export_company_ledger_files(store.conn)
    tree_files.update(ai_files)
    tree_files.update(ledger_files)

    table_counts: dict[str, int] = {}
    for tbl in (
        "memories",
        "coaching_lessons",
        "coaching_candidates",
        "skill_golden_examples",
        "office_tasks",
        "peer_reviews",
        "orders_ledger",
        "cost_entries",
    ):
        if _table_exists(store.conn, tbl):
            table_counts[tbl] = int(store.conn.execute(f"SELECT COUNT(*) FROM {tbl}").fetchone()[0])
        else:
            table_counts[tbl] = 0

    files_sha256 = {
        path_key: hashlib.sha256(content).hexdigest()
        for path_key, content in sorted(tree_files.items())
    }
    manifest = {
        "company_slug": ident["company_slug"],
        "display_name": ident["display_name"],
        "industry_template": ident["industry_template"],
        "schema_version": ident["schema_version"],
        "table_counts": table_counts,
        "customized_skills": sorted(retro.get("customized_skills") or []),
        "files_sha256": files_sha256,
    }
    tree_files["manifest.json"] = (
        json.dumps(manifest, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    ).encode("utf-8")
    return dict(sorted(tree_files.items()))
