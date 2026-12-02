"""Exact exposed-face meshes, a smoothed style, and PLY/GLB files.

World meshes are Z up in metres. glTF requires Y up, so GLB files store
(x, y, z) -> (x, z, -y); load_world undoes that. Normals are left out on purpose:
vertices are welded, and the glTF specification requires flat normals when none
are given, which is what hard-edged geometry needs.
"""
from __future__ import annotations

from pathlib import Path

import numpy as np
import trimesh

from .frames import Grid

TO_Y_UP = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float)  # world -> glTF


def rectangles(mask: np.ndarray, merge: bool = True) -> np.ndarray:
    """Cover a 2D mask with disjoint rectangles: rows (r0, r1, c0, c1), half open."""
    if not merge:
        rc = np.argwhere(mask)
        return np.c_[rc[:, 0], rc[:, 0] + 1, rc[:, 1], rc[:, 1] + 1]
    edge = np.diff(np.pad(mask, ((0, 0), (1, 1))).astype(np.int8), axis=1)
    r, c0 = np.nonzero(edge == 1)
    _, c1 = np.nonzero(edge == -1)
    if not len(r):
        return np.zeros((0, 4), int)
    order = np.lexsort((r, c1, c0))  # stack equal runs from consecutive rows
    r, c0, c1 = r[order], c0[order], c1[order]
    new = np.r_[True, (np.diff(c0) != 0) | (np.diff(c1) != 0) | (np.diff(r) != 1)]
    first = np.flatnonzero(new)
    last = np.r_[first[1:], len(r)] - 1
    return np.c_[r[first], r[last] + 1, c0[first], c1[first]]


def exposed_quads(volume: np.ndarray, merge: bool = True) -> np.ndarray:
    """Outward quads of all faces between solid and empty, as (N, 4, 3) lattice points."""
    out = []
    for axis in range(3):
        p, q = (axis + 1) % 3, (axis + 2) % 3  # p x q = +axis
        v = np.transpose(volume, (axis, p, q))
        empty = np.zeros(v.shape[1:], bool)
        for i in range(v.shape[0]):
            for sign in (1, -1):
                j = i + sign
                beyond = v[j] if 0 <= j < v.shape[0] else empty
                r = rectangles(v[i] & ~beyond, merge)
                if not len(r):
                    continue
                corners = [(0, 2), (1, 2), (1, 3), (0, 3)][::sign]
                quad = np.empty((len(r), 4, 3), np.int32)
                quad[..., axis] = i + (sign > 0)
                for n, (a, b) in enumerate(corners):
                    quad[:, n, p], quad[:, n, q] = r[:, a], r[:, b]
                out.append(quad)
    return np.concatenate(out) if out else np.zeros((0, 4, 3), np.int32)


