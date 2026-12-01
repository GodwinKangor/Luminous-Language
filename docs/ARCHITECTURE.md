# Architecture

```
config.json -> masks -> occupancy -> manifest.json -> [mesh] -> [Blender] -> [film]
                                                             -> [website]
```
Items in brackets are not built yet.

| Module | Responsibility |
|---|---|
| `engine/lula/typography.py` | Words to masks, shared baseline, glyph and topology checks |
| `engine/lula/frames.py` | Grid, light directions, world-to-mask matrices. **The only place with flips** |
| `engine/lula/hull.py` | Visual hull, two projection paths, feasibility report |
| `engine/lula/metrics.py` | IoU, precision, recall; undefined values stay `None` |
| `engine/lula/synthetic.py` | Asymmetric test shapes |
| `engine/lula/pipeline.py` | Config to artifacts and manifest |
| `engine/lula/cli.py` | `python -m lula reconstruct` |
| `blender/device_check.py` | Device verification, run by Blender's own Python |

`project` collapses the array along an axis. `project_world` sends every voxel centre
through the world-to-mask matrix and shares no flips or transposes with it. Every run
requires the two to agree.

The engine and Blender's bundled Python stay separate and exchange files only. There is
no backend service, cloud dependency or database.

## Manifest, schema 0.1.0

ID, words, configuration, font name, hash and license, mask paths, grid, light
directions, wall planes, world-to-mask matrices, feasibility, metrics, software versions
and Git state. `mesh_projection` and `rendered_shadow` metrics are `null` until measured.
Geometry variants, GLB paths, materials, cameras and a formal JSON Schema arrive with the
phases that produce them.
