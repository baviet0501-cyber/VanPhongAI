#!/usr/bin/env bash
# ==============================================================================
# Zero-Trust Access Option A (Khuyên Dùng): Tailscale Serve HTTPS + WebSocket
# ==============================================================================
# Chuyển tiếp HTTPS trên mạng riêng Tailnet vào 127.0.0.1:3100.
# KHÔNG mở bất kỳ port public nào trên tường lửa VPS (UFW/Security Group)!
# ==============================================================================
set -euo pipefail

if ! command -v tailscale >/dev/null 2>&1; then
  echo "Chưa cài đặt Tailscale. Cài nhanh bằng: curl -fsSL https://tailscale.com/install.sh | sh"
  exit 1
fi

TS_DNS="$(tailscale status --json | jq -r '.Self.DNSName // empty' | sed 's/\.$//')"
if [ -z "${TS_DNS}" ]; then
  echo "Tailscale chưa đăng nhập. Chạy: sudo tailscale up"
  exit 1
fi

sudo tailscale serve --bg --https=443 http://127.0.0.1:3100
echo "==> Đã bật Tailscale Serve HTTPS!"
echo "==> Hãy thêm --allowed-host ${TS_DNS} vào ExecStart của ai-office-web.service nếu dùng tên miền Tailnet."
echo "==> Mở trên điện thoại/laptop (cùng Tailnet): https://${TS_DNS}/?token=<SERVER_TOKEN>"
