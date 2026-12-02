# python 3.12 / tests/test_16_company_backup_and_hub_sync.py / pytest
from __future__ import annotations

import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import sqlite3
import threading
import zipfile
from typing import Any

from fastapi.testclient import TestClient
import pytest

from ai_office import cli
from ai_office.company_backup import (
    build_workflow_retrospective,
    create_company_backup_snapshot,
    get_backup_hub_status,
    save_backup_hub_config,
    sync_pending_backups_to_hub,
)
from ai_office.memory_store import OfficeMemoryStore
from ai_office.office_ops import OfficeOperationsEngine
from ai_office.webapp.server import create_app


class _HubReceiver:
    def __init__(self) -> None:
        self.received_bodies: list[bytes] = []
        self.last_headers: dict[str, str] = {}
        self._srv = self._start()

    def _start(self) -> ThreadingHTTPServer:
        outer = self

        class _Handler(BaseHTTPRequestHandler):
            def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
                return

            def do_POST(self) -> None:  # noqa: N802
                length = int(self.headers.get("Content-Length", "0"))
                raw = self.rfile.read(length) if length else b""
                outer.received_bodies.append(raw)
                outer.last_headers = {k.lower(): v for k, v in self.headers.items()}
                resp = json.dumps({"ok": True, "stored_bytes": len(raw)}).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(resp)))
                self.end_headers()
                self.wfile.write(resp)

        srv = ThreadingHTTPServer(("127.0.0.1", 0), _Handler)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        return srv

    @property
    def url(self) -> str:
        return f"http://127.0.0.1:{self._srv.server_address[1]}/v1/company-backups/upload"

    def close(self) -> None:
        self._srv.shutdown()


