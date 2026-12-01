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
