"""Render the actual wall shadows of one sculpture for measurement.

For each wall and lighting case the wall is rendered in linear light with and
without the sculpture. The saved array is with / without: 1 = fully lit, 0 = full
shadow. Thresholding and scoring happen in the engine (lula.shadow), not here.

The scene holds only the sculpture, two matte walls and one Sun at a time, all
placed from the manifest. Each measuring camera is orthographic, faces its wall
from inside the gap behind the sculpture, and is checked against the manifest's
world-to-mask matrix.
"""
import argparse
import hashlib
import json
import time
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))

import bpy
import numpy as np
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Matrix, Vector

import lula_blender as lb

PX_PER_VOXEL = 4   # render pixels per mask pixel
MARGIN = 8         # extra mask pixels on every side, to catch stray shadow

# name: (sun angular diameter in degrees, light bounces)
CASES = {"main": (0.1, 0), "sun_0": (0.0, 0), "sun_0.25": (0.25, 0), "sun_0.53": (0.53, 0),
         "sun_1": (1.0, 0), "bounce_4": (0.1, 4)}


def parse():
    p = argparse.ArgumentParser()
    p.add_argument("--build", type=Path, required=True)
    p.add_argument("--variant", required=True)
    p.add_argument("--samples", type=int, default=128)
    p.add_argument("--cases", nargs="+", default=list(CASES), choices=list(CASES))
    return p.parse_args(lb.script_args())


def wall_frame(manifest, key):
    pr = manifest["projections"][key]
    s = manifest["grid"]["spacing_m"]
    rows, cols = pr["mask_shape"]
    return (Vector(pr["light_direction"]), Vector(pr["u_axis"]), Vector(pr["v_axis"]),
            Vector(pr["wall"]["point"]), (cols + 2 * MARGIN) * s, (rows + 2 * MARGIN) * s)


def add_camera(manifest, key):
    d, u, v, point, width, height = wall_frame(manifest, key)
    cam = bpy.data.objects.new("cam_" + key, bpy.data.cameras.new("cam_" + key))
    lo, hi = (Vector(manifest["grid"][k]) for k in ("bounds_min_m", "bounds_max_m"))
    corners = [Vector((x, y, z)) for x in (lo.x, hi.x) for y in (lo.y, hi.y) for z in (lo.z, hi.z)]
    gap = point.dot(d) - max(c.dot(d) for c in corners)  # grid to wall, along the light
    # Columns are the camera's right, up and backward axes in world space.
    cam.matrix_world = Matrix.Translation(point - d * gap / 2) @ Matrix((
        (u.x, v.x, -d.x), (u.y, v.y, -d.y), (u.z, v.z, -d.z))).to_4x4()
    cam.data.type, cam.data.sensor_fit = "ORTHO", "HORIZONTAL"
    cam.data.ortho_scale = width
    cam.data.clip_start, cam.data.clip_end = 1e-3, gap
    bpy.context.scene.collection.objects.link(cam)
    return cam


def check_registration(manifest, key, cam):
    """Largest disagreement between the camera and the manifest matrix, in mask pixels."""
    sc, pr = bpy.context.scene, manifest["projections"][key]
    rows, cols = pr["mask_shape"]
    lo, hi = (Vector(manifest["grid"][k]) for k in ("bounds_min_m", "bounds_max_m"))
    m, worst = np.array(pr["world_to_mask_2x4"]), 0.0
    for x in (lo.x, hi.x):
        for y in (lo.y, hi.y):
            for z in (lo.z, hi.z):
                p = world_to_camera_view(sc, cam, Vector((x, y, z)))
                col = p.x * (cols + 2 * MARGIN) - MARGIN - 0.5
                row = (1 - p.y) * (rows + 2 * MARGIN) - MARGIN - 0.5
                want = m @ [x, y, z, 1]
                worst = max(worst, abs(row - want[0]), abs(col - want[1]))
    if worst > 0.02:
        raise RuntimeError(f"camera {key} is misregistered by {worst:.4f} mask pixels")
    return worst


def render_linear(path):
    sc = bpy.context.scene
    sc.render.filepath = str(path)
    t = time.perf_counter()
    bpy.ops.render.render(write_still=True)
    seconds = time.perf_counter() - t
    img = bpy.data.images.load(str(path))
    w, h = img.size
    px = np.empty(w * h * img.channels, np.float32)
    img.pixels.foreach_get(px)
    out = px.reshape(h, w, img.channels)[::-1, :, 0].copy()  # row 0 at the top
    bpy.data.images.remove(img)
    path.unlink()
    return out, seconds


