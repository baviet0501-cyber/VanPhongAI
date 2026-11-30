#!/usr/bin/env bash
# ==============================================================================
# Thiết lập Token Claude Max 20x (OAuth 1 Năm) cho VPS Headless 24/7
# ==============================================================================
# Đảm bảo 100% phiên làm việc của 9 nhân sự AI dùng gói thuê bao Claude Max 20x,
# tự động kiểm tra và loại bỏ ANTHROPIC_API_KEY để KHÔNG phát sinh phí API lẻ.
# ==============================================================================
set -euo pipefail

ENV_FILE="/etc/ai-office/claude-oauth.env"

if [ -n "${ANTHROPIC_API_KEY:-}" ]; then
  echo "[CẢNH BÁO] Phát hiện biến môi trường ANTHROPIC_API_KEY đang tồn tại trong shell hiện tại!"
  echo "Hệ thống AI Office sẽ tự động loại bỏ ANTHROPIC_API_KEY khi khởi chạy agent để bảo vệ gói Claude 20x."
fi

echo "Hướng dẫn lấy OAuth Token 1 năm cho VPS không có giao diện màn hình:"
echo "  Trên máy cá nhân đã đăng nhập tài khoản Claude Max 20x, chạy lệnh:"
echo "      claude setup-token"
echo "  Sau đó dán chuỗi token (bắt đầu bằng sk-ant-oat01-...) vào bên dưới:"
read -r -s -p "CLAUDE_CODE_OAUTH_TOKEN: " OAUTH_TOKEN
echo ""

if [ -z "${OAUTH_TOKEN}" ]; then
  echo "Lỗi: Token rỗng. Đã hủy thao tác."
  exit 1
fi

sudo mkdir -p /etc/ai-office
sudo chmod 0700 /etc/ai-office

sudo bash -c "cat > '${ENV_FILE}' <<EOF
CLAUDE_CODE_OAUTH_TOKEN=${OAUTH_TOKEN}
AI_OFFICE_CLAUDE_20X_ONLY=1
AI_OFFICE_STRICT_AUTH=1
AI_OFFICE_TMUX_SOCKET=ai-office
TZ=Asia/Ho_Chi_Minh
EOF"

sudo chmod 0600 "${ENV_FILE}"
echo "Đã lưu an toàn tại ${ENV_FILE} (chmod 0600) — Sẵn sàng chạy 24/7 trên Claude Max 20x!"
