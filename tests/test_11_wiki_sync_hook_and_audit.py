"""Test Suite 11: 13 Canonical `wiki/*.md` Pages <-> `office_brain.db` Bidirectional Sync & Audit."""

from __future__ import annotations

import unicodedata
from pathlib import Path

import pytest

from ai_office.memory_store import OfficeMemoryStore
from ai_office.wiki_sync import (
    CANONICAL_WIKI_PAGES,
    CURRENT_RULES_SYNC_END,
    CURRENT_RULES_SYNC_START,
    approve_canonical_wiki_page,
    ingest_canonical_wiki_page,
    is_canonical_wiki_page,
    list_canonical_wiki_status,
)


def test_wiki_edit_resets_to_unapproved_and_blocks_verified_recall(tmp_path: Path) -> None:
    store = OfficeMemoryStore(office_root=tmp_path, enable_neural=False, sync_wiki=True)
    try:
        p = tmp_path / "wiki" / "san-pham.md"
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(
            "# Sản phẩm\n- Trạng thái: ĐÃ DUYỆT\n- Giá gói Pro: 2.900.000đ\n",
            encoding="utf-8",
        )

        ing = ingest_canonical_wiki_page(store, p, reset_unapproved=True)
        assert ing["ok"] is True
        assert ing["page_name"] == "san-pham.md"
        assert ing["subject_key"] == "wiki:san-pham"
        assert ing["approval_status"] == "CHƯA DUYỆT"
        assert ing["confidence_tier"] == "HYPOTHESIS"
        assert ing["owner_role"] == "san-pham-dao-tao"
        assert ing["owner_warning"] is None
        assert isinstance(ing["memory_id"], int)

        disk_after_edit = p.read_text(encoding="utf-8")
        assert "CHƯA DUYỆT" in disk_after_edit
        assert "Trạng thái: ĐÃ DUYỆT" not in disk_after_edit

        # Unapproved facts MUST NOT leak into verified_only=True recall
        unapproved_recall = store.recall(query="2.900.000", verified_only=True)
        assert unapproved_recall["count"] == 0
        assert unapproved_recall["results"] == []

        # CEO approves -> ĐÃ DUYỆT + Lịch sử duyệt + VERIFIED recall + CURRENT_RULES.md refresh
        app = approve_canonical_wiki_page(store, "san-pham.md", approver="CEO", note="Chốt bảng giá Q4")
        assert app["ok"] is True
        assert app["page_name"] == "san-pham.md"
        assert app["subject_key"] == "wiki:san-pham"
        assert app["approval_status"] == "ĐÃ DUYỆT"
        assert app["confidence_tier"] == "VERIFIED"
        assert app["current_rules_refreshed"] is True
        assert isinstance(app["memory_id"], int)

        disk_after_approve = p.read_text(encoding="utf-8")
        assert "ĐÃ DUYỆT" in disk_after_approve
        assert "## Lịch sử duyệt" in disk_after_approve
        assert "CEO: ĐÃ DUYỆT (Chốt bảng giá Q4)" in disk_after_approve

        verified_recall = store.recall(query="2.900.000", verified_only=True)
        assert verified_recall["count"] >= 1
        assert verified_recall["results"][0]["confidence_tier"] == "VERIFIED"
        assert "2.900.000đ" in verified_recall["results"][0]["content"]

        rules_text = (tmp_path / "CURRENT_RULES.md").read_text(encoding="utf-8")
        assert "2.900.000" in rules_text
        assert CURRENT_RULES_SYNC_START in rules_text
        assert CURRENT_RULES_SYNC_END in rules_text
    finally:
        store.close()


def test_sync_wiki_mirror_never_overwrites_canonical_top_level_wiki_pages(tmp_path: Path) -> None:
    store = OfficeMemoryStore(office_root=tmp_path, enable_neural=False, sync_wiki=True)
    try:
        p = tmp_path / "wiki" / "san-pham.md"
        p.parent.mkdir(parents=True, exist_ok=True)
        custom_body = (
            "# Sản phẩm chủ lực\n"
            "- Trạng thái: CHƯA DUYỆT\n"
            "- CUSTOM_CANONICAL_MARKER_9911: Gói Doanh Nghiệp 5.500.000đ\n"
        )
        p.write_text(custom_body, encoding="utf-8")

        # 1. Calling store.remember with matching subject_key in another dept must write ONLY under wiki/<dept>/
        rem = store.remember(
            title="Ghi chú nội bộ Marketing",
            content="Bản nháp giá khác 9.999.000đ không được đè lên trang gốc",
            department="marketing",
            subject_key="wiki:san-pham",
        )
        assert rem["ok"] is True
        mirror_path = Path(rem["wiki_page"])
        assert mirror_path.parent == (tmp_path / "wiki" / "marketing").resolve()
        assert mirror_path.exists()
        assert p.read_text(encoding="utf-8") == custom_body

        # 2. Direct sync_wiki_mirror calls with traversal / empty / dot departments MUST NOT touch top-level wiki/*.md
        for bad_dept in ("", ".", "..", "../wiki", "wiki"):
            guarded_path = store.sync_wiki_mirror(
                department=bad_dept,
                subject_key="wiki:san-pham",
                fallback_title="san-pham",
            )
            assert guarded_path is not None
            assert Path(guarded_path).resolve().parent == (tmp_path / "wiki" / "global").resolve()
        assert p.read_text(encoding="utf-8") == custom_body

        # 3. Ingesting the canonical page keeps custom content intact and mirrors strictly under wiki/<dept>/
        ing = ingest_canonical_wiki_page(store, p, reset_unapproved=True)
        assert ing["ok"] is True
        disk_after_ingest = p.read_text(encoding="utf-8")
        assert "CUSTOM_CANONICAL_MARKER_9911" in disk_after_ingest
        assert "9.999.000đ" not in disk_after_ingest
        assert "Sự thật đang hiệu lực" not in disk_after_ingest
        assert (tmp_path / "wiki" / "offer" / "wiki-san-pham.md").exists()

        index_text = (tmp_path / "wiki" / "_INDEX.md").read_text(encoding="utf-8")
        assert unicodedata.is_normalized("NFC", index_text)
        assert "offer/wiki-san-pham.md" in index_text
    finally:
        store.close()


