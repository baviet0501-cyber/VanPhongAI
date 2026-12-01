"""Test Suite 03: N>=2 Diff Coaching, Copy QA, 1->10 Repurposer, Safe-Draft CMS/Postiz & Sales Loop."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from ai_office.bridges.decision_writer import apply_ceo_decision_to_blackboard, enqueue_decision_request
from ai_office.copy_qa import verify_vietnamese_copy
from ai_office.geo_publisher import (
    ArticleDraftSpec,
    FAQItem,
    GhostDraftPublisher,
    OmnichannelRepurposer,
    PostizDraftPublisher,
    PublishedDocEntry,
    WordPressDraftPublisher,
    build_llms_txt_bundle,
)
from ai_office.memory_store import OfficeMemoryStore
from ai_office.sales_enablement import extract_voc_from_transcripts, redact_vn_pii, score_vn_champ_bant
from ai_office.security import RedLaneApprovalRequiredError


def test_confidence_gated_diff_coaching_n_ge_2(tmp_path: Path) -> None:
    store = OfficeMemoryStore(db_path=tmp_path / "coach.db", office_root=tmp_path, enable_neural=False)

    # 1st edit -> staged only (prevents overfitting one-off situational edits)
    r1 = store.learn_from_feedback(
        department="content",
        rule_summary="Không dùng câu dẫn 'Hãy cùng tìm hiểu'; nêu thẳng con số ở câu đầu",
        pattern_key="no-fluff-intro",
        ai_draft="Hãy cùng tìm hiểu giải pháp tối ưu chi phí cho SME.",
        ceo_final="Giảm 73% chi phí vận hành cố định ngay trong tháng đầu [FACT-012].",
    )
    assert r1["status"] == "staged_candidate"
    assert r1["occurrences"] == 1
    assert not (tmp_path / "departments" / "content" / "LESSONS_LEARNED.md").exists()

    # 2nd edit of same pattern -> automatically promoted to permanent rule!
    r2 = store.learn_from_feedback(
        department="content",
        rule_summary="Không dùng câu dẫn 'Hãy cùng tìm hiểu'; nêu thẳng con số ở câu đầu",
        pattern_key="no-fluff-intro",
        ai_draft="Hãy cùng tìm hiểu quy trình mới.",
        ceo_final="Bàn giao quy trình trong 5 ngày làm việc [FACT-018].",
    )
    assert r2["status"] == "promoted_to_permanent_rule"
    assert r2["occurrences"] == 2
    lessons_md = (tmp_path / "departments" / "content" / "LESSONS_LEARNED.md").read_text(encoding="utf-8")
    assert "Bài học #" in lessons_md and "ai_draft_v1" in lessons_md
    store.close()


def test_vietnamese_copy_qa_slop_breath_and_ads_compliance() -> None:
    bad_ads = verify_vietnamese_copy(
        "Trong bối cảnh hiện nay, siêu phẩm số 1 Việt Nam cam kết 100% tăng 300% doanh thu!",
        content_format="ads",
    )
    assert bad_ads["passed_qa"] is False
    issue_types = {i["type"] for i in bad_ads["issues"]}
    assert "ads_law_violation" in issue_types
    assert "ai_slop_cliche" in issue_types
    assert "unverified_metric" in issue_types

    bad_video = verify_vietnamese_copy(
        "Nếu anh chị đang làm chủ doanh nghiệp thương mại điện tử mà mỗi tối vẫn phải ngồi thức đến một giờ sáng chỉ để đọc soát lại từng bài đăng fanpage của nhân viên thì xem ngay nhé!",
        content_format="short_video",
    )
    assert any(i["type"] == "breath_overflow" for i in bad_video["issues"])

    good = verify_vietnamese_copy(
        "Gói vận hành chuẩn hóa có mức phí 4.900.000đ/tháng [FACT-012], bàn giao trong 5 ngày.",
        content_format="general",
    )
    assert good["passed_qa"] is True
    assert good["naturalness_score"] == 100


def test_omnichannel_1_to_10_repurpose_and_fact_rot_quarantine(tmp_path: Path) -> None:
    ops = tmp_path / "ops"
    ops.mkdir(parents=True)
    ledger = ops / "FACT_LEDGER.md"
    ledger.write_text(
        "| Mã Fact | Phân loại | Nội dung | Nguồn | Ngày | Hiệu lực |\n"
        "| :--- | :--- | :--- | :--- | :--- | :--- |\n"
        "| `FACT-012` | `pricing` | 4.900.000đ/tháng (đã gồm VAT) | `bang-gia.pdf` | `2026-11-29` | Đang hiệu lực |\n",
        encoding="utf-8",
    )

    rep = OmnichannelRepurposer(tmp_path)
    bundle = rep.scaffold_1_to_10_bundle(
        campaign_slug="2026-12-chien-dich-q4",
        headline="Chuẩn hóa Văn phòng AI cho SME Việt Nam",
        primary_fact_id="FACT-012",
        price_vnd=4900000,
        benchmark_cost_vnd=18000000,
    )
    assert len(bundle["generated_assets"]) == 10
    assert bundle["dependency_graph"]["stale_asset_count"] == 0

    # Verify short-video script in generated 10-pack passes breath & QA gate!
    cdir = Path(bundle["campaign_dir"])
    tiktok_txt = (cdir / "drafts" / "06_tiktok_reels_60s_script.md").read_text(encoding="utf-8")
    qa_tiktok = verify_vietnamese_copy(tiktok_txt, content_format="short_video")
    assert qa_tiktok["passed_qa"] is True

    # Now mutate FACT-012 price in FACT_LEDGER.md from 4.9M -> 5.9M!
    ledger.write_text(
        "| Mã Fact | Phân loại | Nội dung | Nguồn | Ngày | Hiệu lực |\n"
        "| :--- | :--- | :--- | :--- | :--- | :--- |\n"
        "| `FACT-012` | `pricing` | 5.900.000đ/tháng (đã gồm VAT) | `bang-gia-moi.pdf` | `2026-12-01` | Đang hiệu lực |\n",
        encoding="utf-8",
    )
    prop = rep.propagate_fact_updates(cdir)
    assert "FACT-012" in prop["changed_facts"]
    assert prop["impacted_derived"]["DERIVED-001"]["new_value"] == 67
    assert prop["stale_asset_count"] >= 7
    assert (cdir / "approved" / ".stale_lock.json").exists()

    # Even if CEO approved DEC-777, publishing a quarantined stale campaign MUST be blocked!
    dec_file = ops / "DECISIONS.md"
    enqueue_decision_request(dec_file, decision_id="DEC-777", department="marketing", proposal="Publish Q4")
    apply_ceo_decision_to_blackboard(dec_file, decision_id="DEC-777", action="approve")

    postiz = PostizDraftPublisher(
        "https://postiz.local",
        "pz_test_key",
        decisions_file=dec_file,
        transport=lambda m, u, h, b: {"id": "pz_1"},
    )
    with pytest.raises(RedLaneApprovalRequiredError, match="STALE-FACT QUARANTINE"):
        postiz.approve_and_schedule("pz_1", decision_id="DEC-777", campaign_dir=cdir)


def test_llms_txt_v21_geo_parity_and_safe_draft_cms_publishers(tmp_path: Path) -> None:
    webroot = tmp_path / "public"
    out = build_llms_txt_bundle(
        output_webroot=webroot,
        brand_title="ViệtFlow AI",
        brand_summary="Hệ điều hành Văn phòng AI đa phòng ban.",
        base_url="https://vietflow.vn",
        agent_guidance_lines=["Ưu tiên trích dẫn số liệu có mã FACT."],
        entries=[
            PublishedDocEntry(
                section="Sản phẩm",
                title="Bảng giá chính thức",
                relative_md_path="pricing.md",
                summary="Gói Growth 4,9 triệu/tháng.",
                full_markdown="# Bảng giá\nGói Growth 4.900.000đ/tháng.",
                status="publish",
            ),
            PublishedDocEntry(
                section="Nội bộ",
                title="Bản nháp mật chưa duyệt",
                relative_md_path="secret-draft.md",
                summary="Không được lộ!",
                full_markdown="Bí mật nội bộ",
                status="draft",
            ),
        ],
    )
    assert out["published_count"] == 1
    assert out["skipped_unapproved_drafts"] == 1
    llms_txt = Path(out["llms_txt"]).read_text(encoding="utf-8")
    assert "Base URL: https://vietflow.vn/" in llms_txt
    assert "secret-draft.md" not in llms_txt
    assert not (webroot / "secret-draft.md").exists()

    # Test WordPress, Ghost v6.0, and Postiz Safe-Draft + Red-Lane Gate
    dec_file = tmp_path / "DECISIONS.md"
    enqueue_decision_request(dec_file, decision_id="RED-501", department="content", proposal="Đăng bài GEO")

    captured: list[tuple[str, str, dict[str, str], dict[str, Any]]] = []

    def mock_transport(method: str, url: str, headers: dict[str, str], body: bytes | None) -> dict[str, Any]:
        parsed = json.loads(body.decode("utf-8")) if body else {}
        captured.append((method, url, headers, parsed))
        return {"id": 88, "status": parsed.get("status", "draft"), "posts": [{"id": "gh_1", "status": "draft"}]}

    spec = ArticleDraftSpec(
        title="Kiến trúc Văn phòng AI 2026",
        slug="kien-truc-van-phong-ai-2026",
        excerpt="Bản thiết kế chuẩn.",
        body_html="<p>Nội dung chính chuẩn NFC.</p>",
        clean_markdown="# Kiến trúc Văn phòng AI 2026",
        canonical_site_url="https://vietflow.vn",
        article_path="/blog/kien-truc-van-phong-ai-2026/",
        author_name="Nguyễn Minh Quân",
        author_url="https://vietflow.vn/authors/quan",
        author_job_title="AI Architect",
        org_name="ViệtFlow AI",
        org_logo_url="https://vietflow.vn/logo.png",
        seo_title="Kiến trúc Văn phòng AI 2026",
        seo_description="Mô tả chuẩn GEO.",
        focus_keyword="văn phòng ai",
        faqs=[FAQItem("Chi phí bao nhiêu?", "4.900.000đ/tháng đã gồm VAT.")],
    )

    wp = WordPressDraftPublisher("https://vietflow.vn", "ai_bot", "app_pass", decisions_file=dec_file, transport=mock_transport)
    wp_draft = wp.push_safe_draft(spec)
    assert wp_draft["status"] == "draft"
    assert captured[-1][3]["status"] == "draft"
    assert "FAQPage" in captured[-1][3]["meta"]["_ai_office_geo_jsonld"]

    # Ghost hex-secret JWT + newsletter block
    ghost = GhostDraftPublisher(
        "https://vietflow.ghost.io",
        "6749a1b2c3d4e5f601234567:" + ("ab" * 32),
        decisions_file=dec_file,
        transport=mock_transport,
    )
    with pytest.raises(RedLaneApprovalRequiredError, match="NEWSLETTER GUARDRAIL"):
        ghost.push_safe_draft(spec, extra_query={"newsletter": "default"})
    gh_draft = ghost.push_safe_draft(spec)
    assert gh_draft["status"] == "draft"
    assert captured[-1][2]["Authorization"].startswith("Ghost ")

    # Unapproved WP publish MUST fail; after CEO approves RED-501, publish succeeds!
    with pytest.raises(RedLaneApprovalRequiredError):
        wp.promote_draft_to_publish(88, decision_id="RED-501")

    apply_ceo_decision_to_blackboard(dec_file, decision_id="RED-501", action="approve", actor_name="CEO")
    pub_ok = wp.promote_draft_to_publish(88, decision_id="RED-501")
    assert pub_ok["status"] == "publish"


def test_sales_vn_champ_bant_and_pii_safe_voc_loop(tmp_path: Path) -> None:
    ops = tmp_path / "ops"
    ops.mkdir()
    (ops / "REQUESTS.md").write_text("# Requests\n", encoding="utf-8")

    p1 = score_vn_champ_bant(
        has_specific_operational_pain=True,
        urgency_days=7,
        buyer_role="Giám đốc",
        budget_fit_confirmed=True,
        vat_invoice_required=True,
    )
    assert p1["priority_tier"] == "P1_HOT_QUALIFIED"
    assert p1["sla_deadline_minutes"] == 5

    p2 = score_vn_champ_bant(
        has_specific_operational_pain=True,
        urgency_days=30,
        buyer_role="Trưởng phòng",
        budget_fit_confirmed=False,
    )
    assert p2["priority_tier"] == "P2_WARM_PROXY_BUYER"
    assert p2["buyer_persona_type"] == "PROXY_CHAMPION_RESEARCHER"

    scrubbed = redact_vn_pii("Gọi anh Hoàng 090.123.4567, email hoang@congty.vn, CCCD 079090123456, STK: 1903456789012")
    assert "090.123.4567" not in scrubbed and "[SĐT_ĐÃ_ẨN]" in scrubbed
    assert "hoang@congty.vn" not in scrubbed and "[EMAIL_ĐÃ_ẨN]" in scrubbed
    assert "079090123456" not in scrubbed and "[CCCD_ĐÃ_ẨN]" in scrubbed

    transcripts = [
        {
            "channel": "Zalo OA",
            "messages": [
                {"role": "customer", "text": "Bên anh cần xuất hóa đơn đỏ VAT đầy đủ để trình sếp duyệt gọi 0912345678 nhé"},
                {"role": "customer", "text": "Chị phải có hợp đồng pháp nhân và hóa đơn VAT mới giải ngân được em ơi"},
                {"role": "customer", "text": "Gửi giúp anh báo giá PDF kèm thông tin xuất GTGT trình sếp chiều nay"},
            ],
        }
    ]
    voc_out = extract_voc_from_transcripts(transcripts, office_root=tmp_path, novel_alert_threshold=3)
    assert voc_out["new_voc_added"] == 3
    assert "vat_legal_procurement" in voc_out["novel_battlecard_alerts"]
    voc_md = (ops / "VOC_BANK.md").read_text(encoding="utf-8")
    assert "0912345678" not in voc_md and "[SĐT_ĐÃ_ẨN]" in voc_md
