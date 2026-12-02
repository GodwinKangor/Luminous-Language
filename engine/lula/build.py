"""Generate, export and validate the geometry variants of one artwork.

Validation reads the exported PLY and GLB back from disk and rasterises their
triangles, so it does not trust the voxels that produced them.
"""
from __future__ import annotations

import json
import time
from pathlib import Path

import numpy as np
from scipy import ndimage

from . import mesh as meshing
from . import pieces as crystal
from . import sparse
from .frames import Grid
from .metrics import compare
from .pipeline import load_config, load_mask, run
from .typography import sha256

BASES = ("hull", "letters", "ribbon", "scatter", "crystals")
STYLES = ("block", "smooth")
VARIANT_KEYS = {"base", "style", "thickness", "cell", "seed", "sigma", "max_faces", "min_iou", "overlap", "band", "max_width", "form"}
SUPERSAMPLE = 4


def check_spec(name: str, spec: dict) -> dict:
    unknown = set(spec) - VARIANT_KEYS
    if unknown:
        raise ValueError(f"variant {name}: unknown keys {sorted(unknown)}")
    if spec.get("base") not in BASES or spec.get("style", "block") not in STYLES:
        raise ValueError(f"variant {name}: base must be in {BASES}, style in {STYLES}")
    return spec


def make_volume(hull: np.ndarray, spec: dict):
    base, thickness, info = spec["base"], spec.get("thickness", 0), {}
    if base == "crystals":
        v, plist, solids, info = crystal.crystals(
            hull, spec.get("band", 16), spec.get("max_width", 40), spec.get("seed", 0),
            spec.get("overlap", 1), spec.get("form", "solid"), thickness)
        if v is not None:
            v = sparse.certify(v, hull)
        return v, {**info, "_pieces": (plist, solids)}
    if base == "hull":
        v = hull
    elif base == "letters":
        v, info = sparse.letter_blocks(hull)
    elif base == "ribbon":
        v = sparse.thicken(sparse.ribbon(hull), hull, thickness)
    else:
        v, info = sparse.scatter(hull, spec.get("cell", 16), spec.get("seed", 0), thickness)
    # Grow every fragment inside the hull so neighbours overlap along the light and
    # a light of finite size cannot leak between them.
    v = sparse.thicken(v, hull, spec.get("overlap", 0))
    return sparse.certify(v, hull), info


def validate_file(path: Path, manifest: dict, masks: dict) -> dict:
    """Silhouettes of an exported file against the word masks."""
    m, out = meshing.load_world(path), {}
    for k in "ab":
        pr = manifest["projections"][k]
        s = meshing.silhouette(m, pr["world_to_mask_2x4"], pr["mask_shape"], SUPERSAMPLE)
        t = masks[k].repeat(SUPERSAMPLE, 0).repeat(SUPERSAMPLE, 1)
        out[k] = compare(t, s)
    return out


