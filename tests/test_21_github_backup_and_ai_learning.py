from __future__ import annotations

import hashlib
import json
from pathlib import Path
import pytest

from ai_office.github_backup import (
    compute_git_blob_sha1,
    export_github_tree_files,
    parse_github_repo_slug,
    prune_ephemeral_tables,
)
from ai_office.memory_store import OfficeMemoryStore
from ai_office.office_ops import OfficeOperationsEngine
from ai_office.security import deidentify_training_text, redact_secrets
from ai_office.skill_evolution import ensure_skill_evolution_schema


def test_redact_fine_grained_pat_and_deidentify_pii() -> None:
    raw = (
        "Token mới github_pat_11ABCDEFG0123456789abcdef_XYZ0123456789abcdefghij "
        "và glpat-abcdef0123456789ABCDEF. "
        "Gọi chị Lan 0912345678 hoặc +84987654321, email lan.nguyen@shop.vn, STK 19034567890123."
    )
    redacted = redact_secrets(raw)
    assert "github_pat_" not in redacted
    assert "«REDACTED_GITHUB_TOKEN»" in redacted
    assert "glpat-" not in redacted

    anon = deidentify_training_text(raw)
    assert "github_pat_" not in anon
    assert "0912345678" not in anon
    assert "+84987654321" not in anon
    assert "lan.nguyen@shop.vn" not in anon
    assert "19034567890123" not in anon
    assert "<SDT>" in anon
    assert "<EMAIL>" in anon
    assert "<SO_TK>" in anon

    order_and_url = (
        "Mã đơn DH261204111500 trên https://facebook.com/posts/1234567890123 "
        "chuyển khoản STK 19034567890123."
    )
    anon_order = deidentify_training_text(order_and_url)
    assert "DH261204111500" in anon_order
    assert "https://facebook.com/posts/1234567890123" in anon_order
    assert "STK <SO_TK>" in anon_order


def test_parse_github_repo_slug_validation() -> None:
    assert parse_github_repo_slug("khach-hang/bo-nho-cty") == "khach-hang/bo-nho-cty"
    assert parse_github_repo_slug("https://github.com/Khach-Hang/Bo-Nho.git/") == "Khach-Hang/Bo-Nho"
    assert parse_github_repo_slug("git@github.com:cong-ty-a/backup_repo.git") == "cong-ty-a/backup_repo"

    for bad in (
        "",
        "only-one-part",
        "https://gitlab.com/a/b",
        "https://tok@github.com/a/b",
        "../escape/repo",
        "owner/repo/extra",
    ):
        with pytest.raises(ValueError):
            parse_github_repo_slug(bad)


