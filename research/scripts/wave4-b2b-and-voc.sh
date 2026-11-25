#!/usr/bin/env bash
set -euo pipefail
export LIGHTPANDA_DISABLE_TELEMETRY=true
LP="$HOME/.local/bin/lightpanda"
OUT="/tmp/lp_wave4_domains"
mkdir -p "$OUT"

echo "=== 1. Fetching SePay MCP/Webhook Deep Docs + Remaining Domain Skills with Lightpanda ==="
URLS=(
  "sepay-mcp|https://developer.sepay.vn/vi/agents/mcp/codex"
  "sepay-auth|https://developer.sepay.vn/vi/sepay-webhooks/xac-thuc"
  "sales-enablement|https://raw.githubusercontent.com/coreyhaines31/marketingskills/main/skills/sales-enablement/SKILL.md"
  "pricing-strategy|https://raw.githubusercontent.com/coreyhaines31/marketingskills/main/skills/pricing-strategy/SKILL.md"
  "competitor-alternatives|https://raw.githubusercontent.com/coreyhaines31/marketingskills/main/skills/competitor-alternatives/SKILL.md"
  "ad-creative|https://raw.githubusercontent.com/coreyhaines31/marketingskills/main/skills/ad-creative/SKILL.md"
  "onboarding-cro|https://raw.githubusercontent.com/coreyhaines31/marketingskills/main/skills/onboarding-cro/SKILL.md"
  "social-content|https://raw.githubusercontent.com/coreyhaines31/marketingskills/main/skills/social-content/SKILL.md"
)

for entry in "${URLS[@]}"; do
  name="${entry%%|*}"
  url="${entry#*|}"
  "$LP" fetch --dump markdown --obey-robots --http_timeout 15000 "$url" > "$OUT/${name}.md" 2>/dev/null || true
  echo "Fetched $name: $(wc -c < "$OUT/${name}.md") bytes"
done

echo ""
echo "=== 2. SePay MCP & Webhook Auth ==="
head -n 120 "$OUT/sepay-mcp.md" "$OUT/sepay-auth.md" 2>/dev/null || true

echo ""
echo "=== 3. Unread Wave 1 Gems (Payback, Value Eq, Offer Anatomy, Churn, RevOps) ==="
for f in /tmp/lp_deep_wave1/02_* /tmp/lp_deep_wave1/03_* /tmp/lp_deep_wave1/04_* /tmp/lp_deep_wave1/05_* /tmp/lp_deep_wave1/07_* /tmp/lp_deep_wave1/08_*; do
  if [ -f "$f" ]; then
    echo ">>> FILE: $(basename "$f") ($(wc -l < "$f") lines)"
    head -n 85 "$f"
    echo ""
  fi
done

echo ""
echo "=== 4. Unread Wave 3 Gems (Claude-Mem Cowork, Cost Report, Chief-of-Staff, Wizard, Retro) ==="
for f in /tmp/lp_cowork_wave3/01_* /tmp/lp_cowork_wave3/02_* /tmp/lp_cowork_wave3/04_* /tmp/lp_cowork_wave3/05_* /tmp/lp_cowork_wave3/06_*; do
  if [ -f "$f" ]; then
    echo ">>> FILE: $(basename "$f") ($(wc -l < "$f") lines)"
    head -n 95 "$f"
    echo ""
  fi
done

echo ""
echo "=== 5. Wave 4 Domain Skills Summary ==="
for f in "$OUT"/sales-enablement.md "$OUT"/pricing-strategy.md "$OUT"/competitor-alternatives.md "$OUT"/ad-creative.md "$OUT"/onboarding-cro.md "$OUT"/social-content.md; do
  if [ -s "$f" ]; then
    echo ">>> FILE: $(basename "$f") ($(wc -l < "$f") lines)"
    head -n 80 "$f"
    echo ""
  fi
done
