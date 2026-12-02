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
| 13 | UPENDO / LOVE is the hero artwork | Chosen by the artist; fully coverable |
| 14 | The artist makes all commits and pushes | Requested December 1 |
| 15 | Merged rectangles instead of raw voxel faces | Exact silhouette and volume; 38k triangles for a 22M-voxel hull. Leaves T-junctions, so the surface is geometrically closed but not edge-manifold; watch for hairline cracks in rendering |
| 16 | Own triangle silhouette code for validation | Standard fill routines approximate edges; intervals at sample points are exact |
| 17 | Trimesh for files, scikit-image and fast-simplification for the smooth style | Not needed for the exact block meshes |
| 18 | `scatter` is the sculpture | Chosen by the artist: abstract, and the words come as a surprise |
| 19 | One voxel of overlap | Removes all measured light seams for about 9% more triangles |
| 20 | Suns at 0.1 degrees | Sharp, with no seams; 0.25 degrees is the softest setting without leaks |
| 21 | Light A warm, light B cool in previews | Provisional art direction; measurements use white light |
| 22 | Main view shows both words at once | Chosen by the artist |
| 23 | Crystal pieces replace `scatter` | Artist wants non-cubic pieces that can move for other words |
| 24 | Facet form | Flat exact slabs: 12x fewer triangles than voxel blades at 128 rows |
| 25 | One shared room, walls at y = 3 m and x = -3 m | Pieces can morph between artworks without walls moving |
| 26 | Curated set plus a live playground | Chosen by the artist. Playground results are not Blender-verified; the page must say so |
| 27 | Morph between pairs | Chosen by the artist; plan is data, playback is the viewer's |
| 28 | Node.js 26.14.0 LTS, portable in `.tools/` | Same approach as Python and Blender; SHA-256 checked |
| 29 | Vite, React 19, React Three Fiber, drei, Three.js r187; npm scripts disabled | Static site; `ignore-scripts` limits install-time code |
| 30 | Curated pieces come from the Python build, live pieces from the TS port | Curated ones are Blender-verified; the port is checked against the Python validator |
| 31 | Shadow maps 8192 x 2048, PCF | Covers the room width at about 0.8 mm per texel; measured exact in Chrome |
| 32 | Morph: outgoing shape shrinks while the incoming one grows on the same path | Shapes differ between pairs; this lands every piece exactly |

## Profiling behind decision 8 (UHURU / FREEDOM)

| cap_rows | Cells | Hull | Projections | World check | Peak memory | Topology |
|---|---|---|---|---|---|---|
| 64 | 12.2 M | 2.2 ms | 1 ms | 0.47 s | 148 MiB | changed |
| 128 | 97.0 M | 15.8 ms | 9 ms | 5.16 s | 419 MiB | preserved |
| 192 | 326.3 M | 54.6 ms | 35 ms | 17.84 s | 874 MiB | preserved |

Single runs of `experiments/profile_resolution.py`, not averages.

## Open

- Gallery materials, light colours and camera language.
- Morph playback: how pieces blend shape while they travel.
- Portable Node.js LTS and FFmpeg, needed before December 10.
