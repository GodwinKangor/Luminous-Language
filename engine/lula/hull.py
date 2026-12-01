"""Maximal visual hull of two perpendicular orthographic silhouettes."""
from __future__ import annotations

import numpy as np

from .frames import Frame, Grid

MAX_VOXELS = 512_000_000  # one byte each; refuse explicitly rather than swap


def as_mask(mask) -> np.ndarray:
    m = np.asarray(mask)
    if m.ndim != 2 or 0 in m.shape:
        raise ValueError(f"mask must be a non-empty 2D array, got shape {m.shape}")
    if m.dtype != bool and not np.isin(np.unique(m), (0, 1)).all():
        raise ValueError("mask must be boolean or contain only 0 and 1")
    return m.astype(bool)


def make_frames(mask_a, mask_b, spacing=1.0, z_min=0.0, dir_a="+Y", dir_b="-X"):
    """Build the shared grid. Light A travels along Y, light B along X."""
    a, b = as_mask(mask_a), as_mask(mask_b)
    if a.shape[0] != b.shape[0]:
        raise ValueError(f"masks must share vertical size: {a.shape[0]} != {b.shape[0]}")
    grid = Grid.centered((a.shape[1], b.shape[1], a.shape[0]), spacing, z_min)
    fa, fb = Frame(dir_a, grid), Frame(dir_b, grid)
    if fa.u_axis != 0 or fb.u_axis != 1:
        raise ValueError("light A must travel along Y and light B along X")
    return grid, fa, fb


def build_hull(mask_a, mask_b, fa: Frame, fb: Frame) -> np.ndarray:
    """V[x, y, z] = A[x, z] AND B[y, z]."""
    n = int(np.prod(fa.grid.shape))
    if n > MAX_VOXELS:
        raise MemoryError(f"{n:,} voxels exceeds the {MAX_VOXELS:,} limit; lower the resolution")
    a, b = fa.mask_to_axes(as_mask(mask_a)), fb.mask_to_axes(as_mask(mask_b))
    return a[:, None, :] & b[None, :, :]


def project(volume: np.ndarray, frame: Frame) -> np.ndarray:
    """Array projection: logical OR along the light axis."""
    if volume.shape != frame.grid.shape:
        raise ValueError(f"volume shape {volume.shape} != grid {frame.grid.shape}")
    return frame.axes_to_mask(volume.any(axis=1 - frame.u_axis))


def project_world(volume: np.ndarray, frame: Frame) -> np.ndarray:
    """Second check: send each voxel centre through the world->mask matrix.

    Shares no flips or transposes with build_hull/project, so a mirroring or
    axis-order mistake in either path makes the two results disagree.
    """
    out = np.zeros(frame.mask_shape, bool)
    for x in range(volume.shape[0]):  # one slab at a time keeps memory bounded
        idx = np.argwhere(volume[x])
        if not len(idx):
            continue
        idx = np.insert(idx, 0, x, axis=1)
        rc = frame.world_to_mask(frame.grid.centers(idx))
        r = np.rint(rc).astype(int)
        if np.abs(rc - r).max() > 1e-6:
            raise AssertionError("voxel centres do not land on pixel centres")
        if r.min() < 0 or (r >= out.shape).any():
            raise AssertionError("a voxel projects outside the mask")
        out[r[:, 0], r[:, 1]] = True
    return out


def feasibility(mask_a, mask_b) -> dict:
    """Which target pixels can no opaque geometry inside the hull cover?

    A pixel of A in image row r needs some y with B[r, y] set, and vice versa,
    so pixels are infeasible exactly in rows that are empty in the other mask.
    Targets are reported on, never altered.
    """
    a, b = as_mask(mask_a), as_mask(mask_b)
    if a.shape[0] != b.shape[0]:
        raise ValueError("masks must share vertical size")
    ra, rb = a.any(1), b.any(1)
    only_a, only_b = np.flatnonzero(ra & ~rb), np.flatnonzero(rb & ~ra)
    return {"feasible": bool(not len(only_a) and not len(only_b)),
            "rows_only_in_a": only_a.tolist(), "rows_only_in_b": only_b.tolist(),
            "infeasible_pixels_a": int(a[only_a].sum()),
            "infeasible_pixels_b": int(b[only_b].sum()),
            "target_pixels_a": int(a.sum()), "target_pixels_b": int(b.sum())}
