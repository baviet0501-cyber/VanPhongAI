"""
Diff-Based Agent Coaching Engine (`ai_office.coaching`)
=======================================================
Implements "Sếp sửa bài -> AI tự rút bài học" with the N >= 2 Confidence Gate:
- Analyzes unified line diffs and phrase replacements between AI `draft_v1` and CEO `final`.
- Stages 1st-time situational edits in `coaching_candidates` (`occurrences = 1`).
- Automatically promotes recurring patterns (`occurrences >= 2`) or explicit `[LUẬT CỨNG]`
  overrides into permanent `coaching_lessons`, pinned FTS/Neural memory, and
  `departments/<dept>/LESSONS_LEARNED.md`!
"""

from __future__ import annotations

import datetime as dt
import difflib
import hashlib
from pathlib import Path
from typing import Any

from .text_vn import fold_vn, nfc


def analyze_draft_vs_final(ai_draft: str, ceo_final: str) -> dict[str, Any]:
    """Extract structured replacements, deletions, and unified diff from AI draft vs CEO edit."""
    d_lines = [l.strip() for l in nfc(ai_draft).strip().splitlines() if l.strip()]
    f_lines = [l.strip() for l in nfc(ceo_final).strip().splitlines() if l.strip()]

    matcher = difflib.SequenceMatcher(None, d_lines, f_lines)
    replacements: list[dict[str, str]] = []
    deletions: list[str] = []

    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag == "replace":
            replacements.append(
                {
                    "ai_wrote": " ".join(d_lines[i1:i2]),
                    "ceo_rewrote": " ".join(f_lines[j1:j2]),
                }
            )
        elif tag == "delete":
            deletions.append(" ".join(d_lines[i1:i2]))

    diff_lines = list(
        difflib.unified_diff(
            d_lines,
            f_lines,
            fromfile="ai_draft_v1",
            tofile="ceo_approved_final",
            lineterm="",
            n=1,
        )
    )
    return {
        "similarity_ratio": round(matcher.ratio(), 3),
        "replacements": replacements[:10],
        "deletions": deletions[:10],
        "diff_excerpt": "\n".join(diff_lines[:35]),
    }


