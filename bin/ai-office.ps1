param(
    [Parameter(ValueFromRemainingArguments = $true)]
    [string[]]$CliArgs
)

$ErrorActionPreference = "Stop"
$EngineRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path

function Test-PythonProbe {
    param(
        [string]$Exe,
        [string[]]$Prefix = @()
    )
    if (-not (Get-Command $Exe -ErrorAction SilentlyContinue)) {
        return $false
    }
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        & $Exe @Prefix -c "import sys" *> $null
        return ($LASTEXITCODE -eq 0)
    } catch {
        return $false
    } finally {
        $ErrorActionPreference = $prevEap
    }
}

$HadAiOfficeEngineRoot = Test-Path Env:AI_OFFICE_ENGINE_ROOT
$PrevAiOfficeEngineRoot = $env:AI_OFFICE_ENGINE_ROOT
$HadPythonPath = Test-Path Env:PYTHONPATH
$PrevPythonPath = $env:PYTHONPATH
$HadPythonUtf8 = Test-Path Env:PYTHONUTF8
$PrevPythonUtf8 = $env:PYTHONUTF8

$ExitCode = 0
try {
    if (-not $env:AI_OFFICE_ENGINE_ROOT) {
        $env:AI_OFFICE_ENGINE_ROOT = $EngineRoot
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
    } elseif (Test-PythonProbe -Exe "py" -Prefix @("-3")) {
        $PyExe = "py"
        $PyPrefix = @("-3")
    } elseif (Test-PythonProbe -Exe "python") {
        $PyExe = "python"
    } else {
        Write-Error "[ai-office] No Python interpreter found (.venv\Scripts\python.exe, AI_OFFICE_PYTHON, ALL1_PYTHON, py -3, python)." -ErrorAction Continue
        $ExitCode = 1
    }

    if ($PyExe) {
        & $PyExe @PyPrefix -m ai_office.cli @CliArgs
        $ExitCode = $LASTEXITCODE
    }
} finally {
    if ($HadAiOfficeEngineRoot) {
        $env:AI_OFFICE_ENGINE_ROOT = $PrevAiOfficeEngineRoot
    } else {
        Remove-Item Env:AI_OFFICE_ENGINE_ROOT -ErrorAction SilentlyContinue
    }

    if ($HadPythonPath) {
        $env:PYTHONPATH = $PrevPythonPath
    } else {
        Remove-Item Env:PYTHONPATH -ErrorAction SilentlyContinue
    }

    if ($HadPythonUtf8) {
        $env:PYTHONUTF8 = $PrevPythonUtf8
    } else {
        Remove-Item Env:PYTHONUTF8 -ErrorAction SilentlyContinue
    }
}

exit $ExitCode
