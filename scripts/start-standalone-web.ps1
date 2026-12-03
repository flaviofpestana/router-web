param([switch]$Login, [switch]$Check)
$ErrorActionPreference = "Stop"

function Resolve-RouterWebBun {
    if ($env:ROUTER_WEB_BUN -and (Test-Path -LiteralPath $env:ROUTER_WEB_BUN)) {
        return (Resolve-Path -LiteralPath $env:ROUTER_WEB_BUN).Path
    }
    $candidates = @(
        (Join-Path $env:USERPROFILE ".router-web\runtime\bun.exe"),
        (Join-Path $env:USERPROFILE ".token-free\runtime\bun.exe")
    )
    foreach ($candidate in $candidates) {
        if (Test-Path -LiteralPath $candidate) { return $candidate }
    }
    $command = Get-Command bun -ErrorAction SilentlyContinue
    if ($command) { return $command.Source }
    throw "Bun was not found. Install Bun or set ROUTER_WEB_BUN to its executable path."
}

$runtime = Resolve-RouterWebBun
$entry = Join-Path $PSScriptRoot "standalone-web.ts"
$options = @()
if ($Login) { $options += "--login" }
if ($Check) { $options += "--check" }
& $runtime $entry @options
exit $LASTEXITCODE
