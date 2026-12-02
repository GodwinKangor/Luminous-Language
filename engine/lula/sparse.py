"""Sparse sculptures that cast exactly the same shadows as the visual hull.

If C covers every coverable target pixel and C <= S <= V (the hull), then S casts
the same two shadows as V. So any subset of the hull is a legitimate sculpture as
long as it still covers, and thickening a cover inside the hull is always safe.
Every public builder ends in `certify`, which checks this rather than assuming it.

Axes follow the world grid: A[x, z], B[y, z], volumes [x, y, z].
"""
from __future__ import annotations

from itertools import combinations

import numpy as np
from scipy import ndimage


def certify(volume: np.ndarray, hull: np.ndarray) -> np.ndarray:
    """Raise unless `volume` is inside the hull and casts identical shadows."""
    if (volume & ~hull).any():
        raise AssertionError("sculpture leaves the visual hull")
    for axis in (0, 1):
        if not np.array_equal(volume.any(axis), hull.any(axis)):
            raise AssertionError(f"sculpture loses shadow along axis {axis}")
    return volume


def lower_bound(hull: np.ndarray) -> int:
    """Fewest voxels that can cover both shadows: sum over z of max(a_z, b_z)."""
    return int(np.maximum(hull.any(1).sum(0), hull.any(0).sum(0)).sum())


def ribbon(hull: np.ndarray) -> np.ndarray:
    """Order-preserving minimum edge cover of each row. Meets `lower_bound`."""
    out = np.zeros_like(hull)
    ax, by = hull.any(1), hull.any(0)
    for z in range(hull.shape[2]):
        xs, ys = np.flatnonzero(ax[:, z]), np.flatnonzero(by[:, z])
        n = max(len(xs), len(ys))
        if n:
            k = np.arange(n)
            out[xs[k * len(xs) // n], ys[k * len(ys) // n], z] = True
    return certify(out, hull)


def thicken(volume: np.ndarray, hull: np.ndarray, radius: int) -> np.ndarray:
    """Box-dilate by `radius` voxels, clipped to the hull."""
    if radius <= 0:
        return volume.copy()
    grown = volume.view(np.uint8)
    for axis in range(3):
        grown = ndimage.maximum_filter1d(grown, 2 * radius + 1, axis=axis, mode="constant")
    return grown.astype(bool) & hull


def repair(volume: np.ndarray, hull: np.ndarray, radius: int = 0) -> tuple[np.ndarray, int]:
    """Add hull voxels until every coverable pixel is covered.

    Heuristic: in each row, uncovered columns of A and B are paired in order, and
    leftovers attach at the place with the most existing neighbours. Not minimal.
    Returns the new volume and the number of voxels added before thickening.
    """
    out, added = volume.copy(), np.zeros_like(volume)
    miss_a = hull.any(1) & ~volume.any(1)
    miss_b = hull.any(0) & ~volume.any(0)
    for z in np.flatnonzero(miss_a.any(0) | miss_b.any(0)):
        xs, ys = np.flatnonzero(miss_a[:, z]), np.flatnonzero(miss_b[:, z])
        m = min(len(xs), len(ys))
        todo = list(zip(xs[:m], ys[:m]))
        for x in xs[m:]:
            cand = np.flatnonzero(hull[x, :, z])
            todo.append((x, cand[_best(out, x, cand, z, 0)]))
        for y in ys[m:]:
            cand = np.flatnonzero(hull[:, y, z])
            todo.append((cand[_best(out, y, cand, z, 1)], y))
        for x, y in todo:
            out[x, y, z] = added[x, y, z] = True
    return out | thicken(added, hull, radius), int(added.sum())


def _best(vol, fixed, cand, z, fixed_axis):
    """Index of the candidate with the most occupied face neighbours."""
    pad = np.zeros(len(cand), int)
    n0, n1, nz = vol.shape
    for d0, d1, dz in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)):
        k = z + dz
        if not 0 <= k < nz:
            continue
        x, y = (fixed, cand) if fixed_axis == 0 else (cand, fixed)
        i = np.broadcast_to(x + d0, cand.shape)
        j = np.broadcast_to(y + d1, cand.shape)
        ok = (i >= 0) & (i < n0) & (j >= 0) & (j < n1)
        pad[ok] += vol[i[ok], j[ok], k]
    return int(np.argmax(pad))