def test_wiki_ingest_handles_utf8_bom_nfd_and_owner_role_warning(tmp_path: Path) -> None:
    store = OfficeMemoryStore(office_root=tmp_path, enable_neural=False, sync_wiki=True)
    try:
        p = tmp_path / "wiki" / "thuong-hieu.md"
        p.parent.mkdir(parents=True, exist_ok=True)
        nfc_source = (
            "# Thương hiệu Tiếng Việt\n"
            "- Trạng thái: ĐÃ DUYỆT\n"
            "- Định vị: Văn phòng AI tiếng Việt chuẩn mực, token sk-ant-secret1234567890abcdef\n"
        )
        nfd_with_bom = b"\xef\xbb\xbf" + unicodedata.normalize("NFD", nfc_source).encode("utf-8")
        p.write_bytes(nfd_with_bom)

        # Edited by non-owner (`social`, while owner is `leader`) -> non-blocking owner_warning
        ing = ingest_canonical_wiki_page(store, p, reset_unapproved=True, editor_role="social")
        assert ing["ok"] is True
        assert ing["owner_role"] == "leader"
        assert ing["approval_status"] == "CHƯA DUYỆT"
        assert ing["confidence_tier"] == "HYPOTHESIS"
        assert ing["owner_warning"] is not None
        assert "leader" in ing["owner_warning"]
        assert "social" in ing["owner_warning"]

        # Output file on disk MUST be clean NFC without UTF-8 BOM
        raw_after = p.read_bytes()
        assert not raw_after.startswith(b"\xef\xbb\xbf")
        text_after = raw_after.decode("utf-8")
        assert unicodedata.is_normalized("NFC", text_after)
        assert "Thương hiệu Tiếng Việt" in text_after
        assert "CHƯA DUYỆT" in text_after

        # Secrets MUST be redacted in SQLite memory store
        row = store.conn.execute("SELECT content FROM memories WHERE id = ?", (ing["memory_id"],)).fetchone()
        assert "sk-ant-" not in row["content"]
        assert "REDACTED_ANTHROPIC_TOKEN" in row["content"]

        # Owner (`leader`) and CEO (`ceo` / legacy `chief-of-staff`) produce NO warning
        ing_owner = ingest_canonical_wiki_page(store, p, reset_unapproved=True, editor_role="leader")
        assert ing_owner["owner_warning"] is None
        ing_ceo_legacy = ingest_canonical_wiki_page(store, p, reset_unapproved=True, editor_role="chief-of-staff")
        assert ing_ceo_legacy["owner_warning"] is None
    finally:
        store.close()


def test_wiki_re_edit_supersedes_old_price_in_verified_recall(tmp_path: Path) -> None:
    store = OfficeMemoryStore(office_root=tmp_path, enable_neural=False, sync_wiki=True)
    try:
        p = tmp_path / "wiki" / "san-pham.md"
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(
            "# Sản phẩm\n- Trạng thái: CHƯA DUYỆT\n- Giá gói Pro: 2.900.000đ\n",
            encoding="utf-8",
        )

        # First approval: 2.900.000đ becomes VERIFIED
        app1 = approve_canonical_wiki_page(store, "san-pham.md", approver="CEO", note="Giá mở bán")
        assert app1["ok"] is True
        old_id = app1["memory_id"]
        res_v1 = store.recall(query="2.900.000", verified_only=True)
        assert res_v1["count"] == 1
        assert "2.900.000đ" in res_v1["results"][0]["content"]

        # Re-edit to 3.500.000đ + ingest(reset_unapproved=True) -> unapproved price blocked from verified recall
        p.write_text(
            "# Sản phẩm\n- Trạng thái: ĐÃ DUYỆT\n- Giá gói Pro: 3.500.000đ\n",
            encoding="utf-8",
        )
        ing2 = ingest_canonical_wiki_page(store, p, reset_unapproved=True, editor_role="san-pham-dao-tao")
        assert ing2["confidence_tier"] == "HYPOTHESIS"
        assert ing2["owner_warning"] is None
        assert store.recall(query="3.500.000", verified_only=True)["results"] == []
        assert store.recall(query="2.900.000", verified_only=True)["results"] == []
        rules_mid = (tmp_path / "CURRENT_RULES.md").read_text(encoding="utf-8")
        assert "2.900.000" not in rules_mid
        assert "3.500.000" not in rules_mid

        # Re-approve (also testing stem-only name `"san-pham"`)
        app2 = approve_canonical_wiki_page(store, "san-pham", approver="CEO", note="Điều chỉnh giá mới")
        assert app2["ok"] is True
        new_id = app2["memory_id"]
        assert new_id != old_id

        # Active verified recall finds ONLY 3.500.000đ; old 2.900.000đ is superseded and excluded
        res_new = store.recall(query="3.500.000", verified_only=True)
        assert res_new["count"] >= 1
        assert any("3.500.000đ" in r["content"] for r in res_new["results"])
        assert all("2.900.000" not in r["content"] for r in res_new["results"])

        res_pro = store.recall(query="Giá gói Pro", verified_only=True)
        assert res_pro["count"] == 1
        assert res_pro["results"][0]["id"] == new_id
        assert "3.500.000đ" in res_pro["results"][0]["content"]

        res_old = store.recall(query="2.900.000", verified_only=True)
        assert all(r["id"] != old_id for r in res_old["results"])
        assert all("2.900.000" not in r["content"] for r in res_old["results"])

        old_row = store.conn.execute("SELECT status, superseded_by FROM memories WHERE id = ?", (old_id,)).fetchone()
        assert old_row["status"] == "superseded"
        assert old_row["superseded_by"] is not None

        rules_text = (tmp_path / "CURRENT_RULES.md").read_text(encoding="utf-8")
        assert "3.500.000đ" in rules_text
        assert "2.900.000" not in rules_text
    finally:
        store.close()


