# Blender entry point. Today it only verifies render devices (-DeviceCheck).
# The sculpture scene builder is Phase 4 and does not exist yet.
param([switch]$DeviceCheck, [int]$Samples = 256)
. (Join-Path $PSScriptRoot 'common.ps1')
if (-not $DeviceCheck) { throw 'Scene preview is Phase 4 and not built yet. Use -DeviceCheck.' }
$blender = Find-Blender
if (-not $blender) { throw 'Blender not found. Set LULA_BLENDER or run setup.ps1 -FetchBlender.' }
$out = Join-Path $Root 'renders\previews'
New-Item -ItemType Directory -Force $out | Out-Null
& $blender -b --factory-startup --python-exit-code 3 --python (Join-Path $Root 'blender\device_check.py') -- --out $out --samples $Samples
if ($LASTEXITCODE -ne 0) { throw "Blender failed with exit code $LASTEXITCODE" }
Write-Host "Report: $(Join-Path $out 'device_check.json')"
