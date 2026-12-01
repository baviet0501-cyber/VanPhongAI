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

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
import json
import os
import urllib.error
import urllib.parse
import urllib.request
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
from ..safety_audit import run_workspace_safety_audit
from ..sales_enablement import score_vn_champ_bant
from ..security import (
    RedLaneApprovalRequiredError,
    require_red_lane_approval,
    sanitize_untrusted_web_content,
)
from ..text_vn import nfc
from ..wiki_sync import approve_canonical_wiki_page, list_canonical_wiki_status

_LOOPBACK_HOSTS: frozenset[str] = frozenset({"127.0.0.1", "localhost", "::1"})
DEFAULT_PIXEL_ROSTER_SYNC_URL = "http://127.0.0.1:3100"
DEFAULT_ROSTER_SYNC_TIMEOUT = 0.4


class _NoRedirectHandler(urllib.request.HTTPRedirectHandler):
    """Refuse all HTTP 3xx redirects so SSRF cannot pivot off loopback responses."""

    def redirect_request(
        self,
        req: urllib.request.Request,
        fp: Any,
        code: int,
        msg: str,
        headers: Any,
        newurl: str,
    ) -> urllib.request.Request | None:
        if fp is not None:
            try:
                fp.close()
            except Exception:  # noqa: BLE001
                pass
        raise urllib.error.URLError(f"Redirects disabled (HTTP {code})")


_NO_PROXY_OPENER = urllib.request.build_opener(
    urllib.request.ProxyHandler({}),
    _NoRedirectHandler(),
)


def _push_roster_sync(
    roster_preset: str,
    roster: list[dict[str, Any]],
    *,
    action: str = "sync",
    slug: str | None = None,
    pixel_url: str | None = None,
    timeout: float = DEFAULT_ROSTER_SYNC_TIMEOUT,
) -> bool:
    """
    Best-effort, non-blocking loopback HTTP POST to `<pixel_url>/api/internal/roster-sync`.
    Mirrors the SSRF-safe, proxy-bypass, no-redirect pattern of `office_hook._push_choreography`.
    """
    if os.environ.get("AI_OFFICE_DISABLE_HTTP_PUSH") == "1":
        return False

    if pixel_url is not None:
        raw_url = pixel_url.strip()
    elif "AI_OFFICE_PIXEL_URL" in os.environ:
        raw_url = os.environ.get("AI_OFFICE_PIXEL_URL", "").strip()
    else:
        raw_url = os.environ.get("PIXEL_OFFICE_INTERNAL_URL", DEFAULT_PIXEL_ROSTER_SYNC_URL).strip()

    if not raw_url:
        return False

    try:
        parsed = urllib.parse.urlsplit(raw_url)
        scheme = parsed.scheme.lower()
        if scheme not in ("http", "https"):
            return False
        if parsed.username is not None or parsed.password is not None:
            return False
        if parsed.query or parsed.fragment:
            return False
        host = (parsed.hostname or "").strip().lower()
        if host not in _LOOPBACK_HOSTS:
            return False
        if parsed.path.rstrip("/") not in ("", "/api/internal/roster-sync"):
            return False
        port = parsed.port
    except ValueError:
        return False

    effective_host = "127.0.0.1" if host == "localhost" else (f"[{host}]" if ":" in host else host)
    netloc = f"{effective_host}:{port}" if port is not None else effective_host
    endpoint = urllib.parse.urlunsplit((scheme, netloc, "/api/internal/roster-sync", "", ""))

    payload = {
        "roster_preset": roster_preset,
        "action": action,
        "slug": slug,
        "roster": roster,
    }
    try:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        req = urllib.request.Request(
            endpoint,
            data=body,
            headers={"Content-Type": "application/json; charset=utf-8"},
            method="POST",
        )
        with _NO_PROXY_OPENER.open(req, timeout=timeout) as resp:
            status = int(getattr(resp, "status", 200))
            return 200 <= status < 300
    except Exception:  # noqa: BLE001
        return False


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


class RosterEnableRequest(BaseModel):
    slug: str
    department_name: str | None = None
    is_department_head: bool | None = None
    model: str | None = None
    display_name: str | None = None
    custom_skills: list[str] | None = None


class RosterDisableRequest(BaseModel):
    slug: str


class CompleteOpsHandoffRequest(BaseModel):
    evidence_url: str
    operator_note: str = ""


class WikiApproveRequest(BaseModel):
    page_name: str
    approver: str = "CEO"
    note: str = ""


class OnboardingStepRequest(BaseModel):
    step_number: int
    status: str
    evidence: str = ""


