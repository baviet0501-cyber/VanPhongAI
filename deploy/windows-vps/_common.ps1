<#
.SYNOPSIS
  Hàm dùng chung cho bộ vận hành Windows VPS 24/7 của VanPhongAI.

.DESCRIPTION
  Được nạp (dot-source) bởi start-office.ps1, stop-office.ps1, switch-company.ps1,
  run-scheduled-ops.ps1 và register-tasks.ps1.
  Bảo đảm thống nhất quy tắc:
    - Tách Engine vs Company Workspace (AI_OFFICE_HOME / %LOCALAPPDATA%\ai-office)
    - Bí mật nằm hoàn toàn ngoài thư mục công ty (%LOCALAPPDATA%\ai-office\secrets\<slug>.env)
    - Không bao giờ in giá trị bí mật ra stdout/log và không truyền ANTHROPIC_API_KEY vào claude -p
    - Dừng tiến trình an toàn có xác minh dòng lệnh (không giết nhầm PID tái sử dụng)
#>

Set-StrictMode -Version Latest

function Initialize-AiOfficeConsole {
    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    try {
        [Console]::InputEncoding = $utf8NoBom
        [Console]::OutputEncoding = $utf8NoBom
    } catch {}
    $global:OutputEncoding = $utf8NoBom
    $env:PYTHONUTF8 = '1'
    $env:PYTHONIOENCODING = 'utf-8'
}

function Get-AiOfficeHome {
    if ($env:AI_OFFICE_HOME -and $env:AI_OFFICE_HOME.Trim()) {
        return $env:AI_OFFICE_HOME.Trim()
    }
    $localApp = if ($env:LOCALAPPDATA -and $env:LOCALAPPDATA.Trim()) {
        $env:LOCALAPPDATA.Trim()
    } else {
        Join-Path $env:USERPROFILE 'AppData\Local'
    }
    return (Join-Path $localApp 'ai-office')
}

function Get-AiOfficeEngineRoot {
    param(
        [string]$ScriptDir = $PSScriptRoot
    )
    $parent1 = Split-Path -Parent $ScriptDir
    $parent2 = Split-Path -Parent $parent1
    return (Resolve-Path -LiteralPath $parent2).Path
}

function Test-AiOfficeSlug {
    param(
        [string]$Slug
    )
    if ([string]::IsNullOrWhiteSpace($Slug)) {
        return $false
    }
    return ($Slug.Trim() -cmatch '^[a-z0-9][a-z0-9_-]{0,63}$')
}

function Read-AiOfficeRegistry {
    param(
        [string]$AiOfficeHome = (Get-AiOfficeHome)
    )
    $regPath = Join-Path $AiOfficeHome 'workspaces.json'
    if (-not (Test-Path -LiteralPath $regPath -PathType Leaf)) {
        return $null
    }
    $raw = Get-Content -LiteralPath $regPath -Raw -Encoding UTF8
    if ([string]::IsNullOrWhiteSpace($raw)) {
        return $null
    }
    return ($raw | ConvertFrom-Json)
}

function Get-SafeProp {
    param(
        $Obj,
        [Parameter(Mandatory = $true)]
        [string]$Name,
        $Default = $null
    )
    if ($null -eq $Obj) {
        return $Default
    }
    $prop = $Obj.PSObject.Properties[$Name]
    if ($null -eq $prop) {
        return $Default
    }
    return $prop.Value
}

function Get-RegistryCompanyEntry {
    param(
        [Parameter(Mandatory = $true)]
        $Registry,
        [Parameter(Mandatory = $true)]
        [string]$Slug
    )
    $companies = Get-SafeProp -Obj $Registry -Name 'companies' -Default $null
    if ($null -eq $companies) {
        return $null
    }
    return (Get-SafeProp -Obj $companies -Name $Slug -Default $null)
}

function Format-WinProcessArg {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Value
    )
    if ($Value -notmatch '[\s"]') {
        return $Value
    }
    $escaped = $Value -replace '(\\*)"', '$1$1\"'
    $escaped = $escaped -replace '(\\+)$', '$1$1'
    return ('"' + $escaped + '"')
}

