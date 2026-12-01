<#
.SYNOPSIS
  Đăng ký hoặc gỡ bỏ 7 lịch Windows Task Scheduler chạy nền 24/7 cho VanPhongAI.

.DESCRIPTION
  Đăng ký các tác vụ trỏ tuyệt đối vào `start-office.ps1` và `run-scheduled-ops.ps1`:
    1. AI-Office-Startup      (Khởi động cùng Windows, tự dựng :8080 & :3100)
    2. AI-Office-Ops-3h       (Quét im lặng task kẹt mỗi 3 giờ)
    3. AI-Office-Daily-07h    (Sức khỏe & kiểm toán an toàn 07:00 + Lv.5 tech)
    4. AI-Office-Daily-08h    (Hàng đợi duyệt 08:00 + Lv.5 quet-noi-dau-08h)
    5. AI-Office-Daily-21h    (Báo cáo CEO 21:00 + Lv.5 tong-ket-21h)
    6. AI-Office-Daily-22h    (Đối soát doanh thu/ROI 22:00 + Lv.5 doi-soat-22h)
    7. AI-Office-Backup-03h   (Sao lưu nguyên tử SQLite & WAL checkpoint 03:00)

  Hỗ trợ `-DryRun` (xem trước không đụng Task Scheduler thật) và `-Unregister` (gỡ lịch sạch).

.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File deploy\windows-vps\register-tasks.ps1 -DryRun
  powershell -NoProfile -ExecutionPolicy Bypass -File deploy\windows-vps\register-tasks.ps1
  powershell -NoProfile -ExecutionPolicy Bypass -File deploy\windows-vps\register-tasks.ps1 -Unregister
#>
[CmdletBinding()]
param(
    [switch]$DryRun,
    [switch]$Unregister,
    [string]$TaskPrefix = 'AI-Office',
    [string]$UserId = '',
    [switch]$RunWithoutLogon
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '_common.ps1')
Initialize-AiOfficeConsole

if ([string]::IsNullOrWhiteSpace($UserId)) {
    $UserId = $env:USERNAME
}