def test_export_ai_learning_separates_gold_from_ledger_and_drops_noise(tmp_path: Path) -> None:
    ws = tmp_path / "cty-demo"
    (ws / ".memory").mkdir(parents=True)
    (ws / "wiki").mkdir(parents=True)
    (ws / "ops").mkdir(parents=True)
    (ws / "company.json").write_text(
        json.dumps(
            {
                "slug": "cty-demo",
                "display_name": "Công ty Demo",
                "industry_template": "ban-hang-online",
                "schema_version": "5.0.0",
            },
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )
    (ws / "wiki" / "san-pham.md").write_text("# Sản phẩm\n\nGói eSIM Nhật Bản 199.000đ\n", encoding="utf-8")

    store = OfficeMemoryStore(db_path=ws / ".memory" / "office_brain.db", office_root=ws, enable_neural=False)
    ensure_skill_evolution_schema(store.conn)
    ops = OfficeOperationsEngine(store)

    # Seed coaching lesson with PII + fine-grained PAT
    store.conn.execute(
        """
        INSERT INTO coaching_lessons (department, rule_summary, wrong_pattern, right_pattern, diff_excerpt, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (
            "marketing",
            "Không tự bịa miễn phí ship; liên hệ CSKH 0909123456",
            "Freeship toàn quốc mọi đơn (token github_pat_11ABCDEFG0123456789abcdef_XYZ0123456789abcdefghij)",
            "Phí giao hàng tính theo khu vực, đơn từ 500k miễn phí ship",
            "- Freeship\n+ Đơn từ 500k",
            "2026-12-04T02:00:00+00:00",
        ),
    )
    # Seed golden example
    store.conn.execute(
        """
        INSERT INTO skill_golden_examples (skill_slug, agent_slug, task_code, total_score, excerpt_markdown, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        ("viet-bai-chuyen-doi", "content-writer", "NV-101", 9, "# Bài mẫu xuất sắc cho a@b.vn", "2026-12-04T02:05:00+00:00"),
    )
    # Seed domain memory
    store.remember(
        department="sales",
        category="policy",
        title="Chính sách đổi trả",
        content="Đổi mới eSIM trong 24h nếu lỗi kích hoạt, gửi mail hotro@ctydemo.vn",
        confidence_tier="VERIFIED",
    )
    # Seed financial order (must stay in company-ledger, NEVER in ai-learning)
    ops.create_pending_order(
        order_code="DH2026120401",
        product_name="eSIM Nhật 7 ngày",
        amount_vnd=199000,
        customer_email_masked="kh***@gmail.com",
    )
    # Seed excessive choreography noise
    for idx in range(520):
        store.conn.execute(
            "INSERT INTO choreography_events (event_type, from_slug, bubble_text, created_at) VALUES ('walk', 'ceo', ?, '2026-12-04T00:00:00+00:00')",
            (f"Bước {idx}",),
        )
    store.conn.commit()

    pruned = prune_ephemeral_tables(store.conn, max_choreo=500)
    assert pruned["choreography_deleted"] == 20

    files_1 = export_github_tree_files(store, ops)
    files_2 = export_github_tree_files(store, ops)

    # Deterministic across back-to-back runs
    assert set(files_1.keys()) == set(files_2.keys())
    for path_key, data_1 in files_1.items():
        assert compute_git_blob_sha1(data_1) == compute_git_blob_sha1(files_2[path_key]), f"Non-deterministic file: {path_key}"

    # Git blob SHA-1 formula check
    sample = b"hello\n"
    expected_sha = hashlib.sha1(b"blob 6\x00hello\n").hexdigest()
    assert compute_git_blob_sha1(sample) == expected_sha

    # Check ai-learning files exist & PII/secrets are scrubbed
    assert "ai-learning/dpo_preferences.jsonl" in files_1
    assert "ai-learning/sft_golden_examples.jsonl" in files_1
    assert "ai-learning/domain_knowledge.jsonl" in files_1
    assert "company-ledger/finance_ledger.jsonl" in files_1
    assert "company-ledger/operations_state.jsonl" in files_1

    dpo_lines = [json.loads(ln) for ln in files_1["ai-learning/dpo_preferences.jsonl"].decode("utf-8").splitlines() if ln.strip()]
    assert len(dpo_lines) == 1
    dpo = dpo_lines[0]
    assert dpo["industry_template"] == "ban-hang-online"
    assert isinstance(dpo["prompt"], list) and isinstance(dpo["chosen"], list) and isinstance(dpo["rejected"], list)
    dpo_raw = files_1["ai-learning/dpo_preferences.jsonl"].decode("utf-8")
    assert "0909123456" not in dpo_raw
    assert "github_pat_" not in dpo_raw
    assert "<SDT>" in dpo_raw

    # Ensure financial order is ONLY in company-ledger, NEVER leaked into ai-learning
    for k, v in files_1.items():
        txt = v.decode("utf-8")
        assert "Bước 519" not in txt  # choreography_events excluded everywhere
        if k.startswith("ai-learning/"):
            assert "199000" not in txt
            assert "eSIM Nhật 7 ngày" not in txt

    ledger_txt = files_1["company-ledger/finance_ledger.jsonl"].decode("utf-8")
    assert "eSIM Nhật 7 ngày" in ledger_txt

    store.close()


class _MockGitHubState:
    def __init__(self, *, token_exp_header: str = "") -> None:
        self.token_exp_header = token_exp_header
        self.commits: dict[str, dict] = {}
        self.trees: dict[str, dict[str, bytes]] = {}
        self.blobs: dict[str, bytes] = {}
        self.branch_heads: dict[str, str] = {}
        self.releases: dict[str, dict] = {}
        self.assets: dict[int, dict] = {}
        self.next_asset_id = 100
        self.fail_next_upload = False
        self.commit_count = 0


def _start_mock_github_server(state: _MockGitHubState):
    import base64
    from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
    import threading
    import urllib.parse

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, fmt: str, *args) -> None:  # noqa: ANN002
            return

        def _send_json(self, code: int, obj: object) -> None:
            raw = json.dumps(obj, ensure_ascii=False).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            if state.token_exp_header:
                self.send_header("GitHub-Authentication-Token-Expiration", state.token_exp_header)
            self.end_headers()
            self.wfile.write(raw)

        def _read_json(self) -> dict:
            length = int(self.headers.get("Content-Length") or "0")
            body = self.rfile.read(length) if length > 0 else b"{}"
            return json.loads(body.decode("utf-8"))

        def do_GET(self) -> None:  # noqa: N802
            parsed = urllib.parse.urlsplit(self.path)
            path = parsed.path
            qs = urllib.parse.parse_qs(parsed.query)
            base_url = f"http://127.0.0.1:{self.server.server_port}"

            if path == "/repos/khach/kho-cty":
                self._send_json(
                    200,
                    {
                        "full_name": "khach/kho-cty",
                        "private": True,
                        "default_branch": "main",
                        "html_url": "https://github.com/khach/kho-cty",
                        "permissions": {"admin": True, "push": True, "pull": True},
                    },
                )
                return

            if path == "/repos/khach/kho-cty/git/ref/heads/main":
                if "main" not in state.branch_heads:
                    self._send_json(409, {"message": "Git Repository is empty."})
                    return
                sha = state.branch_heads["main"]
                self._send_json(200, {"ref": "refs/heads/main", "object": {"sha": sha, "type": "commit"}})
                return

            if path.startswith("/repos/khach/kho-cty/git/commits/"):
                csha = path.rsplit("/", 1)[-1]
                commit = state.commits.get(csha)
                if not commit:
                    self._send_json(404, {"message": "Not Found"})
                    return
                self._send_json(200, {"sha": csha, "tree": {"sha": commit["tree"]}})
                return

            if path.startswith("/repos/khach/kho-cty/git/trees/"):
                tsha = path.rsplit("/", 1)[-1]
                tree_map = state.trees.get(tsha)
                if tree_map is None:
                    self._send_json(404, {"message": "Not Found"})
                    return
                items = [
                    {
                        "path": p,
                        "mode": "100644",
                        "type": "blob",
                        "sha": compute_git_blob_sha1(data),
                        "size": len(data),
                    }
                    for p, data in sorted(tree_map.items())
                ]
                self._send_json(200, {"sha": tsha, "tree": items, "truncated": False})
                return

            if path.startswith("/repos/khach/kho-cty/git/blobs/"):
                bsha = path.rsplit("/", 1)[-1]
                data = state.blobs.get(bsha)
                if data is None:
                    self._send_json(404, {"message": "Blob not found"})
                    return
                self._send_json(
                    200,
                    {
                        "sha": bsha,
                        "size": len(data),
                        "encoding": "base64",
                        "content": base64.b64encode(data).decode("ascii"),
                    },
                )
                return

            if path == "/repos/khach/kho-cty/releases/tags/latest-backup":
                rel = state.releases.get("latest-backup")
                if not rel:
                    self._send_json(404, {"message": "Not Found"})
                    return
                rel_assets = [
                    {k: v for k, v in a.items() if k != "bytes"}
                    for a in state.assets.values()
                    if a["release_id"] == rel["id"]
                ]
                self._send_json(200, {**rel, "assets": rel_assets})
                return

            if path.startswith("/repos/khach/kho-cty/releases/") and path.endswith("/assets"):
                rid = int(path.split("/")[-2])
                rel_assets = [
                    {k: v for k, v in a.items() if k != "bytes"}
                    for a in state.assets.values()
                    if a["release_id"] == rid
                ]
                self._send_json(200, rel_assets)
                return

            if path.startswith("/repos/khach/kho-cty/releases/assets/"):
                aid = int(path.rsplit("/", 1)[-1])
                asset = state.assets.get(aid)
                if not asset:
                    self._send_json(404, {"message": "Asset not found"})
                    return
                accept = self.headers.get("Accept") or ""
                if "application/octet-stream" in accept or qs.get("raw") == ["1"]:
                    raw_bytes = asset["bytes"]
                    self.send_response(200)
                    self.send_header("Content-Type", "application/octet-stream")
                    self.send_header("Content-Length", str(len(raw_bytes)))
                    self.end_headers()
                    self.wfile.write(raw_bytes)
                    return
                self._send_json(200, {k: v for k, v in asset.items() if k != "bytes"})
                return

            self._send_json(404, {"message": f"Unhandled GET {path}", "base": base_url})

        def do_PUT(self) -> None:  # noqa: N802
            parsed = urllib.parse.urlsplit(self.path)
            path = parsed.path
            if path.startswith("/repos/khach/kho-cty/contents/"):
                rel_path = path[len("/repos/khach/kho-cty/contents/") :]
                body = self._read_json()
                raw_bytes = base64.b64decode(body["content"])
                bsha = compute_git_blob_sha1(raw_bytes)
                state.blobs[bsha] = raw_bytes
                tsha = hashlib.sha1(f"tree-init-{bsha}".encode()).hexdigest()
                state.trees[tsha] = {rel_path: raw_bytes}
                csha = hashlib.sha1(f"commit-init-{tsha}".encode()).hexdigest()
                state.commits[csha] = {"tree": tsha, "message": body.get("message", "init"), "parents": []}
                branch = body.get("branch") or "main"
                state.branch_heads[branch] = csha
                state.commit_count += 1
                self._send_json(201, {"content": {"path": rel_path, "sha": bsha}, "commit": {"sha": csha}})
                return
            self._send_json(404, {"message": f"Unhandled PUT {path}"})

        def do_POST(self) -> None:  # noqa: N802
            parsed = urllib.parse.urlsplit(self.path)
            path = parsed.path
            qs = urllib.parse.parse_qs(parsed.query)

            if path == "/repos/khach/kho-cty/git/blobs":
                body = self._read_json()
                if body.get("encoding") == "base64":
                    raw_bytes = base64.b64decode(body["content"])
                else:
                    raw_bytes = str(body.get("content") or "").encode("utf-8")
                bsha = compute_git_blob_sha1(raw_bytes)
                state.blobs[bsha] = raw_bytes
                self._send_json(201, {"sha": bsha})
                return

            if path == "/repos/khach/kho-cty/git/trees":
                body = self._read_json()
                base_sha = body.get("base_tree")
                merged: dict[str, bytes] = dict(state.trees.get(base_sha, {})) if base_sha else {}
                for entry in body.get("tree") or []:
                    p = entry["path"]
                    if entry.get("sha") is None and "content" not in entry:
                        merged.pop(p, None)
                    elif "content" in entry:
                        data = str(entry["content"]).encode("utf-8")
                        bsha = compute_git_blob_sha1(data)
                        state.blobs[bsha] = data
                        merged[p] = data
                    else:
                        bsha = entry["sha"]
                        merged[p] = state.blobs[bsha]
                canon = json.dumps(
                    {k: compute_git_blob_sha1(v) for k, v in sorted(merged.items())}, sort_keys=True
                ).encode("utf-8")
                new_tsha = hashlib.sha1(canon).hexdigest()
                state.trees[new_tsha] = merged
                self._send_json(201, {"sha": new_tsha})
                return

            if path == "/repos/khach/kho-cty/git/commits":
                body = self._read_json()
                csha = hashlib.sha1(
                    f"commit-{state.commit_count}-{body['tree']}-{body.get('message','')}".encode("utf-8")
                ).hexdigest()
                state.commits[csha] = {
                    "tree": body["tree"],
                    "message": body.get("message", ""),
                    "parents": body.get("parents") or [],
                }
                state.commit_count += 1
                self._send_json(
                    201,
                    {
                        "sha": csha,
                        "html_url": f"https://github.com/khach/kho-cty/commit/{csha}",
                    },
                )
                return

            if path == "/repos/khach/kho-cty/releases":
                body = self._read_json()
                tag = body["tag_name"]
                rel = {
                    "id": 1,
                    "tag_name": tag,
                    "name": body.get("name") or tag,
                    "html_url": f"https://github.com/khach/kho-cty/releases/tag/{tag}",
                }
                state.releases[tag] = rel
                self._send_json(201, {**rel, "assets": []})
                return

            if path.startswith("/repos/khach/kho-cty/releases/") and path.endswith("/assets"):
                length = int(self.headers.get("Content-Length") or "0")
                payload = self.rfile.read(length) if length > 0 else b""
                if state.fail_next_upload:
                    state.fail_next_upload = False
                    self._send_json(500, {"message": "Simulated upload drop"})
                    return
                rid = int(path.split("/")[-2])
                name = (qs.get("name") or ["bundle.zip"])[0]
                for existing in state.assets.values():
                    if existing["release_id"] == rid and existing["name"] == name:
                        self._send_json(
                            422,
                            {
                                "message": "Validation Failed",
                                "errors": [{"resource": "ReleaseAsset", "code": "already_exists", "field": "name"}],
                            },
                        )
                        return
                aid = state.next_asset_id
                state.next_asset_id += 1
                asset_obj = {
                    "id": aid,
                    "release_id": rid,
                    "name": name,
                    "size": len(payload),
                    "browser_download_url": f"https://github.com/khach/kho-cty/releases/download/latest-backup/{name}",
                    "url": f"http://127.0.0.1:{self.server.server_port}/repos/khach/kho-cty/releases/assets/{aid}",
                    "bytes": payload,
                }
                state.assets[aid] = asset_obj
                self._send_json(201, {k: v for k, v in asset_obj.items() if k != "bytes"})
                return

            self._send_json(404, {"message": f"Unhandled POST {path}"})

        def do_PATCH(self) -> None:  # noqa: N802
            parsed = urllib.parse.urlsplit(self.path)
            path = parsed.path
            if path == "/repos/khach/kho-cty/git/refs/heads/main":
                body = self._read_json()
                state.branch_heads["main"] = body["sha"]
                self._send_json(200, {"ref": "refs/heads/main", "object": {"sha": body["sha"]}})
                return
            self._send_json(404, {"message": f"Unhandled PATCH {path}"})

        def do_DELETE(self) -> None:  # noqa: N802
            parsed = urllib.parse.urlsplit(self.path)
            path = parsed.path
            if path.startswith("/repos/khach/kho-cty/releases/assets/"):
                aid = int(path.rsplit("/", 1)[-1])
                state.assets.pop(aid, None)
                self.send_response(204)
                self.end_headers()
                return
            self._send_json(404, {"message": f"Unhandled DELETE {path}"})

    srv = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    th = threading.Thread(target=srv.serve_forever, daemon=True)
    th.start()
    return srv


def test_github_connection_parses_permissions_and_token_expiry_warning(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    import datetime as dt
    from ai_office.github_backup import save_github_backup_config, test_github_connection

    monkeypatch.setenv("AI_OFFICE_HOME", str(tmp_path / "ai-home"))
    exp_dt = (dt.datetime.now(dt.timezone.utc) + dt.timedelta(days=5, hours=4)).strftime("%Y-%m-%d %H:%M:%S UTC")
    state = _MockGitHubState(token_exp_header=exp_dt)
    srv = _start_mock_github_server(state)
    base = f"http://127.0.0.1:{srv.server_port}"
    try:
        save_github_backup_config(
            "cty-demo",
            github_repo="https://github.com/khach/kho-cty.git",
            github_token="github_pat_11ABCDEFG0123456789abcdef_XYZ0123456789abcdefghij",
        )
        res = test_github_connection("cty-demo", api_base=base)
        assert res["ok"] is True
        assert res["repo"] == "khach/kho-cty"
        assert res["can_push"] is True
        assert res["token_expiring_soon"] is True
        assert 4 <= int(res["token_days_remaining"]) <= 6
    finally:
        srv.shutdown()


def test_sync_bootstraps_empty_repo_skips_unchanged_and_rotates_release_zip_safely(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from ai_office.github_backup import save_github_backup_config, sync_company_to_github

    monkeypatch.setenv("AI_OFFICE_HOME", str(tmp_path / "ai-home"))
    ws = tmp_path / "cty-demo"
    (ws / ".memory").mkdir(parents=True)
    (ws / "wiki").mkdir(parents=True)
    (ws / "company.json").write_text(
        json.dumps({"slug": "cty-demo", "display_name": "Cty Demo", "industry_template": "ban-hang-online"}),
        encoding="utf-8",
    )
    (ws / "wiki" / "san-pham.md").write_text("# Sản phẩm v1\n\nGói A\n", encoding="utf-8")

    store = OfficeMemoryStore(db_path=ws / ".memory" / "office_brain.db", office_root=ws, enable_neural=False)
    ops = OfficeOperationsEngine(store)
    save_github_backup_config(
        "cty-demo",
        github_repo="khach/kho-cty",
        github_token="github_pat_11ABCDEFG0123456789abcdef_XYZ0123456789abcdefghij",
    )

    state = _MockGitHubState()
    srv = _start_mock_github_server(state)
    base = f"http://127.0.0.1:{srv.server_port}"
    try:
        # 1. First sync onto empty repo (409 -> bootstrap README -> commit tree -> upload release zip)
        r1 = sync_company_to_github(store, ops, include_release_zip=True, api_base=base, uploads_base=base)
        assert r1["ok"] is True
        assert r1["status"] == "synced"
        assert len(state.assets) == 1
        first_asset_id = next(iter(state.assets.keys()))
        commits_after_r1 = state.commit_count

        # 2. Second sync with zero changes -> 0 new commits!
        r2 = sync_company_to_github(store, ops, include_release_zip=True, api_base=base, uploads_base=base)
        assert r2["ok"] is True
        assert r2["status"] == "up_to_date"
        assert state.commit_count == commits_after_r1
        assert set(state.assets.keys()) == {first_asset_id}

        # 3. Modify wiki + simulate network failure during release upload -> old release zip MUST remain intact!
        (ws / "wiki" / "san-pham.md").write_text("# Sản phẩm v2\n\nGói A + Gói B\n", encoding="utf-8")
        state.fail_next_upload = True
        r3 = sync_company_to_github(store, ops, include_release_zip=True, api_base=base, uploads_base=base)
        assert r3["tree_synced"] is True
        assert r3["release_synced"] is False
        assert first_asset_id in state.assets  # Old backup NOT deleted!

        # 4. Retry sync with force/healthy upload -> new zip uploaded FIRST, then old zip deleted
        import time

        time.sleep(1.05)  # ensure distinct timestamped asset name
        r4 = sync_company_to_github(store, ops, include_release_zip=True, force=True, api_base=base, uploads_base=base)
        assert r4["ok"] is True
        assert r4["release_synced"] is True
        assert len(state.assets) == 1
        assert first_asset_id not in state.assets
    finally:
        srv.shutdown()
        store.close()


def test_restore_company_from_github_recovers_full_vps_plus_daytime_delta_and_without_release_zip(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from ai_office.github_backup import (
        restore_company_from_github,
        save_github_backup_config,
        sync_company_to_github,
    )

    monkeypatch.setenv("AI_OFFICE_HOME", str(tmp_path / "ai-home"))
    ws = tmp_path / "cty-demo"
    (ws / ".memory").mkdir(parents=True)
    (ws / "wiki").mkdir(parents=True)
    (ws / "company.json").write_text(
        json.dumps({"slug": "cty-demo", "display_name": "Cty Demo", "industry_template": "ban-hang-online"}),
        encoding="utf-8",
    )
    (ws / "wiki" / "san-pham.md").write_text("# Sản phẩm lúc 03:00\n", encoding="utf-8")

    store = OfficeMemoryStore(db_path=ws / ".memory" / "office_brain.db", office_root=ws, enable_neural=False)
    ops = OfficeOperationsEngine(store)
    ops.create_pending_order(order_code="DH0300", product_name="Gói 03h", amount_vnd=150000)
    store.remember(department="sales", title="Chính sách 03h", content="Bảo hành 12 tháng", confidence_tier="VERIFIED")

    tok = "github_pat_11ABCDEFG0123456789abcdef_XYZ0123456789abcdefghij"
    save_github_backup_config("cty-demo", github_repo="khach/kho-cty", github_token=tok)

    state = _MockGitHubState()
    srv = _start_mock_github_server(state)
    base = f"http://127.0.0.1:{srv.server_port}"
    try:
        # 03:00 nightly sync (includes full Release .zip)
        sync_company_to_github(store, ops, include_release_zip=True, api_base=base, uploads_base=base)

        # 16:00 daytime delta (tree-only sync, Release .zip still at 03:00!)
        ops.create_pending_order(order_code="DH1600", product_name="Gói 16h Chiều", amount_vnd=350000)
        store.remember(department="sales", title="Ưu đãi 16h", content="Tặng kèm voucher 50k", confidence_tier="VERIFIED")
        (ws / "wiki" / "san-pham.md").write_text("# Sản phẩm cập nhật lúc 16:00 chiều\n", encoding="utf-8")
        sync_company_to_github(store, ops, include_release_zip=False, api_base=base, uploads_base=base)
        store.close()

        # Case A: Restore onto brand-new VPS (Release .zip + daytime .jsonl delta replay)
        ws_new_a = tmp_path / "vps-moi-a"
        res_a = restore_company_from_github(
            ws_new_a, github_repo="khach/kho-cty", github_token=tok, api_base=base
        )
        assert res_a["ok"] is True
        assert res_a["used_release_zip"] is True
        assert "16:00 chiều" in (ws_new_a / "wiki" / "san-pham.md").read_text(encoding="utf-8")
        st_a = OfficeMemoryStore(db_path=ws_new_a / ".memory" / "office_brain.db", office_root=ws_new_a, enable_neural=False)
        codes_a = {r["order_code"] for r in st_a.conn.execute("SELECT order_code FROM orders_ledger").fetchall()}
        assert {"DH0300", "DH1600"}.issubset(codes_a)
        titles_a = {r["title"] for r in st_a.conn.execute("SELECT title FROM memories").fetchall()}
        assert {"Chính sách 03h", "Ưu đãi 16h"}.issubset(titles_a)
        st_a.close()

        # Case B: Release .zip accidentally deleted -> rebuilds DB purely from `main` .jsonl!
        state.assets.clear()
        ws_new_b = tmp_path / "vps-moi-b"
        res_b = restore_company_from_github(
            ws_new_b, github_repo="khach/kho-cty", github_token=tok, api_base=base
        )
        assert res_b["ok"] is True
        assert res_b["used_release_zip"] is False
        st_b = OfficeMemoryStore(db_path=ws_new_b / ".memory" / "office_brain.db", office_root=ws_new_b, enable_neural=False)
        codes_b = {r["order_code"] for r in st_b.conn.execute("SELECT order_code FROM orders_ledger").fetchall()}
        assert {"DH0300", "DH1600"}.issubset(codes_b)
        titles_b = {r["title"] for r in st_b.conn.execute("SELECT title FROM memories").fetchall()}
        assert {"Chính sách 03h", "Ưu đãi 16h"}.issubset(titles_b)
        st_b.close()
    finally:
        srv.shutdown()


def test_fastapi_backup_github_endpoints_and_cli_restore_roundtrip(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from fastapi.testclient import TestClient
    from ai_office import cli
    from ai_office.webapp.server import create_app

    monkeypatch.setenv("AI_OFFICE_HOME", str(tmp_path / "ai-home"))
    state = _MockGitHubState(token_exp_header="2026-12-10 00:00:00 UTC")
    srv = _start_mock_github_server(state)
    base = f"http://127.0.0.1:{srv.server_port}"
    monkeypatch.setenv("AI_OFFICE_GITHUB_API_BASE", base)
    monkeypatch.setenv("AI_OFFICE_GITHUB_UPLOADS_BASE", base)

    ws = tmp_path / "cty-web"
    (ws / "wiki").mkdir(parents=True)
    (ws / "company.json").write_text(
        json.dumps({"slug": "cty-web", "display_name": "Cty Web", "industry_template": "dich-vu"}),
        encoding="utf-8",
    )
    (ws / "wiki" / "ho-so-doanh-nghiep.md").write_text(
        "# Hồ sơ doanh nghiệp\n\n- Thương hiệu: Cty Web\n", encoding="utf-8"
    )

    tok = "github_pat_11ABCDEFG0123456789abcdef_XYZ0123456789abcdefghij"
    try:
        app = create_app(office_root=ws, enable_neural=False, seed_if_empty=False)
        client = TestClient(app)

        # 1. Test connection endpoint before saving
        t_res = client.post(
            "/api/v4/backup/github/test",
            json={"github_repo": "https://github.com/khach/kho-cty", "github_token": tok},
        )
        assert t_res.status_code == 200
        assert t_res.json()["ok"] is True
        assert t_res.json()["repo"] == "khach/kho-cty"

        # 2. Save GitHub backup config via /api/v4/backup/config
        cfg_res = client.post(
            "/api/v4/backup/config",
            json={
                "github_repo": "https://github.com/khach/kho-cty",
                "github_token": tok,
                "github_branch": "main",
            },
        )
        assert cfg_res.status_code == 200
        assert cfg_res.json()["github_configured"] is True

        # 3. Trigger snapshot + GitHub sync via /api/v4/backup/create
        cr_res = client.post("/api/v4/backup/create", json={"sync_now": True})
        assert cr_res.status_code == 200
        cr_body = cr_res.json()
        assert cr_body["ok"] is True
        assert cr_body["github_sync"]["ok"] is True
        assert cr_body["github_sync"]["release_synced"] is True

        # 4. Verify /api/v4/backup/status exposes github block
        st_res = client.get("/api/v4/backup/status")
        assert st_res.status_code == 200
        gh_block = st_res.json()["github"]
        assert gh_block["configured"] is True
        assert gh_block["repo"] == "khach/kho-cty"
        assert gh_block["last_status"] == "synced"

        # 5. CLI `backup-sync` + CLI `restore-github` roundtrip onto fresh VPS directory
        rc_sync = cli.main(["--workspace", str(ws), "backup-sync"])
        assert rc_sync == 0

        ws_restored = tmp_path / "cty-web-vps2"
        rc_restore = cli.main(
            [
                "--workspace",
                str(ws_restored),
                "restore-github",
                "--repo",
                "khach/kho-cty",
                "--token",
                tok,
            ]
        )
        assert rc_restore == 0
        assert (ws_restored / "wiki" / "ho-so-doanh-nghiep.md").is_file()
        assert (ws_restored / ".memory" / "office_brain.db").is_file()
    finally:
        srv.shutdown()


def test_p0_sepay_fail_closed_secrets_escape_clear_and_full_vps_restore_integrity(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from fastapi.testclient import TestClient
    from ai_office.github_backup import (
        restore_company_from_github,
        save_github_backup_config,
        sync_company_to_github,
    )
    from ai_office.webapp.server import create_app
    from ai_office.workspace_manager import (
        init_company_workspace,
        load_company_secrets,
        write_company_secrets,
    )

    ai_home = tmp_path / "ai-home"
    monkeypatch.setenv("AI_OFFICE_HOME", str(ai_home))
    monkeypatch.delenv("SEPAY_WEBHOOK_API_KEY", raising=False)

    # 1. Secrets escaping + clear token
    write_company_secrets("cty-p0", {"SPECIAL_VAL": 'ab"cd\\ef', "SEPAY_WEBHOOK_API_KEY": "sepay-per-co-1"})
    loaded = load_company_secrets("cty-p0")
    assert loaded["SPECIAL_VAL"] == 'ab"cd\\ef'
    save_github_backup_config("cty-p0", github_repo="khach/kho-cty", github_token="ghp_testtoken123456789012345")
    assert load_company_secrets("cty-p0")["AI_OFFICE_GITHUB_TOKEN"] == "ghp_testtoken123456789012345"
    save_github_backup_config("cty-p0", github_repo="", clear_token=True)
    assert "AI_OFFICE_GITHUB_TOKEN" not in load_company_secrets("cty-p0")

    # 2. SePay fail-closed (no dev-sepay-local-key) + per-company secret lookup
    engine_root = Path(__file__).resolve().parents[1]
    ws_src = tmp_path / "cty-p0"
    init_company_workspace(
        slug="cty-p0",
        display_name="Công Ty P0",
        workspace_path=ws_src,
        industry_template="ban-hang-online",
        engine_root=engine_root,
    )
    # Remove SEPAY_WEBHOOK_API_KEY first -> dev-sepay-local-key MUST be rejected with 401!
    write_company_secrets("cty-p0", {})
    app = create_app(office_root=ws_src, enable_neural=False, seed_if_empty=False)
    client = TestClient(app)
    forged = client.post(
        "/api/v4/sepay/webhook",
        headers={"Authorization": "Apikey dev-sepay-local-key"},
        json={"id": "TX-FORGE", "transferAmount": 500000},
    )
    assert forged.status_code == 401

    # Configure per-company SEPAY_WEBHOOK_API_KEY in secrets/cty-p0.env -> accepted dynamically!
    write_company_secrets("cty-p0", {"SEPAY_WEBHOOK_API_KEY": "sepay-cty-p0-secret"})
    authed = client.post(
        "/api/v4/sepay/webhook",
        headers={"Authorization": "Apikey sepay-cty-p0-secret"},
        json={"id": "TX-REAL", "content": "khach chuyen khoan", "transferAmount": 500000},
    )
    assert authed.status_code == 200
    app.state.store.close()

    # 3. Restore-github: CLAUDE.md + workspaces.json + .mcp.json + superseded status + non-mangled phone + learning tables + O(changed) blob fetches
    state = _MockGitHubState()
    blob_get_counter = {"count": 0}
    srv = _start_mock_github_server(state)
    orig_do_get = srv.RequestHandlerClass.do_GET

    def _counting_get(self):  # type: ignore[no-untyped-def]
        if "/git/blobs/" in self.path:
            blob_get_counter["count"] += 1
        return orig_do_get(self)

    srv.RequestHandlerClass.do_GET = _counting_get  # type: ignore[method-assign]
    base = f"http://127.0.0.1:{srv.server_port}"
    tok = "github_pat_11ABCDEFG0123456789abcdef_XYZ0123456789abcdefghij"

    try:
        store = OfficeMemoryStore(db_path=ws_src / ".memory" / "office_brain.db", office_root=ws_src, enable_neural=False)
        ensure_skill_evolution_schema(store.conn)
        ops = OfficeOperationsEngine(store)

        # Memory v1 at 03:00 with real hotline/STK & subject_key
        store.remember(
            department="sales",
            subject_key="policy:hotline",
            title="Hotline CSKH cũ",
            content="Gọi tổng đài 0912345678 hoặc STK 19034567890123",
            confidence_tier="VERIFIED",
        )
        store.conn.execute(
            """
            INSERT INTO coaching_lessons (department, rule_summary, wrong_pattern, right_pattern, diff_excerpt, created_at)
            VALUES ('sales', 'Báo giá kèm VAT', 'Giá 100k', 'Giá 100k (đã gồm VAT)', '', '2026-12-04T03:00:00+00:00')
            """
        )
        store.conn.commit()
        save_github_backup_config("cty-p0", github_repo="khach/kho-cty", github_token=tok)

        # 03:00 sync with Release .zip
        sync_company_to_github(store, ops, include_release_zip=True, api_base=base, uploads_base=base)

        # 16:00 daytime supersede of policy:hotline (tree-only sync!)
        store.remember(
            department="sales",
            subject_key="policy:hotline",
            title="Hotline CSKH mới 16h",
            content="Gọi ngay 0988777666",
            confidence_tier="VERIFIED",
        )
        sync_company_to_github(store, ops, include_release_zip=False, api_base=base, uploads_base=base)
        store.close()

        # Simulate brand-new VPS2 with empty AI_OFFICE_HOME!
        ai_home_vps2 = tmp_path / "ai-home-vps2"
        monkeypatch.setenv("AI_OFFICE_HOME", str(ai_home_vps2))
        ws_vps2 = tmp_path / "vps2-cty-p0"
        blob_get_counter["count"] = 0

        res_vps2 = restore_company_from_github(
            ws_vps2, github_repo="khach/kho-cty", github_token=tok, api_base=base
        )
        assert res_vps2["ok"] is True
        # O(changed) blob download: unchanged wiki/skills/agents from Release .zip must NOT be re-downloaded (< 10 blobs fetched instead of 100+!)
        assert blob_get_counter["count"] < 12

        # Registered in workspaces.json as active_company + CLAUDE.md + .mcp.json + .claude/settings.json present
        reg_vps2 = json.loads((ai_home_vps2 / "workspaces.json").read_text(encoding="utf-8"))
        assert reg_vps2["active_company"] == "cty-p0"
        assert (ws_vps2 / "CLAUDE.md").is_file()
        assert (ws_vps2 / ".mcp.json").is_file()
        assert (ws_vps2 / ".claude" / "settings.json").is_file()

        # Verify superseded memory is NOT active AND real digits were NOT overwritten with <SDT>!
        st_vps2 = OfficeMemoryStore(db_path=ws_vps2 / ".memory" / "office_brain.db", office_root=ws_vps2, enable_neural=False)
        active_hotlines = st_vps2.conn.execute(
            "SELECT title, content, status, valid_until FROM memories WHERE subject_key = 'policy:hotline' AND (valid_until IS NULL OR valid_until = '')"
        ).fetchall()
        assert len(active_hotlines) == 1
        assert active_hotlines[0]["title"] == "Hotline CSKH mới 16h"
        assert "0988777666" in active_hotlines[0]["content"]
        assert "<SDT>" not in active_hotlines[0]["content"]
        st_vps2.close()

        # Also verify learning tables (`coaching_lessons`) restore even when Release .zip is missing!
        state.assets.clear()
        ws_vps3 = tmp_path / "vps3-no-zip"
        restore_company_from_github(ws_vps3, github_repo="khach/kho-cty", github_token=tok, api_base=base)
        st_vps3 = OfficeMemoryStore(db_path=ws_vps3 / ".memory" / "office_brain.db", office_root=ws_vps3, enable_neural=False)
        lessons_cnt = st_vps3.conn.execute("SELECT COUNT(*) FROM coaching_lessons").fetchone()[0]
        assert lessons_cnt == 1
        st_vps3.close()
    finally:
        srv.shutdown()
