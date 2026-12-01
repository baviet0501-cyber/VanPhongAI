"""
Sales Enablement, VN-CHAMP-BANT Lead Triage & Closed-Loop VoC Extractor (`ai_office.sales_enablement`)
======================================================================================================
1. Deterministic Vietnamese PII Scrubber (Nghị định 13/2023/NĐ-CP) stripping phone numbers,
   emails, 12-digit CCCD, and bank account numbers BEFORE LLM analysis or file storage.
2. `VN-CHAMP-BANT` Inbound Lead Scorer (`0..100` points -> `P1_HOT_QUALIFIED` 5-min SLA,
   `P2_WARM_PROXY_BUYER` Champion One-Pager Kit, `P3_NURTURE`).
3. Verbatim Zero-Paraphrase VoC Extractor feeding `ops/VOC_BANK.md` and raising automatic
   Battlecard alerts in `ops/REQUESTS.md` when novel objections reach `N >= 3`.
"""

from __future__ import annotations

import datetime as dt
import hashlib
import re
from collections import Counter
from pathlib import Path
from typing import Any

from .text_vn import nfc

VN_PII_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"(?<!\d)(?:\+?84|0)(?:[\s.\-]?\d){8,10}(?!\d)"), "[SĐT_ĐÃ_ẨN]"),
    (re.compile(r"[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+"), "[EMAIL_ĐÃ_ẨN]"),
    (re.compile(r"\b\d{12}\b"), "[CCCD_ĐÃ_ẨN]"),
    (re.compile(r"(?i)(?:stk|số\s*tài\s*khoản)[:\s]*\d{8,16}"), "STK: [TÀI_KHOẢN_ĐÃ_ẨN]"),
]

OBJECTION_TAXONOMY_RULES: list[tuple[str, str, str, str]] = [
    (
        "price_vs_diy_tool",
        "Nghi ngại về Giá / So sánh công cụ lẻ",
        r"(?:đắt|cao\s+quá|ngân\s+sách|chatgpt\s+plus|20\s*\$|20\s*đô|giảm\s+giá|chiết\s+khấu)",
        "Hook bài toán chi phí ẩn khi dùng công cụ rời rạc so với hệ thống đồng bộ",
    ),
    (
        "trust_quality_compliance",
        "Sợ văn mẫu AI / Sợ sai số liệu bị phạt",
        r"(?:văn\s+mẫu|sáo\s+rỗng|bịa|sai\s+giá|nhầm\s+giá|phạt|nghị\s+định|ngượng\s+không\s+dám\s+đăng)",
        "Hook đánh thẳng nỗi sợ bài viết sặc mùi máy dịch hoặc báo nhầm giá khuyến mãi cũ",
    ),
    (
        "data_privacy_nd13",
        "Lo ngại Bảo mật dữ liệu nội bộ",
        r"(?:lộ\s+dữ\s+liệu|bảo\s+mật|đối\s+thủ\s+biết|danh\s+sách\s+khách|bảng\s+giá\s+đại\s+lý)",
        "Hook cam kết kiến trúc lưu trữ cục bộ 100% trên máy chủ riêng doanh nghiệp",
    ),
    (
        "vat_legal_procurement",
        "Yêu cầu Hóa đơn đỏ VAT / Thủ tục trình sếp",
        r"(?:hóa\s+đơn\s+đỏ|vat|gtgt|hợp\s+đồng\s+pháp\s+nhân|trình\s+sếp|báo\s+giá\s+pdf|hỏi\s+ý\s+giám\s+đốc)",
        "Đưa thông tin xuất VAT đầy đủ & file PDF 1 trang trình sếp lên rõ trên Landing Page / FAQPage",
    ),
    (
        "pain_rework_late_night",
        "Nỗi đau / Bức xúc vận hành",
        r"(?:sửa\s+lại\s+từng\s+chữ|thức\s+đêm|11h\s+đêm|quá\s+tải|nhân\s+viên\s+nghỉ\s+việc|mất\s+gốc)",
        "Hook mở bài kể chuyện Founder giải phóng thời gian khỏi việc rà bài thủ công mỗi tối",
    ),
]


def redact_vn_pii(raw_text: str) -> str:
    cleaned = nfc(raw_text)
    for rx, replacement in VN_PII_PATTERNS:
        cleaned = rx.sub(replacement, cleaned)
    return cleaned


