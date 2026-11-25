#!/usr/bin/env bash
set -euo pipefail
export LIGHTPANDA_DISABLE_TELEMETRY=true
LP="$HOME/.local/bin/lightpanda"
OUT="/tmp/lp_wave6_slide08"
mkdir -p "$OUT"

URLS=(
  "mos-skill|https://raw.githubusercontent.com/Yuzzyuk/marketing-os/main/skills/marketing-os/SKILL.md"
  "mos-brand-tpl|https://raw.githubusercontent.com/Yuzzyuk/marketing-os/main/skills/marketing-os/brand-context.template.md"
  "mos-hooks|https://raw.githubusercontent.com/Yuzzyuk/marketing-os/main/skills/marketing-os/references/hooks.md"
  "mos-ads-diag|https://raw.githubusercontent.com/Yuzzyuk/marketing-os/main/skills/marketing-os/references/ads-diagnostics.md"
  "mos-rubric|https://raw.githubusercontent.com/Yuzzyuk/marketing-os/main/skills/marketing-os/references/audit-rubric.md"
  "mos-slop|https://raw.githubusercontent.com/Yuzzyuk/marketing-os/main/skills/marketing-os/references/slop-patterns.md"
  "bm-conventions|https://raw.githubusercontent.com/boringmarketer/boring-marketing-skills/main/_system/CONVENTIONS.md"
  "bm-brand-schema|https://raw.githubusercontent.com/boringmarketer/boring-marketing-skills/main/_system/schemas/brand-manifest.schema.json"
  "bm-ad-matrix-schema|https://raw.githubusercontent.com/boringmarketer/boring-marketing-skills/main/_system/schemas/ad-matrix.schema.json"
  "bm-voc-schema|https://raw.githubusercontent.com/boringmarketer/boring-marketing-skills/main/_system/schemas/voc.schema.json"
  "bm-voice-schema|https://raw.githubusercontent.com/boringmarketer/boring-marketing-skills/main/_system/schemas/voice-profile.schema.json"
  "bm-atomizer|https://raw.githubusercontent.com/boringmarketer/boring-marketing-skills/main/skills/content-atomizer/SKILL.md"
  "bm-fanout|https://raw.githubusercontent.com/boringmarketer/boring-marketing-skills/main/automations/workflows/campaign-fanout.md"
  "adkit-mcp|https://raw.githubusercontent.com/adkit/ads-skills/main/skills/adkit/mcp.md"
  "adkit-meta|https://raw.githubusercontent.com/adkit/ads-skills/main/skills/meta-ads/SKILL.md"
  "adkit-meta-results|https://raw.githubusercontent.com/adkit/ads-skills/main/skills/meta-ads-strategy/8-results.md"
)

for entry in "${URLS[@]}"; do
  name="${entry%%|*}"
  url="${entry#*|}"
  "$LP" fetch --dump markdown --obey-robots --http_timeout 15000 "$url" > "$OUT/${name}.md" 2>/dev/null || true
  echo "Fetched $name: $(wc -c < "$OUT/${name}.md") bytes"
done

echo ""
echo "=== 1. MARKETING-OS HOOKS & ADS DIAGNOSTICS & RUBRIC ==="
for f in "$OUT/mos-hooks.md" "$OUT/mos-ads-diag.md" "$OUT/mos-rubric.md" "$OUT/mos-brand-tpl.md"; do
  echo ">>> $(basename "$f") ($(wc -l < "$f") lines)"
  cat "$f"
  echo ""
done

echo "=== 2. BORING-MARKETING SCHEMAS & ATOMIZER & FANOUT ==="
for f in "$OUT/bm-conventions.md" "$OUT/bm-brand-schema.md" "$OUT/bm-ad-matrix-schema.md" "$OUT/bm-voc-schema.md" "$OUT/bm-atomizer.md" "$OUT/bm-fanout.md"; do
  echo ">>> $(basename "$f") ($(wc -l < "$f") lines)"
  cat "$f"
  echo ""
done

echo "=== 3. ADKIT META ADS & MCP ==="
for f in "$OUT/adkit-mcp.md" "$OUT/adkit-meta.md" "$OUT/adkit-meta-results.md"; do
  echo ">>> $(basename "$f") ($(wc -l < "$f") lines)"
  head -n 140 "$f"
  echo ""
done
