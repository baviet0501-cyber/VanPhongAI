#!/usr/bin/env python3
"""
Unified Command-Line Interface (`ai-office`) for the Vietnamese AI Office v3.0
=============================================================================
Subcommands:
  - `doctor`        : Full system, neural memory, hooks, agents & Paperclip manifest check
  - `brief`         : Print shift-start department brief
  - `remember`      : Store a verified fact in bi-temporal neural/FTS5 memory
  - `recall`        : Query bi-temporal memory (supports unaccented `đ/Đ`, synonyms, `as_of`)
  - `lint-copy`     : Run deterministic Vietnamese Anti-Slop, Breath & Ads Law QA
  - `coach`         : Run `N >= 2` Diff-Coaching trainer from AI draft vs CEO final
  - `repurpose`     : Scaffold synchronized `1 -> 10` omnichannel campaign + Provenance DAG
  - `render-assets` : Render locked `Be Vietnam Pro` 1080x1350 brand PNGs via Playwright
  - `benchmark`     : Run 30-doc, 20-query Vietnamese Retrieval, Copy QA & Security Benchmark
  - `serve`         : Launch the live FastAPI + Vanilla CSS/JS Web Command Center
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from pathlib import Path
from typing import Any

from .copy_qa import verify_vietnamese_copy
from .eval_harness import run_full_scientific_benchmark
from .geo_publisher import OmnichannelRepurposer
from .memory_store import OfficeMemoryStore
from .office_ops import OfficeOperationsEngine, run_three_team_acceptance_tests
from .paperclip_validator import validate_paperclip_package


def _resolve_root() -> Path:
    return Path(os.environ.get("AI_OFFICE_ROOT") or Path(__file__).resolve().parents[2])


def run_doctor(root: Path) -> dict[str, Any]:
    store = OfficeMemoryStore(office_root=root, enable_neural=True)
    ops = OfficeOperationsEngine(store)
    st = store.stats()
    claude_agents = sorted(p.name for p in (root / ".claude" / "agents").glob("*.md"))
    docs_files = sorted(p.name for p in (root / "docs").glob("*.md"))
    hooks_ok = (root / ".claude" / "hooks" / "memory_shield_hook.py").exists()
    paperclip_check = validate_paperclip_package(root)
    team_tests = run_three_team_acceptance_tests()
    pixel_cli_built = (root / "pixel-office" / "dist" / "cli.js").exists()
    pixel_webview_built = (root / "pixel-office" / "dist" / "webview" / "index.html").exists()

    checks = {
        "version": "4.0.0",
        "python_version": sys.version.split()[0],
        "office_root": str(root),
        "neural_vec_enabled": st["neural_vec_enabled"],
        "claude_subagents_count": len(claude_agents),
        "claude_subagents": claude_agents,
        "trust_ladder_count": len(ops.get_trust_roster()),
        "team_acceptance_tests_ok": team_tests["ok"],
        "pixel_2d_3d_office_built": pixel_cli_built and pixel_webview_built,
        "handbooks_count": len(docs_files),
        "anti_amnesia_hook_installed": hooks_ok,
        "paperclip_manifest_valid": paperclip_check["ok"],
        "paperclip_agents_count": paperclip_check.get("agent_count", 0),
        "paperclip_errors": paperclip_check.get("errors", []),
        "db_stats": st,
    }
    checks["healthy"] = bool(
        st["neural_vec_enabled"]
        and len(claude_agents) == 9
        and hooks_ok
        and paperclip_check["ok"]
        and team_tests["ok"]
    )
    store.close()
    return checks


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="ai-office", description="VN AI Office OS v4.0 CLI (2D/3D + 9 Elite Staff)")
    sub = parser.add_subparsers(dest="cmd", required=True)

    sub.add_parser("doctor", help="Kiểm tra sức khỏe toàn diện hệ thống, Neural Memory, 9 Nhân sự & 2D/3D Office")
    sub.add_parser("verify-team", help="Chạy tự động 3 Bài Test Nghiệm Thu Đội (Giao việc, Chống bịa, Quyền hạn)")

    p_ab = sub.add_parser("ab-skill-eval", help="Chấm đấu thầu A/B kỹ năng cũ vs kỹ năng mới trước khi thay thế")
    p_ab.add_argument("--old-text", required=True)
    p_ab.add_argument("--new-text", required=True)
    p_ab.add_argument("--format", default="general", choices=["general", "short_video", "ads", "seo_geo"])

    p_qcmd = sub.add_parser("quick-cmd", help="Thực thi 1 trong 6 lệnh nhanh hằng ngày của CEO")
    p_qcmd.add_argument("command_text")

    p_brief = sub.add_parser("brief", help="In bản tóm tắt đầu ca cho phòng ban")
    p_brief.add_argument("--dept", default="global")

    p_rem = sub.add_parser("remember", help="Lưu sự thật mới vào bộ nhớ đa thời gian")
    p_rem.add_argument("--title", required=True)
    p_rem.add_argument("--content", required=True)
    p_rem.add_argument("--dept", default="global")
    p_rem.add_argument("--category", default="fact")
    p_rem.add_argument("--subject-key", default=None)
    p_rem.add_argument("--source-ref", default="ops/FACT_LEDGER.md")
    p_rem.add_argument("--valid-from", default=None)
    p_rem.add_argument("--confidence", default="VERIFIED", choices=["VERIFIED", "HYPOTHESIS"])
    p_rem.add_argument("--pinned", action="store_true")

    p_rec = sub.add_parser("recall", help="Tra cứu bộ nhớ tiếng Việt (có dấu / không dấu đ / as_of / verified_only)")
    p_rec.add_argument("query")
    p_rec.add_argument("--dept", default=None)
    p_rec.add_argument("--as-of", default=None)
    p_rec.add_argument("--verified-only", action="store_true")
    p_rec.add_argument("--limit", type=int, default=5)

    p_lint = sub.add_parser("lint-copy", help="Chấm điểm chống văn mẫu AI, nhịp thở & Luật Quảng cáo VN")
    p_lint.add_argument("--text", default=None)
    p_lint.add_argument("--file", type=Path, default=None)
    p_lint.add_argument("--format", default="general", choices=["general", "short_video", "ads", "seo_geo"])

    p_coach = sub.add_parser("coach", help="Huấn luyện nhân sự AI từ bản sửa của CEO (N>=2 thành Rule, N>=3 vào SOUL)")
    p_coach.add_argument("--dept", required=True)
    p_coach.add_argument("--rule", required=True)
    p_coach.add_argument("--draft", default=None)
    p_coach.add_argument("--final", default=None)
    p_coach.add_argument("--force", action="store_true")

    p_rep = sub.add_parser("repurpose", help="Khởi tạo chiến dịch 1-ra-10 đồng bộ + đồ thị khóa sự thật")
    p_rep.add_argument("--slug", required=True)
    p_rep.add_argument("--headline", required=True)
    p_rep.add_argument("--fact-id", default="FACT-012")
    p_rep.add_argument("--price", type=int, default=4900000)
    p_rep.add_argument("--benchmark-cost", type=int, default=18000000)

    sub.add_parser("render-assets", help="Render ấn phẩm thương hiệu 1080x1350 bằng Playwright + Be Vietnam Pro")

    p_bench = sub.add_parser("benchmark", help="Chạy bộ kiểm chứng khoa học 20 truy vấn tiếng Việt + Bảo mật")
    p_bench.add_argument("--out", type=Path, default=None)

    p_serve = sub.add_parser("serve", help="Khởi chạy Singleton Python FastAPI Core (:8080)")
    p_serve.add_argument("--host", default="127.0.0.1")
    p_serve.add_argument("--port", type=int, default=8080)

    args = parser.parse_args(argv)
    root = _resolve_root()

    if args.cmd == "doctor":
        res = run_doctor(root)
        print(json.dumps(res, ensure_ascii=False, indent=2))
        return 0 if res["healthy"] else 1

    if args.cmd == "verify-team":
        res = run_three_team_acceptance_tests()
        print(json.dumps(res, ensure_ascii=False, indent=2))
        return 0 if res["ok"] else 1

    if args.cmd == "ab-skill-eval":
        res = OfficeOperationsEngine.run_ab_skill_shadow_eval(
            candidate_a_output=args.old_text,
            candidate_b_output=args.new_text,
            content_format=args.format,
        )
        print(json.dumps(res, ensure_ascii=False, indent=2))
        return 0

    if args.cmd == "quick-cmd":
        store = OfficeMemoryStore(office_root=root)
        ops = OfficeOperationsEngine(store)
        out = ops.execute_quick_command(args.command_text)
        store.close()
        print(json.dumps(out, ensure_ascii=False, indent=2))
        return 0 if out.get("ok") else 1

    if args.cmd == "brief":
        store = OfficeMemoryStore(office_root=root)
        print(store.build_startup_brief(department=args.dept))
        store.close()
        return 0

    if args.cmd == "remember":
        store = OfficeMemoryStore(office_root=root)
        out = store.remember(
            title=args.title,
            content=args.content,
            department=args.dept,
            category=args.category,
            subject_key=args.subject_key,
            source_ref=args.source_ref,
            valid_from=args.valid_from,
            pinned=args.pinned,
            confidence_tier=args.confidence,
        )
        store.close()
        print(json.dumps(out, ensure_ascii=False, indent=2))
        return 0 if out.get("ok") else 1

    if args.cmd == "recall":
        store = OfficeMemoryStore(office_root=root)
        out = store.recall(
            query=args.query,
            department=args.dept,
            as_of=args.as_of,
            limit=args.limit,
            verified_only=args.verified_only,
        )
        store.close()
        print(json.dumps(out, ensure_ascii=False, indent=2))
        return 0

    if args.cmd == "lint-copy":
        txt = args.file.read_text(encoding="utf-8") if args.file else (args.text or "")
        out = verify_vietnamese_copy(txt, content_format=args.format)
        print(json.dumps(out, ensure_ascii=False, indent=2))
        return 0 if out["passed_qa"] else 2

    if args.cmd == "coach":
        store = OfficeMemoryStore(office_root=root)
        out = store.learn_from_feedback(
            department=args.dept,
            rule_summary=args.rule,
            ai_draft=args.draft,
            ceo_final=args.final,
            force_promote=args.force,
        )
        store.close()
        print(json.dumps(out, ensure_ascii=False, indent=2))
        return 0

    if args.cmd == "repurpose":
        rep = OmnichannelRepurposer(root)
        out = rep.scaffold_1_to_10_bundle(
            campaign_slug=args.slug,
            headline=args.headline,
            primary_fact_id=args.fact_id,
            price_vnd=args.price,
            benchmark_cost_vnd=args.benchmark_cost,
        )
        print(json.dumps(out, ensure_ascii=False, indent=2))
        return 0

    if args.cmd == "render-assets":
        script = root / "scripts" / "generate_brand_assets.py"
        proc = subprocess.run([sys.executable, str(script)], cwd=str(root), check=False)
        return proc.returncode

    if args.cmd == "benchmark":
        out_path = args.out or (root / "verification" / "benchmark_results.json")
        res = run_full_scientific_benchmark(out_path)
        for row in res["retrieval_benchmark"]:
            print(
                f"{row['engine']:<62} | Hit@1={row['hit_at_1_pct']:>5}% | "
                f"Hit@3={row['hit_at_3_pct']:>5}% | MRR={row['mrr']:.3f} | "
                f"Stale={row['stale_contamination_pct']:>5}% | p50={row['p50_ms']:>5}ms"
            )
        print(f"\nSaved JSON report -> {out_path}")
        return 0

    if args.cmd == "serve":
        import uvicorn

        from .webapp.server import create_app

        uvicorn.run(create_app(office_root=root), host=args.host, port=args.port, log_level="info")
        return 0

    return 1


if __name__ == "__main__":
    raise SystemExit(main())