function Resolve-AiOfficePython {
    param(
        [Parameter(Mandatory = $true)]
        [string]$EngineRoot
    )
    $venvWin = Join-Path (Join-Path (Join-Path $EngineRoot '.venv') 'Scripts') 'python.exe'
    if (Test-Path -LiteralPath $venvWin -PathType Leaf) {
        return [pscustomobject]@{ Exe = $venvWin; Prefix = @() }
    }
    if ($env:AI_OFFICE_PYTHON -and (Test-Path -LiteralPath $env:AI_OFFICE_PYTHON -PathType Leaf)) {
        return [pscustomobject]@{ Exe = $env:AI_OFFICE_PYTHON; Prefix = @() }
    }
    if ($env:ALL1_PYTHON -and (Test-Path -LiteralPath $env:ALL1_PYTHON -PathType Leaf)) {
        return [pscustomobject]@{ Exe = $env:ALL1_PYTHON; Prefix = @() }
    }
    $pyCmd = Get-Command 'py' -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($pyCmd) {
        $prevEap = $ErrorActionPreference
        $ErrorActionPreference = 'Continue'
        try {
            & $pyCmd.Source -3 -c "import sys" *> $null
            if ($LASTEXITCODE -eq 0) {
                return [pscustomobject]@{ Exe = $pyCmd.Source; Prefix = @('-3') }
            }
        } finally {
            $ErrorActionPreference = $prevEap
        }
    }
    $pythonCmd = Get-Command 'python' -ErrorAction SilentlyContinue | Where-Object { $_.Source -notmatch '\\WindowsApps\\' } | Select-Object -First 1
    if ($pythonCmd) {
        return [pscustomobject]@{ Exe = $pythonCmd.Source; Prefix = @() }
    }
    throw 'Không tìm thấy trình thông dịch Python (.venv\Scripts\python.exe, AI_OFFICE_PYTHON, ALL1_PYTHON, py -3, python).'
}

function Import-AiOfficeSecretEnv {
    <#
    .SYNOPSIS
      Đọc các cặp KEY=VALUE từ <AI_OFFICE_HOME>\secrets\<slug>.env (tuyệt đối ngoài workspace).
      Không bao giờ in giá trị bí mật ra stdout/stderr.
    #>
    param(
        [Parameter(Mandatory = $true)]
        [string]$CompanySlug,
        [string]$AiOfficeHome = (Get-AiOfficeHome),
        [string[]]$ForbiddenKeysUpper = @('ANTHROPIC_API_KEY', 'AI_OFFICE_DB')
    )
    if (-not (Test-AiOfficeSlug -Slug $CompanySlug)) {
        throw "Slug doanh nghiệp không hợp lệ: $CompanySlug"
    }
    $secretsDir = Join-Path $AiOfficeHome 'secrets'
    $secretPath = Join-Path $secretsDir ("{0}.env" -f $CompanySlug)
    $result = @{}
    if (-not (Test-Path -LiteralPath $secretPath -PathType Leaf)) {
        return $result
    }

    $resolvedSecretsDir = (Resolve-Path -LiteralPath $secretsDir).Path.TrimEnd('\') + '\'
    $resolvedSecretFile = (Resolve-Path -LiteralPath $secretPath).Path
    if (-not $resolvedSecretFile.StartsWith($resolvedSecretsDir, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "Đường dẫn tệp bí mật vượt khỏi thư mục secrets: $resolvedSecretFile"
    }

    $forbiddenSet = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)
    foreach ($fk in $ForbiddenKeysUpper) {
        [void]$forbiddenSet.Add($fk)
    }

    $lines = Get-Content -LiteralPath $resolvedSecretFile -Encoding UTF8
    foreach ($rawLine in $lines) {
        if ($null -eq $rawLine) { continue }
        $line = $rawLine.Trim()
        if ([string]::IsNullOrWhiteSpace($line) -or $line.StartsWith('#')) {
            continue
        }
        if ($line.StartsWith('export ')) {
            $line = $line.Substring(7).Trim()
        }
        $eqIdx = $line.IndexOf('=')
        if ($eqIdx -le 0) {
            continue
        }
        $key = $line.Substring(0, $eqIdx).Trim()
        if ([string]::IsNullOrWhiteSpace($key)) {
            continue
        }
        if ($forbiddenSet.Contains($key)) {
            continue
        }
        $val = $line.Substring($eqIdx + 1).Trim()
        if ($val.Length -ge 2) {
            $first = $val[0]
            $last = $val[$val.Length - 1]
            if (($first -eq '"' -and $last -eq '"') -or ($first -eq "'" -and $last -eq "'")) {
                $val = $val.Substring(1, $val.Length - 2)
            }
        }
        $result[$key] = $val
    }
    return $result
}

function Remove-ForbiddenChildEnvVars {
    param(
        [string[]]$Keys = @('ANTHROPIC_API_KEY', 'AI_OFFICE_DB')
    )
    $targetUpper = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)
    foreach ($k in $Keys) {
        [void]$targetUpper.Add($k)
    }
    foreach ($item in @(Get-ChildItem Env:)) {
        if ($targetUpper.Contains($item.Name)) {
            Remove-Item -Path ("Env:{0}" -f $item.Name) -ErrorAction SilentlyContinue
        }
    }
}

