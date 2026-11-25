#!/usr/bin/env bash
set -euo pipefail
export LIGHTPANDA_DISABLE_TELEMETRY=true
LP="$HOME/.local/bin/lightpanda"
OUT="/tmp/lp_wave5_sepay"
mkdir -p "$OUT"

"$LP" fetch --dump markdown --obey-robots --http_timeout 15000 "https://developer.sepay.vn/vi/agents/mcp/danh-sach-tool" > "$OUT/tools.md" 2>/dev/null || true
"$LP" fetch --dump markdown --obey-robots --http_timeout 15000 "https://developer.sepay.vn/vi/agents/mcp/quyen-va-bao-mat" > "$OUT/security.md" 2>/dev/null || true
"$LP" fetch --dump markdown --obey-robots --http_timeout 15000 "https://developer.sepay.vn/vi/agents/skills" > "$OUT/skills.md" 2>/dev/null || true

echo "=== SEPAY MCP TOOLS ==="
sed -n '/^# /,$p' "$OUT/tools.md" | head -n 120
echo "=== SEPAY MCP SECURITY ==="
sed -n '/^# /,$p' "$OUT/security.md" | head -n 90
echo "=== SEPAY SKILLS ==="
sed -n '/^# /,$p' "$OUT/skills.md" | head -n 90
