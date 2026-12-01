# LuLa: Luminous Language

**One form. Two languages.** A fixed abstract sculpture casts a Swahili word under
one light and its English translation under another. The shadows come from opaque
geometry and light transport. There are no text overlays, projected textures or
swapped objects.

**Status: foundation, typography and orthogonal projection proof of concept.**
Meshes, Blender shadows, film and website do not exist yet. See
[docs/PROGRESS.md](docs/PROGRESS.md) for what has actually been run.

## Reproduce the baseline (Windows 10/11, PowerShell)

```powershell
# From the repository root. Nothing is installed outside this folder.
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 -FetchPython
powershell -ExecutionPolicy Bypass -File scripts\test.ps1
powershell -ExecutionPolicy Bypass -File scripts\reconstruct.ps1
```

If you already have Python 3.11, drop `-FetchPython`. Expected: 66 tests pass, then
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

## Commands

| Task | Command |
|---|---|
| Set up | `scripts\setup.ps1 [-FetchPython] [-FetchBlender]` |
| Test | `scripts\test.ps1 [pytest arguments]` |
| Reconstruct | `scripts\reconstruct.ps1 [config.json ...]` |
| Verify Cycles devices | `scripts\blender_preview.ps1 -DeviceCheck` |
| Blender scene preview | Phase 4; the script stops with a message |
| Web development | `scripts\web_dev.ps1`, Phase 6; the script stops with a message |
| Experiments | `.venv\Scripts\python.exe experiments\<name>.py` |

Executable paths can be set with `LULA_PYTHON` and `LULA_BLENDER`, or in an untracked
`config.local.json`: `{"python": "...", "blender": "..."}`.

## Regenerating assets

`artworks/<id>/config.json` is the source. `reconstruct` writes masks, projections,
comparison images, `occupancy.npz` and `manifest.json` to `artworks/<id>/build/`, which
is not in Git. In comparison images grey is correct, red is unwanted shadow and blue
is missing shadow.

## Layout

`engine/` reconstruction · `blender/` bpy scripts · `artworks/` configurations and the
known-good fixture · `experiments/` benchmarks · `tests/` · `scripts/` PowerShell entry
points · `docs/` · `renders/` local output. `exhibition/` (website) is added in Phase 6.

Docs: [project](docs/PROJECT.md) · [architecture](docs/ARCHITECTURE.md) ·
[mathematics](docs/MATH.md) · [decisions](docs/DECISIONS.md) · [progress](docs/PROGRESS.md)

## Credits

Typeface: Archivo Black, copyright 2017 The Archivo Black Project Authors,
[SIL Open Font License 1.1](engine/fonts/archivo_black/OFL.txt).
Visual hulls are a standard technique and no research novelty is claimed.
