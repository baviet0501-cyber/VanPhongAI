#!/usr/bin/env python3
"""Synchronize the Canonical 9 Elite AI Staff manifests across `.claude/agents/`, `agents/`, `departments/` & `.paperclip.yaml`."""

from __future__ import annotations

import shutil
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO_ROOT / "src"))

from ai_office.office_ops import NINE_ELITE_STAFF  # noqa: E402
from ai_office.paperclip_validator import validate_paperclip_package  # noqa: E402

COMMON_LAW_10 = """## Luật Chung Của Văn Phòng (10 Điều Bắt Buộc — Không Ngoại Lệ)
1. Giá, quyền lợi, chính sách, số liệu: CHỈ lấy từ kho `VERIFIED` trong `office_brain.db` / `wiki/`. Không có -> ghi rõ `"chưa có dữ liệu"` và hỏi lại.
2. Mọi nhận định thị trường bắt buộc kèm link nguồn (`source_ref`).
3. Tách rõ `[DỮ KIỆN]` (có nguồn `VERIFIED`) và `[GIẢ ĐỊNH]` (`HYPOTHESIS`).
4. Cấm tự viết lời chứng thực ảo, cam kết thu nhập, con số phần trăm không nguồn hay khan hiếm giả.
5. Không chắc -> hỏi. Tuyệt đối không đoán mò cho đủ câu trả lời.
6. Nhận việc từ `chief-of-staff` qua bảng `office_tasks` (`ops/TASKS_BOARD.md`). Cấm tự ý giao việc trực tiếp sang nhân sự khác (Luật tối đa 2 tầng).
7. Tự chấm Lớp 1 (`verify_vietnamese_copy` + tiêu chí riêng) trước khi nộp chấm chéo Lớp 2 (`>= 8/10`).
8. Xong việc ghi rõ kết quả, đường dẫn tệp, bằng chứng kiểm tra. Kẹt -> chuyển `blocked` kèm lý do.
9. Thông tin ảnh hưởng tới đồng nghiệp -> lưu ngay vào `office_brain.db` (`wiki/`), không giữ riêng trong phiên chat.
10. Chi tiền, đổi ngân sách ads, hoàn tiền/giảm giá, xóa dữ liệu/đổi TK nhận tiền, gửi cam kết mới ngoài FAQ: KHÓA CỨNG LÀN ĐỎ (chờ CEO duyệt, không bao giờ lên Lv.5).
"""

ROLE_MAP: dict[str, tuple[str, str, str]] = {
    "chief-of-staff": ("ceo", "crown", "opus"),
    "market-researcher": ("researcher", "search", "sonnet"),
    "content-studio-writer": ("general", "file-code", "sonnet"),
    "creative-media-producer": ("designer", "wand", "sonnet"),
    "ads-growth-optimizer": ("devops", "radar", "sonnet"),
    "offer-sales-copywriter": ("cmo", "target", "opus"),
    "sales-cskh-specialist": ("pm", "message-square", "sonnet"),
    "finance-roi-auditor": ("cfo", "database", "sonnet"),
    "tech-payment-guardian": ("cto", "shield", "opus"),
}


