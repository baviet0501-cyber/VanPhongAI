#!/usr/bin/env bash
set -euo pipefail

export LIGHTPANDA_DISABLE_TELEMETRY=true
LP="${HOME}/.local/bin/lightpanda"
OUT_DIR="${1:-/tmp/lp_research}"
mkdir -p "$OUT_DIR"

shift || true

idx=0
for url in "$@"; do
  idx=$((idx + 1))
  slug=$(echo "$url" | sed -E 's#https?://##; s#[^a-zA-Z0-9]+#_#g' | cut -c1-70)
  outfile="${OUT_DIR}/$(printf '%02d' "$idx")_${slug}.md"
  (
    echo "<!-- SOURCE: $url -->" > "$outfile"
    if "$LP" fetch --obey-robots --dump markdown --log-level fatal "$url" >> "$outfile" 2>/dev/null; then
      echo "[OK-LP] $url -> $(wc -c < "$outfile") bytes"
    else
      curl -fsSL "$url" >> "$outfile" 2>/dev/null || true
      echo "[FALLBACK] $url -> $(wc -c < "$outfile") bytes"
    fi
  ) &
done
wait
echo "=== CRAWL COMPLETE IN $OUT_DIR ==="
ls -lh "$OUT_DIR"
