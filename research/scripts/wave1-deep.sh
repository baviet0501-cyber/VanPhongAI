#!/usr/bin/env bash
set -euo pipefail

export LIGHTPANDA_DISABLE_TELEMETRY=true
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

"$SCRIPT_DIR/lightpanda-crawl.sh" /tmp/lp_deep_wave1 \
  "https://raw.githubusercontent.com/coreyhaines31/marketingskills/main/skills/ads/references/meta-decision-system.md" \
  "https://raw.githubusercontent.com/coreyhaines31/marketingskills/main/skills/ads/references/b2b-paid-playbook.md" \
  "https://raw.githubusercontent.com/coreyhaines31/marketingskills/main/skills/ads/references/payback-period.md" \
  "https://raw.githubusercontent.com/coreyhaines31/marketingskills/main/skills/offers/references/value-equation.md" \
  "https://raw.githubusercontent.com/coreyhaines31/marketingskills/main/skills/offers/references/offer-anatomy.md" \
  "https://raw.githubusercontent.com/coreyhaines31/marketingskills/main/skills/copy-editing/SKILL.md" \
  "https://raw.githubusercontent.com/coreyhaines31/marketingskills/main/skills/churn-prevention/SKILL.md" \
  "https://raw.githubusercontent.com/coreyhaines31/marketingskills/main/skills/revops/SKILL.md" \
  "https://raw.githubusercontent.com/Nutlope/hallmark/main/skills/hallmark/SKILL.md"

for f in /tmp/lp_deep_wave1/*.md; do
  echo "==================== $(basename "$f") ===================="
  head -n 80 "$f"
done
