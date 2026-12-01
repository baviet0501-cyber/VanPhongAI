#!/usr/bin/env bash
# ==============================================================================
# ai_office_backup.sh — Sao lưu 3-2-1 Mã hóa Đầu cuối cho "Bộ não AI Office"
# Chạy định kỳ mỗi 4 giờ qua systemd timer trên Ubuntu 24.04 hoặc launchd macOS
# Bảo vệ: Bảng Đen Markdown + SQLite Hybrid Memory + Paperclip Postgres + Secrets
# ==============================================================================
set -euo pipefail
umask 077

AI_OFFICE_DIR="${AI_OFFICE_DIR:-$HOME/ai-office}"
PAPERCLIP_DIR="${PAPERCLIP_DIR:-$HOME/paperclip/docker}"
STAGING_DIR="${STAGING_DIR:-$HOME/.ai-office-backup-staging}"
RESTIC_REPOSITORY="${RESTIC_REPOSITORY:-s3:https://<ACCOUNT_ID>.r2.cloudflarestorage.com/ai-office-vault}"
RESTIC_PASSWORD_FILE="${RESTIC_PASSWORD_FILE:-$HOME/.config/restic/password.txt}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"

mkdir -p "$STAGING_DIR/sqlite" "$STAGING_DIR/postgres" "$STAGING_DIR/paperclip-secrets"

echo "[1/5] Kiểm tra an toàn trước khi Git Commit (Chặn rò rỉ .env & settings.local.json)..."
cd "$AI_OFFICE_DIR"
if git status --porcelain | grep -E '(\.env|settings\.local\.json|id_rsa|\.pem|\.key)'; then
  echo "❌ CẢNH BÁO BẢO MẬT: Phát hiện tệp nhạy cảm chưa nằm trong .gitignore! Dừng Git push." >&2
  exit 1
fi

# Tự động commit trạng thái Bảng Đen & Ký ức Subagent lên nhánh backup riêng
if [[ -n "$(git status --porcelain ops/ memory/ .claude/agent-memory/ 2>/dev/null || true)" ]]; then
  git add ops/ memory/ .claude/agent-memory/ 2>/dev/null || true
  git commit -m "chore(backup): auto-snapshot blackboard & agent-memory [$TIMESTAMP]" --no-verify || true
  git push origin HEAD:refs/heads/automated-brain-backup || echo "⚠️ Git remote push tạm hoãn (offline), tiếp tục Restic..."
fi

echo "[2/5] Sao lưu nguyên tử SQLite Hybrid Memory (Chống lỗi malformed khi đang bật WAL)..."
if [[ -f "$HOME/ai-office-brain/data/memory.db" ]]; then
  sqlite3 "$HOME/ai-office-brain/data/memory.db" ".backup '$STAGING_DIR/sqlite/memory-$TIMESTAMP.db'"
  ln -sf "memory-$TIMESTAMP.db" "$STAGING_DIR/sqlite/memory-latest.db"
  find "$STAGING_DIR/sqlite" -name 'memory-*.db' -mtime +2 -delete
fi

echo "[3/5] Sao lưu PostgreSQL 17 & Master Secret Key của Paperclip..."
if [[ -f "$PAPERCLIP_DIR/docker-compose.yml" ]]; then
  docker compose -f "$PAPERCLIP_DIR/docker-compose.yml" -f "$PAPERCLIP_DIR/compose.override.yml" \
    exec -T db pg_dump -U paperclip -d paperclip -Fc > "$STAGING_DIR/postgres/paperclip-$TIMESTAMP.dump"
  find "$STAGING_DIR/postgres" -name 'paperclip-*.dump' -mtime +2 -delete

  # QUAN TRỌNG: Phải sao lưu kèm khóa mã hóa secrets của Paperclip (nếu mất key, pg_dump vô dụng!)
  PAPERCLIP_VOL_PATH="$(docker volume inspect docker_paperclip-data -f '{{ .Mountpoint }}' 2>/dev/null || true)"
  if [[ -n "$PAPERCLIP_VOL_PATH" && -d "$PAPERCLIP_VOL_PATH/instances/default/secrets" ]]; then
    rsync -a --delete "$PAPERCLIP_VOL_PATH/instances/default/secrets/" "$STAGING_DIR/paperclip-secrets/"
  fi
fi

echo "[4/5] Đẩy bản sao lưu mã hóa AES-256-GCM lên Cloudflare R2 qua Restic..."
if command -v restic >/dev/null 2>&1 && [[ -f "$RESTIC_PASSWORD_FILE" ]]; then
  restic backup \
    --password-file "$RESTIC_PASSWORD_FILE" \
    --exclude="**/.venv/**" \
    --exclude="**/node_modules/**" \
    --exclude="**/.git/objects/pack/*.tmp" \
    "$AI_OFFICE_DIR" \
    "$STAGING_DIR"

  restic forget \
    --password-file "$RESTIC_PASSWORD_FILE" \
    --keep-hourly 24 \
    --keep-daily 14 \
    --keep-weekly 8 \
    --keep-monthly 12 \
    --prune
fi

echo "[5/5] Hoàn tất sao lưu Bộ não AI Office lúc $TIMESTAMP."