def build(config_path: Path, only: list[str] | None = None, out_dir: Path | None = None) -> dict:
    config_path = Path(config_path).resolve()
    specs = {n: check_spec(n, s) for n, s in load_config(config_path).get("variants", {}).items()}
    if not specs:
        raise ValueError(f"{config_path} defines no variants")
    if set(only or ()) - set(specs):
        raise ValueError(f"unknown variants {sorted(set(only) - set(specs))}; have {sorted(specs)}")
    out_dir = Path(out_dir) if out_dir else config_path.parent / "build"
    manifest = run(config_path, out_dir)
    hull = np.load(out_dir / "occupancy.npz")["volume"]
    masks = {k: load_mask(out_dir / f"mask_{k}.png") for k in "ab"}
    g = manifest["grid"]
    grid = Grid(tuple(g["shape_xyz"]), g["spacing_m"], tuple(g["bounds_min_m"]))
    bound = sparse.lower_bound(hull)
    variants, mesh_metrics = {}, {}
    vdir = out_dir / "variants"
    vdir.mkdir(exist_ok=True)
    for name in only or specs:
        spec = specs[name]
        t0 = time.perf_counter()
        volume, info = make_volume(hull, spec)
        style = spec.get("style", "block")
        plist = info.pop("_pieces", None)
        if plist is not None:
            if style != "block":
                raise ValueError(f"variant {name}: crystals support the block style only")
            plist, solids = plist
            parts, boxes = [], []
            if solids is None:  # facets
                grow = spec.get("overlap", 1)
                a2, b2 = hull.any(1), hull.any(0)
                for p in plist:
                    prisms = crystal.facet_rows(a2, b2, p, grow, spec.get("thickness", 2))
                    parts.append((f"piece_{p.id:03d}", crystal.prism_mesh(prisms, grid)))
                    boxes.append(p.box(hull.shape, grow))
            else:
                for p, (s, solid) in zip(plist, solids):
                    sub_grid = Grid(solid.shape, grid.spacing, tuple(
                        np.asarray(grid.origin) + np.array([x.start for x in s]) * grid.spacing))
                    parts.append((f"piece_{p.id:03d}", meshing.block_mesh(solid, sub_grid)))
                    boxes.append(s)
            m, files = meshing.save_pieces(parts, vdir / name)
            info["piece_list"] = [{**crystal.describe(p, grid, boxes[i]),
                                   "node": f"piece_{p.id:03d}",
                                   "triangles": len(parts[i][1].faces)}
                                  for i, p in enumerate(plist)]
        elif style == "block":
            m = meshing.block_mesh(volume, grid)
            files = meshing.save(m, vdir / name)
        else:
            m = meshing.smooth_mesh(volume, grid, spec.get("sigma", 0.8), spec.get("max_faces"))
            files = meshing.save(m, vdir / name)
        seconds = time.perf_counter() - t0
        per_file = {ext: validate_file(vdir / files[ext], manifest, masks) for ext in ("ply", "glb")}
        worst = {k: min(per_file["ply"][k]["iou"], per_file["glb"][k]["iou"]) for k in "ab"}
        # Block meshes must reproduce the hull's own score exactly.
        limit = {k: spec.get("min_iou", 0.97) if style == "smooth"
                 else manifest["metrics"]["occupancy_projection"][k]["iou"] for k in "ab"}
        accepted = all(worst[k] >= limit[k] - 1e-12 for k in "ab")
        if volume is None:  # facets have no voxels; their union is not computed
            volume_stats = {"voxels": None, "fraction_of_hull": None, "voxel_components": None,
                            "voxel_volume_m3": None}
        else:
            _, parts = ndimage.label(volume)  # face-connected
            volume_stats = {"voxels": int(volume.sum()),
                            "fraction_of_hull": float(volume.sum() / hull.sum()),
                            "voxel_components": int(parts),
                            "voxel_volume_m3": float(volume.sum()) * grid.spacing ** 3}
        record = {"spec": spec, "accepted": accepted, "iou_required": limit, "files": files,
                  "sha256": {e: sha256(vdir / files[e]) for e in ("ply", "glb")},
                  **volume_stats, "voxel_lower_bound": bound,
                  "mesh_volume_m3": meshing.signed_volume(m),  # pieces: sum, overlaps counted twice
                  "triangles": len(m.faces), "vertices": len(m.vertices),
                  "build_seconds": round(seconds, 2), **info}
        if not accepted:  # keep the evidence, remove the unusable meshes
            for e in ("ply", "glb"):
                (vdir / files[e]).unlink()
        variants[name], mesh_metrics[name] = record, per_file
    manifest["sculpture"] = load_config(config_path).get("sculpture")
    manifest["geometry_variants"] = variants
    manifest["metrics"]["mesh_projection"] = {
        "method": f"triangle rasterisation of exported files, {SUPERSAMPLE}x supersampling",
        "variants": mesh_metrics}
    (out_dir / "manifest.json").write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return manifest


def report(manifest: dict) -> None:
    print(f"{manifest['id']}: {'variant':<16}{'voxels':>12}{'of hull':>9}{'parts':>7}"
          f"{'triangles':>11}{'GLB MB':>8}   IoU A    IoU B")
    for n, r in manifest["geometry_variants"].items():
        x = manifest["metrics"]["mesh_projection"]["variants"][n]["glb"]
        vox = "-" if r["voxels"] is None else f"{r['voxels']:,}"
        frac = "-" if r["fraction_of_hull"] is None else f"{r['fraction_of_hull']:.2%}"
        parts = r.get("pieces", r["voxel_components"])
        print(f"{'':{len(manifest['id']) + 2}}{n:<16}{vox:>12}{frac:>9}"
              f"{parts:>7}{r['triangles']:>11,}{r['files']['glb_bytes'] / 1e6:>8.2f}"
              f"   {x['a']['iou']:.4f}   {x['b']['iou']:.4f}{'' if r['accepted'] else '   REJECTED'}")