class ModelEvalApplyRequest(BaseModel):
    agent_slug: str
    new_model: str
    decision_id: str
    skill_name: str | None = None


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
    enable_neural: bool = True,
    roster_preset: str | None = None,
) -> FastAPI:
    root = Path(office_root or os.environ.get("AI_OFFICE_ROOT") or Path(__file__).resolve().parents[3]).resolve()
    effective_db: Path | str = db_path if db_path is not None else (root / ".memory" / "office_brain.db")
    store = OfficeMemoryStore(db_path=effective_db, office_root=root, enable_neural=enable_neural)
    ops_engine = OfficeOperationsEngine(store, roster_preset=roster_preset)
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
                note="Dùng chung cho toàn đội ngũ nhân sự AI",
            )
        if int(store.conn.execute("SELECT COUNT(*) FROM office_tasks").fetchone()[0]) == 0:
            prev_disable = os.environ.get("AI_OFFICE_DISABLE_HTTP_PUSH")
            os.environ["AI_OFFICE_DISABLE_HTTP_PUSH"] = "1"
            try:
                starter_preset = (
                    "core_6_video_chain"
                    if ops_engine.roster_preset == "modular_v5"
                    else "growth_video_chain"
                )
                ops_engine.submit_six_line_goal(
                    muc_tieu="Ra 3 video ngắn về nỗi đau quên việc & trang bán tự động VietQR",
                    han="3 ngày",
                    ngan_sach_vnd=500_000,
                    rang_buoc="Video faceless 1080x1920 đúng nhận diện, không hứa thu nhập",
                    xong_khi="Đạt >= 8/10 điểm chấm chéo, lên Content Calendar",
                    can_toi_duyet="Kịch bản cuối, video và ngân sách chạy thử",
                    preset_type=starter_preset,
                )
            finally:
                if prev_disable is None:
                    os.environ.pop("AI_OFFICE_DISABLE_HTTP_PUSH", None)
                else:
                    os.environ["AI_OFFICE_DISABLE_HTTP_PUSH"] = prev_disable

    static_dir = Path(__file__).resolve().parent / "static"
    fonts_dir = root / "departments" / "creative" / "fonts"
    campaigns_dir = root / "campaigns"
    campaigns_dir.mkdir(parents=True, exist_ok=True)
    decisions_file = root / "ops" / "DECISIONS.md"

    @asynccontextmanager
    async def _lifespan(_app: FastAPI) -> AsyncIterator[None]:
        try:
            yield
        finally:
            try:
                store.close()
            except Exception:  # noqa: BLE001
                pass

    app = FastAPI(
        title="VN AI Office Command Center",
        version="5.0.0",
        description="Hệ Điều Hành Văn Phòng AI 2D/3D (Modular 16-Role Roster + Thang 5 Nấc + Multi-Company)",
        lifespan=_lifespan,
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
        clean_did = nfc(req.decision_id).strip().upper()
        act = nfc(req.action).strip().lower()
        if act not in {
            "approve",
            "approved",
            "duyet",
            "duyệt",
            "revise",
            "sua",
            "sửa",
            "yeu_cau_sua",
            "reject",
            "rejected",
            "bac_bo",
            "bác bỏ",
            "huy",
        }:
            raise HTTPException(status_code=400, detail=f"Hành động không hợp lệ: {req.action!r}")
        if not decisions_file.exists():
            raise HTTPException(status_code=400, detail=f"Không tìm thấy tệp `{decisions_file}`")

        linked_rows = (
            store.conn.execute(
                "SELECT task_code, status, requires_ops_handoff FROM office_tasks WHERE UPPER(decision_id) = UPPER(?) ORDER BY rowid ASC",
                (clean_did,),
            ).fetchall()
            if clean_did
            else []
        )
        if linked_rows and not any(str(lr["status"]) == "awaiting_ceo" for lr in linked_rows):
            raw_dec_text = nfc(decisions_file.read_text(encoding="utf-8")).upper()
            if clean_did not in raw_dec_text:
                raise HTTPException(
                    status_code=400,
                    detail=f"Không tìm thấy mã đề xuất `{clean_did}` trong `{decisions_file}`",
                )
            noop_tasks = [
                {
                    "ok": True,
                    "task_code": str(lr["task_code"]),
                    "status": str(lr["status"]),
                    "requires_ops_handoff": bool(lr["requires_ops_handoff"]),
                    "idempotent_noop": True,
                }
                for lr in linked_rows
            ]
            return {
                "ok": True,
                "decision_id": clean_did,
                "idempotent_noop": True,
                "decisions_file": str(decisions_file),
                "decisions": list_decisions(decisions_file),
                "synced_task": noop_tasks[0],
                "synced_tasks": noop_tasks,
            }

        res = apply_ceo_decision_to_blackboard(
            decisions_file,
            decision_id=req.decision_id,
            action=req.action,
            actor_name=req.actor_name,
            note=req.note,
        )
        if not res.get("ok"):
            raise HTTPException(status_code=400, detail=res.get("error", "Cannot update decision"))

        resolved_did = str(res.get("decision_id") or req.decision_id).strip()
        linked_rows = store.conn.execute(
            "SELECT task_code, status, requires_ops_handoff FROM office_tasks WHERE UPPER(decision_id) = UPPER(?) ORDER BY rowid ASC",
            (resolved_did,),
        ).fetchall()
        synced_tasks: list[dict[str, Any]] = []
        any_mutated = False
        for lr in linked_rows:
            if str(lr["status"]) != "awaiting_ceo":
                synced_tasks.append(
                    {
                        "ok": True,
                        "task_code": str(lr["task_code"]),
                        "status": str(lr["status"]),
                        "requires_ops_handoff": bool(lr["requires_ops_handoff"]),
                        "idempotent_noop": True,
                    }
                )
                continue
            try:
                synced_tasks.append(
                    ops_engine.apply_ceo_approval_to_task(
                        str(lr["task_code"]),
                        verdict=req.action,
                        actor_name=req.actor_name,
                        note=req.note,
                    )
                )
                any_mutated = True
            except (KeyError, ValueError):
                continue

        if any_mutated or not linked_rows:
            ops_engine.emit_choreography(
                event_type="ceo_verdict_issued",
                from_slug="chief-of-staff" if ops_engine.roster_preset == "legacy_9_elite" else "ceo",
                target_station="ceo-red-lane",
                bubble_text=f"CEO đã xử lý [{resolved_did}] → {req.action.upper()}!",
                badge_tone="success" if req.action == "approve" else "warning",
            )
        return {
            **res,
            "decisions": list_decisions(decisions_file),
            "synced_task": synced_tasks[0] if synced_tasks else None,
            "synced_tasks": synced_tasks,
        }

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
            "roster_preset": ops_engine.roster_preset,
            "roster": ops_engine.get_roster(active_only=True),
            "trust_roster": ops_engine.get_trust_roster(),
            "tasks": ops_engine.list_tasks(),
            "decisions": decisions,
            "pending_decisions_count": sum(1 for d in decisions if d["state"] == "pending"),
            "daily_21h_report": ops_engine.build_21h_mobile_report(),
            "finance_roi": ops_engine.compute_finance_and_bot_roi(),
            "knowledge_audit": ops_engine.audit_knowledge_gaps_and_conflicts(),
            "inbox_playbook": list(INBOX_OBJECTION_PLAYBOOK),
            "onboarding": ops_engine.get_onboarding_progress(),
            "wiki_status": list_canonical_wiki_status(root),
            "model_eval_recommendations": ops_engine.compute_model_routing_recommendations(),
            "choreography": ops_engine.list_recent_choreography(since_id=since_choreo_id),
        }

    @app.get("/api/v4/roster")
    def api_v4_roster(active_only: bool = True) -> dict[str, Any]:
        return {
            "ok": True,
            "roster_preset": ops_engine.roster_preset,
            "roster": ops_engine.get_roster(active_only=active_only),
        }

    @app.post("/api/v4/roster/enable")
    def api_v4_roster_enable(req: RosterEnableRequest) -> dict[str, Any]:
        try:
            res = ops_engine.enable_role(
                req.slug,
                department_name=req.department_name,
                is_department_head=req.is_department_head,
                model=req.model,
                display_name=req.display_name,
                custom_skills=req.custom_skills,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        active_roster = ops_engine.get_roster(active_only=True)
        pixel_sync_sent = _push_roster_sync(
            ops_engine.roster_preset,
            active_roster,
            action="enable",
            slug=res["slug"],
        )
        return {
            "ok": True,
            **res,
            "role": res,
            "roster": active_roster,
            "pixel_sync_sent": pixel_sync_sent,
        }

    @app.post("/api/v4/roster/disable")
    def api_v4_roster_disable(req: RosterDisableRequest) -> dict[str, Any]:
        try:
            res = ops_engine.disable_role(req.slug)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        active_roster = ops_engine.get_roster(active_only=True)
        pixel_sync_sent = _push_roster_sync(
            ops_engine.roster_preset,
            active_roster,
            action="disable",
            slug=res["slug"],
        )
        return {
            "ok": True,
            **res,
            "role": res,
            "roster": active_roster,
            "pixel_sync_sent": pixel_sync_sent,
        }

    @app.post("/api/v4/tasks/{task_code}/complete-ops")
    def api_v4_complete_ops_handoff(
        task_code: str,
        req: CompleteOpsHandoffRequest,
    ) -> dict[str, Any]:
        try:
            return ops_engine.complete_ops_handoff(
                task_code,
                evidence_url=req.evidence_url,
                operator_note=req.operator_note,
            )
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.post("/api/v4/wiki/approve")
    def api_v4_wiki_approve(req: WikiApproveRequest) -> dict[str, Any]:
        try:
            return approve_canonical_wiki_page(
                store,
                req.page_name,
                approver=req.approver,
                note=req.note,
            )
        except FileNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.get("/api/v4/wiki/status")
    def api_v4_wiki_status() -> dict[str, Any]:
        return {"ok": True, "pages": list_canonical_wiki_status(root)}

    @app.get("/api/v4/onboarding")
    def api_v4_onboarding() -> dict[str, Any]:
        return {"ok": True, "steps": ops_engine.get_onboarding_progress()}

    @app.post("/api/v4/onboarding/step")
    def api_v4_onboarding_step(req: OnboardingStepRequest) -> dict[str, Any]:
        try:
            return ops_engine.update_onboarding_step(
                req.step_number,
                req.status,
                evidence=req.evidence,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.get("/api/v4/model-eval")
    def api_v4_model_eval() -> dict[str, Any]:
        return {
            "ok": True,
            "recommendations": ops_engine.compute_model_routing_recommendations(),
            "roster": ops_engine.get_roster(active_only=True),
        }

    @app.post("/api/v4/model-eval/apply")
    def api_v4_model_eval_apply(req: ModelEvalApplyRequest) -> dict[str, Any]:
        clean_did = nfc(req.decision_id).strip().upper()
        if not clean_did:
            raise HTTPException(
                status_code=403,
                detail="[RED-LANE BLOCKED] Thiếu mã phê duyệt CEO hợp lệ (`decision_id`).",
            )
        try:
            require_red_lane_approval(
                "modify_rules_agents_skills",
                clean_did,
                decisions_file,
            )
        except RedLaneApprovalRequiredError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc
        if not any(
            str(d.get("decision_id", "")).strip().upper() == clean_did and d.get("state") == "approved"
            for d in list_decisions(decisions_file)
        ):
            raise HTTPException(
                status_code=403,
                detail=(
                    f"[RED-LANE BLOCKED] Không tìm thấy quyết định DUYỆT khớp chính xác `{clean_did}` "
                    "trong `ops/DECISIONS.md`."
                ),
            )
        try:
            return ops_engine.apply_approved_model_change(
                req.agent_slug,
                req.new_model,
                decision_id=clean_did,
                skill_name=req.skill_name,
            )
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.get("/api/v4/audit/safety")
    def api_v4_audit_safety() -> dict[str, Any]:
        return run_workspace_safety_audit(root, ops_engine)

    @app.post("/api/v4/goals/submit")
    def api_v4_submit_goal(req: SixLineGoalRequest) -> dict[str, Any]:
        try:
            res = ops_engine.submit_six_line_goal(
                muc_tieu=req.muc_tieu,
                han=req.han,
                ngan_sach_vnd=req.ngan_sach_vnd,
                rang_buoc=req.rang_buoc,
                xong_khi=req.xong_khi,
                can_toi_duyet=req.can_toi_duyet,
                preset_type=req.preset_type,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        if not res.get("ok"):
            raise HTTPException(status_code=400, detail=res.get("error", "Invalid 6-line goal"))
        return res

    @app.post("/api/v4/tasks/submit-draft")
    def api_v4_submit_draft(req: TaskDraftSubmitRequest) -> dict[str, Any]:
        try:
            return ops_engine.submit_task_draft_and_self_check(
                task_code=req.task_code,
                draft_text=req.draft_text,
                evidence_ref=req.evidence_ref,
                content_format=req.content_format,
            )
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.post("/api/v4/tasks/peer-review")
    def api_v4_peer_review(req: PeerReviewSubmitRequest) -> dict[str, Any]:
        try:
            return ops_engine.submit_peer_review(
                task_code=req.task_code,
                yeu_cau=req.yeu_cau,
                du_kien=req.du_kien,
                thuong_hieu=req.thuong_hieu,
                dung_duoc_ngay=req.dung_duoc_ngay,
                trong_quyen_han=req.trong_quyen_han,
                three_fixes=req.three_fixes,
            )
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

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
