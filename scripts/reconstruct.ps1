# Rasterise and reconstruct. No arguments = every artworks\*\config.json
#   .\scripts\reconstruct.ps1 artworks\uhuru_freedom\config.json
. (Join-Path $PSScriptRoot 'common.ps1')
Assert-Venv
Push-Location $Root
try { & $VenvPython -m lula reconstruct @args; $code = $LASTEXITCODE } finally { Pop-Location }
exit $code
