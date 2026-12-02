"""Check that exported meshes import into Blender correctly, then render clay previews.

Art-direction aid only. No walls and no projection lights, so this says nothing
about shadows. Run through scripts/variant_preview.ps1.
"""
import argparse
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from lula_blender import import_mesh, use_gpu


def args_():
    argv = sys.argv[sys.argv.index("--") + 1:]
    p = argparse.ArgumentParser()
    p.add_argument("--build", type=Path, required=True)
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--samples", type=int, default=48)
    return p.parse_args(argv)


def stats(ob):
    """Bounds, signed volume and centroid of area in Blender world space."""
    ob.data.calc_loop_triangles()
    pts = [ob.matrix_world @ v.co for v in ob.data.vertices]
    vol = 0.0
    for t in ob.data.loop_triangles:
        a, b, c = (pts[i] for i in t.vertices)
        vol += a.dot(b.cross(c)) / 6
    lo = [min(p[i] for p in pts) for i in range(3)]
    hi = [max(p[i] for p in pts) for i in range(3)]
    return {"min": lo, "max": hi, "volume": vol,
            "triangles": len(ob.data.loop_triangles),
            "mean_vertex": [sum(p[i] for p in pts) / len(pts) for i in range(3)]}


def same(a, b, tol):
    return (all(abs(x - y) < tol for k in ("min", "max", "mean_vertex")
                for x, y in zip(a[k], b[k])) and a["triangles"] == b["triangles"])


def studio(samples):
    sc = bpy.context.scene
    print("PREVIEW_DEVICE", use_gpu())
    sc.cycles.samples, sc.cycles.use_denoising = samples, True
    sc.render.resolution_x, sc.render.resolution_y = 1280, 720
    sc.render.image_settings.file_format = "PNG"
    sc.view_settings.view_transform = "AgX"
    w = bpy.data.worlds.new("w")
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (.9, .95, 1, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.35
    sc.world = w
    sun = bpy.data.objects.new("key", bpy.data.lights.new("key", "SUN"))
    sun.data.energy, sun.data.angle = 3, math.radians(3)
    sun.rotation_euler = (math.radians(40), math.radians(10), math.radians(20))
    sc.collection.objects.link(sun)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.lens = 50
    sc.collection.objects.link(cam)
    sc.camera = cam
    return cam


def main():
    a = args_()
    a.out.mkdir(parents=True, exist_ok=True)
    manifest = json.loads((a.build / "manifest.json").read_text(encoding="utf-8"))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    cam = studio(a.samples)
    clay = bpy.data.materials.new("clay")
    clay.use_nodes = True
    bsdf = clay.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (.35, .34, .32, 1)
    bsdf.inputs["Roughness"].default_value = .75
    lo, hi = (Vector(manifest["grid"][k]) for k in ("bounds_min_m", "bounds_max_m"))
    centre, size = (lo + hi) / 2, (hi - lo).length
    report, ok = {}, True
    for name, rec in manifest["geometry_variants"].items():
        if not rec["accepted"]:
            continue
        ply = import_mesh(a.build / "variants" / rec["files"]["ply"])
        glb = import_mesh(a.build / "variants" / rec["files"]["glb"])
        sp, sg = stats(ply), stats(glb)
        smooth = sum(p.use_smooth for p in glb.data.polygons)
        vol_ok = all(abs(s["volume"] / rec["mesh_volume_m3"] - 1) < 1e-3 for s in (sp, sg))
        good = (same(sp, sg, 1e-4) and vol_ok and sp["triangles"] == rec["triangles"]
                and all(sp["min"][i] > lo[i] - .01 and sp["max"][i] < hi[i] + .01 for i in range(3)))
        ok &= good
        report[name] = {"import_ok": good, "ply": sp, "glb": sg, "glb_smooth_faces": smooth}
        bpy.data.objects.remove(glb)
        ply.data.materials.clear()
        ply.data.materials.append(clay)
        # Oblique view from the gallery corner, then from well above.
        for view, d in (("corner", Vector((1, -1, .45))), ("high", Vector((.55, -1, 1.5)))):
            cam.location = centre + d.normalized() * size * 1.75
            cam.rotation_euler = (centre - cam.location).to_track_quat("-Z", "Y").to_euler()
            bpy.context.scene.render.filepath = str(a.out / f"{manifest['id']}_{name}_{view}.png")
            bpy.ops.render.render(write_still=True)
        bpy.data.objects.remove(ply)
    (a.build / "blender_import.json").write_text(json.dumps(
        {"blender": bpy.app.version_string, "variants": report}, indent=2), encoding="utf-8")
    for n, r in report.items():
        print("IMPORT", n, "OK" if r["import_ok"] else "FAILED")
    if not ok:
        raise RuntimeError("a mesh did not import as exported")


main()
