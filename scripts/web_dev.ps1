# Web development server (Phase 6, not started: the geometry is verified first).
. (Join-Path $PSScriptRoot 'common.ps1')
$web = Join-Path $Root 'exhibition'
if (-not (Test-Path (Join-Path $web 'package.json'))) {
    throw 'exhibition\package.json does not exist yet (Phase 6). Node.js LTS is also required.'
}
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { throw 'Node.js LTS (npm) is not on PATH.' }
Push-Location $web
try { npm ci; if ($LASTEXITCODE -ne 0) { throw 'npm ci failed' }; npm run dev } finally { Pop-Location }
