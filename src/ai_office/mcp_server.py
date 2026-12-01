#!/usr/bin/env python3
"""
AI Office Institutional Memory, Security & GEO MCP Server v3.0 (`ai_office.mcp_server`)
======================================================================================
Unified Model Context Protocol (`stdio`) server for Claude Code, Paperclip AI,
OpenMausBot, and Rowboat exposing:
1. `office_brief` — Shift-start briefing (Blackboard handoffs + CEO Coaching Rules + Pinned Facts)
2. `memory_remember` — Bi-temporal NFC + Neural/FTS5 write with automatic secret redaction & Wiki sync
3. `memory_recall` — Hybrid `VN-FTS5 + multilingual-e5-small INT8 ONNX` recall with `as_of` time travel
4. `learn_from_feedback` — `N >= 2` Confidence-Gated Diff Coaching (`draft_v1` vs `ceo_final`)
5. `save_handoff` — Atomic Blackboard state sync (`ops/STATE.md`)
6. `verify_vietnamese_copy` — Deterministic Anti-Slop, Breath (`<=18-20` syllables) & Ads Law QA
7. `sanitize_web_content` — 6-Layer Competitor HTML & Invisible Unicode Prompt-Injection Sanitizer
8. `score_lead_vn_champ_bant` — Vietnamese B2B/SME Inbound Lead Qualification (`VN-CHAMP-BANT`)
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from typing import Any

from .copy_qa import verify_vietnamese_copy
from .memory_store import OfficeMemoryStore
from .sales_enablement import score_vn_champ_bant
from .security import sanitize_untrusted_web_content
from .wiki_sync import approve_canonical_wiki_page

MCP_TOOLS_V3: list[dict[str, Any]] = [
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
            "Lưu sự kiện, bảng giá, thông số chiến dịch vào bộ nhớ đa thời gian v3.0 (NFC + Redact Secrets + "
            "sqlite-vec E5-Small + Obsidian Wiki). Truyền `subject_key` để tự động đóng hiệu lực bản cũ (`superseded`)."
        ),
        "inputSchema": {
            "type": "object",
            "required": ["title", "content"],
            "properties": {
                "title": {"type": "string"},
                "content": {"type": "string"},
                "department": {"type": "string", "default": "global"},
                "category": {"type": "string", "default": "fact"},
                "subject_key": {"type": "string"},
                "tags": {"type": "array", "items": {"type": "string"}},
                "source_ref": {"type": "string"},
                "valid_from": {"type": "string"},
                "valid_until": {"type": "string"},
                "pinned": {"type": "boolean", "default": False},
            },
        },
    },
    {
        "name": "memory_recall",
        "description": (
            "Tìm kiếm bộ nhớ tiếng Việt lai (VN-FTS5 chữ đ/Đ + Neural E5-Small INT8 ONNX + từ ghép 2 âm tiết + "
            "truy vấn ngược dòng thời gian qua `as_of='YYYY-MM-DD'`)."
        ),
        "inputSchema": {
            "type": "object",
            "required": ["query"],
            "properties": {
                "query": {"type": "string"},
                "department": {"type": "string"},
                "strict_department": {"type": "boolean", "default": False},
                "as_of": {"type": "string"},
                "limit": {"type": "integer", "default": 8},
                "include_history": {"type": "boolean", "default": False},
                "verified_only": {"type": "boolean", "default": False},
            },
        },
    },
    {
        "name": "learn_from_feedback",
        "description": "Huấn luyện nhân sự AI từ bản sửa bài của CEO (Cổng tin cậy N >= 2 chống học vẹt).",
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
        "description": "Lưu bàn giao cuối phiên & cập nhật nguyên tử bảng `ops/STATE.md`.",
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
        "description": "Chấm điểm tự động bài viết tiếng Việt: bắt văn mẫu AI, nhịp thở video ngắn, NĐ 38/2021 & thiếu [FACT-xxx].",
        "inputSchema": {
            "type": "object",
            "required": ["text"],
            "properties": {
                "text": {"type": "string"},
                "content_format": {
                    "type": "string",
                    "enum": ["general", "short_video", "ads", "seo_geo"],
                    "default": "general",
                },
                "require_citations_for_numbers": {"type": "boolean", "default": True},
            },
        },
    },
    {
        "name": "sanitize_web_content",
        "description": "Khử Prompt Injection (CSS ẩn, comment HTML, Unicode Tags U+E0000, ảnh rò rỉ dữ liệu) từ trang web bên ngoài.",
        "inputSchema": {
            "type": "object",
            "required": ["raw_html_or_text"],
            "properties": {"raw_html_or_text": {"type": "string"}},
        },
    },
    {
        "name": "score_lead_vn_champ_bant",
        "description": "Chấm điểm phân loại khách hàng tiềm năng Inbound (VN-CHAMP-BANT 0..100 điểm & SLA).",
        "inputSchema": {
            "type": "object",
            "required": ["has_specific_operational_pain", "urgency_days", "buyer_role", "budget_fit_confirmed"],
            "properties": {
                "has_specific_operational_pain": {"type": "boolean"},
                "urgency_days": {"type": "integer"},
                "buyer_role": {"type": "string"},
                "budget_fit_confirmed": {"type": "boolean"},
                "vat_invoice_required": {"type": "boolean", "default": False},
            },
        },
    },
    {
        "name": "approve_wiki_page",
        "description": (
            "Duyệt 1 trong 13 trang Wiki chuẩn (`wiki/*.md`): chuyển trạng thái sang ĐÃ DUYỆT, "
            "ghi lịch sử duyệt, nâng bản ghi `office_brain.db` lên VERIFIED và cập nhật `CURRENT_RULES.md`."
        ),
        "inputSchema": {
            "type": "object",
            "required": ["page_name"],
            "properties": {
                "page_name": {"type": "string"},
                "approver": {"type": "string", "default": "CEO"},
                "note": {"type": "string", "default": ""},
            },
        },
    },
]


def dispatch_tool(store: OfficeMemoryStore, name: str, args: dict[str, Any]) -> Any:
    if name == "office_brief":
        return {"brief": store.build_startup_brief(department=args.get("department", "global"))}
    if name == "memory_remember":
        return store.remember(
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
        return store.recall(
            query=args["query"],
            department=args.get("department"),
            strict_department=bool(args.get("strict_department", False)),
            as_of=args.get("as_of"),
            limit=int(args.get("limit", 8)),
            include_history=bool(args.get("include_history", False)),
            verified_only=bool(args.get("verified_only", False)),
        )
    if name == "learn_from_feedback":
        return store.learn_from_feedback(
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
        return store.save_handoff(
            department=args["department"],
            working_on=args["working_on"],
            next_steps=args["next_steps"],
            completed=args.get("completed", ""),
            blocked_by=args.get("blocked_by", "Không có"),
        )
    if name == "verify_vietnamese_copy":
        return verify_vietnamese_copy(
            args["text"],
            content_format=args.get("content_format", "general"),
            require_citations_for_numbers=bool(args.get("require_citations_for_numbers", True)),
        )
    if name == "sanitize_web_content":
        return sanitize_untrusted_web_content(args["raw_html_or_text"])
    if name == "score_lead_vn_champ_bant":
        return score_vn_champ_bant(
            has_specific_operational_pain=bool(args["has_specific_operational_pain"]),
            urgency_days=int(args["urgency_days"]),
            buyer_role=str(args["buyer_role"]),
            budget_fit_confirmed=bool(args["budget_fit_confirmed"]),
            vat_invoice_required=bool(args.get("vat_invoice_required", False)),
        )
    if name == "approve_wiki_page":
        return approve_canonical_wiki_page(
            store,
            str(args["page_name"]),
            approver=str(args.get("approver") or "CEO"),
            note=str(args.get("note") or ""),
        )
    raise ValueError(f"Unknown MCP tool: {name}")


def run_stdio_server(store: OfficeMemoryStore | None = None) -> None:
    for stream in (sys.stdin, sys.stdout):
        if hasattr(stream, "reconfigure"):
            try:
                stream.reconfigure(encoding="utf-8", errors="replace")
            except Exception:  # noqa: BLE001
                pass

    owns_store = store is None
    if store is None:
        raw_root = os.environ.get("AI_OFFICE_ROOT", "").strip()
        root = Path(raw_root or Path(__file__).resolve().parents[2]).expanduser().resolve()
        mem_store = OfficeMemoryStore(
            db_path=root / ".memory" / "office_brain.db",
            office_root=root,
        )
    else:
        mem_store = store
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
                continue

            try:
                if method == "initialize":
                    result = {
                        "protocolVersion": "2024-11-05",
                        "capabilities": {"tools": {}},
                        "serverInfo": {
                            "name": "ai-office-memory",
                            "version": "5.0.0",
                            "neuralVecEnabled": mem_store.vec_enabled,
                        },
                    }
                elif method == "ping":
                    result = {}
                elif method == "tools/list":
                    result = {"tools": MCP_TOOLS_V3}
                elif method == "tools/call":
                    params = msg.get("params", {}) or {}
                    out = dispatch_tool(mem_store, params.get("name", ""), params.get("arguments", {}) or {})
                    result = {
                        "content": [{"type": "text", "text": json.dumps(out, ensure_ascii=False, indent=2)}],
                        "isError": bool(isinstance(out, dict) and out.get("ok") is False),
                    }
                else:
                    sys.stdout.write(
                        json.dumps(
                            {
                                "jsonrpc": "2.0",
                                "id": msg_id,
                                "error": {"code": -32601, "message": f"Method not found: {method}"},
                            },
                            ensure_ascii=False,
                        )
                        + "\n"
                    )
                    sys.stdout.flush()
                    continue
                response = {"jsonrpc": "2.0", "id": msg_id, "result": result}
            except Exception as exc:  # noqa: BLE001
                response = {"jsonrpc": "2.0", "id": msg_id, "error": {"code": -32000, "message": str(exc)}}

            sys.stdout.write(json.dumps(response, ensure_ascii=False) + "\n")
            sys.stdout.flush()
    finally:
        if owns_store:
            mem_store.close()


if __name__ == "__main__":
    run_stdio_server()
