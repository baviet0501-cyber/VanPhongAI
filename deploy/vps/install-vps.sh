#!/usr/bin/env bash
# ==============================================================================
# VN AI Office v5.0.0 (2D Pixel + 3D Voxel Diorama) — Ubuntu 24.04 VPS Installer
# ==============================================================================
# Triển khai trọn gói trên VPS Linux 24/7:
# - Cấu hình zram-tools (nén RAM zstd cho VPS 4GB-8GB RAM)
# - Cài đặt Python Core (:8080, SQLite WAL + VN-FTS5 + sqlite-vec ONNX INT8)
# - Build 2D/3D Living Office (:3100, Fastify + React + Vanilla Three.js r187)
# - Khởi tạo tmux socket độc lập (ai-office) & systemd services bất tử 24/7
# - Tuyệt đối KHÔNG mở port 3100/8080 ra 0.0.0.0 (chỉ lắng nghe 127.0.0.1)
# ==============================================================================
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
APP_USER="${SUDO_USER:-$(whoami)}"
APP_HOME="$(eval echo "~${APP_USER}")"

echo "==> [1/6] Kiểm tra gói hệ thống cơ bản & zram-tools..."
if command -v apt-get >/dev/null 2>&1; then
  sudo apt-get update -qq
  sudo apt-get install -y -qq \
    git curl jq tmux sqlite3 zstd python3 python3-venv python3-pip zram-tools build-essential
  if [ -f /etc/default/zramswap ]; then
    sudo sed -i 's/^#*ALGO=.*/ALGO=zstd/' /etc/default/zramswap || true
    sudo sed -i 's/^#*PERCENT=.*/PERCENT=50/' /etc/default/zramswap || true
    sudo systemctl restart zramswap 2>/dev/null || true
  fi
fi

echo "==> [2/6] Thiết lập môi trường Python Core v5.0.0 (:8080)..."
if [ ! -d "${REPO_DIR}/.venv" ]; then
  python3 -m venv "${REPO_DIR}/.venv"
fi
"${REPO_DIR}/.venv/bin/pip" install --upgrade pip -q
"${REPO_DIR}/.venv/bin/pip" install -e "${REPO_DIR}[neural,web]" -q
"${REPO_DIR}/bin/ai-office" init

echo "==> [3/6] Cài đặt / Build giao diện Văn Phòng Sống 2D + 3D Voxel (:3100)..."
if [ -f "${REPO_DIR}/pixel-office/esbuild.js" ] && [ -d "${REPO_DIR}/pixel-office/server" ]; then
  npm --prefix "${REPO_DIR}/pixel-office" install
  if [ -f "${REPO_DIR}/pixel-office/node_modules/esbuild/install.js" ]; then
    node "${REPO_DIR}/pixel-office/node_modules/esbuild/install.js" || true
  fi
  (cd "${REPO_DIR}/pixel-office" && node esbuild.js --production && npm run build:webview)
elif [ -f "${REPO_DIR}/pixel-office/dist/cli.js" ] && [ -f "${REPO_DIR}/pixel-office/dist/webview/index.html" ]; then
  echo "  -> Đã phát hiện bản đóng gói sẵn (pixel-office/dist): cài gói runtime gọn nhẹ (--omit=dev)..."
  npm --prefix "${REPO_DIR}/pixel-office" install --omit=dev --workspaces=false --no-save \
    || npm --prefix "${REPO_DIR}/pixel-office" install --omit=dev --ignore-scripts --workspaces=false --no-save
else
  echo "Lỗi: Thiếu cả mã nguồn pixel-office lẫn bản đóng gói sẵn pixel-office/dist!" >&2
  exit 1
fi

echo "==> [4/6] Cấu hình mặc định ~/.pixel-agents/config.json (Hiện nhãn 9 Nhân Sự & 5 Khu Vực)..."
mkdir -p "${APP_HOME}/.pixel-agents"
if [ ! -f "${APP_HOME}/.pixel-agents/config.json" ]; then
  cat > "${APP_HOME}/.pixel-agents/config.json" <<'EOF'
{
  "vscode": {
    "soundEnabled": true,
    "lastSeenVersion": "",
    "alwaysShowLabels": true,
    "ghostHeadlessAgents": false,
    "watchAllSessions": false,
    "hooksInfoShown": true,
    "showAreas": true,
    "areaMappings": {},
    "bypassPermissions": false,
    "showHostDirectories": false
  },
  "standalone": {
    "soundEnabled": true,
    "lastSeenVersion": "",
    "alwaysShowLabels": true,
    "ghostHeadlessAgents": false,
    "watchAllSessions": false,
    "hooksInfoShown": true,
    "showAreas": true,
    "areaMappings": {},
    "bypassPermissions": false,
    "showHostDirectories": false
  },
  "externalAssetDirectories": [],
  "hooksConsent": { "claude": "granted" },
  "hooksEnabled": { "claude": true },
  "directories": [],
  "recentCharacters": []
}
EOF
  chown "${APP_USER}:${APP_USER}" "${APP_HOME}/.pixel-agents/config.json" || true
