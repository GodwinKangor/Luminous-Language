# Build the website, measure its real shadows in Chrome, and optionally take screenshots.
#   .\scripts\web_validate.ps1 [-Screens]
param([switch]$Screens)
. (Join-Path $PSScriptRoot 'common.ps1')
Assert-Venv
Use-Node
Push-Location $Root
try {
    & $VenvPython -m lula export-web artworks\upendo_love\build artworks\tumaini_hope\build artworks\uhuru_freedom\build
    if ($LASTEXITCODE -ne 0) { throw 'export-web failed' }
    Set-Location exhibition
    npm test; if ($LASTEXITCODE -ne 0) { throw 'TypeScript tests failed' }
    npm run build; if ($LASTEXITCODE -ne 0) { throw 'build failed' }
    $extra = @(); if ($Screens) { $extra = @('--screens') }
    node scripts\validate-web.mjs @extra
    $code = $LASTEXITCODE
} finally { Pop-Location }
exit $code
