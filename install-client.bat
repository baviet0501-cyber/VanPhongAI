@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ====================================================================
echo   TRINH CAI DAT TAN NOI VANPHONGAI 3D DANH CHO MAY DOANH NGHIEP
echo ====================================================================

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [1/4] May chua co Node.js. Dang tu dong cai Node.js LTS qua Windows Winget...
  winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements
  set "PATH=%ProgramFiles%\nodejs;%PATH%"
) else (
  echo [1/4] Da phat hien Node.js san sang tren may!
)

echo [2/4] Dang cai dat bo thu vien VanPhongAI (chay offline cuc bo)...
call npm install

echo [3/4] Dang tao bieu tuong 'Van Phong AI 3D' ngoai man hinh Desktop...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ws = New-Object -ComObject WScript.Shell; $sc = $ws.CreateShortcut([Environment]::GetFolderPath('Desktop') + '\Van Phong AI 3D.lnk'); $sc.TargetPath = '%~dp0start-office.bat'; $sc.WorkingDirectory = '%~dp0'; $sc.Description = 'Mo Van Phong Kinh AI 3D va Ban Dieu Hanh Da Thuong Hieu'; $sc.Save()"

echo [4/4] Cai dat hoan tat! Dang mo Trinh Dinh Hinh Doanh Nghiep tren Web...
call npm start
pause
