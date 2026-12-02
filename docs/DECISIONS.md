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
| 33 | Rays traced against the real triangles, drawn parallel | Shows the method honestly; Sun light has no cone |
| 34 | Page sections use only exported pipeline images and measured numbers | No illustrations standing in for results |
| 35 | Artist statement left empty until the artist writes it | It must be the artist's own words; the page shows nothing until then |
| 36 | No film section until a film exists | An empty placeholder would mislead reviewers |
| 37 | PowerShell scripts force an upper-case drive letter | Vitest loaded its runner twice from `c:\` vs `C:\` paths and every suite failed |
| 38 | Flashlights are large parallel beams that swing level, up to ±35° | Keeps every sculpture exact; point lights or raised lights would not |
| 39 | Pieces rebuild 0.4 s after a light is let go | The visitor sees the words break while moving, then the pieces repair them |
| 40 | Words slide along the walls with the light; the sculpture stays centred | It is how real shadows behave, and keeps the sculpture in the room |
| 41 | See-through materials weaken the shadow by a fixed factor | Shadow maps cannot let partial light through; stated on the page |
| 42 | Only matte at straight lights is labelled as verified | Everything else is built or shaded in the browser and says so |
| 43 | One-light mode uses a flat mirror | The only way one source casts two different words while keeping one sculpture for both |
| 44 | Fixed mirror links the beams (b = -a - 2 tau) | Swinging the one source moves both words, which is the point of one source |
| 45 | Motorised mount turns the mirror only when it must | Some angles leave no room in a corner; the page says when it turned |
| 46 | Reflected beam limited in the wall shader | A directional light would otherwise light the whole wall; reflected light cannot |
| 47 | Mirror pieces write one word in light | The only way for pieces to cast a second word from one source; a beam cannot be narrowed, so the word with less ink becomes light |
| 48 | Reflected light is computed from the geometry each frame | Painting the target word would fake the result |
| 49 | Morphological closing on the reflection picture | Fills rendering cracks between abutting plates; ray tests prove there are no physical gaps |
| 50 | Blockers scattered between reflected beams | In one slab they spelled the shadow word in mid-air |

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
- Artist statement and name for the About section (`exhibition/src/content.ts`).
- Portable Node.js LTS and FFmpeg, needed before December 10.
