#!/usr/bin/env python3
"""
Zero-Loss Anti-Amnesia Hook Pipeline (.claude/hooks/memory_shield_hook.py)
==========================================================================
Protects Claude Code sessions from context loss across `/compact`, `auto-compact`,
and `--resume`:
1. `PostToolUse` (Edit|Write): Logs touched department file paths into a per-session
   Write-Ahead Log (WAL) AND normalizes modified `.md` files to Unicode NFC on disk.
2. `Stop`: Captures micro-checkpoint of the latest turn progress.
3. `PreCompact`: Archives raw `.jsonl` transcript before summarization + compiles
   deterministic Handover Document (< 8,500 chars, under Claude Code's 10k cap)
   combining numeric constraints, touched department files, and SQLite Office Brief.
4. `SessionStart` (`startup|compact|resume`): Injects the SQLite Office Brief (on startup)
   and full Post-Compaction Handover (`hookSpecificOutput.additionalContext`) on `compact|resume`,
   instructing Claude to re-read active department files so lazy-loaded Subfolder `CLAUDE.md`
   and Path-Scoped `.claude/rules/` automatically reactivate!
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import unicodedata
from datetime import datetime, timezone
from pathlib import Path

MAX_INJECT_CHARS = 8500


def now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def nfc(s: str) -> str:
    return unicodedata.normalize("NFC", s)


def resolve_project_root(cwd: str) -> Path:
    env_dir = os.environ.get("CLAUDE_PROJECT_DIR")
    if env_dir:
        return Path(env_dir).resolve()
    if cwd:
        return Path(cwd).resolve()
    return Path(__file__).resolve().parent.parent.parent


def get_db_brief(project_root: Path) -> str:
    mcp_script = project_root / "mcp" / "office_memory_mcp.py"
    if not mcp_script.exists():
        return ""
    try:
        proc = subprocess.run(
            [sys.executable, str(mcp_script), "--cli", "brief", "--dept", "global"],
            cwd=str(project_root),
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
        return proc.stdout.strip() if proc.returncode == 0 else ""
    except Exception:  # noqa: BLE001
        return ""


def extract_transcript_signals(transcript_path: str) -> dict[str, list[str]]:
    prompts: list[str] = []
    touched_files: list[str] = []
    constraints: list[str] = []

    p = Path(transcript_path) if transcript_path else None
    if not p or not p.exists():
        return {"prompts": prompts, "touched_files": touched_files, "constraints": constraints}

    lines = p.read_text(encoding="utf-8", errors="replace").splitlines()
    for raw in lines[-400:]:
        try:
            entry = json.loads(raw)
        except json.JSONDecodeError:
            continue

        msg = entry.get("message", {})
        role = msg.get("role") or entry.get("type")
        content = msg.get("content", "")

        texts: list[str] = []
        if isinstance(content, str):
            texts.append(content)
        elif isinstance(content, list):
            for block in content:
                if not isinstance(block, dict):
                    continue
                if block.get("type") == "text":
                    texts.append(block.get("text", ""))
                elif block.get("type") == "tool_use" and block.get("name") in ("Edit", "Write", "Read"):
                    fp = block.get("input", {}).get("file_path")
                    if fp and fp not in touched_files:
                        touched_files.append(fp)

        joined = nfc("\n".join(t.strip() for t in texts if t.strip()))
        if role == "user" and joined and not joined.startswith("<system-reminder>"):
            prompts.append(joined[:350])
            c_pat = r"(?:không được|bắt buộc|luôn luôn|cấm|deadline|ngân sách|kpi|giá|chiết khấu|tối đa|tối thiểu)[^.\n]{0,140}"
            for m in re.findall(c_pat, joined, flags=re.IGNORECASE):
                clean_m = m.strip()
                if clean_m and clean_m not in constraints:
                    constraints.append(clean_m)

    return {
        "prompts": prompts[-8:],
        "touched_files": touched_files[-15:],
        "constraints": constraints[-15:],
    }


def handle_post_tool_use(data: dict, state_dir: Path) -> None:
    session_id = data.get("session_id", "default")
    if data.get("tool_name") in ("Edit", "Write"):
        fp = data.get("tool_input", {}).get("file_path", "")
        if fp:
            p = Path(fp)
            # Automatically normalize Markdown files to Unicode NFC on disk!
            if p.exists() and p.is_file() and p.suffix.lower() in (".md", ".mdx", ".txt"):
                try:
                    raw_txt = p.read_text(encoding="utf-8")
                    norm_txt = nfc(raw_txt)
                    if norm_txt != raw_txt:
                        p.write_text(norm_txt, encoding="utf-8")
                except Exception:  # noqa: BLE001
                    pass

            rec = {"ts": now_iso(), "event": "file_modified", "file_path": fp}
            with (state_dir / f"wal_{session_id}.jsonl").open("a", encoding="utf-8") as f:
                f.write(json.dumps(rec, ensure_ascii=False) + "\n")


def handle_stop(data: dict, state_dir: Path) -> None:
    if data.get("stop_hook_active"):
        return
    session_id = data.get("session_id", "default")
    last_msg = nfc((data.get("last_assistant_message") or "").strip())
    if last_msg:
        rec = {"ts": now_iso(), "event": "turn_checkpoint", "summary_tail": last_msg[:600]}
        with (state_dir / f"wal_{session_id}.jsonl").open("a", encoding="utf-8") as f:
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")


def handle_pre_compact(data: dict, project_root: Path, state_dir: Path) -> None:
    session_id = data.get("session_id", "default")
    transcript_path = data.get("transcript_path", "")
    trigger = data.get("trigger", "auto")

    if transcript_path and Path(transcript_path).exists():
        arch_dir = state_dir / "transcript_archives"
        arch_dir.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
        shutil.copy2(transcript_path, arch_dir / f"{session_id}_{stamp}_{trigger}.jsonl")

    signals = extract_transcript_signals(transcript_path)
    wal_path = state_dir / f"wal_{session_id}.jsonl"
    mod_files: list[str] = []
    checkpoints: list[str] = []

    if wal_path.exists():
        for raw in wal_path.read_text(encoding="utf-8", errors="replace").splitlines()[-100:]:
            try:
                rec = json.loads(raw)
                if rec.get("event") == "file_modified" and rec["file_path"] not in mod_files:
                    mod_files.append(rec["file_path"])
                elif rec.get("event") == "turn_checkpoint":
                    checkpoints.append(rec["summary_tail"])
            except json.JSONDecodeError:
                continue

    all_files = list(dict.fromkeys(mod_files + signals["touched_files"]))
    db_brief = get_db_brief(project_root)

    lines = [
        f"# [KHIÊN BẢO TOÀN KÝ ỨC HẬU COMPACTION] Phiên `{session_id}` ({trigger} @ {now_iso()})",
        "",
        "## 1. Ràng Buộc & Con Số Cứng Trong Phiên (BẮT BUỘC GIỮ NGUYÊN)",
    ]
    for c in signals["constraints"] or ["(Xem CURRENT_RULES.md và mục 3 bên dưới)"]:
        lines.append(f"- {c}")

    if all_files:
        lines.append("\n## 2. File Phòng Ban Đang Thao Tác (Gọi `Read` 1 file để kích hoạt lại Subfolder `CLAUDE.md` & `.claude/rules/`!)")
        for fp in all_files[-10:]:
            lines.append(f"- `{fp}`")

    if checkpoints:
        lines.append("\n## 3. Điểm Dừng Ngay Trước Khi Nén")
        lines.append(checkpoints[-1][:700])

    if db_brief:
        lines.append("\n## 4. Trạng Thái Tổ Chức Từ `office_brain.db`")
        lines.append(db_brief[:3000])

    (state_dir / f"handover_{session_id}.md").write_text("\n".join(lines), encoding="utf-8")


def handle_post_compact(data: dict, state_dir: Path) -> None:
    session_id = data.get("session_id", "default")
    summary_len = len(data.get("compact_summary", ""))
    with (state_dir / f"compact_audit_{session_id}.log").open("a", encoding="utf-8") as f:
        f.write(f"[{now_iso()}] PostCompact completed (summary_chars={summary_len})\n")


def handle_session_start(data: dict, project_root: Path, state_dir: Path) -> None:
    session_id = data.get("session_id", "default")
    source = data.get("source", "startup")
    handover_file = state_dir / f"handover_{session_id}.md"

    if source in ("compact", "resume") and handover_file.exists():
        injected = handover_file.read_text(encoding="utf-8")[:MAX_INJECT_CHARS]
    else:
        injected = get_db_brief(project_root)[:MAX_INJECT_CHARS]

    if injected:
        print(
            json.dumps(
                {
                    "hookSpecificOutput": {
                        "hookEventName": "SessionStart",
                        "additionalContext": injected,
                    }
                },
                ensure_ascii=False,
            )
        )


def main() -> None:
    try:
        raw = sys.stdin.read().strip()
        data = json.loads(raw) if raw else {}
    except json.JSONDecodeError:
        sys.exit(0)

    ev = data.get("hook_event_name", "")
    project_root = resolve_project_root(data.get("cwd", ""))
    state_dir = project_root / ".claude" / "state"
    state_dir.mkdir(parents=True, exist_ok=True)

    if ev == "PostToolUse":
        handle_post_tool_use(data, state_dir)
    elif ev == "Stop":
        handle_stop(data, state_dir)
    elif ev == "PreCompact":
        handle_pre_compact(data, project_root, state_dir)
    elif ev == "PostCompact":
        handle_post_compact(data, state_dir)
    elif ev == "SessionStart":
        handle_session_start(data, project_root, state_dir)
    sys.exit(0)


if __name__ == "__main__":
    main()