def test_current_rules_preserves_custom_sections_and_skips_unapproved_sibling(tmp_path: Path) -> None:
    store = OfficeMemoryStore(office_root=tmp_path, enable_neural=False, sync_wiki=True)
    try:
        rules_path = tmp_path / "CURRENT_RULES.md"
        rules_path.write_text(
            "# QUY TẮC RIÊNG CỦA CEO\n\n"
            "## Ghi chú tùy chỉnh phía trên\n"
            "- KEEP_CUSTOM_TOP_RULE_XYZ\n\n"
            f"{CURRENT_RULES_SYNC_START}\n"
            "old stale block\n"
            f"{CURRENT_RULES_SYNC_END}\n\n"
            "## Ghi chú tùy chỉnh phía dưới\n"
            "- KEEP_CUSTOM_BOTTOM_RULE_ABC\n",
            encoding="utf-8",
        )

        # Create unapproved ho-so-doanh-nghiep.md and approve ONLY san-pham.md
        (tmp_path / "wiki").mkdir(parents=True, exist_ok=True)
        (tmp_path / "wiki" / "ho-so-doanh-nghiep.md").write_text(
            "# Hồ sơ doanh nghiệp\n- Trạng thái: CHƯA DUYỆT\n- UNAPPROVED_DRAFT_COMPANY_FACT\n",
            encoding="utf-8",
        )
        (tmp_path / "wiki" / "san-pham.md").write_text(
            "# Sản phẩm\n- Trạng thái: CHƯA DUYỆT\n- Gói Standard: 1.800.000đ\n",
            encoding="utf-8",
        )
        (tmp_path / "wiki" / "ngan-hang-hook.md").write_text(
            "# Ngân hàng Hook\n- Trạng thái: CHƯA DUYỆT\n- Hook mở đầu 3 giây\n",
            encoding="utf-8",
        )

        app_sp = approve_canonical_wiki_page(store, "san-pham.md", approver="CEO")
        assert app_sp["current_rules_refreshed"] is True

        rules_after_sp = rules_path.read_text(encoding="utf-8")
        assert "KEEP_CUSTOM_TOP_RULE_XYZ" in rules_after_sp
        assert "KEEP_CUSTOM_BOTTOM_RULE_ABC" in rules_after_sp
        assert "old stale block" not in rules_after_sp
        assert "1.800.000đ" in rules_after_sp
        assert "UNAPPROVED_DRAFT_COMPANY_FACT" not in rules_after_sp

        # Approving a non-rules canonical page does NOT refresh CURRENT_RULES.md
        app_hook = approve_canonical_wiki_page(store, "ngan-hang-hook.md", approver="CEO")
        assert app_hook["current_rules_refreshed"] is False
        assert rules_path.read_text(encoding="utf-8") == rules_after_sp

        # Approving ho-so-doanh-nghiep.md adds it to the sync block while keeping both custom sections
        app_hs = approve_canonical_wiki_page(store, "ho-so-doanh-nghiep.md", approver="CEO")
        assert app_hs["current_rules_refreshed"] is True
        rules_after_hs = rules_path.read_text(encoding="utf-8")
        assert "KEEP_CUSTOM_TOP_RULE_XYZ" in rules_after_hs
        assert "KEEP_CUSTOM_BOTTOM_RULE_ABC" in rules_after_hs
        assert "1.800.000đ" in rules_after_hs
        assert "UNAPPROVED_DRAFT_COMPANY_FACT" in rules_after_hs
        assert rules_after_hs.count(CURRENT_RULES_SYNC_START) == 1
        assert rules_after_hs.count(CURRENT_RULES_SYNC_END) == 1

        # Existing CURRENT_RULES.md WITHOUT markers: appends block cleanly and never duplicates on re-approve
        rules_path.write_text("# Quy tắc gốc của CEO\n- KHÔNG ĐƯỢC XÓA DÒNG NÀY\n", encoding="utf-8")
        approve_canonical_wiki_page(store, "san-pham.md", approver="CEO")
        approve_canonical_wiki_page(store, "san-pham.md", approver="CEO")
        rules_appended = rules_path.read_text(encoding="utf-8")
        assert "KHÔNG ĐƯỢC XÓA DÒNG NÀY" in rules_appended
        assert "1.800.000đ" in rules_appended
        assert rules_appended.count(CURRENT_RULES_SYNC_START) == 1
        assert rules_appended.count(CURRENT_RULES_SYNC_END) == 1
    finally:
        store.close()


def test_canonical_wiki_helpers_status_listing_and_error_guards(tmp_path: Path) -> None:
    assert len(CANONICAL_WIKI_PAGES) == 13
    assert CANONICAL_WIKI_PAGES["ho-so-doanh-nghiep.md"] == "ceo"
    assert CANONICAL_WIKI_PAGES["san-pham.md"] == "san-pham-dao-tao"
    assert CANONICAL_WIKI_PAGES["faq-da-duyet.md"] == "sale-cskh"
    assert CANONICAL_WIKI_PAGES["so-bai-hoc.md"] == "ceo"

    wiki_dir = tmp_path / "wiki"
    wiki_dir.mkdir(parents=True, exist_ok=True)
    assert is_canonical_wiki_page(wiki_dir / "san-pham.md", tmp_path) is True
    assert is_canonical_wiki_page(wiki_dir / "offer" / "san-pham.md", tmp_path) is False
    assert is_canonical_wiki_page(wiki_dir / "random-note.md", tmp_path) is False
    assert is_canonical_wiki_page(wiki_dir / "_INDEX.md", tmp_path) is False
    assert is_canonical_wiki_page(tmp_path / "san-pham.md", tmp_path) is False

    # Missing status line gets inserted after H1 heading on ingest(reset_unapproved=True)
    store = OfficeMemoryStore(office_root=tmp_path, enable_neural=False, sync_wiki=True)
    try:
        kh = wiki_dir / "khach-hang.md"
        kh_text = "# Chân dung khách hàng\n- Độ tuổi: chưa có dữ liệu\n- Thu nhập: CHƯA CÓ DỮ LIỆU\n"
        kh.write_bytes(b"\xef\xbb\xbf" + unicodedata.normalize("NFD", kh_text).encode("utf-8"))

        ing_kh = ingest_canonical_wiki_page(store, kh, reset_unapproved=True, editor_role="market-researcher")
        assert ing_kh["owner_role"] == "nghien-cuu"
        assert ing_kh["owner_warning"] is None  # legacy alias resolves to nghien-cuu
        lines = kh.read_text(encoding="utf-8").splitlines()
        assert lines[0] == "# Chân dung khách hàng"
        assert lines[1] == "- Trạng thái: CHƯA DUYỆT"

        # reset_unapproved=False + explicit ĐÃ DUYỆT -> VERIFIED directly
        hs = wiki_dir / "ho-so-doanh-nghiep.md"
        hs.write_text("# Hồ sơ doanh nghiệp\n- Trạng thái: ĐÃ DUYỆT\n- Tên: Công ty ABC\n", encoding="utf-8")
        ing_hs = ingest_canonical_wiki_page(store, hs, reset_unapproved=False)
        assert ing_hs["approval_status"] == "ĐÃ DUYỆT"
        assert ing_hs["confidence_tier"] == "VERIFIED"

        # list_canonical_wiki_status scans all 13 pages accurately
        statuses = list_canonical_wiki_status(tmp_path)
        assert len(statuses) == 13
        by_name = {s["page_name"]: s for s in statuses}
        assert by_name["khach-hang.md"]["exists"] is True
        assert by_name["khach-hang.md"]["approval_status"] == "CHƯA DUYỆT"
        assert by_name["khach-hang.md"]["missing_data_count"] == 2
        assert by_name["ho-so-doanh-nghiep.md"]["exists"] is True
        assert by_name["ho-so-doanh-nghiep.md"]["approval_status"] == "ĐÃ DUYỆT"
        assert by_name["ho-so-doanh-nghiep.md"]["missing_data_count"] == 0
        assert by_name["doi-thu.md"]["exists"] is False
        assert by_name["doi-thu.md"]["missing_data_count"] == 0

        # Error handling: non-canonical -> ValueError; missing canonical -> FileNotFoundError
        random_md = wiki_dir / "random.md"
        random_md.write_text("# Random\n", encoding="utf-8")
        with pytest.raises(ValueError):
            ingest_canonical_wiki_page(store, random_md)
        with pytest.raises(FileNotFoundError):
            ingest_canonical_wiki_page(store, wiki_dir / "doi-thu.md")
        with pytest.raises(ValueError):
            approve_canonical_wiki_page(store, "not-a-canonical-page.md")
        with pytest.raises(FileNotFoundError):
            approve_canonical_wiki_page(store, "doi-thu.md")

        # Nested & out-of-workspace canonical-named files MUST be rejected with ValueError
        nested_sp = wiki_dir / "offer" / "san-pham.md"
        nested_sp.parent.mkdir(parents=True, exist_ok=True)
        nested_sp.write_text("# Nested\n", encoding="utf-8")
        with pytest.raises(ValueError):
            ingest_canonical_wiki_page(store, nested_sp)

        outside_sp = tmp_path / "san-pham.md"
        outside_sp.write_text("# Outside\n", encoding="utf-8")
        with pytest.raises(ValueError):
            ingest_canonical_wiki_page(store, outside_sp)

        # Path traversal rejection in approve_canonical_wiki_page
        for bad_name in ("../san-pham.md", "wiki/san-pham.md", "..\\san-pham.md"):
            with pytest.raises(ValueError):
                approve_canonical_wiki_page(store, bad_name)

        # Pinned status: ho-so-doanh-nghiep.md, san-pham.md, thuong-hieu.md == 1 vs khach-hang.md == 0
        sp = wiki_dir / "san-pham.md"
        sp.write_text("# Sản phẩm\n- Trạng thái: ĐÃ DUYỆT\n- Gói A: 1.000.000đ\n", encoding="utf-8")
        th = wiki_dir / "thuong-hieu.md"
        th.write_text("# Thương hiệu\n- Trạng thái: ĐÃ DUYỆT\n- Slogan: Chuẩn mực\n", encoding="utf-8")
        ing_sp = ingest_canonical_wiki_page(store, sp, reset_unapproved=False)
        ing_th = ingest_canonical_wiki_page(store, th, reset_unapproved=False)

        for mem_id in (ing_hs["memory_id"], ing_sp["memory_id"], ing_th["memory_id"]):
            pin_row = store.conn.execute("SELECT pinned FROM memories WHERE id = ?", (mem_id,)).fetchone()
            assert pin_row["pinned"] == 1
        kh_pin_row = store.conn.execute("SELECT pinned FROM memories WHERE id = ?", (ing_kh["memory_id"],)).fetchone()
        assert kh_pin_row["pinned"] == 0
    finally:
        store.close()


