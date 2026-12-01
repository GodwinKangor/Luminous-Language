"""Measure hull time, projection time and peak memory against cap_rows.

Run: .venv/Scripts/python.exe experiments/profile_resolution.py
Each row runs in a fresh process so peak working-set numbers do not mix.
"""
import ctypes
import json
import subprocess
import sys
import time
from ctypes import wintypes


def peak_mib():
    class Counters(ctypes.Structure):
        _fields_ = [("cb", wintypes.DWORD), ("faults", wintypes.DWORD)] + [
            (n, ctypes.c_size_t) for n in ("peak_ws", "ws", "a", "b", "c", "d", "pf", "peak_pf")]
    c = Counters()
    c.cb = ctypes.sizeof(c)
    k = ctypes.WinDLL("kernel32")
    k.GetCurrentProcess.restype = wintypes.HANDLE
    f = k.K32GetProcessMemoryInfo
    f.argtypes = [wintypes.HANDLE, ctypes.c_void_p, wintypes.DWORD]
    if not f(k.GetCurrentProcess(), ctypes.byref(c), c.cb):
        raise ctypes.WinError()
    return round(c.peak_ws / 2**20)


def one(a, b, cap):
    from lula.hull import build_hull, make_frames, project, project_world
    from lula.typography import TypeSettings, rasterize_pair
    t0 = time.perf_counter()
    ma, mb, rec = rasterize_pair(a, b, TypeSettings(cap_rows=cap))
    t1 = time.perf_counter()
    _, fa, fb = make_frames(ma, mb)
    v = build_hull(ma, mb, fa, fb)
    t2 = time.perf_counter()
    pa, pb = project(v, fa), project(v, fb)
    t3 = time.perf_counter()
    assert (project_world(v, fa) == pa).all() and (project_world(v, fb) == pb).all()
    t4 = time.perf_counter()
    return {"words": f"{a}/{b}", "cap_rows": cap, "shape": v.shape, "cells": v.size,
            "occupied": int(v.sum()), "raster_s": round(t1 - t0, 2), "hull_s": round(t2 - t1, 4),
            "project_s": round(t3 - t2, 3), "world_check_s": round(t4 - t3, 2),
            "peak_mib": peak_mib(),
            "topology_ok": all(w["topology_preserved"] for w in rec["words"])}


if __name__ == "__main__":
    if len(sys.argv) == 4:
        print(json.dumps(one(sys.argv[1], sys.argv[2], int(sys.argv[3]))))
    else:
        for cap in (64, 128, 192):
            subprocess.run([sys.executable, __file__, "UHURU", "FREEDOM", str(cap)], check=True)
