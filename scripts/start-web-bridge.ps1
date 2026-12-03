$ErrorActionPreference = "Stop"

$port = if ($env:ROUTER_WEB_CHATGPT_BRIDGE_PORT) { [int]$env:ROUTER_WEB_CHATGPT_BRIDGE_PORT } else { 17846 }
$repo = Split-Path -Parent $PSScriptRoot
$launcher = Join-Path $PSScriptRoot "standalone-web.ts"
$runner = Join-Path $PSScriptRoot "start-standalone-web.ps1"
$routerHome = if ($env:ROUTER_WEB_HOME) { $env:ROUTER_WEB_HOME } else { Join-Path $env:USERPROFILE ".router-web" }
$chatGptHome = if ($env:ROUTER_WEB_CHATGPT_WEB_HOME) { $env:ROUTER_WEB_CHATGPT_WEB_HOME } else { Join-Path $routerHome "chatgpt-web" }
$cdpUrl = if ($env:ROUTER_WEB_CDP_URL) { $env:ROUTER_WEB_CDP_URL } else { "http://127.0.0.1:9223" }
$logDir = Join-Path $routerHome "logs"
$logFile = Join-Path $logDir "web-bridge-watchdog.log"
$stdoutLog = Join-Path $logDir "web-bridge.stdout.log"
$stderrLog = Join-Path $logDir "web-bridge.stderr.log"

New-Item -ItemType Directory -Force -Path $logDir | Out-Null
New-Item -ItemType Directory -Force -Path $chatGptHome | Out-Null

if (!(Test-Path $runner)) {
  throw "Router Web standalone launcher is missing at $runner"
}
if (!(Test-Path $launcher)) {
  throw "Router Web bridge launcher is missing at $launcher"
}

function Test-RouterWebBridge {
  try {
    $client = [System.Net.Sockets.TcpClient]::new()
    $connect = $client.ConnectAsync("127.0.0.1", $port)
    $reachable = $connect.Wait(1500) -and $client.Connected
    $client.Dispose()
    return $reachable
  } catch {
    return $false
  }
}

if (Test-RouterWebBridge) {
  "$(Get-Date -Format o) bridge already reachable on $port" | Add-Content $logFile
  exit 0
}

$env:ROUTER_WEB_CHATGPT_WEB_HOME = $chatGptHome
$env:ROUTER_WEB_CHATGPT_BRIDGE_PORT = "$port"
$env:ROUTER_WEB_CDP_URL = $cdpUrl
$env:TOKEN_FREE_SKIP_CDP_EXISTING_PAGE_WAIT = "1"

$checkJson = & $runner -Check
if ($LASTEXITCODE -ne 0) { throw "Router Web ChatGPT bridge preflight failed." }
$check = $checkJson | ConvertFrom-Json
if ($check.browserHost -eq "managed-chrome" -and !$check.chromeAvailable) {
  throw "Chrome is unavailable for the standalone Router Web ChatGPT bridge."
}
if (!$check.loginReady) {
  throw "Router Web ChatGPT login is not ready. Run scripts\start-standalone-web.ps1 -Login once for this profile."
}

$restartCount = 0
while ($true) {
  if (Test-RouterWebBridge) {
    "$(Get-Date -Format o) bridge became reachable from another process on $port; watchdog exiting" | Add-Content $logFile
    exit 0
  }

  $restartCount++
  "$(Get-Date -Format o) starting Router Web bridge attempt=$restartCount" | Out-File -FilePath $logFile -Append -Encoding utf8
  $bridgeProcess = Start-Process -FilePath "powershell.exe" `
    -ArgumentList @("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", $runner) `
    -WorkingDirectory $repo `
    -WindowStyle Hidden `
    -RedirectStandardOutput $stdoutLog `
    -RedirectStandardError $stderrLog `
    -Wait `
    -PassThru
  $exitCode = $bridgeProcess.ExitCode
  "$(Get-Date -Format o) Router Web bridge exited code=$exitCode attempt=$restartCount; restarting in 5 seconds" | Out-File -FilePath $logFile -Append -Encoding utf8
  Start-Sleep -Seconds 5
}
