#!/usr/bin/env bash
set -euo pipefail

export LIGHTPANDA_DISABLE_TELEMETRY=true
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

echo "=== SEPAY WEBHOOK PAYLOAD & AUTH ==="
sed -n '70,220p' /tmp/lp_vn_wave2/01_docs_sepay_vn_tich_hop_webhooks_html.md

echo "=== HALLMARK COPY & CONTENT GATES (ANTI-AI-SLOP) ==="
sed -n '120,310p' /tmp/lp_cowork_wave3/07_raw_githubusercontent_com_Nutlope_hallmark_main_skills_hallmark_refere.md

echo "=== COPY-EDITING AI-TELL & SEVEN SWEEPS ==="
sed -n '150,310p' /tmp/lp_deep_wave1/06_raw_githubusercontent_com_coreyhaines31_marketingskills_main_skills_co.md

echo "=== META DECISION SYSTEM KILL/SCALE THRESHOLDS ==="
sed -n '65,195p' /tmp/lp_deep_wave1/01_raw_githubusercontent_com_coreyhaines31_marketingskills_main_skills_ad.md
