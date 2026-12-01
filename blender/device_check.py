"""Verify which Cycles backends really work on this machine.

Run through scripts/blender_preview.ps1 -DeviceCheck. Uses --factory-startup, so
user preferences are neither read nor saved. Renders one scene per backend and
samples nvidia-smi during each render, because Blender can silently fall back to
the CPU while the scene still says device = 'GPU'.
"""
import argparse
import json
import math
import subprocess
import sys
import threading
import time
from datetime import datetime, timezone
from pathlib import Path

import bpy


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--samples", type=int, default=256)
    p.add_argument("--width", type=int, default=1280)
    p.add_argument("--height", type=int, default=720)
    return p.parse_args(argv)


class GpuSampler:
    """Poll nvidia-smi for utilisation and memory while a render runs."""

    QUERY = ["nvidia-smi", "--query-gpu=utilization.gpu,memory.used",
             "--format=csv,noheader,nounits"]

    def __init__(self):
        self.rows, self._stop = [], threading.Event()

    def _read(self):
        try:
            out = subprocess.run(self.QUERY, capture_output=True, text=True, timeout=5).stdout
            return tuple(int(v) for v in out.strip().splitlines()[0].split(","))
        except Exception:
            return None

    def __enter__(self):
        def loop():
            while not self._stop.is_set():
                row = self._read()
                if row:
                    self.rows.append(row)
                self._stop.wait(0.1)
        self._t = threading.Thread(target=loop, daemon=True)
        self._t.start()
        return self

    def __exit__(self, *exc):
        self._stop.set()
        self._t.join()

    def summary(self):
        if not self.rows:
            return None
        return {"samples": len(self.rows),
                "peak_util_percent": max(r[0] for r in self.rows),
                "mean_util_percent": round(sum(r[0] for r in self.rows) / len(self.rows), 1),
                "peak_memory_mib": max(r[1] for r in self.rows)}


def build_scene(args):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    # 21 x 21 x 4 opaque cubes as one mesh, plus a floor.
    verts, faces = [], []
    quad = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    for x in range(-10, 11):
        for y in range(-10, 11):
            for z in range(4):
                b = len(verts)
                for c in [(0, 0, 0), (1, 0, 0), (1, 1, 0), (0, 1, 0),
                          (0, 0, 1), (1, 0, 1), (1, 1, 1), (0, 1, 1)]:
                    verts.append(((x + c[0] * .5) * .2, (y + c[1] * .5) * .2,
                                  .1 + (z + c[2] * .5) * .2))
                faces += [tuple(b + i for i in q) for q in quad]
    mesh = bpy.data.meshes.new("cubes")
    mesh.from_pydata(verts, [], faces)
    scene.collection.objects.link(bpy.data.objects.new("cubes", mesh))
    fm = bpy.data.meshes.new("floor")
    fm.from_pydata([(-6, -6, 0), (6, -6, 0), (6, 6, 0), (-6, 6, 0)], [], [(0, 1, 2, 3)])
    scene.collection.objects.link(bpy.data.objects.new("floor", fm))
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy, sun.angle = 3.0, math.radians(0.1)
    sun_ob = bpy.data.objects.new("sun", sun)
    sun_ob.rotation_euler = (math.radians(50), 0, math.radians(30))
    scene.collection.objects.link(sun_ob)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.location, cam.rotation_euler = (0, -8, 5), (math.radians(60), 0, 0)
    scene.collection.objects.link(cam)
    scene.camera = cam
    scene.render.engine = "CYCLES"
    scene.cycles.samples = args.samples
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.seed = 0
    scene.render.resolution_x, scene.render.resolution_y = args.width, args.height
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    return scene


def main():
    args = parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    scene = build_scene(args)
    prefs = bpy.context.preferences.addons["cycles"].preferences
    report = {"utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
              "blender": bpy.app.version_string,
              "resolution": [args.width, args.height], "samples": args.samples,
              "results": []}
    for backend in ("OPTIX", "CUDA", "CPU"):
        entry = {"backend": backend}
        report["results"].append(entry)
        try:
            if backend == "CPU":
                prefs.compute_device_type = "NONE"
                scene.cycles.device = "CPU"
                entry["devices"] = [d.name for d in prefs.devices if d.type == "CPU"]
            else:
                prefs.compute_device_type = backend
                prefs.refresh_devices()
                for d in prefs.devices:
                    d.use = d.type == backend       # GPU only, never GPU + CPU
                entry["devices"] = [d.name for d in prefs.devices if d.use]
                if not entry["devices"]:
                    raise RuntimeError("no device of this type")
                scene.cycles.device = "GPU"
            # First GPU render may compile/load kernels, so time the second one.
            for label in ("warmup", "timed"):
                path = args.out / f"device_{backend.lower()}.png"
                scene.render.filepath = str(path)
                with GpuSampler() as gpu:
                    t = time.perf_counter()
                    bpy.ops.render.render(write_still=True)
                    entry[f"{label}_seconds"] = round(time.perf_counter() - t, 2)
                entry["gpu_during_" + label] = gpu.summary()
            entry["ok"] = path.exists()
        except Exception as exc:
            entry["ok"], entry["error"] = False, str(exc)
    (args.out / "device_check.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print("DEVICE_CHECK " + json.dumps(report))


main()
