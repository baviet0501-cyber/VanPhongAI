param(
  [string[]]$Times = @("08:00", "15:00"),
  [switch]$DryRun,
  [switch]$Unregister,
  [switch]$SkipOffice,
  [switch]$WithViewer
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
$OfficeTaskName = "VanPhongAI-Office"
$VpChayTaskName = "VanPhongAI-VpChay"
$ViewerTaskName = "VanPhongAI-Viewer"

if ($Unregister) {
  foreach ($taskName in @($OfficeTaskName, $VpChayTaskName, $ViewerTaskName)) {
    $existing = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
    if ($existing) {
      Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
      Write-Host "Đã gỡ lịch tác vụ: $taskName (dữ liệu workspace giữ nguyên)." -ForegroundColor Yellow
    } else {
      Write-Host "Không tìm thấy tác vụ $taskName (bỏ qua)." -ForegroundColor DarkGray
    }
  }
  exit 0
}

# 1. Normalize & validate daily HH:mm schedule times
$NormalizedTimes = @()
foreach ($entry in $Times) {
  foreach ($part in ($entry -split ",")) {
    $clean = $part.Trim()
    if (-not $clean) { continue }
    if ($clean -notmatch '^(?:[01]\d|2[0-3]):[0-5]\d$') {
      throw "INVALID_TIME_FORMAT: Giờ chạy '$clean' không hợp lệ (cần định dạng 24h HH:mm, ví dụ 08:00 hoặc 15:00)."
    }
    $NormalizedTimes += $clean
  }
}
if ($NormalizedTimes.Count -eq 0) {
  throw "EMPTY_TIMES: Cần ít nhất 1 mốc giờ chạy trong ngày (ví dụ -Times '08:00','15:00')."
}

# 2. Run preflight doctor (--skip-claude) before registering tasks; stop on any LỖI
Push-Location $RepoRoot
try {
  Write-Host "Đang kiểm tra điều kiện hệ thống (npm run vp -- doctor --skip-claude)..." -ForegroundColor Cyan
  & npm.cmd run vp -- doctor --skip-claude
  if ($LASTEXITCODE -ne 0) {
    Write-Error "DOCTOR_FAILED: Có mục báo LỖI trong 'vp doctor --skip-claude'. Vui lòng sửa hết các mục LỖI trước khi đặt lịch."
    exit $LASTEXITCODE
  }
} finally {
  Pop-Location
}

# 3. Warn if machine timezone is not UTC+07:00
$LocalOffsetMin = [TimeZoneInfo]::Local.BaseUtcOffset.TotalMinutes
if ($LocalOffsetMin -ne 420) {
  Write-Warning "CẢNH BÁO MÚI GIỜ: Máy hiện tại không ở UTC+07:00 (offset=$LocalOffsetMin phút). Nên chạy: Set-TimeZone -Id `"SE Asia Standard Time`""
}

# 4. Interactive current-user principal ONLY (no stored credentials, bound to active Windows session for All1 + Claude)
$CurrentUser = if ($env:USERDOMAIN) { "$($env:USERDOMAIN)\$($env:USERNAME)" } else { $env:USERNAME }
$Principal = New-ScheduledTaskPrincipal -UserId $CurrentUser -LogonType Interactive -RunLevel Limited

# 5. Task 1: VanPhongAI-Office (runs headless Web Office + 2-minute /dung guard at logon, restarts up to 3x on failure)
if (-not $SkipOffice) {
  $OfficeAction = New-ScheduledTaskAction `
    -Execute "powershell.exe" `
    -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -Command `"npm.cmd run office`"" `
    -WorkingDirectory $RepoRoot

  $OfficeTrigger = New-ScheduledTaskTrigger -AtLogOn -User $CurrentUser

  $OfficeSettings = New-ScheduledTaskSettingsSet `
    -StartWhenAvailable `
    -MultipleInstances IgnoreNew `
    -RestartCount 3 `
    -RestartInterval (New-TimeSpan -Minutes 1) `
    -ExecutionTimeLimit ([TimeSpan]::Zero)

  Register-ScheduledTask `
    -TaskName $OfficeTaskName `
    -Action $OfficeAction `
    -Trigger $OfficeTrigger `
    -Settings $OfficeSettings `
    -Principal $Principal `
    -Description "VanPhongAI Office Server & 2-minute Telegram /dung Guard (headless, no browser auto-open)" `
    -Force | Out-Null
}

# 6. Task 2: VanPhongAI-VpChay (runs daily at -Times, StartWhenAvailable, IgnoreNew, 2-hour limit)
$RunTang1Path = Join-Path $RepoRoot "scripts\run-tang1.ps1"
$DryRunSwitch = if ($DryRun) { " -DryRun" } else { "" }
$VpChayAction = New-ScheduledTaskAction `
  -Execute "powershell.exe" `
  -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$RunTang1Path`"$DryRunSwitch" `
  -WorkingDirectory $RepoRoot

$VpChayTriggers = @(
  foreach ($hhmm in $NormalizedTimes) {
    New-ScheduledTaskTrigger -Daily -At $hhmm
  }
)

$VpChaySettings = New-ScheduledTaskSettingsSet `
  -StartWhenAvailable `
  -MultipleInstances IgnoreNew `
  -ExecutionTimeLimit (New-TimeSpan -Hours 2)

Register-ScheduledTask `
  -TaskName $VpChayTaskName `
  -Action $VpChayAction `
  -Trigger $VpChayTriggers `
  -Settings $VpChaySettings `
  -Principal $Principal `
  -Description "VanPhongAI /vp-chay automated chain ($($NormalizedTimes -join ', '))" `
  -Force | Out-Null

# 6B. Task 3 (Optional -WithViewer): VanPhongAI-Viewer (read-only remote viewer server at logon, identical settings to Office)
if ($WithViewer) {
  $ViewerAction = New-ScheduledTaskAction `
    -Execute "powershell.exe" `
    -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -Command `"npm.cmd run vp -- viewer start`"" `
    -WorkingDirectory $RepoRoot

  $ViewerTrigger = New-ScheduledTaskTrigger -AtLogOn -User $CurrentUser

  $ViewerSettings = New-ScheduledTaskSettingsSet `
    -StartWhenAvailable `
    -MultipleInstances IgnoreNew `
    -RestartCount 3 `
    -RestartInterval (New-TimeSpan -Minutes 1) `
    -ExecutionTimeLimit ([TimeSpan]::Zero)

  Register-ScheduledTask `
    -TaskName $ViewerTaskName `
    -Action $ViewerAction `
    -Trigger $ViewerTrigger `
    -Settings $ViewerSettings `
    -Principal $Principal `
    -Description "VanPhongAI Read-Only Remote Viewer Server (127.0.0.1:4186)" `
    -Force | Out-Null
}

# 7. Print summary table & mandatory RDP Disconnect reminder
Write-Host ""
Write-Host "=== ĐÃ ĐĂNG KÝ LỊCH TỰ ĐỘNG TRÊN WINDOWS TASK SCHEDULER ===" -ForegroundColor Green
Get-ScheduledTask -TaskName "VanPhongAI-*" |
  ForEach-Object {
    $info = Get-ScheduledTaskInfo -TaskName $_.TaskName -ErrorAction SilentlyContinue
    [PSCustomObject]@{
      TaskName    = $_.TaskName
      State       = [string]$_.State
      NextRunTime = if ($info) { $info.NextRunTime } else { $null }
    }
  } |
  Format-Table -AutoSize

Write-Host "LƯU Ý BẮT BUỘC: Khi rời VPS hãy Disconnect Remote Desktop, KHÔNG Sign out (Sign out sẽ đóng All1 Browser và văn phòng)." -ForegroundColor Yellow
