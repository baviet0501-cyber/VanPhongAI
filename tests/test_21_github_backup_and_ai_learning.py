from __future__ import annotations

import hashlib
import json
from pathlib import Path
import pytest

from ai_office.github_backup import (
    compute_git_blob_sha1,
    export_github_tree_files,
    parse_github_repo_slug,
    prune_ephemeral_tables,
)
from ai_office.memory_store import OfficeMemoryStore
from ai_office.office_ops import OfficeOperationsEngine
from ai_office.security import deidentify_training_text, redact_secrets
from ai_office.skill_evolution import ensure_skill_evolution_schema


def test_redact_fine_grained_pat_and_deidentify_pii() -> None:
    raw = (
        "Token mới github_pat_11ABCDEFG0123456789abcdef_XYZ0123456789abcdefghij "
        "và glpat-abcdef0123456789ABCDEF. "
        "Gọi chị Lan 0912345678 hoặc +84987654321, email lan.nguyen@shop.vn, STK 19034567890123."
    )
    redacted = redact_secrets(raw)
    assert "github_pat_" not in redacted
    assert "«REDACTED_GITHUB_TOKEN»" in redacted
    assert "glpat-" not in redacted

    anon = deidentify_training_text(raw)
    assert "github_pat_" not in anon
    assert "0912345678" not in anon
    assert "+84987654321" not in anon
    assert "lan.nguyen@shop.vn" not in anon
    assert "19034567890123" not in anon
    assert "<SDT>" in anon
    assert "<EMAIL>" in anon
    assert "<SO_TK>" in anon


def test_parse_github_repo_slug_validation() -> None:
    assert parse_github_repo_slug("khach-hang/bo-nho-cty") == "khach-hang/bo-nho-cty"
    assert parse_github_repo_slug("https://github.com/Khach-Hang/Bo-Nho.git/") == "Khach-Hang/Bo-Nho"
    assert parse_github_repo_slug("git@github.com:cong-ty-a/backup_repo.git") == "cong-ty-a/backup_repo"

    for bad in (
        "",
        "only-one-part",
        "https://gitlab.com/a/b",
        "https://tok@github.com/a/b",
        "../escape/repo",
        "owner/repo/extra",
    ):
        with pytest.raises(ValueError):
            parse_github_repo_slug(bad)


def test_export_ai_learning_separates_gold_from_ledger_and_drops_noise(tmp_path: Path) -> None:
    ws = tmp_path / "cty-demo"
    (ws / ".memory").mkdir(parents=True)
    (ws / "wiki").mkdir(parents=True)
    (ws / "ops").mkdir(parents=True)
    (ws / "company.json").write_text(
        json.dumps(
            {
                "slug": "cty-demo",
                "display_name": "Công ty Demo",
                "industry_template": "ban-hang-online",
                "schema_version": "5.0.0",
            },
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )
    (ws / "wiki" / "san-pham.md").write_text("# Sản phẩm\n\nGói eSIM Nhật Bản 199.000đ\n", encoding="utf-8")

    store = OfficeMemoryStore(db_path=ws / ".memory" / "office_brain.db", office_root=ws, enable_neural=False)
    ensure_skill_evolution_schema(store.conn)
    ops = OfficeOperationsEngine(store)

    # Seed coaching lesson with PII + fine-grained PAT
    store.conn.execute(
        """
        INSERT INTO coaching_lessons (department, rule_summary, wrong_pattern, right_pattern, diff_excerpt, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (
            "marketing",
            "Không tự bịa miễn phí ship; liên hệ CSKH 0909123456",
            "Freeship toàn quốc mọi đơn (token github_pat_11ABCDEFG0123456789abcdef_XYZ0123456789abcdefghij)",
            "Phí giao hàng tính theo khu vực, đơn từ 500k miễn phí ship",
            "- Freeship\n+ Đơn từ 500k",
            "2026-12-04T02:00:00+00:00",
        ),
    )
    # Seed golden example
    store.conn.execute(
        """
        INSERT INTO skill_golden_examples (skill_slug, agent_slug, task_code, total_score, excerpt_markdown, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        ("viet-bai-chuyen-doi", "content-writer", "NV-101", 9, "# Bài mẫu xuất sắc cho a@b.vn", "2026-12-04T02:05:00+00:00"),
    )
    # Seed domain memory
    store.remember(
        department="sales",
        category="policy",
        title="Chính sách đổi trả",
        content="Đổi mới eSIM trong 24h nếu lỗi kích hoạt, gửi mail hotro@ctydemo.vn",
        confidence_tier="VERIFIED",
    )
    # Seed financial order (must stay in company-ledger, NEVER in ai-learning)
    ops.create_pending_order(
        order_code="DH2026120401",
        product_name="eSIM Nhật 7 ngày",
        amount_vnd=199000,
        customer_email_masked="kh***@gmail.com",
    )
    # Seed excessive choreography noise
    for idx in range(520):
        store.conn.execute(
            "INSERT INTO choreography_events (event_type, from_slug, bubble_text, created_at) VALUES ('walk', 'ceo', ?, '2026-12-04T00:00:00+00:00')",
            (f"Bước {idx}",),
        )
    store.conn.commit()

    pruned = prune_ephemeral_tables(store.conn, max_choreo=500)
    assert pruned["choreography_deleted"] == 20

    files_1 = export_github_tree_files(store, ops)
    files_2 = export_github_tree_files(store, ops)

    # Deterministic across back-to-back runs
    assert set(files_1.keys()) == set(files_2.keys())
    for path_key, data_1 in files_1.items():
        assert compute_git_blob_sha1(data_1) == compute_git_blob_sha1(files_2[path_key]), f"Non-deterministic file: {path_key}"

    # Git blob SHA-1 formula check
    sample = b"hello\n"
    expected_sha = hashlib.sha1(b"blob 6\x00hello\n").hexdigest()
    assert compute_git_blob_sha1(sample) == expected_sha

    # Check ai-learning files exist & PII/secrets are scrubbed
    assert "ai-learning/dpo_preferences.jsonl" in files_1
    assert "ai-learning/sft_golden_examples.jsonl" in files_1
    assert "ai-learning/domain_knowledge.jsonl" in files_1
    assert "company-ledger/finance_ledger.jsonl" in files_1
    assert "company-ledger/operations_state.jsonl" in files_1

    dpo_lines = [json.loads(ln) for ln in files_1["ai-learning/dpo_preferences.jsonl"].decode("utf-8").splitlines() if ln.strip()]
    assert len(dpo_lines) == 1
    dpo = dpo_lines[0]
    assert dpo["industry_template"] == "ban-hang-online"
    assert isinstance(dpo["prompt"], list) and isinstance(dpo["chosen"], list) and isinstance(dpo["rejected"], list)
    dpo_raw = files_1["ai-learning/dpo_preferences.jsonl"].decode("utf-8")
    assert "0909123456" not in dpo_raw
    assert "github_pat_" not in dpo_raw
    assert "<SDT>" in dpo_raw

    # Ensure financial order is ONLY in company-ledger, NEVER leaked into ai-learning
    for k, v in files_1.items():
        txt = v.decode("utf-8")
        assert "Bước 519" not in txt  # choreography_events excluded everywhere
        if k.startswith("ai-learning/"):
            assert "199000" not in txt
            assert "eSIM Nhật 7 ngày" not in txt

    ledger_txt = files_1["company-ledger/finance_ledger.jsonl"].decode("utf-8")
    assert "eSIM Nhật 7 ngày" in ledger_txt

    store.close()
