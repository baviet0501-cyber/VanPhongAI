"""
13 Canonical `wiki/*.md` Pages <-> `office_brain.db` Bidirectional Sync (`ai_office.wiki_sync`)
===============================================================================================
Maintains the strict boundary between:
1. The 13 top-level canonical enterprise wiki pages (`wiki/*.md`), edited directly by their
   Single-Writer `owner_role` and gated by CEO approval (`CHƯA DUYỆT` vs `ĐÃ DUYỆT`).
2. `office_brain.db` (`OfficeMemoryStore`), where unapproved wiki edits are ingested strictly
   as `confidence_tier="HYPOTHESIS"` so `store.recall(..., verified_only=True)` never leaks
   unapproved facts or prices until CEO approval promotes them to `VERIFIED` and refreshes
   the delimited sync block in `CURRENT_RULES.md`.
"""

from __future__ import annotations

import datetime as dt
import re
from pathlib import Path
from typing import Any

from .memory_store import OfficeMemoryStore
from .roster_catalog import (
    CANONICAL_ROLE_DEPARTMENT_KEYS,
    VALID_MEMORY_DEPARTMENTS,
    resolve_canonical_slug,
)
from .security import redact_secrets
from .text_vn import nfc

STATUS_APPROVED = "ĐÃ DUYỆT"
STATUS_UNAPPROVED = "CHƯA DUYỆT"
STATUS_MISSING = "CHƯA TẠO"

CURRENT_RULES_SYNC_START = "<!-- AI_OFFICE_WIKI_SYNC_START -->"
CURRENT_RULES_SYNC_END = "<!-- AI_OFFICE_WIKI_SYNC_END -->"

CANONICAL_WIKI_PAGES: dict[str, str] = {
    "ho-so-doanh-nghiep.md": "ceo",
    "thuong-hieu.md": "leader",
    "bo-nhan-dien.md": "media",
    "san-pham.md": "san-pham-dao-tao",
    "khach-hang.md": "nghien-cuu",
    "doi-thu.md": "nghien-cuu",
    "nguon-nghien-cuu.md": "nghien-cuu",
    "faq-da-duyet.md": "sale-cskh",
    "bang-chung.md": "leader",
    "ngan-hang-hook.md": "content",
    "kenh-tai-nguyen.md": "social",
    "tuyen-noi-dung.md": "leader",
    "so-bai-hoc.md": "ceo",
}

PINNED_CANONICAL_WIKI_PAGES: frozenset[str] = frozenset(
    {
        "ho-so-doanh-nghiep.md",
        "san-pham.md",
        "thuong-hieu.md",
    }
)

CURRENT_RULES_SYNC_PAGES: tuple[tuple[str, str], ...] = (
    ("ho-so-doanh-nghiep.md", "Hồ sơ doanh nghiệp"),
    ("san-pham.md", "Sản phẩm & Bảng giá"),
)

_STATUS_LINE_RE = re.compile(
    r"^(?P<prefix>[ \t]*(?:[-*>][ \t]+)?"
    r"(?:"
    r"\*\*Trạng[ \t]+thái[ \t]*:\*\*"
    r"|\*\*Trạng[ \t]+thái\*\*[ \t]*:"
    r"|(?P<line_bold>\*\*)Trạng[ \t]+thái[ \t]*:"
    r"|Trạng[ \t]+thái[ \t]*:"
    r")"
    r"[ \t]*)"
    r"(?P<raw_value>[^\n]*?)[ \t]*$",
    flags=re.IGNORECASE | re.MULTILINE,
)
_H1_RE = re.compile(r"^#[ \t]+[^\n]*$", flags=re.MULTILINE)
_APPROVAL_HISTORY_HEADING_RE = re.compile(
    r"^##[ \t]+Lịch\s+sử\s+duyệt[ \t]*$",
    flags=re.IGNORECASE | re.MULTILINE,
)
_NEXT_H2_RE = re.compile(r"^##[ \t]+", flags=re.MULTILINE)
_MISSING_DATA_RE = re.compile(r"chưa\s+có\s+dữ\s+liệu", flags=re.IGNORECASE)


def _memory_department_for_role(role_slug: str) -> str:
    canonical = resolve_canonical_slug(role_slug)
    dept = CANONICAL_ROLE_DEPARTMENT_KEYS.get(canonical, "global")
    return dept if dept in VALID_MEMORY_DEPARTMENTS else "global"


