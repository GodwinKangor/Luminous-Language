"""Copy verified artworks into the website's public folder.

Only variants whose meshes were accepted AND whose rendered shadows were accepted
are exported. The website reads `index.json`, never the full manifests.
"""
from __future__ import annotations

import json
import shutil
from pathlib import Path

from .typography import REPO

OUT = REPO / "exhibition/public/data"
FONT = REPO / "engine/fonts/archivo_black"


def _image(src: Path, dst: Path, url_dir: str, nearest: bool = False, max_width: int = 1600) -> dict:
    """Web copy of an engine or Blender image. Pixel art (masks) is scaled up, not blurred."""
    from PIL import Image
    im = Image.open(src).convert("RGB")
    if nearest:
        k = max(1, min(4, max_width // im.width))
        im = im.resize((im.width * k, im.height * k), Image.NEAREST)
    if im.width > max_width:
        im = im.resize((max_width, round(im.height * max_width / im.width)),
                       Image.NEAREST if nearest else Image.LANCZOS)
    im.save(dst, "WEBP", quality=88, lossless=nearest)
    return {"src": f"{url_dir}/{dst.name}", "width": im.width, "height": im.height}


def _entry(build: Path, variant: str, out: Path) -> dict:
    m = json.loads((build / "manifest.json").read_text(encoding="utf-8"))
    rec = m["geometry_variants"].get(variant)
    if not rec or not rec["accepted"] or "piece_list" not in rec:
        raise ValueError(f"{m['id']}: variant {variant!r} is missing, rejected or not made of pieces")
    shadow = (m["metrics"].get("rendered_shadow") or {}).get(variant)
    if not shadow or not shadow["accepted"]:
        raise ValueError(f"{m['id']}: rendered shadows of {variant!r} are not accepted; validate first")
    if shadow["render_log"]["mesh_sha256"] != rec["sha256"]["ply"]:
        raise ValueError(f"{m['id']}: shadow results belong to another mesh")
    folder = out / m["id"]
    folder.mkdir(parents=True, exist_ok=True)
    shutil.copy2(build / "variants" / rec["files"]["glb"], folder / "sculpture.glb")
    for k in "ab":
        shutil.copy2(build / f"mask_{k}.png", folder / f"mask_{k}.png")
    main = shadow["results"]["main"]
    previews = REPO / "renders/previews"
    stills = {}
    for view in ("both", "light_a", "light_b"):
        src = previews / f"{m['id']}_{variant}_corner_{view}.png"
        if src.exists():
            stills[view] = _image(src, folder / f"still_{view}.webp", f"data/{m['id']}")
    process = {}
    for key, src, nearest in (("mask_a", build / "mask_a.png", True), ("mask_b", build / "mask_b.png", True),
                              ("clay", previews / f"{m['id']}_{variant}_high.png", False),
                              ("shadow_a", build / "shadow" / variant / "shadow_a.png", False),
                              ("shadow_b", build / "shadow" / variant / "shadow_b.png", False),
                              ("compare_a", build / "shadow" / variant / "compare_a.png", True)):
        if src.exists():
            process[key] = _image(src, folder / f"{key}.webp", f"data/{m['id']}", nearest)
    return {
        "stills": stills, "process": process,
        "pieces_count": len(rec["piece_list"]),
        "rendered_seams": {k: main[k]["interior_seam_fraction"] for k in "ab"},
        "shadow_controls": {c: {k: shadow["results"][c][k]["iou"] for k in "ab"}
                            for c in ("control_mirror", "control_half_voxel", "control_absent")},
        "id": m["id"], "title": m["title"],
        "words": {"a": m["words"]["a_swahili"], "b": m["words"]["b_english"]},
        "glb": f"data/{m['id']}/sculpture.glb", "glb_sha256": rec["sha256"]["glb"],
        "masks": {k: f"data/{m['id']}/mask_{k}.png" for k in "ab"},
        "grid": m["grid"], "projections": m["projections"],
        "pieces": [{"node": p["node"], "centre_m": p["centre_m"]} for p in rec["piece_list"]],
        "triangles": rec["triangles"],
        "verified": {"mesh_iou": {k: m["metrics"]["mesh_projection"]["variants"][variant]["glb"][k]["iou"]
                                  for k in "ab"},
                     "rendered_iou": {k: main[k]["iou"] for k in "ab"},
                     "renderer": f"Blender {shadow['render_log']['blender']} Cycles",
                     "sun_degrees": shadow["render_log"]["cases"]["main"]["sun_degrees"]},
    }


def export(build_dirs: list[Path], out: Path = OUT) -> dict:
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True)
    artworks = []
    for b in build_dirs:
        m = json.loads((Path(b) / "manifest.json").read_text(encoding="utf-8"))
        artworks.append(_entry(Path(b), m["sculpture"], out))
    walls = {json.dumps(a["projections"][k]["wall"]) for a in artworks for k in "ab"}
    if len(walls) != 2:
        raise ValueError("artworks are not in one shared room")
    morphs = []
    for a in artworks:
        for t in artworks:
            src = REPO / "artworks" / a["id"] / "build" / f"morph_to_{t['id']}.json"
            if a is t or not src.exists():
                continue
            plan = json.loads(src.read_text(encoding="utf-8"))
            if (plan["source_glb_sha256"], plan["target_glb_sha256"]) != (a["glb_sha256"], t["glb_sha256"]):
                raise ValueError(f"{src.name} was planned for other meshes; run lula morph again")
            name = f"morph_{a['id']}__{t['id']}.json"
            shutil.copy2(src, out / name)
            morphs.append({"from": a["id"], "to": t["id"], "file": f"data/{name}"})
    fonts = out / "fonts"
    fonts.mkdir()
    for f in ("ArchivoBlack-Regular.ttf", "OFL.txt"):
        shutil.copy2(FONT / f, fonts / f)
    index = {"schema": "lula-web/1", "artworks": artworks, "morphs": morphs,
             "font": "data/fonts/ArchivoBlack-Regular.ttf"}
    (out / "index.json").write_text(json.dumps(index, indent=1, ensure_ascii=False) + "\n",
                                    encoding="utf-8")
    return index