def record_coaching_feedback(
    store: Any,
    *,
    department: str,
    rule_summary: str,
    pattern_key: str | None = None,
    wrong_pattern: str | None = None,
    right_pattern: str | None = None,
    ai_draft: str | None = None,
    ceo_final: str | None = None,
    force_promote: bool = False,
    office_root: Path,
) -> dict[str, Any]:
    dept = nfc(department).strip().lower()
    if dept not in store.VALID_DEPARTMENTS:
        dept = "content"
    rule_nfc = nfc(rule_summary).strip()

    diff_info: dict[str, Any] = {}
    diff_excerpt: str | None = None
    if ai_draft and ceo_final:
        diff_info = analyze_draft_vs_final(ai_draft, ceo_final)
        diff_excerpt = diff_info["diff_excerpt"]
        if not wrong_pattern and diff_info["replacements"]:
            wrong_pattern = diff_info["replacements"][0]["ai_wrote"][:160]
        if not right_pattern and diff_info["replacements"]:
            right_pattern = diff_info["replacements"][0]["ceo_rewrote"][:160]

    basis = fold_vn(pattern_key or wrong_pattern or rule_nfc)
    phash = hashlib.sha1(f"{dept}:{basis}".encode("utf-8")).hexdigest()[:16]
    now = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()
    today = dt.date.today().isoformat()

    existing = store.conn.execute(
        "SELECT occurrences, promoted FROM coaching_candidates WHERE pattern_hash = ?",
        (phash,),
    ).fetchone()

    occurrences = (int(existing["occurrences"]) + 1) if existing else 1
    already_promoted = bool(existing["promoted"]) if existing else False
    should_promote = force_promote or ("[luat cung]" in fold_vn(rule_nfc)) or (occurrences >= 2)

    store.conn.execute(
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
            now,
            occurrences,
            1 if (should_promote or already_promoted) else 0,
        ),
    )

    if not should_promote:
        store.conn.commit()
        return {
            "ok": True,
            "status": "staged_candidate",
            "pattern_hash": phash,
            "occurrences": occurrences,
            "diff_analysis": diff_info,
            "message": (
                f"Đã lưu mẫu sửa bài ({occurrences}/2) vào kho tạm `coaching_candidates`. "
                "Lặp lại lần 2 (hoặc đặt `force_promote=true` / `[LUẬT CỨNG]`) sẽ thăng cấp thành Quy tắc Cứng!"
            ),
        }

    cur = store.conn.execute(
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
            now,
        ),
    )
    lesson_id = int(cur.lastrowid)

    lesson_body = f"QUY TẮC BẮT BUỘC: {rule_nfc}"
    if wrong_pattern:
        lesson_body += f" | TRÁNH: {nfc(wrong_pattern).strip()}"
    if right_pattern:
        lesson_body += f" | CHUẨN: {nfc(right_pattern).strip()}"

    store.remember(
        title=f"[Bài học #{lesson_id}] {rule_nfc[:80]}",
        content=lesson_body,
        department=dept,
        category="brand_rule",
        subject_key=f"lesson/{dept}/{phash}",
        tags=["quy tắc sếp sửa", "bài học", dept],
        pinned=True,
        created_by="ceo_coaching",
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

    entry = [f"## [{today}] Bài học #{lesson_id} (xác nhận {occurrences} lần): {rule_nfc}"]
    if wrong_pattern:
        entry.append(f"- **Cách làm SAI (Cấm lặp lại):** {nfc(wrong_pattern).strip()}")
    if right_pattern:
        entry.append(f"- **Cách làm ĐÚNG (Chuẩn CEO):** {nfc(right_pattern).strip()}")
    if diff_excerpt:
        entry.append(f"- **Bản đối chiếu Diff:**\n```diff\n{diff_excerpt}\n```")
    entry.append("")

    with lessons_file.open("a", encoding="utf-8") as f:
        f.write("\n".join(entry) + "\n")

    # Sync to central `ops/LESSONS_BOOK.md` ("Sổ bài học" dùng chung toàn văn phòng)
    central_book = office_root / "ops" / "LESSONS_BOOK.md"
    central_book.parent.mkdir(parents=True, exist_ok=True)
    if not central_book.exists():
        central_book.write_text(
            "# Sổ Bài Học Toàn Văn Phòng (`ops/LESSONS_BOOK.md`)\n\n"
            "> Mọi bài học lặp lại `N >= 2` trở thành Quy tắc Cứng; lặp lại **`N >= 3` tự động ghi thẳng vào SOUL** của nhân sự đó!\n\n",
            encoding="utf-8",
        )
    with central_book.open("a", encoding="utf-8") as cb:
        cb.write(f"- **[{today} | `{dept}` | Lần #{occurrences}]** {rule_nfc}\n")

    # Ebook Rule-of-3 (`Trang 9, 49, 65`): "Quy tắc nào lặp lại 3 lần -> chép thẳng vào SOUL của nhân sự đó"
    promoted_to_soul = occurrences >= 3 or ("[soul]" in fold_vn(rule_nfc))
    soul_file: Path | None = None
    if promoted_to_soul:
        soul_file = office_root / "departments" / dept / "SOUL_EVOLVED_RULES.md"
        if not soul_file.exists():
            soul_file.write_text(
                f"# Quy Tắc Cốt Lõi Đã Khắc Vào SOUL — Phòng `{dept.upper()}` (`N >= 3`)\n\n",
                encoding="utf-8",
            )
        existing_soul = soul_file.read_text(encoding="utf-8")
        if phash not in existing_soul:
            with soul_file.open("a", encoding="utf-8") as sf:
                sf.write(f"- **[SOUL-{phash[:8]} | {today}]** {lesson_body}\n")

    # Sync to canonical `wiki/so-bai-hoc.md` (closing v4 Coaching <-> v5 Agent Wiki split)
    from .skill_evolution import sync_lesson_to_wiki_so_bai_hoc

    sync_lesson_to_wiki_so_bai_hoc(
        office_root,
        lesson_date=today,
        error_summary=rule_nfc,
        task_code="chưa có dữ liệu",
        role_slug=dept,
        impact=f"Huấn luyện trực tiếp ({occurrences} lần)",
        root_cause="Danh sách kiểm chưa bắt được lỗi",
        fix_target=f"`departments/{dept}/LESSONS_LEARNED.md` (#{lesson_id})",
        approved_date=today,
    )

    store.conn.commit()
    return {
        "ok": True,
        "status": "promoted_to_soul" if promoted_to_soul else "promoted_to_permanent_rule",
        "promoted_to_soul": promoted_to_soul,
        "soul_file": str(soul_file) if soul_file else None,
        "lesson_id": lesson_id,
        "occurrences": occurrences,
        "department": dept,
        "lessons_file": str(lessons_file),
        "diff_analysis": diff_info,
    }
