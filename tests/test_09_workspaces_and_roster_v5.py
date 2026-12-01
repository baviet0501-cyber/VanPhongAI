"""Test Suite 09: Per-Company Workspace Isolation, Secrets Manager & Windows Launchers (v5.0)."""

from __future__ import annotations

import json
import os
import shutil
import sqlite3
import subprocess
import unicodedata
from pathlib import Path

import pytest

from ai_office.memory_store import OfficeMemoryStore
from ai_office.office_ops import NINE_ELITE_STAFF, OfficeOperationsEngine
from ai_office.roster_catalog import (
    SIXTEEN_CANONICAL_ROLES,
    allocate_custom_visual_profile,
    resolve_canonical_slug,
)
from ai_office.workspace_manager import (
    _checkpoint_workspace_wal,
    get_company_secret_env_path,
    get_runtime_secret_env_path,
    init_company_workspace,
    list_registered_companies,
    load_company_secrets,
    pause_active_company,
    resolve_registry_dir,
    switch_active_company,
)

REPO_ROOT = Path(__file__).resolve().parents[1]


def test_switch_company_isolates_secrets_and_checkpoints_wal(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    if os.name == "nt":
        monkeypatch.delenv("AI_OFFICE_HOME", raising=False)
        monkeypatch.setenv("LOCALAPPDATA", str(tmp_path / "localappdata"))
        assert resolve_registry_dir() == tmp_path / "localappdata" / "ai-office"

    home_dir = tmp_path / "ai-office-home"
    monkeypatch.setenv("AI_OFFICE_HOME", str(home_dir))
    assert resolve_registry_dir() == home_dir

    with pytest.raises(KeyError):
        switch_active_company("khong-ton-tai")

    ws_a = init_company_workspace(
        slug="cong-ty-a",
        display_name="Công Ty A",
        workspace_path=tmp_path / "ws-a",
        industry_template="an-uong",
        engine_root=REPO_ROOT,
    )
    ws_b = init_company_workspace(
        slug="cong-ty-b",
        display_name="Công Ty B",
        workspace_path=tmp_path / "ws-b",
        industry_template="ban-hang-online",
        engine_root=REPO_ROOT,
    )

    sec_a = get_company_secret_env_path("cong-ty-a")
    sec_b = get_company_secret_env_path("cong-ty-b")
    assert sec_a == home_dir / "secrets" / "cong-ty-a.env"
    assert sec_b == home_dir / "secrets" / "cong-ty-b.env"
    assert get_runtime_secret_env_path() == home_dir / "secrets" / "_runtime.env"

    sec_a.write_text("# Company A secrets\n\nSEPAY_WEBHOOK_API_KEY=key-a\n", encoding="utf-8")
    sec_b.write_text("# Company B secrets\nSEPAY_WEBHOOK_API_KEY=key-b\n", encoding="utf-8")

    # Secrets must stay strictly outside each workspace
    assert not (Path(ws_a["workspace_path"]) / ".env").exists()
    assert not (Path(ws_b["workspace_path"]) / ".env").exists()

    # Write a memory into Company A so its SQLite DB + WAL exists before switch
    store_a = OfficeMemoryStore(
        office_root=Path(ws_a["workspace_path"]),
        enable_neural=False,
        sync_wiki=False,
    )
    store_a.remember(
        title="Bảng giá Công ty A",
        content="Phở đặc biệt Công ty A giá 95.000đ",
        department="global",
        subject_key="gia-pho-a",
    )
    store_a.close()

    res = switch_active_company("cong-ty-b")
    assert res["ok"] is True
    assert res["active_company"] == "cong-ty-b"
    assert res["previous_company"] == "cong-ty-a"
    assert res["wal_checkpointed"] is True
    assert res["secret_env_path"] == str(sec_b)

    secrets_b = load_company_secrets("cong-ty-b")
    assert secrets_b == {"SEPAY_WEBHOOK_API_KEY": "key-b"}

    reg = list_registered_companies()
    assert reg["active_company"] == "cong-ty-b"
    assert reg["companies"]["cong-ty-a"]["status"] == "paused"
    assert reg["companies"]["cong-ty-b"]["status"] == "active"

    # Company B DB must not contain Company A memories
    store_b = OfficeMemoryStore(
        office_root=Path(ws_b["workspace_path"]),
        enable_neural=False,
        sync_wiki=False,
    )
    assert store_b.recall(query="95.000")["results"] == []
    store_b.close()


def test_workspace_path_with_vietnamese_diacritics_and_spaces(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("AI_OFFICE_HOME", str(tmp_path / "home"))
    ws_dir = tmp_path / "Công Ty AI" / "Phở Hà Nội"

    init_company_workspace(
        slug="pho-ha-noi",
        display_name="Phở Hà Nội",
        workspace_path=ws_dir,
        industry_template="an-uong",
        engine_root=REPO_ROOT,
        enabled_modules=["san-pham-dao-tao"],
    )

    for rel in (
        "wiki",
        "ops",
        "tasks",
        "thanh-pham",
        "campaigns",
        "dau-vao",
        "ban-giao",
        "quyet-dinh",
        "de-xuat",
        "nhat-ky",
        "luu-tru/khuon-goc",
        ".claude/agents",
        ".claude/skills",
        ".claude/state",
    ):
        assert (ws_dir / rel).is_dir(), f"Missing workspace directory: {rel}"

    company_cfg = json.loads((ws_dir / "company.json").read_text(encoding="utf-8"))
    assert company_cfg["slug"] == "pho-ha-noi"
    assert company_cfg["display_name"] == "Phở Hà Nội"
    assert company_cfg["schema_version"] == "5.0.0"
    assert company_cfg["roster_preset"] == "modular_v5"
    assert company_cfg["enabled_modules"] == ["san-pham-dao-tao"]

    mcp_cfg = json.loads((ws_dir / ".mcp.json").read_text(encoding="utf-8"))
    mcp_srv = mcp_cfg["mcpServers"]["ai-office-memory"]
    assert mcp_srv["env"]["AI_OFFICE_ROOT"] == str(ws_dir.resolve())
    assert "python3" not in mcp_srv["command"].lower()
    if os.name == "nt":
        assert mcp_srv["command"].endswith("ai-office-python.cmd")
    else:
        assert mcp_srv["command"].endswith("ai-office-python.sh")
    assert mcp_srv["args"][0].endswith("office_memory_mcp.py")

    settings_txt = (ws_dir / ".claude" / "settings.json").read_text(encoding="utf-8")
    assert "python3" not in settings_txt.lower()
    settings_cfg = json.loads(settings_txt)
    assert "PreToolUse" in settings_cfg["hooks"]
    assert "SessionStart" in settings_cfg["hooks"]
    assert "office_hook.py" in settings_cfg["hooks"]["SessionStart"][0]["hooks"][0]["command"]
    assert any("CLAUDE.md" in rule for rule in settings_cfg["permissions"]["ask"])
    assert any(".claude/hooks" in rule for rule in settings_cfg["permissions"]["ask"])
    assert any("rm -rf" in rule for rule in settings_cfg["permissions"]["deny"])

    so_phien = (ws_dir / "ops" / "so-phien.md").read_text(encoding="utf-8")
    assert so_phien == unicodedata.normalize("NFC", so_phien)
    expected_header = f"Thương hiệu: Phở Hà Nội · Thư mục: {ws_dir.resolve()}"
    assert expected_header in so_phien
    assert "Địa chỉ nhắn" in so_phien
    assert "local_" in so_phien

    rules_txt = (ws_dir / "CURRENT_RULES.md").read_text(encoding="utf-8")
    assert rules_txt == unicodedata.normalize("NFC", rules_txt)


def test_pause_active_company_clears_active_slot(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("AI_OFFICE_HOME", str(tmp_path / "home"))
    ws = init_company_workspace(
        slug="quan-cafe",
        display_name="Quán Cà Phê",
        workspace_path=tmp_path / "ws-cafe",
        industry_template="an-uong",
        engine_root=REPO_ROOT,
    )
    store = OfficeMemoryStore(
        office_root=Path(ws["workspace_path"]),
        enable_neural=False,
        sync_wiki=False,
    )
    store.remember(title="Menu", content="Cà phê sữa đá 35.000đ", department="global")
    store.close()

    paused = pause_active_company()
    assert paused["ok"] is True
    assert paused["active_company"] is None
    assert paused["previous_company"] == "quan-cafe"
    assert paused["wal_checkpointed"] is True

    reg = list_registered_companies()
    assert reg["active_company"] is None
    assert reg["companies"]["quan-cafe"]["status"] == "paused"


def test_windows_cmd_launcher_runs_ai_office_help() -> None:
    if os.name != "nt":
        pytest.skip("Windows .cmd launcher test only runs on Windows")

    help_proc = subprocess.run(
        [str(REPO_ROOT / "bin" / "ai-office.cmd"), "--help"],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert help_proc.returncode == 0, help_proc.stderr or help_proc.stdout
    assert "ai-office" in help_proc.stdout.lower()

    py_proc = subprocess.run(
        [str(REPO_ROOT / "bin" / "ai-office-python.cmd"), "--version"],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert py_proc.returncode == 0, py_proc.stderr or py_proc.stdout
    assert "python" in (py_proc.stdout + py_proc.stderr).lower()


def test_windows_ps1_launcher_runs_help_without_leaking_env() -> None:
    if os.name != "nt":
        pytest.skip("Windows .ps1 launcher test only runs on Windows")

    ps_exe = shutil.which("powershell") or shutil.which("pwsh")
    if not ps_exe:
        pytest.skip("PowerShell executable not available")

    ps1_path = str(REPO_ROOT / "bin" / "ai-office.ps1").replace("'", "''")
    probe_script = (
        f"& '{ps1_path}' --help | Out-Null; "
        "$rc1 = $LASTEXITCODE; "
        "$unsetAfter = @("
        "(Test-Path Env:AI_OFFICE_ROOT), "
        "(Test-Path Env:PYTHONPATH), "
        "(Test-Path Env:PYTHONUTF8)"
        "); "
        "$env:AI_OFFICE_ROOT = 'C:\\orig-ai-root'; "
        "$env:PYTHONPATH = 'C:\\orig-pythonpath'; "
        "$env:PYTHONUTF8 = '1'; "
        f"& '{ps1_path}' --help | Out-Null; "
        "$rc2 = $LASTEXITCODE; "
        "$restored = @($env:AI_OFFICE_ROOT, $env:PYTHONPATH, $env:PYTHONUTF8); "
        "@{ rc1 = $rc1; unsetAfter = $unsetAfter; rc2 = $rc2; restored = $restored } "
        "| ConvertTo-Json -Compress"
    )

    clean_env = os.environ.copy()
    for var in ("AI_OFFICE_ROOT", "PYTHONPATH", "PYTHONUTF8"):
        clean_env.pop(var, None)

    proc = subprocess.run(
        [ps_exe, "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", probe_script],
        cwd=str(REPO_ROOT),
        env=clean_env,
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stderr or proc.stdout
    payload = json.loads(proc.stdout.strip().splitlines()[-1])
    assert payload["rc1"] == 0
    assert payload["unsetAfter"] == [False, False, False]
    assert payload["rc2"] == 0
    assert payload["restored"] == ["C:\\orig-ai-root", "C:\\orig-pythonpath", "1"]


def test_load_company_secrets_handles_utf8_bom(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("AI_OFFICE_HOME", str(tmp_path / "home"))
    secret_path = get_company_secret_env_path("cong-ty-bom")
    bom_content = "# comment\nSEPAY_WEBHOOK_API_KEY=bom-ok\n"
    secret_path.write_text(bom_content, encoding="utf-8-sig")

    secrets = load_company_secrets("cong-ty-bom")
    assert secrets == {"SEPAY_WEBHOOK_API_KEY": "bom-ok"}
    assert all(not k.startswith("\ufeff") for k in secrets)

    # Also verify BOM directly preceding the first key (no leading comment line)
    secret_path.write_text("DIRECT_KEY=direct-val\n", encoding="utf-8-sig")
    assert load_company_secrets("cong-ty-bom") == {"DIRECT_KEY": "direct-val"}


def test_checkpoint_wal_raises_when_busy_and_false_when_missing(
    tmp_path: Path,
) -> None:
    missing_ws = tmp_path / "ws-missing"
    assert _checkpoint_workspace_wal(missing_ws) is False

    busy_ws = tmp_path / "ws-busy"
    db_path = busy_ws / ".memory" / "office_brain.db"
    db_path.parent.mkdir(parents=True, exist_ok=True)

    writer = sqlite3.connect(str(db_path))
    try:
        writer.execute("PRAGMA journal_mode=WAL;")
        writer.execute("CREATE TABLE items (id INTEGER PRIMARY KEY, name TEXT);")
        writer.commit()
        writer.execute("BEGIN IMMEDIATE;")
        writer.execute("INSERT INTO items (name) VALUES ('uncommitted');")

        with pytest.raises(RuntimeError, match="SQLite WAL checkpoint busy"):
            _checkpoint_workspace_wal(busy_ws, timeout=0.05)
    finally:
        writer.rollback()
        writer.close()

    assert _checkpoint_workspace_wal(busy_ws) is True


def test_modular_v5_starts_with_6_core_roles_and_enables_module_role(tmp_path: Path) -> None:
    store = OfficeMemoryStore(office_root=tmp_path, enable_neural=False, sync_wiki=False)
    try:
        ops = OfficeOperationsEngine(store, roster_preset="modular_v5")
        assert ops.roster_preset == "modular_v5"

        active = ops.get_roster(active_only=True)
        assert [r["slug"] for r in active] == [
            "ceo",
            "leader",
            "nghien-cuu",
            "content",
            "media",
            "social",
        ]
        all_roles = ops.get_roster(active_only=False)
        assert len(all_roles) == 16
        assert all(isinstance(r["active"], bool) for r in all_roles)
        assert all(isinstance(r["is_department_head"], bool) for r in all_roles)
        assert all(isinstance(r["visual_profile"], dict) for r in all_roles)
        assert all(isinstance(r["allowed_tools"], list) for r in all_roles)
        assert all(isinstance(r["default_skills"], list) for r in all_roles)

        enabled = ops.enable_role("web-seo")
        assert enabled["slug"] == "web-seo"
        assert enabled["active"] is True
        assert enabled["visual_profile"]["seat_uid"] == "seat-module-15"
        assert len(ops.get_roster(active_only=True)) == 7

        t_row = store.conn.execute(
            "SELECT trust_level FROM trust_ladder WHERE agent_slug = ?",
            ("web-seo",),
        ).fetchone()
        assert t_row is not None and int(t_row["trust_level"]) == 1

        bots_md_path = tmp_path / "ops" / "bots.md"
        assert bots_md_path.exists()
        bots_md = bots_md_path.read_text(encoding="utf-8")
        assert bots_md == unicodedata.normalize("NFC", bots_md)
        assert "BẬT" in bots_md and "TẮT" in bots_md
        web_seo_line = next(line for line in bots_md.splitlines() if "`web-seo`" in line)
        assert "BẬT" in web_seo_line

        with pytest.raises(ValueError):
            ops.disable_role("ceo")

        with pytest.raises(ValueError):
            ops.disable_role("khong-ton-tai")

        disabled = ops.disable_role("web-seo")
        assert disabled["active"] is False
        assert len(ops.get_roster(active_only=True)) == 6

        bots_md_after = bots_md_path.read_text(encoding="utf-8")
        assert bots_md_after == unicodedata.normalize("NFC", bots_md_after)
        web_seo_line_after = next(line for line in bots_md_after.splitlines() if "`web-seo`" in line)
        assert "TẮT" in web_seo_line_after
    finally:
        store.close()


def test_legacy_9_elite_preset_preserves_exact_9_staff(tmp_path: Path) -> None:
    expected_legacy_slugs = [s["slug"] for s in NINE_ELITE_STAFF]

    store_default = OfficeMemoryStore(
        office_root=tmp_path / "default-no-company-json", enable_neural=False, sync_wiki=False
    )
    try:
        ops_default = OfficeOperationsEngine(store_default)
        assert ops_default.roster_preset == "legacy_9_elite"
        roster_default = ops_default.get_roster(active_only=True)
        assert [r["slug"] for r in roster_default] == expected_legacy_slugs
        assert [r["visual_profile"]["seat_uid"] for r in roster_default] == [
            f"seat-staff-0{i}" for i in range(1, 10)
        ]
        assert {r["visual_profile"]["avatar_2d_id"] for r in roster_default} == set(range(9))
    finally:
        store_default.close()

    store_explicit = OfficeMemoryStore(
        office_root=tmp_path / "explicit-legacy", enable_neural=False, sync_wiki=False
    )
    try:
        ops_explicit = OfficeOperationsEngine(store_explicit, roster_preset="legacy_9_elite")
        assert ops_explicit.roster_preset == "legacy_9_elite"
        assert [r["slug"] for r in ops_explicit.get_roster(active_only=True)] == expected_legacy_slugs
    finally:
        store_explicit.close()

    assert resolve_canonical_slug("chief-of-staff") == "ceo"
    assert resolve_canonical_slug("market-researcher") == "nghien-cuu"
    assert resolve_canonical_slug("content-studio-writer") == "content"
    assert resolve_canonical_slug("creative-media-producer") == "media"
    assert resolve_canonical_slug("ads-growth-optimizer") == "facebook-ads"
    assert resolve_canonical_slug("offer-sales-copywriter") == "san-pham-dao-tao"
    assert resolve_canonical_slug("sales-cskh-specialist") == "sale-cskh"
    assert resolve_canonical_slug("finance-roi-auditor") == "so-lieu"
    assert resolve_canonical_slug("tech-payment-guardian") == "tech"
    assert resolve_canonical_slug("ceo") == "ceo"


def test_sixteen_canonical_roles_have_unique_visual_profiles_and_custom_17_allocates_cleanly(
    tmp_path: Path,
) -> None:
    assert len(SIXTEEN_CANONICAL_ROLES) == 16

    required_vp_keys = {
        "avatar_2d_id",
        "glb_file",
        "outfit_tint_hex",
        "accessory_preset",
        "accent_color",
        "seat_uid",
    }
    visual_tuples: set[tuple[str, int | None, str]] = set()
    avatar_ids: set[int] = set()
    seat_uids: set[str] = set()
    bash_roles: set[str] = set()
    web_roles: set[str] = set()

    for role in SIXTEEN_CANONICAL_ROLES:
        vp = role["visual_profile"]
        assert set(vp.keys()) == required_vp_keys
        assert isinstance(vp["accent_color"], str) and vp["accent_color"].startswith("#")
        visual_tuples.add((vp["glb_file"], vp["outfit_tint_hex"], vp["accessory_preset"]))
        avatar_ids.add(vp["avatar_2d_id"])
        seat_uids.add(vp["seat_uid"])
        tools = set(role["allowed_tools"])
        if "Bash" in tools:
            bash_roles.add(role["slug"])
        if tools.intersection({"WebSearch", "WebFetch"}):
            web_roles.add(role["slug"])
        assert len(role["default_skills"]) >= 3

    assert len(visual_tuples) == 16
    assert avatar_ids == set(range(16))
    assert len(seat_uids) == 16
    assert bash_roles == {"san-xuat"}
    assert web_roles == {"nghien-cuu", "seeding", "tech", "web-seo"}

    all_canonical_vps = [r["visual_profile"] for r in SIXTEEN_CANONICAL_ROLES]
    vp17_a = allocate_custom_visual_profile("livestream-host", "Kinh doanh", all_canonical_vps)
    vp17_b = allocate_custom_visual_profile("livestream-host", "Kinh doanh", all_canonical_vps)
    assert vp17_a == vp17_b
    assert set(vp17_a.keys()) == required_vp_keys
    assert vp17_a["avatar_2d_id"] >= 16
    assert isinstance(vp17_a["outfit_tint_hex"], int)
    assert vp17_a["accessory_preset"] == "custom-role"
    assert vp17_a["seat_uid"] not in seat_uids
    assert vp17_a["seat_uid"].startswith("seat-overflow-")

    core_only_vps = [r["visual_profile"] for r in SIXTEEN_CANONICAL_ROLES if r["tier"] == "core"]
    vp_partial = allocate_custom_visual_profile("livestream-host", "Kinh doanh", core_only_vps)
    assert vp_partial["seat_uid"].startswith("seat-module-")
    assert vp_partial["seat_uid"] not in {vp["seat_uid"] for vp in core_only_vps}

    store = OfficeMemoryStore(office_root=tmp_path, enable_neural=False, sync_wiki=False)
    try:
        ops = OfficeOperationsEngine(store, roster_preset="modular_v5")
        custom = ops.enable_role(
            "livestream-host",
            department_name="Kinh doanh",
            display_name="17. MC Livestream",
            model="sonnet",
            custom_skills=["kich-ban-livestream", "chot-don-truc-tiep"],
        )
        assert custom["slug"] == "livestream-host"
        assert custom["active"] is True
        assert custom["tier"] == "module"
        assert custom["department_name"] == "Kinh doanh"
        assert custom["default_skills"] == ["kich-ban-livestream", "chot-don-truc-tiep"]
        assert custom["visual_profile"]["avatar_2d_id"] >= 16
        assert custom["visual_profile"]["accessory_preset"] == "custom-role"
        assert custom["visual_profile"]["seat_uid"] not in seat_uids

        # Enabling a canonical module afterwards still yields zero collisions across all 17 roles
        ops.enable_role("web-seo")
        full_roster = ops.get_roster(active_only=False)
        assert len(full_roster) == 17
        all_seats = [r["visual_profile"]["seat_uid"] for r in full_roster]
        all_avatars = [r["visual_profile"]["avatar_2d_id"] for r in full_roster]
        assert len(set(all_seats)) == 17
        assert len(set(all_avatars)) == 17

        t_row = store.conn.execute(
            "SELECT trust_level FROM trust_ladder WHERE agent_slug = ?",
            ("livestream-host",),
        ).fetchone()
        assert t_row is not None and int(t_row["trust_level"]) == 1
    finally:
        store.close()


def test_office_ops_reads_company_json_preset_and_enabled_modules_idempotently(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("AI_OFFICE_HOME", str(tmp_path / "home"))
    ws_dir = tmp_path / "ws-studio-v5"
    init_company_workspace(
        slug="studio-v5",
        display_name="Studio V5",
        workspace_path=ws_dir,
        industry_template="ban-hang-online",
        engine_root=REPO_ROOT,
        roster_preset="modular_v5",
        enabled_modules=["san-pham-dao-tao", "web-seo"],
    )

    store1 = OfficeMemoryStore(office_root=ws_dir, enable_neural=False, sync_wiki=False)
    try:
        ops1 = OfficeOperationsEngine(store1)
        assert ops1.roster_preset == "modular_v5"
        active_slugs = [r["slug"] for r in ops1.get_roster(active_only=True)]
        assert active_slugs == [
            "ceo",
            "leader",
            "nghien-cuu",
            "content",
            "media",
            "social",
            "san-pham-dao-tao",
            "web-seo",
        ]
        trust_slugs = {
            r["agent_slug"]
            for r in store1.conn.execute("SELECT agent_slug FROM trust_ladder").fetchall()
        }
        assert set(active_slugs).issubset(trust_slugs)

        ops1.disable_role("web-seo")
        assert len(ops1.get_roster(active_only=True)) == 7
    finally:
        store1.close()

    store2 = OfficeMemoryStore(office_root=ws_dir, enable_neural=False, sync_wiki=False)
    try:
        ops2 = OfficeOperationsEngine(store2)
        assert ops2.roster_preset == "modular_v5"
        assert len(ops2.get_roster(active_only=True)) == 7
        assert "web-seo" not in [r["slug"] for r in ops2.get_roster(active_only=True)]
    finally:
        store2.close()
