param(
    [string]$Source = $PSScriptRoot,
    [string]$Destination = (Join-Path $env:LOCALAPPDATA 'RouterWeb'),
    [switch]$Service
)
$ErrorActionPreference = 'Stop'
if ([Runtime.InteropServices.RuntimeInformation]::OSArchitecture -ne [Runtime.InteropServices.Architecture]::X64) {
    throw 'This Router Web installer supports Windows x64.'
}
$Source = (Resolve-Path -LiteralPath $Source).Path
$required = @('router-web.exe', 'router-web-chatgpt-bridge.exe', 'RELEASE-MANIFEST.json', '.env.example', 'install.ps1', 'install.sh')
$seen = @{}
$index = Get-Item -LiteralPath (Join-Path $Source 'SHA256SUMS')
if ($index.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Checksum index cannot be a link.' }
foreach ($line in (Get-Content -LiteralPath $index.FullName)) {
    if ($line -cnotmatch '^([0-9a-f]{64})  (\.env\.example|[A-Za-z0-9][A-Za-z0-9._-]*)$') {
        throw 'Malformed checksum index.'
    }
    $hash, $name = $Matches[1], $Matches[2]
    if ($seen.ContainsKey($name)) { throw 'Duplicate checksum entry.' }
    $seen[$name] = $true
    $item = Get-Item -LiteralPath (Join-Path $Source $name)
    if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Release inputs must be regular files.' }
    if ((Get-FileHash -LiteralPath $item.FullName -Algorithm SHA256).Hash -ine $hash) { throw 'SHA-256 verification failed.' }
}
foreach ($name in $required) { if (!$seen.ContainsKey($name)) { throw 'Release package is incomplete.' } }
$manifest = Get-Content -LiteralPath (Join-Path $Source 'RELEASE-MANIFEST.json') -Raw | ConvertFrom-Json
if ($manifest.target -cne 'windows-x64') { throw 'Expected the windows-x64 release.' }

$destination = [IO.Path]::GetFullPath($Destination)
$taskName = 'RouterWeb'
if ($Service) {
    $existing = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
    if ($existing) {
        $actions = @($existing.Actions)
        if ($actions.Count -ne 1 -or $actions[0].Execute -ine (Join-Path $destination 'router-web.exe') -or
            $actions[0].Arguments -ne 'serve --local-service') { throw 'A different scheduled task already uses this name.' }
        Stop-ScheduledTask -TaskName $taskName
    }
}
New-Item -ItemType Directory -Force -Path $destination | Out-Null
foreach ($name in @('router-web.exe', 'router-web-chatgpt-bridge.exe')) {
    $temp = Join-Path $destination ([guid]::NewGuid().ToString() + '.tmp')
    try {
        [IO.File]::Copy((Join-Path $Source $name), $temp)
        Move-Item -LiteralPath $temp -Destination (Join-Path $destination $name) -Force
    } finally {
        if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp }
    }
}
$envFile = Join-Path $destination '.env'
if (!(Test-Path -LiteralPath $envFile)) {
    [IO.File]::Copy((Join-Path $Source '.env.example'), $envFile, $false)
}
if ($Service) {
    $user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
    $action = New-ScheduledTaskAction -Execute (Join-Path $destination 'router-web.exe') -Argument 'serve --local-service' -WorkingDirectory $destination
    $trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew
    Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
    Start-ScheduledTask -TaskName $taskName
}
Write-Output 'Router Web installed (windows-x64). Service endpoint: http://127.0.0.1:17844'
