# Shared helpers. Dot-source from the other scripts. Windows PowerShell 5.1 compatible.
Set-StrictMode -Version 2
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
# Vitest loads modules twice if the drive letter's case differs between paths
# (c:\ vs C:\), so always work from an upper-case drive letter.
$Root = $Root.Substring(0, 1).ToUpper() + $Root.Substring(1)
Set-Location $Root
$Tools = Join-Path $Root '.tools'
$VenvPython = Join-Path $Root '.venv\Scripts\python.exe'

# Optional machine-local paths: config.local.json, for example
#   { "python": "C:/Python311/python.exe", "blender": "D:/blender/blender.exe" }
function Get-LocalSetting([string]$Name) {
    $file = Join-Path $Root 'config.local.json'
    if (Test-Path $file) {
        $json = Get-Content $file -Raw | ConvertFrom-Json
        if ($json.PSObject.Properties.Name -contains $Name) { return $json.$Name }
    }
    return $null
}

# Order: environment variable, config.local.json, portable copy, PATH.
function Find-Tool([string]$EnvName, [string]$Setting, [string]$Portable, [string]$Command) {
    foreach ($p in @([Environment]::GetEnvironmentVariable($EnvName), (Get-LocalSetting $Setting))) {
        if ($p) {
            if (Test-Path $p) { return (Resolve-Path $p).Path }
            throw "$EnvName / config.local.json '$Setting' points to a missing file: $p"
        }
    }
    if ($Portable -and (Test-Path $Portable)) { return $Portable }
    $c = Get-Command $Command -ErrorAction SilentlyContinue
    # The Microsoft Store python.exe alias is a stub, not an interpreter.
    if ($c -and $c.Source -notlike '*\WindowsApps\*') { return $c.Source }
    return $null
}

function Find-BasePython {
    Find-Tool 'LULA_PYTHON' 'python' (Join-Path $Tools 'python311\tools\python.exe') 'python'
}

function Find-Blender {
    Find-Tool 'LULA_BLENDER' 'blender' (Join-Path $Tools 'blender-4.5.17-windows-x64\blender.exe') 'blender'
}

function Find-Node {
    Find-Tool 'LULA_NODE' 'node' (Join-Path $Tools 'node-v26.14.0-win-x64\node.exe') 'node'
}

function Use-Node {
    $node = Find-Node
    if (-not $node) { throw 'Node.js not found. Set LULA_NODE or run setup.ps1 -FetchNode.' }
    $env:PATH = (Split-Path $node) + ';' + $env:PATH
}

function Assert-Venv {
    if (-not (Test-Path $VenvPython)) { throw 'No .venv found. Run scripts\setup.ps1 first.' }
}

function Invoke-Checked([string]$Exe, [string[]]$Arguments) {
    & $Exe @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Exe failed with exit code $LASTEXITCODE" }
}
