#!/usr/bin/env bash
set -euo pipefail

export LIGHTPANDA_DISABLE_TELEMETRY=true
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

"$SCRIPT_DIR/lightpanda-crawl.sh" /tmp/lp_batch2 \
  "https://www.gong.io/blog/objection-handling-techniques/" \
  "https://baymard.com/blog/current-state-of-checkout-ux" \
  "https://www.intercom.com/blog/ai-customer-service-best-practices/" \
  "https://www.aprildunford.com/post/a-quickstart-guide-to-positioning" \
  "https://raw.githubusercontent.com/msitarzewski/agency-agents/main/specialized/agents-orchestrator.md" \
  "https://raw.githubusercontent.com/anthropics/skills/main/skills/skill-creator/SKILL.md"

echo "=== 01 AGENTSKILLS.IO OFFICIAL SPEC ==="
cat /tmp/lp_batch1/01_agentskills_io_specification.md | head -n 95

echo "=== 06 YC HOW TO TALK TO USERS ==="
grep -E "^#" /tmp/lp_batch1/06_www_ycombinator_com_library_8g_how_to_talk_to_users.md | head -n 30 || true

echo "=== 04 CXL LANDING PAGE OPTIMIZATION ==="
grep -E "^#" /tmp/lp_batch1/04_cxl_com_blog_landing_page_optimization_.md | head -n 30 || true

echo "=== 05 COPYHACKERS FORMULAS ==="
grep -E "^#" /tmp/lp_batch1/05_copyhackers_com_2015_10_copywriting_formula_.md | head -n 35 || true

echo "=== BATCH 2 EXTRACTIONS ==="
for f in /tmp/lp_batch2/*.md; do
  echo "--- $(basename "$f") ---"
  head -n 65 "$f"
done
