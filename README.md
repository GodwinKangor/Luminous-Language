# LuLa: Luminous Language

**One form. Two languages.** A fixed abstract sculpture casts a Swahili word under
one light and its English translation under another. The shadows come from opaque
geometry and light transport. There are no text overlays, projected textures or
swapped objects.

**Status: three bilingual sculptures made of movable crystal pieces, with real, measured
Cycles shadows, and a gallery website with real-time shadows, movable coloured flashlights
(two; one with a mirror; or one with mirror pieces, which writes one word in shadow and the
other in light) that make the pieces rebuild, four materials, traced light rays, morphs and a live playground.** The film does not exist yet. See
[docs/PROGRESS.md](docs/PROGRESS.md) for what has actually been run.

## Reproduce the baseline (Windows 10/11, PowerShell)

```powershell
# From the repository root. Nothing is installed outside this folder.
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 -FetchPython -FetchNode
powershell -ExecutionPolicy Bypass -File scripts\test.ps1
powershell -ExecutionPolicy Bypass -File scripts\reconstruct.ps1
powershell -ExecutionPolicy Bypass -File scripts\build.ps1 artworks\upendo_love\config.json
powershell -ExecutionPolicy Bypass -File scripts\validate_shadow.ps1 upendo_love
powershell -ExecutionPolicy Bypass -File scripts\web_validate.ps1 -Screens
powershell -ExecutionPolicy Bypass -File scripts\web_dev.ps1
```

The website steps need the three crystal artworks built, validated and morph-planned first
(see PROGRESS.md for the exact commands).

If you already have Python 3.11, drop `-FetchPython`. Expected: 178 Python tests and 47 TypeScript tests pass, then
the report below. `fixture_incompatible` is meant to fail to cover its target.

| Artwork | Grid (x, y, z) | Swahili IoU | English IoU | Uncoverable pixels |
|---|---|---|---|---|
| UHURU / FREEDOM | 741 x 992 x 132 | 1.0000 | 0.9992 | 65 of 83,972 (English) |
| TUMAINI / HOPE | 894 x 560 x 132 | 1.0000 | 0.9986 | 65 of 45,199 (English) |
| UPENDO / LOVE | 860 x 540 x 132 | 1.0000 | 1.0000 | 0 |
| fixture_asymmetric | 5 x 9 x 7 | 1.0000 | 1.0000 | 0 |
| fixture_incompatible | 5 x 5 x 7 | 0.5714 | 1.0000 | 6 of 14 |

These compare voxel projections with target masks. They are **not** rendered-shadow
scores: near-perfect values here follow from the construction
([docs/MATH.md](docs/MATH.md)) and say little about the final image.

### Crystal sculptures (current)

All three artworks share one room: wall A at y = 3 m, wall B at x = -3 m. Each sculpture
is a set of separate pieces, one GLB node each, so the website can move them. The
`crystals` form is made of flat slanted slabs (facets), not cubes.

| Artwork | Pieces | Triangles | GLB | Mesh IoU A / B | Rendered IoU A / B | Seams |
|---|---|---|---|---|---|---|
| UPENDO / LOVE | 187 | 15,264 | 0.25 MB | 1.0000 / 1.0000 | 0.9989 / 0.9988 | none |
| TUMAINI / HOPE | 198 | 13,428 | 0.24 MB | 1.0000 / 0.9986 | 0.9991 / 0.9978 | none |
| UHURU / FREEDOM | 225 | 16,332 | 0.26 MB | 1.0000 / 0.9992 | 0.9991 / 0.9984 | none |

HOPE and FREEDOM cannot reach 1.0: their O rises above every Swahili letter (MATH.md).
Rendered IoU is at a 0.1 degree sun; all wrong-sculpture controls were rejected.

Same pieces in other forms, for comparison (UPENDO / LOVE): voxel blades 177,614 triangles
(3.61 MB); solid boxes 11,436 triangles (0.32 MB) but they read as cubes.

Morph plans (`morph_to_<id>.json`): UPENDO/LOVE to TUMAINI/HOPE moves 187 pieces and splits
11; TUMAINI/HOPE to UHURU/FREEDOM moves 198 and splits 27; UHURU/FREEDOM to UPENDO/LOVE
moves 187 and merges 38.

