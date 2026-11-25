@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ==========================================================
echo   VanPhongAI — Khoi dong Van Phong Kinh AI 3D tren Web
echo ==========================================================
if not exist "node_modules\three" (
  echo [1/2] Dang cai dat thu vien can thiet...
  call npm install
)
echo [2/2] Dang bat may chu va mo trinh duyet (http://127.0.0.1:4173)...
call npm start
pause