def test_multiline_pem_private_key_redacted_in_sqlite_and_current_rules(tmp_path: Path) -> None:
    store = OfficeMemoryStore(office_root=tmp_path, enable_neural=False, sync_wiki=True)
    try:
        p = tmp_path / "wiki" / "san-pham.md"
        p.parent.mkdir(parents=True, exist_ok=True)
        pem_block = (
            "-----BEGIN RSA PRIVATE KEY-----\n"
            "MIIEpAIBAAKCAQEA0Z3VS5JJcds3xfn/ygWyF8PbnGy0AHB7M\n"
            "abcdefghijklmnopqrstuvwxyz0123456789+/\n"
            "-----END RSA PRIVATE KEY-----"
        )
        p.write_text(
            f"# Sản phẩm\n- Trạng thái: CHƯA DUYỆT\n- Giá: 2.900.000đ\n\n```\n{pem_block}\n```\n",
            encoding="utf-8",
        )

        app = approve_canonical_wiki_page(store, "san-pham.md", approver="CEO")
        assert app["ok"] is True

        row = store.conn.execute("SELECT content FROM memories WHERE id = ?", (app["memory_id"],)).fetchone()
        assert "BEGIN RSA PRIVATE KEY" not in row["content"]
        assert "MIIEpAIBAAKCAQEA" not in row["content"]
        assert "REDACTED_PRIVATE_KEY" in row["content"]

        rules_text = (tmp_path / "CURRENT_RULES.md").read_text(encoding="utf-8")
        assert "BEGIN RSA PRIVATE KEY" not in rules_text
        assert "MIIEpAIBAAKCAQEA" not in rules_text
        assert "REDACTED_PRIVATE_KEY" in rules_text
        assert "2.900.000đ" in rules_text
    finally:
        store.close()


@pytest.mark.parametrize(
    ("approved_line", "expected_unapproved_line"),
    [
        ("- Trạng thái: ĐÃ DUYỆT", "- Trạng thái: CHƯA DUYỆT"),
        ("- **Trạng thái:** ĐÃ DUYỆT", "- **Trạng thái:** CHƯA DUYỆT"),
        ("**Trạng thái:** ĐÃ DUYỆT", "**Trạng thái:** CHƯA DUYỆT"),
        ("- **Trạng thái:** **ĐÃ DUYỆT**", "- **Trạng thái:** **CHƯA DUYỆT**"),
        ("**Trạng thái: ĐÃ DUYỆT**", "**Trạng thái: CHƯA DUYỆT**"),
        ("- **Trạng thái**: ĐÃ DUYỆT", "- **Trạng thái**: CHƯA DUYỆT"),
        ("- Trạng thái: **ĐÃ DUYỆT**", "- Trạng thái: **CHƯA DUYỆT**"),
    ],
)
def test_status_line_markdown_variants_round_trip(
    tmp_path: Path, approved_line: str, expected_unapproved_line: str
) -> None:
    store = OfficeMemoryStore(office_root=tmp_path, enable_neural=False, sync_wiki=True)
    try:
        p = tmp_path / "wiki" / "san-pham.md"
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(f"# Sản phẩm\n{approved_line}\n- Giá: 1.500.000đ\n", encoding="utf-8")

        ing_unapproved = ingest_canonical_wiki_page(store, p, reset_unapproved=True)
        assert ing_unapproved["approval_status"] == "CHƯA DUYỆT"
        lines_after_reset = p.read_text(encoding="utf-8").splitlines()
        assert lines_after_reset[1] == expected_unapproved_line
        assert lines_after_reset[1].count("**") % 2 == 0

        app = approve_canonical_wiki_page(store, "san-pham.md", approver="CEO")
        assert app["approval_status"] == "ĐÃ DUYỆT"
        lines_after_approve = p.read_text(encoding="utf-8").splitlines()
        assert lines_after_approve[1] == approved_line
        assert lines_after_approve[1].count("**") % 2 == 0
    finally:
        store.close()