### Website shadows

Three.js shadow maps in Chrome (ANGLE / Direct3D 11 on the RTX 3080 Ti), measured the same
way as in Blender: linear light, with and without the sculpture, 2 render pixels per mask pixel.

| Sculpture | Swahili IoU | English IoU | Seams | Controls |
|---|---|---|---|---|
| UPENDO / LOVE | 1.0000 | 1.0000 | none | rejected |
| TUMAINI / HOPE | 1.0000 | 0.9986 | none | rejected |
| UHURU / FREEDOM | 1.0000 | 0.9992 | none | rejected |
| MAJI / WATER, built live in the browser | 0.9985 | 1.0000 | none | rejected |
| UPENDO / LOVE, lights turned 25° / -20°, rebuilt in the browser | 1.0000 | 1.0000 | none | rejected |
| UHURU / FREEDOM, lights turned -35° / 35°, rebuilt in the browser | 0.9944 | 0.9953 | none | rejected |
| MAJI / WATER, lights turned -30° / 30°, built live | 0.9985 | 1.0000 | none | rejected |
| One light + mirror: UPENDO / LOVE straight; at 20° | 1.0000 | 1.0000 | none | rejected |
| One light + mirror: UHURU / FREEDOM (mirror turned itself 1°) | 1.0000 | 0.9992 | none | rejected |
| One light + mirror: TUMAINI / HOPE at -15°; MAJI / WATER at 10° | 1.0000 / 0.9985 | 0.9986 / 1.0000 | none | rejected |
| Mirror pieces, UPENDO in shadow, LOVE in light (straight; at 20°) | 1.0000; 1.0000 | 1.0000; 0.9999 | ≤ 0.01% | rejected |
| Mirror pieces, FREEDOM in shadow, UHURU in light | 0.9977 | 0.9992 | none | rejected |
| Mirror pieces, TUMAINI / HOPE at -25°; MAJI / WATER live | 1.0000; 0.9985 | 0.9985; 1.0000 | ≤ 0.03% | rejected |

Browser shadows score higher than Cycles because a shadow map has no sun disc, so edges are
hard. MAJI loses 60 pixels that its letters' overshoot cannot cast; the page says so.

### Earlier UPENDO / LOVE sculptures

From the December 1 runs before the shared room. Not rebuilt since; `build --only` keeps only
the variants it is given in the manifest.

Scores come from the triangles of the exported GLB files, rasterised at 4x.

| Variant | Voxels | Of hull | Parts | Triangles | GLB | UPENDO IoU | LOVE IoU |
|---|---|---|---|---|---|---|---|
| `hull` | 21,814,413 | 100% | 24 | 38,332 | 0.80 MB | 1.0000 | 1.0000 |
| `letters` | 5,842,056 | 26.78% | 6 | 11,392 | 0.24 MB | 1.0000 | 1.0000 |
| `letters_smooth` | 5,842,056 | 26.78% | 6 | 60,000 | 1.08 MB | 0.9965 | 0.9953 |
| `ribbon` | 1,550,005 | 7.11% | 62 | 254,030 | 5.07 MB | 1.0000 | 1.0000 |
| **`scatter`** (chosen) | 1,246,248 | 5.71% | 340 | 24,042 | 0.49 MB | 1.0000 | 1.0000 |
| `scatter_overlap0` | 875,831 | 4.01% | 424 | 22,034 | 0.45 MB | 1.0000 | 1.0000 |
| `scatter_overlap2` | 1,688,730 | 7.74% | 337 | 25,436 | 0.52 MB | 1.0000 | 1.0000 |
| `scatter_fine` | 528,779 | 2.42% | 1,358 | 30,930 | 0.63 MB | 1.0000 | 1.0000 |

For `letters_smooth`, voxels and parts describe the volume before smoothing.

### Rendered shadows of `scatter` (earlier)

Cycles, OptiX, 128 samples, linear light, with and without the sculpture, 4 render pixels
per mask pixel, shadow = under half of the unshadowed light.

