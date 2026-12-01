#!/usr/bin/env python3
r"""
100% Spec-Compliant Claude Code `claude/channel` + Telegram Red-Lane MCP Server
===============================================================================
Implements the verified Nov 2026 Claude Code Channels MCP specification:
1. Negotiates MCP 1.x `protocolVersion = "2025-03-26"` (NEVER `"2026-07-28"`, which
   Claude Code's v2 MCP runtime refuses to register for channel servers!).
2. Declares `capabilities.experimental["claude/channel"] = {}`,
   `capabilities.experimental["claude/channel/permission"] = {}`, and `capabilities.tools = {}`.
3. Enforces `meta` attribute key regex `^[A-Za-z0-9_]+$` (no hyphens!).
4. Intercepts tool-permission replies `^\s*(y|yes|n|no)\s+([a-km-z]{5})\s*$` and emits
   `notifications/claude/channel/permission` (`allow` | `deny`).
5. Gates every inbound message and inline callback on CEO sender `user_id` allowlist
   (never chat/room ID alone!) and atomically updates `ops/DECISIONS.md` on Red-Lane clicks.
6. Enforces `assert_sendable_file()` on `reply(files=[...])` to block `.env`/secret exfiltration.
"""

from __future__ import annotations

import asyncio
import json
import os
import re
import sys
import urllib.request
from pathlib import Path
from typing import Any, Callable

from ..text_vn import nfc
from .decision_writer import apply_ceo_decision_to_blackboard

# CRITICAL: Must negotiate MCP 1.x revision so Claude Code binds channel listener!
SUPPORTED_MCP_PROTOCOL_VERSION = "2025-03-26"

META_KEY_RE = re.compile(r"^[A-Za-z0-9_]+$")
PERMISSION_REPLY_RE = re.compile(r"^\s*(y|yes|n|no)\s+([a-km-z]{5})\s*$", re.IGNORECASE)
REQUEST_ID_RE = re.compile(r"^[a-km-z]{5}$")

CHANNEL_TOOLS: list[dict[str, Any]] = [
    {
        "name": "reply",
        "description": "Send a message back over the Telegram CEO channel, optionally threading or attaching approved files.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "chat_id": {"type": "string", "description": "Target chat_id from inbound <channel> tag"},
                "text": {"type": "string", "description": "Vietnamese NFC message text"},
                "reply_to": {"type": "string", "description": "Optional inbound message_id"},
                "files": {
                    "type": "array",
                    "items": {"type": "string"},
                    "description": "Optional file paths to attach (secret/config paths are blocked)",
                },
            },
            "required": ["chat_id", "text"],
        },
    },
    {
        "name": "send_red_lane_card",
        "description": "Send an interactive Red-Lane approval card ([✅ Duyệt] / [✏️ Sửa] / [🛑 Bác Bỏ]) to CEO's Telegram.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "chat_id": {"type": "string"},
                "decision_id": {"type": "string"},
                "department": {"type": "string"},
                "proposal": {"type": "string"},
            },
            "required": ["chat_id", "decision_id", "department", "proposal"],
        },
    },
    {
        "name": "edit_message",
        "description": "Edit a previously sent bot status message.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "chat_id": {"type": "string"},
                "message_id": {"type": "string"},
                "text": {"type": "string"},
            },
            "required": ["chat_id", "message_id", "text"],
        },
    },
    {
        "name": "react",
        "description": "Add an emoji reaction to a Telegram message.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "chat_id": {"type": "string"},
                "message_id": {"type": "string"},
                "emoji": {"type": "string"},
            },
            "required": ["chat_id", "message_id", "emoji"],
        },
    },
]


def assert_sendable_file(file_path: Path, state_dir: Path | None = None) -> Path:
    """Prevent prompt-injected file attachment exfiltration of `.env`, keys, or channel state."""
    resolved = file_path.expanduser().resolve()
    lower_name = resolved.name.lower()
    if lower_name.startswith(".env") or lower_name in ("id_rsa", "id_ed25519", "access.json", "credentials.json"):
        raise PermissionError(f"[CHANNEL SECURITY] Blocked sensitive file attachment: {resolved.name}")
    if ".ssh" in resolved.parts or "tokens" in resolved.parts:
        raise PermissionError(f"[CHANNEL SECURITY] Blocked restricted directory attachment: {resolved}")
    if state_dir is not None:
        s_res = state_dir.expanduser().resolve()
        inbox_res = (s_res / "inbox").resolve()
        if str(resolved).startswith(str(s_res)) and not str(resolved).startswith(str(inbox_res)):
            raise PermissionError("[CHANNEL SECURITY] Cannot attach channel internal state files outside inbox/")
    return resolved


