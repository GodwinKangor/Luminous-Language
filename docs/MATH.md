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

## Sparse sculptures

**Minimum.** In row z with a columns in A and b columns in B, choosing voxels is choosing
edges of the complete bipartite graph K(a, b) so that every vertex is touched. The minimum
edge cover has **max(a, b)** edges, so the sum over z of max(a, b) is a true lower bound and
`ribbon` without thickening meets it. UPENDO / LOVE: 69,109 voxels against 21,814,413 in the
hull. A test confirms the bound by exhaustive search on small rows.

**Freedom.** If C covers everything the hull V covers and C <= S <= V, then S casts the same
two shadows as V. Projection is monotone, so S can neither lose nor gain shadow. Thickening
a cover inside the hull is therefore always safe, and the whole range between C and V is
available for composition. `certify` checks both conditions on every variant.

| Variant | Construction | Claim |
|---|---|---|
| `ribbon` | Order-preserving minimum cover, then thickened | Minimum voxels before thickening |
| `letters` | Fewest (letter of A) x (letter of B) blocks | Minimum block count, by enumeration |
| `scatter` | Seeded random pairing of cells in each band, then repaired | Heuristic, not minimal |

For UPENDO / LOVE, `letters` keeps 6 of 24 blocks. 60 choices tie; the one kept avoids
following the diagonal, which is an aesthetic choice.

## Crystal pieces

The grid is cut into bands of 16 rows. In each band, each word's ink columns are split at
letter strokes into segments at most 40 voxels wide. A piece pairs one Swahili segment
with one English segment. Pairs start from a seeded random one-to-one pairing; then the
pair covering the most uncovered (segment, row) cells is added until none remain. Every
coverable row of every segment ends up covered. The piece count is not proven minimal.

**Facets.** Inside a piece, row z has runs of Swahili ink and runs of English ink. Runs
are paired in order (or in reverse, for the other slant), and each pair gets one flat
parallelogram from corner to corner of the rectangle the two runs span. Seen along light
A it covers exactly the Swahili run; seen along light B exactly the English run; every
point of it has ink from both words in that row, so it is inside the hull. Identical
consecutive rows become one prism of 12 triangles. Each piece extends 1 voxel beyond its
segments and band (the overlap that prevents seams), still using only real ink rows.

Facets have no voxel form. They are checked only from their triangles: mesh silhouettes
and Blender renders. `certify` does not apply to them.

**Morphs.** All artworks share one room, so piece centres are comparable. Pieces are
matched by minimum total squared travel (Hungarian algorithm); extra pieces split from or
merge into their nearest partner. Pieces change shape during a morph, so playback must
blend shapes; that is left to the viewer.

## Mesh silhouettes

`silhouette` projects an exported file's triangles with the manifest matrix and samples
them at sub-pixel centres. It uses no voxel data. Block meshes must match the hull's own
score exactly or they are rejected. Smoothed meshes change the outline and must reach the
configured IoU.

## Rendered shadows

Each wall is rendered in linear light with and without the sculpture; their ratio is the
fraction of light kept. Each measuring camera agrees with the manifest matrix to within
0.0001 mask pixels. A margin of 8 mask pixels catches stray shadow outside the word.

**Seams.** A Sun of angular diameter w blurs an edge by about w x distance: 1.7 mm per metre
at 0.1 degrees. Neighbouring pixels covered by cubes at different depths blur by different
amounts, so light leaks along their shared edge. Perfect IoU hides this. `scatter_overlap0`
scored 0.9989 / 0.9984 while 2.0% / 1.8% of the letter interior leaked, up to 43% light.
Growing every fragment one voxel inside the hull (`overlap: 1`) overlaps neighbours without
changing the ideal shadow, and brings the leak to 0. Acceptance therefore also requires at
most 0.1% leaking interior pixels (over 5% light, at least 3 mask pixels from the outline),
and requires the controls to score worse. The 7-row fixture is too small to have an interior,
so its seam value is undefined and not tested.

**Limits.** Keep the light at 0.25 degrees or less. At 0.53 degrees more overlap does not
help enough, because some places have no hull left to grow into.
