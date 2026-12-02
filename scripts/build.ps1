# Reconstruct, then export and validate every geometry variant of one artwork.
#   .\scripts\build.ps1 artworks\upendo_love\config.json [--only letters ribbon]
. (Join-Path $PSScriptRoot 'common.ps1')
Assert-Venv
Push-Location $Root
try { & $VenvPython -m lula build @args; $code = $LASTEXITCODE } finally { Pop-Location }
exit $code