$startScript = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot 'start-office.ps1')).Path
$opsScript = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot 'run-scheduled-ops.ps1')).Path
$psExe = Join-Path (Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0') 'powershell.exe'
if (-not (Test-Path -LiteralPath $psExe -PathType Leaf)) {
    $psExe = 'powershell.exe'
}

$taskSpecs = @(
    [pscustomobject]@{
        Name        = "$TaskPrefix-Startup"
        Schedule    = 'AtStartup (+30s)'
        TriggerKind = 'startup'
        At          = ''
        Arguments   = ('-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}"' -f $startScript)
        Description = 'Khởi chạy tự động VanPhongAI Python Core (:8080) và Pixel Office (:3100) cho công ty đang active.'
    },
    [pscustomobject]@{
        Name        = "$TaskPrefix-Ops-3h"
        Schedule    = 'Every 3 hours (00:00+)'
        TriggerKind = 'every3h'
        At          = '00:00'
        Arguments   = ('-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}" -Job 3h' -f $opsScript)
        Description = 'Quét im lặng task kẹt >3h (Silent-When-Healthy) cho công ty đang active.'
    },
    [pscustomobject]@{
        Name        = "$TaskPrefix-Daily-07h"
        Schedule    = 'Daily 07:00'
        TriggerKind = 'daily'
        At          = '07:00'
        Arguments   = ('-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}" -Job 07h' -f $opsScript)
        Description = 'Kiểm sức khỏe & kiểm toán an toàn 07:00 + lịch Lv.5 kham-thanh-toan-07h30.'
    },
    [pscustomobject]@{
        Name        = "$TaskPrefix-Daily-08h"
        Schedule    = 'Daily 08:00'
        TriggerKind = 'daily'
        At          = '08:00'
        Arguments   = ('-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}" -Job 08h' -f $opsScript)
        Description = 'Hàng đợi duyệt 08:00 + lịch Lv.5 quet-noi-dau-08h (Thứ Hai thêm phan-tich-doi-thu-t2).'
    },
    [pscustomobject]@{
        Name        = "$TaskPrefix-Daily-21h"
        Schedule    = 'Daily 21:00'
        TriggerKind = 'daily'
        At          = '21:00'
        Arguments   = ('-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}" -Job 21h' -f $opsScript)
        Description = 'Báo cáo điều hành CEO 4 dòng 21:00 + lịch Lv.5 tong-ket-21h.'
    },
    [pscustomobject]@{
        Name        = "$TaskPrefix-Daily-22h"
        Schedule    = 'Daily 22:00'
        TriggerKind = 'daily'
        At          = '22:00'
        Arguments   = ('-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}" -Job 22h' -f $opsScript)
        Description = 'Đối soát doanh thu & ROI 22:00 + lịch Lv.5 doi-soat-22h (Chủ Nhật thêm bao-cao-roi-cn).'
    },
    [pscustomobject]@{
        Name        = "$TaskPrefix-Backup-03h"
        Schedule    = 'Daily 03:00'
        TriggerKind = 'daily'
        At          = '03:00'
        Arguments   = ('-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}" -Job 03h' -f $opsScript)
        Description = 'Sao lưu nguyên tử SQLite office_brain.db + checkpoint WAL & kiểm toán an toàn 03:00.'
    }
)

if ($Unregister) {
    if ($DryRun) {
        Write-Host '[DRY-RUN] Danh sách lịch Windows Task Scheduler sẽ được gỡ bỏ (không thay đổi hệ thống):'
        foreach ($spec in $taskSpecs) {
            Write-Host ("  - [UNREGISTER] {0,-24} ({1})" -f $spec.Name, $spec.Schedule)
        }
        exit 0
    }

    foreach ($spec in $taskSpecs) {
        $existing = Get-ScheduledTask -TaskName $spec.Name -ErrorAction SilentlyContinue
        if ($null -ne $existing) {
            Unregister-ScheduledTask -TaskName $spec.Name -Confirm:$false
            Write-Host ("[unregister] Đã gỡ tác vụ: {0}" -f $spec.Name)
        } else {
            Write-Host ("[unregister] Không tồn tại (bỏ qua): {0}" -f $spec.Name)
        }
    }
    exit 0
}

if ($DryRun) {
    Write-Host '[DRY-RUN] Danh sách 7 tác vụ Windows Task Scheduler dự kiến đăng ký (không thay đổi hệ thống):'
    Write-Host ("  Tài khoản chạy : {0} (LogonType: {1})" -f $UserId, $(if ($RunWithoutLogon) { 'S4U' } else { 'Interactive' }))
    Write-Host ''
    foreach ($spec in $taskSpecs) {
        Write-Host ("  [TASK] {0,-24} | {1,-22} | {2} {3}" -f $spec.Name, $spec.Schedule, $psExe, $spec.Arguments)
    }
    exit 0
}

$logonType = if ($RunWithoutLogon) { 'S4U' } else { 'Interactive' }
$principal = New-ScheduledTaskPrincipal -UserId $UserId -LogonType $logonType -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -StartWhenAvailable `
    -ExecutionTimeLimit (New-TimeSpan -Hours 1) `
    -MultipleInstances IgnoreNew

foreach ($spec in $taskSpecs) {
    $action = New-ScheduledTaskAction -Execute $psExe -Argument $spec.Arguments -WorkingDirectory $PSScriptRoot
    switch ($spec.TriggerKind) {
        'startup' {
            $trigger = New-ScheduledTaskTrigger -AtStartup
            $trigger.Delay = 'PT30S'
        }
        'every3h' {
            $trigger = New-ScheduledTaskTrigger -Once -At $spec.At -RepetitionInterval (New-TimeSpan -Hours 3)
        }
        'daily' {
            $trigger = New-ScheduledTaskTrigger -Daily -At $spec.At
        }
    }

    Register-ScheduledTask `
        -TaskName $spec.Name `
        -Action $action `
        -Trigger $trigger `
        -Settings $settings `
        -Principal $principal `
        -Description $spec.Description `
        -Force | Out-Null

    Write-Host ("[register] Đã đăng ký: {0,-24} ({1})" -f $spec.Name, $spec.Schedule)
}

Write-Host ''
Write-Host 'Hoàn tất đăng ký 7 tác vụ 24/7. Kiểm tra bằng: Get-ScheduledTask -TaskName "AI-Office-*"'
exit 0
