"""Test Suite 04: Anti-Amnesia Hook Pipeline, Claude Channel MCP, Lark Card 2.0 & 8-Process Zalo Vault."""

from __future__ import annotations

import hashlib
import json
import multiprocessing as mp
import sqlite3
import subprocess
import sys
import time
import unicodedata
from pathlib import Path

import pytest

from ai_office.bridges.decision_writer import enqueue_decision_request, list_decisions
from ai_office.bridges.lark_bridge import handle_lark_card_action, verify_lark_callback_signature
from ai_office.bridges.telegram_channel_mcp import TelegramClaudeChannelServer
from ai_office.bridges.zalo_oa_bridge import (
    ZaloAtomicTokenVault,
    build_zbs_2026_template_payload,
    handle_zalo_ceo_command,
    verify_zalo_webhook_signature,
)

REPO_ROOT = Path(__file__).resolve().parents[1]


def test_zero_loss_anti_amnesia_hook_lifecycle(tmp_path: Path) -> None:
    hook_script = REPO_ROOT / ".claude" / "hooks" / "memory_shield_hook.py"
    # Create an NFD file to verify PostToolUse normalizes it to NFC on disk!
    dept_md = tmp_path / "departments" / "marketing" / "plan.md"
    dept_md.parent.mkdir(parents=True)
    nfd_text = unicodedata.normalize("NFD", "Kế hoạch Đà Nẵng ngân sách tối đa 120 triệu.")
    dept_md.write_text(nfd_text, encoding="utf-8")

    transcript_file = tmp_path / "session_01.jsonl"
    transcript_file.write_text(
        json.dumps(
            {
                "message": {
                    "role": "user",
                    "content": "Bắt buộc giữ ngân sách tối đa 120 triệu và cấm viết văn mẫu AI.",
                }
            },
            ensure_ascii=False,
        )
        + "\n",
        encoding="utf-8",
    )

    def invoke_hook(payload: dict) -> str:
        proc = subprocess.run(
            [sys.executable, str(hook_script)],
            input=json.dumps({**payload, "cwd": str(tmp_path), "session_id": "sess_test"}),
            text=True,
            capture_output=True,
            env={"CLAUDE_PROJECT_DIR": str(tmp_path), "PATH": "/usr/bin:/bin"},
            check=True,
        )
        return proc.stdout.strip()

    # 1. PostToolUse normalizes NFD -> NFC on disk & records WAL
    invoke_hook({"hook_event_name": "PostToolUse", "tool_name": "Write", "tool_input": {"file_path": str(dept_md)}})
    assert unicodedata.is_normalized("NFC", dept_md.read_text(encoding="utf-8"))

    # 2. Stop checkpoint -> PreCompact archive & handover -> PostCompact -> SessionStart(source="compact")
    invoke_hook({"hook_event_name": "Stop", "last_assistant_message": "Đã hoàn thành bước 1 tại Đà Nẵng."})
    invoke_hook({"hook_event_name": "PreCompact", "transcript_path": str(transcript_file), "trigger": "auto"})
    invoke_hook({"hook_event_name": "PostCompact", "compact_summary": "Summary..."})
    out_raw = invoke_hook({"hook_event_name": "SessionStart", "source": "compact"})

    out_json = json.loads(out_raw)
    injected = out_json["hookSpecificOutput"]["additionalContext"]
    assert len(injected) <= 8500  # Under Claude Code 10k additionalContext cap!
    assert "120 triệu" in injected
    assert str(dept_md) in injected

    # 3. Verify .claude/settings.json uses single shell string in "command" (no ignored "args" array)
    settings_data = json.loads((REPO_ROOT / ".claude" / "settings.json").read_text(encoding="utf-8"))
    for event_name, groups in settings_data["hooks"].items():
        for group in groups:
            for hook_entry in group["hooks"]:
                assert "args" not in hook_entry, f"{event_name} hook must not rely on 'args' array"
                assert "memory_shield_hook.py" in hook_entry["command"]


