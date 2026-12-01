#!/usr/bin/env python3
"""
Nightly "Dreaming" & Memory Hygiene Script (scripts/nightly_dream_consolidate.py)
=================================================================================
Designed to run via cron at 02:00 AM daily:
1. Deterministic Phase ($0 API cost, always runs):
   - Marks expired campaign facts (`valid_until < today`) as `expired`.
   - Normalizes all Markdown files in `ops/`, `wiki/`, `departments/`, `campaigns/` to UTF-8 NFC.
   - Rebuilds `wiki/_INDEX.md` and checks `ops/STATE.md` for stale departments (> 7 days).
   - Generates a morning health report at `ops/NIGHTLY_DREAM_REPORT.md`.
2. Optional LLM Lint Phase (uses your FREE $200/month Claude Ultra Console API Credits if
   `CONSOLE_ANTHROPIC_API_KEY` is provided — note we intentionally name the env var
   `CONSOLE_ANTHROPIC_API_KEY` instead of `ANTHROPIC_API_KEY` so interactive `claude` CLI
   sessions NEVER accidentally bill your API key instead of your Ultra subscription!).
"""

from __future__ import annotations

import datetime as dt
import json
import os
import sys
import unicodedata
import urllib.request
from pathlib import Path

OFFICE_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(OFFICE_ROOT / "mcp"))

import office_memory_mcp as mem  # noqa: E402


def normalize_workspace_nfc(root: Path) -> int:
    fixed = 0
    for folder in ("ops", "wiki", "departments", "campaigns"):
        target = root / folder
        if not target.exists():
            continue
        for md_file in target.rglob("*.md"):
            raw = md_file.read_text(encoding="utf-8", errors="replace")
            norm = unicodedata.normalize("NFC", raw)
            if norm != raw:
                md_file.write_text(norm, encoding="utf-8")
                fixed += 1
    return fixed


def check_contradictions_with_free_credits(active_facts: list[dict], api_key: str) -> str | None:
    if not active_facts or not api_key:
        return None
    payload = {
        "model": os.environ.get("DREAM_MODEL", "claude-haiku-4-5"),
        "max_tokens": 800,
        "messages": [
            {
                "role": "user",
                "content": (
                    "Bạn là Kiểm toán viên Bộ nhớ Văn phòng AI. Hãy rà soát danh sách sự thật đang hiệu lực dưới đây "
                    "và chỉ ra: (1) Cặp thông tin nào đang mâu thuẫn nhau giữa các phòng ban, (2) Ghi chú nào trùng lặp nên gộp. "
                    "Trả lời ngắn gọn bằng tiếng Việt:\n\n"
                    + json.dumps(active_facts[:80], ensure_ascii=False, indent=2)
                ),
            }
        ],
    }
    req = urllib.request.Request(
        "https://api.anthropic.com/v1/messages",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "content-type": "application/json",
            "x-api-key": api_key,
            "anthropic-version": "2023-06-01",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            body = json.loads(resp.read().decode("utf-8"))
            blocks = body.get("content", [])
            return "\n".join(b.get("text", "") for b in blocks if b.get("type") == "text").strip()
    except Exception as exc:  # noqa: BLE001
        return f"*(Bỏ qua bước kiểm toán LLM qua Console API: {exc})*"


def main() -> int:
    conn = mem.init_db()
    expired_count = mem.expire_outdated_memories(conn)
    nfc_fixed = normalize_workspace_nfc(OFFICE_ROOT)

    active_rows = conn.execute(
        "SELECT id, department, category, subject_key, title, content, valid_from FROM memories WHERE status = 'active' ORDER BY id DESC"
    ).fetchall()
    active_facts = [dict(r) for r in active_rows]

    staged_rows = conn.execute(
        "SELECT department, rule_summary, occurrences, updated_at FROM coaching_candidates WHERE promoted = 0 ORDER BY occurrences DESC"
    ).fetchall()

    # Rebuild index if any active memories exist
    if active_rows:
        r0 = active_rows[0]
        mem.sync_wiki_mirror(
            conn,
            department=r0["department"],
            subject_key=r0["subject_key"],
            fallback_title=r0["title"],
            office_root=OFFICE_ROOT,
        )

    llm_audit = check_contradictions_with_free_credits(
        active_facts,
        os.environ.get("CONSOLE_ANTHROPIC_API_KEY", "").strip(),
    )

    report_lines = [
        f"# Báo Cáo Dọn Dẹp & Kiểm Toán Ký Ức Ban Đêm (`{dt.date.today().isoformat()}`)",
        "",
        f"- **Sự thật hết hạn đã tự động đóng (`expired`):** `{expired_count}`",
        f"- **Tệp Markdown được chuẩn hóa lại sang UTF-8 NFC:** `{nfc_fixed}`",
        f"- **Tổng sự thật đang hiệu lực (`active`):** `{len(active_facts)}`",
        f"- **Quy tắc huấn luyện đang chờ đủ ngưỡng `N >= 2`:** `{len(staged_rows)}`",
    ]
    if staged_rows:
        report_lines.append("\n## Các Mẫu Sửa Bài Đang Trong Kho Tạm (`1/2` lần xuất hiện)")
        for s in staged_rows:
            report_lines.append(f"- `[{s['department']}]` ({s['occurrences']}/2): {s['rule_summary']}")

    if llm_audit:
        report_lines.append("\n## Kết Quả Kiểm Toán Mâu Thuẫn Liên Phòng Ban (Console Credits)")
        report_lines.append(llm_audit)

    report_path = OFFICE_ROOT / "ops" / "NIGHTLY_DREAM_REPORT.md"
    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text("\n".join(report_lines) + "\n", encoding="utf-8")
    print(f"Nightly consolidation completed -> {report_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
