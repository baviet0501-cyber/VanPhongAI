#!/usr/bin/env bash
# ==============================================================================
# Zero-Trust Access Option C: Cloudflare Tunnel (`cloudflared`) 24/7 Setup
# ==============================================================================
# Hỗ trợ trọn gói cả 2 chế độ truy cập VPS (KHÔNG mở port inbound trên UFW/Firewall):
#   1. Quick Tunnel (*.trycloudflare.com): Không cần mua tên miền, bật là có link ngay.
#   2. Named Tunnel (Tên miền riêng cố định 24/7): Chạy qua CLOUDFLARE_TUNNEL_TOKEN.
#   3. Tự động đẩy link mới (kèm ?token=...) về Telegram / Lark mỗi khi khởi động.
#
# Cách chạy:
#   • Tương tác có hướng dẫn: sudo bash deploy/vps/zero-trust/setup-cloudflare-tunnel.sh
#   • Bật nhanh Quick Tunnel: sudo bash deploy/vps/zero-trust/setup-cloudflare-tunnel.sh --quick
#   • Bật nhanh Named Tunnel: sudo bash deploy/vps/zero-trust/setup-cloudflare-tunnel.sh --named --hostname office.tenmien.vn --token eyJ...
# ==============================================================================
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
APP_USER="${SUDO_USER:-$(whoami)}"
ENV_FILE="/etc/ai-office/cloudflare-tunnel.env"

INSTALL_ONLY=0
NON_INTERACTIVE_MODE=""
ARG_HOSTNAME=""
ARG_TOKEN=""
ARG_WEBHOOK_HOST=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --install-only)
      INSTALL_ONLY=1
      shift
      ;;
    --quick)
      NON_INTERACTIVE_MODE="quick"
      shift
      ;;
    --named)
      NON_INTERACTIVE_MODE="named"
      shift
      ;;
    --hostname)
      ARG_HOSTNAME="${2:-}"
      shift 2
      ;;
    --token)
      ARG_TOKEN="${2:-}"
      shift 2
      ;;
    --webhook-hostname)
      ARG_WEBHOOK_HOST="${2:-}"
      shift 2
      ;;
    -h|--help)
      sed -n '2,14p' "${BASH_SOURCE[0]}"
      exit 0
      ;;
    *)
      echo "Tham số không hợp lệ: $1 (dùng --help để xem hướng dẫn)" >&2
      exit 1
      ;;
  esac
done

install_cloudflared() {
  if command -v cloudflared >/dev/null 2>&1; then
    echo "==> Đã có sẵn cloudflared: $(cloudflared --version | head -n 1)"
    return 0
  fi

  echo "==> Đang cài đặt binary chính thức cloudflared cho Linux..."
  local arch deb_arch tmp_deb
  arch="$(uname -m)"
  case "${arch}" in
    x86_64|amd64) deb_arch="amd64" ;;
    aarch64|arm64) deb_arch="arm64" ;;
    armv7l|armhf) deb_arch="armhf" ;;
    *)
      echo "Kiến trúc CPU ${arch} chưa hỗ trợ cài tự động .deb. Vui lòng cài cloudflared thủ công." >&2
      exit 1
      ;;
  esac

  if command -v apt-get >/dev/null 2>&1; then
    sudo mkdir -p --mode=0755 /usr/share/keyrings
    if curl -fsSL https://pkg.cloudflare.com/cloudflare-main.gpg | sudo tee /usr/share/keyrings/cloudflare-main.gpg >/dev/null 2>&1; then
      echo "deb [signed-by=/usr/share/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared any main" \
        | sudo tee /etc/apt/sources.list.d/cloudflared.list >/dev/null
      if sudo apt-get update -qq && sudo apt-get install -y -qq cloudflared; then
        echo "==> Đã cài đặt cloudflared qua kho apt chính thức: $(cloudflared --version | head -n 1)"
        return 0
      fi
    fi
  fi

  tmp_deb="$(mktemp /tmp/cloudflared-XXXXXX.deb)"
  curl -fsSL "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-${deb_arch}.deb" -o "${tmp_deb}"
  sudo dpkg -i "${tmp_deb}" || sudo apt-get install -f -y -qq
  rm -f "${tmp_deb}"
  echo "==> Đã cài đặt cloudflared: $(cloudflared --version | head -n 1)"
}

