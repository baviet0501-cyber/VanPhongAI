#!/usr/bin/env bash
set -euo pipefail

export LIGHTPANDA_DISABLE_TELEMETRY=true
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

echo "=== WAVE 2: VIETNAM INFRASTRUCTURE & POLICIES ==="
"$SCRIPT_DIR/lightpanda-crawl.sh" /tmp/lp_vn_wave2 \
  "https://docs.sepay.vn/tich-hop-webhooks.html" \
  "https://vietqr.io/" \
  "https://zalo.cloud/zns" \
  "https://developers.facebook.com/docs/messenger-platform/policy/policy-overview" \
  "https://banhang.shopee.vn/edu/article/13956" \
  "https://seller-vn.tiktok.com/university/essay?knowledge_id=7653199562835713"

echo "=== WAVE 3: COWORK MEMORY, CHIEF OF STAFF, COMMUNITY SWEEP & HALLMARK GATES ==="
"$SCRIPT_DIR/lightpanda-crawl.sh" /tmp/lp_cowork_wave3 \
  "https://raw.githubusercontent.com/thedotmack/claude-mem/main/cowork/skills/mem-setup/SKILL.md" \
  "https://raw.githubusercontent.com/thedotmack/claude-mem/main/cowork/skills/agent-cost-report/SKILL.md" \
  "https://raw.githubusercontent.com/thedotmack/claude-mem/main/.claude/skills/community-sweep/SKILL.md" \
  "https://raw.githubusercontent.com/mattpocock/skills/main/skills/in-progress/chief-of-staff/SKILL.md" \
  "https://raw.githubusercontent.com/mattpocock/skills/main/skills/engineering/wizard/SKILL.md" \
  "https://raw.githubusercontent.com/mattpocock/skills/main/skills/engineering/retro/SKILL.md" \
  "https://raw.githubusercontent.com/Nutlope/hallmark/main/skills/hallmark/references/gates.md"

echo "=== EXTRACTING WAVE 1 QUANTITATIVE GEMS ==="
for f in /tmp/lp_deep_wave1/*.md; do
  echo "--- $(basename "$f") ---"
  grep -E "^#+ |\*\*Ceiling|\*\*Kill|\*\*Scale|Rule|Formula|Gate" "$f" | head -n 25 || true
done

echo "=== EXTRACTING WAVE 2 VIETNAM DOCS ==="
for f in /tmp/lp_vn_wave2/*.md; do
  echo "--- $(basename "$f") ---"
  head -n 55 "$f"
done

echo "=== EXTRACTING WAVE 3 COWORK & GATES ==="
for f in /tmp/lp_cowork_wave3/*.md; do
  echo "--- $(basename "$f") ---"
  head -n 65 "$f"
done