function Write-JsonAtomicUtf8 {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Path,
        [Parameter(Mandatory = $true)]
        $Data,
        [int]$Depth = 6
    )
    $parent = Split-Path -Parent $Path
    if ($parent -and -not (Test-Path -LiteralPath $parent -PathType Container)) {
        New-Item -ItemType Directory -Force -Path $parent | Out-Null
    }
    $jsonText = ($Data | ConvertTo-Json -Depth $Depth)
    $normalized = ($jsonText -replace "`r`n", "`n").Normalize([System.Text.NormalizationForm]::FormC) + "`n"
    $tmpPath = "{0}.{1}.tmp" -f $Path, $PID
    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($tmpPath, $normalized, $utf8NoBom)
    Move-Item -LiteralPath $tmpPath -Destination $Path -Force
}

function Invoke-LogRotation {
    param(
        [Parameter(Mandatory = $true)]
        [string]$LogPath,
        [int64]$MaxBytes = 5242880
    )
    if (-not (Test-Path -LiteralPath $LogPath -PathType Leaf)) {
        return
    }
    $item = Get-Item -LiteralPath $LogPath -ErrorAction SilentlyContinue
    if ($null -eq $item -or $item.Length -lt $MaxBytes) {
        return
    }
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $archived = "{0}.{1}.bak" -f $LogPath, $stamp
    try {
        Move-Item -LiteralPath $LogPath -Destination $archived -Force
    } catch {}
}

function Test-LoopbackOverview {
    param(
        [string]$BindHost = '127.0.0.1',
        [int]$CorePort = 8080,
        [int]$TimeoutSec = 5
    )
    $probeHost = if ($BindHost -eq '0.0.0.0' -or $BindHost -eq '::' -or [string]::IsNullOrWhiteSpace($BindHost)) { '127.0.0.1' } else { $BindHost }
    $uri = "http://{0}:{1}/api/overview" -f $probeHost, $CorePort
    try {
        $resp = Invoke-RestMethod -Uri $uri -Method Get -TimeoutSec $TimeoutSec -ErrorAction Stop
        if ($null -ne $resp -and (Get-SafeProp -Obj $resp -Name 'ok' -Default $false) -eq $true) {
            return $resp
        }
    } catch {
        return $null
    }
    return $null
}

