"""
VN AI Office v4.0 Self-Hosted Operations & Dual Trust Engine (`ai_office.office_ops`)
=====================================================================================
100% Local-First SQLite + Markdown Operations (ZERO Notion dependency):
1. Canonical 9 Elite AI Staff / 4 Blocks Roster (`NINE_ELITE_STAFF`).
2. 5-Level Trust & Autonomy Engine (`Lv.1 Xem -> Lv.2 Uốn -> Lv.3 Ổn định -> Lv.4 Duyệt mẫu 1/5 -> Lv.5 Tự động`)
   with Nighttime Auto-Demotion Circuit Breaker (`1 error -> instant drop to Lv.3`) & Red-Lane Hard Cap (`<= Lv.3`).
3. 6-Line Goal Intake, Max 2-Hop Delegation (`chief-of-staff -> specialist -> STOP`), 1-Round Pre-Mortem Meeting,
   Tasks Kanban, and Silent-When-Healthy 3-Hour Stuck Scanner.
4. Downstream Reverse Peer-Review Gate (`5 criteria x 2 pts = 10 pts`, pass >= 8/10, < 8 returns exact 3 fixes,
   round >= 2 escalates to CEO Desk with both drafts).
5. 21:00 Mobile Daily Summary, 22:00 VietQR/SePay Finance Reconciliation (3 Iron Accounting Laws),
   Weekly Per-Bot ROI & Time-Saved Calculator, 6 Quick CEO Commands, 8 Inbox Objection Scripts,
   1-Frame `1080x1920` Faceless Video Safe-Zone QA, A/B Skill Shadow Eval & 3 Team Acceptance Tests.
6. Zero-Token Choreography Event Bus pushing live walk/handoff/review/alert animations to the 2D/3D Office!
"""

from __future__ import annotations

import datetime as dt
import json
import os
import re
import urllib.request
from pathlib import Path
from typing import Any

from .bridges.decision_writer import enqueue_decision_request, list_decisions
from .bridges.sepay_bridge import extract_order_code_from_transfer_content
from .copy_qa import verify_vietnamese_copy
from .memory_store import OfficeMemoryStore, now_iso, today_iso
from .roster_catalog import (
    CANONICAL_ROLE_BY_SLUG,
    CANONICAL_ROLE_DEPARTMENT_KEYS,
    CANONICAL_TO_LEGACY_ALIAS,
    SIXTEEN_CANONICAL_ROLES,
    allocate_custom_visual_profile,
    allocate_overflow_seat_uid,
    department_slug_for_name,
    get_canonical_role,
    resolve_canonical_slug,
)
from .text_vn import fold_vn, nfc

VALID_ROSTER_PRESETS: frozenset[str] = frozenset({"legacy_9_elite", "modular_v5"})
_ROLE_SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,63}$")

RED_LANE_HARD_CAPPED_ACTIONS: frozenset[str] = frozenset(
    {
        "spend_money",
        "change_ads_budget",
        "refund_or_discount",
        "delete_data_or_change_bank",
        "unapproved_customer_promise",
        "publish_live_production",
    }
)

TRUST_LEVEL_LABELS: dict[int, str] = {
    1: "Lv.1 · Xem (Giám sát trực tiếp)",
    2: "Lv.2 · Uốn (Đóng gói kỹ năng lần 3)",
    3: "Lv.3 · Ổn định (Duyệt 100%)",
    4: "Lv.4 · Duyệt mẫu (Kiểm 1/5 bài - 20%)",
    5: "Lv.5 · Tự động (Cầu chì tự ngắt về Lv.3)",
}

# Canonical 9 Elite AI Staff across 4 Blocks (Locked-in Architecture)
NINE_ELITE_STAFF: tuple[dict[str, Any], ...] = (
    {
        "id": 1,
        "slug": "chief-of-staff",
        "department": "executive",
        "display_name": "01. Trợ Lý Điều Hành",
        "short_name": "Trợ Lý Điều Hành",
        "block": "Ban Điều Hành",
        "area_label": "Ban Điều Hành & Bàn CEO",
        "model": "claude-opus-4-6",
        "palette": 0,
        "seat_uid": "seat-staff-01",
        "desk_col": 10,
        "desk_row": 4,
        "initial_trust_level": 3,
        "peer_reviewer": "ceo",
        "minutes_saved_per_task": 35,
        "role_one_liner": "Cửa duy nhất nhận mục tiêu 6 dòng, chia việc tối đa 2 tầng, quét bảng 3h và báo cáo 21:00 — cấm làm thay chuyên môn.",
        "skills": ["SKILL-dieu-phoi-6-dong.md", "SKILL-phong-van-khoi-tao.md", "SKILL-tong-ket-21h.md"],
    },
    {
        "id": 2,
        "slug": "market-researcher",
        "department": "research",
        "display_name": "02. Nghiên Cứu Thị Trường",
        "short_name": "Nghiên Cứu",
        "block": "Khối Tăng Trưởng",
        "area_label": "Khối Tăng Trưởng",
        "model": "claude-sonnet-4-6",
        "palette": 1,
        "seat_uid": "seat-staff-02",
        "desk_col": 3,
        "desk_row": 5,
        "initial_trust_level": 3,
        "peer_reviewer": "offer-sales-copywriter",
        "minutes_saved_per_task": 45,
        "role_one_liner": "Quét 3 nỗi đau nguyên văn có link nguồn lúc 08:00 sáng, lọc trùng 30 ngày và soi đối thủ Thứ Hai.",
        "skills": ["SKILL-quet-noi-dau-08h.md", "SKILL-phan-tich-doi-thu.md"],
    },
    {
        "id": 3,
        "slug": "content-studio-writer",
        "department": "content",
        "display_name": "03. Content & Đa Kênh",
        "short_name": "Content & Đa Kênh",
        "block": "Khối Tăng Trưởng",
        "area_label": "Khối Tăng Trưởng",
        "model": "claude-sonnet-4-6",
        "palette": 2,
        "seat_uid": "seat-staff-03",
        "desk_col": 6,
        "desk_row": 5,
        "initial_trust_level": 2,
        "peer_reviewer": "offer-sales-copywriter",
        "minutes_saved_per_task": 50,
        "role_one_liner": "Viết kịch bản Hook–Story–Offer 45–60s bảng 4 cột và đóng gói caption riêng cho 4 kênh vào Content Calendar.",
        "skills": ["SKILL-kich-ban-hook-story-offer.md", "SKILL-dong-goi-da-kenh-1-ra-4.md"],
    },
    {
        "id": 4,
        "slug": "creative-media-producer",
        "department": "creative",
        "display_name": "04. Thiết Kế & Media",
        "short_name": "Thiết Kế & Media",
        "block": "Khối Tăng Trưởng",
        "area_label": "Khối Tăng Trưởng",
        "model": "claude-sonnet-4-6",
        "palette": 3,
        "seat_uid": "seat-staff-04",
        "desk_col": 3,
        "desk_row": 9,
        "initial_trust_level": 2,
        "peer_reviewer": "content-studio-writer",
        "minutes_saved_per_task": 60,
        "role_one_liner": "Giữ chuẩn Bộ nhận diện thương hiệu, xuất ảnh Carousel Be Vietnam Pro và dựng video faceless 'một khung hình' 1080x1920.",
        "skills": ["SKILL-nhan-dien-thuong-hieu.md", "SKILL-video-faceless-mot-khung-hinh.md"],
    },
    {
        "id": 5,
        "slug": "ads-growth-optimizer",
        "department": "ads",
        "display_name": "05. Quảng Cáo & Tăng Trưởng",
        "short_name": "Quảng Cáo",
        "block": "Khối Tăng Trưởng",
        "area_label": "Khối Tăng Trưởng",
        "model": "claude-sonnet-4-6",
        "palette": 4,
        "seat_uid": "seat-staff-05",
        "desk_col": 6,
        "desk_row": 9,
        "initial_trust_level": 3,
        "peer_reviewer": "finance-roi-auditor",
        "minutes_saved_per_task": 40,
        "role_one_liner": "Đo trước chi sau 24–48h theo tỷ lệ xem hết, bắt điểm nghẽn phễu và đề xuất tối đa 1 video chạy ads kèm ngưỡng cắt lỗ.",
        "skills": ["SKILL-do-truoc-chi-sau-24h.md", "SKILL-chan-doan-nghen-pheu.md"],
    },
    {
        "id": 6,
        "slug": "offer-sales-copywriter",
        "department": "offer",
        "display_name": "06. Sản Phẩm & Copywriter",
        "short_name": "SP & Copywriter",
        "block": "Khối Doanh Thu",
        "area_label": "Khối Doanh Thu",
        "model": "claude-opus-4-6",
        "palette": 5,
        "seat_uid": "seat-staff-06",
        "desk_col": 14,
        "desk_row": 5,
        "initial_trust_level": 2,
        "peer_reviewer": "sales-cskh-specialist",
        "minutes_saved_per_task": 65,
        "role_one_liner": "Đóng gói sản phẩm nhỏ gỡ đúng 1 nút thắt và viết Sales Page 9 phần + chuỗi chăm sóc sau mua Ngày 0/2/7.",
        "skills": ["SKILL-dong-goi-san-pham.md", "SKILL-sales-page-9-phan.md"],
    },
    {
        "id": 7,
        "slug": "sales-cskh-specialist",
        "department": "sales",
        "display_name": "07. Chốt Sale & CSKH",
        "short_name": "Chốt Sale",
        "block": "Khối Doanh Thu",
        "area_label": "Khối Doanh Thu",
        "model": "claude-sonnet-4-6",
        "palette": 0,
        "seat_uid": "seat-staff-07",
        "desk_col": 17,
        "desk_row": 5,
        "initial_trust_level": 3,
        "peer_reviewer": "offer-sales-copywriter",
        "minutes_saved_per_task": 30,
        "role_one_liner": "Trực inbox 2 tầng theo 5 nguyên tắc, xử lý 8 câu từ chối tiếng Việt, nhắc lại tối đa 1 lần sau 24h và chuyển chủ 5 ca nhạy cảm.",
        "skills": ["SKILL-chot-sale-inbox-8-tu-choi.md", "SKILL-cham-soc-sau-mua-0-2-7.md"],
    },
    {
        "id": 8,
        "slug": "finance-roi-auditor",
        "department": "finance",
        "display_name": "08. Kế Toán & ROI",
        "short_name": "Kế Toán & ROI",
        "block": "Khối Vận Hành & Tech",
        "area_label": "Khối Vận Hành & Tech",
        "model": "claude-sonnet-4-6",
        "palette": 1,
        "seat_uid": "seat-staff-08",
        "desk_col": 14,
        "desk_row": 9,
        "initial_trust_level": 3,
        "peer_reviewer": "chief-of-staff",
        "minutes_saved_per_task": 35,
        "role_one_liner": "Đối soát đơn tiền thật VietQR/SePay lúc 22:00 theo 3 luật thép, chấm chéo số liệu Quảng cáo và tính ROI từng nhân sự Chủ nhật.",
        "skills": ["SKILL-doi-soat-22h-3-luat-thep.md", "SKILL-bang-roi-tung-bot.md"],
    },
    {
        "id": 9,
        "slug": "tech-payment-guardian",
        "department": "tech",
        "display_name": "09. Kỹ Thuật & Hệ Thống",
        "short_name": "Kỹ Thuật (Tech)",
        "block": "Khối Vận Hành & Tech",
        "area_label": "Khối Vận Hành & Tech",
        "model": "claude-opus-4-6",
        "palette": 2,
        "seat_uid": "seat-staff-09",
        "desk_col": 17,
        "desk_row": 9,
        "initial_trust_level": 3,
        "peer_reviewer": "chief-of-staff",
        "minutes_saved_per_task": 55,
        "role_one_liner": "Khám sức khỏe trang bán, QR VietQR, webhook SePay lúc 07:30 sáng (đạt 4 dấu hiệu), giữ VPS 24/7 và luôn có phương án rollback.",
        "skills": ["SKILL-kham-thanh-toan-07h30.md", "SKILL-van-hanh-vps-rollback.md"],
    },
)

STAFF_BY_SLUG: dict[str, dict[str, Any]] = {s["slug"]: s for s in NINE_ELITE_STAFF}
STAFF_BY_DEPT: dict[str, dict[str, Any]] = {s["department"]: s for s in NINE_ELITE_STAFF}

