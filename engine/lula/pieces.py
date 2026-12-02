"""Letter crystals: a sculpture made of separate, movable pieces.

The grid is cut into horizontal bands. In each band, the ink columns of each word
are split at the letter strokes (long strokes into chunks of at most `max_width`).
A piece pairs one Swahili segment with one English segment in one band. Pairs are
chosen until every coverable pixel is covered.

Forms:
  solid  the whole hull inside the piece's box. Inside thick strokes this is a box.
  facet  like blade, but as exact flat slabs: one slanted prism per pair of ink runs,
         no voxel staircase. Far fewer triangles; checked from its triangles only.
  blade  in every row, the minimum set of voxels that still covers the piece's part
         of both words, laid along one diagonal of the box. The result is a slanted
         plate whose edges follow the letters. `thickness` thickens it inside the hull.

Each piece then grows by `overlap` voxels inside the hull so neighbours overlap along
the light and a light of finite size cannot leak between them. `certify` checks the
union of all pieces at the end.
"""
from __future__ import annotations

from dataclasses import asdict, dataclass

import numpy as np

from . import sparse

FORMS = ("solid", "blade", "facet")


@dataclass(frozen=True)
class Piece:
    id: int
    band: int
    x: tuple[int, int]  # core box, half open, in voxels
    y: tuple[int, int]
    z: tuple[int, int]
    flip: bool = False  # blade runs from (x0, y1) to (x1, y0) instead of (x0, y0) to (x1, y1)

    def box(self, shape, grow: int = 0):
        return tuple(slice(max(0, a - grow), min(n, b + grow))
                     for (a, b), n in zip((self.x, self.y, self.z), shape))