def sync_nine_staff(root: Path = REPO_ROOT) -> dict:
    shutil.rmtree(root / "agents", ignore_errors=True)
    (root / "agents").mkdir(parents=True, exist_ok=True)
    (root / ".claude" / "agents").mkdir(parents=True, exist_ok=True)
    for old_md in (root / ".claude" / "agents").glob("*.md"):
        old_md.unlink()

    paperclip_lines = [
        "schema: paperclip/v1",
        "schemaVersion: 7",
        "company:",
        "  requireBoardApprovalForNewAgents: true",
        "  feedbackDataSharingEnabled: false",
        "sidebar:",
        "  agents:",
    ]
    for s in NINE_ELITE_STAFF:
        paperclip_lines.append(f"    - {s['slug']}")
    paperclip_lines.append("agents:")

    for s in NINE_ELITE_STAFF:
        slug = s["slug"]
        pc_role, pc_icon, claude_short_model = ROLE_MAP[slug]
        reports_to = "null" if slug == "chief-of-staff" else "chief-of-staff"

        ag_dir = root / "agents" / slug
        ag_dir.mkdir(parents=True, exist_ok=True)
        (ag_dir / "AGENTS.md").write_text(
            f"---\n"
            f'name: "{s["display_name"]}"\n'
            f'title: "{s["role_one_liner"][:95]}"\n'
            f"reportsTo: {reports_to}\n"
            f"role: {pc_role}\n"
            f"kind: agent\n"
            f"skills:\n"
            f"  - paperclip\n"
            f"---\n\n"
            f"# {s['display_name']} (`{slug}`)\n\n"
            f"{s['role_one_liner']}\n\n"
            f"- **Khối:** {s['block']}\n"
            f"- **Người chấm chéo đầu ra:** `{s['peer_reviewer']}`\n"
            f"- **Nấc tin cậy khởi điểm:** `Lv.{s['initial_trust_level']}`\n\n"
            f"{COMMON_LAW_10}",
            encoding="utf-8",
        )

        paperclip_lines.extend(
            [
                f"  {slug}:",
                f"    role: {pc_role}",
                f"    icon: {pc_icon}",
                f'    capabilities: "{s["role_one_liner"]}"',
                "    adapter:",
                "      type: claude_local",
                "      config:",
                f"        model: {s['model']}",
            ]
        )
        if slug == "chief-of-staff":
            paperclip_lines.extend(
                [
                    "    permissions:",
                    "      canCreateAgents: true",
                    "      canCreateSkills: true",
                ]
            )

        skills_bullets = "\n".join(f"- `departments/{s['department']}/{sk}`" for sk in s["skills"])
        (root / ".claude" / "agents" / f"{slug}.md").write_text(
            f"---\n"
            f"name: {slug}\n"
            f"description: {s['display_name']} ({s['block']}). {s['role_one_liner']}\n"
            f"model: {claude_short_model}\n"
            f"effort: high\n"
            f"maxTurns: 25\n"
            f"memory: project\n"
            f"---\n\n"
            f"# SOUL: {s['display_name']} (`{slug}`)\n\n"
            f"- **Vai trò duy nhất:** {s['role_one_liner']}\n"
            f"- **Khối chuyên môn:** {s['block']} | **Phòng:** `{s['department']}`\n"
            f"- **Người chấm chéo Lớp 2 (`>= 8/10`):** `{s['peer_reviewer']}`\n"
            f"- **Nấc tự chủ khởi điểm:** `Lv.{s['initial_trust_level']}` (Đủ 10 bài liên tiếp >=8/10 đề xuất lên Lv.4; sai 1 lần tự giáng về Lv.3)\n\n"
            f"## Bộ Kỹ Năng Chuẩn Hóa (`SKILL`)\n"
            f"{skills_bullets}\n\n"
            f"{COMMON_LAW_10}",
            encoding="utf-8",
        )

        dept_dir = root / "departments" / s["department"]
        dept_dir.mkdir(parents=True, exist_ok=True)
        for sk in s["skills"]:
            sk_path = dept_dir / sk
            if not sk_path.exists():
                sk_path.write_text(
                    f"# Quy Trình Kỹ Năng Chuẩn: `{sk}` — {s['display_name']}\n\n"
                    f"1. **Đầu vào bắt buộc:** Đọc `CURRENT_RULES.md`, tra cứu dữ kiện `VERIFIED` trong `office_brain.db` và yêu cầu từ bảng `ops/TASKS_BOARD.md`.\n"
                    f"2. **Thực thi chuyên môn:** {s['role_one_liner']}\n"
                    f"3. **Tiêu chí Tự chấm Lớp 1:** Chạy `verify_vietnamese_copy` đạt >= 85/100, kiểm tra đủ nguồn `VERIFIED`, không vượt thẩm quyền Làn Đỏ.\n"
                    f"4. **Bàn giao Chấm chéo Lớp 2:** Gửi sang `{s['peer_reviewer']}` chấm thang `5x2 = 10 điểm` (từ `8/10` mới qua).\n",
                    encoding="utf-8",
                )

    (root / ".paperclip.yaml").write_text("\n".join(paperclip_lines) + "\n", encoding="utf-8")
    return validate_paperclip_package(root)


if __name__ == "__main__":
    res = sync_nine_staff()
    print(res)
    if not res["ok"] or res["agent_count"] != 9:
        raise SystemExit(1)
