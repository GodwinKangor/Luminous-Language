"""First gallery-corner views: one sculpture, two walls, light A, light B, then both.

A look test, separate from the measuring scene. Sculpture, walls and light directions
come from the manifest; nothing moves between the three images except which Sun is on.
Also saves a .blend for manual art direction.
"""
import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import bpy
from mathutils import Vector

import lula_blender as lb

p = argparse.ArgumentParser()
p.add_argument("--build", type=Path, required=True)
p.add_argument("--variant", required=True)
p.add_argument("--out", type=Path, required=True)
p.add_argument("--samples", type=int, default=128)
a = p.parse_args(lb.script_args())
a.out.mkdir(parents=True, exist_ok=True)
manifest = json.loads((a.build / "manifest.json").read_text(encoding="utf-8"))
record = manifest["geometry_variants"][a.variant]

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
device = lb.use_gpu()
sc.cycles.samples, sc.cycles.use_denoising, sc.cycles.seed = a.samples, True, 0
sc.cycles.max_bounces, sc.cycles.diffuse_bounces = 6, 4
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = 1920, 1080, 100
sc.render.image_settings.file_format = "PNG"
sc.view_settings.view_transform = "AgX"
lb.world(0.015)

plaster = lb.matte("plaster", (.78, .76, .73))
sculpture = lb.import_mesh(a.build / "variants" / record["files"]["ply"])
sculpture.name = "sculpture"
lb.set_material(sculpture, lb.matte("charcoal", (.06, .06, .065), .8))

pa, pb = (Vector(manifest["projections"][k]["wall"]["point"]) for k in "ab")
corner = Vector((pb.x, pa.y, 0))
height, reach = 4.2, 14.0
up = Vector((0, 0, 1))
# The two walls meet at `corner`; the room is open towards +x and -y, where light enters.
lb.quad("wall_a", corner + Vector((reach / 2, 0, height / 2)), (1, 0, 0), up, reach, height, plaster)
lb.quad("wall_b", corner + Vector((0, -reach / 2, height / 2)), (0, 1, 0), up, reach, height, plaster)
lb.quad("floor", corner + Vector((reach / 2, -reach / 2, 0)), (1, 0, 0), (0, 1, 0), reach, reach,
        lb.matte("floor", (.22, .21, .2)))
suns = {}
for k, colour in (("a", (1, .86, .68)), ("b", (.74, .85, 1))):
    suns[k] = lb.sun("sun_" + k, manifest["projections"][k]["light_direction"], 0.1, 3.0)
    suns[k].data.color = colour

lo, hi = (Vector(manifest["grid"][k]) for k in ("bounds_min_m", "bounds_max_m"))
target = (lo + hi) / 2 + Vector((-.9, .9, -.15))
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
cam.data.lens = 32
cam.location = target + Vector((1, -1, .62)).normalized() * 9.6
cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
sc.collection.objects.link(cam)
sc.camera = cam

stem = f"{manifest['id']}_{a.variant}_corner"
for name, on in (("light_a", "a"), ("light_b", "b"), ("both", "ab")):
    for k in "ab":
        suns[k].hide_render = k not in on
    sc.render.filepath = str(a.out / f"{stem}_{name}.png")
    bpy.ops.render.render(write_still=True)
bpy.ops.wm.save_as_mainfile(filepath=str(a.out / f"{stem}.blend"))
print("CORNER_PREVIEW done on", device)
