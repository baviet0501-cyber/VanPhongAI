@echo off
setlocal
for %%I in ("%~dp0..") do set "ENGINE_ROOT=%%~fI"

if not defined AI_OFFICE_ENGINE_ROOT (
  set "AI_OFFICE_ENGINE_ROOT=%ENGINE_ROOT%"
)

call "%~dp0ai-office-python.cmd" -m ai_office.cli %*
exit /b %ERRORLEVEL%
