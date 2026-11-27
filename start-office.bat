@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ==========================================================
echo   VanPhongAI v2 — Van phong 3D chay cung OpenMausBot
echo ==========================================================
if not exist "node_modules\three" (
  echo [1/2] Dang cai dat thu vien...
  call npm ci
)
echo [2/2] Dang bat may chu va mo trinh duyet (http://127.0.0.1:4173)...
call npm start
pause
