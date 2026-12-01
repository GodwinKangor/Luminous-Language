# Run the test suite. Extra arguments go to pytest: .\scripts\test.ps1 -k hull
. (Join-Path $PSScriptRoot 'common.ps1')
Assert-Venv
Push-Location $Root
try { & $VenvPython -m pytest @args; $code = $LASTEXITCODE } finally { Pop-Location }
exit $code
