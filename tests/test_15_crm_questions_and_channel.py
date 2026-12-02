# python 3.12 / tests/test_15_crm_questions_and_channel.py / pytest
from __future__ import annotations

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import threading
import time
import unicodedata
from typing import Any

import pytest

from ai_office.hooks.office_hook import (
    handle_ask_user_question_pre_tool,
    process_hook_event,
)
from ai_office.memory_store import OfficeMemoryStore
from ai_office.office_ops import OfficeOperationsEngine
from ai_office.workspace_manager import _build_claude_settings


def _start_loopback_question_server(ops: OfficeOperationsEngine) -> tuple[ThreadingHTTPServer, str]:
    class _Handler(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
            return

        def _send_json(self, code: int, payload: dict[str, Any]) -> None:
            raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def do_POST(self) -> None:  # noqa: N802
            length = int(self.headers.get("Content-Length", "0"))
            body = json.loads(self.rfile.read(length).decode("utf-8")) if length else {}
            if self.path == "/api/v4/questions/enqueue":
                q = ops.enqueue_question(
                    session_id=str(body.get("session_id") or "default"),
                    role_slug=str(body.get("role_slug") or "ceo"),
                    role_title=str(body.get("role_title") or "CEO"),
                    questions=list(body.get("questions") or []),
                )
                self._send_json(200, {"ok": True, "question": q})
                return
            self._send_json(404, {"ok": False})

        def do_GET(self) -> None:  # noqa: N802
            prefix = "/api/v4/questions/"
            if self.path.startswith(prefix):
                qid = self.path[len(prefix) :]
                q = ops.get_question(qid)
                if q is None:
                    self._send_json(404, {"ok": False})
                else:
                    self._send_json(200, {"ok": True, "question": q})
                return
            self._send_json(404, {"ok": False})

    srv = ThreadingHTTPServer(("127.0.0.1", 0), _Handler)
    port = srv.server_address[1]
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    return srv, f"http://127.0.0.1:{port}"


def test_office_questions_store_lifecycle_and_nfc(tmp_path: Path) -> None:
    store = OfficeMemoryStore(db_path=tmp_path / ".memory" / "office_brain.db", office_root=tmp_path, enable_neural=False)
    try:
        ops = OfficeOperationsEngine(store, roster_preset="modular_v5")
        nfd_q = unicodedata.normalize("NFD", "Chốt ngành hàng chính nào?")
        enq = ops.enqueue_question(
            session_id="sess-alpha",
            role_slug="leader",
            role_title="Trưởng phòng Chiến lược",
            questions=[
                {
                    "question": nfd_q,
                    "header": "Ngành",
                    "options": [
                        {"label": "Ăn uống (Đề xuất)", "description": "F&B quán & chuỗi"},
                        {"label": "Bán hàng online", "description": "TMĐT đa kênh"},
                    ],
                    "multiSelect": False,
                }
            ],
        )
        qid = enq["question_id"]
        assert enq["status"] == "pending"
        assert unicodedata.is_normalized("NFC", enq["questions"][0]["question"])

        pending = ops.list_questions(status="pending")
        assert len(pending) == 1
        assert pending[0]["question_id"] == qid

        nfd_ans = unicodedata.normalize("NFD", "Chuỗi cà phê đặc sản")
        resolved = ops.resolve_question(
            qid,
            action="answer",
            answers={nfd_q: nfd_ans},
        )
        assert resolved["status"] == "answered"
        expected_key = unicodedata.normalize("NFC", nfd_q)
        expected_val = unicodedata.normalize("NFC", nfd_ans)
        assert resolved["answers"] == {expected_key: expected_val}
        assert ops.list_questions(status="pending") == []
    finally:
        store.close()


def test_claude_settings_registers_ask_user_question_pre_tool_hook(tmp_path: Path) -> None:
    settings = _build_claude_settings(tmp_path / "engine", tmp_path / "ws")
    pre_entries = settings["hooks"]["PreToolUse"]
    matchers = {entry.get("matcher"): entry for entry in pre_entries}
    assert "Agent|Task" in matchers
    assert "AskUserQuestion" in matchers
    assert matchers["AskUserQuestion"]["hooks"][0]["timeout"] == 600


def test_ask_user_question_hook_returns_updated_input_answers(tmp_path: Path) -> None:
    store = OfficeMemoryStore(db_path=tmp_path / ".memory" / "office_brain.db", office_root=tmp_path, enable_neural=False)
    ops = OfficeOperationsEngine(store, roster_preset="modular_v5")
    srv, core_url = _start_loopback_question_server(ops)
    try:
        q_payload: dict[str, Any] = {
            "hook_event_name": "PreToolUse",
            "session_id": "sess-01",
            "tool_name": "AskUserQuestion",
            "tool_input": {
                "questions": [
                    {
                        "question": "Duyệt kế hoạch tuần này chứ?",
                        "header": "Duyệt KH",
                        "options": [
                            {"label": "Duyệt kế hoạch (Đề xuất)", "description": "Chia phiếu ngay"},
                            {"label": "Sửa", "description": "Chỉnh lại"},
                        ],
                        "multiSelect": False,
                    }
                ]
            },
        }

        def _answer_from_web() -> None:
            for _ in range(40):
                pending = ops.list_questions(status="pending")
                if pending:
                    ops.resolve_question(
                        pending[0]["question_id"],
                        action="answer",
                        answers={"Duyệt kế hoạch tuần này chứ?": "Duyệt kế hoạch (Đề xuất)"},
                    )
                    return
                time.sleep(0.03)

        worker = threading.Thread(target=_answer_from_web, daemon=True)
        worker.start()

        out = process_hook_event(q_payload, tmp_path, core_url=core_url)
        worker.join(timeout=2.0)
        assert out is not None
        hook_out = out["hookSpecificOutput"]
        assert hook_out["hookEventName"] == "PreToolUse"
        assert hook_out["permissionDecision"] == "allow"
        assert hook_out["updatedInput"]["questions"] == q_payload["tool_input"]["questions"]
        assert hook_out["updatedInput"]["answers"] == {
            "Duyệt kế hoạch tuần này chứ?": "Duyệt kế hoạch (Đề xuất)"
        }
    finally:
        srv.shutdown()
        store.close()


def test_ask_user_question_hook_delegates_to_claude_when_skipped(tmp_path: Path) -> None:
    store = OfficeMemoryStore(db_path=tmp_path / ".memory" / "office_brain.db", office_root=tmp_path, enable_neural=False)
    ops = OfficeOperationsEngine(store, roster_preset="modular_v5")
    srv, core_url = _start_loopback_question_server(ops)
    try:
        q_payload: dict[str, Any] = {
            "hook_event_name": "PreToolUse",
            "session_id": "sess-02",
            "tool_name": "AskUserQuestion",
            "tool_input": {
                "questions": [
                    {
                        "question": "Chọn giọng đọc video?",
                        "header": "Giọng",
                        "options": [{"label": "Miền Nam (Đề xuất)"}, {"label": "Miền Bắc"}],
                        "multiSelect": False,
                    }
                ]
            },
        }

        def _delegate_from_web() -> None:
            for _ in range(40):
                pending = ops.list_questions(status="pending")
                if pending:
                    ops.resolve_question(pending[0]["question_id"], action="delegate_to_claude")
                    return
                time.sleep(0.03)

        threading.Thread(target=_delegate_from_web, daemon=True).start()
        out = handle_ask_user_question_pre_tool(
            q_payload,
            tmp_path,
            tmp_path / ".claude" / "state",
            core_url=core_url,
            poll_interval_sec=0.05,
            max_wait_sec=3.0,
        )
        assert out is None
    finally:
        srv.shutdown()
        store.close()


def test_ask_user_question_hook_fails_open_fast_when_core_offline(tmp_path: Path) -> None:
    # Bind and immediately close an ephemeral socket to guarantee a closed loopback port
    import socket

    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        closed_port = sock.getsockname()[1]

    t0 = time.monotonic()
    out = handle_ask_user_question_pre_tool(
        {
            "hook_event_name": "PreToolUse",
            "session_id": "s1",
            "tool_name": "AskUserQuestion",
            "tool_input": {
                "questions": [
                    {
                        "question": "Q?",
                        "header": "H",
                        "options": [{"label": "A"}, {"label": "B"}],
                        "multiSelect": False,
                    }
                ]
            },
        },
        tmp_path,
        tmp_path / ".claude" / "state",
        core_url=f"http://127.0.0.1:{closed_port}",
    )
    elapsed = time.monotonic() - t0
    assert out is None
    assert elapsed < 0.5