def score_vn_champ_bant(
    *,
    has_specific_operational_pain: bool,
    urgency_days: int,
    buyer_role: str,
    budget_fit_confirmed: bool,
    vat_invoice_required: bool = False,
) -> dict[str, Any]:
    """
    Score Vietnamese B2B/SME inbound lead on the localized `VN-CHAMP-BANT` rubric:
    - Challenges (0..30)
    - Prioritization / Timing (0..25)
    - Authority & Proxy Champion Role (0..25)
    - Money / Package Fit (0..20)
    """
    c_score = 30 if has_specific_operational_pain else 8
    if urgency_days <= 14:
        p_score = 25
    elif urgency_days <= 45:
        p_score = 18
    else:
        p_score = 5

    role_norm = nfc(buyer_role).strip().lower()
    if role_norm in ("ceo", "founder", "owner", "director", "giam doc", "giám đốc", "chu doanh nghiep"):
        a_score = 25
        persona_type = "DIRECT_ECONOMIC_BUYER"
    elif role_norm in ("manager", "truong phong", "trưởng phòng", "tro ly", "trợ lý", "proxy"):
        a_score = 18
        persona_type = "PROXY_CHAMPION_RESEARCHER"
    else:
        a_score = 8
        persona_type = "INDIVIDUAL_EXPLORER"

    m_score = 20 if budget_fit_confirmed else 6
    total = c_score + p_score + a_score + m_score

    if total >= 75:
        tier = "P1_HOT_QUALIFIED"
        sla_minutes = 5
        next_action = "Cảnh báo nóng Telegram/Zalo cho Closer chốt lịch Demo 15 phút trong < 5 phút."
    elif total >= 45:
        tier = "P2_WARM_PROXY_BUYER"
        sla_minutes = 30
        next_action = "Gửi ngay Bản Tóm Tắt 1 Trang Trình Sếp (kèm xác nhận VAT & NĐ 13/2023) + chuỗi Email D+0/D+2/D+5."
    else:
        tier = "P3_NURTURE"
        sla_minutes = 240
        next_action = "Gửi cẩm nang miễn phí và mời nhấn Quan tâm (Follow) Zalo OA để giữ tương tác hợp lệ ZBS."

    return {
        "total_score": total,
        "priority_tier": tier,
        "buyer_persona_type": persona_type,
        "sla_deadline_minutes": sla_minutes,
        "vat_invoice_required": vat_invoice_required,
        "breakdown": {
            "challenges": c_score,
            "prioritization_timing": p_score,
            "authority": a_score,
            "money_fit": m_score,
        },
        "recommended_action": next_action,
    }


def extract_voc_from_transcripts(
    transcripts: list[dict[str, Any]],
    *,
    office_root: Path,
    novel_alert_threshold: int = 3,
) -> dict[str, Any]:
    voc_path = office_root / "ops" / "VOC_BANK.md"
    battlecards_path = office_root / "departments" / "sales" / "BATTLECARDS.md"
    requests_path = office_root / "ops" / "REQUESTS.md"

    existing_voc_md = voc_path.read_text(encoding="utf-8") if voc_path.exists() else ""
    existing_battlecards = battlecards_path.read_text(encoding="utf-8") if battlecards_path.exists() else ""
    existing_hashes = {
        hashlib.sha1(nfc(line).lower().encode("utf-8")).hexdigest()[:12]
        for line in existing_voc_md.splitlines()
    }

    found_ids = [int(m) for m in re.findall(r"VOC-(\d+)", existing_voc_md)]
    next_idx = (max(found_ids) + 1) if found_ids else 1

    appended: list[dict[str, str]] = []
    cluster_counts: Counter[str] = Counter()

    for conv in transcripts:
        channel = nfc(conv.get("channel", "Zalo OA"))
        for msg in conv.get("messages", []):
            if msg.get("role") != "customer":
                continue
            safe_quote = redact_vn_pii(msg.get("text", "")).replace("|", "/").strip()
            if len(safe_quote.split()) < 6:
                continue
            matched = None
            for cluster_id, emotion_label, pattern, hook_hint in OBJECTION_TAXONOMY_RULES:
                if re.search(pattern, safe_quote, flags=re.IGNORECASE):
                    matched = (cluster_id, emotion_label, hook_hint)
                    break
            if not matched:
                continue

            cluster_id, emotion_label, hook_hint = matched
            cluster_counts[cluster_id] += 1

            q_hash = hashlib.sha1(safe_quote.lower().encode("utf-8")).hexdigest()[:12]
            if q_hash in existing_hashes:
                continue
            existing_hashes.add(q_hash)

            voc_id = f"VOC-{next_idx:03d}"
            next_idx += 1
            appended.append(
                {
                    "voc_id": voc_id,
                    "cluster_id": cluster_id,
                    "emotion": emotion_label,
                    "quote": safe_quote,
                    "source": channel,
                    "hook_hint": hook_hint,
                }
            )

    if appended:
        voc_path.parent.mkdir(parents=True, exist_ok=True)
        if not voc_path.exists():
            voc_path.write_text(
                "# Kho Ngôn Ngữ Đời Thực Khách Hàng (`ops/VOC_BANK.md`)\n\n"
                "| Mã VoC | Cảm xúc / Nhóm | Nguyên văn lời khách (Đã khử PII) | Nguồn | Gợi ý Hook |\n"
                "| :--- | :--- | :--- | :--- | :--- |\n",
                encoding="utf-8",
            )
        with voc_path.open("a", encoding="utf-8") as f:
            for item in appended:
                f.write(
                    f"| `{item['voc_id']}` | {item['emotion']} | \"{item['quote']}\" "
                    f"| {item['source']} | {item['hook_hint']} |\n"
                )

    triggered_alerts: list[str] = []
    today = dt.date.today().isoformat()
    for cluster_id, count in cluster_counts.items():
        if count >= novel_alert_threshold and cluster_id not in existing_battlecards:
            triggered_alerts.append(cluster_id)
            if requests_path.exists():
                with requests_path.open("a", encoding="utf-8") as rf:
                    rf.write(
                        f"| `{today}` | `sales` | `marketing, content` | "
                        f"Phát hiện cụm phản đối mới `{cluster_id}` lặp lại {count} lần trong chat CSKH "
                        f"nhưng chưa có Battlecard. Đề nghị bổ sung vào `BATTLECARDS.md` & `FAQPage`! | `open` |\n"
                    )

    return {
        "ok": True,
        "new_voc_added": len(appended),
        "entries": appended,
        "cluster_counts": dict(cluster_counts),
        "novel_battlecard_alerts": triggered_alerts,
    }
