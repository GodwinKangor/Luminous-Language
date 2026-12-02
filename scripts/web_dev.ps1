# Website development server (http://localhost:5173). Exports verified artworks first.
#   .\scripts\web_dev.ps1
. (Join-Path $PSScriptRoot 'common.ps1')
Assert-Venv
Use-Node
Push-Location $Root
try {
    & $VenvPython -m lula export-web artworks\upendo_love\build artworks\tumaini_hope\build artworks\uhuru_freedom\build
    if ($LASTEXITCODE -ne 0) { throw 'export-web failed: build and validate the artworks first' }
    Set-Location exhibition
    npm run dev
} finally { Pop-Location }
