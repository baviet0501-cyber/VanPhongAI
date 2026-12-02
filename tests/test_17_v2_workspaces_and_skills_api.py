# python 3.12 / tests/test_17_v2_workspaces_and_skills_api.py / pytest
from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient
import pytest

from ai_office.webapp.server import create_app
from ai_office.workspace_manager import init_company_workspace


def _make_mini_engine_root(base: Path) -> Path:
    eng = base / "engine"
    (eng / "templates" / "wiki").mkdir(parents=True, exist_ok=True)
    (eng / "templates" / "LUAT-CHUNG.md").write_text("# Luật chung\n", encoding="utf-8")
    skill_a = eng / "templates" / ".claude" / "skills" / "bai-dang-mang-xa-hoi"
    skill_a.mkdir(parents=True, exist_ok=True)
    (skill_a / "SKILL.md").write_text(
        "---\nname: bai-dang-mang-xa-hoi\ndescription: Viết bài đăng mạng xã hội chống văn mẫu\n---\n# Nội dung gốc\n",
        encoding="utf-8",
    )
    return eng


def test_v4_workspaces_list_and_hot_switch_updates_live_app_state(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("AI_OFFICE_HOME", str(tmp_path / "registry"))
    monkeypatch.setenv("AI_OFFICE_DISABLE_HTTP_PUSH", "1")
    eng = _make_mini_engine_root(tmp_path)

    ws_a = tmp_path / "workspaces" / "tra-viet"
    ws_b = tmp_path / "workspaces" / "my-pham-xanh"
    init_company_workspace(
        slug="tra-viet",
        display_name="Công Ty Trà Việt",
        workspace_path=ws_a,
        industry_template="an-uong",
        engine_root=eng,
        enabled_modules=["sale-cskh"],
    )
    init_company_workspace(
        slug="my-pham-xanh",
        display_name="Mỹ Phẩm Xanh Lab",
        workspace_path=ws_b,
        industry_template="my-pham",
        engine_root=eng,
        enabled_modules=["facebook-ads", "tiktok-ads"],
    )

    app = create_app(office_root=ws_a, enable_neural=False, roster_preset="modular_v5")
    with TestClient(app) as client:
        list_res = client.get("/api/v4/workspaces")
        assert list_res.status_code == 200
        payload = list_res.json()
        assert payload["ok"] is True
        assert payload["current"]["company_slug"] == "tra-viet"
        assert payload["current"]["display_name"] == "Công Ty Trà Việt"
        slugs = {item["slug"] for item in payload["workspaces"]}
        assert {"tra-viet", "my-pham-xanh"}.issubset(slugs)

        # Record a unique memory in tra-viet so we prove hot-switch isolates SQLite brains
        rem = client.post(
            "/api/memory/remember",
            json={
                "title": "Đặc sản Ô Long Cầu Đất",
                "content": "Giá niêm yết hộp quà Tết 890.000đ",
                "department": "sales",
            },
        )
        assert rem.status_code == 200

        # Hot-switch to my-pham-xanh
        sw = client.post("/api/v4/workspaces/switch", json={"slug": "my-pham-xanh"})
        assert sw.status_code == 200
        sw_body = sw.json()
        assert sw_body["ok"] is True
        assert sw_body["active_company"] == "my-pham-xanh"
        assert sw_body["current"]["display_name"] == "Mỹ Phẩm Xanh Lab"

        # Backup status and roster now reflect my-pham-xanh immediately
        b_status = client.get("/api/v4/backup/status").json()
        assert b_status["company_slug"] == "my-pham-xanh"

        recall_in_b = client.post(
            "/api/memory/recall",
            json={"query": "Ô Long Cầu Đất"},
        ).json()
        assert all("Ô Long Cầu Đất" not in r["title"] for r in recall_in_b.get("results", []))

        # Unknown slug returns 404
        missing = client.post("/api/v4/workspaces/switch", json={"slug": "khong-ton-tai"})
        assert missing.status_code == 404


def test_v4_skills_catalog_parses_frontmatter_and_customized_flag(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("AI_OFFICE_HOME", str(tmp_path / "registry"))
    monkeypatch.setenv("AI_OFFICE_DISABLE_HTTP_PUSH", "1")
    ws = tmp_path / "ws-skills"

    # Baseline skill (unchanged) + customized skill (modified vs khuon-goc)
    s1 = ws / ".claude" / "skills" / "bai-dang-mang-xa-hoi" / "SKILL.md"
    b1 = ws / "luu-tru" / "khuon-goc" / ".claude" / "skills" / "bai-dang-mang-xa-hoi" / "SKILL.md"
    s1.parent.mkdir(parents=True, exist_ok=True)
    b1.parent.mkdir(parents=True, exist_ok=True)
    base_text = "---\nname: bai-dang-mang-xa-hoi\ndescription: Viết bài đăng chuẩn thương hiệu\n---\n# Gốc\n"
    s1.write_text(base_text, encoding="utf-8")
    b1.write_text(base_text, encoding="utf-8")

    s2 = ws / ".claude" / "skills" / "kich-ban-tu-van-chot-don" / "SKILL.md"
    b2 = ws / "luu-tru" / "khuon-goc" / ".claude" / "skills" / "kich-ban-tu-van-chot-don" / "SKILL.md"
    s2.parent.mkdir(parents=True, exist_ok=True)
    b2.parent.mkdir(parents=True, exist_ok=True)
    b2.write_text(
        "---\nname: kich-ban-tu-van-chot-don\ndescription: Kịch bản tư vấn chốt đơn gốc\n---\n# Bản gốc\n",
        encoding="utf-8",
    )
    s2.write_text(
        "---\nname: kich-ban-tu-van-chot-don\ndescription: Kịch bản tư vấn chốt đơn riêng cho Trà Việt\n---\n# Đã tinh chỉnh cho doanh nghiệp\n",
        encoding="utf-8",
    )

    app = create_app(office_root=ws, enable_neural=False, roster_preset="modular_v5")
    with TestClient(app) as client:
        res = client.get("/api/v4/skills")
        assert res.status_code == 200
        body = res.json()
        assert body["ok"] is True
        by_slug = {item["slug"]: item for item in body["skills"]}
        assert "bai-dang-mang-xa-hoi" in by_slug
        assert by_slug["bai-dang-mang-xa-hoi"]["customized"] is False
        assert "Viết bài đăng chuẩn thương hiệu" in by_slug["bai-dang-mang-xa-hoi"]["description"]

        assert "kich-ban-tu-van-chot-don" in by_slug
        assert by_slug["kich-ban-tu-van-chot-don"]["customized"] is True
        assert "riêng cho Trà Việt" in by_slug["kich-ban-tu-van-chot-don"]["description"]


def test_v4_kanban_move_task_status_persists_across_all_5_columns(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("AI_OFFICE_HOME", str(tmp_path / "registry"))
    monkeypatch.setenv("AI_OFFICE_DISABLE_HTTP_PUSH", "1")
    ws = tmp_path / "ws-kanban"
    ws.mkdir(parents=True, exist_ok=True)

    app = create_app(office_root=ws, enable_neural=False, roster_preset="modular_v5")
    with TestClient(app) as client:
        goal_res = client.post(
            "/api/v4/goals/submit",
            json={
                "muc_tieu": "Ra mắt hộp quà trà Tết doanh nghiệp",
                "han": "3 ngày",
                "ngan_sach_vnd": 1_000_000,
                "rang_buoc": "Đúng sự thật bảng giá Wiki",
                "xong_khi": "Đạt >= 8/10 điểm chấm chéo",
                "can_toi_duyet": "Bài chốt cuối",
            },
        )
        assert goal_res.status_code == 200
        tasks = goal_res.json()["tasks_created"]
        assert len(tasks) >= 2
        t_code = tasks[0]["task_code"]

        for col_id, expected_db_status in [
            ("in_progress", "in_progress"),
            ("peer_reviewed", "review"),
            ("awaiting_approval", "awaiting_ceo"),
            ("done", "done"),
            ("pending", "not_started"),
        ]:
            mv = client.post(
                f"/api/v4/tasks/{t_code}/move-status",
                json={"target_column": col_id},
            )
            assert mv.status_code == 200, mv.text
            mv_body = mv.json()
            assert mv_body["ok"] is True
            assert mv_body["status"] == expected_db_status

            state_tasks = {t["task_code"]: t for t in client.get("/api/v4/state").json()["tasks"]}
            assert state_tasks[t_code]["status"] == expected_db_status