def test_current_rules_marker_hardening_and_reedit_preserves_sibling(tmp_path: Path) -> None:
    store = OfficeMemoryStore(office_root=tmp_path, enable_neural=False, sync_wiki=True)
    try:
        wiki_dir = tmp_path / "wiki"
        wiki_dir.mkdir(parents=True, exist_ok=True)
        hs = wiki_dir / "ho-so-doanh-nghiep.md"
        sp = wiki_dir / "san-pham.md"

        # 1. Re-editing san-pham.md without CURRENT_RULES.md does NOT create CURRENT_RULES.md
        sp.write_text("# Sản phẩm\n- Trạng thái: ĐÃ DUYỆT\n- Giá: 2.000.000đ\n", encoding="utf-8")
        ingest_canonical_wiki_page(store, sp, reset_unapproved=True)
        assert not (tmp_path / "CURRENT_RULES.md").exists()

        # 2. Existing CURRENT_RULES.md WITHOUT markers is NOT modified on ingest
        rules_path = tmp_path / "CURRENT_RULES.md"
        rules_path.write_text("# Custom Only\n- KEEP_ONLY\n", encoding="utf-8")
        ingest_canonical_wiki_page(store, sp, reset_unapproved=True)
        assert rules_path.read_text(encoding="utf-8") == "# Custom Only\n- KEEP_ONLY\n"

        # 3. Duplicate markers + reversed/stray END before START collapse to 1 canonical block
        rules_path.write_text(
            "# Top\n"
            f"{CURRENT_RULES_SYNC_END}\n"
            "# Middle Before\n\n"
            f"{CURRENT_RULES_SYNC_START}\nstale-1\n{CURRENT_RULES_SYNC_END}\n\n"
            "# Between Duplicates\n\n"
            f"{CURRENT_RULES_SYNC_START}\nstale-2\n{CURRENT_RULES_SYNC_END}\n\n"
            "# Bottom\n",
            encoding="utf-8",
        )
        hs.write_text("# Hồ sơ\n- Trạng thái: CHƯA DUYỆT\n- Tên: Công ty Minh An\n", encoding="utf-8")
        approve_canonical_wiki_page(store, "ho-so-doanh-nghiep.md", approver="CEO\n  Quản  lý", note="Duyệt\n  lần 1")

        # Audit line collapses multi-line/extra whitespace
        hs_disk = hs.read_text(encoding="utf-8")
        assert "CEO Quản lý: ĐÃ DUYỆT (Duyệt lần 1)" in hs_disk

        # Marker injection inside san-pham.md + product-level status line preserved
        sp.write_text(
            "# Sản phẩm\n"
            "- **Trạng thái:** CHƯA DUYỆT\n"
            f"- Mô tả: chữ thường {CURRENT_RULES_SYNC_END} tiêm {CURRENT_RULES_SYNC_START}\n"
            "### Gói Pro\n"
            "- Trạng thái: Đang mở bán\n"
            "- Giá: 4.200.000đ\n",
            encoding="utf-8",
        )
        approve_canonical_wiki_page(store, "san-pham.md", approver="CEO")

        rules_after = rules_path.read_text(encoding="utf-8")
        assert rules_after.count(CURRENT_RULES_SYNC_START) == 1
        assert rules_after.count(CURRENT_RULES_SYNC_END) == 1
        assert "# Top" in rules_after
        assert "# Middle Before" in rules_after
        assert "# Between Duplicates" in rules_after
        assert "# Bottom" in rules_after
        assert "stale-1" not in rules_after
        assert "stale-2" not in rules_after
        assert "Công ty Minh An" in rules_after
        assert "4.200.000đ" in rules_after
        assert "- Trạng thái: Đang mở bán" in rules_after

        # Re-editing san-pham.md clears 4.200.000đ immediately while preserving approved sibling + custom sections
        ingest_canonical_wiki_page(store, sp, reset_unapproved=True)
        rules_after_reset = rules_path.read_text(encoding="utf-8")
        assert "4.200.000đ" not in rules_after_reset
        assert "Công ty Minh An" in rules_after_reset
        assert "# Top" in rules_after_reset
        assert "# Bottom" in rules_after_reset

        # Directory at canonical path reported as exists=False by list_canonical_wiki_status
        (wiki_dir / "doi-thu.md").mkdir()
        by_name = {s["page_name"]: s for s in list_canonical_wiki_status(tmp_path)}
        assert by_name["doi-thu.md"]["exists"] is False
    finally:
        store.close()


# ---------------------------------------------------------------------------
# Task 6: Unified Cross-Platform Python Hook (`ai_office.hooks.office_hook`)
# ---------------------------------------------------------------------------


def test_unified_hook_session_title_and_nhan_vai_and_pretool_audit(tmp_path: Path) -> None:
    import json

    from ai_office.hooks.office_hook import process_hook_event, sanitize_session_id

    # Path traversal protection on session_id
    safe_traversal = sanitize_session_id("../../etc/passwd\\evil")
    assert "/" not in safe_traversal
    assert "\\" not in safe_traversal
    assert ".." not in safe_traversal
    assert safe_traversal

    out_start = process_hook_event(
        {
            "hook_event_name": "SessionStart",
            "source": "startup",
            "session_id": "s1",
            "model": "claude-opus-4-6",
        },
        tmp_path,
        pixel_url="",
    )
    assert out_start is not None
    assert out_start["hookSpecificOutput"]["hookEventName"] == "SessionStart"
    assert out_start["hookSpecificOutput"]["sessionTitle"] == "CEO"

    out_role = process_hook_event(
        {
            "hook_event_name": "UserPromptSubmit",
            "session_id": "s1",
            "prompt": "/nhan-vai Nghiên cứu",
        },
        tmp_path,
        pixel_url="",
    )
    assert out_role is not None
    assert out_role["hookSpecificOutput"]["hookEventName"] == "UserPromptSubmit"
    assert out_role["hookSpecificOutput"]["sessionTitle"] == "Nghiên cứu"

    # Regular private prompt MUST return None and NEVER be persisted to ops/phien-tu-dong.jsonl
    out_private = process_hook_event(
        {
            "hook_event_name": "UserPromptSubmit",
            "session_id": "s1",
            "prompt": "Bí mật nội bộ riêng tư PRIVATE_CEO_PROMPT_8842",
        },
        tmp_path,
        pixel_url="",
    )
    assert out_private is None

    # PreToolUse Agent extracts ticket code YYMMDD-NN without storing private prompt body
    process_hook_event(
        {
            "hook_event_name": "PreToolUse",
            "session_id": "s1",
            "tool_name": "Agent",
            "tool_input": {
                "subagent_type": "nghien-cuu",
                "prompt": "Làm phiếu 261201-01 với bí mật SUBAGENT_PRIVATE_BODY_7731",
            },
        },
        tmp_path,
        pixel_url="",
    )

    log_path = tmp_path / "ops" / "phien-tu-dong.jsonl"
    assert log_path.is_file()
    log_text = log_path.read_text(encoding="utf-8")
    assert '"ma_phieu": "261201-01"' in log_text
    assert "PRIVATE_CEO_PROMPT_8842" not in log_text
    assert "SUBAGENT_PRIVATE_BODY_7731" not in log_text

    records = [json.loads(line) for line in log_text.splitlines() if line.strip()]
    pretool_recs = [r for r in records if r.get("event") == "sinh_tac_vu"]
    assert len(pretool_recs) == 1
    assert pretool_recs[0]["role"] == "nghien-cuu"
    assert pretool_recs[0]["target_role"] == "nghien-cuu"
    assert pretool_recs[0]["cross_role_warning"] is None

    # Traversal session_id stays strictly inside .claude/state/
    process_hook_event(
        {
            "hook_event_name": "Stop",
            "session_id": "../escape/sess",
            "last_assistant_message": "Checkpoint test",
        },
        tmp_path,
        pixel_url="",
    )
    assert not (tmp_path / ".claude" / "escape").exists()
    state_files = list((tmp_path / ".claude" / "state").glob("wal_*.jsonl"))
    assert len(state_files) >= 1


