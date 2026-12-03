#!/usr/bin/env python3
"""
AI Office Institutional Memory & Agent Training Server v2.0 (MCP + CLI)
=======================================================================
Zero-dependency Python 3.12+ server implementing Model Context Protocol (stdio)
and Hook CLI for Claude Code / Paperclip AI / OpenMausBot / Rowboat.

Upgrades incorporated from Overnight Source-Code Audit & Vietnamese Benchmarks:
1. Mandatory Unicode NFC Normalization on all inputs (prevents macOS/PDF NFD combining-mark blackout).
2. Dual-Column Vietnamese FTS5 (`unicode61 remove_diacritics 2` + explicit `đ/Đ -> d/D` shadow column `norm_blob`)
   + 2-Syllable Vietnamese Compound Bigram queries + BM25 noise gate.
3. Bi-Temporal Lineage (`valid_from`, `valid_until`, `subject_key` auto-supersede, `as_of` time-travel queries)
   -> 0% stale price/campaign contamination.
4. Karpathy LLM Wiki / Obsidian Mirror (`wiki/<dept>/<slug>.md` + `wiki/_INDEX.md`) automatically rendered
   on every memory write with active claims on top and `~~superseded~~` audit trail below.
5. Confidence-Gated Diff Coaching (`N >= 2` staging in `candidate_rules` before promoting to permanent rule,
   with `force_promote=True` for explicit `[LUẬT CỨNG]` directives from CEO).
6. Deterministic Vietnamese Anti-AI-Slop & Fact-Citation Linter (`verify_vietnamese_copy`).
"""

from __future__ import annotations

import argparse
import datetime as dt
import difflib
import hashlib
import json
import os
import re
import sqlite3
import sys
import unicodedata
from pathlib import Path
from typing import Any

_REPO_SRC_DIR = Path(__file__).resolve().parent.parent / "src"
if _REPO_SRC_DIR.is_dir() and str(_REPO_SRC_DIR) not in sys.path:
    sys.path.insert(0, str(_REPO_SRC_DIR))

from ai_office.channel_outbox import ChannelOutboxPoller  # noqa: E402

DEFAULT_OFFICE_ROOT = Path(
    os.environ.get("AI_OFFICE_ROOT", Path(__file__).resolve().parent.parent)
)
DEFAULT_DB_PATH = Path(
    os.environ.get("AI_OFFICE_DB", DEFAULT_OFFICE_ROOT / ".memory" / "office_brain.db")
)

VALID_DEPARTMENTS = (
    "global",
    "executive",
    "research",
    "marketing",
    "content",
    "qa",
    "analytics",
)

VN_STOPWORDS_FOLDED = {
    "la", "va", "cua", "cho", "voi", "nhung", "cac", "mot", "nhu", "khi",
    "trong", "nay", "do", "thi", "ma", "de", "tu", "ve", "co", "khong",
    "duoc", "can", "phai", "hay", "rat", "cung", "da", "dang", "se",
    "bao", "nhieu", "nao", "sao", "gi", "dau", "the", "viec", "oi", "anh",
    "chi", "em", "minh", "chung", "ta", "ban", "hoi", "xem", "kiem", "tra",
    "lai", "thong", "tin", "quan", "trong", "hien", "tai",
}

VN_AI_SLOP_PATTERNS: list[tuple[str, str, str]] = [
    (
        r"\btrong bối cảnh\b.*?\bhiện nay\b",
        "Mở bài sáo rỗng kiểu văn mẫu ('Trong bối cảnh ... hiện nay')",
        "Đi thẳng vào nỗi đau, con số thiệt hại hoặc tình huống thật của khách hàng ngay câu đầu.",
    ),
    (
        r"\bkhông chỉ\b.{2,70}\bmà còn\b",
        "Cấu trúc dịch máy lặp lại ('Không chỉ X mà còn Y')",
        "Tách thành 2 câu ngắn dứt khoát hoặc chỉ giữ lợi ích đắt giá nhất.",
    ),
    (
        r"\bchìa khóa vàng\b|\bbí quyết vàng\b|\bsiêu phẩm\b",
        "Từ ngữ phóng đại sáo rỗng ('chìa khóa vàng / bí quyết vàng / siêu phẩm')",
        "Nêu thẳng cơ chế vận hành hoặc bằng chứng thực tế.",
    ),
    (
        r"\bhành trình khám phá\b|\bmở ra kỷ nguyên\b|\bbước ngoặt đột phá\b|\bkỷ nguyên số\b",
        "Ngôn từ cường điệu hóa kiểu AI ('hành trình khám phá / mở ra kỷ nguyên / đột phá')",
        "Dùng động từ cụ thể gắn với kết quả đo đếm được.",
    ),
    (
        r"\bnâng tầm trải nghiệm\b|\btối ưu hóa hiệu suất vượt trội\b|\bgiải pháp toàn diện\b",
        "Khẩu hiệu doanh nghiệp vô nghĩa ('nâng tầm trải nghiệm / giải pháp toàn diện')",
        "Chỉ rõ tiết kiệm bao nhiêu giờ, bao nhiêu VNĐ, hoặc cắt bỏ được bước thủ công nào.",
    ),
    (
        r"\bbức tranh toàn cảnh\b|\bgóc nhìn đa chiều\b|\bcầu nối vững chắc\b",
        "Cụm từ lấp chỗ trống ('bức tranh toàn cảnh / góc nhìn đa chiều')",
        "Trình bày thẳng 3 luận điểm hoặc bảng đối chiếu số liệu.",
    ),
    (
        r"\btóm lại,\s+việc\b|\bnhìn chung,\s+có thể thấy\b",
        "Kết bài văn mẫu ('Tóm lại, việc... / Nhìn chung, có thể thấy...')",
        "Kết bằng lời kêu gọi hành động (CTA) cụ thể hoặc 1 câu chốt trực diện.",
    ),
    (
        r"\bhãy cùng\s+(?:tìm hiểu|khám phá|điểm qua)\b",
        "Câu dẫn câu giờ ('Hãy cùng tìm hiểu/khám phá...')",
        "Xóa câu dẫn, đưa câu trả lời cốt lõi lên đầu (quy tắc GEO 30% đầu bài).",
    ),
    (
        r"\bcam kết\s+100%\b|\btrị dứt điểm\b|\bchữa khỏi hoàn toàn\b|\bsố\s*1\s*việt nam\b",
        "Vi phạm Luật Quảng cáo VN (NĐ 38/2021) & Chính sách Meta/TikTok Ads ('cam kết 100% / trị dứt điểm / số 1')",
        "Đổi sang ngôn ngữ kiểm chứng được kèm nguồn khảo sát/chứng nhận hợp pháp.",
    ),
]


