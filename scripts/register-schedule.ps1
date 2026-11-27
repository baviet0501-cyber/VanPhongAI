param(
  [string[]]$Times = @("08:00", "15:00"),
  [string]$ChayThuLuc = "",
  [switch]$ChapNhanKhongTelegram,
  [switch]$DryRun,
  [switch]$Unregister,
  [switch]$SkipOffice,
  [switch]$WithViewer,
  [string]$RootDirOverride = "",
  [switch]$SkipTaskRegistration
)

$ErrorActionPreference = "Stop"
$ScriptRepoRoot = Split-Path -Parent $PSScriptRoot
$RepoRoot = if ($RootDirOverride.Trim().Length -gt 0) {
  [System.IO.Path]::GetFullPath($RootDirOverride)
} else {
  $ScriptRepoRoot
}
$OfficeTaskName = "VanPhongAI-Office"
$VpChayTaskName = "VanPhongAI-VpChay"
$VpChayTestTaskName = "VanPhongAI-VpChay-Thu"
$ViewerTaskName = "VanPhongAI-Viewer"

if ($Unregister) {
  if ($SkipTaskRegistration) {
    Write-Output "SKIP_TASK_REGISTRATION: Unregister preview only."
    exit 0
  }
  foreach ($taskName in @($OfficeTaskName, $VpChayTaskName, $VpChayTestTaskName, $ViewerTaskName)) {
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

function Resolve-ClaudeCmdShim([string]$ShimPath) {
  if (-not $ShimPath -or -not (Test-Path -LiteralPath $ShimPath)) { return "" }
  $ShimDir = Split-Path -Parent $ShimPath
  $ShimText = try { Get-Content -LiteralPath $ShimPath -Raw } catch { return "" }
  if ($ShimText -match '"([^"\r\n]*?claude\.exe)"' -or $ShimText -match '([^\s"\r\n]*?claude\.exe)') {
    $Candidate = $Matches[1] -replace '%~dp0', "$ShimDir\" -replace '%dp0%', "$ShimDir\" -replace '\$dp0', "$ShimDir\" -replace '\$basedir', "$ShimDir\" -replace '/', '\'
    $Candidate = [System.IO.Path]::GetFullPath($Candidate)
    if (Test-Path -LiteralPath $Candidate) {
      return $Candidate
    }
    return ""
  }
  if ($ShimText -match '"([^"\r\n]*?\.(?:m|c)?js)"' -or $ShimText -match '([^\s"\r\n]*?\.(?:m|c)?js)') {
    $JsCandidate = $Matches[1] -replace '%~dp0', "$ShimDir\" -replace '%dp0%', "$ShimDir\" -replace '\$dp0', "$ShimDir\" -replace '\$basedir', "$ShimDir\" -replace '/', '\'
    $JsCandidate = [System.IO.Path]::GetFullPath($JsCandidate)
    if (-not (Test-Path -LiteralPath $JsCandidate)) {
      return ""
    }
    return $ShimPath
  }
  return $ShimPath
}

function Find-ClaudeCliForSchedule([string]$AutopilotCfgPath) {
  if (Test-Path -LiteralPath $AutopilotCfgPath) {
    try {
      $CfgObj = Get-Content -LiteralPath $AutopilotCfgPath -Raw | ConvertFrom-Json
      if ($CfgObj.claudeCliPath -and (Test-Path -LiteralPath ([string]$CfgObj.claudeCliPath))) {
        $cand = [string]$CfgObj.claudeCliPath
        $norm = if ($cand -match '\.cmd$') { Resolve-ClaudeCmdShim $cand } else { $cand }
        if ($norm) { return $norm }
      }
    } catch {}
  }

  if ($env:CLAUDE_CLI_PATH -and (Test-Path -LiteralPath $env:CLAUDE_CLI_PATH)) {
    $normEnv = if ($env:CLAUDE_CLI_PATH -match '\.cmd$') { Resolve-ClaudeCmdShim $env:CLAUDE_CLI_PATH } else { $env:CLAUDE_CLI_PATH }
    if ($normEnv) { return $normEnv }
  }

  $PathExeList = @(Get-Command "claude.exe" -All -ErrorAction SilentlyContinue)
  foreach ($PathExe in $PathExeList) {
    if ($PathExe -and $PathExe.Source -and (Test-Path -LiteralPath $PathExe.Source)) {
      return $PathExe.Source
    }
  }

  if ($env:USERPROFILE) {
    $LocalNativeExe = Join-Path $env:USERPROFILE ".local\bin\claude.exe"
    if (Test-Path -LiteralPath $LocalNativeExe) {
      return $LocalNativeExe
    }
  }

  $CmdShimList = @(Get-Command "claude.cmd" -All -ErrorAction SilentlyContinue)
  foreach ($CmdShim in $CmdShimList) {
    if ($CmdShim -and $CmdShim.Source -and (Test-Path -LiteralPath $CmdShim.Source)) {
      $CandidateResolved = Resolve-ClaudeCmdShim $CmdShim.Source
      if ($CandidateResolved) {
        return $CandidateResolved
      }
    }
  }
  return ""
}

# 1. Validate schedule mode: one-shot `-ChayThuLuc "HH:mm"` OR daily `-Times`
$IsOneShotRun = $false
$CleanOneShotTime = $ChayThuLuc.Trim()
$NormalizedTimes = @()

if ($CleanOneShotTime.Length -gt 0) {
  if ($CleanOneShotTime -notmatch '^(?:[01]\d|2[0-3]):[0-5]\d$') {
    throw "INVALID_TIME_FORMAT: Giờ chạy thử '$CleanOneShotTime' không hợp lệ (cần định dạng 24h HH:mm, ví dụ 16:30)."
  }
  $OneShotParts = $CleanOneShotTime.Split(":")
  $NowLocal = Get-Date
  $OneShotCandidateAt = $NowLocal.Date.AddHours([int]$OneShotParts[0]).AddMinutes([int]$OneShotParts[1])
  if ($OneShotCandidateAt -le $NowLocal) {
    throw "CHAY_THU_DA_QUA_GIO: Giờ chạy thử '$CleanOneShotTime' đã qua trong ngày hôm nay (hiện tại $($NowLocal.ToString('HH:mm'))). Vui lòng chọn mốc giờ trong tương lai."
  }
  $IsOneShotRun = $true
  $NormalizedTimes = @($CleanOneShotTime)
} else {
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
    throw "EMPTY_TIMES: Cần ít nhất 1 mốc giờ chạy trong ngày (ví dụ -Times '08:00','15:00' hoặc -ChayThuLuc '16:30')."
  }
}

$CurrentUser = if ($env:USERDOMAIN) { "$($env:USERDOMAIN)\$($env:USERNAME)" } else { $env:USERNAME }

# 2. Persist resolved `claudeCliPath` (Package 7) and optional `-ChapNhanKhongTelegram` confirmation BEFORE running doctor
$WorkspaceDir = Join-Path $RepoRoot "workspace"
$AutopilotCfgPath = Join-Path $WorkspaceDir "autopilot.config.json"
New-Item -ItemType Directory -Path $WorkspaceDir -Force | Out-Null

$CfgMap = [ordered]@{}
if (Test-Path -LiteralPath $AutopilotCfgPath) {
  try {
    $RawCfgText = Get-Content -LiteralPath $AutopilotCfgPath -Raw -Encoding UTF8
    if ($null -eq $RawCfgText -or $RawCfgText.Trim().Length -eq 0) {
      throw "File cấu hình rỗng."
    }
    $RawCfgObj = $RawCfgText | ConvertFrom-Json
    if (
      $null -eq $RawCfgObj -or
      $RawCfgObj -is [System.Array] -or
      $RawCfgObj -is [string] -or
      $RawCfgObj -is [ValueType]
    ) {
      throw "Gốc JSON phải là đối tượng (object)."
    }
    foreach ($prop in $RawCfgObj.PSObject.Properties) {
      $CfgMap[$prop.Name] = $prop.Value
    }
  } catch {
    [Console]::Error.WriteLine("INVALID_AUTOPILOT_CONFIG: Không đọc được '$AutopilotCfgPath' ($($_.Exception.Message)). Dừng script để bảo vệ cấu hình hiện tại, không ghi đè file.")
    exit 1
  }
}
if (-not $CfgMap.Contains("llmProvider")) {
  $CfgMap["llmProvider"] = "CLAUDE_CODE"
}

$ResolvedClaudeCli = Find-ClaudeCliForSchedule $AutopilotCfgPath
if ($ResolvedClaudeCli) {
  $CfgMap["claudeCliPath"] = $ResolvedClaudeCli
  if ($CfgMap.Contains("claudeCli") -and $null -ne $CfgMap["claudeCli"]) {
    $ExistingModel = if ($CfgMap["claudeCli"].model) { [string]$CfgMap["claudeCli"].model } else { "" }
    $CfgMap["claudeCli"] = [ordered]@{
      command = $ResolvedClaudeCli
      model   = $ExistingModel
    }
  } else {
    $CfgMap["claudeCli"] = [ordered]@{
      command = $ResolvedClaudeCli
      model   = ""
    }
  }
}

if ($ChapNhanKhongTelegram) {
  $AcceptedAtIso = ([DateTime]::UtcNow).ToString("o")
  $CfgMap["telegramBypassConfirmation"] = [ordered]@{
    accepted   = $true
    acceptedBy = $CurrentUser
    acceptedAt = $AcceptedAtIso
  }
  Write-Host "Đã ghi nhận xác nhận không dùng Telegram ($CurrentUser lúc $AcceptedAtIso) vào workspace/autopilot.config.json." -ForegroundColor Yellow
}

if (Test-Path -LiteralPath $AutopilotCfgPath) {
  Copy-Item -LiteralPath $AutopilotCfgPath -Destination "$AutopilotCfgPath.bak" -Force
}
$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($AutopilotCfgPath, (($CfgMap | ConvertTo-Json -Depth 8) + "`n"), $Utf8NoBom)

# 3. Run preflight doctor (--skip-claude) before registering tasks; stop on any LỖI
$TsxLocalCmd = Join-Path $ScriptRepoRoot "node_modules\.bin\tsx.cmd"
$CliEntry = Join-Path $ScriptRepoRoot "src\cli\index.ts"
Push-Location $RepoRoot
try {
  Write-Host "Đang kiểm tra điều kiện hệ thống (npm run vp -- doctor --skip-claude)..." -ForegroundColor Cyan
  if ($RootDirOverride.Trim().Length -gt 0 -and (Test-Path -LiteralPath $TsxLocalCmd)) {
    & $TsxLocalCmd $CliEntry doctor --skip-claude
  } else {
    & npm.cmd run vp -- doctor --skip-claude
  }
  if ($LASTEXITCODE -ne 0) {
    Write-Error "DOCTOR_FAILED: Có mục báo LỖI trong 'vp doctor --skip-claude'. Vui lòng sửa hết các mục LỖI trước khi đặt lịch."
    exit $LASTEXITCODE
  }
} finally {
  Pop-Location
}

# 4. Warn if machine timezone is not UTC+07:00
$LocalOffsetMin = [TimeZoneInfo]::Local.BaseUtcOffset.TotalMinutes
if ($LocalOffsetMin -ne 420) {
  Write-Warning "CẢNH BÁO MÚI GIỜ: Máy hiện tại không ở UTC+07:00 (offset=$LocalOffsetMin phút). Nên chạy: Set-TimeZone -Id `"SE Asia Standard Time`""
}

if ($SkipTaskRegistration) {
  $PreviewSummary = [ordered]@{
    status            = "SCHEDULE_PREPARED_ONLY"
    mode              = if ($IsOneShotRun) { "ONE_SHOT" } else { "DAILY" }
    taskName          = if ($IsOneShotRun) { $VpChayTestTaskName } else { $VpChayTaskName }
    times             = $NormalizedTimes
    claudeCliPath     = $ResolvedClaudeCli
    noTelegramConfirm = [bool]$ChapNhanKhongTelegram
  }
  Write-Output ($PreviewSummary | ConvertTo-Json -Compress)
  exit 0
}

# 5. Interactive current-user principal ONLY (no stored credentials, bound to active Windows session for All1 + Claude)
$Principal = New-ScheduledTaskPrincipal -UserId $CurrentUser -LogonType Interactive -RunLevel Limited

# 6. Task 1: VanPhongAI-Office (runs headless Web Office + 2-minute /dung guard at logon, restarts up to 3x on failure)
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

# 7. Task 2: Daily `VanPhongAI-VpChay` OR separate one-shot `VanPhongAI-VpChay-Thu` (never overwrites daily task!)
$RunTang1Path = Join-Path $RepoRoot "scripts\run-tang1.ps1"
$DryRunSwitch = if ($DryRun) { " -DryRun" } else { "" }
$VpChayAction = New-ScheduledTaskAction `
  -Execute "powershell.exe" `
  -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$RunTang1Path`"$DryRunSwitch" `
  -WorkingDirectory $RepoRoot

$VpChaySettings = New-ScheduledTaskSettingsSet `
  -StartWhenAvailable `
  -MultipleInstances IgnoreNew `
  -ExecutionTimeLimit (New-TimeSpan -Hours 2)

if ($IsOneShotRun) {
  $TimeParts = $CleanOneShotTime.Split(":")
  $OnceDateTime = (Get-Date).Date.AddHours([int]$TimeParts[0]).AddMinutes([int]$TimeParts[1])
  $OneShotTriggers = @(New-ScheduledTaskTrigger -Once -At $OnceDateTime)

  Register-ScheduledTask `
    -TaskName $VpChayTestTaskName `
    -Action $VpChayAction `
    -Trigger $OneShotTriggers `
    -Settings $VpChaySettings `
    -Principal $Principal `
    -Description "VanPhongAI /vp-chay single test run at $CleanOneShotTime (separate task, daily schedule preserved)" `
    -Force | Out-Null
} else {
  $VpChayTriggers = @(
    foreach ($hhmm in $NormalizedTimes) {
      New-ScheduledTaskTrigger -Daily -At $hhmm
    }
  )

  Register-ScheduledTask `
    -TaskName $VpChayTaskName `
    -Action $VpChayAction `
    -Trigger $VpChayTriggers `
    -Settings $VpChaySettings `
    -Principal $Principal `
    -Description "VanPhongAI /vp-chay automated chain ($($NormalizedTimes -join ', '))" `
    -Force | Out-Null
}

# 7B. Task 3 (Optional -WithViewer): VanPhongAI-Viewer (read-only remote viewer server at logon, identical settings to Office)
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

# 8. Print summary table & mandatory RDP Disconnect reminder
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