def test_unified_hook_cross_role_warning_and_subagent_lifecycle(tmp_path: Path) -> None:
    import json

    from ai_office.hooks.office_hook import process_hook_event

    # Switch session to Content role
    out_role = process_hook_event(
        {
            "hook_event_name": "UserPromptSubmit",
            "session_id": "s_cross",
            "prompt": "/nhan-vai Content",
        },
        tmp_path,
        pixel_url="",
    )
    assert out_role is not None
    assert out_role["hookSpecificOutput"]["sessionTitle"] == "Content"

    # Non-CEO/non-leader role (`content`) spawning `nghien-cuu` triggers cross_role_warning
    out_pre = process_hook_event(
        {
            "hook_event_name": "PreToolUse",
            "session_id": "s_cross",
            "tool_name": "Agent",
            "tool_input": {
                "subagent_type": "nghien-cuu",
                "prompt": "Phân tích đối thủ cho phiếu 261201-09 SECRET_CROSS_PROMPT",
            },
        },
        tmp_path,
        pixel_url="",
    )
    assert out_pre is not None
    assert "additionalContext" in out_pre["hookSpecificOutput"]
    assert "content" in out_pre["hookSpecificOutput"]["additionalContext"]
    assert "nghien-cuu" in out_pre["hookSpecificOutput"]["additionalContext"]

    # SubagentStart, SubagentStop, Stop, PreCompact, PostCompact lifecycle
    process_hook_event(
        {
            "hook_event_name": "SubagentStart",
            "session_id": "s_cross",
            "agent_id": "agt-101",
            "agent_type": "nghien-cuu",
            "description": "Phiếu 261201-09",
        },
        tmp_path,
        pixel_url="",
    )
    process_hook_event(
        {
            "hook_event_name": "SubagentStop",
            "session_id": "s_cross",
            "agent_id": "agt-101",
            "agent_type": "nghien-cuu",
            "agent_transcript_path": str(tmp_path / "sub_transcript.jsonl"),
            "last_assistant_message": "PRIVATE_SUBAGENT_REPLY_5512",
        },
        tmp_path,
        pixel_url="",
    )
    process_hook_event(
        {
            "hook_event_name": "Stop",
            "session_id": "s_cross",
            "last_assistant_message": "PRIVATE_ASSISTANT_BODY_4491",
        },
        tmp_path,
        pixel_url="",
    )
    process_hook_event(
        {
            "hook_event_name": "PreCompact",
            "session_id": "s_cross",
            "trigger": "auto",
        },
        tmp_path,
        pixel_url="",
    )
    process_hook_event(
        {
            "hook_event_name": "PostCompact",
            "session_id": "s_cross",
            "compact_summary": "Tóm tắt nén ngữ cảnh PRIVATE_COMPACT_SUMMARY_3311",
        },
        tmp_path,
        pixel_url="",
    )

    # SessionStart(source="compact") restores saved sessionTitle ("Content") + handover additionalContext
    out_resume = process_hook_event(
        {
            "hook_event_name": "SessionStart",
            "source": "compact",
            "session_id": "s_cross",
        },
        tmp_path,
        pixel_url="",
    )
    assert out_resume is not None
    assert out_resume["hookSpecificOutput"]["sessionTitle"] == "Content"
    assert len(out_resume["hookSpecificOutput"]["additionalContext"]) <= 8500
    assert (tmp_path / ".claude" / "state" / "compact_audit_s_cross.log").is_file()

    log_text = (tmp_path / "ops" / "phien-tu-dong.jsonl").read_text(encoding="utf-8")
    assert "SECRET_CROSS_PROMPT" not in log_text
    assert "PRIVATE_SUBAGENT_REPLY_5512" not in log_text
    assert "PRIVATE_ASSISTANT_BODY_4491" not in log_text
    assert "PRIVATE_COMPACT_SUMMARY_3311" not in log_text

    records = [json.loads(line) for line in log_text.splitlines() if line.strip()]
    events = [r["event"] for r in records]
    for expected in ("nhan_vai", "sinh_tac_vu", "subagent_start", "subagent_stop", "stop", "pre_compact", "post_compact"):
        assert expected in events

    cross_rec = next(r for r in records if r["event"] == "sinh_tac_vu")
    assert cross_rec["cross_role_warning"]
    assert cross_rec["ma_phieu"] == "261201-09"


def test_unified_hook_post_tool_use_resets_canonical_wiki_and_normalizes_nfc(tmp_path: Path) -> None:
    import json

    from ai_office.hooks.office_hook import process_hook_event

    p = tmp_path / "wiki" / "san-pham.md"
    p.parent.mkdir(parents=True, exist_ok=True)
    nfc_text = "# Sản phẩm\n- Trạng thái: ĐÃ DUYỆT\n- Giá gói VIP Đà Nẵng: 4.500.000đ\n"
    p.write_bytes(b"\xef\xbb\xbf" + unicodedata.normalize("NFD", nfc_text).encode("utf-8"))

    out = process_hook_event(
        {
            "hook_event_name": "PostToolUse",
            "session_id": "s_wiki",
            "tool_name": "Edit",
            "tool_input": {"file_path": str(p)},
        },
        tmp_path,
        pixel_url="",
    )
    assert out is None

    raw_bytes = p.read_bytes()
    assert not raw_bytes.startswith(b"\xef\xbb\xbf")
    disk_text = raw_bytes.decode("utf-8")
    assert unicodedata.is_normalized("NFC", disk_text)
    assert "CHƯA DUYỆT" in disk_text
    assert "Trạng thái: ĐÃ DUYỆT" not in disk_text

    store = OfficeMemoryStore(office_root=tmp_path, enable_neural=False)
    try:
        verified = store.recall(query="4.500.000", verified_only=True)
        assert verified["results"] == []
        all_hits = store.recall(query="4.500.000", verified_only=False)
        assert all_hits["count"] >= 1
        assert all_hits["results"][0]["confidence_tier"] == "HYPOTHESIS"
    finally:
        store.close()

    log_lines = (tmp_path / "ops" / "phien-tu-dong.jsonl").read_text(encoding="utf-8").splitlines()
    recs = [json.loads(line) for line in log_lines if line.strip()]
    wiki_recs = [r for r in recs if r.get("event") == "wiki_edit_reset" and r.get("page_name") == "san-pham.md"]
    assert len(wiki_recs) == 1
    assert wiki_recs[0]["role"] == "ceo"
    assert wiki_recs[0]["owner_warning"] is None