def main():
    a = parse()
    manifest = json.loads((a.build / "manifest.json").read_text(encoding="utf-8"))
    rec = manifest["geometry_variants"][a.variant]
    if not rec["accepted"]:
        raise RuntimeError(f"variant {a.variant} was rejected by mesh validation")
    ply = a.build / "variants" / rec["files"]["ply"]
    sha = hashlib.sha256(ply.read_bytes()).hexdigest()
    if sha != rec["sha256"]["ply"]:
        raise RuntimeError("mesh file does not match the manifest; run build again")
    out = a.build / "shadow" / a.variant
    out.mkdir(parents=True, exist_ok=True)
    for old in out.iterdir():
        if old.suffix in (".npy", ".json", ".exr"):
            old.unlink()

    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    device = lb.use_gpu()
    sc.cycles.samples, sc.cycles.use_denoising = a.samples, False
    sc.cycles.use_adaptive_sampling, sc.cycles.seed = False, 0
    sc.cycles.pixel_filter_type = "BOX"   # each pixel integrates its own area only
    sc.cycles.filter_width = 1.0
    sc.cycles.sample_clamp_indirect = 0
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = "OPEN_EXR"
    sc.render.image_settings.color_depth = "32"
    sc.view_settings.view_transform = "Standard"
    lb.world(0.0)
    white = lb.matte("wall", (.8, .8, .8))
    sculpture = lb.import_mesh(ply)
    lb.set_material(sculpture, lb.matte("sculpture", (.05, .05, .05)))
    lo, hi = (Vector(manifest["grid"][k]) for k in ("bounds_min_m", "bounds_max_m"))

    suns, cams, reg = {}, {}, {}
    for k in "ab":
        d, u, v, point, w, h = wall_frame(manifest, k)
        lb.quad("wall_" + k, point, u, v, w + 1, h + 1, white)
        suns[k] = lb.sun("sun_" + k, d, 0.1, 3.0)
        cams[k] = add_camera(manifest, k)
    bpy.context.view_layer.update()

    log = {"blender": bpy.app.version_string, "device": device, "samples": a.samples,
           "px_per_voxel": PX_PER_VOXEL, "margin": MARGIN, "mesh_sha256": sha,
           "sun_energy": 3.0, "cases": {n: {"sun_degrees": CASES[n][0], "bounces": CASES[n][1]}
                                        for n in a.cases}, "renders": {}, "registration_px": reg}

    def shoot(case, key, name, transform=None, visible=True):
        deg, bounces = CASES[case]
        sc.cycles.max_bounces = sc.cycles.diffuse_bounces = bounces
        for j in "ab":
            suns[j].hide_render = j != key
            suns[j].data.angle = np.radians(deg)
        rows, cols = manifest["projections"][key]["mask_shape"]
        sc.render.resolution_x = (cols + 2 * MARGIN) * PX_PER_VOXEL
        sc.render.resolution_y = (rows + 2 * MARGIN) * PX_PER_VOXEL
        sc.camera = cams[key]
        bpy.context.view_layer.update()
        reg[key] = check_registration(manifest, key, cams[key])
        sculpture.hide_render = not visible
        sculpture.matrix_world = transform or Matrix()
        img, seconds = render_linear(out / f"_{name}_{key}.exr")
        log["renders"][f"{name}_{key}"] = round(seconds, 2)
        return img

    centre = (lo + hi) / 2
    mirror = (Matrix.Translation(centre) @ Matrix.Diagonal((-1, -1, 1, 1))
              @ Matrix.Translation(-centre))
    for case in a.cases:
        for k in "ab":
            reference = shoot(case, k, case + "_reference", visible=False)
            if not reference.min() > 0.05:
                raise RuntimeError(f"wall {k} is not evenly lit without the sculpture")
            lit = {case: shoot(case, k, case)}
            if case == "main":  # controls that MUST score badly
                lit["control_mirror"] = shoot(case, k, "control_mirror", mirror)
                lit["control_half_voxel"] = shoot(case, k, "control_half_voxel", Matrix.Translation(
                    Vector((1, 1, 0)) * manifest["grid"]["spacing_m"] * 0.5))
                lit["control_absent"] = shoot(case, k, "control_absent", visible=False)
            for name, img in lit.items():
                np.save(out / f"{name}_{k}.npy", (img / reference).astype(np.float32))
    (out / "render_log.json").write_text(json.dumps(log, indent=2), encoding="utf-8")
    print("SHADOW_VALIDATION done on", device)


main()