def test_claude_channel_mcp_protocol_and_red_lane_callback(tmp_path: Path) -> None:
    dec_file = tmp_path / "DECISIONS.md"
    enqueue_decision_request(dec_file, decision_id="DEC-404", department="content", proposal="Đăng bài LinkedIn")

    sent_telegram_calls: list[tuple[str, dict]] = []

    def fake_tg(method: str, payload: dict) -> dict:
        sent_telegram_calls.append((method, payload))
        return {"ok": True, "result": {"message_id": 77}}

    srv = TelegramClaudeChannelServer(
        allowed_sender_ids={"99887766"},
        decisions_file=dec_file,
        state_dir=tmp_path / "channel_state",
        telegram_sender=fake_tg,
    )

    # CRITICAL: Client proposes 2026-07-28, server MUST negotiate MCP 1.x ("2025-03-26")!
    init_resp = srv.handle_jsonrpc_message(
        {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2026-07-28"}}
    )
    assert init_resp is not None
    assert init_resp["result"]["protocolVersion"] == "2025-03-26"
    assert "claude/channel" in init_resp["result"]["capabilities"]["experimental"]
    assert "claude/channel/permission" in init_resp["result"]["capabilities"]["experimental"]

    srv.handle_jsonrpc_message({"jsonrpc": "2.0", "method": "notifications/initialized"})

    # Unauthorized sender MUST be blocked
    unauth = srv.handle_telegram_inbound_text(sender_id="111111", chat_id="111111", message_id="1", text="Hack!")
    assert unauth["ok"] is False

    # Permission relay round-trip (`xkqzv` — 5 lowercase letters excluding 'l')
    srv.handle_jsonrpc_message(
        {
            "jsonrpc": "2.0",
            "method": "notifications/claude/channel/permission_request",
            "params": {
                "request_id": "xkqzv",
                "tool_name": "Bash",
                "description": "Run pytest",
                "input_preview": '{"command":"pytest"}',
            },
        }
    )
    assert len(sent_telegram_calls) == 1
    perm_res = srv.handle_telegram_inbound_text(
        sender_id="99887766",
        chat_id="99887766",
        message_id="2",
        text="  YES xkqzv ",
    )
    assert perm_res["status"] == "permission_verdict_emitted"
    assert srv.outbound_jsonrpc_queue[-1]["method"] == "notifications/claude/channel/permission"
    assert srv.outbound_jsonrpc_queue[-1]["params"] == {"request_id": "xkqzv", "behavior": "allow"}

    # Sensitive `.env` exfiltration via `reply(files=[...])` MUST be blocked
    env_secret = tmp_path / ".env"
    env_secret.write_text("SECRET=123", encoding="utf-8")
    err_call = srv.handle_jsonrpc_message(
        {
            "jsonrpc": "2.0",
            "id": 2,
            "method": "tools/call",
            "params": {"name": "reply", "arguments": {"chat_id": "99887766", "text": "hi", "files": [str(env_secret)]}},
        }
    )
    assert err_call["result"]["isError"] is True

    # Red-Lane inline button callback updates `DECISIONS.md` atomically!
    cb_res = srv.handle_telegram_callback_query(
        {
            "from": {"id": "99887766", "first_name": "CEO Minh"},
            "message": {"chat": {"id": "99887766"}},
            "data": "redlane:approve:DEC-404",
        }
    )
    assert cb_res["ok"] is True
    decisions = list_decisions(dec_file)
    assert decisions[0]["state"] == "approved"


def _zalo_worker_task(args: tuple[str, str]) -> str:
    vault_db, counter_db = args
    vault = ZaloAtomicTokenVault(vault_db)

    def refresh_once(old_refresh_tok: str) -> tuple[str, str, int]:
        # Record how many times Zalo's single-use refresh endpoint was hit across all OS processes
        with sqlite3.connect(counter_db, timeout=15.0) as c:
            c.execute("INSERT INTO calls(used_tok) VALUES (?)", (old_refresh_tok,))
            c.commit()
        time.sleep(0.05)  # Simulate network round-trip so all 8 workers pile up on the lock!
        return ("fresh_access_25h", "next_single_use_ref", 90000)

    return vault.get_valid_access_token("oa_vn_prod", refresh_once)


def test_lark_bridge_and_multiprocess_zalo_atomic_token_vault(tmp_path: Path) -> None:
    # 1. Lark Signature + <3s Card Action
    dec_file = tmp_path / "DECISIONS.md"
    enqueue_decision_request(dec_file, decision_id="RED-888", department="marketing", proposal="Bật chiến dịch Tết")

    raw_body = b'{"schema":"2.0"}'
    sig = hashlib.sha256(b"1795948800nonce1enc_key" + raw_body).hexdigest()
    assert verify_lark_callback_signature("1795948800", "nonce1", "enc_key", raw_body, sig) is True

    lark_resp = handle_lark_card_action(
        {
            "event": {
                "operator": {"open_id": "ou_ceo_1", "name": "CEO Tuấn"},
                "action": {"value": {"decision_id": "RED-888", "action": "approve"}},
            }
        },
        decisions_file=dec_file,
        allowed_open_ids={"ou_ceo_1"},
    )
    assert lark_resp["card"]["data"]["header"]["template"] == "green"
    assert list_decisions(dec_file)[0]["state"] == "approved"

    # 2. Zalo 64-bit BigInt Signature + ZBS 2026 Circuit Breaker + CEO Command
    enqueue_decision_request(dec_file, decision_id="RED-889", department="sales", proposal="Bắn ZBS Tag 2")
    z_body = (
        '{"app_id":"4091","sender":{"id":"8491827364559988776"},'
        '"message":{"text":"#duyet RED-889 OK cho chạy"},"timestamp":"1795948800000"}'
    ).encode("utf-8")
    z_sig = "mac=" + hashlib.sha256(f"4091{z_body.decode()}1795948800000sec_oa".encode()).hexdigest()
    valid_z, z_parsed = verify_zalo_webhook_signature("4091", z_body, "sec_oa", z_sig)
    assert valid_z is True
    assert isinstance(z_parsed["sender"]["id"], str)  # Preserved 19-digit BigInt!

    cmd_out = handle_zalo_ceo_command(z_parsed, decisions_file=dec_file, allowed_ceo_uids={"8491827364559988776"})
    assert cmd_out["ok"] is True

    with pytest.raises(PermissionError, match="CIRCUIT BREAKER"):
        build_zbs_2026_template_payload(
            template_id="T1",
            template_data={"name": "A"},
            recipient_uid="u1",
            current_daily_report_rate_pct=0.12,
        )

    # 3. 8-Process Concurrent OS `flock` Stress Test on Single-Use Zalo Refresh Token
    vault_db = str(tmp_path / "zalo_vault.db")
    counter_db = str(tmp_path / "refresh_counter.db")
    with sqlite3.connect(counter_db) as c:
        c.execute("CREATE TABLE calls(id INTEGER PRIMARY KEY AUTOINCREMENT, used_tok TEXT)")
        c.commit()

    vault = ZaloAtomicTokenVault(vault_db)
    vault.seed_initial_tokens(
        oa_id="oa_vn_prod",
        access_token="expiring_soon_tok",
        refresh_token="single_use_ref_initial",
        expires_at=int(time.time()) + 120,  # Within 3600s proactive refresh window!
    )

    ctx = mp.get_context("spawn")
    with ctx.Pool(processes=8) as pool:
        tokens = pool.map(_zalo_worker_task, [(vault_db, counter_db)] * 8)

    assert tokens == ["fresh_access_25h"] * 8
    with sqlite3.connect(counter_db) as c:
        rows = c.execute("SELECT used_tok FROM calls").fetchall()
    assert len(rows) == 1, f"Expected single-use refresh token to be called ONCE across 8 processes, got {len(rows)}"
    assert rows[0][0] == "single_use_ref_initial"