def scatter(hull: np.ndarray, cell: int, seed: int, radius: int = 2) -> tuple[np.ndarray, dict]:
    """A cloud of cubes: each horizontal band pairs A cells with B cells at random."""
    if cell < 1:
        raise ValueError("cell must be >= 1")
    rng = np.random.default_rng(seed)
    nx, ny, nz = hull.shape
    out = np.zeros_like(hull)
    for z0 in range(0, nz, cell):
        band = hull[:, :, z0:z0 + cell]
        ca = [i for i in range(0, nx, cell) if band[i:i + cell].any()]
        cb = [j for j in range(0, ny, cell) if band[:, j:j + cell].any()]
        if not ca:
            continue
        n = max(len(ca), len(cb))
        pa = np.concatenate([rng.permutation(ca) for _ in range(-(-n // len(ca)))])[:n]
        pb = np.concatenate([rng.permutation(cb) for _ in range(-(-n // len(cb)))])[:n]
        for i, j in zip(pa, pb):
            s = np.s_[i:i + cell, j:j + cell, z0:z0 + cell]
            out[s] = hull[s]
    out, n_added = repair(out, hull, radius)
    return certify(out, hull), {"repair_voxels": n_added}


def letter_blocks(hull: np.ndarray) -> tuple[np.ndarray, dict]:
    """Keep as few letter-by-letter blocks of the hull as possible.

    The hull of two words splits into blocks (letter i of A) x (letter j of B).
    Subsets are enumerated by increasing size, so the block count is the true
    minimum. Ties are broken towards blocks that spread out instead of following
    the diagonal; that choice is aesthetic.
    """
    a, b = hull.any(1), hull.any(0)
    la, na = ndimage.label(a, np.ones((3, 3)))
    lb, nb = ndimage.label(b, np.ones((3, 3)))
    if na * nb > 30:
        raise ValueError(f"{na} x {nb} letters is too many to enumerate")
    rows_a = np.array([(la == i).any(0) for i in range(1, na + 1)])
    rows_b = np.array([(lb == j).any(0) for j in range(1, nb + 1)])
    pairs = [(i, j) for i in range(na) for j in range(nb)]
    # One bit per (letter, row) that must be covered.
    nz = hull.shape[2]
    need = 0
    for i in range(na):
        need |= _bits(rows_a[i], i * nz)
    for j in range(nb):
        need |= _bits(rows_b[j], (na + j) * nz)
    gain = [_bits(rows_a[i] & rows_b[j], i * nz) | _bits(rows_a[i] & rows_b[j], (na + j) * nz)
            for i, j in pairs]
    cx = np.array([np.nonzero(la == i)[0].mean() for i in range(1, na + 1)])
    cy = np.array([np.nonzero(lb == j)[0].mean() for j in range(1, nb + 1)])

    found = []
    for size in range(max(na, nb), na * nb + 1):
        for combo in combinations(range(len(pairs)), size):
            got = 0
            for c in combo:
                got |= gain[c]
            if got == need:
                found.append(combo)
        if found:
            break

    def score(combo):
        p = np.array([(cx[pairs[c][0]], cy[pairs[c][1]]) for c in combo])
        d = np.linalg.norm(p[:, None] - p[None], axis=2)
        nearest = d[np.triu_indices(len(p), 1)].min() if len(p) > 1 else 0.0
        corr = 0.0
        if len(p) > 2 and p.std(0).min() > 0:
            corr = abs(np.corrcoef(p.T)[0, 1])
        return round(corr, 9), -round(nearest, 9), combo

    best = min(found, key=score)
    out = np.zeros_like(hull)
    for c in best:
        i, j = pairs[c]
        out |= (la == i + 1)[:, None, :] & (lb == j + 1)[None, :, :]
    return certify(out, hull), {
        "letters_a": na, "letters_b": nb, "blocks_in_hull": na * nb,
        "blocks_kept": len(best), "minimum_is_exhaustive": True, "tied_solutions": len(found),
        "pairs_a_b": [list(pairs[c]) for c in best]}


def _bits(flags: np.ndarray, shift: int) -> int:
    return sum(1 << int(k) for k in np.flatnonzero(flags)) << shift
