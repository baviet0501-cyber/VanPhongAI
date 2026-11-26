param(
  [string]$PromptArgs = "",
  [switch]$DryRun,
  [string]$ClaudeCliPath = ""
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
Push-Location $RepoRoot

try {
  # 1. Resolve claude.exe using exact priority from Mục 1:
  #    -ClaudeCliPath param -> autopilot.config.json claudeCliPath -> $env:CLAUDE_CLI_PATH
  #    -> claude.exe in PATH -> %USERPROFILE%\.local\bin\claude.exe -> claude.cmd shim in PATH
  $ResolvedExe = ""

  if ($ClaudeCliPath -and (Test-Path $ClaudeCliPath)) {
    $ResolvedExe = $ClaudeCliPath
  }

  $AutopilotCfgPath = Join-Path $RepoRoot "workspace\autopilot.config.json"
  $ConfiguredModel = ""
  if ((-not $ResolvedExe) -and (Test-Path $AutopilotCfgPath)) {
    $CfgJson = Get-Content $AutopilotCfgPath -Raw | ConvertFrom-Json
    if ($CfgJson.claudeCliPath -and (Test-Path $CfgJson.claudeCliPath)) {
      $ResolvedExe = $CfgJson.claudeCliPath
    }
    if ($CfgJson.claudeCli -and $CfgJson.claudeCli.model) {
      $ConfiguredModel = [string]$CfgJson.claudeCli.model
    }
  }

  if ((-not $ResolvedExe) -and $env:CLAUDE_CLI_PATH -and (Test-Path $env:CLAUDE_CLI_PATH)) {
    $ResolvedExe = $env:CLAUDE_CLI_PATH
  }

  if (-not $ResolvedExe) {
    $PathExe = Get-Command "claude.exe" -ErrorAction SilentlyContinue
    if ($PathExe -and (Test-Path $PathExe.Source)) {
      $ResolvedExe = $PathExe.Source
    }
  }

  if (-not $ResolvedExe -and $env:USERPROFILE) {
    $LocalNativeExe = Join-Path $env:USERPROFILE ".local\bin\claude.exe"
    if (Test-Path $LocalNativeExe) {
      $ResolvedExe = $LocalNativeExe
    }
  }

  if (-not $ResolvedExe) {
    $CmdShim = Get-Command "claude.cmd" -ErrorAction SilentlyContinue
    if ($CmdShim -and (Test-Path $CmdShim.Source)) {
      $ShimDir = Split-Path -Parent $CmdShim.Source
      $ShimText = Get-Content $CmdShim.Source -Raw
      if ($ShimText -match '"([^"]*?claude\.exe)"') {
        $Candidate = $Matches[1] -replace '%~dp0', "$ShimDir\" -replace '%dp0%', "$ShimDir\" -replace '\$dp0', "$ShimDir\" -replace '\$basedir', "$ShimDir\" -replace '/', '\'
        $Candidate = [System.IO.Path]::GetFullPath($Candidate)
        if (Test-Path $Candidate) {
          $ResolvedExe = $Candidate
        }
      }
    }
  }

  if (-not $ResolvedExe) {
    Write-Error "CLAUDE_CLI_NOT_FOUND: Không tìm thấy claude.exe. Vui lòng cài đặt Claude Code, chạy 'claude' rồi gõ '/login', hoặc cấu hình claudeCliPath trong workspace/autopilot.config.json."
    exit 1
  }

  # 2. Ensure .mcp.json exists (copy from .mcp.json.example if first run)
  $McpConfigFile = Join-Path $RepoRoot ".mcp.json"
  if (-not (Test-Path $McpConfigFile)) {
    $McpExampleFile = Join-Path $RepoRoot ".mcp.json.example"
    if (-not (Test-Path $McpExampleFile)) {
      Write-Error "MISSING_MCP_CONFIG: Không tìm thấy .mcp.json hay .mcp.json.example tại $RepoRoot."
      exit 1
    }
    Copy-Item $McpExampleFile $McpConfigFile
  }

  if ($DryRun) {
    $env:VP_DRY_RUN = "1"
  }

  $SlashPrompt = if ($PromptArgs.Trim().Length -gt 0) {
    "/vp-chay $($PromptArgs.Trim())"
  } else {
    "/vp-chay"
  }

  # 3. Strict Headless Invocation:
  #    - ONLY built-in subagent/command/search tools ("Agent,Skill,WebSearch") + vanphongai-mcp tools
  #    - ZERO file/shell/fetch built-in tools (NO Read, Write, Edit, Bash, PowerShell, Glob, Grep, WebFetch)
  $CliArgs = @(
    "-p", $SlashPrompt,
    "--strict-mcp-config",
    "--mcp-config", $McpConfigFile,
    "--tools", "Agent,Skill,WebSearch",
    "--allowedTools", "mcp__vanphongai-mcp__*", "Agent", "Skill", "WebSearch",
    "--permission-prompts", "none",
    "--no-session-persistence"
  )

  if ($ConfiguredModel.Trim().Length -gt 0) {
    $CliArgs += @("--model", $ConfiguredModel.Trim())
  }

  "" | & $ResolvedExe @CliArgs
  exit $LASTEXITCODE
} finally {
  Pop-Location
}
