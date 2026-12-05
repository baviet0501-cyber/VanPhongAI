@echo off
setlocal EnableExtensions
chcp 65001 >nul

set "SCRIPT=%~dp0deploy\windows-vps\cai-dat.ps1"
if not exist "%SCRIPT%" (
  echo [LOI] Khong tim thay "%SCRIPT%".
  if "%~1"=="" if not "%AI_OFFICE_NO_PAUSE%"=="1" pause
  exit /b 1
)

if "%~1"=="" goto :run_default

set "HAS_MODE=0"
set "HAS_PLUGIN=0"

:parse_args
if "%~1"=="" goto :after_parse
set "ARG=%~1"
if /I "%ARG%"=="-Muc" set "HAS_MODE=1"
if /I "%ARG:~0,5%"=="-Muc:" set "HAS_MODE=1"
if /I "%ARG%"=="-Go" set "HAS_MODE=1"
if /I "%ARG:~0,4%"=="-Go:" set "HAS_MODE=1"
if /I "%ARG%"=="-Phan" set "HAS_MODE=1"
if /I "%ARG:~0,6%"=="-Phan:" set "HAS_MODE=1"
if /I "%ARG%"=="-DangKyPlugin" set "HAS_PLUGIN=1"
if /I "%ARG:~0,14%"=="-DangKyPlugin:" set "HAS_PLUGIN=1"
if /I "%ARG%"=="-CapNhatPlugin" set "HAS_PLUGIN=1"
if /I "%ARG:~0,15%"=="-CapNhatPlugin:" set "HAS_PLUGIN=1"
shift
goto :parse_args

:after_parse
if "%HAS_MODE%"=="1" goto :run_passthrough
if "%HAS_PLUGIN%"=="1" goto :run_default_with_user_plugin
powershell -NoProfile -ExecutionPolicy Bypass -File "%SCRIPT%" -Muc 1 -DangKyPlugin %*
set "RC=%ERRORLEVEL%"
exit /b %RC%

:run_default_with_user_plugin
powershell -NoProfile -ExecutionPolicy Bypass -File "%SCRIPT%" -Muc 1 %*
set "RC=%ERRORLEVEL%"
exit /b %RC%

:run_passthrough
powershell -NoProfile -ExecutionPolicy Bypass -File "%SCRIPT%" %*
set "RC=%ERRORLEVEL%"
exit /b %RC%

:run_default
powershell -NoProfile -ExecutionPolicy Bypass -File "%SCRIPT%" -Muc 1 -DangKyPlugin
set "RC=%ERRORLEVEL%"
if not "%AI_OFFICE_NO_PAUSE%"=="1" (
  if "%RC%"=="0" (
    if exist "%~dp0deploy\windows-vps\khoi-dong-nhanh.ps1" (
      powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0deploy\windows-vps\khoi-dong-nhanh.ps1" -TuBoCai
    )
  )
  echo.
  pause
)
exit /b %RC%
