param(
  [string]$PromptArgs = "",
  [switch]$DryRun,
  [switch]$LaChayLai,
  [double]$TimeoutMinutes = 90,
  [string]$ClaudeCliPath = "",
  [string]$WorkspaceDir = ""
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
$EffectiveWorkspace = if ($WorkspaceDir.Trim().Length -gt 0) {
  [System.IO.Path]::GetFullPath($WorkspaceDir)
} else {
  Join-Path $RepoRoot "workspace"
}

function Redact-Secrets([string]$Text) {
  if (-not $Text) { return "" }
  $s = [regex]::Replace($Text, 'EAA[A-Za-z0-9]{10,}', 'EAA[REDACTED]')
  $s = [regex]::Replace($s, '\b\d{6,14}:[A-Za-z0-9_-]{12,}', '[TELEGRAM_TOKEN_REDACTED]')
  $s = [regex]::Replace($s, '\bsk-[A-Za-z0-9_-]{10,}', 'sk-[REDACTED]')
  $s = [regex]::Replace($s, '(?i)access_token=[^&\s"'']+', 'access_token=[REDACTED]')
  return $s
}

function Quote-Win32Arg([string]$Arg) {
  if ($null -eq $Arg) { return '""' }
  if ($Arg.Length -eq 0) { return '""' }
  if ($Arg -notmatch '[\s"]') { return $Arg }
  $escaped = $Arg -replace '(\\*)"', '$1$1\"'
  $escaped = $escaped -replace '(\\+)$', '$1$1'
  return '"' + $escaped + '"'
}

function Prune-RunLogs([string]$LogsDir, [int]$KeepCount = 30) {
  if (-not (Test-Path -LiteralPath $LogsDir)) { return }
  $files = Get-ChildItem -LiteralPath $LogsDir -Filter "vp-chay-*.log" -File -ErrorAction SilentlyContinue |
    Sort-Object -Property Name, LastWriteTimeUtc -Descending
  if ($files -and $files.Count -gt $KeepCount) {
    $files | Select-Object -Skip $KeepCount | ForEach-Object {
      Remove-Item -LiteralPath $_.FullName -Force -ErrorAction SilentlyContinue
    }
  }
}

function Notify-TelegramOnError([int]$Code, [string]$RelLogPath, [string]$AutopilotCfgPath, [string]$RetryAfter = "") {
  if ($Code -eq 0) { return }
  if (-not (Test-Path -LiteralPath $AutopilotCfgPath)) { return }
  try {
    $cfg = Get-Content -LiteralPath $AutopilotCfgPath -Raw | ConvertFrom-Json
    if ($cfg.telegram -and $cfg.telegram.enabled -eq $true -and $cfg.telegram.botToken -and $cfg.telegram.ownerChatId) {
      $RootForCli = Split-Path -Parent $EffectiveWorkspace
      $NotifyArgs = @("tsx", (Join-Path $RepoRoot "src\cli\index.ts"), "notify-vp-chay-error", "--root", $RootForCli, "--exit-code", "$Code", "--log-path", "$RelLogPath")
      if ($RetryAfter) {
        $NotifyArgs += @("--retry-after", "$RetryAfter")
      }
      & npx.cmd @NotifyArgs *> $null
    }
  } catch {
    # Never mask original exit code if Telegram notification fails
  }
}

$RunsDir = Join-Path $EffectiveWorkspace ".runs"
$LogsDir = Join-Path $EffectiveWorkspace "logs"
$LockFile = Join-Path $RunsDir "vp-chay.lock"
$LastRunFile = Join-Path $RunsDir "last-vp-chay.json"
$AutopilotCfgPath = Join-Path $EffectiveWorkspace "autopilot.config.json"

New-Item -ItemType Directory -Path $RunsDir -Force | Out-Null
New-Item -ItemType Directory -Path $LogsDir -Force | Out-Null

# 0. Single-instance lock check (stale > 2 hours is removed; active lock -> exit 3 immediately)
if (Test-Path -LiteralPath $LockFile) {
  $lockItem = Get-Item -LiteralPath $LockFile -ErrorAction SilentlyContinue
  if ($lockItem) {
    $lockAgeHours = ([DateTime]::UtcNow - $lockItem.LastWriteTimeUtc).TotalHours
    if ($lockAgeHours -le 2.0) {
      $lockMsg = "VP_CHAY_LOCKED: Đang có phiên /vp-chay khác chạy (khóa tạo cách đây $([Math]::Round($lockAgeHours * 60, 1)) phút tại $LockFile). Thoát mã 3."
      [Console]::Error.WriteLine($lockMsg)
      exit 3
    }
    Remove-Item -LiteralPath $LockFile -Force -ErrorAction SilentlyContinue
  }
}

$StartedAtDate = [DateTime]::UtcNow
$StartedAtIso = $StartedAtDate.ToString("o")
$LogStamp = (Get-Date).ToString("yyyyMMdd-HHmmss")
$LogFileName = "vp-chay-$LogStamp.log"
$LogAbsPath = Join-Path $LogsDir $LogFileName
$RelLogPath = "workspace/logs/$LogFileName"
$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$RootForCli = Split-Path -Parent $EffectiveWorkspace
$TsxLocalCmd = Join-Path $RepoRoot "node_modules\.bin\tsx.cmd"

$LockAcquired = $false
$LockPayload = @{
  pid = $PID
  startedAt = $StartedAtIso
} | ConvertTo-Json -Compress
[System.IO.File]::WriteAllText($LockFile, $LockPayload, $Utf8NoBom)
$LockAcquired = $true

Push-Location $RepoRoot
$FinalExitCode = 1
$RetryAfterIso = $null
$CombinedLogBuffer = New-Object System.Text.StringBuilder
$ClaudeInvoked = $false
$RawClaudeStdout = ""
$UsedOrchestratorModel = ""

try {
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
      # Broken shim pointing to a missing claude.exe -> skip!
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

  function Normalize-ClaudeCandidate([string]$CandidatePath) {
    if (-not $CandidatePath -or -not (Test-Path -LiteralPath $CandidatePath)) { return "" }
    if ($CandidatePath -match '\.cmd$') {
      return (Resolve-ClaudeCmdShim $CandidatePath)
    }
    return $CandidatePath
  }

  # 1. Resolve Claude CLI across ALL candidates in PATH:
  #    -ClaudeCliPath param -> autopilot.config.json claudeCliPath -> $env:CLAUDE_CLI_PATH
  #    -> ALL claude.exe in PATH -> %USERPROFILE%\.local\bin\claude.exe -> ALL claude.cmd in PATH
  $ResolvedExe = ""

  if ($ClaudeCliPath) {
    $ResolvedExe = Normalize-ClaudeCandidate $ClaudeCliPath
  }

  $ConfiguredModel = ""
  if (Test-Path -LiteralPath $AutopilotCfgPath) {
    try {
      $CfgJson = Get-Content -LiteralPath $AutopilotCfgPath -Raw | ConvertFrom-Json
      if ((-not $ResolvedExe) -and $CfgJson.claudeCliPath) {
        $ResolvedExe = Normalize-ClaudeCandidate ([string]$CfgJson.claudeCliPath)
      }
      if ($CfgJson.claudeCli -and $CfgJson.claudeCli.model) {
        $ConfiguredModel = [string]$CfgJson.claudeCli.model
      }
    } catch {
      # Ignore malformed config here
    }
  }

  if ((-not $ResolvedExe) -and $env:CLAUDE_CLI_PATH) {
    $ResolvedExe = Normalize-ClaudeCandidate $env:CLAUDE_CLI_PATH
  }

  if (-not $ResolvedExe) {
    $PathExeList = @(Get-Command "claude.exe" -All -ErrorAction SilentlyContinue)
    foreach ($PathExe in $PathExeList) {
      if ($PathExe -and $PathExe.Source -and (Test-Path -LiteralPath $PathExe.Source)) {
        $ResolvedExe = $PathExe.Source
        break
      }
    }
  }

  if (-not $ResolvedExe -and $env:USERPROFILE) {
    $LocalNativeExe = Join-Path $env:USERPROFILE ".local\bin\claude.exe"
    if (Test-Path -LiteralPath $LocalNativeExe) {
      $ResolvedExe = $LocalNativeExe
    }
  }

  if (-not $ResolvedExe) {
    $CmdShimList = @(Get-Command "claude.cmd" -All -ErrorAction SilentlyContinue)
    foreach ($CmdShim in $CmdShimList) {
      if ($CmdShim -and $CmdShim.Source -and (Test-Path -LiteralPath $CmdShim.Source)) {
        $CandidateResolved = Resolve-ClaudeCmdShim $CmdShim.Source
        if ($CandidateResolved) {
          $ResolvedExe = $CandidateResolved
          break
        }
      }
    }
  }

  if (-not $ResolvedExe) {
    $errMsg = "CLAUDE_CLI_NOT_FOUND: Không tìm thấy claude.exe / claude.cmd hợp lệ. Vui lòng cài đặt Claude Code, chạy 'claude' rồi gõ '/login', hoặc cấu hình claudeCliPath trong workspace/autopilot.config.json."
    [void]$CombinedLogBuffer.AppendLine($errMsg)
    $FinalExitCode = 2
  } else {
    [void]$CombinedLogBuffer.AppendLine("CLAUDE_CLI_RESOLVED: $ResolvedExe")
    # 2. Ensure .mcp.json exists (copy from .mcp.json.example if first run)
    $McpConfigFile = Join-Path $RepoRoot ".mcp.json"
    if (-not (Test-Path -LiteralPath $McpConfigFile)) {
      $McpExampleFile = Join-Path $RepoRoot ".mcp.json.example"
      if (-not (Test-Path -LiteralPath $McpExampleFile)) {
        [void]$CombinedLogBuffer.AppendLine("MISSING_MCP_CONFIG: Không tìm thấy .mcp.json hay .mcp.json.example tại $RepoRoot.")
        $FinalExitCode = 1
      } else {
        Copy-Item -LiteralPath $McpExampleFile -Destination $McpConfigFile
      }
    }

    if (Test-Path -LiteralPath $McpConfigFile) {
      $SlashPrompt = if ($PromptArgs.Trim().Length -gt 0) {
        "/vp-chay $($PromptArgs.Trim())"
      } else {
        "/vp-chay"
      }

      # 3. Strict Headless Invocation:
      #    - ONLY built-in subagent/command/search tools ("Agent,Skill,WebSearch") + vanphongai-mcp tools
      #    - ZERO file/shell/fetch built-in tools
      $CliArgs = @(
        "-p", $SlashPrompt,
        "--output-format", "json",
        "--strict-mcp-config",
        "--mcp-config", $McpConfigFile,
        "--tools", "Agent,Skill,WebSearch",
        "--allowedTools", "mcp__vanphongai-mcp__*", "Agent", "Skill", "WebSearch",
        "--permission-prompts", "none",
        "--no-session-persistence"
      )

      $RenderApplied = $false
      try {
        $CliEntry = Join-Path $RepoRoot "src\cli\index.ts"
        $RenderJsonRaw = if (Test-Path -LiteralPath $TsxLocalCmd) {
          (& $TsxLocalCmd $CliEntry agents render --root $RootForCli --claude-cli-path $ResolvedExe 2>$null) -join "`n"
        } else {
          (& npx.cmd tsx $CliEntry agents render --root $RootForCli --claude-cli-path $ResolvedExe 2>$null) -join "`n"
        }
        if ($LASTEXITCODE -eq 0 -and $RenderJsonRaw.Trim().Length -gt 0) {
          $RenderObj = $RenderJsonRaw | ConvertFrom-Json
          if ($RenderObj.warnings) {
            foreach ($w in $RenderObj.warnings) {
              if ($w) { [void]$CombinedLogBuffer.AppendLine("MODEL_CONFIG_WARNING: $w") }
            }
          }
          if ($RenderObj.extraArgs -and $RenderObj.extraArgs.Count -gt 0) {
            foreach ($ea in $RenderObj.extraArgs) {
              $CliArgs += [string]$ea
            }
            $RenderApplied = $true
            $modelIdx = [Array]::IndexOf($CliArgs, "--model")
            if ($modelIdx -ge 0 -and ($modelIdx + 1) -lt $CliArgs.Count) {
              $UsedOrchestratorModel = [string]$CliArgs[$modelIdx + 1]
            }
          }
        }
      } catch {
        [void]$CombinedLogBuffer.AppendLine("MODEL_CONFIG_WARNING: Không đọc được agents render ($($_.Exception.Message)); giữ tham số mặc định.")
      }

      if ((-not $RenderApplied) -and $ConfiguredModel.Trim().Length -gt 0) {
        $CliArgs += @("--model", $ConfiguredModel.Trim())
        $UsedOrchestratorModel = $ConfiguredModel.Trim()
      }

      $psi = New-Object System.Diagnostics.ProcessStartInfo
      $argString = ($CliArgs | ForEach-Object { Quote-Win32Arg ([string]$_) }) -join " "
      if ($ResolvedExe -match '\.(cmd|bat)$') {
        $psi.FileName = "cmd.exe"
        $psi.Arguments = "/d /s /c `"`"$ResolvedExe`" $argString`""
      } else {
        $psi.FileName = $ResolvedExe
        $psi.Arguments = $argString
      }
      $psi.WorkingDirectory = $RepoRoot
      $psi.UseShellExecute = $false
      $psi.CreateNoWindow = $true
      $psi.RedirectStandardInput = $true
      $psi.RedirectStandardOutput = $true
      $psi.RedirectStandardError = $true
      $psi.StandardOutputEncoding = [System.Text.Encoding]::UTF8
      $psi.StandardErrorEncoding = [System.Text.Encoding]::UTF8
      if ($DryRun) {
        $psi.EnvironmentVariables["VP_DRY_RUN"] = "1"
      }

      $ClaudeInvoked = $true
      $proc = [System.Diagnostics.Process]::Start($psi)
      $proc.StandardInput.Close()
      $stdoutTask = $proc.StandardOutput.ReadToEndAsync()
      $stderrTask = $proc.StandardError.ReadToEndAsync()

      $timeoutMs = [int][Math]::Max(200, [Math]::Round($TimeoutMinutes * 60000.0))
      $exitedInTime = $proc.WaitForExit($timeoutMs)

      if (-not $exitedInTime) {
        try {
          & cmd.exe /c "taskkill /PID $($proc.Id) /T /F >nul 2>&1"
        } catch {}
        try {
          if (-not $proc.HasExited) { $proc.Kill() }
        } catch {}
        [void]$proc.WaitForExit(3000)
        $partialOut = try { if ($stdoutTask.IsCompleted) { $stdoutTask.Result } else { "" } } catch { "" }
        $partialErr = try { if ($stderrTask.IsCompleted) { $stderrTask.Result } else { "" } } catch { "" }
        $RawClaudeStdout = $partialOut
        if ($partialOut) { [void]$CombinedLogBuffer.AppendLine($partialOut) }
        if ($partialErr) { [void]$CombinedLogBuffer.AppendLine($partialErr) }
        [void]$CombinedLogBuffer.AppendLine("CLAUDE_RUN_TIMEOUT: Quá giới hạn $TimeoutMinutes phút, đã dừng tiến trình claude (mã thoát 124).")
        $FinalExitCode = 124
      } else {
        $proc.WaitForExit()
        $outText = $stdoutTask.GetAwaiter().GetResult()
        $errText = $stderrTask.GetAwaiter().GetResult()
        $RawClaudeStdout = $outText
        if ($outText) { [void]$CombinedLogBuffer.AppendLine($outText.TrimEnd()) }
        if ($errText) { [void]$CombinedLogBuffer.AppendLine($errText.TrimEnd()) }

        $rawExit = $proc.ExitCode
        $combinedRaw = $CombinedLogBuffer.ToString()
        $ClassifiedByCli = $false
        $TempStdoutFile = Join-Path $RunsDir ("classify-out-" + $PID + "-" + [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() + ".txt")
        $TempStderrFile = Join-Path $RunsDir ("classify-err-" + $PID + "-" + [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() + ".txt")
        try {
          [System.IO.File]::WriteAllText($TempStdoutFile, ($outText -as [string]), $Utf8NoBom)
          [System.IO.File]::WriteAllText($TempStderrFile, ($errText -as [string]), $Utf8NoBom)
          $CliEntry = Join-Path $RepoRoot "src\cli\index.ts"
          $ClassifyArgs = @($CliEntry, "classify-vp-chay-output", "--raw-exit", "$rawExit", "--started-at", "$StartedAtIso", "--stdout-file", $TempStdoutFile, "--stderr-file", $TempStderrFile)
          $ClassifyRaw = if (Test-Path -LiteralPath $TsxLocalCmd) {
            (& $TsxLocalCmd @ClassifyArgs 2>$null) -join "`n"
          } else {
            (& npx.cmd tsx @ClassifyArgs 2>$null) -join "`n"
          }
          if ($LASTEXITCODE -eq 0 -and $ClassifyRaw.Trim().Length -gt 0) {
            $ClassObj = $ClassifyRaw | ConvertFrom-Json
            $FinalExitCode = [int]$ClassObj.exitCode
            if ($ClassObj.retryAfter) {
              $RetryAfterIso = [string]$ClassObj.retryAfter
            }
            $ClassifiedByCli = $true
          }
        } catch {
          $ClassifiedByCli = $false
        } finally {
          Remove-Item -LiteralPath $TempStdoutFile, $TempStderrFile -Force -ErrorAction SilentlyContinue
        }

        if (-not $ClassifiedByCli) {
          if ($combinedRaw -match '(?i)(Not logged in|Please run /login|CLAUDE_CLI_NOT_LOGGED_IN|CLAUDE_CLI_NOT_FOUND)') {
            $FinalExitCode = 2
          } elseif ($rawExit -ne 0 -and ($combinedRaw -match '(?i)("(?:api_error_status|status)"\s*:\s*429\b|"api_error_type"\s*:\s*"[^"]*(?:rate|usage|limit)[^"]*")' -or $combinedRaw -match '(?i)(rate[_ -]?limit|usage[_ -]?limit|5-hour limit|limit reached|too many requests|quota exceeded)')) {
            $FinalExitCode = 75
            $RetryAfterIso = ([DateTime]::UtcNow.AddMinutes(60)).ToString("o")
          } elseif ($rawExit -eq 0) {
            $FinalExitCode = 0
          } else {
            $FinalExitCode = 1
          }
        }
      }
    }
  }
} catch {
  [void]$CombinedLogBuffer.AppendLine("UNEXPECTED_RUNNER_ERROR: $($_.Exception.Message)")
  if ($FinalExitCode -eq 0) { $FinalExitCode = 1 }
} finally {
  Pop-Location

  $FinishedDate = [DateTime]::UtcNow
  $FinishedAtIso = $FinishedDate.ToString("o")
  $DurationMs = [int][Math]::Max(0, [Math]::Round(($FinishedDate - $StartedAtDate).TotalMilliseconds))
  $RedactedText = Redact-Secrets ($CombinedLogBuffer.ToString())
  [System.IO.File]::WriteAllText($LogAbsPath, $RedactedText, $Utf8NoBom)
  Prune-RunLogs -LogsDir $LogsDir -KeepCount 30

  if ($ClaudeInvoked) {
    $TempUsageOut = Join-Path $RunsDir ("usage-tmp-" + $PID + "-" + [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() + ".json")
    try {
      $RedactedRawOut = Redact-Secrets $RawClaudeStdout
      [System.IO.File]::WriteAllText($TempUsageOut, $RedactedRawOut, $Utf8NoBom)
      $CliEntry = Join-Path $RepoRoot "src\cli\index.ts"
      $UsageArgs = @($CliEntry, "usage", "record-vp-chay", "--root", $RootForCli, "--exit-code", "$FinalExitCode", "--duration-ms", "$DurationMs", "--output-file", $TempUsageOut)
      if ($UsedOrchestratorModel.Trim().Length -gt 0) {
        $UsageArgs += @("--model", $UsedOrchestratorModel.Trim())
      }
      if (Test-Path -LiteralPath $TsxLocalCmd) {
        & $TsxLocalCmd @UsageArgs *> $null
      } else {
        & npx.cmd tsx @UsageArgs *> $null
      }
    } catch {
      # Never mask original exit code if usage ledger write fails
    } finally {
      if (Test-Path -LiteralPath $TempUsageOut) {
        Remove-Item -LiteralPath $TempUsageOut -Force -ErrorAction SilentlyContinue
      }
    }
  }

  $LastRunObj = [ordered]@{
    startedAt  = $StartedAtIso
    finishedAt = $FinishedAtIso
    exitCode   = $FinalExitCode
    dryRun     = [bool]$DryRun
    logPath    = $RelLogPath
  }
  if ($FinalExitCode -eq 75 -and $RetryAfterIso) {
    $LastRunObj["retryAfter"] = $RetryAfterIso
    $LastRunObj["retryAttempted"] = [bool]$LaChayLai
  } elseif ($LaChayLai) {
    $LastRunObj["retryAttempted"] = $true
  }
  [System.IO.File]::WriteAllText($LastRunFile, (($LastRunObj | ConvertTo-Json -Depth 4) + "`n"), $Utf8NoBom)

  if ($LockAcquired -and (Test-Path -LiteralPath $LockFile)) {
    Remove-Item -LiteralPath $LockFile -Force -ErrorAction SilentlyContinue
  }

  if ($RedactedText.Trim().Length -gt 0) {
    if ($FinalExitCode -eq 0) {
      [Console]::Out.WriteLine($RedactedText.TrimEnd())
    } else {
      [Console]::Error.WriteLine($RedactedText.TrimEnd())
    }
  }

  Notify-TelegramOnError -Code $FinalExitCode -RelLogPath $RelLogPath -AutopilotCfgPath $AutopilotCfgPath -RetryAfter ([string]$RetryAfterIso)
}

exit $FinalExitCode
