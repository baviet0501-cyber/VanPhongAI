param(
    [Parameter(ValueFromRemainingArguments = $true)]
    [string[]]$CliArgs
)

$ErrorActionPreference = "Stop"
$EngineRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path

if (-not $env:AI_OFFICE_ROOT) {
    $env:AI_OFFICE_ROOT = $EngineRoot
}

$SrcDir = Join-Path $EngineRoot "src"
if ($env:PYTHONPATH) {
    $env:PYTHONPATH = "$SrcDir$([System.IO.Path]::PathSeparator)$env:PYTHONPATH"
} else {
    $env:PYTHONPATH = $SrcDir
}

if (-not $env:PYTHONUTF8) {
    $env:PYTHONUTF8 = "1"
}

$PyExe = $null
$PyPrefix = @()

$VenvWin = Join-Path $EngineRoot ".venv\Scripts\python.exe"
$VenvPosix = Join-Path $EngineRoot ".venv/bin/python"

if (Test-Path $VenvWin) {
    $PyExe = $VenvWin
} elseif (Test-Path $VenvPosix) {
    $PyExe = $VenvPosix
} elseif ($env:AI_OFFICE_PYTHON -and ((Test-Path $env:AI_OFFICE_PYTHON) -or (Get-Command $env:AI_OFFICE_PYTHON -ErrorAction SilentlyContinue))) {
    $PyExe = $env:AI_OFFICE_PYTHON
} elseif ($env:ALL1_PYTHON -and ((Test-Path $env:ALL1_PYTHON) -or (Get-Command $env:ALL1_PYTHON -ErrorAction SilentlyContinue))) {
    $PyExe = $env:ALL1_PYTHON
} elseif (Get-Command py -ErrorAction SilentlyContinue) {
    $PyExe = "py"
    $PyPrefix = @("-3")
} elseif (Get-Command python -ErrorAction SilentlyContinue) {
    $PyExe = "python"
} else {
    Write-Error "[ai-office] No Python interpreter found (.venv\Scripts\python.exe, AI_OFFICE_PYTHON, ALL1_PYTHON, py -3, python)."
    exit 1
}

& $PyExe @PyPrefix -m ai_office.cli @CliArgs
exit $LASTEXITCODE
