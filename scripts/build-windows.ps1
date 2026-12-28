#requires -Version 5.1
# UNTESTED: nobody has run this on Windows yet. If something in it is wrong, please open an issue.
#
# Builds and checks Platelix on Windows: scripts\build.sh and the native half of scripts\test.sh.
# It needs Blood and Node 20 or later on the PATH, or the path to blood.exe in $env:BLOOD.
#
#   powershell -ExecutionPolicy Bypass -File scripts\build-windows.ps1
#   ... -Browser          the browser tests too; run `npm install` first
#   ... -Apps todo,kit    build only these examples
[CmdletBinding()]
param(
    [string[]]$Apps = @(),
    [switch]$Browser
)
Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')

# A program that fails does not stop PowerShell by itself.
function Invoke-Tool([string]$Program, [string[]]$Arguments) {
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program $($Arguments -join ' ') failed with code $LASTEXITCODE" }
}

function Find-Tool([string]$Name, [string]$Fallback) {
    $found = Get-Command $Name -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($found) { return $found.Source }
    if ($Fallback -and (Test-Path -LiteralPath $Fallback -PathType Leaf)) { return $Fallback }
    throw "$Name is not on your PATH."
}

$blood = if ($env:BLOOD) { $env:BLOOD } else { Find-Tool 'blood.exe' (Join-Path $env:USERPROFILE '.blood\bin\blood.exe') }
$node = Find-Tool 'node.exe' ''
$env:BLOOD = $blood

# The same names as in build.sh, so that there is one list to keep.
$script = Get-Content -LiteralPath 'scripts\build.sh' -Raw
if ($script -notmatch 'set -- ([a-z_ ]+)') { throw 'scripts\build.sh names no examples.' }
$all = $Matches[1].Trim() -split ' +'
$servers = @([regex]::Matches($script, 'blood build (\w+_server)\.main') | ForEach-Object { $_.Groups[1].Value })
if ($Apps.Count -eq 0) { $Apps = $all }
foreach ($app in $Apps) { if ($all -notcontains $app) { throw "There is no example called $app." } }

New-Item -ItemType Directory -Force -Path 'dist' | Out-Null
Invoke-Tool $blood @('check')
$tests = @(Get-ChildItem -Path 'pkg\platelix\*_tests.blood', 'examples\*\*_tests.blood' | ForEach-Object { Resolve-Path -LiteralPath $_.FullName -Relative })
Invoke-Tool $blood (@('test') + $tests)
Invoke-Tool $node @('scripts/reference.mjs', '--check')

foreach ($app in $Apps) {
    if ($servers -contains "${app}_server") {
        Invoke-Tool $blood @('build', "${app}_server.main", '-o', "dist/${app}_server.exe")
        # The browser tests start it by the name without .exe.
        Copy-Item -Force "dist/${app}_server.exe" "dist/${app}_server"
    }
    Invoke-Tool $blood @('build', "$app.root", '-o', "dist/$app.wasm", '--emit', 'cdylib', '--target', 'wasm32-unknown-unknown', '--opt', 'z', '--lto', 'full')
}

if ($Browser) {
    # The same tests, in the same order, as in test.sh.
    foreach ($m in [regex]::Matches((Get-Content -LiteralPath 'scripts\test.sh' -Raw), '(?m)^node (tests/\w+\.mjs)')) {
        Invoke-Tool $node @($m.Groups[1].Value)
    }
}
Write-Host 'ok: built and checked'