function Start-DetachedOfficeProcess {
    <#
    .SYNOPSIS
      Khởi chạy tiến trình nền tách biệt hoàn toàn khỏi pipe stdout/stderr của phiên cha.
      Tránh lỗi kế thừa handle của .NET Process.Start khiến Task Scheduler hoặc
      subprocess.run(capture_output=True) bị treo chờ EOF vô hạn.
    #>
    param(
        [Parameter(Mandatory = $true)]
        [string]$PythonExe,
        [string[]]$PythonPrefix = @(),
        [Parameter(Mandatory = $true)]
        [string]$FilePath,
        [string[]]$ArgumentList = @(),
        [Parameter(Mandatory = $true)]
        [string]$WorkingDirectory,
        [Parameter(Mandatory = $true)]
        [string]$StdoutPath,
        [Parameter(Mandatory = $true)]
        [string]$StderrPath
    )

    foreach ($logFile in $StdoutPath, $StderrPath) {
        $logParent = Split-Path -Parent $logFile
        if ($logParent -and -not (Test-Path -LiteralPath $logParent -PathType Container)) {
            New-Item -ItemType Directory -Force -Path $logParent | Out-Null
        }
    }

    # Không dùng dấu ngoặc kép (") trong mã Python -c để an toàn tuyệt đối trên Windows PowerShell 5.1.
    # Mọi biến môi trường (kể cả bí mật công ty khi chạy :8080) được kế thừa qua process environment,
    # tuyệt đối không truyền bí mật qua sys.argv / CommandLine.
    $pySpawner = "import subprocess, sys; cwd, out_p, err_p = sys.argv[1:4]; cmd = sys.argv[4:]; fl = getattr(subprocess, 'CREATE_NO_WINDOW', 0) | getattr(subprocess, 'CREATE_NEW_PROCESS_GROUP', 0) | getattr(subprocess, 'DETACHED_PROCESS', 0); out_f = open(out_p, 'ab'); err_f = open(err_p, 'ab'); p = subprocess.Popen(cmd, cwd=cwd, stdin=subprocess.DEVNULL, stdout=out_f, stderr=err_f, close_fds=True, creationflags=fl); out_f.close(); err_f.close(); print(p.pid)"

    $launcherArgs = New-Object 'System.Collections.Generic.List[string]'
    foreach ($pref in $PythonPrefix) {
        if (-not [string]::IsNullOrEmpty($pref)) {
            [void]$launcherArgs.Add($pref)
        }
    }
    [void]$launcherArgs.Add('-c')
    [void]$launcherArgs.Add($pySpawner)
    [void]$launcherArgs.Add($WorkingDirectory)
    [void]$launcherArgs.Add($StdoutPath)
    [void]$launcherArgs.Add($StderrPath)
    [void]$launcherArgs.Add($FilePath)
    foreach ($arg in $ArgumentList) {
        [void]$launcherArgs.Add([string]$arg)
    }
    $argArray = $launcherArgs.ToArray()

    $prevEap = $ErrorActionPreference
    try {
        $ErrorActionPreference = 'Continue'
        $rawOut = & $PythonExe @argArray 2>&1
        $rc = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $prevEap
    }

    $stdoutLines = @(
        $rawOut |
            Where-Object { $_ -isnot [System.Management.Automation.ErrorRecord] } |
            ForEach-Object { "$_".Trim() } |
            Where-Object { -not [string]::IsNullOrWhiteSpace($_) }
    )
    $stderrLines = @(
        $rawOut |
            Where-Object { $_ -is [System.Management.Automation.ErrorRecord] } |
            ForEach-Object { "$_".Trim() } |
            Where-Object { -not [string]::IsNullOrWhiteSpace($_) }
    )

    if ($rc -ne 0) {
        $errDetail = ($stderrLines -join '; ')
        if ([string]::IsNullOrWhiteSpace($errDetail)) {
            $errDetail = ($stdoutLines -join '; ')
        }
        throw ("Không thể khởi chạy tiến trình nền '{0}' (mã {1}): {2}" -f $FilePath, $rc, $errDetail)
    }

    $pidText = if ($stdoutLines.Count -gt 0) { $stdoutLines[$stdoutLines.Count - 1] } else { '' }
    $parsedPid = 0
    if (-not [int]::TryParse($pidText, [ref]$parsedPid) -or $parsedPid -le 0) {
        throw ("Tiến trình khởi chạy '{0}' không trả về PID hợp lệ (đầu ra: '{1}')." -f $FilePath, $pidText)
    }
    return $parsedPid
}

