<#
.SYNOPSIS
  Dừng sạch dịch vụ nền VanPhongAI (:3100 Pixel Office trước, :8080 Python Core sau).

.DESCRIPTION
  Đọc PID đã lưu tại `<AI_OFFICE_HOME>\pids.json`, xác minh dòng lệnh tiến trình
  trước khi dừng (tuyệt đối không giết nhầm PID bị hệ điều hành tái sử dụng),
  có bước quét dự phòng an toàn theo mẫu lệnh cổng `:3100`/`:8080`, và dọn tệp `pids.json` cũ.
#>
[CmdletBinding()]
param(
    [int]$CorePort = 8080,
    [int]$PixelPort = 3100,
    [int]$WaitSec = 10
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '_common.ps1')
Initialize-AiOfficeConsole

$AiOfficeHome = Get-AiOfficeHome
$EngineRoot = Get-AiOfficeEngineRoot -ScriptDir $PSScriptRoot
$pidFile = Join-Path $AiOfficeHome 'pids.json'

$pixelPatterns = @('pixel-office[\\/]+dist[\\/]+cli\.js')
$corePatterns = @('ai_office\.cli.+serve')
$pixelProcNames = @('node.exe')
$coreProcNames = @('python.exe', 'pythonw.exe', 'py.exe')

$stoppedAny = $false
$savedCorePid = 0
$savedPixelPid = 0

if (Test-Path -LiteralPath $pidFile -PathType Leaf) {
    try {
        $pidData = Get-Content -LiteralPath $pidFile -Raw -Encoding UTF8 | ConvertFrom-Json
        $pxObj = Get-SafeProp -Obj $pidData -Name 'pixel' -Default $null
        $coObj = Get-SafeProp -Obj $pidData -Name 'core' -Default $null
        $pxPidVal = Get-SafeProp -Obj $pxObj -Name 'pid' -Default 0
        $coPidVal = Get-SafeProp -Obj $coObj -Name 'pid' -Default 0
        if ($pxPidVal) { $savedPixelPid = [int]$pxPidVal }
        if ($coPidVal) { $savedCorePid = [int]$coPidVal }
    } catch {
        Write-Host "[stop] Cảnh báo: không đọc được $pidFile ($($_.Exception.Message)); chuyển sang quét dự phòng."
    }
}

# 1. Dừng Pixel Office (:3100) trước
if ($savedPixelPid -gt 0) {
    if (Stop-VerifiedOfficeProcess -TargetPid $savedPixelPid -ExpectedPatterns $pixelPatterns -ExpectedProcessNames $pixelProcNames -Label "pixel-office (:$PixelPort)" -WaitSec $WaitSec) {
        $stoppedAny = $true
    }
}

# 2. Dừng Python Core (:8080) sau
if ($savedCorePid -gt 0) {
    if (Stop-VerifiedOfficeProcess -TargetPid $savedCorePid -ExpectedPatterns $corePatterns -ExpectedProcessNames $coreProcNames -Label "ai-office-core (:$CorePort)" -WaitSec $WaitSec) {
        $stoppedAny = $true
    }
}

# 3. Quét dự phòng an toàn theo tên tiến trình (node.exe / python.exe) + mẫu dòng lệnh đúng cổng
try {
    $candidates = @(Get-CimInstance -ClassName Win32_Process -ErrorAction SilentlyContinue | Where-Object {
        $_.CommandLine -and (
            ($_.Name -ieq 'node.exe' -and $_.CommandLine -match "pixel-office[\\/]+dist[\\/]+cli\.js" -and $_.CommandLine -match ("--port\s+{0}(\s|$)" -f $PixelPort)) -or
            (($_.Name -ieq 'python.exe' -or $_.Name -ieq 'pythonw.exe' -or $_.Name -ieq 'py.exe') -and $_.CommandLine -match "ai_office\.cli" -and $_.CommandLine -match "\bserve\b" -and $_.CommandLine -match ("--port\s+{0}(\s|$)" -f $CorePort))
        )
    })
    foreach ($cand in $candidates) {
        $cid = [int]$cand.ProcessId
        if ($cid -eq $PID) { continue }
        $isPixel = ($cand.Name -ieq 'node.exe')
        $pats = if ($isPixel) { $pixelPatterns } else { $corePatterns }
        $names = if ($isPixel) { $pixelProcNames } else { $coreProcNames }
        $lbl = if ($isPixel) { "pixel-office (:$PixelPort, fallback)" } else { "ai-office-core (:$CorePort, fallback)" }
        if (Stop-VerifiedOfficeProcess -TargetPid $cid -ExpectedPatterns $pats -ExpectedProcessNames $names -Label $lbl -WaitSec $WaitSec) {
            $stoppedAny = $true
        }
    }
} catch {}

# 4. Xóa tệp pids.json cũ
if (Test-Path -LiteralPath $pidFile -PathType Leaf) {
    Remove-Item -LiteralPath $pidFile -Force -ErrorAction SilentlyContinue
}

if ($stoppedAny) {
    Write-Host '[stop] Đã dừng sạch dịch vụ nền VanPhongAI và dọn pids.json.'
} else {
    Write-Host '[stop] Không có dịch vụ nền VanPhongAI nào đang chạy.'
}
exit 0
