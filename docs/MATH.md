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

## Aimed lights (website)

The lights may swing by up to 35 degrees each, but stay level. A point (x, y) casts its
shadow on wall A (y = wA) at sA = x + (wA - y) tan a, and on wall B (x = wB) at
sB = y + (wB - x) kB with kB = -tan b. Both are affine in (x, y) with determinant
1 + tan a tan b > 0 for the allowed angles, and the height is unchanged. So the sculpture
is built exactly as before in (sA, sB, z) coordinates and mapped into the world: slabs stay
flat parallelograms and every shadow stays exact. The lattice is placed so the sculpture's
centre stays put; the words slide along their walls as the lights swing. If the result
would come within 0.3 m of a wall, the spacing is reduced until it fits.

Not offered, because rows would stop being shared and no exact sculpture would exist in
general: raising or lowering a light, and lights that spread from a point.

Checks: a TypeScript test casts a ray back from every third wall pixel, along the aimed
light, into the real triangles, at four angle pairs including both extremes; zero
mismatches in each. In Chrome, measured shadows at 25/-20 and -35/35 degrees pass (lowest
IoU 0.9944, at -35/35, where the sculpture is scaled down and the shadow map has fewer
texels per voxel).

## One light and a mirror (website)

One source cannot cast two different words by itself, but one source and a flat mirror can.
The source's parallel beam (direction A) passes the sculpture and casts the Swahili word. A
mirror beside the sculpture reflects part of the same beam as a parallel beam in direction
B = A - 2 (A . n) n through the same pieces, casting the English word. A flat mirror keeps
parallel light parallel, so the exact construction above applies unchanged.

With the mirror turned tau degrees from its home position, the angles are linked:
b = -a - 2 tau. Swinging the source moves both words; turning the mirror moves only the
English one, by twice the turn.

The mirror is placed automatically on the reflected beam's axis, upstream of the sculpture,
wide enough that its beam covers the sculpture with 0.25 m to spare, and only where:

- it keeps 0.3 m clear of the sculpture and of the walls;
- the sculpture and the mirror do not overlap as seen along the source beam, so neither
  shades the other and the mirror's own shadow on wall A misses the Swahili word.

Not every combination fits in a corner room; at some angles the reflected beam's upstream
side runs into wall A. The mount is motorised: it keeps the visitor's turn when the mirror
fits and otherwise turns by the fewest whole degrees that make it fit (UHURU / FREEDOM
needs 1 degree even with the source straight on). Tests check that the returned turn fits
and that no smaller change does.

Rendering: a real-time directional light lights all of space, but reflected light exists
only downstream of the mirror, inside the mirror's outline. Wall and floor shaders trace
each point back along B and keep light B only if that line passes through the mirror. The
mirror blocks the source beam behind it (its shadow is visible on wall A) and is kept out of
light B's own shadow pass. The direct source beam is not limited in width; at negative
source angles it also lights wall B, which lowers the English word's contrast, as it would in
a real room.

## One light, mirror pieces (website)

Instead of one large mirror, the pieces are mirrors. The single source shines towards the
shadow wall; every piece blocks it, casting the shadow word. Some pieces are flat mirror
plates: each catches its slice of the beam and reflects it onto the other wall, which the
source does not light. The reflections spell the other word **in light**. The remaining
blocking is done by matte black pieces that reflect nothing.

In lattice coordinates (s along the shadow wall, l along the light wall) source rays keep s
and reflected rays keep l. A plate that is the anti-diagonal of the rectangle s in [s0, s1],
l in [l0, l1] sends light from s0 to l1 and from s1 to l0. A flat mirror keeps a beam's
width, so (l1 - l0) cos(aL) = (s1 - s0) cos(aS); the reflection is made to meet its wall
square on (aL = 0), so dl = ds cos(aS).

**Budget.** In every row, the light word's ink cannot exceed cos(aS) times the shadow word's
ink: a mirror cannot make a beam narrower. Measured per row on the masks:

| Pair | English in light: cells left dark | Swahili in light: cells left dark |
|---|---|---|
| UPENDO / LOVE | 1 | 28,860 |
| TUMAINI / HOPE | 65 | 24,339 |
| UHURU / FREEDOM | 26,651 | 134 |
| MAJI / WATER | 19,121 | 62 |

So the engine makes the word with less ink per row the word of light, and the page says
which. (Lighting a panel around the letters instead, keeping both words as shadows, was also
measured and leaves 4-7% of the panel dark even in the better direction; it was not built.)

**Exactness.** In a row, mirror plates take disjoint s ranges (none shades another) and
disjoint l ranges (no reflection crosses another plate); blockers take the leftover s ranges
and sit in gaps between the row's reflected beams (they cannot shade a mirror or cut a
reflection). Blockers are spread over many depths with a seeded choice per band: the first
version put them all in one slab, where together they spelled the shadow word in mid-air.
Tests trace rays against the triangles: from every third pixel of the shadow wall back along
the source, and from every third pixel of the light wall back along the reflection, which
must first meet a mirror's reflecting face that the source lights. Zero mismatches except the
cells the budget says cannot be lit, which the tests also compute independently.

**Rendering the reflections.** Every frame an orthographic pass looks back from behind the
light wall along the reflected direction at the pieces only, showing reflecting faces lit by
the source (with its real shadow map) and everything else black; wall shaders read their own
point from that picture. Plates that meet edge to edge can leave single unlit texels where
their triangles meet; a 3 x 3 morphological closing fills cracks narrower than two texels
(about 2.4 mm) without moving real edges. Before the closing 1.9% of lit pixels were up to
20% dim; after it, at most 0.04%.

## Materials (website)

Real-time shadow maps block light completely or not at all, so see-through materials
weaken the shadow by a fixed factor (frosted 0.55, glass 0.2). Caustics are not simulated.
Only the opaque matte sculpture at straight lights is the Blender-verified configuration.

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
