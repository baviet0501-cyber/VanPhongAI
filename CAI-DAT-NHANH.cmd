@echo off
setlocal
chcp 65001 >nul

set "SCRIPT=%~dp0deploy\windows-vps\cai-dat.ps1"
if not exist "%SCRIPT%" (
  echo [LOI] Khong tim thay "%SCRIPT%".
  if "%~1"=="" if not "%AI_OFFICE_NO_PAUSE%"=="1" pause
  exit /b 1
)

if "%~1"=="" goto :run_default

for %%A in (%*) do (
  if /I "%%~A"=="-Muc" goto :run_passthrough
  if /I "%%~A"=="-Go" goto :run_passthrough
)

powershell -NoProfile -ExecutionPolicy Bypass -File "%SCRIPT%" -Muc 0 -DangKyPlugin %*
set "RC=%ERRORLEVEL%"
exit /b %RC%

:run_passthrough
powershell -NoProfile -ExecutionPolicy Bypass -File "%SCRIPT%" %*
set "RC=%ERRORLEVEL%"
exit /b %RC%

:run_default
powershell -NoProfile -ExecutionPolicy Bypass -File "%SCRIPT%" -Muc 0 -DangKyPlugin
set "RC=%ERRORLEVEL%"
if not "%AI_OFFICE_NO_PAUSE%"=="1" (
  echo.
  pause
)
exit /b %RC%
