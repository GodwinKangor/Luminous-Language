"""Helpers shared by the Blender scripts. Runs in Blender's own Python."""
import sys
from pathlib import Path

import bpy
from mathutils import Vector


def script_args():
    return sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def use_gpu():
    """Cycles on OptiX, else CUDA, else CPU. Returns the backend name."""
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "CUDA"):
        try:
            prefs.compute_device_type = kind
        except TypeError:
            continue
        prefs.refresh_devices()
        if any(d.type == kind for d in prefs.devices):
            for d in prefs.devices:
                d.use = d.type == kind
            sc.cycles.device = "GPU"
            return kind
    sc.cycles.device = "CPU"
    return "CPU"


def import_mesh(path: Path):
    """Import one PLY (Z up) or GLB (Y up) and return its object."""
    before = set(bpy.data.objects)
    if path.suffix == ".ply":
        bpy.ops.wm.ply_import(filepath=str(path), forward_axis="Y", up_axis="Z")
    else:
        bpy.ops.import_scene.gltf(filepath=str(path))
    new = [o for o in bpy.data.objects if o not in before and o.type == "MESH"]
    if not new:
        raise RuntimeError(f"{path.name}: no mesh imported")
    if len(new) > 1:  # one object per piece: join, keeping world positions
        for o in bpy.data.objects:
            o.select_set(o in new)
        bpy.context.view_layer.objects.active = new[0]
        with bpy.context.temp_override(selected_editable_objects=new, active_object=new[0]):
            bpy.ops.object.join()
        new = [new[0]]
    bpy.context.view_layer.update()
    return new[0]


def matte(name, rgb, roughness=1.0):
    """Opaque matte Principled BSDF."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = roughness
    b.inputs["Specular IOR Level"].default_value = 0.0
    return m


def set_material(ob, material):
    ob.data.materials.clear()
    ob.data.materials.append(material)


def quad(name, centre, right, up, width, height, material):
    """Rectangle spanned by unit vectors right and up, facing right x up."""
    c, r, u = Vector(centre), Vector(right) * width / 2, Vector(up) * height / 2
    me = bpy.data.meshes.new(name)
    me.from_pydata([c - r - u, c + r - u, c + r + u, c - r + u], [], [(0, 1, 2, 3)])
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    set_material(ob, material)
    return ob


def sun(name, direction, degrees, energy):
    import math
    ob = bpy.data.objects.new(name, bpy.data.lights.new(name, "SUN"))
    ob.data.energy, ob.data.angle = energy, math.radians(degrees)
    ob.rotation_euler = Vector(direction).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(ob)
    return ob


def world(strength):
    w = bpy.data.worlds.new("world")
    w.use_nodes = True
    bg = w.node_tree.nodes["Background"]
    bg.inputs[0].default_value, bg.inputs[1].default_value = (1, 1, 1, 1), strength
    bpy.context.scene.world = w
    return bg