fi

echo "==> [5/6] Cài đặt cloudflared, thiết lập /etc/ai-office & systemd units 24/7..."
chmod +x "${REPO_DIR}/deploy/vps/setup-claude-20x-token.sh" \
         "${REPO_DIR}/deploy/vps/run-scheduled-ops.sh" \
         "${REPO_DIR}/deploy/vps/zero-trust/tailscale-serve.sh" \
         "${REPO_DIR}/deploy/vps/zero-trust/setup-cloudflare-tunnel.sh"

bash "${REPO_DIR}/deploy/vps/zero-trust/setup-cloudflare-tunnel.sh" --install-only || true

sudo mkdir -p /etc/ai-office
sudo chmod 0700 /etc/ai-office
if [ ! -f /etc/ai-office/claude-oauth.env ]; then
  sudo bash -c 'cat > /etc/ai-office/claude-oauth.env <<EOF
# Chạy deploy/vps/setup-claude-20x-token.sh để nạp CLAUDE_CODE_OAUTH_TOKEN (1 năm)
# Tuyệt đối KHÔNG khai báo ANTHROPIC_API_KEY tại đây để chỉ trừ gói Claude Max 20x!
AI_OFFICE_CLAUDE_20X_ONLY=1
AI_OFFICE_STRICT_AUTH=1
AI_OFFICE_TMUX_SOCKET=ai-office
TZ=Asia/Ho_Chi_Minh
EOF'
  sudo chmod 0600 /etc/ai-office/claude-oauth.env
fi

if [ ! -f /etc/ai-office/cloudflare-tunnel.env ]; then
  sudo bash -c 'cat > /etc/ai-office/cloudflare-tunnel.env <<EOF
# Cấu hình Cloudflare Tunnel 24/7 (Quick *.trycloudflare.com hoặc Named Domain)
# Chạy: sudo ./deploy/vps/zero-trust/setup-cloudflare-tunnel.sh để đổi tên miền hoặc gắn Telegram/Lark
CLOUDFLARE_TUNNEL_MODE=quick
CLOUDFLARE_TUNNEL_UPSTREAM=http://127.0.0.1:3100
CLOUDFLARE_TUNNEL_PROTOCOL=http2
CLOUDFLARE_TUNNEL_HOSTNAME=
CLOUDFLARE_TUNNEL_TOKEN=
CLOUDFLARE_WEBHOOK_HOSTNAME=
AI_OFFICE_ALLOWED_HOSTS=.trycloudflare.com

TELEGRAM_BOT_TOKEN=
TELEGRAM_CEO_CHAT_ID=
TELEGRAM_ALLOWED_USER_IDS=
LARK_WEBHOOK_URL=
LARK_WEBHOOK_SECRET=
EOF'
  sudo chmod 0600 /etc/ai-office/cloudflare-tunnel.env
fi

if command -v systemctl >/dev/null 2>&1 && [ -d /etc/systemd/system ]; then
  for unit in ai-office-core.service ai-office-web.service ai-office-tunnel.service ai-office-maintenance.service ai-office-maintenance.timer ai-office-cron.service ai-office-cron.timer; do
    sed -e "s|__REPO_DIR__|${REPO_DIR}|g" -e "s|__APP_USER__|${APP_USER}|g" \
      "${REPO_DIR}/deploy/vps/systemd/${unit}" | sudo tee "/etc/systemd/system/${unit}" >/dev/null
  done
  sudo systemctl daemon-reload
  sudo systemctl enable ai-office-core.service ai-office-web.service ai-office-tunnel.service ai-office-maintenance.timer ai-office-cron.timer || true
fi

echo "==> [6/6] Hoàn tất cài đặt! Bước tiếp theo:"
echo "  1. Nạp token Claude Max 20x (1 năm):  sudo ${REPO_DIR}/deploy/vps/setup-claude-20x-token.sh"
echo "  2. Bật toàn bộ dịch vụ + Tunnel 24/7: sudo systemctl start ai-office-core ai-office-web ai-office-tunnel ai-office-maintenance.timer ai-office-cron.timer"
echo "  3. Lấy ngay link HTTPS kèm ?token=:   make tunnel-url"
echo "  4. Đổi sang tên miền riêng / Bot báo: sudo ${REPO_DIR}/deploy/vps/zero-trust/setup-cloudflare-tunnel.sh"