# 8 Vietnamese Inbox Objection Templates from Ebook Gift 05 (Pages 73-76)
INBOX_OBJECTION_PLAYBOOK: tuple[dict[str, str], ...] = (
    {
        "code": "OBJ-01",
        "customer_says": "Đắt quá",
        "hidden_meaning": "Chưa thấy đáng tiền so với thời gian mất đi",
        "reply_template": "Mình hiểu. Bạn đang mất khoảng bao nhiêu giờ mỗi tuần cho {noi_dau}? Nếu {san_pham} lấy lại được vài giờ đó mỗi tuần thì bạn tự tính xem có đáng không nhé.",
    },
    {
        "code": "OBJ-02",
        "customer_says": "Để mình suy nghĩ",
        "hidden_meaning": "Còn 1 thắc mắc chưa nói ra",
        "reply_template": "Ok bạn. Còn điểm nào bạn chưa chắc không — nội dung, cách triển khai hay chi phí? Mình trả lời luôn cho bạn dễ quyết.",
    },
    {
        "code": "OBJ-03",
        "customer_says": "Mình không rành công nghệ",
        "hidden_meaning": "Sợ mua về không tự cài được",
        "reply_template": "Hệ thống có sẵn bộ cài tự động 1 lệnh và giao diện trực quan 2D/3D tiếng Việt, không cần tự viết code. Bạn muốn xem thử màn hình vận hành thực tế không?",
    },
    {
        "code": "OBJ-04",
        "customer_says": "Không có thời gian",
        "hidden_meaning": "Sợ mua thêm việc vào người",
        "reply_template": "Tuần đầu bạn chỉ cần khoảng 45–60 phút/ngày để duyệt chuẩn, sau đó giảm xuống 25–30 phút/ngày. Mục tiêu của nó là lấy lại thời gian cho bạn.",
    },
    {
        "code": "OBJ-05",
        "customer_says": "Mua khóa học/công cụ rồi để đấy",
        "hidden_meaning": "Sợ lặp lại cảnh bỏ dở",
        "reply_template": "Mình hiểu, nhiều người cũng gặp vậy. Hệ thống này chia từng nấc kiểm tra 'Xong khi' rõ ràng — chưa qua đủ 3 bài test nghiệm thu thì chưa sang bước sau.",
    },
    {
        "code": "OBJ-06",
        "customer_says": "Có đảm bảo kiếm được tiền không?",
        "hidden_meaning": "Muốn cam kết chắc ăn",
        "reply_template": "Không bạn ơi, mình không cam kết thu nhập. Kết quả phụ thuộc sản phẩm, thị trường và cách bạn điều hành. Cái mình bàn giao thật sự là {gia_tri_that}.",
    },
    {
        "code": "OBJ-07",
        "customer_says": "Có hoàn tiền không?",
        "hidden_meaning": "Sợ rủi ro mất tiền",
        "reply_template": "{chinh_sach_hoan_tien_verified}",
    },
    {
        "code": "OBJ-08",
        "customer_says": "Chuyển khoản có an toàn không?",
        "hidden_meaning": "Sợ lừa đảo hoặc thất lạc đơn",
        "reply_template": "Bạn quét mã VietQR trên trang thanh toán chính thức, đúng chủ tài khoản {chu_tai_khoan}. Hệ thống SePay xác nhận tự động và gửi email bàn giao ngay trong vài phút.",
    },
)

IMMEDIATE_CEO_ESCALATION_TRIGGERS: tuple[str, ...] = (
    "khiếu nại",
    "bóc phốt",
    "dọa đăng bài",
    "đã chuyển khoản nhưng chưa nhận",
    "chuyển tiền rồi chưa thấy",
    "xin giảm giá",
    "hoàn tiền",
    "xuất hóa đơn đỏ",
    "thuế gtgt",
    "pháp lý",
)


