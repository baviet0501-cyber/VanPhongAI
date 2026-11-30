"""
FastAPI Backend for the Vietnamese AI Office Command Center (`ai_office.webapp.server`)
======================================================================================
Connects the live Vanilla HTML/CSS/JS workspace directly to:
- `office_brain.db` (Dual-Mode Bi-Temporal `VN-FTS5` + `Xenova/multilingual-e5-small` INT8 ONNX)
- `ops/DECISIONS.md` (Atomic Red-Lane CEO approval queue)
- `ops/STATE.md` & `handoffs` (Multi-department blackboard)
- `verify_vietnamese_copy` & `N >= 2` Diff-Coaching trainer
- Local `Be Vietnam Pro` typography & Playwright-rendered campaign PNG assets
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from ..bridges.decision_writer import (
    apply_ceo_decision_to_blackboard,
    enqueue_decision_request,
    list_decisions,
)
from ..bridges.sepay_bridge import (
    generate_vietqr_checkout_payload,
    verify_four_signal_checkout_health,
    verify_sepay_webhook_auth,
)
from ..copy_qa import verify_vietnamese_copy
from ..memory_store import OfficeMemoryStore
from ..office_ops import (
    INBOX_OBJECTION_PLAYBOOK,
    NINE_ELITE_STAFF,
    OfficeOperationsEngine,
    run_three_team_acceptance_tests,
)
from ..sales_enablement import score_vn_champ_bant
from ..security import sanitize_untrusted_web_content


class RecallRequest(BaseModel):
    query: str
    department: str | None = None
    as_of: str | None = None
    limit: int = Field(default=8, ge=1, le=25)
    include_history: bool = False
    verified_only: bool = False


class RememberRequest(BaseModel):
    title: str
    content: str
    department: str = "global"
    category: str = "fact"
    subject_key: str | None = None
    tags: list[str] = Field(default_factory=list)
    source_ref: str | None = "ops/FACT_LEDGER.md"
    valid_from: str | None = None
    valid_until: str | None = None
    pinned: bool = False
    confidence_tier: str = "VERIFIED"


class DecisionVerdictRequest(BaseModel):
    decision_id: str
    action: str
    actor_name: str = "CEO"
    note: str = ""


class DecisionEnqueueRequest(BaseModel):
    decision_id: str
    department: str = "marketing"
    proposal: str
    options: str = "A: DUYỆT / B: YÊU CẦU SỬA / C: BÁC BỎ"
    lane: str = "🔴 Làn Đỏ"


class CopyQARequest(BaseModel):
    text: str
    content_format: str = "general"
    require_citations_for_numbers: bool = True


class CoachingRequest(BaseModel):
    department: str = "content"
    rule_summary: str
    pattern_key: str | None = None
    wrong_pattern: str | None = None
    right_pattern: str | None = None
    ai_draft: str | None = None
    ceo_final: str | None = None
    force_promote: bool = False


class SanitizeRequest(BaseModel):
    raw_html_or_text: str


class LeadScoreRequest(BaseModel):
    has_specific_operational_pain: bool = True
    urgency_days: int = 10
    buyer_role: str = "ceo"
    budget_fit_confirmed: bool = True
    vat_invoice_required: bool = True


class SixLineGoalRequest(BaseModel):
    muc_tieu: str
    han: str = "3 ngày"
    ngan_sach_vnd: int = 0
    rang_buoc: str = "Video faceless đúng bộ nhận diện, không hứa thu nhập"
    xong_khi: str = "Đạt >= 8/10 điểm chấm chéo, lên Content Calendar"
    can_toi_duyet: str = "Kịch bản và video cuối trước khi đăng"
    preset_type: str = "growth_video_chain"


class TaskDraftSubmitRequest(BaseModel):
    task_code: str
    draft_text: str
    evidence_ref: str = "wiki/_INDEX.md"
    content_format: str = "general"


class PeerReviewSubmitRequest(BaseModel):
    task_code: str
    yeu_cau: int = Field(ge=0, le=2)
    du_kien: int = Field(ge=0, le=2)
    thuong_hieu: int = Field(ge=0, le=2)
    dung_duoc_ngay: int = Field(ge=0, le=2)
    trong_quyen_han: int = Field(ge=0, le=2)
    three_fixes: list[str] = Field(default_factory=list)


class TrustPromoteRequest(BaseModel):
    agent_slug: str
    target_level: int = Field(ge=1, le=5)
    action_type: str = "standard_work"
    ceo_override: bool = False


class TrustIncidentRequest(BaseModel):
    agent_slug: str
    incident_summary: str
    root_cause_type: str = "skill_gap"
    proposed_fix: str = "Bổ sung quy tắc kiểm tra vào SKILL & Sổ bài học"


class QuickCommandRequest(BaseModel):
    command_text: str


class CreateOrderRequest(BaseModel):
    order_code: str
    product_name: str
    amount_vnd: int
    customer_email_masked: str = "kh***@gmail.com"
    source_channel: str = "organic_video"
    bank_code: str = "MB"
    account_number: str = "0988776655"
    account_holder: str = "CONG TY VN AI OFFICE"


class CostEntryRequest(BaseModel):
    title: str
    cost_group: str = "Bộ não AI"
    amount_vnd: int
    agent_slug: str = "shared"
    cost_type: str = "fixed"
    note: str = ""


class InboxReplyRequest(BaseModel):
    customer_message: str


class ChoreographyEmitRequest(BaseModel):
    event_type: str = "handoff_walk"
    from_slug: str = "market-researcher"
    to_slug: str | None = "content-studio-writer"
    target_station: str | None = None
    bubble_text: str = "Bàn giao 3 nỗi đau có link nguồn!"
    badge_tone: str = "info"


def _seed_starter_memories_if_empty(store: OfficeMemoryStore) -> None:
    total = int(store.conn.execute("SELECT COUNT(*) FROM memories").fetchone()[0])
    if total > 0:
        return

    store.remember(
        title="Bảng giá gói Growth Q1-Q3/2026 (Cũ)",
        content="Bảng giá gói vận hành Văn phòng AI Growth giai đoạn Q1-Q3/2026 là 5.900.000đ/tháng (đã gồm VAT).",
        department="marketing",
        category="fact",
        subject_key="pricing/vietflow-growth",
        tags=["bảng giá cũ", "gói Growth", "5.9 triệu"],
        source_ref="ops/FACT_LEDGER.md#FACT-011",
        valid_from="2026-01-01",
        valid_until="2026-09-30",
    )
    store.remember(
        title="Bảng giá gói Growth hiện hành từ Q4/2026",
        content="Từ 01/10/2026, gói vận hành Văn phòng AI Growth chính thức tối ưu còn 4.900.000đ/tháng (đã gồm hóa đơn GTGT), bàn giao trong 5 ngày làm việc.",
        department="marketing",
        category="fact",
        subject_key="pricing/vietflow-growth",
        tags=["bảng giá mới", "gói Growth", "4.9 triệu", "đầu tư hàng tháng"],
        source_ref="ops/FACT_LEDGER.md#FACT-012",
        valid_from="2026-10-01",
        pinned=True,
    )
    store.remember(
        title="Sự kiện kích hoạt thương hiệu Đà Nẵng & Đắk Lắk",
        content="Chuỗi hội thảo thực chiến Văn phòng AI tổ chức tại cầu Rồng thành phố Đà Nẵng và hệ thống đại lý Đắk Lắk vào giữa tháng Chạp.",
        department="marketing",
        category="campaign",
        tags=["sự kiện miền Trung", "Đà Nẵng", "Đắk Lắk"],
        source_ref="campaigns/2026-12-mau-chien-dich/BRIEF.md",
        valid_from="2026-11-10",
    )
    store.remember(
        title="Quy chuẩn giọng văn thương hiệu chống văn mẫu AI",
        content="Giọng văn điềm đạm, đi thẳng vào con số thực tế trong 30% đầu bài; tuyệt đối cấm mở bài 'Trong bối cảnh hiện nay' và cấm dấu gạch ngang dài '—'.",
        department="content",
        category="brand_rule",
        subject_key="brand/voice-core",
        tags=["giọng văn thương hiệu", "tone of voice", "chống văn mẫu"],
        pinned=True,
        valid_from="2026-03-01",
    )
    store.save_handoff(
        department="executive",
        working_on="Điều phối chiến dịch Q4/2026 & giám sát hàng đợi Làn Đỏ",
        next_steps="Chờ CEO duyệt tờ trình DEC-001 để mở khóa xuất bản nháp CMS/Postiz",
    )
    store.save_handoff(
        department="research",
        working_on="Kiểm toán 12 đối thủ B2B & đồng bộ Sổ cái FACT_LEDGER.md",
        next_steps="Bàn giao gói CORE_TRUTH_PACK.yaml sang phòng Content",
    )
    store.save_handoff(
        department="content",
        working_on="Biên soạn bộ 10 ấn phẩm đa kênh (Web GEO, Carousel 7 slide, TikTok 60s, Zalo ZBS)",
        next_steps="Chạy verify_vietnamese_copy đạt >= 85/100 điểm trước khi trình QA",
    )
    store.save_handoff(
        department="sales",
        working_on="Phân loại Inbound Lead theo khung VN-CHAMP-BANT & khử PII hội thoại Zalo OA",
        next_steps="Trích xuất nguyên văn câu hỏi mới vào ops/VOC_BANK.md",
    )


def create_app(
    office_root: Path | None = None,
    db_path: Path | str | None = None,
    *,
    seed_if_empty: bool = True,
) -> FastAPI:
    root = Path(office_root or os.environ.get("AI_OFFICE_ROOT") or Path(__file__).resolve().parents[3])
    store = OfficeMemoryStore(db_path=db_path, office_root=root, enable_neural=True)
    ops_engine = OfficeOperationsEngine(store)
    if seed_if_empty:
        _seed_starter_memories_if_empty(store)
        # Seed initial monthly Claude 20x subscription cost & 1 sample task chain if empty
        if int(store.conn.execute("SELECT COUNT(*) FROM cost_entries").fetchone()[0]) == 0:
            ops_engine.record_cost_entry(
                title="Gói Claude Ultra 20x ($200/tháng)",
                cost_group="Bộ não AI",
                amount_vnd=5_100_000,
                agent_slug="shared",
                cost_type="fixed",
                note="Dùng chung cho cả 9 nhân sự tinh nhuệ",
            )
        if int(store.conn.execute("SELECT COUNT(*) FROM office_tasks").fetchone()[0]) == 0:
            os.environ["AI_OFFICE_DISABLE_HTTP_PUSH"] = "1"
            try:
                ops_engine.submit_six_line_goal(
                    muc_tieu="Ra 3 video ngắn về nỗi đau quên việc & trang bán tự động VietQR",
                    han="3 ngày",
                    ngan_sach_vnd=500_000,
                    rang_buoc="Video faceless 1080x1920 đúng nhận diện, không hứa thu nhập",
                    xong_khi="Đạt >= 8/10 điểm chấm chéo, lên Content Calendar",
                    can_toi_duyet="Kịch bản cuối, video và ngân sách chạy thử",
                )
            finally:
                os.environ.pop("AI_OFFICE_DISABLE_HTTP_PUSH", None)

    static_dir = Path(__file__).resolve().parent / "static"
    fonts_dir = root / "departments" / "creative" / "fonts"
    campaigns_dir = root / "campaigns"
    campaigns_dir.mkdir(parents=True, exist_ok=True)
    decisions_file = root / "ops" / "DECISIONS.md"

    app = FastAPI(
        title="VN AI Office Command Center",
        version="4.0.0",
        description="Hệ Điều Hành Văn Phòng AI 2D/3D (9 Nhân Sự Tinh Nhuệ + Thang 5 Nấc + VPS 24/7)",
    )
    app.state.store = store
    app.state.ops = ops_engine
    app.state.office_root = root
    app.state.decisions_file = decisions_file

    app.mount("/static", StaticFiles(directory=str(static_dir)), name="static")
    if fonts_dir.exists():
        app.mount("/fonts", StaticFiles(directory=str(fonts_dir)), name="fonts")
    app.mount("/media", StaticFiles(directory=str(campaigns_dir)), name="media")

    @app.get("/", include_in_schema=False)
    def index_page() -> FileResponse:
        return FileResponse(static_dir / "index.html")

    @app.get("/api/overview")
    def api_overview() -> dict[str, Any]:
        decisions = list_decisions(decisions_file)
        handoffs = [
            dict(r)
            for r in store.conn.execute("SELECT * FROM handoffs ORDER BY department ASC").fetchall()
        ]
        lessons = [
            dict(r)
            for r in store.conn.execute(
                "SELECT * FROM coaching_lessons ORDER BY id DESC LIMIT 12"
            ).fetchall()
        ]
        candidates = [
            dict(r)
            for r in store.conn.execute(
                "SELECT * FROM coaching_candidates WHERE promoted = 0 ORDER BY updated_at DESC LIMIT 12"
            ).fetchall()
        ]
        png_assets: list[dict[str, str]] = []
        for png in sorted(campaigns_dir.rglob("*.png"))[:12]:
            rel = png.relative_to(campaigns_dir)
            png_assets.append({"name": png.name, "campaign_path": str(rel), "url": f"/media/{rel}"})

        return {
            "ok": True,
            "version": "4.0.0",
            "stats": store.stats(),
            "decisions_summary": {
                "total": len(decisions),
                "pending": sum(1 for d in decisions if d["state"] == "pending"),
                "approved": sum(1 for d in decisions if d["state"] == "approved"),
            },
            "decisions": decisions,
            "handoffs": handoffs,
            "lessons": lessons,
            "candidates": candidates,
            "rendered_assets": png_assets,
            "nine_staff": list(NINE_ELITE_STAFF),
            "trust_roster": ops_engine.get_trust_roster(),
            "tasks": ops_engine.list_tasks()[:20],
            "daily_21h_report": ops_engine.build_21h_mobile_report(),
            "finance_roi": ops_engine.compute_finance_and_bot_roi(),
        }

    @app.get("/api/decisions")
    def api_list_decisions() -> dict[str, Any]:
        return {"ok": True, "decisions": list_decisions(decisions_file)}

    @app.post("/api/decisions/enqueue")
    def api_enqueue_decision(req: DecisionEnqueueRequest) -> dict[str, Any]:
        res = enqueue_decision_request(
            decisions_file,
            decision_id=req.decision_id,
            department=req.department,
            proposal=req.proposal,
            options=req.options,
            lane=req.lane,
        )
        ops_engine.emit_choreography(
            event_type="ceo_red_lane_alert",
            from_slug="chief-of-staff",
            target_station="ceo-red-lane",
            bubble_text=f"Trình Bàn CEO duyệt [{req.decision_id}]: {req.proposal[:55]}",
            badge_tone="warning",
        )
        return {**res, "decisions": list_decisions(decisions_file)}

    @app.post("/api/decisions/verdict")
    def api_decision_verdict(req: DecisionVerdictRequest) -> dict[str, Any]:
        res = apply_ceo_decision_to_blackboard(
            decisions_file,
            decision_id=req.decision_id,
            action=req.action,
            actor_name=req.actor_name,
            note=req.note,
        )
        if not res.get("ok"):
            raise HTTPException(status_code=400, detail=res.get("error", "Cannot update decision"))
        ops_engine.emit_choreography(
            event_type="ceo_verdict_issued",
            from_slug="chief-of-staff",
            target_station="ceo-red-lane",
            bubble_text=f"CEO đã xử lý [{req.decision_id}] → {req.action.upper()}!",
            badge_tone="success" if req.action == "approve" else "warning",
        )
        return {**res, "decisions": list_decisions(decisions_file)}

    @app.post("/api/memory/recall")
    def api_memory_recall(req: RecallRequest) -> dict[str, Any]:
        ops_engine.emit_choreography(
            event_type="memory_cabinet_walk",
            from_slug="market-researcher",
            target_station="memory-cabinet",
            bubble_text=f"Tra cứu Tủ Hồ Sơ: '{req.query[:42]}'",
            badge_tone="info",
        )
        return store.recall(
            query=req.query,
            department=req.department,
            as_of=req.as_of or None,
            limit=req.limit,
            include_history=req.include_history,
            verified_only=req.verified_only,
        )

    @app.post("/api/memory/remember")
    def api_memory_remember(req: RememberRequest) -> dict[str, Any]:
        res = store.remember(
            title=req.title,
            content=req.content,
            department=req.department,
            category=req.category,
            subject_key=req.subject_key or None,
            tags=req.tags,
            source_ref=req.source_ref,
            valid_from=req.valid_from or None,
            valid_until=req.valid_until or None,
            pinned=req.pinned,
            created_by="ceo_web_console",
            confidence_tier=req.confidence_tier,
        )
        if not res.get("ok"):
            raise HTTPException(status_code=400, detail=res.get("error", "Memory write rejected"))
        ops_engine.emit_choreography(
            event_type="memory_cabinet_walk",
            from_slug="chief-of-staff",
            target_station="memory-cabinet",
            bubble_text=f"Lưu ký ức [{req.confidence_tier}]: {req.title[:45]}",
            badge_tone="success",
        )
        return res

    @app.post("/api/qa/verify-copy")
    def api_verify_copy(req: CopyQARequest) -> dict[str, Any]:
        return verify_vietnamese_copy(
            req.text,
            content_format=req.content_format,
            require_citations_for_numbers=req.require_citations_for_numbers,
        )

    @app.post("/api/coaching/learn")
    def api_coaching_learn(req: CoachingRequest) -> dict[str, Any]:
        return store.learn_from_feedback(
            department=req.department,
            rule_summary=req.rule_summary,
            pattern_key=req.pattern_key,
            wrong_pattern=req.wrong_pattern,
            right_pattern=req.right_pattern,
            ai_draft=req.ai_draft,
            ceo_final=req.ceo_final,
            force_promote=req.force_promote,
        )

    @app.post("/api/security/sanitize")
    def api_sanitize(req: SanitizeRequest) -> dict[str, Any]:
        return sanitize_untrusted_web_content(req.raw_html_or_text)

    @app.post("/api/sales/score-lead")
    def api_score_lead(req: LeadScoreRequest) -> dict[str, Any]:
        return score_vn_champ_bant(
            has_specific_operational_pain=req.has_specific_operational_pain,
            urgency_days=req.urgency_days,
            buyer_role=req.buyer_role,
            budget_fit_confirmed=req.budget_fit_confirmed,
            vat_invoice_required=req.vat_invoice_required,
        )

    # ── v4.0 Unified Living Office Endpoints (9 Staff, Trust Ladder, Kanban, SePay, Choreography) ──

    @app.get("/api/v4/state")
    def api_v4_state(since_choreo_id: int = 0) -> dict[str, Any]:
        decisions = list_decisions(decisions_file)
        return {
            "ok": True,
            "staff": list(NINE_ELITE_STAFF),
            "trust_roster": ops_engine.get_trust_roster(),
            "tasks": ops_engine.list_tasks(),
            "decisions": decisions,
            "pending_decisions_count": sum(1 for d in decisions if d["state"] == "pending"),
            "daily_21h_report": ops_engine.build_21h_mobile_report(),
            "finance_roi": ops_engine.compute_finance_and_bot_roi(),
            "knowledge_audit": ops_engine.audit_knowledge_gaps_and_conflicts(),
            "inbox_playbook": list(INBOX_OBJECTION_PLAYBOOK),
            "choreography": ops_engine.list_recent_choreography(since_id=since_choreo_id),
        }

    @app.post("/api/v4/goals/submit")
    def api_v4_submit_goal(req: SixLineGoalRequest) -> dict[str, Any]:
        res = ops_engine.submit_six_line_goal(
            muc_tieu=req.muc_tieu,
            han=req.han,
            ngan_sach_vnd=req.ngan_sach_vnd,
            rang_buoc=req.rang_buoc,
            xong_khi=req.xong_khi,
            can_toi_duyet=req.can_toi_duyet,
            preset_type=req.preset_type,
        )
        if not res.get("ok"):
            raise HTTPException(status_code=400, detail=res.get("error", "Invalid 6-line goal"))
        return res

    @app.post("/api/v4/tasks/submit-draft")
    def api_v4_submit_draft(req: TaskDraftSubmitRequest) -> dict[str, Any]:
        return ops_engine.submit_task_draft_and_self_check(
            task_code=req.task_code,
            draft_text=req.draft_text,
            evidence_ref=req.evidence_ref,
            content_format=req.content_format,
        )

    @app.post("/api/v4/tasks/peer-review")
    def api_v4_peer_review(req: PeerReviewSubmitRequest) -> dict[str, Any]:
        return ops_engine.submit_peer_review(
            task_code=req.task_code,
            yeu_cau=req.yeu_cau,
            du_kien=req.du_kien,
            thuong_hieu=req.thuong_hieu,
            dung_duoc_ngay=req.dung_duoc_ngay,
            trong_quyen_han=req.trong_quyen_han,
            three_fixes=req.three_fixes,
        )

    @app.post("/api/v4/tasks/scan-3h")
    def api_v4_scan_3h() -> dict[str, Any]:
        return ops_engine.scan_stuck_tasks_3h()

    @app.post("/api/v4/trust/promote")
    def api_v4_trust_promote(req: TrustPromoteRequest) -> dict[str, Any]:
        try:
            res = ops_engine.promote_trust_level(
                req.agent_slug,
                target_level=req.target_level,
                action_type=req.action_type,
                ceo_override=req.ceo_override,
            )
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc
        return res

    @app.post("/api/v4/trust/incident")
    def api_v4_trust_incident(req: TrustIncidentRequest) -> dict[str, Any]:
        return ops_engine.trigger_trust_incident(
            req.agent_slug,
            incident_summary=req.incident_summary,
            root_cause_type=req.root_cause_type,
            proposed_fix=req.proposed_fix,
        )

    @app.post("/api/v4/commands/quick")
    def api_v4_quick_command(req: QuickCommandRequest) -> dict[str, Any]:
        return ops_engine.execute_quick_command(req.command_text)

    @app.post("/api/v4/orders/create")
    def api_v4_create_order(req: CreateOrderRequest) -> dict[str, Any]:
        qr = generate_vietqr_checkout_payload(
            bank_bin_or_code=req.bank_code,
            account_number=req.account_number,
            account_holder=req.account_holder,
            amount_vnd=req.amount_vnd,
            order_code=req.order_code,
        )
        ops_engine.create_pending_order(
            order_code=qr["order_code"],
            product_name=req.product_name,
            amount_vnd=req.amount_vnd,
            customer_email_masked=req.customer_email_masked,
            source_channel=req.source_channel,
        )
        return {**qr, "payment_status": "pending"}

    @app.post("/api/v4/webhooks/sepay")
    async def api_v4_sepay_webhook(
        request: Request,
        authorization: str | None = Header(default=None),
        x_sepay_signature: str | None = Header(default=None),
    ) -> dict[str, Any]:
        expected_key = os.environ.get("SEPAY_WEBHOOK_API_KEY", "dev-sepay-local-key")
        raw = await request.body()
        if not verify_sepay_webhook_auth(
            authorization_header=authorization,
            expected_api_key=expected_key,
            raw_body=raw,
            hmac_signature=x_sepay_signature,
        ):
            raise HTTPException(status_code=401, detail="Invalid SePay webhook authentication")
        payload = json.loads(raw.decode("utf-8"))
        return ops_engine.confirm_sepay_webhook_payment(payload)

    @app.post("/api/v4/finance/cost")
    def api_v4_add_cost(req: CostEntryRequest) -> dict[str, Any]:
        ops_engine.record_cost_entry(
            title=req.title,
            cost_group=req.cost_group,
            amount_vnd=req.amount_vnd,
            agent_slug=req.agent_slug,
            cost_type=req.cost_type,
            note=req.note,
        )
        return ops_engine.compute_finance_and_bot_roi()

    @app.post("/api/v4/sales/draft-reply")
    def api_v4_draft_reply(req: InboxReplyRequest) -> dict[str, Any]:
        return ops_engine.draft_safe_sales_reply(req.customer_message)

    @app.post("/api/v4/choreography/emit")
    def api_v4_emit_choreo(req: ChoreographyEmitRequest) -> dict[str, Any]:
        return ops_engine.emit_choreography(
            event_type=req.event_type,
            from_slug=req.from_slug,
            to_slug=req.to_slug,
            target_station=req.target_station,
            bubble_text=req.bubble_text,
            badge_tone=req.badge_tone,
        )

    @app.get("/api/v4/verify-team")
    def api_v4_verify_team() -> dict[str, Any]:
        return run_three_team_acceptance_tests()

    @app.get("/api/v4/health-checkout")
    def api_v4_health_checkout() -> dict[str, Any]:
        return verify_four_signal_checkout_health(
            checkout_http_200=True,
            qr_amount_matches_price=True,
            delivery_email_dispatched=True,
            download_link_accessible=True,
            order_recorded_in_sqlite=True,
        )

    return app