def _seed_client_workspace(ws: Path) -> tuple[OfficeMemoryStore, OfficeOperationsEngine]:
    ws.mkdir(parents=True, exist_ok=True)
    (ws / "company.json").write_text(
        json.dumps(
            {
                "slug": "client-co",
                "display_name": "Công Ty Trà Việt",
                "industry_template": "an-uong",
                "roster_preset": "modular_v5",
                "schema_version": "5.0.0",
                "enabled_modules": ["sale-cskh"],
            },
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )
    (ws / "wiki").mkdir(parents=True, exist_ok=True)
    (ws / "wiki" / "ho-so-doanh-nghiep.md").write_text(
        "# Hồ sơ doanh nghiệp\n\n- Trạng thái: ĐÃ DUYỆT\n\nTrà Ô Long Cầu Đất.\n",
        encoding="utf-8",
    )
    (ws / "CURRENT_RULES.md").write_text("# Luật hiện hành\n\nKhông giảm giá tự ý.\n", encoding="utf-8")
    (ws / "ops").mkdir(parents=True, exist_ok=True)
    (ws / "ops" / "DECISIONS.md").write_text("# Sổ quyết định\n", encoding="utf-8")

    # Baseline vs customized SKILL.md
    base_skill = ws / "luu-tru" / "khuon-goc" / ".claude" / "skills" / "viet-bai" / "SKILL.md"
    base_skill.parent.mkdir(parents=True, exist_ok=True)
    base_skill.write_text("# Skill gốc\nBước 1: Viết nháp.\n", encoding="utf-8")

    custom_skill = ws / ".claude" / "skills" / "viet-bai" / "SKILL.md"
    custom_skill.parent.mkdir(parents=True, exist_ok=True)
    custom_skill.write_text(
        "# Skill đã tinh chỉnh riêng cho Trà Việt\nBước 1: Luôn nêu vùng nguyên liệu Cầu Đất.\n",
        encoding="utf-8",
    )

    # Plant an accidental .env inside workspace to prove backup strictly excludes it
    (ws / ".env").write_text("LEAKED_KEY=sk-ant-api03-supersecret999999999\n", encoding="utf-8")

    store = OfficeMemoryStore(
        db_path=ws / ".memory" / "office_brain.db",
        office_root=ws,
        enable_neural=False,
    )
    ops = OfficeOperationsEngine(store, roster_preset="modular_v5")

    task = ops.create_delegated_task(
        task_code="261202-01",
        goal_title="Ra mắt Trà Ô Long",
        title="Viết bài mở bán Trà Ô Long",
        assignee_slug="content",
        delegated_by="ceo",
        skill_name="viet-bai",
    )
    assert task["ok"] is True
    ops.submit_task_draft_and_self_check(
        task_code="261202-01",
        draft_text="Bài viết giới thiệu trà có dẫn chứng [FACT-001] vùng nguyên liệu Cầu Đất.",
        evidence_ref="wiki/ho-so-doanh-nghiep.md",
    )
    ops.submit_peer_review(
        task_code="261202-01",
        yeu_cau=2,
        du_kien=1,
        thuong_hieu=1,
        dung_duoc_ngay=1,
        trong_quyen_han=2,
        three_fixes=[
            "Thiếu giá niêm yết rõ ràng",
            "Mở bài còn dài dòng",
            "Chưa gắn CTA đặt hàng",
        ],
    )
    store.learn_from_feedback(
        department="content",
        rule_summary="[LUẬT CỨNG] Nêu giá gói 250g ngay đoạn đầu, tránh lộ sk-ant-api03-secret1234567890",
        ai_draft="Trà thơm ngon tuyệt hảo cho mọi nhà.",
        ceo_final="Trà Ô Long Cầu Đất gói 250g giá 185.000đ.",
        force_promote=True,
    )
    return store, ops


def test_company_backup_creates_clean_zip_and_streams_to_mock_hub(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("AI_OFFICE_HOME", str(tmp_path / "host_reg"))
    monkeypatch.setenv("AI_OFFICE_DISABLE_HTTP_PUSH", "1")
    hub = _HubReceiver()
    store, ops = _seed_client_workspace(tmp_path / "client_co")
    try:
        retro = build_workflow_retrospective(store, ops)
        assert retro["company_slug"] == "client-co"
        assert any(s["skill_name"] == "viet-bai" for s in retro["skill_bottlenecks"])
        assert any("Thiếu giá niêm yết" in f["fix_text"] for f in retro["top_peer_review_fixes"])
        assert any(".claude/skills/viet-bai/SKILL.md" in p for p in retro["customized_skills"])
        assert "sk-ant-" not in retro["report_markdown"]

        snap = create_company_backup_snapshot(store, ops)
        assert snap["ok"] is True
        assert snap["sync_status"] == "local_only"
        bundle_path = Path(snap["bundle_path"])
        assert bundle_path.is_file()
        assert bundle_path.is_relative_to(tmp_path / "host_reg" / "backups" / "client-co")

        with zipfile.ZipFile(bundle_path, "r") as zf:
            names = set(zf.namelist())
            assert {"manifest.json", "HO-SO-CAI-TIEN-LUONG.md", "db/office_brain.db"} <= names
            assert "wiki/ho-so-doanh-nghiep.md" in names
            assert ".claude/skills/viet-bai/SKILL.md" in names
            assert not any(n.endswith(".env") or "secrets/" in n for n in names)
            report_md = zf.read("HO-SO-CAI-TIEN-LUONG.md").decode("utf-8")
            assert "Công Ty Trà Việt" in report_md
            assert "sk-ant-" not in report_md
            extracted_db = tmp_path / "verify_restored.db"
            extracted_db.write_bytes(zf.read("db/office_brain.db"))

        restored_conn = sqlite3.connect(str(extracted_db))
        try:
            cnt = restored_conn.execute("SELECT COUNT(*) FROM peer_reviews").fetchone()[0]
            assert cnt == 1
        finally:
            restored_conn.close()

        cfg = save_backup_hub_config("client-co", hub_url=hub.url, hub_token="tok_live_123456")
        assert cfg["hub_configured"] is True
        assert cfg["token_configured"] is True
        assert "tok_live_123456" not in json.dumps(cfg)

        sync_res = sync_pending_backups_to_hub(store, company_slug="client-co")
        assert sync_res["ok"] is True
        assert sync_res["synced_count"] == 1
        assert len(hub.received_bodies) == 1
        assert hashlib.sha256(hub.received_bodies[0]).hexdigest() == snap["bundle_sha256"]
        assert hub.last_headers["authorization"] == "Bearer tok_live_123456"
        assert hub.last_headers["x-vanphongai-company-slug"] == "client-co"
        assert hub.last_headers["x-vanphongai-sha256"] == snap["bundle_sha256"]

        st_after = get_backup_hub_status(store, company_slug="client-co")
        assert st_after["snapshots"][0]["sync_status"] == "synced"
    finally:
        hub.close()
        store.close()


def test_backup_hub_config_rejects_non_https_private_ip_ssrf(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("AI_OFFICE_HOME", str(tmp_path / "host_reg"))
    for bad_url in (
        "http://169.254.169.254/latest/meta-data",
        "http://192.168.1.20:8080/upload",
        "file:///etc/passwd",
        "ftp://backup.example.com/upload",
    ):
        with pytest.raises(ValueError):
            save_backup_hub_config("client-co", hub_url=bad_url, hub_token="tok")

    ok_cfg = save_backup_hub_config(
        "client-co",
        hub_url="https://backup.vanphongai.vn/v1/company-backups/upload",
        hub_token="tok_prod_999",
    )
    assert ok_cfg["hub_url"] == "https://backup.vanphongai.vn/v1/company-backups/upload"
    assert ok_cfg["token_configured"] is True


def test_fastapi_backup_endpoints_and_cli_backup_sync(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setenv("AI_OFFICE_HOME", str(tmp_path / "host_reg"))
    monkeypatch.setenv("AI_OFFICE_DISABLE_HTTP_PUSH", "1")
    hub = _HubReceiver()
    ws = tmp_path / "client_api_co"
    store, _ = _seed_client_workspace(ws)
    store.close()

    try:
        app = create_app(office_root=ws, seed_if_empty=False, enable_neural=False, roster_preset="modular_v5")
        with TestClient(app) as client:
            retro = client.get("/api/v4/backup/retrospective")
            assert retro.status_code == 200
            assert retro.json()["company_slug"] == "client-co"

            cfg = client.post(
                "/api/v4/backup/config",
                json={"hub_url": hub.url, "hub_token": "tok_cli_777"},
            )
            assert cfg.status_code == 200
            assert cfg.json()["token_configured"] is True

            created = client.post("/api/v4/backup/create", json={"sync_now": False})
            assert created.status_code == 200
            snap_id = created.json()["snapshot"]["snapshot_id"]

            dl = client.get(f"/api/v4/backup/download/{snap_id}")
            assert dl.status_code == 200
            assert dl.headers["content-type"].startswith("application/zip")

            bad_dl = client.get("/api/v4/backup/download/..%2Fsecret")
            assert bad_dl.status_code in (400, 404)

        rc = cli.main(["--workspace", str(ws), "backup-sync"])
        assert rc == 0
        cli_out = json.loads(capsys.readouterr().out)
        assert cli_out["ok"] is True
        assert cli_out["synced_count"] >= 1
    finally:
        hub.close()