run_as_app_user() {
  if [[ "$(id -u)" -eq 0 && "${APP_USER}" != "root" ]]; then
    sudo -u "${APP_USER}" -H "$@"
  else
    "$@"
  fi
}

read_existing_var() {
  local key="$1"
  if sudo test -f "${ENV_FILE}"; then
    sudo grep -E "^${key}=" "${ENV_FILE}" 2>/dev/null | tail -n 1 | cut -d'=' -f2- || true
  fi
}

install_cloudflared
if [[ "${INSTALL_ONLY}" -eq 1 ]]; then
  exit 0
fi

CUR_TG_TOKEN="$(read_existing_var TELEGRAM_BOT_TOKEN)"
CUR_TG_CHAT="$(read_existing_var TELEGRAM_CEO_CHAT_ID)"
CUR_TG_ALLOW="$(read_existing_var TELEGRAM_ALLOWED_USER_IDS)"
CUR_LARK_URL="$(read_existing_var LARK_WEBHOOK_URL)"
CUR_LARK_SEC="$(read_existing_var LARK_WEBHOOK_SECRET)"

MODE="quick"
CF_HOSTNAME=""
CF_TOKEN=""
CF_WEBHOOK_HOST=""
ALLOWED_HOSTS=".trycloudflare.com"

if [[ -n "${NON_INTERACTIVE_MODE}" ]]; then
  MODE="${NON_INTERACTIVE_MODE}"
  if [[ "${MODE}" == "named" ]]; then
    CF_HOSTNAME="$(echo "${ARG_HOSTNAME}" | sed -E 's#^https?://##; s#/.*$##')"
    CF_TOKEN="${ARG_TOKEN}"
    CF_WEBHOOK_HOST="$(echo "${ARG_WEBHOOK_HOST}" | sed -E 's#^https?://##; s#/.*$##')"
    if [[ -z "${CF_HOSTNAME}" || -z "${CF_TOKEN}" ]]; then
      echo "Lỗi: Chế độ --named cần truyền đủ --hostname <office.tenmien.vn> và --token <CLOUDFLARE_TUNNEL_TOKEN>." >&2
      exit 1
    fi
    ALLOWED_HOSTS="${CF_HOSTNAME}"
  fi
else
  echo ""
  echo "======================================================================"
  echo "   CẤU HÌNH CLOUDFLARE TUNNEL 24/7 CHO VN AI OFFICE (:3100)"
  echo "======================================================================"
  echo "  1) Quick Tunnel (*.trycloudflare.com) — KHÔNG cần tên miền, mở link ngay [Mặc định]"
  echo "  2) Named Tunnel (Tên miền riêng cố định 24/7 qua CLOUDFLARE_TUNNEL_TOKEN)"
  read -r -p "Chọn chế độ [1/2, Enter = 1]: " choice
  if [[ "${choice:-1}" == "2" ]]; then
    MODE="named"
    read -r -p "Nhập tên miền Văn Phòng (VD: office.congty.vn): " raw_host
    CF_HOSTNAME="$(echo "${raw_host}" | sed -E 's#^https?://##; s#/.*$##')"
    if [[ -z "${CF_HOSTNAME}" ]]; then
      echo "Lỗi: Tên miền không được để trống." >&2
      exit 1
    fi
    echo "Trên Cloudflare Zero Trust -> Networks -> Tunnels -> Tạo Tunnel -> Trỏ Public Hostname"
    echo "  ${CF_HOSTNAME} -> Service: http://127.0.0.1:3100, sau đó dán Tunnel Token (eyJ...):"
    read -r -s -p "CLOUDFLARE_TUNNEL_TOKEN: " CF_TOKEN
    echo ""
    if [[ -z "${CF_TOKEN}" ]]; then
      echo "Lỗi: CLOUDFLARE_TUNNEL_TOKEN không được để trống." >&2
      exit 1
    fi
    read -r -p "Tên miền phụ SePay Webhook nếu tách riêng (Enter để dùng chung ${CF_HOSTNAME}): " raw_wh
    CF_WEBHOOK_HOST="$(echo "${raw_wh}" | sed -E 's#^https?://##; s#/.*$##')"
    ALLOWED_HOSTS="${CF_HOSTNAME}"
  fi

  echo ""
  echo "--- Tuỳ chọn tự động bắn link mới kèm ?token=... về Điện thoại CEO ---"
  read -r -p "TELEGRAM_BOT_TOKEN [Enter = giữ nguyên '${CUR_TG_TOKEN:+đã cài}']: " in_tg_tok
  if [[ -n "${in_tg_tok}" ]]; then CUR_TG_TOKEN="${in_tg_tok}"; fi
  read -r -p "TELEGRAM_CEO_CHAT_ID [Enter = giữ nguyên '${CUR_TG_CHAT}']: " in_tg_chat
  if [[ -n "${in_tg_chat}" ]]; then CUR_TG_CHAT="${in_tg_chat}"; fi
  read -r -p "LARK_WEBHOOK_URL [Enter = giữ nguyên '${CUR_LARK_URL:+đã cài}']: " in_lark_url
  if [[ -n "${in_lark_url}" ]]; then CUR_LARK_URL="${in_lark_url}"; fi
  if [[ -n "${CUR_LARK_URL}" ]]; then
    read -r -s -p "LARK_WEBHOOK_SECRET (nếu bật chữ ký bảo mật, Enter để bỏ qua): " in_lark_sec
    echo ""
    if [[ -n "${in_lark_sec}" ]]; then CUR_LARK_SEC="${in_lark_sec}"; fi
  fi