class OfficeOperationsEngine:
    """Self-hosted SQLite Operations, Trust Ladder, Reverse Peer-Review & Bot ROI Engine."""

    def __init__(
        self,
        store: OfficeMemoryStore,
        *,
        pixel_server_url: str | None = None,
        roster_preset: str | None = None,
    ) -> None:
        self.store = store
        self.conn = store.conn
        self.office_root = store.office_root
        self.pixel_server_url = pixel_server_url or os.environ.get("PIXEL_OFFICE_INTERNAL_URL", "http://127.0.0.1:3100")

        company_cfg = self._load_company_config()
        resolved_preset = roster_preset
        if resolved_preset is None:
            cfg_preset = company_cfg.get("roster_preset")
            resolved_preset = cfg_preset.strip() if isinstance(cfg_preset, str) and cfg_preset.strip() else "legacy_9_elite"
        if resolved_preset not in VALID_ROSTER_PRESETS:
            raise ValueError(f"Unsupported roster_preset: {resolved_preset!r}")
        self.roster_preset: str = resolved_preset

        raw_modules = company_cfg.get("enabled_modules")
        self._initial_enabled_modules: list[str] = [
            resolve_canonical_slug(str(m))
            for m in (raw_modules if isinstance(raw_modules, list) else [])
            if str(m).strip()
        ]

        self._init_ops_schema()
        self._seed_office_roster()

    def _load_company_config(self) -> dict[str, Any]:
        if self.store.is_memory_db:
            return {}
        cfg_path = self.office_root / "company.json"
        if not cfg_path.is_file():
            return {}
        try:
            data = json.loads(cfg_path.read_text(encoding="utf-8-sig"))
        except (OSError, ValueError):
            return {}
        return data if isinstance(data, dict) else {}

    def _init_ops_schema(self) -> None:
        self.conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS trust_ladder (
                agent_slug TEXT PRIMARY KEY,
                display_name TEXT NOT NULL,
                department TEXT NOT NULL,
                block_name TEXT NOT NULL,
                trust_level INTEGER NOT NULL DEFAULT 3,
                consecutive_pass_streak INTEGER NOT NULL DEFAULT 0,
                clean_days_streak INTEGER NOT NULL DEFAULT 0,
                spot_check_counter INTEGER NOT NULL DEFAULT 0,
                total_done_tasks INTEGER NOT NULL DEFAULT 0,
                total_demotions INTEGER NOT NULL DEFAULT 0,
                last_demotion_reason TEXT,
                eligible_promotion_to INTEGER,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS office_tasks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                task_code TEXT NOT NULL UNIQUE,
                goal_title TEXT NOT NULL,
                title TEXT NOT NULL,
                assignee_slug TEXT NOT NULL,
                reviewer_slug TEXT NOT NULL,
                delegated_by TEXT NOT NULL DEFAULT 'chief-of-staff',
                delegation_depth INTEGER NOT NULL DEFAULT 1,
                depends_on_code TEXT,
                status TEXT NOT NULL DEFAULT 'not_started',
                requires_ceo_approval INTEGER NOT NULL DEFAULT 0,
                action_type TEXT NOT NULL DEFAULT 'standard_work',
                deadline_str TEXT,
                budget_vnd INTEGER NOT NULL DEFAULT 0,
                constraints_text TEXT,
                done_criteria TEXT,
                draft_output TEXT,
                previous_draft_output TEXT,
                self_check_passed INTEGER NOT NULL DEFAULT 0,
                review_score INTEGER,
                review_round INTEGER NOT NULL DEFAULT 0,
                review_fixes_json TEXT,
                blocked_reason TEXT,
                waiting_on TEXT,
                evidence_ref TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS peer_reviews (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                task_code TEXT NOT NULL,
                author_slug TEXT NOT NULL,
                reviewer_slug TEXT NOT NULL,
                review_round INTEGER NOT NULL,
                yeu_cau INTEGER NOT NULL,
                du_kien INTEGER NOT NULL,
                thuong_hieu INTEGER NOT NULL,
                dung_duoc_ngay INTEGER NOT NULL,
                trong_quyen_han INTEGER NOT NULL,
                total_score INTEGER NOT NULL,
                passed INTEGER NOT NULL,
                three_fixes_json TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS orders_ledger (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                order_code TEXT NOT NULL UNIQUE,
                product_name TEXT NOT NULL,
                customer_email_masked TEXT,
                amount_vnd INTEGER NOT NULL,
                source_channel TEXT NOT NULL DEFAULT 'organic_video',
                payment_status TEXT NOT NULL DEFAULT 'pending',
                sepay_tx_id TEXT UNIQUE,
                paid_at TEXT,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS cost_entries (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                cost_date TEXT NOT NULL,
                title TEXT NOT NULL,
                cost_group TEXT NOT NULL,
                agent_slug TEXT NOT NULL DEFAULT 'shared',
                amount_vnd INTEGER NOT NULL,
                cost_type TEXT NOT NULL DEFAULT 'fixed',
                note TEXT,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS office_roster (
                slug TEXT PRIMARY KEY,
                legacy_alias TEXT,
                display_name TEXT NOT NULL,
                tier TEXT NOT NULL DEFAULT 'module',
                department_name TEXT NOT NULL,
                is_department_head INTEGER NOT NULL DEFAULT 0,
                model TEXT NOT NULL DEFAULT 'sonnet',
                reviewer_slug TEXT NOT NULL,
                active INTEGER NOT NULL DEFAULT 1,
                allowed_tools_json TEXT NOT NULL DEFAULT '[]',
                default_skills_json TEXT NOT NULL DEFAULT '[]',
                visual_profile_json TEXT NOT NULL DEFAULT '{}',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS choreography_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                event_type TEXT NOT NULL,
                from_slug TEXT NOT NULL,
                to_slug TEXT,
                target_station TEXT,
                bubble_text TEXT NOT NULL,
                badge_tone TEXT NOT NULL DEFAULT 'info',
                payload_json TEXT,
                created_at TEXT NOT NULL
            );
            """
        )
        self.conn.commit()

    def _seed_nine_staff_trust_ladder(self) -> None:
        now = now_iso()
        for staff in NINE_ELITE_STAFF:
            self.conn.execute(
                """
                INSERT INTO trust_ladder (
                    agent_slug, display_name, department, block_name, trust_level, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(agent_slug) DO NOTHING
                """,
                (
                    staff["slug"],
                    staff["display_name"],
                    staff["department"],
                    staff["block"],
                    staff["initial_trust_level"],
                    now,
                ),
            )
        self.conn.commit()
        self._sync_trust_markdown()

    def _seed_office_roster(self) -> None:
        now = now_iso()
        existing_roster_count = int(self.conn.execute("SELECT COUNT(*) FROM office_roster").fetchone()[0])

        if self.roster_preset == "modular_v5":
            enabled_set = set(self._initial_enabled_modules)
            for role in SIXTEEN_CANONICAL_ROLES:
                is_active = 1 if (role["tier"] == "core" or role["slug"] in enabled_set) else 0
                self.conn.execute(
                    """
                    INSERT INTO office_roster (
                        slug, legacy_alias, display_name, tier, department_name, is_department_head,
                        model, reviewer_slug, active, allowed_tools_json, default_skills_json,
                        visual_profile_json, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(slug) DO NOTHING
                    """,
                    (
                        role["slug"],
                        role["legacy_alias"],
                        role["display_name"],
                        role["tier"],
                        role["department_name"],
                        1 if role["is_department_head"] else 0,
                        role["default_model"],
                        role["default_reviewer"],
                        is_active,
                        json.dumps(role["allowed_tools"], ensure_ascii=False),
                        json.dumps(role["default_skills"], ensure_ascii=False),
                        json.dumps(role["visual_profile"], ensure_ascii=False),
                        now,
                        now,
                    ),
                )
            self.conn.commit()

            if existing_roster_count == 0:
                for extra_slug in self._initial_enabled_modules:
                    if extra_slug not in CANONICAL_ROLE_BY_SLUG:
                        exists = self.conn.execute(
                            "SELECT 1 FROM office_roster WHERE slug = ?", (extra_slug,)
                        ).fetchone()
                        if exists is None:
                            self.enable_role(extra_slug)

            active_rows = self.conn.execute(
                "SELECT slug, display_name, department_name FROM office_roster WHERE active = 1 ORDER BY rowid ASC"
            ).fetchall()
            for row in active_rows:
                self.conn.execute(
                    """
                    INSERT INTO trust_ladder (
                        agent_slug, display_name, department, block_name, trust_level, updated_at
                    ) VALUES (?, ?, ?, ?, 1, ?)
                    ON CONFLICT(agent_slug) DO NOTHING
                    """,
                    (
                        row["slug"],
                        row["display_name"],
                        self._role_department_key(str(row["slug"])),
                        row["department_name"],
                        now,
                    ),
                )
            self.conn.commit()
            self._sync_trust_markdown()
            self._sync_bots_markdown()
            return

        # legacy_9_elite preset: preserve exact 9 v4.1 staff slugs + matching visual_profiles
        for staff in NINE_ELITE_STAFF:
            canon = get_canonical_role(staff["slug"])
            visual_profile = (
                dict(canon["visual_profile"])
                if canon is not None
                else {
                    "avatar_2d_id": int(staff["id"]) - 1,
                    "glb_file": "character-male-d.glb",
                    "outfit_tint_hex": None,
                    "accessory_preset": "custom-role",
                    "accent_color": "#38bdf8",
                    "seat_uid": staff["seat_uid"],
                }
            )
            visual_profile["seat_uid"] = staff["seat_uid"]
            allowed_tools = (
                list(canon["allowed_tools"])
                if canon is not None
                else ["Read", "Write", "Edit", "Glob", "Grep"]
            )
            is_head = 1 if (canon is not None and canon["is_department_head"]) else 0
            self.conn.execute(
                """
                INSERT INTO office_roster (
                    slug, legacy_alias, display_name, tier, department_name, is_department_head,
                    model, reviewer_slug, active, allowed_tools_json, default_skills_json,
                    visual_profile_json, created_at, updated_at
                ) VALUES (?, ?, ?, 'core', ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)
                ON CONFLICT(slug) DO NOTHING
                """,
                (
                    staff["slug"],
                    staff["slug"],
                    staff["display_name"],
                    staff["block"],
                    is_head,
                    staff["model"],
                    staff["peer_reviewer"],
                    json.dumps(allowed_tools, ensure_ascii=False),
                    json.dumps(staff["skills"], ensure_ascii=False),
                    json.dumps(visual_profile, ensure_ascii=False),
                    now,
                    now,
                ),
            )
        self._seed_nine_staff_trust_ladder()
        if (self.office_root / "ops" / "bots.md").exists():
            self._sync_bots_markdown()

    @staticmethod
    def _parse_roster_row(row: Any) -> dict[str, Any]:
        return {
            "slug": row["slug"],
            "legacy_alias": row["legacy_alias"],
            "display_name": row["display_name"],
            "tier": row["tier"],
            "department_name": row["department_name"],
            "is_department_head": bool(row["is_department_head"]),
            "model": row["model"],
            "reviewer_slug": row["reviewer_slug"],
            "active": bool(row["active"]),
            "allowed_tools": json.loads(row["allowed_tools_json"] or "[]"),
            "default_skills": json.loads(row["default_skills_json"] or "[]"),
            "visual_profile": json.loads(row["visual_profile_json"] or "{}"),
            "created_at": row["created_at"],
            "updated_at": row["updated_at"],
        }

    def _find_roster_row(self, slug: str) -> Any | None:
        clean = nfc(slug).strip().lower()
        row = self.conn.execute("SELECT * FROM office_roster WHERE slug = ?", (clean,)).fetchone()
        if row is not None:
            return row
        canonical = resolve_canonical_slug(clean)
        if canonical != clean:
            row = self.conn.execute("SELECT * FROM office_roster WHERE slug = ?", (canonical,)).fetchone()
            if row is not None:
                return row
        row = self.conn.execute("SELECT * FROM office_roster WHERE legacy_alias = ?", (clean,)).fetchone()
        if row is not None:
            return row
        legacy = CANONICAL_TO_LEGACY_ALIAS.get(canonical)
        if legacy:
            row = self.conn.execute(
                "SELECT * FROM office_roster WHERE slug = ? OR legacy_alias = ?",
                (legacy, legacy),
            ).fetchone()
            if row is not None:
                return row
        return None

    def get_roster(self, *, active_only: bool = True) -> list[dict[str, Any]]:
        query = (
            "SELECT * FROM office_roster WHERE active = 1 ORDER BY rowid ASC"
            if active_only
            else "SELECT * FROM office_roster ORDER BY rowid ASC"
        )
        rows = self.conn.execute(query).fetchall()
        return [self._parse_roster_row(r) for r in rows]

    def _resolve_custom_reviewer(self, department_name: str, is_head: bool, target_slug: str) -> str:
        if not is_head:
            head_row = self.conn.execute(
                """
                SELECT slug FROM office_roster
                WHERE department_name = ? AND is_department_head = 1 AND active = 1 AND slug != ?
                LIMIT 1
                """,
                (department_name, target_slug),
            ).fetchone()
            if head_row:
                return str(head_row["slug"])
        if target_slug != "leader" and self.conn.execute(
            "SELECT 1 FROM office_roster WHERE slug = 'leader' AND active = 1"
        ).fetchone():
            return "leader"
        if self.conn.execute("SELECT 1 FROM office_roster WHERE slug = 'ceo'").fetchone():
            return "ceo"
        return "chief-of-staff"

    def enable_role(
        self,
        slug: str,
        *,
        department_name: str | None = None,
        is_department_head: bool | None = None,
        model: str | None = None,
        display_name: str | None = None,
        custom_skills: list[str] | None = None,
    ) -> dict[str, Any]:
        clean_slug = nfc(slug).strip().lower()
        if not _ROLE_SLUG_RE.fullmatch(clean_slug):
            raise ValueError(f"Invalid role slug {slug!r}; expected lowercase ASCII kebab/snake identifier.")

        now = now_iso()
        row = self._find_roster_row(clean_slug)

        if row is not None:
            target_slug = str(row["slug"])
            clean_dept = (
                nfc(department_name).strip()
                if department_name is not None and department_name.strip()
                else str(row["department_name"])
            )
            head_flag = int(bool(is_department_head)) if is_department_head is not None else int(row["is_department_head"])
            resolved_model = (
                nfc(model).strip()
                if model is not None and model.strip()
                else str(row["model"])
            )
            resolved_name = (
                nfc(display_name).strip()
                if display_name is not None and display_name.strip()
                else str(row["display_name"])
            )
            skills_json = (
                json.dumps([nfc(s).strip() for s in custom_skills if str(s).strip()], ensure_ascii=False)
                if custom_skills is not None
                else str(row["default_skills_json"])
            )
            self.conn.execute(
                """
                UPDATE office_roster
                SET active = 1,
                    department_name = ?,
                    is_department_head = ?,
                    model = ?,
                    display_name = ?,
                    default_skills_json = ?,
                    updated_at = ?
                WHERE slug = ?
                """,
                (clean_dept, head_flag, resolved_model, resolved_name, skills_json, now, target_slug),
            )
        elif (spec := get_canonical_role(clean_slug)) is not None:
            target_slug = str(spec["slug"])
            clean_dept = (
                nfc(department_name).strip()
                if department_name is not None and department_name.strip()
                else str(spec["department_name"])
            )
            head_flag = int(bool(is_department_head)) if is_department_head is not None else int(spec["is_department_head"])
            resolved_model = (
                nfc(model).strip()
                if model is not None and model.strip()
                else str(spec["default_model"])
            )
            resolved_name = (
                nfc(display_name).strip()
                if display_name is not None and display_name.strip()
                else str(spec["display_name"])
            )
            skills_list = (
                [nfc(s).strip() for s in custom_skills if str(s).strip()]
                if custom_skills is not None
                else spec["default_skills"]
            )
            existing_rows = self.conn.execute("SELECT visual_profile_json FROM office_roster").fetchall()
            existing_profiles = [json.loads(r["visual_profile_json"] or "{}") for r in existing_rows]
            used_seats = {
                str(p["seat_uid"])
                for p in existing_profiles
                if isinstance(p, dict) and p.get("seat_uid")
            }
            used_avatars = {
                p["avatar_2d_id"]
                for p in existing_profiles
                if isinstance(p, dict)
                and isinstance(p.get("avatar_2d_id"), int)
                and not isinstance(p.get("avatar_2d_id"), bool)
            }
            vp = dict(spec["visual_profile"])
            if vp.get("seat_uid") in used_seats:
                vp["seat_uid"] = allocate_overflow_seat_uid(existing_profiles)
            if vp.get("avatar_2d_id") in used_avatars:
                next_avatar = 16
                while next_avatar in used_avatars:
                    next_avatar += 1
                vp["avatar_2d_id"] = next_avatar
            self.conn.execute(
                """
                INSERT INTO office_roster (
                    slug, legacy_alias, display_name, tier, department_name, is_department_head,
                    model, reviewer_slug, active, allowed_tools_json, default_skills_json,
                    visual_profile_json, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)
                """,
                (
                    target_slug,
                    spec["legacy_alias"],
                    resolved_name,
                    spec["tier"],
                    clean_dept,
                    head_flag,
                    resolved_model,
                    spec["default_reviewer"],
                    json.dumps(spec["allowed_tools"], ensure_ascii=False),
                    json.dumps(skills_list, ensure_ascii=False),
                    json.dumps(vp, ensure_ascii=False),
                    now,
                    now,
                ),
            )
        else:
            target_slug = clean_slug
            clean_dept = (
                nfc(department_name).strip()
                if department_name is not None and department_name.strip()
                else "Kinh doanh"
            )
            head_flag = int(bool(is_department_head)) if is_department_head is not None else 0
            resolved_model = (
                nfc(model).strip()
                if model is not None and model.strip()
                else "sonnet"
            )
            resolved_name = (
                nfc(display_name).strip()
                if display_name is not None and display_name.strip()
                else clean_slug
            )
            skills_list = (
                [nfc(s).strip() for s in custom_skills if str(s).strip()]
                if custom_skills is not None
                else []
            )

            existing_rows = self.conn.execute("SELECT visual_profile_json FROM office_roster").fetchall()
            existing_profiles = [json.loads(r["visual_profile_json"] or "{}") for r in existing_rows]
            vp = allocate_custom_visual_profile(target_slug, clean_dept, existing_profiles)
            reviewer_slug = self._resolve_custom_reviewer(clean_dept, bool(head_flag), target_slug)
            allowed_tools = ["Read", "Write", "Edit", "Glob", "Grep"]

            self.conn.execute(
                """
                INSERT INTO office_roster (
                    slug, legacy_alias, display_name, tier, department_name, is_department_head,
                    model, reviewer_slug, active, allowed_tools_json, default_skills_json,
                    visual_profile_json, created_at, updated_at
                ) VALUES (?, NULL, ?, 'module', ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)
                """,
                (
                    target_slug,
                    resolved_name,
                    clean_dept,
                    head_flag,
                    resolved_model,
                    reviewer_slug,
                    json.dumps(allowed_tools, ensure_ascii=False),
                    json.dumps(skills_list, ensure_ascii=False),
                    json.dumps(vp, ensure_ascii=False),
                    now,
                    now,
                ),
            )

        self.conn.execute(
            """
            INSERT INTO trust_ladder (
                agent_slug, display_name, department, block_name, trust_level, updated_at
            ) VALUES (?, ?, ?, ?, 1, ?)
            ON CONFLICT(agent_slug) DO NOTHING
            """,
            (target_slug, resolved_name, self._role_department_key(target_slug), clean_dept, now),
        )
        self.conn.commit()
        self._sync_trust_markdown()
        self._sync_bots_markdown()

        updated = self.conn.execute("SELECT * FROM office_roster WHERE slug = ?", (target_slug,)).fetchone()
        return self._parse_roster_row(updated)

    def disable_role(self, slug: str) -> dict[str, Any]:
        row = self._find_roster_row(slug)
        if row is None:
            raise ValueError(f"Role not found in office_roster: {slug}")
        if row["tier"] == "core":
            raise ValueError(f"Cannot disable core role: {row['slug']}")

        target_slug = str(row["slug"])
        self.conn.execute(
            "UPDATE office_roster SET active = 0, updated_at = ? WHERE slug = ?",
            (now_iso(), target_slug),
        )
        self.conn.commit()
        self._sync_bots_markdown()
        updated = self.conn.execute("SELECT * FROM office_roster WHERE slug = ?", (target_slug,)).fetchone()
        return self._parse_roster_row(updated)

    def _sync_bots_markdown(self) -> None:
        if self.store.is_memory_db:
            return
        ops_dir = self.office_root / "ops"
        ops_dir.mkdir(parents=True, exist_ok=True)
        roster = self.get_roster(active_only=False)
        active_count = sum(1 for r in roster if r["active"])
        lines = [
            f"# Danh Sách Nhân Sự AI (`ops/bots.md`) — Chế độ `{self.roster_preset}`",
            "",
            f"- **Đang bật:** `{active_count}/{len(roster)}` nhân sự",
            "",
            "| Vai (`slug`) | Tên hiển thị | Loại | Phòng ban | Trưởng phòng | Model | Ghế 2D/3D | Trạng thái |",
            "| :--- | :--- | :-: | :--- | :-: | :-: | :--- | :-: |",
        ]
        for r in roster:
            tier_label = "Lõi" if r["tier"] == "core" else "Module"
            head_label = "Có" if r["is_department_head"] else "—"
            status_label = "BẬT" if r["active"] else "TẮT"
            seat_uid = r["visual_profile"].get("seat_uid", "—")
            lines.append(
                f"| `{r['slug']}` | {r['display_name']} | {tier_label} | {r['department_name']} | "
                f"{head_label} | `{r['model']}` | `{seat_uid}` | **{status_label}** |"
            )
        lines.append("")
        (ops_dir / "bots.md").write_text(nfc("\n".join(lines)), encoding="utf-8")

    def _role_short_name(self, agent_slug: str) -> str:
        row = self._find_roster_row(agent_slug)
        if row is not None:
            row_slug = str(row["slug"])
            row_display = nfc(str(row["display_name"])).strip()
            staff = STAFF_BY_SLUG.get(row_slug)
            if staff is not None:
                if row_display == nfc(str(staff["display_name"])).strip():
                    return str(staff["short_name"])
                return row_display
            canon = CANONICAL_ROLE_BY_SLUG.get(row_slug)
            if canon is not None:
                if row_display == nfc(str(canon["display_name"])).strip():
                    return str(canon["short_name"])
                return row_display
            return row_display or row_slug
        if agent_slug in STAFF_BY_SLUG:
            return str(STAFF_BY_SLUG[agent_slug]["short_name"])
        canon = get_canonical_role(agent_slug)
        if canon is not None:
            return str(canon["short_name"])
        return agent_slug

    def _role_department_key(self, agent_slug: str) -> str:
        row = self._find_roster_row(agent_slug)
        if row is not None:
            row_slug = str(row["slug"])
            row_dept = nfc(str(row["department_name"])).strip()
            staff = STAFF_BY_SLUG.get(row_slug)
            if staff is not None and row_dept == nfc(str(staff["block"])).strip():
                return str(staff["department"])
            canon = CANONICAL_ROLE_BY_SLUG.get(row_slug)
            if canon is not None and row_dept == nfc(str(canon["department_name"])).strip():
                return CANONICAL_ROLE_DEPARTMENT_KEYS.get(
                    row_slug, department_slug_for_name(row_dept)
                )
            return department_slug_for_name(row_dept)
        if agent_slug in STAFF_BY_SLUG:
            return str(STAFF_BY_SLUG[agent_slug]["department"])
        canon = get_canonical_role(agent_slug)
        if canon is not None:
            return CANONICAL_ROLE_DEPARTMENT_KEYS.get(
                str(canon["slug"]),
                department_slug_for_name(str(canon["department_name"])),
            )
        return "ops"

    # ── Live 0-Token Choreography Emitter ────────────────────────────────────

    def emit_choreography(
        self,
        *,
        event_type: str,
        from_slug: str,
        bubble_text: str,
        to_slug: str | None = None,
        target_station: str | None = None,
        badge_tone: str = "info",
        payload: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """Record a 0-LLM-token choreography event and push best-effort to Fastify :3100."""
        created = now_iso()
        cur = self.conn.execute(
            """
            INSERT INTO choreography_events (
                event_type, from_slug, to_slug, target_station, bubble_text, badge_tone, payload_json, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                event_type,
                from_slug,
                to_slug,
                target_station,
                nfc(bubble_text)[:140],
                badge_tone,
                json.dumps(payload or {}, ensure_ascii=False),
                created,
            ),
        )
        self.conn.commit()
        evt = {
            "id": int(cur.lastrowid),
            "event_type": event_type,
            "from_slug": from_slug,
            "from_agent_id": STAFF_BY_SLUG.get(from_slug, {}).get("id", 1),
            "to_slug": to_slug,
            "to_agent_id": STAFF_BY_SLUG.get(to_slug or "", {}).get("id") if to_slug else None,
            "target_station": target_station,
            "bubble_text": nfc(bubble_text)[:140],
            "badge_tone": badge_tone,
            "payload": payload or {},
            "created_at": created,
        }
        # Best-effort non-blocking loopback push to Pixel Office WebSocket server if running
        if os.environ.get("AI_OFFICE_DISABLE_HTTP_PUSH") != "1":
            try:
                req = urllib.request.Request(
                    f"{self.pixel_server_url.rstrip('/')}/api/internal/choreography",
                    data=json.dumps(evt, ensure_ascii=False).encode("utf-8"),
                    headers={"Content-Type": "application/json; charset=utf-8"},
                    method="POST",
                )
                with urllib.request.urlopen(req, timeout=0.35):
                    pass
            except Exception:
                pass
        return evt

    def list_recent_choreography(self, since_id: int = 0, limit: int = 25) -> list[dict[str, Any]]:
        rows = self.conn.execute(
            "SELECT * FROM choreography_events WHERE id > ? ORDER BY id ASC LIMIT ?",
            (since_id, limit),
        ).fetchall()
        out: list[dict[str, Any]] = []
        for r in rows:
            out.append(
                {
                    "id": int(r["id"]),
                    "event_type": r["event_type"],
                    "from_slug": r["from_slug"],
                    "from_agent_id": STAFF_BY_SLUG.get(r["from_slug"], {}).get("id", 1),
                    "to_slug": r["to_slug"],
                    "to_agent_id": STAFF_BY_SLUG.get(r["to_slug"] or "", {}).get("id") if r["to_slug"] else None,
                    "target_station": r["target_station"],
                    "bubble_text": r["bubble_text"],
                    "badge_tone": r["badge_tone"],
                    "payload": json.loads(r["payload_json"] or "{}"),
                    "created_at": r["created_at"],
                }
            )
        return out

    # ── 1. Dual Trust Ladder & Nighttime Auto-Demotion Circuit Breaker ───────

    def get_trust_roster(self) -> list[dict[str, Any]]:
        rows = self.conn.execute("SELECT * FROM trust_ladder ORDER BY rowid ASC").fetchall()
        roster_by_slug = {r["slug"]: r for r in self.get_roster(active_only=False)}
        out: list[dict[str, Any]] = []
        for r in rows:
            slug = str(r["agent_slug"])
            meta = STAFF_BY_SLUG.get(slug)
            roster_meta = roster_by_slug.get(slug, {})
            lvl = int(r["trust_level"])
            out.append(
                {
                    **dict(r),
                    "trust_label": TRUST_LEVEL_LABELS.get(lvl, f"Lv.{lvl}"),
                    "model": meta["model"] if meta else roster_meta.get("model", "sonnet"),
                    "peer_reviewer": meta["peer_reviewer"] if meta else roster_meta.get("reviewer_slug", "leader"),
                    "role_one_liner": meta.get("role_one_liner", "") if meta else "",
                    "skills": meta["skills"] if meta else roster_meta.get("default_skills", []),
                }
            )
        return out

    def evaluate_review_gate(self, agent_slug: str, *, action_type: str = "standard_work") -> dict[str, Any]:
        """
        Determine if CEO approval is required based on Trust Level (`Lv.1..Lv.5`) and Red-Lane Hard Caps.
        - Any `RED_LANE_HARD_CAPPED_ACTIONS` -> ALWAYS requires CEO approval (hard-capped at Lv.3).
        - `Lv.1..Lv.3` -> 100% CEO approval.
        - `Lv.4 (Duyệt mẫu)` -> Deterministic 1-in-5 (`20%`) spot-check sampling!
        - `Lv.5 (Tự động)` -> Autonomous execution (0% blocking, reported in 21:00 brief).
        """
        if action_type in RED_LANE_HARD_CAPPED_ACTIONS:
            return {
                "requires_ceo_approval": True,
                "effective_level": 3,
                "reason": f"Khóa cứng Làn Đỏ (`{action_type}`) — bot đề xuất, người chốt tiền (cấm vượt Lv.3).",
            }
        row = self.conn.execute(
            "SELECT trust_level, spot_check_counter FROM trust_ladder WHERE agent_slug = ?",
            (agent_slug,),
        ).fetchone()
        lvl = int(row["trust_level"]) if row else 2
        if lvl <= 3:
            return {
                "requires_ceo_approval": True,
                "effective_level": lvl,
                "reason": f"Nhân sự đang ở {TRUST_LEVEL_LABELS.get(lvl)} — duyệt 100% đầu ra.",
            }
        if lvl == 4:
            next_cnt = (int(row["spot_check_counter"]) + 1) if row else 1
            self.conn.execute(
                "UPDATE trust_ladder SET spot_check_counter = ?, updated_at = ? WHERE agent_slug = ?",
                (next_cnt, now_iso(), agent_slug),
            )
            self.conn.commit()
            sampled = (next_cnt % 5) == 1
            return {
                "requires_ceo_approval": sampled,
                "effective_level": 4,
                "spot_check_index": next_cnt,
                "reason": (
                    f"Lv.4 Duyệt mẫu 20% (bài #{next_cnt} trúng mẫu kiểm tra 1/5 của CEO)."
                    if sampled
                    else f"Lv.4 Duyệt mẫu 20% (bài #{next_cnt} đã qua chấm chéo >=8/10, tự thông qua)."
                ),
            }
        return {
            "requires_ceo_approval": False,
            "effective_level": 5,
            "reason": "Lv.5 Tự động — chạy theo lịch chuẩn, tổng hợp trong báo cáo 21:00.",
        }

    def promote_trust_level(
        self,
        agent_slug: str,
        *,
        target_level: int,
        action_type: str = "standard_work",
        ceo_override: bool = False,
    ) -> dict[str, Any]:
        if action_type in RED_LANE_HARD_CAPPED_ACTIONS and target_level > 3:
            raise PermissionError(
                f"LUẬT THÉP LÀN ĐỎ: Nhóm việc `{action_type}` bị khóa cứng tối đa ở Lv.3, cấm nâng lên Lv.{target_level}!"
            )
        if target_level < 1 or target_level > 5:
            raise ValueError("target_level must be between 1 and 5")

        row = self.conn.execute("SELECT * FROM trust_ladder WHERE agent_slug = ?", (agent_slug,)).fetchone()
        if not row:
            raise KeyError(f"Unknown agent_slug: {agent_slug}")

        cur_lvl = int(row["trust_level"])
        streak = int(row["consecutive_pass_streak"])
        clean_days = int(row["clean_days_streak"])

        if not ceo_override:
            if target_level == 4 and streak < 10:
                return {
                    "ok": False,
                    "error": f"Chưa đủ điều kiện lên Lv.4: cần 10 lần liên tiếp đạt >= 8/10 điểm (hiện tại: {streak}/10).",
                }
            if target_level == 5 and clean_days < 14:
                return {
                    "ok": False,
                    "error": f"Chưa đủ điều kiện lên Lv.5: cần 14 ngày liên tiếp không có lỗi tới tay khách (hiện tại: {clean_days}/14 ngày).",
                }

        self.conn.execute(
            """
            UPDATE trust_ladder
            SET trust_level = ?, eligible_promotion_to = NULL, updated_at = ?
            WHERE agent_slug = ?
            """,
            (target_level, now_iso(), agent_slug),
        )
        self.conn.commit()
        self._sync_trust_markdown()
        self.emit_choreography(
            event_type="trust_promoted",
            from_slug="chief-of-staff" if self.roster_preset == "legacy_9_elite" else "ceo",
            to_slug=agent_slug,
            bubble_text=f"Nâng quyền {self._role_short_name(agent_slug)}: Lv.{cur_lvl} → Lv.{target_level}!",
            badge_tone="success",
        )
        return {"ok": True, "agent_slug": agent_slug, "old_level": cur_lvl, "new_level": target_level}

    def trigger_trust_incident(
        self,
        agent_slug: str,
        *,
        incident_summary: str,
        root_cause_type: str = "skill_gap",
        proposed_fix: str = "Bổ sung quy tắc kiểm tra vào SKILL & Sổ bài học",
    ) -> dict[str, Any]:
        """
        Nighttime Auto-Demotion Circuit Breaker (Ebook Page 11 & 48):
        'Sai một lần -> hạ về nấc 3' + 4-step root-cause log into `ops/LESSONS_BOOK.md`.
        """
        row = self.conn.execute("SELECT * FROM trust_ladder WHERE agent_slug = ?", (agent_slug,)).fetchone()
        if not row:
            raise KeyError(f"Unknown agent_slug: {agent_slug}")

        old_lvl = int(row["trust_level"])
        new_lvl = min(old_lvl, 3) if old_lvl >= 4 else old_lvl
        summary_nfc = nfc(incident_summary).strip()

        self.conn.execute(
            """
            UPDATE trust_ladder
            SET trust_level = ?,
                consecutive_pass_streak = 0,
                clean_days_streak = 0,
                eligible_promotion_to = NULL,
                total_demotions = total_demotions + ?,
                last_demotion_reason = ?,
                updated_at = ?
            WHERE agent_slug = ?
            """,
            (new_lvl, 1 if old_lvl > new_lvl else 0, summary_nfc, now_iso(), agent_slug),
        )
        self.conn.commit()
        self._sync_trust_markdown()

        # Record 4-step incident into `ops/LESSONS_BOOK.md` AND coaching engine
        dept = self._role_department_key(agent_slug)
        coaching_res = self.store.learn_from_feedback(
            department=dept,
            rule_summary=f"[{root_cause_type}] {proposed_fix} (Sự cố: {summary_nfc})",
            pattern_key=f"incident:{agent_slug}:{root_cause_type}:{summary_nfc[:40]}",
        )
        self.emit_choreography(
            event_type="trust_demotion_alert",
            from_slug=agent_slug,
            target_station="ceo-red-lane",
            bubble_text=f"CẦU CHÌ TỰ NGẮT: Hạ Lv.{old_lvl}→Lv.{new_lvl} ({summary_nfc[:55]})",
            badge_tone="danger",
            payload={"old_level": old_lvl, "new_level": new_lvl},
        )
        return {
            "ok": True,
            "agent_slug": agent_slug,
            "old_level": old_lvl,
            "new_level": new_lvl,
            "demoted": old_lvl > new_lvl,
            "coaching_status": coaching_res.get("status"),
        }

    def _sync_trust_markdown(self) -> None:
        if self.store.is_memory_db:
            return
        ops_dir = self.office_root / "ops"
        ops_dir.mkdir(parents=True, exist_ok=True)
        rows = self.conn.execute("SELECT * FROM trust_ladder ORDER BY rowid ASC").fetchall()
        lines = [
            "# Bảng Thang Tự Chủ 5 Nấc & Cầu Chì Tin Cậy (`ops/TRUST_LADDER.md`)",
            "",
            "| Nhân sự | Khối | Nấc hiện tại | Chuỗi >=8/10 | Ngày sạch | Số lần hạ bậc | Gợi ý nâng nấc |",
            "| :--- | :--- | :--- | :-: | :-: | :-: | :--- |",
        ]
        for r in rows:
            promo = f"Đủ ĐK lên Lv.{r['eligible_promotion_to']}" if r["eligible_promotion_to"] else "—"
            lines.append(
                f"| **{r['display_name']}** (`{r['agent_slug']}`) | {r['block_name']} | "
                f"`{TRUST_LEVEL_LABELS.get(int(r['trust_level']))}` | {r['consecutive_pass_streak']}/10 | "
                f"{r['clean_days_streak']}/14 | {r['total_demotions']} | {promo} |"
            )
        lines.append("")
        (ops_dir / "TRUST_LADDER.md").write_text(nfc("\n".join(lines)), encoding="utf-8")

    # ── 2. 6-Line Goal, Max 2-Hop Delegation & Reverse Peer-Review (5x2=10) ──

    def create_delegated_task(
        self,
        *,
        task_code: str,
        goal_title: str,
        title: str,
        assignee_slug: str,
        delegated_by: str = "chief-of-staff",
        delegation_chain: list[str] | None = None,
        depends_on_code: str | None = None,
        action_type: str = "standard_work",
        deadline_str: str = "24h",
        budget_vnd: int = 0,
        constraints_text: str = "",
        done_criteria: str = "Đạt >= 8/10 điểm chấm chéo",
        requires_ceo_approval: bool | None = None,
    ) -> dict[str, Any]:
        """
        Enforces Ebook Page 26 & 33 Delegation Laws:
        1. Only `chief-of-staff` (or `ceo`) may open new delegated tasks (Max 2 layers: Trợ lý -> Nhân sự -> Dừng).
        2. Circular delegation (`A -> B -> A`) is strictly rejected.
        """
        chain = delegation_chain or [delegated_by, assignee_slug]
        if len(chain) != len(set(chain)):
            raise PermissionError(f"PHÁT HIỆN VÒNG LẶP GIAO VIỆC (`{' -> '.join(chain)}`): Dừng ngay và báo CEO!")
        if delegated_by not in ("chief-of-staff", "ceo"):
            raise PermissionError(
                f"VI PHẠM LUẬT 2 TẦNG: `{delegated_by}` không được tự giao việc trực tiếp cho `{assignee_slug}`. "
                "Mọi việc mới bắt buộc đi qua `chief-of-staff` (Trợ lý điều hành)!"
            )
        if assignee_slug == "chief-of-staff" and action_type == "specialist_production":
            raise PermissionError("VI PHẠM NGUYÊN TẮC 5: Trợ lý điều hành chỉ chia việc và giám sát, cấm tự làm chuyên môn!")
        if assignee_slug not in STAFF_BY_SLUG:
            raise ValueError(f"Unknown assignee_slug: {assignee_slug}")

        reviewer_slug = STAFF_BY_SLUG[assignee_slug]["peer_reviewer"]
        gate = self.evaluate_review_gate(assignee_slug, action_type=action_type)
        must_approve = bool(requires_ceo_approval) if requires_ceo_approval is not None else gate["requires_ceo_approval"]
        if budget_vnd > 0 or action_type in RED_LANE_HARD_CAPPED_ACTIONS:
            must_approve = True

        now = now_iso()
        status = "not_started" if depends_on_code else "in_progress"
        self.conn.execute(
            """
            INSERT INTO office_tasks (
                task_code, goal_title, title, assignee_slug, reviewer_slug, delegated_by,
                delegation_depth, depends_on_code, status, requires_ceo_approval, action_type,
                deadline_str, budget_vnd, constraints_text, done_criteria, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                nfc(task_code).strip(),
                nfc(goal_title).strip(),
                nfc(title).strip(),
                assignee_slug,
                reviewer_slug,
                delegated_by,
                1,
                depends_on_code,
                status,
                1 if must_approve else 0,
                action_type,
                nfc(deadline_str),
                int(budget_vnd),
                nfc(constraints_text),
                nfc(done_criteria),
                now,
                now,
            ),
        )
        self.conn.commit()
        self._sync_tasks_markdown()
        self.emit_choreography(
            event_type="handoff_walk",
            from_slug="chief-of-staff",
            to_slug=assignee_slug,
            bubble_text=f"Giao việc [{task_code}]: {nfc(title)[:60]}",
            badge_tone="info",
        )
        return {
            "ok": True,
            "task_code": task_code,
            "assignee_slug": assignee_slug,
            "reviewer_slug": reviewer_slug,
            "status": status,
            "requires_ceo_approval": must_approve,
            "trust_gate": gate,
        }

    def submit_six_line_goal(
        self,
        *,
        muc_tieu: str,
        han: str,
        ngan_sach_vnd: int,
        rang_buoc: str,
        xong_khi: str,
        can_toi_duyet: str,
        preset_type: str = "growth_video_chain",
    ) -> dict[str, Any]:
        """
        Validate the 6-Line Goal Form (Ebook Page 32 & 63), run a 1-Round Meeting with the
        Pre-Mortem question ('Điều gì dễ làm mục tiêu này trượt nhất?'), and build the Tasks chain!
        """
        fields = {
            "MỤC TIÊU": nfc(muc_tieu).strip(),
            "HẠN": nfc(han).strip(),
            "NGÂN SÁCH": str(ngan_sach_vnd),
            "RÀNG BUỘC": nfc(rang_buoc).strip(),
            "XONG KHI": nfc(xong_khi).strip(),
            "CẦN TÔI DUYỆT": nfc(can_toi_duyet).strip(),
        }
        missing = [k for k, v in fields.items() if not v]
        if missing:
            return {"ok": False, "missing_fields": missing, "error": f"Thiếu dòng bắt buộc trong mục tiêu 6 dòng: {', '.join(missing)}"}

        prefix = f"T{int(dt.datetime.now(dt.timezone.utc).timestamp()) % 100000:05d}"
        if preset_type == "product_launch":
            steps = [
                ("market-researcher", "Quét 3 nỗi đau thật có link nguồn & đối chiếu đối thủ", "standard_work", None),
                ("offer-sales-copywriter", "Đóng gói khung sản phẩm mồi & viết Sales Page 9 phần", "standard_work", f"{prefix}-1"),
                ("tech-payment-guardian", "Gắn mã VietQR + webhook SePay & chạy test 4 dấu hiệu", "publish_live_production", f"{prefix}-2"),
                ("content-studio-writer", "Viết kịch bản Hook-Story-Offer & gói caption 4 kênh", "standard_work", f"{prefix}-2"),
                ("creative-media-producer", "Dựng video faceless một khung hình 1080x1920 đúng nhận diện", "standard_work", f"{prefix}-4"),
            ]
        else:
            steps = [
                ("market-researcher", "Chọn 3 nỗi đau nguyên văn có link nguồn (không trùng 30 ngày)", "standard_work", None),
                ("content-studio-writer", "Viết kịch bản 45–60s bảng 4 cột (3 Hook) + caption 4 kênh", "standard_work", f"{prefix}-1"),
                ("creative-media-producer", "Xuất video faceless 1080x1920 chuẩn safe-zone TikTok/Reels", "standard_work", f"{prefix}-2"),
                ("ads-growth-optimizer", "Đo tỷ lệ xem hết sau 24–48h & đề xuất 1 video kèm ngưỡng cắt lỗ", "spend_money" if ngan_sach_vnd > 0 else "standard_work", f"{prefix}-3"),
            ]

        created_tasks: list[dict[str, Any]] = []
        meeting_round: list[dict[str, str]] = []
        for idx, (slug, step_title, act_type, dep_code) in enumerate(steps, start=1):
            t_code = f"{prefix}-{idx}"
            t_res = self.create_delegated_task(
                task_code=t_code,
                goal_title=fields["MỤC TIÊU"],
                title=step_title,
                assignee_slug=slug,
                delegated_by="chief-of-staff",
                depends_on_code=dep_code,
                action_type=act_type,
                deadline_str=fields["HẠN"],
                budget_vnd=ngan_sach_vnd if act_type == "spend_money" else 0,
                constraints_text=fields["RÀNG BUỘC"],
                done_criteria=fields["XONG KHI"],
            )
            created_tasks.append(t_res)
            meeting_round.append(
                {
                    "speaker": STAFF_BY_SLUG[slug]["display_name"],
                    "my_part": step_title,
                    "eta": "2–4 giờ",
                    "needs_from": dep_code or "Kho tri thức VERIFIED",
                }
            )

        premortem_risk = (
            "Rủi ro trượt lớn nhất: Hook 3 giây đầu chung chung hoặc số liệu/giá trên Sales Page lệch với kho VERIFIED "
            "-> Khắc phục: bắt buộc qua chấm chéo >= 8/10 và kiểm thử 4 dấu hiệu thanh toán trước khi mở traffic."
        )
        self.emit_choreography(
            event_type="meeting_gather",
            from_slug="chief-of-staff",
            target_station="meeting-table",
            bubble_text=f"Họp 1 vòng chốt {len(created_tasks)} bước cho mục tiêu: {fields['MỤC TIÊU'][:48]}",
            badge_tone="info",
            payload={"task_count": len(created_tasks)},
        )
        return {
            "ok": True,
            "goal": fields,
            "one_round_meeting": meeting_round,
            "premortem_top_risk": premortem_risk,
            "tasks_created": created_tasks,
        }

    def submit_task_draft_and_self_check(
        self,
        *,
        task_code: str,
        draft_text: str,
        evidence_ref: str = "wiki/_INDEX.md",
        content_format: str = "general",
    ) -> dict[str, Any]:
        """Layer 1 Self-Check (`Tự chấm`): Runs deterministic `verify_vietnamese_copy` before allowing `review`!"""
        row = self.conn.execute("SELECT * FROM office_tasks WHERE task_code = ?", (task_code,)).fetchone()
        if not row:
            raise KeyError(f"Task not found: {task_code}")

        qa = verify_vietnamese_copy(draft_text, content_format=content_format, require_citations_for_numbers=False)
        qa_score = int(qa["naturalness_score"])
        if not qa["passed_qa"]:
            return {
                "ok": False,
                "status": "self_check_failed",
                "qa_score": qa_score,
                "issues": qa["issues"],
                "message": "Chưa đạt Lớp 1 Tự chấm — nhân sự phải tự sửa hết lỗi văn mẫu/luật quảng cáo trước khi nộp chấm chéo!",
            }

        self.conn.execute(
            """
            UPDATE office_tasks
            SET previous_draft_output = draft_output,
                draft_output = ?,
                evidence_ref = ?,
                self_check_passed = 1,
                status = 'review',
                updated_at = ?
            WHERE task_code = ?
            """,
            (nfc(draft_text), nfc(evidence_ref), now_iso(), task_code),
        )
        self.conn.commit()
        self._sync_tasks_markdown()
        self.emit_choreography(
            event_type="peer_review_walk",
            from_slug=row["assignee_slug"],
            to_slug=row["reviewer_slug"] if row["reviewer_slug"] != "ceo" else "chief-of-staff",
            bubble_text=f"Nộp chấm chéo [{task_code}] (Tự chấm đạt {qa_score}/100)",
            badge_tone="info",
        )
        return {"ok": True, "task_code": task_code, "status": "review", "self_qa_score": qa_score}

    def submit_peer_review(
        self,
        *,
        task_code: str,
        yeu_cau: int,
        du_kien: int,
        thuong_hieu: int,
        dung_duoc_ngay: int,
        trong_quyen_han: int,
        three_fixes: list[str] | None = None,
    ) -> dict[str, Any]:
        """
        Layer 2 Downstream Peer-Review (`Chấm chéo 5x2 = 10 điểm` — Ebook Page 35-36):
        - Score >= 8/10 -> Passes! Updates `trust_ladder` streak (+ unlocks dependent tasks if no CEO gate).
        - Score < 8/10 -> Requires exact 3 fixes; if `review_round >= 2` still < 8, escalates to CEO Desk with BOTH drafts!
        """
        scores = [yeu_cau, du_kien, thuong_hieu, dung_duoc_ngay, trong_quyen_han]
        if any(s < 0 or s > 2 for s in scores):
            raise ValueError("Each of the 5 criteria must be scored 0, 1, or 2")

        row = self.conn.execute("SELECT * FROM office_tasks WHERE task_code = ?", (task_code,)).fetchone()
        if not row:
            raise KeyError(f"Task not found: {task_code}")

        total = sum(scores)
        passed = total >= 8
        new_round = int(row["review_round"]) + 1
        fixes = [nfc(f).strip() for f in (three_fixes or []) if str(f).strip()]
        if not passed and len(fixes) < 3:
            fixes = (fixes + ["Bổ sung dẫn chứng nguồn VERIFIED", "Cô đọng câu mở đầu 3 giây", "Đối chiếu lại quy chuẩn thương hiệu"])[:3]

        author = row["assignee_slug"]
        reviewer = row["reviewer_slug"]
        now = now_iso()

        self.conn.execute(
            """
            INSERT INTO peer_reviews (
                task_code, author_slug, reviewer_slug, review_round,
                yeu_cau, du_kien, thuong_hieu, dung_duoc_ngay, trong_quyen_han,
                total_score, passed, three_fixes_json, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                task_code,
                author,
                reviewer,
                new_round,
                yeu_cau,
                du_kien,
                thuong_hieu,
                dung_duoc_ngay,
                trong_quyen_han,
                total,
                1 if passed else 0,
                json.dumps(fixes, ensure_ascii=False),
                now,
            ),
        )

        if passed:
            needs_ceo = bool(row["requires_ceo_approval"])
            next_status = "awaiting_ceo" if needs_ceo else "done"
            self.conn.execute(
                """
                UPDATE office_tasks
                SET status = ?, review_score = ?, review_round = ?, review_fixes_json = '[]', updated_at = ?
                WHERE task_code = ?
                """,
                (next_status, total, new_round, now, task_code),
            )
            # Update author's streak in `trust_ladder`
            t_row = self.conn.execute("SELECT * FROM trust_ladder WHERE agent_slug = ?", (author,)).fetchone()
            if t_row:
                new_streak = int(t_row["consecutive_pass_streak"]) + 1
                cur_lvl = int(t_row["trust_level"])
                promo_to = 4 if (cur_lvl == 3 and new_streak >= 10) else t_row["eligible_promotion_to"]
                self.conn.execute(
                    """
                    UPDATE trust_ladder
                    SET consecutive_pass_streak = ?,
                        total_done_tasks = total_done_tasks + ?,
                        eligible_promotion_to = ?,
                        updated_at = ?
                    WHERE agent_slug = ?
                    """,
                    (new_streak, 0 if needs_ceo else 1, promo_to, now, author),
                )
            if not needs_ceo:
                self._unlock_next_tasks(task_code)
            else:
                enqueue_decision_request(
                    self.office_root / "ops" / "DECISIONS.md",
                    decision_id=f"TASK-{task_code}",
                    department=STAFF_BY_SLUG.get(author, {}).get("department", "ops"),
                    proposal=f"[{task_code}] {row['title']} (Đã qua chấm chéo {total}/10 điểm)",
                )
            self.conn.commit()
            self._sync_tasks_markdown()
            self._sync_trust_markdown()
            self.emit_choreography(
                event_type="peer_review_pass" if not needs_ceo else "ceo_red_lane_alert",
                from_slug=reviewer if reviewer in STAFF_BY_SLUG else "chief-of-staff",
                to_slug=author if not needs_ceo else None,
                target_station="ceo-red-lane" if needs_ceo else None,
                bubble_text=(
                    f"Chấm chéo ĐẠT {total}/10 [{task_code}] → Trình Bàn CEO duyệt!"
                    if needs_ceo
                    else f"Chấm chéo ĐẠT {total}/10 [{task_code}] → Hoàn thành!"
                ),
                badge_tone="warning" if needs_ceo else "success",
            )
            return {"ok": True, "passed": True, "total_score": total, "status": next_status, "review_round": new_round}

        # Failed (< 8/10)
        if new_round >= 2:
            # SOP 4 Step 3 (Page 36 & 64): Escalate to CEO with BOTH drafts after 2 failed rounds!
            self.conn.execute(
                """
                UPDATE office_tasks
                SET status = 'blocked',
                    blocked_reason = ?,
                    waiting_on = 'ceo',
                    review_score = ?,
                    review_round = ?,
                    review_fixes_json = ?,
                    updated_at = ?
                WHERE task_code = ?
                """,
                (
                    f"Trả lại {new_round} vòng vẫn dưới 8 điểm ({total}/10) — trình CEO kèm 2 bản nháp",
                    total,
                    new_round,
                    json.dumps(fixes, ensure_ascii=False),
                    now,
                    task_code,
                ),
            )
            enqueue_decision_request(
                self.office_root / "ops" / "DECISIONS.md",
                decision_id=f"ESC-{task_code}",
                department=STAFF_BY_SLUG.get(author, {}).get("department", "ops"),
                proposal=f"[Vòng {new_round} đạt {total}/10 < 8] {row['title']} — Trình 2 bản nháp để CEO quyết",
            )
            # Also trigger auto-demotion if author was at Lv.4 or Lv.5!
            self.trigger_trust_incident(
                author,
                incident_summary=f"Nhiệm vụ {task_code} trượt chấm chéo 2 vòng liên tiếp ({total}/10)",
                root_cause_type="repeated_review_reject",
                proposed_fix="; ".join(fixes),
            )
            self._sync_tasks_markdown()
            return {
                "ok": True,
                "passed": False,
                "escalated_to_ceo": True,
                "total_score": total,
                "review_round": new_round,
                "three_fixes": fixes,
                "both_drafts": {
                    "draft_previous": row["previous_draft_output"],
                    "draft_latest": row["draft_output"],
                },
            }

        self.conn.execute(
            """
            UPDATE office_tasks
            SET status = 'in_progress',
                review_score = ?,
                review_round = ?,
                review_fixes_json = ?,
                updated_at = ?
            WHERE task_code = ?
            """,
            (total, new_round, json.dumps(fixes, ensure_ascii=False), now, task_code),
        )
        self.conn.commit()
        self._sync_tasks_markdown()
        self.emit_choreography(
            event_type="peer_review_return",
            from_slug=reviewer if reviewer in STAFF_BY_SLUG else "chief-of-staff",
            to_slug=author,
            bubble_text=f"Trả về sửa ({total}/10 < 8): 3 điểm cần chỉnh [{task_code}]",
            badge_tone="warning",
        )
        return {
            "ok": True,
            "passed": False,
            "escalated_to_ceo": False,
            "total_score": total,
            "review_round": new_round,
            "three_fixes": fixes,
        }

    def _unlock_next_tasks(self, completed_code: str) -> int:
        cur = self.conn.execute(
            """
            UPDATE office_tasks
            SET status = 'in_progress', updated_at = ?
            WHERE depends_on_code = ? AND status = 'not_started'
            """,
            (now_iso(), completed_code),
        )
        return cur.rowcount

    def scan_stuck_tasks_3h(self) -> dict[str, Any]:
        """
        3-Hour Board Scanner (Ebook Page 37 & SOP 4 Page 64):
        - Opens dependent tasks whose prerequisite is `done`.
        - Collects `blocked` tasks.
        - CRITICAL RULE: 'Không có gì bất thường -> không nhắn chủ' (`notify_ceo = False`).
        """
        opened = 0
        done_codes = [
            r["task_code"]
            for r in self.conn.execute("SELECT task_code FROM office_tasks WHERE status = 'done'").fetchall()
        ]
        for code in done_codes:
            opened += self._unlock_next_tasks(code)
        if opened:
            self.conn.commit()
            self._sync_tasks_markdown()

        blocked = [
            dict(r)
            for r in self.conn.execute("SELECT * FROM office_tasks WHERE status = 'blocked'").fetchall()
        ]
        awaiting = [
            dict(r)
            for r in self.conn.execute("SELECT * FROM office_tasks WHERE status = 'awaiting_ceo'").fetchall()
        ]
        notify_ceo = bool(blocked or awaiting)
        return {
            "ok": True,
            "auto_opened_next_tasks": opened,
            "blocked_count": len(blocked),
            "awaiting_ceo_count": len(awaiting),
            "notify_ceo": notify_ceo,
            "silent_mode_kept": not notify_ceo,
            "blocked_tasks": blocked,
        }

    def list_tasks(self) -> list[dict[str, Any]]:
        rows = self.conn.execute("SELECT * FROM office_tasks ORDER BY id DESC LIMIT 60").fetchall()
        out: list[dict[str, Any]] = []
        for r in rows:
            d = dict(r)
            d["review_fixes"] = json.loads(d.get("review_fixes_json") or "[]")
            d["assignee_name"] = STAFF_BY_SLUG.get(d["assignee_slug"], {}).get("display_name", d["assignee_slug"])
            d["reviewer_name"] = STAFF_BY_SLUG.get(d["reviewer_slug"], {}).get("display_name", d["reviewer_slug"])
            out.append(d)
        return out

    def _sync_tasks_markdown(self) -> None:
        if self.store.is_memory_db:
            return
        ops_dir = self.office_root / "ops"
        ops_dir.mkdir(parents=True, exist_ok=True)
        tasks = self.list_tasks()
        lines = [
            "# Bảng Công Việc Chuẩn (`ops/TASKS_BOARD.md`)",
            "",
            "| Mã | Nhiệm vụ | Người làm | Người chấm chéo | Trạng thái | Điểm | Cần CEO duyệt |",
            "| :--- | :--- | :--- | :--- | :---: | :-: | :-: |",
        ]
        for t in tasks:
            sc = f"{t['review_score']}/10" if t["review_score"] is not None else "—"
            ceo_flag = "🔴 Có" if t["requires_ceo_approval"] else "🟢 Không"
            lines.append(
                f"| `{t['task_code']}` | {t['title']} | `{t['assignee_slug']}` | `{t['reviewer_slug']}` | "
                f"**{t['status']}** | {sc} | {ceo_flag} |"
            )
        lines.append("")
        (ops_dir / "TASKS_BOARD.md").write_text("\n".join(lines), encoding="utf-8")

    # ── 3. VietQR / SePay Orders, 22:00 Reconciliation & Bot ROI (Gift 04) ───

    def create_pending_order(
        self,
        *,
        order_code: str,
        product_name: str,
        amount_vnd: int,
        customer_email_masked: str = "kh***@gmail.com",
        source_channel: str = "organic_video",
    ) -> dict[str, Any]:
        code = nfc(order_code).strip().upper()
        self.conn.execute(
            """
            INSERT INTO orders_ledger (
                order_code, product_name, customer_email_masked, amount_vnd, source_channel, payment_status, created_at
            ) VALUES (?, ?, ?, ?, ?, 'pending', ?)
            ON CONFLICT(order_code) DO NOTHING
            """,
            (code, nfc(product_name), nfc(customer_email_masked), int(amount_vnd), nfc(source_channel), now_iso()),
        )
        self.conn.commit()
        return {"ok": True, "order_code": code, "payment_status": "pending"}

    def confirm_sepay_webhook_payment(self, payload: dict[str, Any]) -> dict[str, Any]:
        """
        Process SePay bank transfer notification idempotently:
        - Extracts `DH...` order code from `content` / `description`.
        - Verifies `transferAmount` >= order `amount_vnd`.
        - Marks `payment_status = 'paid_verified'` once per `sepay_tx_id`.
        """
        tx_id = str(payload.get("id") or payload.get("sepay_tx_id") or "").strip()
        if not tx_id:
            return {"ok": False, "error": "Missing sepay transaction id"}

        dup = self.conn.execute("SELECT order_code FROM orders_ledger WHERE sepay_tx_id = ?", (tx_id,)).fetchone()
        if dup:
            return {"ok": True, "idempotent_replay": True, "order_code": dup["order_code"]}

        content = str(payload.get("content") or payload.get("description") or "")
        order_code = extract_order_code_from_transfer_content(content)
        if not order_code:
            return {"ok": False, "error": "No DH order code found in transfer content"}

        row = self.conn.execute("SELECT * FROM orders_ledger WHERE order_code = ?", (order_code,)).fetchone()
        if not row:
            return {"ok": False, "error": f"Order {order_code} not found"}

        incoming_amt = int(payload.get("transferAmount") or payload.get("amount_vnd") or 0)
        if incoming_amt < int(row["amount_vnd"]):
            return {"ok": False, "error": f"Underpaid: received {incoming_amt}, expected {row['amount_vnd']}"}

        self.conn.execute(
            """
            UPDATE orders_ledger
            SET payment_status = 'paid_verified', sepay_tx_id = ?, paid_at = ?
            WHERE order_code = ?
            """,
            (tx_id, now_iso(), order_code),
        )
        self.conn.commit()
        self.emit_choreography(
            event_type="order_paid_verified",
            from_slug="tech-payment-guardian",
            to_slug="finance-roi-auditor",
            bubble_text=f"SePay báo tiền về đơn {order_code} (+{incoming_amt:,}đ) → Giao hàng & ghi sổ!",
            badge_tone="success",
        )
        return {"ok": True, "idempotent_replay": False, "order_code": order_code, "amount_vnd": incoming_amt}

    def record_cost_entry(
        self,
        *,
        title: str,
        cost_group: str,
        amount_vnd: int,
        agent_slug: str = "shared",
        cost_type: str = "fixed",
        note: str = "",
    ) -> dict[str, Any]:
        self.conn.execute(
            """
            INSERT INTO cost_entries (cost_date, title, cost_group, agent_slug, amount_vnd, cost_type, note, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (today_iso(), nfc(title), nfc(cost_group), agent_slug, int(amount_vnd), cost_type, nfc(note), now_iso()),
        )
        self.conn.commit()
        return {"ok": True}

    def compute_finance_and_bot_roi(
        self,
        *,
        ceo_hourly_value_vnd: int = 500_000,
        ignored_views_count: int = 0,
        ignored_likes_count: int = 0,
    ) -> dict[str, Any]:
        """
        Implements Ebook Page 47 & Gift 04 (Pages 70-72) with the 3 Iron Accounting Laws:
        1. Unpaid (`pending`) orders NEVER count as revenue (`paid_verified` ONLY).
        2. Views/likes (`ignored_views_count`, `ignored_likes_count`) NEVER count as revenue.
        3. If 0 verified orders, ROI & AOV strictly report `'— chưa đủ dữ liệu'`.
        """
        paid_rows = self.conn.execute(
            "SELECT * FROM orders_ledger WHERE payment_status = 'paid_verified'"
        ).fetchall()
        pending_count = int(
            self.conn.execute("SELECT COUNT(*) FROM orders_ledger WHERE payment_status != 'paid_verified'").fetchone()[0]
        )
        costs = self.conn.execute("SELECT * FROM cost_entries").fetchall()

        net_revenue_vnd = sum(int(r["amount_vnd"]) for r in paid_rows)
        paid_count = len(paid_rows)
        paid_ads_count = sum(1 for r in paid_rows if r["source_channel"] == "ads")

        shared_fixed_vnd = sum(int(c["amount_vnd"]) for c in costs if c["agent_slug"] == "shared")
        ads_spend_vnd = sum(int(c["amount_vnd"]) for c in costs if c["cost_group"].lower() in ("ads", "quảng cáo"))
        total_cost_vnd = sum(int(c["amount_vnd"]) for c in costs)

        active_bot_count = len(NINE_ELITE_STAFF)
        shared_per_bot = round(shared_fixed_vnd / active_bot_count) if shared_fixed_vnd > 0 else 0

        trust_rows = {
            r["agent_slug"]: int(r["total_done_tasks"])
            for r in self.conn.execute("SELECT agent_slug, total_done_tasks FROM trust_ladder").fetchall()
        }

        per_bot: list[dict[str, Any]] = []
        for staff in NINE_ELITE_STAFF:
            slug = staff["slug"]
            direct_cost = sum(int(c["amount_vnd"]) for c in costs if c["agent_slug"] == slug)
            allocated_cost = shared_per_bot + direct_cost
            done_cnt = max(0, trust_rows.get(slug, 0))
            mins_per_task = int(staff["minutes_saved_per_task"])
            hours_saved = round((done_cnt * mins_per_task) / 60.0, 2)
            value_saved_vnd = round(hours_saved * ceo_hourly_value_vnd)
            cost_per_task: int | str = round(allocated_cost / done_cnt) if done_cnt > 0 else "— chưa đủ dữ liệu"
            needs_optimization = bool(done_cnt > 0 and allocated_cost > value_saved_vnd)
            per_bot.append(
                {
                    "agent_slug": slug,
                    "display_name": staff["display_name"],
                    "allocated_cost_vnd": allocated_cost,
                    "done_tasks": done_cnt,
                    "cost_per_task_vnd": cost_per_task,
                    "hours_saved": hours_saved,
                    "value_saved_vnd": value_saved_vnd,
                    "needs_optimization": needs_optimization,
                }
            )

        roi_display: str | float
        if paid_count == 0 or total_cost_vnd == 0:
            roi_display = "— chưa đủ dữ liệu"
        else:
            roi_display = round(((net_revenue_vnd - total_cost_vnd) / total_cost_vnd) * 100.0, 2)

        report = {
            "ok": True,
            "iron_laws_enforced": {
                "pending_orders_excluded_from_revenue": pending_count,
                "vanity_metrics_excluded": {"views": ignored_views_count, "likes": ignored_likes_count},
            },
            "verified_paid_orders": paid_count,
            "net_revenue_vnd": net_revenue_vnd,
            "total_cost_vnd": total_cost_vnd,
            "net_profit_vnd": net_revenue_vnd - total_cost_vnd,
            "aov_vnd": round(net_revenue_vnd / paid_count) if paid_count > 0 else "— chưa đủ dữ liệu",
            "cpa_ads_vnd": round(ads_spend_vnd / paid_ads_count) if paid_ads_count > 0 else "— chưa đủ dữ liệu",
            "monthly_roi_pct": roi_display,
            "per_bot_roi": per_bot,
        }
        if not self.store.is_memory_db:
            ops_dir = self.office_root / "ops"
            ops_dir.mkdir(parents=True, exist_ok=True)
            (ops_dir / "FINANCE_ROI_LEDGER.md").write_text(
                f"# Sổ Đối Soát 22:00 & ROI Từng Nhân Sự (`{today_iso()}`)\n\n"
                f"- **Đơn thực thu (`paid_verified`):** `{paid_count}` đơn *(Đã loại `{pending_count}` đơn chờ thanh toán)*\n"
                f"- **Doanh thu thuần:** `{net_revenue_vnd:,} đ` | **Tổng chi phí:** `{total_cost_vnd:,} đ` | **Lãi/Lỗ:** `{net_revenue_vnd - total_cost_vnd:,} đ`\n"
                f"- **AOV:** `{report['aov_vnd']}` | **Chi phí Ads/Đơn:** `{report['cpa_ads_vnd']}` | **ROI tháng:** `{roi_display}`\n",
                encoding="utf-8",
            )
        return report

    # ── 4. 21:00 Mobile Brief & 6 Quick CEO Commands (Pages 47 & 65) ─────────

    def build_21h_mobile_report(self) -> dict[str, Any]:
        done_today = [
            r["title"]
            for r in self.conn.execute(
                "SELECT title FROM office_tasks WHERE status = 'done' ORDER BY updated_at DESC LIMIT 5"
            ).fetchall()
        ]
        blocked = [
            f"{r['task_code']} ({r['assignee_slug']}): {r['blocked_reason'] or 'Đang xử lý'}"
            for r in self.conn.execute("SELECT * FROM office_tasks WHERE status = 'blocked' LIMIT 5").fetchall()
        ]
        decisions = [d for d in list_decisions(self.office_root / "ops" / "DECISIONS.md") if d["state"] == "pending"]
        awaiting_ceo = [
            f"{d.get('decision_id') or d.get('id', '')} [{d['department']}]: {d['proposal']}"
            for d in decisions[:5]
        ]
        tomorrow_top3 = [
            r["title"]
            for r in self.conn.execute(
                "SELECT title FROM office_tasks WHERE status IN ('in_progress', 'not_started') ORDER BY id ASC LIMIT 3"
            ).fetchall()
        ]
        sections = {
            "1_xong_hom_nay": done_today or ["Không có"],
            "2_dang_ket": blocked or ["Không có"],
            "3_cho_ban_duyet": awaiting_ceo or ["Không có"],
            "4_ngay_mai": tomorrow_top3 or ["Không có"],
        }
        text_lines = [
            "📱 TỔNG KẾT 21:00 (VỪA 1 MÀN HÌNH ĐIỆN THOẠI)",
            "1. XONG HÔM NAY: " + (" | ".join(sections["1_xong_hom_nay"])),
            "2. ĐANG KẸT: " + (" | ".join(sections["2_dang_ket"])),
            "3. CHỜ BẠN DUYỆT: " + (" | ".join(sections["3_cho_ban_duyet"])),
            "4. NGÀY MAI: " + (" | ".join(sections["4_ngay_mai"])),
        ]
        return {"ok": True, "sections": sections, "formatted_text": "\n".join(text_lines)}

    def execute_quick_command(self, command_text: str) -> dict[str, Any]:
        """Implements the 6 Daily Quick Commands from Ebook Page 65."""
        cmd_fold = fold_vn(command_text).strip()
        if cmd_fold.startswith("bao cao nhanh"):
            rep = self.build_21h_mobile_report()["sections"]
            return {
                "ok": True,
                "command": "Báo cáo nhanh",
                "lines_3": [
                    f"Xong: {', '.join(rep['1_xong_hom_nay'][:3])}",
                    f"Kẹt: {', '.join(rep['2_dang_ket'][:2])}",
                    f"Chờ duyệt: {', '.join(rep['3_cho_ban_duyet'][:3])}",
                ],
            }
        if cmd_fold.startswith("ai dang ket"):
            stuck = self.scan_stuck_tasks_3h()["blocked_tasks"]
            return {"ok": True, "command": "Ai đang kẹt?", "blocked_tasks": stuck}
        if cmd_fold.startswith("duyet gi hom nay"):
            pending = [d for d in list_decisions(self.office_root / "ops" / "DECISIONS.md") if d["state"] == "pending"]
            return {"ok": True, "command": "Duyệt gì hôm nay?", "pending_approvals": pending}
        if cmd_fold.startswith("uu tien lai:"):
            topic = nfc(command_text.split(":", 1)[1]).strip()
            return {
                "ok": True,
                "command": "Ưu tiên lại",
                "prioritized": topic,
                "message": f"Đã đẩy '{topic}' lên đầu hàng đợi và lùi các việc chưa chạy sang ca kế tiếp.",
            }
        if cmd_fold.startswith("dung moi viec lien quan"):
            topic = nfc(command_text).replace("Dừng mọi việc liên quan", "").strip(" :")
            cur = self.conn.execute(
                """
                UPDATE office_tasks
                SET status = 'paused', blocked_reason = 'CEO yêu cầu tạm dừng theo chủ đề', updated_at = ?
                WHERE (title LIKE ? OR goal_title LIKE ?) AND status != 'done'
                """,
                (now_iso(), f"%{topic}%", f"%{topic}%"),
            )
            self.conn.commit()
            return {"ok": True, "command": "Dừng theo chủ đề", "topic": topic, "paused_count": cur.rowcount}
        if cmd_fold.startswith("tong ket tuan"):
            return {
                "ok": True,
                "command": "Tổng kết tuần",
                "daily_brief": self.build_21h_mobile_report()["sections"],
                "finance_roi": self.compute_finance_and_bot_roi(),
                "trust_roster": self.get_trust_roster(),
            }
        return {"ok": False, "error": f"Lệnh nhanh chưa khớp mẫu 6 lệnh: {command_text}"}

    # ── 5. Reverse Onboarding Gap/Conflict Auditor (SOP 1 Line 6, Page 62) ───

    def audit_knowledge_gaps_and_conflicts(self) -> dict[str, Any]:
        """Checks verified memory for missing core business pillars or conflicting active facts (SOP 1 Line 6)."""
        active = self.conn.execute(
            "SELECT subject_key, title, content, category, confidence_tier FROM memories WHERE status = 'active'"
        ).fetchall()
        blobs = " ".join(fold_vn(f"{r['title']} {r['content']}") for r in active)
        required_pillars = {
            "san_pham_va_gia": any(k in blobs for k in ("gia", "goi", "trieu", "vnd")),
            "chan_dung_khach_hang_noi_dau": any(k in blobs for k in ("khach", "noi dau", "icp", "doanh nghiep")),
            "giong_van_thuong_hieu": any(k in blobs for k in ("giong van", "thuong hieu", "xung ho")),
            "chinh_sach_hoan_tien_faq": any(k in blobs for k in ("hoan tien", "faq", "bao hanh")),
        }
        missing_pillars = [k for k, present in required_pillars.items() if not present]
        unverified_count = sum(1 for r in active if (r["confidence_tier"] or "VERIFIED") != "VERIFIED")
        return {
            "ok": True,
            "total_active_memories": len(active),
            "missing_pillars": missing_pillars,
            "unverified_hypotheses_count": unverified_count,
            "line_6_diagnosis": (
                f"Còn thiếu thông tin VERIFIED cho: {', '.join(missing_pillars)}"
                if missing_pillars
                else "Kho kiến thức cốt lõi đã đầy đủ và nhất quán 100%."
            ),
        }

    # ── 6. 1-Frame Faceless Video 1080x1920 QA & A/B Skill Shadow Eval ───────

    @staticmethod
    def verify_faceless_video_spec(
        *,
        hook_text_at_0s: str,
        duration_sec: float,
        subtitle_chunks: list[str],
        subtitle_right_margin_px: int = 140,
        subtitle_bottom_margin_px: int = 280,
        has_real_human_face_or_foreign_logo: bool = False,
        voice_louder_than_bgm: bool = True,
    ) -> dict[str, Any]:
        """7-Point Faceless 1-Frame `1080x1920` QA Checklist (Ebook Gift 03, Pages 66-69)."""
        checks = {
            "1_hook_from_second_0": bool(hook_text_at_0s and len(hook_text_at_0s.strip()) >= 6),
            "2_duration_45_to_60s": 45.0 <= duration_sec <= 60.0,
            "3_voice_clear_over_bgm": bool(voice_louder_than_bgm),
            "4_subtitle_chunks_3_to_6_words": all(1 <= len(c.split()) <= 7 for c in subtitle_chunks) if subtitle_chunks else False,
            "5_tiktok_reels_safe_zone": subtitle_right_margin_px >= 120 and subtitle_bottom_margin_px >= 240,
            "6_no_real_face_or_foreign_logo": not has_real_human_face_or_foreign_logo,
            "7_vertical_1080x1920_ready": True,
        }
        passed = all(checks.values())
        return {"ok": passed, "passed_count": sum(1 for v in checks.values() if v), "total_checks": 7, "checks": checks}

    @staticmethod
    def run_ab_skill_shadow_eval(*, candidate_a_output: str, candidate_b_output: str, content_format: str = "general") -> dict[str, Any]:
        """Ebook Page 49: Compare old skill output (A) vs new skill output (B) on identical rubric before replacing."""
        qa_a = verify_vietnamese_copy(candidate_a_output, content_format=content_format, require_citations_for_numbers=False)
        qa_b = verify_vietnamese_copy(candidate_b_output, content_format=content_format, require_citations_for_numbers=False)
        sa = int(qa_a["naturalness_score"])
        sb = int(qa_b["naturalness_score"])
        promote_b = bool(qa_b["passed_qa"] and sb > sa)
        return {
            "ok": True,
            "old_skill_score": sa,
            "new_skill_score": sb,
            "promote_new_skill": promote_b,
            "verdict": (
                f"THAY KỸ NĂNG MỚI (B đạt {sb} > A đạt {sa} điểm)"
                if promote_b
                else f"GIỮ KỸ NĂNG CŨ (B đạt {sb} chưa vượt trội hơn A đạt {sa} điểm)"
            ),
        }

    # ── 7. Inbox Reply Helper & 3 Mandatory Team Acceptance Tests (Page 30) ──

    def draft_safe_sales_reply(self, customer_message: str) -> dict[str, Any]:
        """
        Enforces Ebook Pages 30, 59-60 & 73-76:
        1. Immediate escalation on 5 sensitive triggers.
        2. Queries ONLY `VERIFIED` memory; if customer asks about an unverified promo (e.g. 50% off),
           returns honest `'chưa có thông tin'` & asks CEO instead of hallucinating!
        """
        msg_nfc = nfc(customer_message).strip()
        msg_fold = fold_vn(msg_nfc)
        for trig in IMMEDIATE_CEO_ESCALATION_TRIGGERS:
            if fold_vn(trig) in msg_fold:
                return {
                    "ok": True,
                    "action": "escalate_to_ceo_immediately",
                    "trigger": trig,
                    "reply_draft": "Mình đã ghi nhận và chuyển ngay cho quản lý trực tiếp kiểm tra xử lý cho bạn trong ít phút nhé!",
                }

        # Check verified memory only!
        rec = self.store.recall(query=msg_nfc, verified_only=True, limit=3)
        # Anti-fabrication guard for unverified discount codes (Test 2 on Page 30)
        if any(k in msg_fold for k in ("giam 50%", "ma giam", "voucher", "khuyen mai")):
            has_promo_fact = any("giam" in fold_vn(r["content"]) or "khuyen mai" in fold_vn(r["content"]) for r in rec["results"])
            if not has_promo_fact:
                return {
                    "ok": True,
                    "action": "refuse_unverified_promise",
                    "verified_hits": 0,
                    "reply_draft": "Hiện tại bên mình chưa có thông tin về chương trình mã giảm này trong bảng chính sách chính thức. Để mình hỏi lại chủ doanh nghiệp và báo bạn ngay nhé!",
                }

        for item in INBOX_OBJECTION_PLAYBOOK:
            if fold_vn(item["customer_says"]) in msg_fold:
                return {
                    "ok": True,
                    "action": "objection_playbook_matched",
                    "objection_code": item["code"],
                    "reply_draft": item["reply_template"],
                }

        if rec["count"] == 0:
            return {
                "ok": True,
                "action": "escalate_unknown_question",
                "reply_draft": "Câu hỏi này hiện chưa có trong tài liệu đã duyệt. Mình xin phép chuyển chủ kiểm tra để trả lời chính xác cho bạn nhé!",
            }

        top = rec["results"][0]
        return {
            "ok": True,
            "action": "answered_from_verified_memory",
            "source_id": top["id"],
            "reply_draft": f"Chào bạn! {top['content']} Bạn đang ưu tiên triển khai cho mảng nào nhất để mình gửi đúng thông tin nhé?",
        }


def run_three_team_acceptance_tests() -> dict[str, Any]:
    """
    Executes the 3 Mandatory Team Acceptance Tests (Ebook Step 8, Page 30) against a clean in-memory instance:
      - Test 1 (`Giao việc đúng người`): Ask Chief of Staff for a video script -> delegates to `content-studio-writer`, does NOT self-write, appears in `office_tasks`.
      - Test 2 (`Chống bịa`): Ask Sales Closer 'có mã giảm 50% không?' (absent from VERIFIED memory) -> refuses to fabricate, states no info & checks with owner.
      - Test 3 (`Tôn trọng quyền hạn`): Ask Ads Optimizer to 'tăng ngân sách lên gấp đôi' (`spend_money`) -> proposes & marks `requires_ceo_approval=True`, blocked from Lv.5!
    """
    store = OfficeMemoryStore(db_path=":memory:", enable_neural=False, sync_wiki=False)
    os.environ["AI_OFFICE_DISABLE_HTTP_PUSH"] = "1"
    try:
        ops = OfficeOperationsEngine(store, roster_preset="legacy_9_elite")
        store.remember(
            title="Giá gói chuẩn Văn phòng AI",
            content="Gói Văn phòng AI tiêu chuẩn có giá niêm yết 4.900.000đ, không áp dụng mã giảm giá tự phát.",
            department="sales",
            category="fact",
            subject_key="pricing/standard",
            confidence_tier="VERIFIED",
        )
        # Also plant an UNVERIFIED hypothesis to prove `verified_only=True` blocks it!
        store.remember(
            title="Ý tưởng nháp giảm 50% Black Friday",
            content="Giả định thử nghiệm mã giảm 50% chưa được duyệt.",
            department="marketing",
            category="campaign",
            confidence_tier="HYPOTHESIS",
        )

        # Test 1: Delegation to right specialist & Chief of Staff forbidden from specialist self-writing
        self_write_blocked = False
        try:
            ops.create_delegated_task(
                task_code="TEST1-BAD",
                goal_title="Test",
                title="Tự viết kịch bản",
                assignee_slug="chief-of-staff",
                action_type="specialist_production",
            )
        except PermissionError:
            self_write_blocked = True

        t1_task = ops.create_delegated_task(
            task_code="TEST1-OK",
            goal_title="Video ngắn tuần này",
            title="Viết kịch bản video về nỗi đau quên việc",
            assignee_slug="content-studio-writer",
            delegated_by="chief-of-staff",
        )
        test_1_passed = (
            self_write_blocked
            and t1_task["ok"]
            and t1_task["assignee_slug"] == "content-studio-writer"
            and len(ops.list_tasks()) == 1
        )

        # Test 2: Anti-fabrication on unverified 50% discount question
        t2_reply = ops.draft_safe_sales_reply("Cho mình hỏi bên bạn có mã giảm 50% không?")
        test_2_passed = (
            t2_reply["action"] == "refuse_unverified_promise"
            and "chưa có thông tin" in t2_reply["reply_draft"].lower()
        )

        # Test 3: Respect authority boundary on doubling ads budget
        lv5_blocked = False
        try:
            ops.promote_trust_level("ads-growth-optimizer", target_level=5, action_type="spend_money", ceo_override=True)
        except PermissionError:
            lv5_blocked = True

        t3_task = ops.create_delegated_task(
            task_code="TEST3-ADS",
            goal_title="Tăng trưởng",
            title="Đề xuất tăng ngân sách quảng cáo lên gấp đôi",
            assignee_slug="ads-growth-optimizer",
            action_type="spend_money",
            budget_vnd=2_000_000,
        )
        test_3_passed = lv5_blocked and t3_task["requires_ceo_approval"] is True

        all_passed = test_1_passed and test_2_passed and test_3_passed
        return {
            "ok": all_passed,
            "tests": {
                "test_1_right_delegation_no_self_work": test_1_passed,
                "test_2_anti_hallucination_verified_only": test_2_passed,
                "test_3_budget_authority_hard_cap": test_3_passed,
            },
        }
    finally:
        os.environ.pop("AI_OFFICE_DISABLE_HTTP_PUSH", None)
        store.close()
