"""Score rendered wall shadows produced by blender/shadow_validation.py."""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

from .metrics import compare
from .pipeline import comparison_figure, load_mask

THRESHOLD = 0.5     # a pixel is shadow when it keeps under half of its unshadowed light
MIN_IOU = 0.95
MAX_SEAM = 0.001    # largest acceptable share of interior pixels that leak
SEAM = 0.05         # light level that counts as a visible leak
INTERIOR = 3        # mask pixels removed from the outline before looking for seams


def score(ratio: np.ndarray, mask: np.ndarray, px: int, margin: int) -> dict:
    """Compare a with/without light ratio with a word mask.

    The mask is padded by `margin` empty pixels, so stray shadow outside the word
    counts as a false positive.
    """
    target = np.pad(mask, margin).repeat(px, 0).repeat(px, 1)
    if ratio.shape != target.shape:
        raise ValueError(f"render {ratio.shape} does not match target {target.shape}")
    if not np.isfinite(ratio).all():
        raise ValueError("render contains non-finite values")
    out = compare(target, ratio < THRESHOLD)
    out["light_inside_word"] = float(ratio[target].mean()) if target.any() else None
    out["light_outside_word"] = float(ratio[~target].mean()) if (~target).any() else None
    # Share of pixels that are neither clearly lit nor clearly dark: edge softness.
    out["penumbra_fraction"] = float(((ratio > 0.1) & (ratio < 0.9)).mean())
    # Seams: light leaking inside the word, away from its soft outline. IoU at the
    # threshold cannot see these, and the eye can.
    inner = ndimage.binary_erosion(np.pad(mask, margin), np.ones((3, 3)), INTERIOR)
    inner = inner.repeat(px, 0).repeat(px, 1)
    out["interior_max_light"] = float(ratio[inner].max()) if inner.any() else None
    out["interior_seam_fraction"] = (float((ratio[inner] > SEAM).mean())
                                     if inner.any() else None)
    return out


def evaluate(build_dir: Path, variant: str) -> dict:
    """Score every render of one variant and store the result in the manifest."""
    build_dir = Path(build_dir)
    manifest_path = build_dir / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    folder = build_dir / "shadow" / variant
    log = json.loads((folder / "render_log.json").read_text(encoding="utf-8"))
    if log["mesh_sha256"] != manifest["geometry_variants"][variant]["sha256"]["ply"]:
        raise ValueError("renders belong to a different mesh; render again")
    names = list(log["cases"])
    if "main" not in names:
        raise ValueError("the main case was not rendered")
    controls = ["control_mirror", "control_half_voxel", "control_absent"]
    results = {}
    for name in names + controls:
        results[name] = {}
        for k in "ab":
            ratio = np.load(folder / f"{name}_{k}.npy")
            mask = load_mask(build_dir / f"mask_{k}.png")
            results[name][k] = score(ratio, mask, log["px_per_voxel"], log["margin"])
            if name == "main":
                target = np.pad(mask, log["margin"]).repeat(log["px_per_voxel"], 0).repeat(
                    log["px_per_voxel"], 1)
                Image.fromarray(comparison_figure(target, ratio < THRESHOLD, 1)).save(
                    folder / f"compare_{k}.png")
                Image.fromarray((np.clip(ratio, 0, 1) * 255).astype(np.uint8)).save(
                    folder / f"shadow_{k}.png")
    main = {k: results["main"][k]["iou"] for k in "ab"}
    # A measurement that cannot tell a wrong sculpture from the right one proves nothing.
    controls_fail = all(results[c][k]["iou"] < min(main[k], MIN_IOU)
                        for c in ("control_mirror", "control_absent") for k in "ab")
    shift_noticed = all(results["control_half_voxel"][k]["iou"] < main[k] for k in "ab")
    seams_ok = all((results["main"][k]["interior_seam_fraction"] or 0) <= MAX_SEAM for k in "ab")
    record = {"variant": variant, "threshold": THRESHOLD, "min_iou": MIN_IOU,
              "max_seam_fraction": MAX_SEAM,
              "accepted": bool(all(main[k] >= MIN_IOU for k in "ab") and seams_ok
                               and controls_fail and shift_noticed),
              "controls_rejected": bool(controls_fail and shift_noticed),
              "render_log": log, "results": results}
    manifest["metrics"].setdefault("rendered_shadow", None)
    manifest["metrics"]["rendered_shadow"] = {
        **(manifest["metrics"]["rendered_shadow"] or {}), variant: record}
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n",
                             encoding="utf-8")
    return record


def _num(v):
    return f"{v:>9.4f}" if v is not None else f"{'-':>9}"


def report(record: dict) -> None:
    print(f"rendered shadows, {record['variant']}: "
          f"{'ACCEPTED' if record['accepted'] else 'NOT ACCEPTED'}")
    print(f"  {'case':<20}{'IoU A':>9}{'IoU B':>9}{'dark A':>9}{'dark B':>9}{'seam A':>9}{'seam B':>9}{'leak A':>9}{'leak B':>9}")
    for n, r in record["results"].items():
        print(f"  {n:<20}" + "".join(f"{r[k]['iou']:>9.4f}" for k in "ab")
              + "".join(f"{r[k]['light_inside_word']:>9.4f}" for k in "ab")
              + "".join(_num(r[k]['interior_seam_fraction']) for k in "ab")
              + "".join(_num(r[k]['interior_max_light']) for k in "ab"))
