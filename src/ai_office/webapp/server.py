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

import os
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from ..bridges.decision_writer import (
    apply_ceo_decision_to_blackboard,
    enqueue_decision_request,
    list_decisions,
)
from ..copy_qa import verify_vietnamese_copy
from ..memory_store import OfficeMemoryStore
from ..sales_enablement import score_vn_champ_bant
from ..security import sanitize_untrusted_web_content


class RecallRequest(BaseModel):
    query: str
    department: str | None = None
    as_of: str | None = None
    limit: int = Field(default=8, ge=1, le=25)
    include_history: bool = False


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
    if seed_if_empty:
        _seed_starter_memories_if_empty(store)

    static_dir = Path(__file__).resolve().parent / "static"
    fonts_dir = root / "departments" / "creative" / "fonts"
    campaigns_dir = root / "campaigns"
    campaigns_dir.mkdir(parents=True, exist_ok=True)
    decisions_file = root / "ops" / "DECISIONS.md"

    app = FastAPI(
        title="VN AI Office Command Center",
        version="3.0.0",
        description="Trung tâm Điều hành Văn phòng AI Đa Phòng Ban trên Claude Ultra 20x",
    )
    app.state.store = store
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
        return {**res, "decisions": list_decisions(decisions_file)}

    @app.post("/api/memory/recall")
    def api_memory_recall(req: RecallRequest) -> dict[str, Any]:
        return store.recall(
            query=req.query,
            department=req.department,
            as_of=req.as_of or None,
            limit=req.limit,
            include_history=req.include_history,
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
        )
        if not res.get("ok"):
            raise HTTPException(status_code=400, detail=res.get("error", "Memory write rejected"))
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

    return app