def segments(ink: np.ndarray, max_width: int) -> list[tuple[int, int]]:
    """Runs of True, each split evenly into parts no wider than max_width."""
    edge = np.diff(np.r_[0, ink.astype(np.int8), 0])
    out = []
    for a, b in zip(np.flatnonzero(edge == 1), np.flatnonzero(edge == -1)):
        n = -(-(b - a) // max_width)
        cuts = np.linspace(a, b, n + 1).round().astype(int)
        out += list(zip(cuts[:-1].tolist(), cuts[1:].tolist()))
    return out


def _pair_band(ra, rb, rng):
    """Choose (i, j) pairs so every coverable (segment, row) is covered.

    ra, rb: rows with ink, per segment, shape (n_segments, band_height).
    Starts from a random one-to-one pairing, then greedily adds the pair that
    covers the most uncovered rows. Heuristic: the count is not proven minimal.
    """
    both = ra.any(0) & rb.any(0)                 # rows that some piece can cover
    ua, ub = ra & both, rb & both                # still uncovered
    na, nb = len(ra), len(rb)
    n = max(na, nb)
    pa = np.concatenate([rng.permutation(na) for _ in range(-(-n // na))])[:n]
    pb = np.concatenate([rng.permutation(nb) for _ in range(-(-n // nb))])[:n]
    pairs = []

    def take(i, j):
        pairs.append((int(i), int(j)))
        ua[i] &= ~rb[j]
        ub[j] &= ~ra[i]

    for i, j in zip(pa, pb):
        if (ra[i] & rb[j]).any():
            take(i, j)
    noise = rng.random((na, nb)) * 0.5           # tie-break only; gains are integers
    while ua.any() or ub.any():
        gain = ua.astype(int) @ rb.T.astype(int) + ra.astype(int) @ ub.T.astype(int)
        i, j = np.unravel_index(np.argmax(gain + noise), gain.shape)
        if gain[i, j] == 0:
            raise AssertionError("coverable rows left uncovered")
        take(i, j)
    return sorted(set(pairs))


def blade(core: np.ndarray, flip: bool) -> np.ndarray:
    """Minimum cover of each row of a box of hull, along one diagonal."""
    out = np.zeros_like(core)
    a, b = core.any(1), core.any(0)
    for z in range(core.shape[2]):
        xs, ys = np.flatnonzero(a[:, z]), np.flatnonzero(b[:, z])
        n = max(len(xs), len(ys))
        if not len(xs) or not len(ys):
            continue
        if flip:
            ys = ys[::-1]
        k = np.arange(n)
        out[xs[k * len(xs) // n], ys[k * len(ys) // n], z] = True
    return out


def crystals(hull: np.ndarray, band: int = 16, max_width: int = 40, seed: int = 0,
             overlap: int = 1, form: str = "solid", thickness: int = 0):
    """Returns (union volume, pieces, solids, info); solids[i] = (box slices, bool array)."""
    if band < 1 or max_width < 1 or overlap < 0 or thickness < 0:
        raise ValueError("band and max_width must be >= 1; overlap and thickness >= 0")
    if form not in FORMS:
        raise ValueError(f"form must be one of {FORMS}")
    rng = np.random.default_rng(seed)
    a, b = hull.any(1), hull.any(0)
    nz = hull.shape[2]
    found = []
    for k, z0 in enumerate(range(0, nz, band)):
        z1 = min(nz, z0 + band)
        sa = segments(a[:, z0:z1].any(1), max_width)
        sb = segments(b[:, z0:z1].any(1), max_width)
        if not sa or not sb:
            continue
        ra = np.array([a[x0:x1, z0:z1].any(0) for x0, x1 in sa])
        rb = np.array([b[y0:y1, z0:z1].any(0) for y0, y1 in sb])
        for i, j in _pair_band(ra, rb, rng):
            found.append((k, sa[i], sb[j], (z0, z1), bool(rng.random() < 0.5)))

    info = {"pieces": len(found), "band": band, "max_width": max_width, "seed": seed,
            "overlap": overlap, "form": form, "thickness": thickness}
    if form == "facet":  # exact flat geometry, no voxels: validated from its triangles
        plist = [Piece(i, k, x, y, z, flip) for i, (k, x, y, z, flip) in enumerate(found)]
        return None, plist, None, info
    volume = np.zeros_like(hull)
    pieces, solids = [], []
    grow = overlap + (thickness if form == "blade" else 0)
    for k, x, y, z, flip in found:
        p = Piece(len(pieces), k, x, y, z, flip)
        big = p.box(hull.shape, grow)
        if form == "solid":
            solid = hull[big].copy()
        else:
            core = p.box(hull.shape)
            seed_v = np.zeros(tuple(s.stop - s.start for s in big), bool)
            inner = tuple(slice(c.start - g.start, c.stop - g.start) for c, g in zip(core, big))
            seed_v[inner] = blade(hull[core], flip)
            solid = sparse.thicken(seed_v, hull[big], grow)
        if solid.any():
            volume[big] |= solid
            pieces.append(p)
            solids.append((big, solid))
    sparse.certify(volume, hull)
    return volume, pieces, solids, {**info, "pieces": len(pieces)}


def describe(p: Piece, grid, box) -> dict:
    lo = np.asarray(grid.origin) + np.array([s.start for s in box]) * grid.spacing
    hi = np.asarray(grid.origin) + np.array([s.stop for s in box]) * grid.spacing
    return {**asdict(p), "centre_m": ((lo + hi) / 2).tolist(), "box_min_m": lo.tolist(),
            "box_max_m": hi.tolist()}


# --- facets: flat slanted slabs instead of voxel staircases -------------------------

def runs(ink: np.ndarray) -> list[tuple[int, int]]:
    edge = np.diff(np.r_[0, ink.astype(np.int8), 0])
    return list(zip(np.flatnonzero(edge == 1).tolist(), np.flatnonzero(edge == -1).tolist()))


def facet_rows(hull_a: np.ndarray, hull_b: np.ndarray, p: Piece, grow: int, tau: float):
    """Flat slabs for one piece, row by row, merged into prisms.

    hull_a[x, z] and hull_b[y, z] are the hull's two shadows. In row z, each run of
    A ink in the piece's columns is paired, in order, with a run of B ink. Run pair
    (xa0, xa1) x (yb0, yb1) gets one parallelogram from corner to corner, `tau`
    voxels wide along x. Seen along y it spans exactly [xa0, xa1], seen along x
    exactly [yb0, yb1], and every point of it has A ink and B ink in this row, so it
    lies inside the hull. Identical consecutive rows become one prism.
    Returns [(z0, z1, ((x, y) * 4))] in voxel coordinates.
    """
    nx, ny, nz = len(hull_a), len(hull_b), hull_a.shape[1]
    x0, x1 = max(0, p.x[0] - grow), min(nx, p.x[1] + grow)
    y0, y1 = max(0, p.y[0] - grow), min(ny, p.y[1] + grow)
    rows = []
    for z in range(max(0, p.z[0] - grow), min(nz, p.z[1] + grow)):
        ra = [(a + x0, b + x0) for a, b in runs(hull_a[x0:x1, z])]
        rb = [(a + y0, b + y0) for a, b in runs(hull_b[y0:y1, z])]
        quads = []
        if ra and rb:
            n = max(len(ra), len(rb))
            if p.flip:
                rb = rb[::-1]
            for k in range(n):
                (xa0, xa1), (yb0, yb1) = ra[k * len(ra) // n], rb[k * len(rb) // n]
                t = min(tau, xa1 - xa0)
                lo, hi = (yb1, yb0) if p.flip else (yb0, yb1)
                quads.append(((xa0, lo), (xa0 + t, lo), (xa1, hi), (xa1 - t, hi)))
        if rows and rows[-1][1] == z and rows[-1][2] == quads:
            rows[-1] = (rows[-1][0], z + 1, quads)
        else:
            rows.append((z, z + 1, quads))
    return [(z0, z1, q) for z0, z1, qs in rows for q in qs]


def prism_mesh(prisms, grid):
    """Closed, outward triangle mesh of (z0, z1, quad) prisms, in world metres."""
    import trimesh
    verts, faces = [], []
    for z0, z1, quad in prisms:
        q = np.asarray(quad, float)
        x, y = q[:, 0], q[:, 1]
        if 0.5 * (x @ np.roll(y, -1) - y @ np.roll(x, -1)) < 0:
            q = q[::-1]
        b = len(verts)
        for z in (z0, z1):
            for u, v in q:
                verts.append((u, v, z))
        faces += [(b + 0, b + 2, b + 1), (b + 0, b + 3, b + 2),   # bottom, facing down
                  (b + 4, b + 5, b + 6), (b + 4, b + 6, b + 7)]   # top, facing up
        for i in range(4):
            j = (i + 1) % 4
            faces += [(b + i, b + j, b + 4 + j), (b + i, b + 4 + j, b + 4 + i)]
    if not faces:
        raise ValueError("piece has no geometry")
    v = np.asarray(grid.origin) + np.asarray(verts, float) * grid.spacing
    return trimesh.Trimesh(v, np.asarray(faces), process=False)
