#!/usr/bin/env bash
# ==============================================================================
# Nhịp Vận Hành Tự Động 24/7 (GMT+7) — Theo Quy Trình Ebook "Đội Quân AI Kiếm Tiền"
# ==============================================================================
# Được kích hoạt mỗi giờ bởi systemd `ai-office-cron.timer` (hoặc gọi thủ công):
# - 07:30 / 07h: Kiểm tra 4 tín hiệu sống còn Checkout & Webhook SePay
# - Mỗi 3h:      Quét im lặng (Silent-When-Healthy) task kẹt >3h (chỉ báo khi lỗi)
# - 21h:         Tổng hợp Báo cáo CEO 4 dòng trên điện thoại -> lưu vào ops/reports/
# - 22h:         Đối soát doanh thu - chi phí - ROI từng bot & kiểm tra chuỗi ngày sạch Lv.4
# ==============================================================================
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
export TZ="Asia/Ho_Chi_Minh"
HOUR="$(date +%H)"
TODAY="$(date +%Y-%m-%d)"
REPORTS_DIR="${REPO_DIR}/ops/reports"
mkdir -p "${REPORTS_DIR}"

CLI="${REPO_DIR}/bin/ai-office"

# 1. Mỗi 3 tiếng: Quét im lặng task bị nghẽn (Silent-When-Healthy)
if (( 10#${HOUR} % 3 == 0 )); then
  STUCK_JSON="$("${CLI}" quick-cmd "Ai đang kẹt?" || true)"
  if echo "${STUCK_JSON}" | grep -q '"alert_ceo": true'; then
    echo "[$(date -Is)] CẢNH BÁO TASK KẸT: ${STUCK_JSON}" >> "${REPORTS_DIR}/alerts-${TODAY}.log"
  fi
fi

# 2. 07h sáng: Kiểm tra hệ thống & cổng thanh toán đầu ngày
if [ "${HOUR}" = "07" ]; then
  "${CLI}" doctor > "${REPORTS_DIR}/morning-health-${TODAY}.json" || true
fi

# 3. 21h tối: Xuất báo cáo 4 dòng gửi CEO
if [ "${HOUR}" = "21" ]; then
  "${CLI}" quick-cmd "Báo cáo nhanh" > "${REPORTS_DIR}/ceo-21h-${TODAY}.json" || true
fi

# 4. 22h đêm: Chốt sổ Kế toán & ROI 9 nhân sự (3 nguyên tắc sắt)
if [ "${HOUR}" = "22" ]; then
  "${CLI}" quick-cmd "Tiền hôm nay?" > "${REPORTS_DIR}/finance-22h-${TODAY}.json" || true
fi
