# Check the Blender import of built variants and render clay previews (no shadow test).
#   .\scripts\variant_preview.ps1 upendo_love
param([Parameter(Mandatory)][string]$Artwork, [int]$Samples = 48)
. (Join-Path $PSScriptRoot 'common.ps1')
$blender = Find-Blender
if (-not $blender) { throw 'Blender not found. Set LULA_BLENDER or run setup.ps1 -FetchBlender.' }
$build = Join-Path $Root "artworks\$Artwork\build"
if (-not (Test-Path (Join-Path $build 'manifest.json'))) { throw "Run scripts\build.ps1 artworks\$Artwork\config.json first." }
& $blender -b --factory-startup --python-exit-code 3 --python (Join-Path $Root 'blender\variant_preview.py') -- --build $build --out (Join-Path $Root 'renders\previews') --samples $Samples
if ($LASTEXITCODE -ne 0) { throw "Blender failed with exit code $LASTEXITCODE" }