def _normalize_canonical_page_name(page_name: str) -> str:
    clean = nfc(page_name).strip()
    if not clean or "/" in clean or "\\" in clean:
        raise ValueError(f"Invalid canonical wiki page name: {page_name!r}")
    if not clean.endswith(".md"):
        clean = f"{clean}.md"
    if clean not in CANONICAL_WIKI_PAGES:
        raise ValueError(
            f"Unknown canonical wiki page {clean!r}; expected one of the 13 canonical pages in wiki/."
        )
    return clean


def _read_markdown_nfc(path: Path) -> tuple[str, bool]:
    """Read Markdown handling UTF-8 BOM and return `(nfc_text, needed_normalization)`."""
    raw_bytes = path.read_bytes()
    has_bom = raw_bytes.startswith(b"\xef\xbb\xbf")
    raw_text = raw_bytes.decode("utf-8-sig")
    if "\r\n" in raw_text or "\r" in raw_text:
        raw_text = raw_text.replace("\r\n", "\n").replace("\r", "\n")
    normalized = nfc(raw_text)
    return normalized, (has_bom or normalized != raw_text)


def _write_markdown_nfc(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(nfc(text), encoding="utf-8", newline="\n")


def _extract_approval_status(text_nfc: str) -> str:
    m = _STATUS_LINE_RE.search(text_nfc)
    if not m:
        return STATUS_UNAPPROVED
    val = nfc(m.group("raw_value")).strip().strip("*").strip().upper()
    if STATUS_UNAPPROVED in val:
        return STATUS_UNAPPROVED
    if STATUS_APPROVED in val:
        return STATUS_APPROVED
    return STATUS_UNAPPROVED


def _format_status_replacement(match: re.Match[str], new_status: str) -> str:
    prefix = match.group("prefix")
    if not prefix.endswith((" ", "\t")):
        prefix = f"{prefix} "
    raw_value = match.group("raw_value").strip()
    if match.group("line_bold"):
        return f"{prefix}{new_status}**"
    if raw_value.startswith("**") and raw_value.endswith("**") and len(raw_value) >= 4:
        return f"{prefix}**{new_status}**"
    return f"{prefix}{new_status}"


def _set_approval_status(text_nfc: str, new_status: str) -> str:
    if _STATUS_LINE_RE.search(text_nfc):
        return _STATUS_LINE_RE.sub(
            lambda m: _format_status_replacement(m, new_status),
            text_nfc,
            count=1,
        )
    status_line = f"- Trạng thái: {new_status}"
    h1 = _H1_RE.search(text_nfc)
    if h1:
        insert_pos = h1.end()
        rest = text_nfc[insert_pos:]
        if rest.startswith("\n"):
            return f"{text_nfc[:insert_pos]}\n{status_line}{rest}"
        return f"{text_nfc[:insert_pos]}\n{status_line}\n{rest}"
    if not text_nfc.strip():
        return f"{status_line}\n"
    return f"{status_line}\n\n{text_nfc}"


def _append_approval_audit_line(text_nfc: str, audit_line: str) -> str:
    m = _APPROVAL_HISTORY_HEADING_RE.search(text_nfc)
    if not m:
        base = text_nfc.rstrip("\n")
        return f"{base}\n\n## Lịch sử duyệt\n\n{audit_line}\n"
    next_h2 = _NEXT_H2_RE.search(text_nfc, m.end())
    if next_h2:
        before = text_nfc[: next_h2.start()].rstrip("\n")
        after = text_nfc[next_h2.start() :]
        return f"{before}\n{audit_line}\n\n{after}"
    base = text_nfc.rstrip("\n")
    return f"{base}\n{audit_line}\n"


def _strip_stray_sync_markers(text: str) -> str:
    cleaned = re.sub(
        rf"^[ \t]*(?:{re.escape(CURRENT_RULES_SYNC_START)}|{re.escape(CURRENT_RULES_SYNC_END)})[ \t]*\n?",
        "",
        text,
        flags=re.MULTILINE,
    )
    return cleaned.replace(CURRENT_RULES_SYNC_START, "").replace(CURRENT_RULES_SYNC_END, "")


def _extract_approved_page_summary(page_path: Path, max_chars: int = 2500) -> str | None:
    if not page_path.is_file():
        return None
    text_nfc, _ = _read_markdown_nfc(page_path)
    if _extract_approval_status(text_nfc) != STATUS_APPROVED:
        return None
    m = _APPROVAL_HISTORY_HEADING_RE.search(text_nfc)
    if m:
        next_h2 = _NEXT_H2_RE.search(text_nfc, m.end())
        if next_h2:
            text_nfc = text_nfc[: m.start()].rstrip() + "\n\n" + text_nfc[next_h2.start() :]
        else:
            text_nfc = text_nfc[: m.start()].rstrip()

    text_nfc = redact_secrets(text_nfc)
    text_nfc = text_nfc.replace(CURRENT_RULES_SYNC_START, "").replace(CURRENT_RULES_SYNC_END, "")

    body_lines: list[str] = []
    skipped_status = False
    for line in text_nfc.splitlines():
        stripped = line.strip()
        if not stripped:
            continue
        if stripped.startswith("# "):
            continue
        if not skipped_status and _STATUS_LINE_RE.match(line):
            skipped_status = True
            continue
        body_lines.append(line.rstrip())

    summary = "\n".join(body_lines).strip()
    if not summary:
        return None
    if len(summary) > max_chars:
        summary = summary[: max_chars - 32].rstrip() + "\n...(xem đầy đủ trong `wiki/`)..."
    return summary


def _refresh_current_rules(office_root: Path) -> bool:
    wiki_dir = office_root / "wiki"
    timestamp = dt.datetime.now().strftime("%Y-%m-%d %H:%M")

    block_lines = [
        CURRENT_RULES_SYNC_START,
        "## Thông Số Đồng Bộ Tự Động Từ Wiki Đã Duyệt",
        "",
        f"> Tự động cập nhật lúc `{timestamp}` sau khi CEO duyệt `wiki/ho-so-doanh-nghiep.md` hoặc `wiki/san-pham.md`.",
        "",
    ]

    sections_added = 0
    for filename, heading in CURRENT_RULES_SYNC_PAGES:
        summary = _extract_approved_page_summary(wiki_dir / filename)
        if summary:
            sections_added += 1
            block_lines.append(f"### {heading} (`wiki/{filename}`)")
            block_lines.append(summary)
            block_lines.append("")

    if sections_added == 0:
        block_lines.append("_Chưa có trang `ho-so-doanh-nghiep.md` hoặc `san-pham.md` nào ở trạng thái ĐÃ DUYỆT._")
        block_lines.append("")

    block_lines.append(CURRENT_RULES_SYNC_END)
    sync_block = "\n".join(block_lines)

    rules_path = office_root / "CURRENT_RULES.md"
    if rules_path.is_file():
        existing, _ = _read_markdown_nfc(rules_path)
        blocks: list[tuple[int, int]] = []
        search_from = 0
        while True:
            s_idx = existing.find(CURRENT_RULES_SYNC_START, search_from)
            if s_idx == -1:
                break
            e_idx = existing.find(CURRENT_RULES_SYNC_END, s_idx + len(CURRENT_RULES_SYNC_START))
            if e_idx == -1:
                break
            end_of_marker = e_idx + len(CURRENT_RULES_SYNC_END)
            blocks.append((s_idx, end_of_marker))
            search_from = end_of_marker

        if blocks:
            first_start, first_end = blocks[0]
            before = _strip_stray_sync_markers(existing[:first_start])
            tail_parts: list[str] = []
            prev_end = first_end
            for dup_start, dup_end in blocks[1:]:
                between = _strip_stray_sync_markers(existing[prev_end:dup_start])
                if between.strip():
                    tail_parts.append(between.strip("\n"))
                prev_end = dup_end
            after_last = _strip_stray_sync_markers(existing[prev_end:])
            if after_last.strip():
                tail_parts.append(after_last.strip("\n"))

            tail = "\n\n".join(tail_parts)
            prefix = f"{before.rstrip()}\n\n" if before.strip() else ""
            suffix = f"\n\n{tail}\n" if tail else "\n"
            updated = f"{prefix}{sync_block}{suffix}"
        else:
            base = _strip_stray_sync_markers(existing).strip("\n")
            updated = f"{base}\n\n{sync_block}\n" if base else f"{sync_block}\n"
    else:
        updated = (
            "# QUY TẮC & THÔNG SỐ HIỆN HÀNH (`CURRENT_RULES.md`)\n\n"
            f"{sync_block}\n"
        )

    _write_markdown_nfc(rules_path, updated)
    return True


def _remember_canonical_page(
    store: OfficeMemoryStore,
    *,
    page_name: str,
    content_nfc: str,
    owner_role: str,
    confidence_tier: str,
    created_by: str,
) -> dict[str, Any]:
    stem = Path(page_name).stem
    subject_key = f"wiki:{stem}"
    dept = _memory_department_for_role(owner_role)
    return store.remember(
        title=f"Wiki chuẩn: {page_name}",
        content=content_nfc,
        department=dept,
        category="canonical_wiki",
        subject_key=subject_key,
        source_ref=f"wiki/{page_name}",
        confidence_tier=confidence_tier,
        pinned=(page_name in PINNED_CANONICAL_WIKI_PAGES),
        created_by=created_by,
    )


def is_canonical_wiki_page(file_path: Path | str, office_root: Path | str) -> bool:
    """Return True iff `file_path` is one of the 13 top-level canonical pages under `<office_root>/wiki/`."""
    p = Path(file_path)
    wiki_dir = (Path(office_root) / "wiki").resolve()
    try:
        resolved = p.resolve()
    except OSError:
        return False
    return resolved.parent == wiki_dir and resolved.name in CANONICAL_WIKI_PAGES


def ingest_canonical_wiki_page(
    store: OfficeMemoryStore,
    page_path: Path | str,
    *,
    reset_unapproved: bool = True,
    editor_role: str | None = None,
) -> dict[str, Any]:
    """
    Normalize a canonical `wiki/*.md` page to clean NFC UTF-8, optionally reset approval status
    to `CHƯA DUYỆT`, emit a non-blocking Single-Writer warning if edited outside `owner_role`/`ceo`,
    and ingest into `OfficeMemoryStore` under `subject_key="wiki:<stem>"`.
    """
    p = Path(page_path)
    if not is_canonical_wiki_page(p, store.office_root):
        raise ValueError(
            f"Path {page_path!r} is not one of the 13 canonical top-level wiki pages under {(store.office_root / 'wiki').resolve()}."
        )
    if not p.is_file():
        raise FileNotFoundError(f"Canonical wiki page not found: {p}")

    resolved = p.resolve()
    page_name = resolved.name
    owner_role = CANONICAL_WIKI_PAGES[page_name]
    normalized_text, needed_norm = _read_markdown_nfc(resolved)

    if reset_unapproved:
        final_text = _set_approval_status(normalized_text, STATUS_UNAPPROVED)
        approval_status = STATUS_UNAPPROVED
        _write_markdown_nfc(resolved, final_text)
    else:
        final_text = normalized_text
        approval_status = _extract_approval_status(final_text)
        if needed_norm:
            _write_markdown_nfc(resolved, final_text)

    confidence_tier = (
        "VERIFIED"
        if (not reset_unapproved and approval_status == STATUS_APPROVED)
        else "HYPOTHESIS"
    )

    owner_warning: str | None = None
    created_by = owner_role
    if editor_role and editor_role.strip():
        resolved_editor = resolve_canonical_slug(editor_role)
        created_by = resolved_editor
        if resolved_editor not in (owner_role, "ceo"):
            owner_warning = nfc(
                f"Cảnh báo quyền ghi đơn chủ (Single-Writer): '{page_name}' thuộc vai '{owner_role}', "
                f"nhưng vừa được chỉnh sửa bởi vai '{resolved_editor}'."
            )

    subject_key = f"wiki:{resolved.stem}"
    remember_res = _remember_canonical_page(
        store,
        page_name=page_name,
        content_nfc=final_text,
        owner_role=owner_role,
        confidence_tier=confidence_tier,
        created_by=created_by,
    )

    if page_name in ("ho-so-doanh-nghiep.md", "san-pham.md"):
        rules_path = store.office_root / "CURRENT_RULES.md"
        if rules_path.is_file():
            rules_text, _ = _read_markdown_nfc(rules_path)
            if CURRENT_RULES_SYNC_START in rules_text:
                _refresh_current_rules(store.office_root)

    return {
        "ok": bool(remember_res.get("ok")),
        "page_name": page_name,
        "subject_key": subject_key,
        "approval_status": approval_status,
        "confidence_tier": confidence_tier,
        "owner_role": owner_role,
        "owner_warning": owner_warning,
        "memory_id": remember_res.get("id"),
    }


def approve_canonical_wiki_page(
    store: OfficeMemoryStore,
    page_name: str,
    *,
    approver: str = "CEO",
    note: str = "",
) -> dict[str, Any]:
    """
    Approve one of the 13 canonical `wiki/*.md` pages:
    - Flips status line to `ĐÃ DUYỆT` and appends an NFC audit entry under `## Lịch sử duyệt`.
    - Re-ingests into `OfficeMemoryStore` with `confidence_tier="VERIFIED"` (superseding older revisions).
    - Refreshes the delimited auto-sync block in `CURRENT_RULES.md` for `ho-so-doanh-nghiep.md`
      and `san-pham.md` without modifying custom sections outside those markers.
    """
    canonical_name = _normalize_canonical_page_name(page_name)
    page_path = store.office_root / "wiki" / canonical_name
    if not is_canonical_wiki_page(page_path, store.office_root):
        raise ValueError(
            f"Path {page_path!r} is not a canonical top-level wiki page inside {(store.office_root / 'wiki').resolve()}."
        )
    if not page_path.is_file():
        raise FileNotFoundError(f"Canonical wiki page not found: {page_path}")

    owner_role = CANONICAL_WIKI_PAGES[canonical_name]
    normalized_text, _ = _read_markdown_nfc(page_path)

    clean_approver = re.sub(r"\s+", " ", nfc(approver)).strip() or "CEO"
    clean_note = re.sub(r"\s+", " ", nfc(note)).strip()
    ts = dt.datetime.now().strftime("%Y-%m-%d %H:%M")
    audit_line = (
        f"- {ts} — {clean_approver}: {STATUS_APPROVED} ({clean_note})"
        if clean_note
        else f"- {ts} — {clean_approver}: {STATUS_APPROVED}"
    )

    updated_text = _set_approval_status(normalized_text, STATUS_APPROVED)
    updated_text = _append_approval_audit_line(updated_text, audit_line)
    _write_markdown_nfc(page_path, updated_text)

    subject_key = f"wiki:{page_path.stem}"
    remember_res = _remember_canonical_page(
        store,
        page_name=canonical_name,
        content_nfc=updated_text,
        owner_role=owner_role,
        confidence_tier="VERIFIED",
        created_by=clean_approver,
    )

    current_rules_refreshed = False
    if canonical_name in ("ho-so-doanh-nghiep.md", "san-pham.md"):
        current_rules_refreshed = _refresh_current_rules(store.office_root)

    return {
        "ok": bool(remember_res.get("ok")),
        "page_name": canonical_name,
        "subject_key": subject_key,
        "approval_status": STATUS_APPROVED,
        "confidence_tier": "VERIFIED",
        "current_rules_refreshed": current_rules_refreshed,
        "memory_id": remember_res.get("id"),
    }


def list_canonical_wiki_status(office_root: Path | str) -> list[dict[str, Any]]:
    """Scan all 13 canonical `wiki/*.md` pages and report existence, approval status, and missing-data count."""
    wiki_dir = Path(office_root) / "wiki"
    statuses: list[dict[str, Any]] = []
    for page_name, owner_role in CANONICAL_WIKI_PAGES.items():
        page_path = wiki_dir / page_name
        if not is_canonical_wiki_page(page_path, office_root) or not page_path.is_file():
            statuses.append(
                {
                    "page_name": page_name,
                    "owner_role": owner_role,
                    "exists": False,
                    "approval_status": STATUS_MISSING,
                    "missing_data_count": 0,
                }
            )
            continue

        text_nfc, _ = _read_markdown_nfc(page_path)
        statuses.append(
            {
                "page_name": page_name,
                "owner_role": owner_role,
                "exists": True,
                "approval_status": _extract_approval_status(text_nfc),
                "missing_data_count": len(_MISSING_DATA_RE.findall(text_nfc)),
            }
        )
    return statuses


def sync_all_wiki_pages(
    store: OfficeMemoryStore,
    office_root: Path | str | None = None,
) -> dict[str, Any]:
    """Ingest all existing canonical `wiki/*.md` pages into `office_brain.db` without resetting approvals.

    Used on Day 0 (`ai-office init-company`) and repair passes so every canonical wiki page is
    immediately indexed in `.memory/office_brain.db` (`category='canonical_wiki'`,
    `subject_key='wiki:<stem>'`), preserving `ĐÃ DUYỆT` -> `VERIFIED` and `CHƯA DUYỆT` -> `HYPOTHESIS`.
    """
    store_root = store.office_root.resolve()
    if office_root is not None:
        resolved_arg = Path(office_root).expanduser().resolve()
        if resolved_arg != store_root:
            raise ValueError(
                f"office_root mismatch: {resolved_arg} != store.office_root ({store_root})"
            )
    root = store_root
    wiki_dir = root / "wiki"
    synced_pages: list[dict[str, Any]] = []
    missing_pages: list[str] = []

    for page_name in CANONICAL_WIKI_PAGES:
        page_path = wiki_dir / page_name
        if not is_canonical_wiki_page(page_path, store.office_root) or not page_path.is_file():
            missing_pages.append(page_name)
            continue
        res = ingest_canonical_wiki_page(store, page_path, reset_unapproved=False)
        synced_pages.append(res)

    return {
        "ok": True,
        "synced_count": len(synced_pages),
        "pages": synced_pages,
        "missing": missing_pages,
    }