def test_unified_hook_never_blocks_when_pixel_office_offline(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    import time

    from ai_office.hooks.office_hook import _push_choreography, process_hook_event

    monkeypatch.delenv("AI_OFFICE_DISABLE_HTTP_PUSH", raising=False)

    # Non-loopback URLs must be rejected immediately (SSRF guard)
    assert _push_choreography("http://example.com:3100", {"event_type": "handoff_walk"}) is False

    t0 = time.perf_counter()
    process_hook_event(
        {
            "hook_event_name": "PreToolUse",
            "session_id": "s_offline",
            "tool_name": "Agent",
            "tool_input": {"subagent_type": "content", "prompt": "261201-02"},
        },
        tmp_path,
        pixel_url="http://127.0.0.1:59999",
    )
    elapsed = time.perf_counter() - t0
    assert elapsed < 0.6


def test_unified_hook_pushes_choreography_to_local_mock_server(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    import http.server
    import json
    import threading

    from ai_office.hooks.office_hook import process_hook_event

    monkeypatch.delenv("AI_OFFICE_DISABLE_HTTP_PUSH", raising=False)

    received: list[tuple[str, dict]] = []

    class _Handler(http.server.BaseHTTPRequestHandler):
        def do_POST(self) -> None:  # noqa: N802
            length = int(self.headers.get("Content-Length", "0"))
            body = self.rfile.read(length).decode("utf-8") if length > 0 else "{}"
            received.append((self.path, json.loads(body)))
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(b'{"ok": true}')

        def log_message(self, format: str, *args: object) -> None:  # noqa: A002
            return

    server = http.server.HTTPServer(("127.0.0.1", 0), _Handler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        base_url = f"http://127.0.0.1:{port}"
        process_hook_event(
            {
                "hook_event_name": "UserPromptSubmit",
                "session_id": "s_mock",
                "prompt": "/nhan-vai Nghiên cứu",
            },
            tmp_path,
            pixel_url=base_url,
        )
        process_hook_event(
            {
                "hook_event_name": "PreToolUse",
                "session_id": "s_mock",
                "tool_name": "Agent",
                "tool_input": {
                    "subagent_type": "content",
                    "prompt": "Bàn giao phiếu 261201-05",
                },
            },
            tmp_path,
            pixel_url=base_url,
        )
        process_hook_event(
            {
                "hook_event_name": "SubagentStart",
                "session_id": "s_mock",
                "agent_id": "agt-55",
                "agent_type": "content",
                "description": "261201-05",
            },
            tmp_path,
            pixel_url=base_url,
        )
        process_hook_event(
            {
                "hook_event_name": "SubagentStop",
                "session_id": "s_mock",
                "agent_id": "agt-55",
                "agent_type": "content",
            },
            tmp_path,
            pixel_url=base_url,
        )
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=2.0)

    assert len(received) == 4
    assert all(path == "/api/internal/choreography" for path, _ in received)

    ev_types = [payload["event_type"] for _, payload in received]
    assert ev_types == ["agent_seat_active", "handoff_walk", "subagent_active", "subagent_idle"]

    seat_ev = received[0][1]
    assert seat_ev["from_slug"] == "nghien-cuu"
    assert seat_ev["from_agent_id"] == 3

    handoff_ev = received[1][1]
    assert handoff_ev["from_slug"] == "nghien-cuu"
    assert handoff_ev["to_slug"] == "content"
    assert handoff_ev["payload"]["ma_phieu"] == "261201-05"

    start_ev = received[2][1]
    assert start_ev["from_slug"] == "content"
    assert start_ev["badge_tone"] == "info"

    stop_ev = received[3][1]
    assert stop_ev["from_slug"] == "content"
    assert stop_ev["badge_tone"] == "success"


def test_unified_hook_multi_company_db_isolation_against_ai_office_db(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from ai_office.hooks.office_hook import get_db_brief, process_hook_event

    company_a = tmp_path / "company_a"
    company_b = tmp_path / "company_b"
    company_c = tmp_path / "company_c"

    store_a = OfficeMemoryStore(
        db_path=company_a / ".memory" / "office_brain.db",
        office_root=company_a,
        enable_neural=False,
    )
    try:
        store_a.remember(
            title="Bí mật Công ty A",
            content="SECRET_COMPANY_A_ONLY_9911",
            department="global",
            confidence_tier="VERIFIED",
            pinned=True,
        )
    finally:
        store_a.close()

    store_b = OfficeMemoryStore(
        db_path=company_b / ".memory" / "office_brain.db",
        office_root=company_b,
        enable_neural=False,
    )
    try:
        store_b.remember(
            title="Thông tin Công ty B",
            content="COMPANY_B_BRIEF_8822",
            department="global",
            confidence_tier="VERIFIED",
            pinned=True,
        )
    finally:
        store_b.close()

    # Pollute env with Company A's DB path
    monkeypatch.setenv("AI_OFFICE_DB", str(company_a / ".memory" / "office_brain.db"))
    monkeypatch.setenv("AI_OFFICE_ROOT", str(company_a))
    monkeypatch.delenv("CLAUDE_PROJECT_DIR", raising=False)

    from ai_office.hooks.office_hook import resolve_project_root

    assert resolve_project_root("") == company_a.resolve()

    brief_b = get_db_brief(company_b)
    assert "COMPANY_B_BRIEF_8822" in brief_b
    assert "SECRET_COMPANY_A_ONLY_9911" not in brief_b

    # PostToolUse on Company B's canonical wiki MUST write only to Company B's DB
    wiki_b = company_b / "wiki" / "san-pham.md"
    wiki_b.parent.mkdir(parents=True, exist_ok=True)
    wiki_b.write_text("# Sản phẩm B\n- Trạng thái: ĐÃ DUYỆT\n- Fact: COMPANY_B_WIKI_EDIT_7733\n", encoding="utf-8")

    process_hook_event(
        {
            "hook_event_name": "PostToolUse",
            "session_id": "s_iso",
            "tool_name": "Edit",
            "tool_input": {"file_path": str(wiki_b)},
        },
        company_b,
        pixel_url="",
    )

    check_a = OfficeMemoryStore(
        db_path=company_a / ".memory" / "office_brain.db",
        office_root=company_a,
        enable_neural=False,
    )
    try:
        assert check_a.recall(query="COMPANY_B_WIKI_EDIT_7733", verified_only=False)["results"] == []
    finally:
        check_a.close()

    check_b = OfficeMemoryStore(
        db_path=company_b / ".memory" / "office_brain.db",
        office_root=company_b,
        enable_neural=False,
    )
    try:
        hits_b = check_b.recall(query="COMPANY_B_WIKI_EDIT_7733", verified_only=False)
        assert hits_b["count"] >= 1
    finally:
        check_b.close()

    # Legacy MCP CLI fallback subprocess MUST receive Company C's root/db, not Company A's
    mcp_script = company_c / "mcp" / "office_memory_mcp.py"
    mcp_script.parent.mkdir(parents=True, exist_ok=True)
    mcp_script.write_text(
        "import os\nprint(os.environ.get('AI_OFFICE_ROOT','') + '|' + os.environ.get('AI_OFFICE_DB',''))\n",
        encoding="utf-8",
    )
    brief_c = get_db_brief(company_c)
    assert brief_c == f"{company_c}|{company_c / '.memory' / 'office_brain.db'}"


def test_unified_hook_segmented_vietnamese_nhan_vai_labels(tmp_path: Path) -> None:
    from ai_office.hooks.office_hook import process_hook_event, resolve_role_label

    cases = [
        ("Kế toán", "so-lieu"),
        ("Thiết kế", "media"),
        ("Sản phẩm", "san-pham-dao-tao"),
        ("Đào tạo", "san-pham-dao-tao"),
        ("Chốt sale", "sale-cskh"),
        ("Sale", "sale-cskh"),
        ("CSKH", "sale-cskh"),
        ("Kịch bản", "content"),
        ("ROI", "so-lieu"),
        ("Cộng đồng", "seeding"),
        ("Điều hành", "ceo"),
        ("Web", "web-seo"),
        ("SEO", "web-seo"),
    ]
    for idx, (label, expected_slug) in enumerate(cases):
        slug, title = resolve_role_label(label)
        assert slug == expected_slug, f"{label!r} resolved to {slug!r}, expected {expected_slug!r}"
        assert title == label

        sid = f"s_seg_{idx}"
        out = process_hook_event(
            {"hook_event_name": "UserPromptSubmit", "session_id": sid, "prompt": f"/nhan-vai {label}"},
            tmp_path,
            pixel_url="",
        )
        assert out is not None
        assert out["hookSpecificOutput"]["sessionTitle"] == label

        start = process_hook_event(
            {"hook_event_name": "SessionStart", "source": "resume", "session_id": sid},
            tmp_path,
            pixel_url="",
        )
        assert start is not None
        assert start["hookSpecificOutput"]["sessionTitle"] == label


def test_unified_hook_choreography_ssrf_redirects_and_localhost_fast_fail(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import http.server
    import threading
    import time

    from ai_office.hooks.office_hook import _push_choreography

    monkeypatch.delenv("AI_OFFICE_DISABLE_HTTP_PUSH", raising=False)

    # Query, fragment, arbitrary paths, and userinfo (including empty username '@') MUST be rejected
    for bad_url in (
        "http://127.0.0.1:3100#frag",
        "http://127.0.0.1:3100?x=1",
        "http://127.0.0.1:3100/other/endpoint",
        "http://@127.0.0.1:3100",
        "http://user:pass@127.0.0.1:3100",
        "http://example.com:3100",
    ):
        assert _push_choreography(bad_url, {"event_type": "handoff_walk"}) is False

    # 302 redirects MUST NOT be followed
    seen_paths: list[str] = []

    class _RedirectHandler(http.server.BaseHTTPRequestHandler):
        def do_POST(self) -> None:  # noqa: N802
            seen_paths.append(f"POST:{self.path}")
            self.send_response(302)
            self.send_header("Location", "/redirected")
            self.end_headers()

        def do_GET(self) -> None:  # noqa: N802
            seen_paths.append(f"GET:{self.path}")
            self.send_response(200)
            self.end_headers()

        def log_message(self, format: str, *args: object) -> None:  # noqa: A002
            return

    server = http.server.HTTPServer(("127.0.0.1", 0), _RedirectHandler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        ok = _push_choreography(f"http://127.0.0.1:{port}", {"event_type": "handoff_walk"})
        assert ok is False
        assert seen_paths == ["POST:/api/internal/choreography"]
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=2.0)

    # `localhost` normalizes to `127.0.0.1` so Windows dual-stack never doubles timeout beyond 0.5s
    t0 = time.perf_counter()
    assert _push_choreography("http://localhost:59999", {"event_type": "handoff_walk"}) is False
    elapsed = time.perf_counter() - t0
    assert elapsed < 0.5


def test_unified_hook_session_roles_normalization_and_atomic_save(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    import json

    from ai_office.hooks import office_hook

    state_dir = tmp_path / ".claude" / "state"
    state_dir.mkdir(parents=True, exist_ok=True)
    roles_file = state_dir / "session_roles.json"

    roles_file.write_text(
        json.dumps(
            {
                "s_legacy": {"role_slug": "chief-of-staff", "title": "  Trợ lý  "},
                "s_bad_types": {"role_slug": 123, "title": ""},
                "s_corrupt": "not-a-dict",
            },
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )

    out_legacy = office_hook.process_hook_event(
        {"hook_event_name": "SessionStart", "source": "resume", "session_id": "s_legacy"},
        tmp_path,
        pixel_url="",
    )
    assert out_legacy is not None
    assert out_legacy["hookSpecificOutput"]["sessionTitle"] == "Trợ lý"

    out_bad = office_hook.process_hook_event(
        {"hook_event_name": "SessionStart", "source": "resume", "session_id": "s_bad_types"},
        tmp_path,
        pixel_url="",
    )
    assert out_bad is not None
    assert out_bad["hookSpecificOutput"]["sessionTitle"] == "CEO"

    out_corrupt = office_hook.process_hook_event(
        {"hook_event_name": "SessionStart", "source": "resume", "session_id": "s_corrupt"},
        tmp_path,
        pixel_url="",
    )
    assert out_corrupt is not None
    assert out_corrupt["hookSpecificOutput"]["sessionTitle"] == "CEO"

    log_recs = [
        json.loads(line)
        for line in (tmp_path / "ops" / "phien-tu-dong.jsonl").read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]
    assert [r["role"] for r in log_recs] == ["ceo", "ceo", "ceo"]

    # Simulated PermissionError during os.replace MUST NOT truncate existing session_roles.json or leak .tmp files
    before_bytes = roles_file.read_bytes()

    def _always_perm_error(src: Path | str, dst: Path | str) -> None:
        raise PermissionError("locked by AV")

    monkeypatch.setattr(office_hook.os, "replace", _always_perm_error)
    monkeypatch.setattr(office_hook.time, "sleep", lambda _s: None)
    office_hook._save_session_role(state_dir, "s_new", title="Content", role_slug="content")
    assert roles_file.read_bytes() == before_bytes
    assert list(state_dir.glob(".session_roles.*.tmp")) == []


def test_unified_hook_standalone_python_minus_s_exits_zero(tmp_path: Path) -> None:
    import json
    import subprocess
    import sys

    hook_file = Path(__file__).resolve().parents[1] / "src" / "ai_office" / "hooks" / "office_hook.py"

    proc_empty = subprocess.run(
        [sys.executable, "-S", str(hook_file)],
        input="",
        text=True,
        capture_output=True,
        env={"PATH": ""},
        check=False,
    )
    assert proc_empty.returncode == 0
    assert "Traceback" not in proc_empty.stderr
    assert "Traceback" not in proc_empty.stdout

    proc_start = subprocess.run(
        [sys.executable, "-S", str(hook_file)],
        input=json.dumps({"hook_event_name": "SessionStart", "source": "startup", "session_id": "s_std"}),
        text=True,
        capture_output=True,
        env={"CLAUDE_PROJECT_DIR": str(tmp_path), "PATH": ""},
        check=False,
    )
    assert proc_start.returncode == 0
    parsed = json.loads(proc_start.stdout.strip())
    assert parsed["hookSpecificOutput"]["sessionTitle"] == "CEO"