fi

sudo mkdir -p /etc/ai-office
sudo chmod 0700 /etc/ai-office

sudo tee "${ENV_FILE}" >/dev/null <<EOF
# Cấu hình tự động bởi setup-cloudflare-tunnel.sh
CLOUDFLARE_TUNNEL_MODE=${MODE}
CLOUDFLARE_TUNNEL_UPSTREAM=http://127.0.0.1:3100
CLOUDFLARE_TUNNEL_PROTOCOL=http2
CLOUDFLARE_TUNNEL_HOSTNAME=${CF_HOSTNAME}
CLOUDFLARE_TUNNEL_TOKEN=${CF_TOKEN}
CLOUDFLARE_WEBHOOK_HOSTNAME=${CF_WEBHOOK_HOST}
AI_OFFICE_ALLOWED_HOSTS=${ALLOWED_HOSTS}

# Tự động gửi thông báo link mới (kèm ?token=...) về Telegram / Lark của CEO
TELEGRAM_BOT_TOKEN=${CUR_TG_TOKEN}
TELEGRAM_CEO_CHAT_ID=${CUR_TG_CHAT}
TELEGRAM_ALLOWED_USER_IDS=${CUR_TG_ALLOW}
LARK_WEBHOOK_URL=${CUR_LARK_URL}
LARK_WEBHOOK_SECRET=${CUR_LARK_SEC}
EOF
sudo chmod 0600 "${ENV_FILE}"
echo "==> Đã lưu cấu hình bảo mật tại ${ENV_FILE} (chmod 0600)."

if command -v systemctl >/dev/null 2>&1 && [[ -d /etc/systemd/system ]]; then
  for unit in ai-office-core.service ai-office-web.service ai-office-tunnel.service; do
    sed -e "s|__REPO_DIR__|${REPO_DIR}|g" -e "s|__APP_USER__|${APP_USER}|g" \
      "${REPO_DIR}/deploy/vps/systemd/${unit}" | sudo tee "/etc/systemd/system/${unit}" >/dev/null
  done
  sudo systemctl daemon-reload
  sudo systemctl enable ai-office-core.service ai-office-web.service ai-office-tunnel.service || true
  sudo systemctl restart ai-office-core.service ai-office-web.service ai-office-tunnel.service || true

  echo "==> Đang chờ Cloudflare Tunnel đăng ký kết nối & cấp phát URL (tối đa 15 giây)..."
  for _ in $(seq 1 15); do
    if URL_OUT="$(run_as_app_user "${REPO_DIR}/bin/ai-office" tunnel-url 2>/dev/null)" && [[ -n "${URL_OUT}" ]]; then
      echo ""
      echo "======================================================================"
      echo "🚀 VĂN PHÒNG AI 2D/3D ĐÃ MỞ QUA CLOUDFLARE TUNNEL (${MODE}):"
      echo "   ${URL_OUT}"
      echo ""
      echo "💡 Xem lại link bất kỳ lúc nào: make tunnel-url"
      echo "======================================================================"
      exit 0
    fi
    sleep 1
  done
  echo "==> Dịch vụ đã khởi chạy. Kiểm tra log bằng: sudo journalctl -u ai-office-tunnel -n 30 --no-pager"
else
  echo "==> Môi trường không dùng systemd. Chạy trực tiếp bằng: make tunnel-quick"
fi