| Case | UPENDO IoU | LOVE IoU | Interior leaking (worst wall) |
|---|---|---|---|
| **Main: 0.1 degree sun** | **0.9989** | **0.9983** | 0% |
| 0 degree sun | 1.0000 | 1.0000 | 0% |
| 0.25 degree sun | 0.9965 | 0.9949 | 0% |
| 0.53 degree sun (about the real Sun) | 0.9946 | 0.9913 | 0.52% |
| 1 degree sun | 0.9900 | 0.9844 | 9.24% |
| Main with 4 light bounces | 0.9989 | 0.9984 | 0% |
| Control: sculpture mirrored | 0.5251 | 0.4099 | |
| Control: moved half a voxel (2.5 mm) | 0.9832 | 0.9834 | |
| Control: sculpture removed | 0.0000 | 0.0000 | |

Only `scatter`, `scatter_overlap0`, `scatter_overlap2` and the fixture's `ribbon` have been
rendered. The bright interior leaks of `scatter_overlap0` make it a kept failure case.

## Commands

| Task | Command |
|---|---|
| Set up | `scripts\setup.ps1 [-FetchPython] [-FetchBlender]` |
| Test | `scripts\test.ps1 [pytest arguments]` |
| Reconstruct | `scripts\reconstruct.ps1 [config.json ...]` |
| Build and validate sculptures | `scripts\build.ps1 <config.json> [--only names]` |
| Check Blender import, clay previews | `scripts\variant_preview.ps1 <artwork id>` |
| Verify Cycles devices | `scripts\blender_preview.ps1 -DeviceCheck` |
| Plan a morph | `.venv\Scripts\python.exe -m lula morph <build dir> <build dir>` |
| Measure real shadows | `scripts\validate_shadow.ps1 <artwork id> [-Variant name] [-Cases main,sun_0.25]` |
| Gallery-corner stills and .blend | `scripts\corner_preview.ps1 <artwork id>` |
| Website development server | `scripts\web_dev.ps1` |
| Website tests, real-shadow check in Chrome, screenshots | `scripts\web_validate.ps1 [-Screens]` |
| Copy verified artworks to the website | `.venv\Scripts\python.exe -m lula export-web <build dirs>` |
| Experiments | `.venv\Scripts\python.exe experiments\<name>.py` |

Executable paths can be set with `LULA_PYTHON` and `LULA_BLENDER`, or in an untracked
`config.local.json`: `{"python": "...", "blender": "..."}`.

## Deploying the website

The site is static and deploys to GitHub Pages through `.github/workflows/pages.yml` on every
push to `main` that changes `exhibition/`. The workflow runs the website's tests, builds it and
publishes `exhibition/dist`. It does not run Blender: the verified data in
`exhibition/public/data` is produced locally and committed.

1. After changing artworks: build, validate shadows, plan morphs, then run `lula export-web`
   on the three build folders (`scripts\web_validate.ps1` does this and then checks real
   shadows in Chrome).
2. Commit `exhibition/public/data` with the code and push.
3. Once only: repository Settings → Pages → Build and deployment → Source: **GitHub Actions**.

The site is served at `https://<owner>.github.io/<repository>/`. All paths are relative, so any
sub-path works.

## Regenerating assets

`artworks/<id>/config.json` is the source. `reconstruct` writes masks, projections,
comparison images, `occupancy.npz` and `manifest.json` to `artworks/<id>/build/`, which
is not in Git. `build` adds PLY (Z up) and GLB (Y up) meshes in `build/variants/`. In comparison images grey is correct, red is unwanted shadow and blue
is missing shadow.

## Layout

`engine/` reconstruction · `exhibition/` website (Vite, React, React Three Fiber) · `blender/` bpy scripts · `artworks/` configurations and the
known-good fixture · `experiments/` benchmarks · `tests/` · `scripts/` PowerShell entry
points · `docs/` · `renders/` local output.

Docs: [project](docs/PROJECT.md) · [architecture](docs/ARCHITECTURE.md) ·
[mathematics](docs/MATH.md) · [decisions](docs/DECISIONS.md) · [progress](docs/PROGRESS.md)

## Credits

Typeface: Archivo Black, copyright 2017 The Archivo Black Project Authors,
[SIL Open Font License 1.1](engine/fonts/archivo_black/OFL.txt).
Visual hulls are a standard technique and no research novelty is claimed.
