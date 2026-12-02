# Create the engine environment. Nothing is installed outside this folder.
#   .\scripts\setup.ps1                              use an existing Python 3.11
#   .\scripts\setup.ps1 -FetchPython -FetchBlender -FetchNode   also download portable copies to .tools
param([switch]$FetchPython, [switch]$FetchBlender, [switch]$FetchNode)
. (Join-Path $PSScriptRoot 'common.ps1')

function Get-Verified([string]$Url, [string]$File, [string]$Sha256, [string]$Dest) {
    $dl = Join-Path $Tools 'dl'
    New-Item -ItemType Directory -Force $dl | Out-Null
    $path = Join-Path $dl $File
    if (-not (Test-Path $path)) {
        Write-Host "Downloading $Url"
        Invoke-Checked 'curl.exe' @('-fL', '-o', $path, $Url)
    }
    $hash = (Get-FileHash $path -Algorithm SHA256).Hash
    if ($hash -ne $Sha256) { throw "SHA-256 mismatch for $File (got $hash)" }
    New-Item -ItemType Directory -Force $Dest | Out-Null
    Invoke-Checked "$env:SystemRoot\System32\tar.exe" @('-xf', $path, '-C', $Dest)
}

if ($FetchPython -and -not (Test-Path (Join-Path $Tools 'python311\tools\python.exe'))) {
    Get-Verified 'https://api.nuget.org/v3-flatcontainer/python/3.11.9/python.3.11.9.nupkg' `
        'python.3.11.9.nupkg' '9283876d58c017e0e846f95b490da3bca0fc0a6ee1134b2870677cfb7eec3c67' `
        (Join-Path $Tools 'python311')
}
if ($FetchBlender -and -not (Test-Path (Join-Path $Tools 'blender-4.5.17-windows-x64\blender.exe'))) {
    Get-Verified 'https://download.blender.org/release/Blender4.5/blender-4.5.17-windows-x64.zip' `
        'blender-4.5.17-windows-x64.zip' '282b9bfc14065d6341c0d70d83992f80bde09d99e0099bff260c94bbec93803d' `
        $Tools
}
if ($FetchNode -and -not (Test-Path (Join-Path $Tools 'node-v26.14.0-win-x64\node.exe'))) {
    Get-Verified 'https://nodejs.org/dist/v26.14.0/node-v26.14.0-win-x64.zip' `
        'node-v26.14.0-win-x64.zip' '3a86e25cddbf8d669289f91130c59ba6b0d4a0f4726a5a1d85f26ea50806920c' `
        $Tools
}

if (-not (Test-Path $VenvPython)) {
    $py = Find-BasePython
    if (-not $py) { throw 'Python 3.11 not found. Set LULA_PYTHON or rerun with -FetchPython.' }
    $version = & $py -c 'import sys; print(sys.version_info[0] * 100 + sys.version_info[1])'
    if ($version -ne '311') { throw "Python 3.11 is required; $py reports $version" }
    Invoke-Checked $py @('-m', 'venv', (Join-Path $Root '.venv'))
}
$pip = @('-m', 'pip', 'install', '--disable-pip-version-check', '-q')
Invoke-Checked $VenvPython ($pip + @('--require-hashes', '--only-binary', ':all:', '-r', (Join-Path $Root 'requirements.lock')))
Invoke-Checked $VenvPython ($pip + @('--no-deps', '--no-build-isolation', '-e', $Root))
Invoke-Checked $VenvPython @('-c', 'import lula, sys; print(''engine'', lula.__version__, ''on Python'', sys.version.split()[0])')
$blender = Find-Blender
if ($blender) { Write-Host "Blender: $blender" } else { Write-Host 'Blender: not found (only needed for renders)' }
if (Find-Node) {
    Use-Node
    Push-Location (Join-Path $Root 'exhibition')
    try { npm ci; if ($LASTEXITCODE -ne 0) { throw 'npm ci failed' } } finally { Pop-Location }
    Write-Host "Node.js: $(Find-Node)"
} else { Write-Host 'Node.js: not found (only needed for the website)' }
