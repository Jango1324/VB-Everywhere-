<#
scripts/start-demo.ps1
One-click demo launcher (CLAUDE.md section 1 demo path). Builds the kiosk and
dashboard, opens ngrok + the server + (optionally) the IDE each in their own
-NoExit window, waits for the server, then opens the browser tabs a judge
needs: the IDE, the dashboard, and the ngrok inspector.

Run from the repo root:
  powershell -ExecutionPolicy Bypass -File scripts\start-demo.ps1
  powershell -ExecutionPolicy Bypass -File scripts\start-demo.ps1 -AppId <id> -IdePort 5180
  powershell -ExecutionPolicy Bypass -File scripts\start-demo.ps1 -NoIde

Requires apps/server/.env with at least PUBLIC_BASE_URL set (see .env.example).
#>

param(
    [string]$AppId,
    [int]$IdePort = 5177,
    [switch]$NoIde
)

$ErrorActionPreference = 'Stop'

$RepoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $RepoRoot

function Read-DotEnv {
    param([string]$Path)
    $result = @{}
    if (-not (Test-Path $Path)) { return $result }
    foreach ($line in Get-Content -Path $Path) {
        $trimmed = $line.Trim()
        if ($trimmed -eq '' -or $trimmed.StartsWith('#')) { continue }
        $idx = $trimmed.IndexOf('=')
        if ($idx -lt 1) { continue }
        $key = $trimmed.Substring(0, $idx).Trim()
        $value = $trimmed.Substring($idx + 1).Trim()
        if ($value.Length -ge 2) {
            $firstLast = $value[0], $value[$value.Length - 1]
            if (($firstLast[0] -eq '"' -and $firstLast[1] -eq '"') -or ($firstLast[0] -eq "'" -and $firstLast[1] -eq "'")) {
                $value = $value.Substring(1, $value.Length - 2)
            }
        }
        $result[$key] = $value
    }
    return $result
}

function Find-Ngrok {
    $cmd = Get-Command ngrok -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    $wingetRoot = Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet'
    if (Test-Path $wingetRoot) {
        $found = Get-ChildItem -Path $wingetRoot -Filter 'ngrok.exe' -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($found) { return $found.FullName }
    }
    return $null
}

function Get-PortOwner {
    param([int]$Port)
    $conn = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $conn) { return $null }
    $proc = Get-Process -Id $conn.OwningProcess -ErrorAction SilentlyContinue
    if ($proc) { return "$($proc.ProcessName) (PID $($proc.Id))" }
    return "PID $($conn.OwningProcess)"
}

function Start-DemoWindow {
    param(
        [Parameter(Mandatory)][string]$Command,
        [Parameter(Mandatory)][string]$WorkingDirectory
    )
    # -EncodedCommand sidesteps quoting problems from spaces in the repo path
    # or the ngrok exe path.
    $encoded = [Convert]::ToBase64String([System.Text.Encoding]::Unicode.GetBytes($Command))
    Start-Process powershell.exe -ArgumentList '-NoExit', '-EncodedCommand', $encoded -WorkingDirectory $WorkingDirectory
}

# --- apps/server/.env ---------------------------------------------------

$ServerEnvPath = Join-Path $RepoRoot 'apps\server\.env'
if (-not (Test-Path $ServerEnvPath)) {
    Write-Error "apps/server/.env not found. Copy .env.example to apps/server/.env and fill in PUBLIC_BASE_URL (and the rest) before running the demo."
    exit 1
}
$ServerEnv = Read-DotEnv -Path $ServerEnvPath

$PublicBaseUrl = $ServerEnv['PUBLIC_BASE_URL']
if ([string]::IsNullOrWhiteSpace($PublicBaseUrl)) {
    Write-Error "PUBLIC_BASE_URL is missing from apps/server/.env. Set it to the ngrok URL you reserved, e.g. https://your-name.ngrok-free.app."
    exit 1
}

if (-not $AppId) { $AppId = $ServerEnv['DEMO_APP_ID'] }
if ([string]::IsNullOrWhiteSpace($AppId)) {
    $AppId = Read-Host 'Enter the demo AppId (from a previous Make in the IDE)'
}
if ([string]::IsNullOrWhiteSpace($AppId)) {
    Write-Error 'No AppId given. Pass -AppId, set DEMO_APP_ID in apps/server/.env, or enter one when prompted.'
    exit 1
}

