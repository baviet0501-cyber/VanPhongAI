@echo off
setlocal EnableExtensions
chcp 65001 >nul

set "SCRIPT=%~dp0deploy\windows-vps\khoi-dong-nhanh.ps1"
if not exist "%SCRIPT%" (
  echo [LOI] Khong tim thay "%SCRIPT%".
  if "%~1"=="" if not "%AI_OFFICE_NO_PAUSE%"=="1" pause
  exit /b 1
)

powershell -NoProfile -ExecutionPolicy Bypass -File "%SCRIPT%" %*
set "RC=%ERRORLEVEL%"
if not "%RC%"=="0" (
  if "%~1"=="" if not "%AI_OFFICE_NO_PAUSE%"=="1" (
    echo.
    pause
  )
)
exit /b %RC%