def block_mesh(volume: np.ndarray, grid: Grid, merge: bool = True) -> trimesh.Trimesh:
    """Exact surface of the occupied voxels, welded and triangulated."""
    quads = exposed_quads(volume, merge)
    if not len(quads):
        raise ValueError("volume is empty: nothing to mesh")
    n = np.asarray(volume.shape) + 1
    pts = quads.reshape(-1, 3).astype(np.int64)
    key = (pts[:, 0] * n[1] + pts[:, 1]) * n[2] + pts[:, 2]
    uniq, inv = np.unique(key, return_inverse=True)
    lattice = np.c_[uniq // (n[1] * n[2]), uniq // n[2] % n[1], uniq % n[2]]
    q = inv.reshape(-1, 4)
    faces = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
    return trimesh.Trimesh(np.asarray(grid.origin) + lattice * grid.spacing, faces, process=False)


def smooth_mesh(volume: np.ndarray, grid: Grid, sigma: float = 0.8,
                max_faces: int | None = None) -> trimesh.Trimesh:
    """Marching cubes on a blurred occupancy field. CHANGES the silhouette: validate it."""
    import fast_simplification
    from scipy import ndimage
    from skimage import measure
    pad = 4
    field = ndimage.gaussian_filter(np.pad(volume, pad).astype(np.float32), sigma)
    verts, faces, _, _ = measure.marching_cubes(field, 0.5)
    if max_faces and len(faces) > max_faces:
        verts, faces = fast_simplification.simplify(
            verts.astype(np.float32), faces.astype(np.int32), target_count=max_faces)
    world = np.asarray(grid.origin) + (verts - pad + 0.5) * grid.spacing
    m = trimesh.Trimesh(world, faces, process=False)
    if m.volume < 0:
        m.invert()
    return m


def save(mesh: trimesh.Trimesh, stem: Path) -> dict:
    """Write stem.ply (Z up, for Blender) and stem.glb (Y up, for the web)."""
    ply, glb = stem.with_suffix(".ply"), stem.with_suffix(".glb")
    ply.write_bytes(trimesh.exchange.ply.export_ply(mesh, vertex_normal=False))
    y_up = trimesh.Trimesh(mesh.vertices @ TO_Y_UP.T, mesh.faces, process=False)
    glb.write_bytes(trimesh.exchange.gltf.export_glb(y_up, include_normals=False))
    return {"ply": ply.name, "ply_bytes": ply.stat().st_size, "ply_axes": "Z up, metres",
            "glb": glb.name, "glb_bytes": glb.stat().st_size,
            "glb_axes": "Y up, metres; world (x, y, z) stored as (x, z, -y)"}


def save_pieces(parts, stem: Path):
    """Write the merged pieces as stem.ply and each piece as a GLB node.

    `parts` is a list of (name, world-space mesh). In the GLB every node is
    translated to its piece centre and holds the piece in local coordinates, so a
    viewer can move pieces independently. Returns (merged mesh, file record).
    """
    merged = trimesh.util.concatenate([m for _, m in parts])
    ply, glb = stem.with_suffix(".ply"), stem.with_suffix(".glb")
    ply.write_bytes(trimesh.exchange.ply.export_ply(merged, vertex_normal=False))
    scene = trimesh.Scene()
    for name, m in parts:
        c = m.bounds.mean(0)
        local = trimesh.Trimesh((m.vertices - c) @ TO_Y_UP.T, m.faces, process=False)
        t = np.eye(4)
        t[:3, 3] = TO_Y_UP @ c
        scene.add_geometry(local, node_name=name, geom_name=name, transform=t)
    glb.write_bytes(trimesh.exchange.gltf.export_glb(scene, include_normals=False))
    return merged, {"ply": ply.name, "ply_bytes": ply.stat().st_size, "ply_axes": "Z up, metres",
                    "glb": glb.name, "glb_bytes": glb.stat().st_size,
                    "glb_axes": "Y up, metres; one node per piece, translated to its centre",
                    "pieces": len(parts)}


def load_world(path: Path) -> trimesh.Trimesh:
    """Read a PLY or GLB back into Z-up world coordinates."""
    m = trimesh.load(path, force="mesh", process=False)
    v = np.asarray(m.vertices, float)
    if Path(path).suffix == ".glb":
        v = v @ TO_Y_UP  # orthogonal, so the transpose of the transpose
    return trimesh.Trimesh(v, np.asarray(m.faces), process=False)


def signed_volume(mesh: trimesh.Trimesh) -> float:
    """Divergence theorem. Correct only if closed and consistently outward."""
    t = mesh.vertices[mesh.faces] - mesh.vertices.mean(0)
    return float(np.einsum("ij,ij->i", t[:, 0], np.cross(t[:, 1], t[:, 2])).sum() / 6)


def silhouette(mesh: trimesh.Trimesh, matrix, mask_shape, supersample: int = 4) -> np.ndarray:
    """Orthographic shadow of the triangles, sampled at sub-pixel centres.

    Works only from triangles and the manifest's 2x4 matrix. Each triangle covers
    one interval on each sample row, so intervals go into a difference array. Both
    ends are exact at the sample points; there is no polygon-fill approximation.
    """
    ss = supersample
    rows, cols = mask_shape[0] * ss, mask_shape[1] * ss
    p = np.c_[mesh.vertices, np.ones(len(mesh.vertices))] @ np.asarray(matrix).T
    p = (p + 0.5) * ss - 0.5                       # continuous sample coordinates
    t = p[mesh.faces]
    e1, e2 = t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]
    t = t[np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]) > 1e-9]  # drop edge-on
    out = np.zeros((rows, cols + 1), np.int32)
    chunk = 200_000
    for s in range(0, len(t), chunk):
        tri = t[s:s + chunk]
        lo = np.clip(np.ceil(tri[..., 0].min(1)).astype(int), 0, rows)
        hi = np.clip(np.floor(tri[..., 0].max(1)).astype(int) + 1, 0, rows)
        n = np.maximum(hi - lo, 0)
        idx = np.repeat(np.arange(len(tri)), n)
        if not len(idx):
            continue
        r = np.arange(len(idx)) - np.repeat(np.cumsum(n) - n, n) + lo[idx]
        left, right = np.full(len(idx), np.inf), np.full(len(idx), -np.inf)
        for a, b in ((0, 1), (1, 2), (2, 0)):
            ya, yb = tri[idx, a, 0], tri[idx, b, 0]
            hit = (np.minimum(ya, yb) <= r) & (r <= np.maximum(ya, yb)) & (ya != yb)
            f = np.divide(r - ya, yb - ya, out=np.zeros(len(idx)), where=ya != yb)
            x = tri[idx, a, 1] + f * (tri[idx, b, 1] - tri[idx, a, 1])
            left = np.where(hit, np.minimum(left, x), left)
            right = np.where(hit, np.maximum(right, x), right)
        ok = np.isfinite(left)
        c0 = np.clip(np.ceil(left[ok] - 1e-9), 0, cols).astype(int)
        c1 = np.clip(np.floor(right[ok] + 1e-9) + 1, 0, cols).astype(int)
        keep = c1 > c0
        np.add.at(out, (r[ok][keep], c0[keep]), 1)
        np.add.at(out, (r[ok][keep], c1[keep]), -1)
    return np.cumsum(out, axis=1)[:, :cols] > 0
