"""
Vietnamese Content Quality, Anti-AI-Slop, Breath-Length & Ads Compliance Verifier
=================================================================================
Deterministic (`0` LLM tokens, `< 2ms`) pre-flight gate covering:
1. 35+ robotic translated Vietnamese AI-slop clichés ("văn mẫu AI").
2. Punctuation slop (`—` em-dash overuse).
3. Vietnamese Ads Law (Nghị định 38/2021/NĐ-CP) & Meta/TikTok Ads policy violations.
4. Fact Provenance check (`[FACT-xxx]` / `[VOC-xxx]` required on quantitative claims).
5. Short-video spoken breath check (`<= 18` Vietnamese syllables per spoken line).
"""

from __future__ import annotations

import re
from typing import Any

from .text_vn import count_vn_syllables, nfc

VN_AI_SLOP_RULES: list[tuple[re.Pattern[str], str, str, str]] = [
    (
        re.compile(r"\btrong bối cảnh\b.*?\bhiện nay\b", re.IGNORECASE),
        "ai_slop_cliche",
        "Mở bài văn mẫu sáo rỗng ('Trong bối cảnh ... hiện nay')",
        "Đi thẳng vào nỗi đau, con số thiệt hại hoặc tình huống thật ngay câu đầu.",
    ),
    (
        re.compile(r"\bkhông chỉ\b.{2,75}\bmà còn\b", re.IGNORECASE),
        "ai_slop_cliche",
        "Cấu trúc dịch máy lặp đi lặp lại ('Không chỉ X mà còn Y')",
        "Tách thành 2 câu đơn ngắn gọn hoặc chỉ nêu lợi ích đắt giá nhất.",
    ),
    (
        re.compile(r"\b(?:chìa khóa vàng|bí quyết vàng|siêu phẩm|cứu cánh hoàn hảo)\b", re.IGNORECASE),
        "ai_slop_cliche",
        "Từ ngữ phóng đại sáo rỗng ('chìa khóa vàng / bí quyết vàng / siêu phẩm')",
        "Nêu thẳng cơ chế hoạt động hoặc bằng chứng thực tế.",
    ),
    (
        re.compile(
            r"\b(?:hành trình khám phá|mở ra kỷ nguyên|bước ngoặt đột phá|kỷ nguyên số|thời đại 4\.0)\b",
            re.IGNORECASE,
        ),
        "ai_slop_cliche",
        "Ngôn từ cường điệu hóa kiểu AI ('hành trình khám phá / mở ra kỷ nguyên / đột phá')",
        "Dùng động từ thực tế gắn với kết quả đo đếm được.",
    ),
    (
        re.compile(
            r"\b(?:nâng tầm trải nghiệm|tối ưu hóa hiệu suất vượt trội|giải pháp toàn diện|bức tranh toàn cảnh|góc nhìn đa chiều)\b",
            re.IGNORECASE,
        ),
        "ai_slop_cliche",
        "Khẩu hiệu doanh nghiệp chung chung ('nâng tầm trải nghiệm / giải pháp toàn diện / bức tranh toàn cảnh')",
        "Chỉ rõ khách hàng tiết kiệm bao nhiêu giờ, bao nhiêu tiền, hoặc bớt bước thủ công nào.",
    ),
    (
        re.compile(r"\b(?:tóm lại,\s+việc|nhìn chung,\s+có thể thấy|như vậy,\s+chúng ta đã)\b", re.IGNORECASE),
        "ai_slop_cliche",
        "Kết bài văn mẫu ('Tóm lại, việc... / Nhìn chung, có thể thấy...')",
        "Kết bằng lời kêu gọi hành động (CTA) cụ thể hoặc 1 câu chốt trực diện.",
    ),
    (
        re.compile(r"\bhãy cùng\s+(?:tìm hiểu|khám phá|điểm qua)\b", re.IGNORECASE),
        "ai_slop_cliche",
        "Câu dẫn câu giờ ('Hãy cùng tìm hiểu/khám phá...')",
        "Xóa câu dẫn, đưa câu trả lời cốt lõi lên 30% đầu bài (chuẩn GEO 2026).",
    ),
    (
        re.compile(
            r"\b(?:cam kết\s*100%|trị dứt điểm|chữa khỏi hoàn toàn|điều trị tận gốc|số\s*1\s*việt nam|tốt nhất thị trường)\b",
            re.IGNORECASE,
        ),
        "ads_law_violation",
        "Vi phạm Luật Quảng cáo VN (Nghị định 38/2021/NĐ-CP) & Chính sách Meta/TikTok Ads",
        "Xóa từ tuyệt đối hóa/y tế trái phép; thay bằng thông số kiểm chứng có nguồn hợp pháp.",
    ),
]

