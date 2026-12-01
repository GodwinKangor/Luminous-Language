"""World, light and mask coordinate frames.

World: right-handed, Z up. A frame describes one directional (orthographic)
light and the wall that receives its shadow.

The viewer stands on the light side and looks along the light direction d, so
"right" on the wall is u = d x z. That cross product is what prevents mirrored
text; nothing else in the engine flips an image.

Masks use image order: row 0 is the TOP, column 0 is the viewer's LEFT.
Integer pixel coordinates are pixel CENTRES.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np

UP = np.array([0.0, 0.0, 1.0])
DIRECTIONS = {"+X": (1, 0, 0), "-X": (-1, 0, 0), "+Y": (0, 1, 0), "-Y": (0, -1, 0)}


@dataclass(frozen=True)
class Grid:
    """Voxel grid of shape (nx, ny, nz). `origin` is the minimum corner."""

    shape: tuple[int, int, int]
    spacing: float
    origin: tuple[float, float, float]

    def __post_init__(self):
        if len(self.shape) != 3 or min(self.shape) < 1:
            raise ValueError(f"grid shape must be three positive integers: {self.shape}")
        if not self.spacing > 0:
            raise ValueError(f"spacing must be positive: {self.spacing}")

    @classmethod
    def centered(cls, shape, spacing: float, z_min: float = 0.0) -> "Grid":
        nx, ny, _ = shape
        return cls(tuple(int(n) for n in shape), float(spacing),
                   (-nx * spacing / 2, -ny * spacing / 2, float(z_min)))

    @property
    def bounds(self):
        lo = np.asarray(self.origin, float)
        return lo, lo + np.asarray(self.shape) * self.spacing

    def centers(self, indices) -> np.ndarray:
        """World centres of voxel indices with shape (N, 3)."""
        return np.asarray(self.origin) + (np.asarray(indices, float) + 0.5) * self.spacing


@dataclass(frozen=True)
class Frame:
    """One light/wall pair, axis aligned for the orthographic baseline."""

    direction: str  # direction the light TRAVELS, for example "+Y"
    grid: Grid

    def __post_init__(self):
        if self.direction not in DIRECTIONS:
            raise ValueError(f"direction must be one of {sorted(DIRECTIONS)}: {self.direction!r}")

    @property
    def d(self) -> np.ndarray:
        return np.array(DIRECTIONS[self.direction], float)

    @property
    def u(self) -> np.ndarray:
        return np.cross(self.d, UP)

    @property
    def u_axis(self) -> int:
        """World axis (0 = x, 1 = y) that runs along the mask columns."""
        return int(np.argmax(np.abs(self.u)))

    @property
    def flipped(self) -> bool:
        """True when columns run against the positive world axis."""
        return bool(self.u[self.u_axis] < 0)

    @property
    def mask_shape(self) -> tuple[int, int]:
        return self.grid.shape[2], self.grid.shape[self.u_axis]

    def matrix(self) -> np.ndarray:
        """2x4 affine map: world (x, y, z, 1) -> continuous (row, col)."""
        s, (lo, hi) = self.grid.spacing, self.grid.bounds
        a = self.u_axis
        u_min = -hi[a] if self.flipped else lo[a]
        rows, _ = self.mask_shape
        m = np.zeros((2, 4))
        m[0, 2], m[0, 3] = -1 / s, rows - 0.5 + lo[2] / s
        m[1, :3], m[1, 3] = self.u / s, -u_min / s - 0.5
        return m

    def world_to_mask(self, points) -> np.ndarray:
        p = np.atleast_2d(np.asarray(points, float))
        return np.c_[p, np.ones(len(p))] @ self.matrix().T

    def mask_to_axes(self, mask: np.ndarray) -> np.ndarray:
        """Image mask [row, col] -> array [world u-axis index, z index]."""
        if mask.shape != self.mask_shape:
            raise ValueError(f"mask shape {mask.shape} != expected {self.mask_shape}")
        a = mask[::-1].T
        return a[::-1] if self.flipped else a

    def axes_to_mask(self, array: np.ndarray) -> np.ndarray:
        """Inverse of mask_to_axes."""
        a = array[::-1] if self.flipped else array
        return a.T[::-1]

    def wall(self, distance: float) -> dict:
        """Receiver plane `distance` beyond the grid along the light."""
        lo, hi = self.grid.bounds
        point = (lo + hi) / 2
        k = int(np.argmax(np.abs(self.d)))
        point[k] = (hi[k] + distance) if self.d[k] > 0 else (lo[k] - distance)
        return {"point": point.tolist(), "normal": (-self.d + 0.0).tolist()}

    def describe(self, wall_distance: float) -> dict:
        return {"type": "orthographic", "light_direction": self.d.tolist(),
                "u_axis": (self.u + 0.0).tolist(), "v_axis": UP.tolist(),
                "mask_shape": list(self.mask_shape),
                "world_to_mask_2x4": (self.matrix() + 0.0).tolist(),
                "wall": self.wall(wall_distance)}
