# Gallery-corner look test: three stills and a .blend in renders\previews.
#   .\scripts\corner_preview.ps1 upendo_love [-Variant scatter]
param([Parameter(Mandatory)][string]$Artwork, [string]$Variant, [int]$Samples = 128)
. (Join-Path $PSScriptRoot 'common.ps1')
$blender = Find-Blender
if (-not $blender) { throw 'Blender not found. Set LULA_BLENDER or run setup.ps1 -FetchBlender.' }
$build = Join-Path $Root "artworks\$Artwork\build"
$manifest = Join-Path $build 'manifest.json'
if (-not (Test-Path $manifest)) { throw "Run scripts\build.ps1 artworks\$Artwork\config.json first." }
if (-not $Variant) { $Variant = (Get-Content $manifest -Raw -Encoding UTF8 | ConvertFrom-Json).sculpture }
if (-not $Variant) { throw 'No sculpture chosen in the config; pass -Variant.' }
& $blender -b --factory-startup --python-exit-code 3 --python (Join-Path $Root 'blender\corner_preview.py') -- --build $build --variant $Variant --out (Join-Path $Root 'renders\previews') --samples $Samples
if ($LASTEXITCODE -ne 0) { throw "Blender failed with exit code $LASTEXITCODE" }