$PhoneNumber = $ServerEnv['PHONE_NUMBER']
$DemoOwnerKey = $ServerEnv['DEMO_OWNER_KEY']

# --- ngrok ----------------------------------------------------------------

$NgrokExe = Find-Ngrok
if (-not $NgrokExe) {
    Write-Error 'ngrok not found on PATH or under %LOCALAPPDATA%\Microsoft\WinGet. Install it (winget install ngrok.ngrok) or add it to PATH.'
    exit 1
}

# --- ports ------------------------------------------------------------------

$ServerPortOwner = Get-PortOwner -Port 8787
if ($ServerPortOwner) {
    Write-Error "Port 8787 is already in use by $ServerPortOwner. Close it and re-run."
    exit 1
}
if (-not $NoIde) {
    $IdePortOwner = Get-PortOwner -Port $IdePort
    if ($IdePortOwner) {
        Write-Error "Port $IdePort is already in use by $IdePortOwner. Close it, or pass -IdePort to use a different port."
        exit 1
    }
}

# --- build kiosk + dashboard -------------------------------------------------

Write-Host 'Building apps/kiosk...'
npm run build -w @vbe/kiosk
if ($LASTEXITCODE -ne 0) { Write-Error 'apps/kiosk build failed.'; exit 1 }

Write-Host 'Building apps/dashboard...'
npm run build -w @vbe/dashboard
if ($LASTEXITCODE -ne 0) { Write-Error 'apps/dashboard build failed.'; exit 1 }

# --- launch windows -----------------------------------------------------------

Write-Host 'Starting ngrok, the server, and the IDE...'
Start-DemoWindow -Command "& '$NgrokExe' http 8787 --url $PublicBaseUrl" -WorkingDirectory $RepoRoot
Start-DemoWindow -Command 'Remove-Item Env:PHONE_SKIP_SIGNATURE -ErrorAction SilentlyContinue; npm run dev -w @vbe/server' -WorkingDirectory $RepoRoot
if (-not $NoIde) {
    Start-DemoWindow -Command "npm run dev -w @vbe/ide -- --port $IdePort" -WorkingDirectory $RepoRoot
}

# --- wait for the server, then open browser tabs ------------------------------

Write-Host 'Waiting for http://localhost:8787 ...'
$deadline = (Get-Date).AddSeconds(30)
$up = $false
while ((Get-Date) -lt $deadline) {
    try {
        Invoke-WebRequest -Uri 'http://localhost:8787' -UseBasicParsing -TimeoutSec 2 | Out-Null
        $up = $true
        break
    } catch {
        if ($_.Exception.Response) { $up = $true; break }
    }
    Start-Sleep -Seconds 1
}
if (-not $up) {
    Write-Warning 'Server did not answer within 30s. Check the server window for errors.'
}

$DashboardUrl = "$PublicBaseUrl/d/$AppId"
# Owner key (docs/CONTRACTS.md 5.1, .env.example DEMO_OWNER_KEY) opens the
# dashboard already authenticated -- appended only to the URL we open, never
# written to the console.
$DashboardUrlToOpen = if ($DemoOwnerKey) { "$DashboardUrl`?key=$DemoOwnerKey" } else { $DashboardUrl }

if (-not $NoIde) { Start-Process "http://localhost:$IdePort" }
Start-Process $DashboardUrlToOpen
Start-Process 'http://127.0.0.1:4040'

Write-Host ''
Write-Host 'Demo ready.'
Write-Host "  Phone number : $(if ($PhoneNumber) { $PhoneNumber } else { '(PHONE_NUMBER not set in apps/server/.env)' })"
Write-Host "  Kiosk link   : $PublicBaseUrl/k/$AppId"
Write-Host "  Dashboard    : $DashboardUrl$(if (-not $DemoOwnerKey) { ' (DEMO_OWNER_KEY not set -- will show Owner key required)' })"
Write-Host '  ngrok admin  : http://127.0.0.1:4040'
