# Architecture

```
config.json -> masks -> occupancy -> variants -> PLY, GLB, manifest.json -> Blender -> [film]
                                                       |
                                          lula export-web (verified only)
                                                       v
                                 exhibition/public/data -> website <- live: words -> TS engine
```
Items in brackets are not built yet.

| Website module | Responsibility |
|---|---|
| `exhibition/src/engine/sculpt.ts` | TypeScript port of the facet crystals; exact shadow self-check |
| `exhibition/src/engine/rasterize.ts` | Words to masks with the browser's text renderer |
| `exhibition/src/engine/aim.ts` | Light angles; affine map between wall coordinates and the world |
| `exhibition/src/engine/mirror.ts` | Reflection, mirror placement rules, motorised turn search |
| `exhibition/src/engine/mirrorPieces.ts` | Mirror plates and blockers: light budget, row planning, side choice |
| `exhibition/src/engine/morph.ts` | Hungarian matching for live morphs |
| `exhibition/src/scene/` | Room, calibrated lights, pieces, morph playback |
| `exhibition/src/scene/rayTrace.ts`, `Rays.tsx` | Parallel rays cast against the real triangles |
| `exhibition/src/scene/beamMask.ts` | Shader patch: reflected light only inside the mirror's beam |
| `exhibition/src/scene/reflectionPass.ts` | Per-frame picture of lit reflecting faces, with crack-filling closing |
| `exhibition/src/scene/materials.ts` | Matte, polished, frosted and glass, with their shadow strengths |
| `exhibition/src/sections/` | Collection, Process, Research, About; numbers come from `index.json` |
| `exhibition/src/content.ts` | Words that are not measurements, including the artist statement |
| `exhibition/src/validate/` | In-browser shadow measurement (`?validate=`) |
| `exhibition/scripts/validate-web.mjs` | Drives installed Chrome, collects scores and screenshots |
| `engine/lula/web.py` | Exports only artworks whose meshes and rendered shadows were accepted |

| Module | Responsibility |
|---|---|
| `engine/lula/typography.py` | Words to masks, shared baseline, glyph and topology checks |
| `engine/lula/frames.py` | Grid, light directions, world-to-mask matrices. **The only place with flips** |
| `engine/lula/hull.py` | Visual hull, two projection paths, feasibility report |
| `engine/lula/sparse.py` | Sparse variants, all certified against the hull |
| `engine/lula/pieces.py` | Crystal pieces: pairing, solid, voxel-blade and facet forms |
| `engine/lula/morph.py` | Piece matching between artworks |
| `engine/lula/mesh.py` | Exposed-face and smoothed meshes, PLY/GLB, triangle silhouettes |
| `engine/lula/build.py` | Variants to files; validates files read back from disk |
| `engine/lula/shadow.py` | Scores rendered shadows; refuses renders of another mesh |
| `engine/lula/metrics.py` | IoU, precision, recall; undefined values stay `None` |
| `engine/lula/synthetic.py` | Asymmetric test shapes |
| `engine/lula/pipeline.py` | Config to artifacts and manifest |
| `engine/lula/cli.py` | `python -m lula reconstruct` |
| `blender/lula_blender.py` | Shared Blender helpers |
| `blender/shadow_validation.py` | Measuring scene, separate from any artistic scene |
| `blender/corner_preview.py` | Gallery-corner look test |
| `blender/variant_preview.py` | Import check (bounds, volume, orientation) and clay previews |
| `blender/device_check.py` | Device verification, run by Blender's own Python |

`project` collapses the array along an axis. `project_world` sends every voxel centre
through the world-to-mask matrix and shares no flips or transposes with it. Every run
requires the two to agree.

The engine and Blender's bundled Python stay separate and exchange files only. There is
no backend service, cloud dependency or database. The website is static.

## Manifest, schema 0.1.0

ID, words, configuration, font name, hash and license, mask paths, grid, light
directions, wall planes, world-to-mask matrices, feasibility, metrics, software versions
and Git state. `build` adds `geometry_variants` and `mesh_projection` metrics;
`rendered_shadow` is `null` until measured. Running `reconstruct` alone rewrites the manifest
without variants, and `build` clears earlier shadow scores. Materials, cameras and a formal JSON Schema arrive later.

## Mesh files

Piece variants write one GLB node per piece, named `piece_NNN`, translated to the piece
centre, with the piece in local coordinates. The PLY holds all pieces merged, for Blender.

PLY is Z up in metres. GLB is Y up: world (x, y, z) is stored as (x, z, -y). Normals are
omitted because glTF readers must then use flat shading, which block geometry needs.
