#!/usr/bin/env bash
set -euo pipefail

ENGINE_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export PYTHONPATH="$ENGINE_ROOT/src${PYTHONPATH:+:$PYTHONPATH}"
export PYTHONUTF8="${PYTHONUTF8:-1}"

AI_HOME="${AI_OFFICE_HOME:-$HOME/.ai-office}"

if [[ -x "$ENGINE_ROOT/.venv/bin/python" ]]; then
  exec "$ENGINE_ROOT/.venv/bin/python" "$@"
elif [[ -x "$ENGINE_ROOT/.venv/Scripts/python.exe" ]]; then
  exec "$ENGINE_ROOT/.venv/Scripts/python.exe" "$@"
elif [[ -x "$AI_HOME/venv/bin/python" ]]; then
  exec "$AI_HOME/venv/bin/python" "$@"
elif [[ -n "${AI_OFFICE_PYTHON:-}" ]] && ([[ -x "$AI_OFFICE_PYTHON" ]] || command -v "$AI_OFFICE_PYTHON" >/dev/null 2>&1); then
  exec "$AI_OFFICE_PYTHON" "$@"
elif [[ -n "${ALL1_PYTHON:-}" ]] && ([[ -x "$ALL1_PYTHON" ]] || command -v "$ALL1_PYTHON" >/dev/null 2>&1); then
  exec "$ALL1_PYTHON" "$@"
elif command -v python3 >/dev/null 2>&1; then
  exec python3 "$@"
elif command -v python >/dev/null 2>&1; then
  exec python "$@"
else
  echo "[ai-office] ERROR: No Python interpreter found." >&2
  exit 1
fi