def nfc(text: str | None) -> str:
    """Enforce Unicode NFC to prevent macOS/PDF NFD combining-mark regex & FTS failures."""
    if not text:
        return ""
    return unicodedata.normalize("NFC", text)


def fold_vn(text: str) -> str:
    """Fold Vietnamese diacritics AND stroke letter đ/Đ -> d/D (fixing SQLite U+0111 blindspot)."""
    s = nfc(text).replace("đ", "d").replace("Đ", "D")
    nfd = unicodedata.normalize("NFD", s)
    stripped = "".join(ch for ch in nfd if unicodedata.category(ch) != "Mn")
    return unicodedata.normalize("NFC", stripped).lower()


def slugify_vn(text: str) -> str:
    folded = fold_vn(text)
    slug = re.sub(r"[^a-z0-9]+", "-", folded).strip("-")
    return slug[:64] or "note"


def today_iso() -> str:
    return dt.date.today().isoformat()


def now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()


def init_db(db_path: Path = DEFAULT_DB_PATH) -> sqlite3.Connection:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path), timeout=10.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA foreign_keys=ON;")

    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS memories (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            department TEXT NOT NULL DEFAULT 'global',
            category TEXT NOT NULL DEFAULT 'fact',
            subject_key TEXT,
            title TEXT NOT NULL,
            content TEXT NOT NULL,
            tags TEXT DEFAULT '',
            norm_blob TEXT NOT NULL,
            source_ref TEXT,
            valid_from TEXT NOT NULL,
            valid_until TEXT,
            status TEXT NOT NULL DEFAULT 'active',
            superseded_by INTEGER,
            pinned INTEGER NOT NULL DEFAULT 0,
            created_by TEXT DEFAULT 'agent',
            created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_memories_subject
            ON memories(subject_key, status);
        CREATE INDEX IF NOT EXISTS idx_memories_dept_status
            ON memories(department, status, pinned);
        CREATE INDEX IF NOT EXISTS idx_memories_temporal
            ON memories(valid_from, valid_until, status);

        CREATE VIRTUAL TABLE IF NOT EXISTS memories_fts USING fts5(
            title,
            content,
            tags,
            norm_blob,
            subject_key,
            tokenize='unicode61 remove_diacritics 2'
        );

        CREATE TRIGGER IF NOT EXISTS memories_ai AFTER INSERT ON memories BEGIN
            INSERT INTO memories_fts(rowid, title, content, tags, norm_blob, subject_key)
            VALUES (new.id, new.title, new.content, COALESCE(new.tags, ''), new.norm_blob, COALESCE(new.subject_key, ''));
        END;

        CREATE TRIGGER IF NOT EXISTS memories_ad AFTER DELETE ON memories BEGIN
            DELETE FROM memories_fts WHERE rowid = old.id;
        END;

        CREATE TRIGGER IF NOT EXISTS memories_au AFTER UPDATE ON memories BEGIN
            DELETE FROM memories_fts WHERE rowid = old.id;
            INSERT INTO memories_fts(rowid, title, content, tags, norm_blob, subject_key)
            VALUES (new.id, new.title, new.content, COALESCE(new.tags, ''), new.norm_blob, COALESCE(new.subject_key, ''));
        END;

        CREATE TABLE IF NOT EXISTS coaching_candidates (
            pattern_hash TEXT PRIMARY KEY,
            department TEXT NOT NULL,
            rule_summary TEXT NOT NULL,
            wrong_pattern TEXT,
            right_pattern TEXT,
            diff_excerpt TEXT,
            occurrences INTEGER NOT NULL DEFAULT 1,
            promoted INTEGER NOT NULL DEFAULT 0,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS coaching_lessons (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            department TEXT NOT NULL,
            rule_summary TEXT NOT NULL,
            wrong_pattern TEXT,
            right_pattern TEXT,
            diff_excerpt TEXT,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS handoffs (
            department TEXT PRIMARY KEY,
            working_on TEXT NOT NULL,
            completed TEXT,
            blocked_by TEXT,
            next_steps TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        """
    )
    conn.commit()
    return conn


def expire_outdated_memories(conn: sqlite3.Connection) -> int:
    today = today_iso()
    cur = conn.execute(
        """
        UPDATE memories
        SET status = 'expired'
        WHERE status = 'active'
          AND valid_until IS NOT NULL
          AND valid_until != ''
          AND valid_until < ?
        """,
        (today,),
    )
    conn.commit()
    return cur.rowcount


def sync_wiki_mirror(
    conn: sqlite3.Connection,
    *,
    department: str,
    subject_key: str | None,
    fallback_title: str,
    office_root: Path = DEFAULT_OFFICE_ROOT,
) -> str:
    """Sync Karpathy/Obsidian Markdown Wiki page showing active claim on top + superseded lineage below."""
    wiki_root = office_root / "wiki"
    dept_dir = wiki_root / department
    dept_dir.mkdir(parents=True, exist_ok=True)

    if subject_key:
        rows = conn.execute(
            "SELECT * FROM memories WHERE subject_key = ? ORDER BY id DESC",
            (subject_key,),
        ).fetchall()
        slug = slugify_vn(subject_key.replace("/", "-"))
    else:
        slug = slugify_vn(fallback_title)
        rows = conn.execute(
            "SELECT * FROM memories WHERE department = ? AND title = ? ORDER BY id DESC",
            (department, fallback_title),
        ).fetchall()

    page_path = dept_dir / f"{slug}.md"
    if rows:
        latest = rows[0]
        md: list[str] = [
            "---",
            f'title: "{latest["title"]}"',
            f"department: {department}",
            f"category: {latest['category']}",
            f"subject_key: {subject_key or ''}",
            f"updated_at: {today_iso()}",
            "---",
            "",
            f"# {latest['title']}",
            "",
            "## Sự thật đang hiệu lực (Active Truth)",
        ]
        active_rows = [r for r in rows if r["status"] == "active"]
        for r in active_rows:
            md.append(f"- **[#{r['id']} | Hiệu lực từ {r['valid_from']}]** {r['content']}")
            if r["source_ref"]:
                md.append(f"  - *Nguồn kiểm chứng:* `{r['source_ref']}`")
            if r["valid_until"]:
                md.append(f"  - *Hiệu lực đến:* `{r['valid_until']}`")
            if r["tags"]:
                md.append(f"  - *Tags đồng nghĩa:* `{r['tags']}`")

        history_rows = [r for r in rows if r["status"] != "active"]
        if history_rows:
            md.append("\n## Lịch sử đã thay thế / hết hạn (Audit History — Không dùng cho chiến dịch mới)")
            for r in history_rows:
                md.append(
                    f"- ~~[#{r['id']} | {r['valid_from']} -> {r['valid_until'] or 'superseded'}] {r['content']}~~ "
                    f"*(Trạng thái: `{r['status']}`"
                    + (f", thay bởi #{r['superseded_by']}" if r["superseded_by"] else "")
                    + ")*"
                )
        md.append("")
        page_path.write_text("\n".join(md), encoding="utf-8")

    # Update `wiki/_INDEX.md` catalog
    active_all = conn.execute(
        """
        SELECT id, department, category, subject_key, title, valid_from
        FROM memories
        WHERE status = 'active'
        ORDER BY department ASC, pinned DESC, id DESC
        LIMIT 200
        """
    ).fetchall()
    idx_lines = [
        "# Mục Lục Kho Tri Thức Sống — Văn Phòng AI (`wiki/_INDEX.md`)",
        "",
        "> Tự động biên dịch theo mẫu hình Karpathy LLM Wiki (UTF-8 NFC). Mở bằng Obsidian để xem liên kết.",
        "",
        "| ID | Phòng ban | Loại | Chủ đề / Tiêu đề | Tệp Wiki | Cập nhật |",
        "| :-: | :--- | :--- | :--- | :--- | :--- |",
    ]
    for r in active_all:
        s_slug = slugify_vn((r["subject_key"] or r["title"]).replace("/", "-"))
        rel_link = f"{r['department']}/{s_slug}.md"
        idx_lines.append(
            f"| #{r['id']} | `{r['department']}` | `{r['category']}` | {r['title']} | [{rel_link}]({rel_link}) | {r['valid_from']} |"
        )
    idx_lines.append("")
    wiki_root.mkdir(parents=True, exist_ok=True)
    (wiki_root / "_INDEX.md").write_text("\n".join(idx_lines), encoding="utf-8")
    return str(page_path)


def remember_fact(
    conn: sqlite3.Connection,
    *,
    title: str,
    content: str,
    department: str = "global",
    category: str = "fact",
    subject_key: str | None = None,
    tags: list[str] | str | None = None,
    source_ref: str | None = None,
    valid_from: str | None = None,
    valid_until: str | None = None,
    pinned: bool = False,
    created_by: str = "agent",
    office_root: Path = DEFAULT_OFFICE_ROOT,
) -> dict[str, Any]:
    expire_outdated_memories(conn)
    title_nfc = nfc(title).strip()
    content_nfc = nfc(content).strip()
    dept = nfc(department).lower().strip()
    if dept not in VALID_DEPARTMENTS:
        dept = "global"
    cat = nfc(category).lower().strip()

    if cat in ("competitor", "metric") and not (source_ref and source_ref.strip()):
        return {
            "ok": False,
            "error": (
                "Facts in category 'competitor' or 'metric' REQUIRE a non-empty `source_ref` "
                "(URL, FACT-ID, or raw file path) so Content agents never cite fabricated stats."
            ),
        }

    if isinstance(tags, list):
        tags_str = ", ".join(nfc(str(t)).strip() for t in tags if str(t).strip())
    elif isinstance(tags, str):
        tags_str = nfc(tags).strip()
    else:
        tags_str = ""

    norm_key = fold_vn(subject_key).replace(" ", "-") if subject_key and subject_key.strip() else None
    v_from = nfc(valid_from).strip() if valid_from and valid_from.strip() else today_iso()
    v_until = nfc(valid_until).strip() if valid_until and valid_until.strip() else None

    superseded_ids: list[int] = []
    if norm_key:
        old_rows = conn.execute(
            "SELECT id FROM memories WHERE subject_key = ? AND status = 'active'",
            (norm_key,),
        ).fetchall()
        superseded_ids = [int(r["id"]) for r in old_rows]

    norm_blob = fold_vn(f"{title_nfc} {content_nfc} {tags_str} {norm_key or ''}")

    cur = conn.execute(
        """
        INSERT INTO memories (
            department, category, subject_key, title, content, tags, norm_blob,
            source_ref, valid_from, valid_until, status, pinned, created_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)
        """,
        (
            dept,
            cat,
            norm_key,
            title_nfc,
            content_nfc,
            tags_str,
            norm_blob,
            nfc(source_ref).strip() if source_ref else None,
            v_from,
            v_until,
            1 if pinned else 0,
            created_by,
            now_iso(),
        ),
    )
    new_id = int(cur.lastrowid)

    if superseded_ids:
        placeholders = ",".join("?" for _ in superseded_ids)
        # Close validity window of superseded records for accurate `as_of` time-travel queries
        conn.execute(
            f"""
            UPDATE memories
            SET status = 'superseded',
                superseded_by = ?,
                valid_until = COALESCE(valid_until, ?)
            WHERE id IN ({placeholders})
            """,
            [new_id, v_from, *superseded_ids],
        )

    conn.commit()
    wiki_file = sync_wiki_mirror(
        conn,
        department=dept,
        subject_key=norm_key,
        fallback_title=title_nfc,
        office_root=office_root,
    )
    return {
        "ok": True,
        "id": new_id,
        "department": dept,
        "subject_key": norm_key,
        "superseded_old_ids": superseded_ids,
        "wiki_page": wiki_file,
    }


def _build_vn_fts_queries(query: str) -> tuple[str, str]:
    """Build (strict_query, hybrid_bigram_or_query) with NFC + đ/Đ folding."""
    q_nfc = nfc(query).lower()
    cleaned_orig = re.sub(r"[^\w\s]", " ", q_nfc, flags=re.UNICODE)
    raw_orig = [t for t in cleaned_orig.split() if len(t) >= 2]

    # Keep 2-char Vietnamese business words ('dự', 'án', 'kế', 'tỷ', 'lệ', 'số', 'đà') while filtering stopwords!
    kept_orig = [t for t in raw_orig if fold_vn(t) not in VN_STOPWORDS_FOLDED] or raw_orig
    kept_folded = [fold_vn(t) for t in kept_orig if fold_vn(t)]

    if not kept_folded:
        return "", ""

    # Strict: every content token must match either original accented columns OR `norm_blob` (handles `đ/Đ`!)
    strict_clauses = []
    for orig, fld in zip(kept_orig[:8], kept_folded[:8]):
        if orig != fld:
            strict_clauses.append(f'("{orig}"* OR norm_blob:"{fld}"*)')
        else:
            strict_clauses.append(f'("{fld}"* OR norm_blob:"{fld}"*)')
    strict_q = " AND ".join(strict_clauses)

    # Hybrid Bigram + Token OR fallback (prevents monosyllabic collision while catching paraphrases)
    or_clauses: list[str] = []
    for i in range(len(kept_orig) - 1):
        bg_orig = f"{kept_orig[i]} {kept_orig[i + 1]}"
        bg_fld = f"{kept_folded[i]} {kept_folded[i + 1]}"
        or_clauses.append(f'"{bg_orig}"')
        if bg_fld != bg_orig:
            or_clauses.append(f'norm_blob:"{bg_fld}"')

    for orig, fld in zip(kept_orig[:12], kept_folded[:12]):
        or_clauses.append(f'"{orig}"*')
        or_clauses.append(f'norm_blob:"{fld}"*')

    return strict_q, " OR ".join(dict.fromkeys(or_clauses))


def recall_memories(
    conn: sqlite3.Connection,
    *,
    query: str,
    department: str | None = None,
    strict_department: bool = False,
    as_of: str | None = None,
    limit: int = 8,
    include_history: bool = False,
) -> dict[str, Any]:
    expire_outdated_memories(conn)
    strict_q, hybrid_q = _build_vn_fts_queries(query)
    if not strict_q:
        return {"ok": True, "query": query, "results": [], "mode": "empty_query"}

    pref_dept = nfc(department).strip().lower() if department else "global"
    extra_sql = ""
    extra_params: list[Any] = []

    if as_of and as_of.strip():
        # Bi-Temporal Point-in-Time Query!
        d_point = as_of.strip()
        extra_sql += " AND m.valid_from <= ? AND (m.valid_until IS NULL OR m.valid_until = '' OR m.valid_until > ?)"
        extra_params.extend([d_point, d_point])
    elif not include_history:
        extra_sql += " AND m.status = 'active'"

    if strict_department and pref_dept not in ("all", ""):
        extra_sql += " AND m.department IN (?, 'global')"
        extra_params.append(pref_dept)

    def _exec(match_expr: str) -> list[sqlite3.Row]:
        sql = f"""
            SELECT
                m.id, m.department, m.category, m.subject_key, m.title, m.content, m.tags,
                m.source_ref, m.valid_from, m.valid_until, m.status, m.superseded_by,
                m.pinned, bm25(memories_fts, 3.0, 1.8, 2.5, 1.5, 2.0) AS rank_score
            FROM memories_fts
            JOIN memories m ON m.id = memories_fts.rowid
            WHERE memories_fts MATCH ?
              {extra_sql}
            ORDER BY
                CASE WHEN m.status = 'active' THEN 0 ELSE 1 END ASC,
                rank_score ASC,
                CASE WHEN m.department IN (?, 'global') THEN 0 ELSE 1 END ASC,
                m.pinned DESC,
                m.id DESC
            LIMIT ?
        """
        return conn.execute(sql, [match_expr, *extra_params, pref_dept, limit]).fetchall()

    rows = _exec(strict_q)
    mode = "vn_fts5_strict"

    if len(rows) < min(3, limit) and hybrid_q:
        seen = {int(r["id"]) for r in rows}
        for r in _exec(hybrid_q):
            # BM25 noise gate: in SQLite FTS5, bm25() returns negative numbers (more negative = better match)
            if float(r["rank_score"]) <= -1.2 and int(r["id"]) not in seen:
                rows.append(r)
                seen.add(int(r["id"]))
                if len(rows) >= limit:
                    break
        mode = "vn_fts5_bigram_hybrid"

    return {
        "ok": True,
        "query": nfc(query),
        "as_of": as_of,
        "mode": mode,
        "count": len(rows),
        "results": [
            {
                "id": r["id"],
                "department": r["department"],
                "category": r["category"],
                "subject_key": r["subject_key"],
                "title": r["title"],
                "content": r["content"],
                "tags": r["tags"],
                "source_ref": r["source_ref"],
                "valid_from": r["valid_from"],
                "valid_until": r["valid_until"],
                "status": r["status"],
                "superseded_by": r["superseded_by"],
                "pinned": bool(r["pinned"]),
            }
            for r in rows
        ],
    }


def learn_from_feedback(
    conn: sqlite3.Connection,
    *,
    department: str,
    rule_summary: str,
    pattern_key: str | None = None,
    wrong_pattern: str | None = None,
    right_pattern: str | None = None,
    ai_draft: str | None = None,
    ceo_final: str | None = None,
    force_promote: bool = False,
    office_root: Path = DEFAULT_OFFICE_ROOT,
) -> dict[str, Any]:
    """
    Confidence-Gated Coaching Loop (N >= 2):
    - 1st occurrence -> staged in `coaching_candidates` (prevents overfitting situational edits).
    - >= 2nd occurrence OR `force_promote=True` (or `[LUẬT CỨNG]` in rule_summary) -> promoted to
      permanent `coaching_lessons`, pinned FTS memory, and `departments/<dept>/LESSONS_LEARNED.md`!
    """
    dept = nfc(department).strip().lower()
    if dept not in VALID_DEPARTMENTS:
        dept = "content"
    rule_nfc = nfc(rule_summary).strip()

    diff_excerpt = None
    if ai_draft and ceo_final:
        diff_lines = list(
            difflib.unified_diff(
                nfc(ai_draft).strip().splitlines(),
                nfc(ceo_final).strip().splitlines(),
                fromfile="ai_draft_v1",
                tofile="ceo_approved_final",
                lineterm="",
                n=1,
            )
        )
        diff_excerpt = "\n".join(diff_lines[:30])

    basis = fold_vn(pattern_key or wrong_pattern or rule_nfc)
    phash = hashlib.sha1(f"{dept}:{basis}".encode("utf-8")).hexdigest()[:16]

    existing = conn.execute(
        "SELECT occurrences, promoted FROM coaching_candidates WHERE pattern_hash = ?",
        (phash,),
    ).fetchone()

    occurrences = (int(existing["occurrences"]) + 1) if existing else 1
    already_promoted = bool(existing["promoted"]) if existing else False
    should_promote = force_promote or ("[luat cung]" in fold_vn(rule_nfc)) or (occurrences >= 2)

    conn.execute(
        """
        INSERT INTO coaching_candidates (
            pattern_hash, department, rule_summary, wrong_pattern, right_pattern,
            diff_excerpt, occurrences, promoted, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(pattern_hash) DO UPDATE SET
            rule_summary = excluded.rule_summary,
            wrong_pattern = COALESCE(excluded.wrong_pattern, coaching_candidates.wrong_pattern),
            right_pattern = COALESCE(excluded.right_pattern, coaching_candidates.right_pattern),
            diff_excerpt = COALESCE(excluded.diff_excerpt, coaching_candidates.diff_excerpt),
            occurrences = ?,
            promoted = ?,
            updated_at = excluded.updated_at
        """,
        (
            phash,
            dept,
            rule_nfc,
            nfc(wrong_pattern) if wrong_pattern else None,
            nfc(right_pattern) if right_pattern else None,
            diff_excerpt,
            occurrences,
            1 if (should_promote or already_promoted) else 0,
            now_iso(),
            occurrences,
            1 if (should_promote or already_promoted) else 0,
        ),
    )

    if not should_promote:
        conn.commit()
        return {
            "ok": True,
            "status": "staged_candidate",
            "pattern_hash": phash,
            "occurrences": occurrences,
            "message": (
                f"Đã ghi nhận mẫu sửa bài (lần {occurrences}/2) vào kho tạm `coaching_candidates`. "
                "Nếu lỗi này lặp lại lần thứ 2 (hoặc đặt `force_promote=true`), hệ thống sẽ thăng cấp thành Quy tắc Cứng!"
            ),
        }

    cur = conn.execute(
        """
        INSERT INTO coaching_lessons (
            department, rule_summary, wrong_pattern, right_pattern, diff_excerpt, created_at
        ) VALUES (?, ?, ?, ?, ?, ?)
        """,
        (
            dept,
            rule_nfc,
            nfc(wrong_pattern) if wrong_pattern else None,
            nfc(right_pattern) if right_pattern else None,
            diff_excerpt,
            now_iso(),
        ),
    )
    lesson_id = int(cur.lastrowid)

    lesson_body = f"QUY TẮC BẮT BUỘC: {rule_nfc}"
    if wrong_pattern:
        lesson_body += f" | TRÁNH: {nfc(wrong_pattern).strip()}"
    if right_pattern:
        lesson_body += f" | CHUẨN: {nfc(right_pattern).strip()}"

    remember_fact(
        conn,
        title=f"[Bài học #{lesson_id}] {rule_nfc[:80]}",
        content=lesson_body,
        department=dept,
        category="brand_rule",
        subject_key=f"lesson/{dept}/{phash}",
        pinned=True,
        created_by="ceo_coaching",
        office_root=office_root,
    )

    lessons_file = office_root / "departments" / dept / "LESSONS_LEARNED.md"
    lessons_file.parent.mkdir(parents=True, exist_ok=True)
    if not lessons_file.exists():
        lessons_file.write_text(
            f"# Sổ Tay Rút Kinh Nghiệm Thực Chiến — Phòng `{dept.upper()}`\n\n"
            "> Tự động thăng cấp qua Cổng tin cậy `N >= 2` (hoặc `[LUẬT CỨNG]` từ CEO).\n"
            "> Mọi Agent trong phòng BẮT BUỘC đối chiếu trước khi trình bản nháp.\n\n",
            encoding="utf-8",
        )

    entry = [f"## [{today_iso()}] Bài học #{lesson_id} (xác nhận {occurrences} lần): {rule_nfc}"]
    if wrong_pattern:
        entry.append(f"- **Cách làm SAI (Cấm lặp lại):** {nfc(wrong_pattern).strip()}")
    if right_pattern:
        entry.append(f"- **Cách làm ĐÚNG (Chuẩn CEO):** {nfc(right_pattern).strip()}")
    if diff_excerpt:
        entry.append(f"- **Bản đối chiếu Diff:**\n```diff\n{diff_excerpt}\n```")
    entry.append("")

    with lessons_file.open("a", encoding="utf-8") as f:
        f.write("\n".join(entry) + "\n")

    conn.commit()
    return {
        "ok": True,
        "status": "promoted_to_permanent_rule",
        "lesson_id": lesson_id,
        "occurrences": occurrences,
        "department": dept,
        "lessons_file": str(lessons_file),
    }


def save_handoff(
    conn: sqlite3.Connection,
    *,
    department: str,
    working_on: str,
    next_steps: str,
    completed: str = "",
    blocked_by: str = "Không có",
    office_root: Path = DEFAULT_OFFICE_ROOT,
) -> dict[str, Any]:
    dept = nfc(department).strip().lower()
    ts = now_iso()
    conn.execute(
        """
        INSERT INTO handoffs (department, working_on, completed, blocked_by, next_steps, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(department) DO UPDATE SET
            working_on = excluded.working_on,
            completed = excluded.completed,
            blocked_by = excluded.blocked_by,
            next_steps = excluded.next_steps,
            updated_at = excluded.updated_at
        """,
        (
            dept,
            nfc(working_on).strip(),
            nfc(completed).strip(),
            nfc(blocked_by).strip(),
            nfc(next_steps).strip(),
            ts,
        ),
    )
    conn.commit()

    rows = conn.execute("SELECT * FROM handoffs ORDER BY department ASC").fetchall()
    state_file = office_root / "ops" / "STATE.md"
    state_file.parent.mkdir(parents=True, exist_ok=True)
    md_lines = [
        "# Bảng Điều Phối Trạng Thái Văn Phòng AI (`ops/STATE.md`)",
        "",
        "> Đồng bộ nguyên tử từ `office_brain.db`. Mỗi phòng sở hữu 1 dòng trạng thái.",
        "",
        "| Phòng ban | Đang thực hiện | Vướng mắc (Blocked) | Bước bàn giao tiếp theo | Cập nhật lúc |",
        "| :--- | :--- | :--- | :--- | :--- |",
    ]
    for r in rows:
        md_lines.append(
            f"| `{r['department']}` | {r['working_on']} | {r['blocked_by'] or 'Không'} "
            f"| {r['next_steps']} | {r['updated_at'][:16].replace('T', ' ')} |"
        )
    md_lines.append("")
    state_file.write_text("\n".join(md_lines), encoding="utf-8")
    return {"ok": True, "department": dept, "state_file": str(state_file), "updated_at": ts}


def build_startup_brief(
    conn: sqlite3.Connection,
    *,
    department: str = "global",
    max_chars: int = 4500,
) -> str:
    expire_outdated_memories(conn)
    dept = nfc(department).strip().lower()

    pinned_rows = conn.execute(
        """
        SELECT id, department, category, title, content
        FROM memories
        WHERE status = 'active' AND pinned = 1
        ORDER BY CASE WHEN department IN (?, 'global') THEN 0 ELSE 1 END, id DESC
        LIMIT 12
        """,
        (dept,),
    ).fetchall()

    handoffs = conn.execute(
        "SELECT * FROM handoffs ORDER BY CASE WHEN department = ? THEN 0 ELSE 1 END, updated_at DESC LIMIT 6",
        (dept,),
    ).fetchall()

    lessons = conn.execute(
        """
        SELECT id, department, rule_summary, wrong_pattern
        FROM coaching_lessons
        WHERE department IN (?, 'global')
        ORDER BY id DESC
        LIMIT 8
        """,
        (dept,),
    ).fetchall()

    sections: list[str] = [f"=== AI OFFICE BRIEF (Phòng: {dept.upper()} | Ngày: {today_iso()}) ==="]

    if handoffs:
        sections.append("\n[1. Bàn giao phiên trước & Trạng thái Blackboard]")
        for h in handoffs:
            sections.append(
                f"- [{h['department']}] Đang làm: {h['working_on']} | Tiếp theo: {h['next_steps']}"
                + (f" | Nghẽn: {h['blocked_by']}" if h["blocked_by"] and h["blocked_by"] != "Không có" else "")
            )

    if lessons:
        sections.append("\n[2. Luật đã học từ bản sửa của CEO (BẮT BUỘC TUÂN THỦ)]")
        for l in lessons:
            line = f"- (#{l['id']}/{l['department']}) {l['rule_summary']}"
            if l["wrong_pattern"]:
                line += f" [Cấm: {l['wrong_pattern']}]"
            sections.append(line)

    if pinned_rows:
        sections.append("\n[3. Sự thật cốt lõi đang hiệu lực (Active Pinned Facts)]")
        for p in pinned_rows:
            sections.append(f"- [{p['category']}] {p['title']}: {p['content']}")

    brief = "\n".join(sections)
    if len(brief) > max_chars:
        brief = brief[: max_chars - 70] + "\n...(đã giới hạn token; gọi `memory_recall` để tra cứu chi tiết)..."
    return brief


def verify_vietnamese_copy(text: str, require_citations_for_numbers: bool = True) -> dict[str, Any]:
    text_nfc = nfc(text)
    issues: list[dict[str, Any]] = []

    for idx, line in enumerate(text_nfc.splitlines(), start=1):
        for pattern, reason, fix in VN_AI_SLOP_PATTERNS:
            m = re.search(pattern, line, flags=re.IGNORECASE)
            if m:
                issues.append(
                    {
                        "line": idx,
                        "type": "ai_slop_or_compliance",
                        "matched": m.group(0),
                        "reason": reason,
                        "suggestion": fix,
                    }
                )

    em_dash_count = text_nfc.count("—")
    if em_dash_count >= 2:
        issues.append(
            {
                "line": 0,
                "type": "punctuation_slop",
                "matched": f"{em_dash_count} dấu gạch ngang dài (—)",
                "reason": "Tiếng Việt tự nhiên hiếm dùng dấu '—' kiểu tiếng Anh; lặp lại làm lộ rõ văn mẫu AI.",
                "suggestion": "Đổi sang dấu phẩy, dấu chấm hoặc tách câu ngắn dưới 25 chữ.",
            }
        )

    if require_citations_for_numbers:
        for idx, line in enumerate(text_nfc.splitlines(), start=1):
            if re.search(r"\b\d+(?:[.,]\d+)?\s*(?:%|triệu|tỷ|nghìn|x\s+lần)\b", line, flags=re.IGNORECASE):
                if not re.search(
                    r"(\[fact-|\[voc-|\[nguồn|\[source|theo\s+\w+|https?://|ref:)",
                    line,
                    flags=re.IGNORECASE,
                ):
                    issues.append(
                        {
                            "line": idx,
                            "type": "unverified_metric",
                            "matched": line.strip()[:90],
                            "reason": "Con số/thống kê chưa gắn mã `[FACT-xxx]` từ `FACT_LEDGER.md` hoặc nguồn kiểm chứng.",
                            "suggestion": "Tra cứu `FACT_LEDGER.md` để gắn `[FACT-xxx]` hoặc ghi `[THIẾU DỮ LIỆU THẬT]`.",
                        }
                    )

    score = max(0, 100 - min(100, len(issues) * 15))
    return {
        "ok": True,
        "naturalness_score": score,
        "passed_qa": score >= 85 and not any(i["type"] == "unverified_metric" for i in issues),
        "issue_count": len(issues),
        "issues": issues,
    }


MCP_TOOLS: list[dict[str, Any]] = [
    {
        "name": "office_brief",
        "description": "Lấy bản tóm tắt đầu ca (bàn giao phiên trước, luật CEO đã dạy, sự thật ghim đang hiệu lực).",
        "inputSchema": {
            "type": "object",
            "properties": {"department": {"type": "string", "default": "global"}},
        },
    },
    {
        "name": "memory_remember",
        "description": (
            "Lưu sự kiện, bảng giá, thông số chiến dịch, hoặc insight vào bộ nhớ đa thời gian (chuẩn NFC + đồng bộ Obsidian Wiki). "
            "Truyền `subject_key` (VD: `pricing/goi-vip`) để TỰ ĐỘNG đóng hiệu lực bản cũ (`superseded`)."
        ),
        "inputSchema": {
            "type": "object",
            "required": ["title", "content"],
            "properties": {
                "title": {"type": "string"},
                "content": {"type": "string"},
                "department": {"type": "string", "default": "global"},
                "category": {
                    "type": "string",
                    "description": "fact | decision | brand_rule | campaign | competitor | metric",
                    "default": "fact",
                },
                "subject_key": {"type": "string"},
                "tags": {
                    "type": "array",
                    "items": {"type": "string"},
                    "description": "Từ đồng nghĩa/cụm từ khách hay gọi (VD: ['tết âm lịch', 'đầu năm', 'khuyến mãi xuân'])",
                },
                "source_ref": {"type": "string"},
                "valid_from": {"type": "string", "description": "YYYY-MM-DD"},
                "valid_until": {"type": "string", "description": "YYYY-MM-DD"},
                "pinned": {"type": "boolean", "default": False},
            },
        },
    },
    {
        "name": "memory_recall",
        "description": (
            "Tìm kiếm bộ nhớ tiếng Việt chính xác (hỗ trợ có dấu, không dấu, chữ đ/Đ, từ ghép 2 âm tiết, "
            "và truy vấn ngược dòng thời gian qua `as_of='YYYY-MM-DD'`)."
        ),
        "inputSchema": {
            "type": "object",
            "required": ["query"],
            "properties": {
                "query": {"type": "string"},
                "department": {"type": "string"},
                "strict_department": {"type": "boolean", "default": False},
                "as_of": {"type": "string", "description": "Truy vấn sự thật tại mốc ngày YYYY-MM-DD trong quá khứ"},
                "limit": {"type": "integer", "default": 8},
                "include_history": {"type": "boolean", "default": False},
            },
        },
    },
    {
        "name": "learn_from_feedback",
        "description": (
            "Huấn luyện nhân sự AI từ góp ý hoặc bản sửa bài của CEO (có Cổng tin cậy N >= 2 chống học vẹt; "
            "đặt `force_promote=true` nếu là luật cứng áp dụng ngay)."
        ),
        "inputSchema": {
            "type": "object",
            "required": ["department", "rule_summary"],
            "properties": {
                "department": {"type": "string"},
                "rule_summary": {"type": "string"},
                "pattern_key": {"type": "string"},
                "wrong_pattern": {"type": "string"},
                "right_pattern": {"type": "string"},
                "ai_draft": {"type": "string"},
                "ceo_final": {"type": "string"},
                "force_promote": {"type": "boolean", "default": False},
            },
        },
    },
    {
        "name": "save_handoff",
        "description": "Lưu bàn giao cuối phiên & cập nhật bảng `ops/STATE.md`.",
        "inputSchema": {
            "type": "object",
            "required": ["department", "working_on", "next_steps"],
            "properties": {
                "department": {"type": "string"},
                "working_on": {"type": "string"},
                "completed": {"type": "string"},
                "blocked_by": {"type": "string"},
                "next_steps": {"type": "string"},
            },
        },
    },
    {
        "name": "verify_vietnamese_copy",
        "description": "Chấm điểm tự động bài viết tiếng Việt: bắt văn mẫu AI, dấu '—', từ cấm Ads NĐ 38/2021 và số liệu thiếu `[FACT-xxx]`.",
        "inputSchema": {
            "type": "object",
            "required": ["text"],
            "properties": {
                "text": {"type": "string"},
                "require_citations_for_numbers": {"type": "boolean", "default": True},
            },
        },
    },
]


def handle_mcp_call(conn: sqlite3.Connection, name: str, args: dict[str, Any]) -> Any:
    if name == "office_brief":
        return {"brief": build_startup_brief(conn, department=args.get("department", "global"))}
    if name == "memory_remember":
        return remember_fact(
            conn,
            title=args["title"],
            content=args["content"],
            department=args.get("department", "global"),
            category=args.get("category", "fact"),
            subject_key=args.get("subject_key"),
            tags=args.get("tags"),
            source_ref=args.get("source_ref"),
            valid_from=args.get("valid_from"),
            valid_until=args.get("valid_until"),
            pinned=bool(args.get("pinned", False)),
        )
    if name == "memory_recall":
        return recall_memories(
            conn,
            query=args["query"],
            department=args.get("department"),
            strict_department=bool(args.get("strict_department", False)),
            as_of=args.get("as_of"),
            limit=int(args.get("limit", 8)),
            include_history=bool(args.get("include_history", False)),
        )
    if name == "learn_from_feedback":
        return learn_from_feedback(
            conn,
            department=args["department"],
            rule_summary=args["rule_summary"],
            pattern_key=args.get("pattern_key"),
            wrong_pattern=args.get("wrong_pattern"),
            right_pattern=args.get("right_pattern"),
            ai_draft=args.get("ai_draft"),
            ceo_final=args.get("ceo_final"),
            force_promote=bool(args.get("force_promote", False)),
        )
    if name == "save_handoff":
        return save_handoff(
            conn,
            department=args["department"],
            working_on=args["working_on"],
            next_steps=args["next_steps"],
            completed=args.get("completed", ""),
            blocked_by=args.get("blocked_by", "Không có"),
        )
    if name == "verify_vietnamese_copy":
        return verify_vietnamese_copy(
            text=args["text"],
            require_citations_for_numbers=bool(args.get("require_citations_for_numbers", True)),
        )
    raise ValueError(f"Unknown tool: {name}")


def run_stdio_mcp_server(*, enable_background_poller: bool = True) -> None:
    conn = init_db()
    poller = ChannelOutboxPoller(db_path=DEFAULT_DB_PATH)
    try:
        for raw_line in sys.stdin:
            line = raw_line.strip()
            if not line:
                continue
            try:
                msg = json.loads(line)
            except json.JSONDecodeError:
                continue

            msg_id = msg.get("id")
            method = msg.get("method", "")
            if msg_id is None:
                if method == "notifications/initialized":
                    poller.mark_initialized()
                    poller.drain_once()
                    if enable_background_poller and poller.is_ready():
                        poller.start_background()
                continue

            post_drain = False
            try:
                if method == "initialize":
                    result = {
                        "protocolVersion": "2024-11-05",
                        "capabilities": {
                            "tools": {},
                            "experimental": {"claude/channel": {}},
                        },
                        "serverInfo": {"name": "ai-office-memory", "version": "2.0.0"},
                    }
                elif method == "ping":
                    result = {}
                elif method == "tools/list":
                    result = {"tools": MCP_TOOLS}
                elif method == "tools/call":
                    params = msg.get("params", {}) or {}
                    tool_name = params.get("name", "")
                    tool_args = params.get("arguments", {}) or {}
                    if tool_name == "office_brief" and isinstance(tool_args, dict):
                        poller.bind_department(tool_args.get("department"))
                        post_drain = True
                    tool_output = handle_mcp_call(conn, tool_name, tool_args)
                    result = {
                        "content": [
                            {"type": "text", "text": json.dumps(tool_output, ensure_ascii=False, indent=2)}
                        ],
                        "isError": bool(isinstance(tool_output, dict) and tool_output.get("ok") is False),
                    }
                else:
                    poller.write_jsonrpc_line(
                        {
                            "jsonrpc": "2.0",
                            "id": msg_id,
                            "error": {"code": -32601, "message": f"Method not found: {method}"},
                        }
                    )
                    continue
                response = {"jsonrpc": "2.0", "id": msg_id, "result": result}
            except Exception as exc:  # noqa: BLE001
                response = {
                    "jsonrpc": "2.0",
                    "id": msg_id,
                    "error": {"code": -32000, "message": str(exc)},
                }
            poller.write_jsonrpc_line(response)
            if post_drain:
                poller.drain_once()
                if enable_background_poller and poller.is_ready():
                    poller.start_background()
    finally:
        poller.stop()
        conn.close()


def run_cli(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description="AI Office Memory CLI v2.0")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_brief = sub.add_parser("brief", help="Print startup brief")
    p_brief.add_argument("--dept", default="global")

    p_stats = sub.add_parser("stats", help="Print DB statistics")

    args = parser.parse_args(argv)
    conn = init_db()
    if args.cmd == "brief":
        print(build_startup_brief(conn, department=args.dept))
        return 0
    if args.cmd == "stats":
        counts = dict(conn.execute("SELECT status, COUNT(*) FROM memories GROUP BY status").fetchall())
        lessons_cnt = conn.execute("SELECT COUNT(*) FROM coaching_lessons").fetchone()[0]
        staged_cnt = conn.execute("SELECT COUNT(*) FROM coaching_candidates WHERE promoted = 0").fetchone()[0]
        print(
            json.dumps(
                {
                    "db_path": str(DEFAULT_DB_PATH),
                    "memories_by_status": counts,
                    "promoted_lessons": lessons_cnt,
                    "staged_candidates": staged_cnt,
                },
                ensure_ascii=False,
                indent=2,
            )
        )
        return 0
    return 1


def _resolve_v3_python(engine_root: Path, office_root: Path) -> Path | None:
    rel_candidates = (
        (Path(".venv") / "Scripts" / "python.exe", Path(".venv") / "bin" / "python")
        if os.name == "nt"
        else (Path(".venv") / "bin" / "python", Path(".venv") / "Scripts" / "python.exe")
    )
    for base in (engine_root, office_root):
        for rel in rel_candidates:
            cand = base / rel
            if cand.is_file():
                return cand
    for env_key in ("AI_OFFICE_PYTHON", "ALL1_PYTHON"):
        raw = os.environ.get(env_key, "").strip()
        if raw:
            cand = Path(raw).expanduser()
            if cand.is_file():
                return cand
    return None


def _is_same_interpreter(target_py: Path) -> bool:
    cur_exe = os.path.normcase(os.path.abspath(sys.executable))
    tgt_exe = os.path.normcase(os.path.abspath(str(target_py)))
    if cur_exe == tgt_exe:
        return True
    if target_py.parent.name.lower() in ("scripts", "bin"):
        cur_prefix = os.path.normcase(str(Path(sys.prefix).resolve()))
        tgt_prefix = os.path.normcase(str(target_py.parent.parent.resolve()))
        if cur_prefix == tgt_prefix:
            return True
    return False


def _launch_v3_or_fallback() -> None:
    engine_root = Path(__file__).resolve().parent.parent
    v3_pkg = engine_root / "src" / "ai_office" / "mcp_server.py"
    if not v3_pkg.is_file() or os.environ.get("AI_OFFICE_FORCE_STDLIB") == "1":
        run_stdio_mcp_server()
        return

    src_str = str(engine_root / "src")
    venv_py = _resolve_v3_python(engine_root, DEFAULT_OFFICE_ROOT)
    if (
        venv_py is not None
        and not _is_same_interpreter(venv_py)
        and os.environ.get("_AI_OFFICE_MCP_REEXEC") != "1"
    ):
        env = dict(os.environ)
        existing_pp = env.get("PYTHONPATH", "")
        env["PYTHONPATH"] = f"{src_str}{os.pathsep}{existing_pp}" if existing_pp else src_str
        env["_AI_OFFICE_MCP_REEXEC"] = "1"
        cmd = [str(venv_py), "-m", "ai_office.mcp_server"]
        if os.name == "nt":
            import subprocess

            raise SystemExit(subprocess.run(cmd, env=env, check=False).returncode)
        os.execve(str(venv_py), cmd, env)

    if src_str not in sys.path:
        sys.path.insert(0, src_str)
    from ai_office.mcp_server import run_stdio_server

    run_stdio_server()


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--cli":
        raise SystemExit(run_cli(sys.argv[2:]))
    _launch_v3_or_fallback()
