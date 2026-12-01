# Decisions

| # | Decision | Reason and tradeoff |
|---|---|---|
| 1 | Repository root is the `lula/` root | Avoids a nested folder in a dedicated repository |
| 2 | Portable tools in untracked `.tools/` | No usable Python or Blender, no administrator rights. No PATH or registry changes |
| 3 | Python 3.11.9 | Last 3.11 release with Windows binaries; inputs are trusted local files |
| 4 | Blender 4.5 LTS, not 5.x | Stable bpy API through the deadline; revisit only for a concrete need |
| 5 | Hash-locked NumPy, Pillow, SciPy, pytest | SciPy only labels components and holes. Mesh libraries wait for Phase 3 |
| 6 | Archivo Black (OFL 1.1), font and license committed | Heavy strokes and large counters cast legible shadows. Pinned by SHA-256 |
| 7 | Light A travels +Y, light B travels -X | Both words read unmirrored in one visible corner |
| 8 | `cap_rows = 128`, 5 mm voxels | 64 corrupts the letter M. 128 costs 16 ms for the hull and 419 MiB peak for UHURU / FREEDOM |
| 9 | Keep overshoot, report uncoverable pixels | Clipping edits the target to look perfect; unclipped is as close or closer to the font in every case |
| 10 | Undefined metrics are `None` | An empty comparison is not a perfect score |
| 11 | Render with OptiX | Verified on this GPU. See PROJECT.md |
| 12 | No CuPy or GPU compute in the engine | The hull takes milliseconds; profiling does not justify it |

## Profiling behind decision 8 (UHURU / FREEDOM)

| cap_rows | Cells | Hull | Projections | World check | Peak memory | Topology |
|---|---|---|---|---|---|---|
| 64 | 12.2 M | 2.2 ms | 1 ms | 0.47 s | 148 MiB | changed |
| 128 | 97.0 M | 15.8 ms | 9 ms | 5.16 s | 419 MiB | preserved |
| 192 | 326.3 M | 54.6 ms | 35 ms | 17.84 s | 874 MiB | preserved |

Single runs of `experiments/profile_resolution.py`, not averages.

## Open

- Commit identity and push authorization.
- First hero artwork.
- Portable Node.js LTS and FFmpeg, needed before December 10.
