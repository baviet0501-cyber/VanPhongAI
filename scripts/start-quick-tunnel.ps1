param(
  [int]$Port = 4186,
  [string]$WorkspaceDir = ""
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
$EffectiveWorkspace = if ($WorkspaceDir.Trim().Length -gt 0) {
  [System.IO.Path]::GetFullPath($WorkspaceDir)
} else {
  Join-Path $RepoRoot "workspace"
}

$ViewerConfigPath = Join-Path $EffectiveWorkspace "viewer.json"
$ViewerAuthPath = Join-Path $EffectiveWorkspace "viewer-auth.json"

# 1. Refuse to start Quick Tunnel without completed authentication configuration
$AuthMode = "PASSWORD"
$CfTeamDomain = ""
$CfAud = ""

if (Test-Path -LiteralPath $ViewerConfigPath) {
  try {
    $ViewerCfg = Get-Content -LiteralPath $ViewerConfigPath -Raw | ConvertFrom-Json
    if ($ViewerCfg.authMode) {
      $AuthMode = ([string]$ViewerCfg.authMode).Trim().ToUpperInvariant()
    }
    if ($ViewerCfg.cloudflareAccess) {
      $CfTeamDomain = [string]$ViewerCfg.cloudflareAccess.teamDomain
      $CfAud = [string]$ViewerCfg.cloudflareAccess.aud
    }
  } catch {
    Write-Error "VIEWER_CONFIG_INVALID: Không đọc được $ViewerConfigPath. Kiểm tra lại định dạng JSON."
    exit 1
  }
}

if ($AuthMode -eq "CLOUDFLARE_ACCESS") {
  if (-not $CfTeamDomain.Trim() -or -not $CfAud.Trim()) {
    Write-Error "VIEWER_ACCESS_INCOMPLETE: Chế độ CLOUDFLARE_ACCESS thiếu teamDomain hoặc aud trong $ViewerConfigPath. Từ chối mở Quick Tunnel."
    exit 1
  }
} elseif ($AuthMode -eq "PASSWORD") {
  $UserCount = 0
  if (Test-Path -LiteralPath $ViewerAuthPath) {
    try {
      $AuthJson = Get-Content -LiteralPath $ViewerAuthPath -Raw | ConvertFrom-Json
      if ($AuthJson.users) {
        $UserCount = @($AuthJson.users).Count
      }
    } catch {
      $UserCount = 0
    }
  }
  if ($UserCount -eq 0) {
    Write-Error "VIEWER_NO_USERS: Chưa có tài khoản đăng nhập trang xem (0 tài khoản trong $ViewerAuthPath). Từ chối mở Quick Tunnel. Hãy tạo tài khoản trước: npm run vp -- viewer add-user <ten-tai-khoan>"
    exit 1
  }
} else {
  Write-Error "VIEWER_AUTH_MODE_INVALID: authMode '$AuthMode' không hợp lệ. Chỉ hỗ trợ PASSWORD hoặc CLOUDFLARE_ACCESS."
  exit 1
}

# 2. Check cloudflared is already installed (NEVER auto-download or auto-install)
$CloudflaredCmd = Get-Command "cloudflared" -ErrorAction SilentlyContinue
if (-not $CloudflaredCmd) {
  Write-Error "CLOUDFLARED_NOT_FOUND: Không tìm thấy cloudflared trên máy. Script không tự tải hoặc cài đặt. Vui lòng tự cài theo hướng dẫn chính thức: https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/"
  exit 1
}

Write-Host "CẢNH BÁO: Quick Tunnel (trycloudflare.com) chỉ dùng để thử nghiệm, không cam kết uptime và không hỗ trợ SSE." -ForegroundColor Yellow
Write-Host "Đang mở Quick Tunnel trỏ tới http://localhost:$Port ..." -ForegroundColor Cyan

$UrlPrinted = $false
& $CloudflaredCmd.Source "tunnel" "--url" "http://localhost:$Port" 2>&1 | ForEach-Object {
  $line = [string]$_
  Write-Host $line
  if ((-not $UrlPrinted) -and ($line -match '(https://[a-z0-9-]+\.trycloudflare\.com)')) {
    $UrlPrinted = $true
    Write-Host ""
    Write-Host "=== URL TRANG XEM TẠM THỜI (TRYCLOUDFLARE) ===" -ForegroundColor Green
    Write-Host $Matches[1] -ForegroundColor Green
    Write-Host "=============================================" -ForegroundColor Green
    Write-Host ""
  }
}

exit $LASTEXITCODE