function Stop-VerifiedOfficeProcess {
    <#
    .SYNOPSIS
      Chỉ dừng tiến trình nếu PID còn tồn tại, tên tệp thực thi đúng (python/node)
      VÀ CommandLine khớp mẫu kỳ vọng (chống giết nhầm PID tái sử dụng).
      Sau khi xác minh hợp lệ, thu gom toàn bộ cây tiến trình con (ví dụ:
      .venv\Scripts\python.exe -> Python312\python.exe) và dừng sạch toàn cây.
    #>
    param(
        [Parameter(Mandatory = $true)]
        [int]$TargetPid,
        [Parameter(Mandatory = $true)]
        [string[]]$ExpectedPatterns,
        [string[]]$ExpectedProcessNames = @(),
        [string]$Label = 'service',
        [int]$WaitSec = 10
    )
    if ($TargetPid -le 0) {
        return $false
    }
    $procInfo = $null
    try {
        $procInfo = Get-CimInstance -ClassName Win32_Process -Filter ("ProcessId = {0}" -f $TargetPid) -ErrorAction SilentlyContinue
    } catch {
        $procInfo = $null
    }
    if ($null -eq $procInfo) {
        return $false
    }

    if ($ExpectedProcessNames.Count -gt 0) {
        $procName = [string]$procInfo.Name
        $nameMatched = $false
        foreach ($expectedName in $ExpectedProcessNames) {
            if ($procName -ieq $expectedName) {
                $nameMatched = $true
                break
            }
        }
        if (-not $nameMatched) {
            Write-Host ("[stop] CẢNH BÁO: PID {0} ({1}) là tiến trình '{2}', không khớp dịch vụ AI Office; từ chối dừng." -f $TargetPid, $Label, $procName)
            return $false
        }
    }

    $cmdLine = [string]$procInfo.CommandLine
    if ([string]::IsNullOrWhiteSpace($cmdLine)) {
        Write-Host ("[stop] Bỏ qua PID {0} ({1}): không đọc được dòng lệnh để xác minh an toàn." -f $TargetPid, $Label)
        return $false
    }

    $matched = $false
    foreach ($pat in $ExpectedPatterns) {
        if ($cmdLine -match $pat) {
            $matched = $true
            break
        }
    }
    if (-not $matched) {
        Write-Host ("[stop] CẢNH BÁO: PID {0} ({1}) không khớp dịch vụ AI Office (PID đã tái sử dụng), từ chối dừng." -f $TargetPid, $Label)
        return $false
    }

    # Thu gom đệ quy toàn bộ tiến trình con của $TargetPid đã xác minh
    # (xử lý triệt để trường hợp .venv\Scripts\python.exe sinh ra Python312\python.exe trên Windows)
    $descendants = New-Object 'System.Collections.Generic.List[int]'
    try {
        $allProcs = @(Get-CimInstance -ClassName Win32_Process -Property ProcessId, ParentProcessId -ErrorAction SilentlyContinue | Where-Object { $null -ne $_ })
        $childrenByParent = @{}
        foreach ($p in $allProcs) {
            if ($null -eq $p.ProcessId -or $null -eq $p.ParentProcessId) { continue }
            $cpid = [int]$p.ProcessId
            $ppid = [int]$p.ParentProcessId
            if (-not $childrenByParent.ContainsKey($ppid)) {
                $childrenByParent[$ppid] = New-Object 'System.Collections.Generic.List[int]'
            }
            [void]$childrenByParent[$ppid].Add($cpid)
        }
        $visited = New-Object 'System.Collections.Generic.HashSet[int]'
        [void]$visited.Add($TargetPid)
        $queue = New-Object 'System.Collections.Generic.Queue[int]'
        $queue.Enqueue($TargetPid)
        while ($queue.Count -gt 0) {
            $curr = $queue.Dequeue()
            if ($childrenByParent.ContainsKey($curr)) {
                foreach ($childId in $childrenByParent[$curr]) {
                    if ($childId -gt 0 -and $childId -ne $PID -and $visited.Add($childId)) {
                        [void]$descendants.Add($childId)
                        $queue.Enqueue($childId)
                    }
                }
            }
        }
    } catch {}

    $stopOrder = New-Object 'System.Collections.Generic.List[int]'
    for ($i = $descendants.Count - 1; $i -ge 0; $i--) {
        [void]$stopOrder.Add($descendants[$i])
    }
    [void]$stopOrder.Add($TargetPid)

    if ($descendants.Count -gt 0) {
        Write-Host ("[stop] Đang dừng {0} (PID {1}, cùng {2} tiến trình con: {3})..." -f $Label, $TargetPid, $descendants.Count, ($descendants -join ', '))
    } else {
        Write-Host ("[stop] Đang dừng {0} (PID {1})..." -f $Label, $TargetPid)
    }

    foreach ($pidToStop in $stopOrder) {
        try {
            Stop-Process -Id $pidToStop -ErrorAction SilentlyContinue
        } catch {}
    }

    $deadline = (Get-Date).AddSeconds($WaitSec)
    while ((Get-Date) -lt $deadline) {
        $anyAlive = $false
        foreach ($pidToCheck in $stopOrder) {
            if ($null -ne (Get-Process -Id $pidToCheck -ErrorAction SilentlyContinue)) {
                $anyAlive = $true
                break
            }
        }
        if (-not $anyAlive) {
            return $true
        }
        Start-Sleep -Milliseconds 250
    }

    foreach ($pidToForce in $stopOrder) {
        try {
            if ($null -ne (Get-Process -Id $pidToForce -ErrorAction SilentlyContinue)) {
                Stop-Process -Id $pidToForce -Force -ErrorAction SilentlyContinue
            }
        } catch {}
    }
    Start-Sleep -Milliseconds 300
    return $true
}
