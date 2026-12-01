# Mathematics and conventions

## World and walls

The world is right-handed, Z up, in metres. The grid has shape (nx, ny, nz), spacing
*s*, and is centred on x = y = 0. The centre of voxel (i, j, k) is
`origin + (i + 0.5, j + 0.5, k + 0.5) s`.

Light direction **d** is the direction light travels. A viewer reads the wall from the
light side, looking along **d**, so the viewer's right is

    u = d x z

| | Light A (Swahili) | Light B (English) |
|---|---|---|
| Travels | +Y | -X |
| Viewer's right **u** | +X | +Y |
| Wall | beyond maximum y, normal -Y | beyond minimum x, normal +X |

Neither word needs mirroring, and the two walls form one corner that a single camera at
(+x, -y) can see. The engine accepts all four light-side combinations.

## Masks

`mask[row, col]` is True where light must be blocked. Row 0 is the top and column 0 is
the viewer's left. Integer coordinates are pixel centres. World to mask:

    row = (H - 0.5) - (z - z_min) / s
    col = (p . u - u_min) / s - 0.5

Each manifest stores this as a 2x4 matrix. Blender and the website must consume it
rather than re-deriving orientation.

## Typography

Both words share one font size and baseline. The size makes the capital H exactly
`cap_rows` voxels tall. Glyphs are drawn at 8x, box-averaged and thresholded at 50%
coverage. Archivo Black has no `kern` table and the installed Pillow has no Raqm, so its
GPOS kerning is **not applied**; spacing is glyph advance widths only.

Round letters overshoot: O rises above H, and O and U dip below the baseline. The rows
this adds are kept by default.

## Maximal visual hull

    V[x, y, z] = A[x, z] AND B[y, z]

V is the largest occupancy whose projections stay inside both targets: any voxel outside
V would project to an unlit-target pixel in A or B.

**Coverage.** Projecting V along y gives `A[x, z] AND (some y has B[y, z])`. So:

1. Projections never exceed the targets, and precision is 1 whenever it is defined.
2. A pixel of A is missing exactly when its whole row is empty in B, and the reverse.
3. Both shadows are complete if and only if A and B occupy the same set of rows.

No other geometry can cover a missing pixel without spilling shadow on the other wall,
because any material at that height casts something there.

**Consequence.** Voxel-grid IoU near 1 is a theorem here, not evidence of visual success.
The informative measurements are the mesh silhouette and the rendered shadow.

## Observed limits

- **Overshoot.** In UHURU / FREEDOM and TUMAINI / HOPE only the O reaches the top two
  rows at `cap_rows = 128`, so 65 English pixels cannot be covered. Clipping overshoot
  makes those pairs feasible, but every clipped mask is no closer, and usually farther,
  from the font than the unclipped result:

  | Pair | Wall | keep, IoU to font | clip, IoU to font |
  |---|---|---|---|
  | UHURU / FREEDOM | A | 1.0000 | 0.9965 |
  | | B | 0.9992 | 0.9985 |
  | TUMAINI / HOPE | A | 1.0000 | 0.9990 |
  | | B | 0.9986 | 0.9971 |
  | UPENDO / LOVE | A | 1.0000 | 0.9971 |
  | | B | 1.0000 | 0.9967 |

- **Aliasing.** The thin slits in M close into a spurious hole at `cap_rows = 64`. The
  engine compares each mask's parts and holes with the 8x raster and reports changes.

## Planned: sparse variant (Phase 2)

In row z with a columns in A and b columns in B, choosing voxels is choosing edges of the
complete bipartite graph K(a, b) so that every vertex is covered. The minimum edge cover
has **max(a, b)** edges, so this count is provably optimal per row for a feasible row. Which minimum
cover is chosen is free, and that freedom is where the sculpture can be composed.
Adjacency, thickness and negative-space objectives are heuristics with no optimality
claim.