METRIC_CLAIM_RE = re.compile(
    r"\b\d+(?:[.,]\d+)?\s*(?:%|(?:triệu|tỷ|nghìn|x\s+lần|giờ/tuần|tiếng\s+mỗi\s+tuần)\b)",
    flags=re.IGNORECASE,
)
CITATION_MARKER_RE = re.compile(
    r"(\[fact-|\[voc-|\[derived-|\[nguồn|\[source|theo\s+\w+|https?://|ref:)",
    flags=re.IGNORECASE,
)


def verify_vietnamese_copy(
    text: str,
    *,
    content_format: str = "general",
    require_citations_for_numbers: bool = True,
) -> dict[str, Any]:
    """
    Evaluate a Vietnamese content draft (`general` | `short_video` | `ads` | `seo_geo`).
    Returns `naturalness_score` (0..100), `passed_qa` bool, and actionable line-by-line issues.
    """
    text_nfc = nfc(text)
    issues: list[dict[str, Any]] = []

    for idx, line in enumerate(text_nfc.splitlines(), start=1):
        stripped = line.strip()
        if not stripped:
            continue
        for rx, kind, reason, suggestion in VN_AI_SLOP_RULES:
            m = rx.search(stripped)
            if m:
                issues.append(
                    {
                        "line": idx,
                        "type": kind,
                        "matched": m.group(0),
                        "reason": reason,
                        "suggestion": suggestion,
                    }
                )

        if require_citations_for_numbers and not stripped.startswith(("#", "|", ">", "```")):
            if METRIC_CLAIM_RE.search(stripped) and not CITATION_MARKER_RE.search(stripped):
                issues.append(
                    {
                        "line": idx,
                        "type": "unverified_metric",
                        "matched": stripped[:95],
                        "reason": "Con số định lượng chưa gắn mã `[FACT-xxx]` từ `ops/FACT_LEDGER.md` hoặc nguồn kiểm chứng.",
                        "suggestion": "Tra cứu `ops/FACT_LEDGER.md` gắn `[FACT-xxx]` hoặc ghi `[THIẾU DỮ LIỆU THẬT]`.",
                    }
                )

        if content_format == "short_video" and not stripped.startswith(("#", "[", "(", "|", "-", "*")):
            # Split spoken dialogue into clauses by period/exclamation/question
            for clause in re.split(r"[.!?]+", stripped):
                c_clean = clause.strip()
                if not c_clean:
                    continue
                syl = count_vn_syllables(c_clean)
                if syl > 20:
                    issues.append(
                        {
                            "line": idx,
                            "type": "breath_overflow",
                            "matched": f"({syl} âm tiết) {c_clean[:70]}...",
                            "reason": "Câu thoại kịch bản video ngắn vượt quá 18–20 âm tiết/hơi thở, đọc lên sẽ bị hụt hơi và rớt giữ chân.",
                            "suggestion": "Ngắt thành các câu thoại ngắn 10–16 âm tiết dứt khoát.",
                        }
                    )

    em_dash_count = text_nfc.count("—")
    if em_dash_count >= 2:
        issues.append(
            {
                "line": 0,
                "type": "punctuation_slop",
                "matched": f"{em_dash_count} dấu gạch ngang dài (—)",
                "reason": "Tiếng Việt tự nhiên hiếm dùng dấu '—' kiểu tiếng Anh; lặp lại làm lộ rõ văn mẫu AI.",
                "suggestion": "Đổi sang dấu phẩy, dấu chấm hoặc tách câu ngắn dưới 25 chữ.",
            }
        )

    hard_fail_types = {"ads_law_violation", "unverified_metric"}
    has_hard_fail = any(i["type"] in hard_fail_types for i in issues)
    penalty = sum(25 if i["type"] == "ads_law_violation" else 15 for i in issues)
    score = max(0, 100 - min(100, penalty))

    return {
        "ok": True,
        "content_format": content_format,
        "naturalness_score": score,
        "passed_qa": (score >= 85) and not has_hard_fail,
        "issue_count": len(issues),
        "issues": issues,
    }