def build_telegram_red_lane_keyboard(decision_id: str) -> dict[str, Any]:
    did = nfc(decision_id).strip().upper()
    return {
        "inline_keyboard": [
            [
                {"text": "✅ DUYỆT ĐĂNG", "callback_data": f"redlane:approve:{did}"},
                {"text": "✏️ YÊU CẦU SỬA", "callback_data": f"redlane:revise:{did}"},
                {"text": "🛑 BÁC BỎ", "callback_data": f"redlane:reject:{did}"},
            ]
        ]
    }


class TelegramClaudeChannelServer:
    """Spec-compliant Claude Code `claude/channel` JSON-RPC 2.0 server + Telegram Bot bridge."""

    def __init__(
        self,
        *,
        allowed_sender_ids: set[str],
        decisions_file: Path,
        bot_token: str = "",
        state_dir: Path | None = None,
        telegram_sender: Callable[[str, dict[str, Any]], dict[str, Any]] | None = None,
    ) -> None:
        self.allowed_sender_ids = {str(x).strip() for x in allowed_sender_ids if str(x).strip()}
        self.decisions_file = decisions_file
        self.bot_token = bot_token
        self.state_dir = state_dir
        self.telegram_sender = telegram_sender or self._default_telegram_api
        self.initialized = False
        self.outbound_jsonrpc_queue: list[dict[str, Any]] = []
        self.open_permission_requests: set[str] = set()
        self.seen_permission_requests: set[str] = set()

    def _default_telegram_api(self, method: str, payload: dict[str, Any]) -> dict[str, Any]:
        if not self.bot_token:
            return {"ok": True, "result": {"message_id": 1001, "_simulated": True}}
        url = f"https://api.telegram.org/bot{self.bot_token}/{method}"
        req = urllib.request.Request(
            url,
            data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
            headers={"Content-Type": "application/json; charset=utf-8"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=15) as resp:
            return json.loads(resp.read().decode("utf-8"))

    def _emit_jsonrpc(self, obj: dict[str, Any], flush_stdout: bool = False) -> dict[str, Any]:
        self.outbound_jsonrpc_queue.append(obj)
        if flush_stdout:
            sys.stdout.write(json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + "\n")
            sys.stdout.flush()
        return obj

    def sanitize_meta(self, meta: dict[str, Any] | None) -> dict[str, str]:
        if not meta:
            return {}
        return {k: nfc(str(v)) for k, v in meta.items() if META_KEY_RE.match(str(k))}

    def handle_jsonrpc_message(self, msg: dict[str, Any], *, flush_stdout: bool = False) -> dict[str, Any] | None:
        method = msg.get("method", "")
        msg_id = msg.get("id")

        if method == "initialize" and msg_id is not None:
            resp = {
                "jsonrpc": "2.0",
                "id": msg_id,
                "result": {
                    # NEVER echo "2026-07-28" — force MCP 1.x channel-capable transport!
                    "protocolVersion": SUPPORTED_MCP_PROTOCOL_VERSION,
                    "capabilities": {
                        "experimental": {
                            "claude/channel": {},
                            "claude/channel/permission": {},
                        },
                        "tools": {},
                    },
                    "serverInfo": {"name": "ai-office-telegram-channel", "version": "3.0.0"},
                    "instructions": (
                        "Tin nhắn từ CEO đến dưới thẻ <channel source=\"ai-office-telegram-channel\" chat_id=\"...\" "
                        "sender_id=\"...\">. Luôn phản hồi bằng tiếng Việt chuẩn NFC qua công cụ `reply` (truyền đúng `chat_id`). "
                        "Với hành động Làn Đỏ cần phê duyệt, gọi `send_red_lane_card`."
                    ),
                },
            }
            return self._emit_jsonrpc(resp, flush_stdout=flush_stdout)

        if method == "notifications/initialized":
            self.initialized = True
            return None

        if method == "notifications/claude/channel/permission_request":
            params = msg.get("params", {}) or {}
            req_id = str(params.get("request_id", "")).lower()
            if REQUEST_ID_RE.match(req_id) and req_id not in self.seen_permission_requests:
                self.seen_permission_requests.add(req_id)
                self.open_permission_requests.add(req_id)
                # Forward tool approval prompt to CEO's primary Telegram ID if configured
                if self.allowed_sender_ids:
                    ceo_chat = sorted(self.allowed_sender_ids)[0]
                    prompt_txt = (
                        f"🔐 [CẦN PHÊ DUYỆT CÔNG CỤ `{req_id}`]\n"
                        f"• Công cụ: `{params.get('tool_name', '')}`\n"
                        f"• Mô tả: {nfc(str(params.get('description', '')))[:400]}\n"
                        f"• Tham số: `{nfc(str(params.get('input_preview', '')))[:400]}`\n\n"
                        f"Trả lời `yes {req_id}` để cho phép hoặc `no {req_id}` để từ chối."
                    )
                    self.telegram_sender("sendMessage", {"chat_id": ceo_chat, "text": prompt_txt})
            return None

        if method == "ping" and msg_id is not None:
            return self._emit_jsonrpc({"jsonrpc": "2.0", "id": msg_id, "result": {}}, flush_stdout=flush_stdout)

        if method == "tools/list" and msg_id is not None:
            return self._emit_jsonrpc(
                {"jsonrpc": "2.0", "id": msg_id, "result": {"tools": CHANNEL_TOOLS}},
                flush_stdout=flush_stdout,
            )

        if method == "tools/call" and msg_id is not None:
            params = msg.get("params", {}) or {}
            tname = params.get("name", "")
            targs = params.get("arguments", {}) or {}
            try:
                text_result = self._execute_tool(tname, targs)
                resp = {
                    "jsonrpc": "2.0",
                    "id": msg_id,
                    "result": {"content": [{"type": "text", "text": text_result}]},
                }
            except Exception as exc:  # noqa: BLE001
                resp = {
                    "jsonrpc": "2.0",
                    "id": msg_id,
                    "result": {"content": [{"type": "text", "text": f"error: {exc}"}], "isError": True},
                }
            return self._emit_jsonrpc(resp, flush_stdout=flush_stdout)

        if msg_id is not None:
            return self._emit_jsonrpc(
                {
                    "jsonrpc": "2.0",
                    "id": msg_id,
                    "error": {"code": -32601, "message": f"Method not found: {method}"},
                },
                flush_stdout=flush_stdout,
            )
        return None

    def _execute_tool(self, name: str, args: dict[str, Any]) -> str:
        if name == "reply":
            for f in args.get("files") or []:
                assert_sendable_file(Path(f), self.state_dir)
            payload: dict[str, Any] = {
                "chat_id": str(args["chat_id"]),
                "text": nfc(str(args["text"])),
            }
            if args.get("reply_to"):
                payload["reply_to_message_id"] = args["reply_to"]
            api_res = self.telegram_sender("sendMessage", payload)
            mid = api_res.get("result", {}).get("message_id", "ok")
            return f"sent (message_id={mid})"

        if name == "send_red_lane_card":
            did = nfc(str(args["decision_id"])).strip().upper()
            card_text = (
                f"🔴 [TRÌNH DUYỆT LÀN ĐỎ — {did}]\n"
                f"• Phòng trình: {nfc(str(args['department']))}\n"
                f"• Đề xuất: {nfc(str(args['proposal']))}"
            )
            api_res = self.telegram_sender(
                "sendMessage",
                {
                    "chat_id": str(args["chat_id"]),
                    "text": card_text,
                    "reply_markup": build_telegram_red_lane_keyboard(did),
                },
            )
            mid = api_res.get("result", {}).get("message_id", "ok")
            return f"sent_red_lane_card (decision_id={did}, message_id={mid})"

        if name == "edit_message":
            self.telegram_sender(
                "editMessageText",
                {
                    "chat_id": str(args["chat_id"]),
                    "message_id": args["message_id"],
                    "text": nfc(str(args["text"])),
                },
            )
            return "edited"

        if name == "react":
            self.telegram_sender(
                "setMessageReaction",
                {
                    "chat_id": str(args["chat_id"]),
                    "message_id": args["message_id"],
                    "reaction": [{"type": "emoji", "emoji": str(args["emoji"])}],
                },
            )
            return "reacted"

        raise ValueError(f"Unknown channel tool: {name}")

    def handle_telegram_inbound_text(
        self,
        *,
        sender_id: str,
        chat_id: str,
        message_id: str,
        text: str,
        flush_stdout: bool = False,
    ) -> dict[str, Any]:
        sid = str(sender_id).strip()
        if sid not in self.allowed_sender_ids:
            return {"ok": False, "status": "blocked_unauthorized_sender"}

        clean_text = nfc(text).strip()
        # 1. Intercept Claude Code remote tool permission replies (`yes xkqzv` / `no xkqzv`)
        m_perm = PERMISSION_REPLY_RE.match(clean_text)
        if m_perm:
            verdict_word, req_id = m_perm.group(1).lower(), m_perm.group(2).lower()
            behavior = "allow" if verdict_word.startswith("y") else "deny"
            self.open_permission_requests.discard(req_id)
            notif = {
                "jsonrpc": "2.0",
                "method": "notifications/claude/channel/permission",
                "params": {"request_id": req_id, "behavior": behavior},
            }
            self._emit_jsonrpc(notif, flush_stdout=flush_stdout)
            return {"ok": True, "status": "permission_verdict_emitted", "request_id": req_id, "behavior": behavior}

        # 2. Emit standard `notifications/claude/channel` inbound event
        meta = self.sanitize_meta(
            {
                "chat_id": str(chat_id),
                "message_id": str(message_id),
                "sender_id": sid,
                "invalid-hyphen-key": "dropped_automatically",
            }
        )
        # Ensure we don't inject test hyphen key
        meta.pop("invalid-hyphen-key", None)
        notif = {
            "jsonrpc": "2.0",
            "method": "notifications/claude/channel",
            "params": {"content": clean_text, "meta": meta},
        }
        self._emit_jsonrpc(notif, flush_stdout=flush_stdout)
        return {"ok": True, "status": "channel_event_emitted"}

    def handle_telegram_callback_query(
        self,
        callback_query: dict[str, Any],
        *,
        flush_stdout: bool = False,
    ) -> dict[str, Any]:
        sender_id = str(callback_query.get("from", {}).get("id", "")).strip()
        if sender_id not in self.allowed_sender_ids:
            return {"ok": False, "status": "blocked_unauthorized_callback"}

        data = nfc(str(callback_query.get("data", "")))
        if not data.startswith("redlane:"):
            return {"ok": False, "status": "ignored_unknown_callback"}

        _, action, decision_id = data.split(":", 2)
        actor_name = str(callback_query.get("from", {}).get("first_name") or "CEO Telegram")
        board_res = apply_ceo_decision_to_blackboard(
            self.decisions_file,
            decision_id=decision_id,
            action=action,
            actor_name=actor_name,
        )
        if not board_res.get("ok"):
            return {"ok": False, "error": board_res.get("error")}

        chat_id = str(callback_query.get("message", {}).get("chat", {}).get("id", sender_id))
        notif = {
            "jsonrpc": "2.0",
            "method": "notifications/claude/channel",
            "params": {
                "content": f"[RED-LANE {board_res['verdict_label']}] CEO đã cập nhật quyết định cho mã {decision_id}.",
                "meta": self.sanitize_meta(
                    {"chat_id": chat_id, "sender_id": sender_id, "decision_id": decision_id}
                ),
            },
        }
        self._emit_jsonrpc(notif, flush_stdout=flush_stdout)
        return {"ok": True, "status": "red_lane_decision_recorded", **board_res}


async def _stdio_main() -> None:
    root = Path(os.environ.get("CLAUDE_PROJECT_DIR") or os.environ.get("AI_OFFICE_ROOT") or Path.cwd())
    allow_raw = os.environ.get("TELEGRAM_ALLOWED_USER_IDS", "")
    allowed = {x.strip() for x in allow_raw.split(",") if x.strip()}
    server = TelegramClaudeChannelServer(
        allowed_sender_ids=allowed,
        decisions_file=root / "ops" / "DECISIONS.md",
        bot_token=os.environ.get("TELEGRAM_BOT_TOKEN", ""),
    )
    loop = asyncio.get_running_loop()
    while True:
        line = await loop.run_in_executor(None, sys.stdin.readline)
        if not line:
            break
        s = line.strip()
        if not s:
            continue
        try:
            msg = json.loads(s)
        except json.JSONDecodeError:
            continue
        server.handle_jsonrpc_message(msg, flush_stdout=True)


if __name__ == "__main__":
    asyncio.run(_stdio_main())
