"""Run one artwork end to end and write masks, occupancy, figures and manifest."""
from __future__ import annotations

import json
import platform
import shutil
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import PIL
import scipy
from PIL import Image

from . import __version__
from .hull import build_hull, feasibility, make_frames, project, project_world
from .metrics import compare
from .typography import REPO, TypeSettings, rasterize_pair

SCHEMA_VERSION = "0.1.0"
CONFIG_KEYS = {"id", "title", "swahili", "english", "typography", "spacing_m",
               "z_min_m", "wall_distance_m", "light_a", "light_b", "synthetic", "variants", "sculpture", "walls_m"}


def load_config(path: Path) -> dict:
    cfg = json.loads(Path(path).read_text(encoding="utf-8"))
    if "walls_m" in cfg and "wall_distance_m" in cfg:
        raise ValueError(f"{path}: give walls_m or wall_distance_m, not both")
    unknown = set(cfg) - CONFIG_KEYS
    if unknown:
        raise ValueError(f"{path}: unknown keys {sorted(unknown)}")
    missing = {"id", "spacing_m"} - set(cfg)
    if "synthetic" not in cfg:
        missing |= {"swahili", "english"} - set(cfg)
    if missing:
        raise ValueError(f"{path}: missing keys {sorted(missing)}")
    return cfg


def save_mask(path: Path, mask) -> None:
    """White = light blocked."""
    Image.fromarray(np.asarray(mask, np.uint8) * 255).save(path)


def load_mask(path: Path) -> np.ndarray:
    a = np.asarray(Image.open(path).convert("L"))
    if not np.isin(a, (0, 255)).all():
        raise ValueError(f"{path} is not a binary mask")
    return a > 0


def comparison_figure(target, predicted, scale: int) -> np.ndarray:
    """Grey = correct, red = false positive, blue = false negative."""
    rgb = np.full((*target.shape, 3), 245, np.uint8)
    rgb[target & predicted] = (70, 70, 70)
    rgb[~target & predicted] = (220, 40, 40)
    rgb[target & ~predicted] = (40, 90, 230)
    return rgb.repeat(scale, 0).repeat(scale, 1)


def git_state() -> dict:
    exe = shutil.which("git") or r"C:\Program Files\Git\cmd\git.exe"
    if not Path(exe).exists():
        return {"commit": None, "dirty": None}

    def git(*args):
        return subprocess.run([exe, "-C", str(REPO), *args], capture_output=True, text=True)

    rev, status = git("rev-parse", "--verify", "HEAD"), git("status", "--porcelain")
    return {"commit": rev.stdout.strip() if rev.returncode == 0 else None,
            "dirty": bool(status.stdout.strip()) if status.returncode == 0 else None}


def wall_distance(cfg: dict, key: str, frame) -> float:
    """Gap between the grid and wall `key`.

    With "walls_m" every artwork shares one room: the walls sit at fixed world
    coordinates (A on the y axis, B on the x axis), so pieces can morph between
    artworks without the walls moving.
    """
    if "walls_m" not in cfg:
        return cfg.get("wall_distance_m", 1.0)
    lo, hi = frame.grid.bounds
    k = int(np.argmax(np.abs(frame.d)))
    coord = float(cfg["walls_m"][key])
    gap = coord - hi[k] if frame.d[k] > 0 else lo[k] - coord
    if gap <= 0:
        raise ValueError(f"wall {key} at {coord} m is inside the sculpture")
    return float(gap)


def reconstruct(mask_a, mask_b, cfg: dict) -> dict:
    """Pure computation: frames, hull, both projections and metrics."""
    grid, fa, fb = make_frames(mask_a, mask_b, cfg["spacing_m"], cfg.get("z_min_m", 0.0),
                               cfg.get("light_a", "+Y"), cfg.get("light_b", "-X"))
    t = time.perf_counter()
    volume = build_hull(mask_a, mask_b, fa, fb)
    hull_seconds = time.perf_counter() - t
    out = {"grid": grid, "frames": {"a": fa, "b": fb}, "volume": volume,
           "feasibility": feasibility(mask_a, mask_b), "hull_seconds": hull_seconds,
           "projection": {}, "metrics": {}}
    for key, mask, frame in (("a", mask_a, fa), ("b", mask_b, fb)):
        p = project(volume, frame)
        if not np.array_equal(p, project_world(volume, frame)):
            raise AssertionError(f"array and world-space projection {key} disagree")
        out["projection"][key], out["metrics"][key] = p, compare(mask, p)
    return out


def run(config_path: Path, out_dir: Path | None = None) -> dict:
    config_path = Path(config_path).resolve()
    cfg = load_config(config_path)
    out_dir = Path(out_dir) if out_dir else config_path.parent / "build"
    out_dir.mkdir(parents=True, exist_ok=True)
    if "synthetic" in cfg:
        from .synthetic import CASES
        mask_a, mask_b = CASES[cfg["synthetic"]]
        typo = None
    else:
        mask_a, mask_b, typo = rasterize_pair(
            cfg["swahili"], cfg["english"], TypeSettings(**cfg.get("typography", {})))
    r = reconstruct(mask_a, mask_b, cfg)
    for key, mask in (("a", mask_a), ("b", mask_b)):
        save_mask(out_dir / f"mask_{key}.png", mask)
        save_mask(out_dir / f"projection_{key}.png", r["projection"][key])
        scale = max(2, 800 // mask.shape[1])
        Image.fromarray(comparison_figure(mask, r["projection"][key], scale)).save(
            out_dir / f"compare_{key}.png")
    np.savez_compressed(out_dir / "occupancy.npz", volume=r["volume"])
    lo, hi = r["grid"].bounds
    manifest = {
        "schema_version": SCHEMA_VERSION, "id": cfg["id"], "title": cfg.get("title"),
        "words": {"a_swahili": cfg.get("swahili"), "b_english": cfg.get("english")},
        "config": cfg, "typography": typo,
        "masks": {k: f"mask_{k}.png" for k in "ab"},
        "mask_convention": "row 0 top; white blocks light; integer coordinates are pixel centres",
        "world_convention": "right-handed, Z up, metres",
        "grid": {"shape_xyz": list(r["grid"].shape), "spacing_m": r["grid"].spacing,
                 "bounds_min_m": lo.tolist(), "bounds_max_m": hi.tolist()},
        "projections": {k: f.describe(wall_distance(cfg, k, f))
                        for k, f in r["frames"].items()},
        "feasibility": r["feasibility"],
        "metrics": {"occupancy_projection": r["metrics"],
                    "mesh_projection": None, "rendered_shadow": None},
        "volume": {"occupied_voxels": int(r["volume"].sum()),
                   "occupied_m3": float(r["volume"].sum() * r["grid"].spacing ** 3),
                   "hull_seconds": round(r["hull_seconds"], 6)},
        "software": {"lula": __version__, "python": platform.python_version(),
                     "numpy": np.__version__, "pillow": PIL.__version__,
                     "scipy": scipy.__version__},
        "provenance": {"utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                       "git": git_state()}}
    (out_dir / "manifest.json").write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return manifest
