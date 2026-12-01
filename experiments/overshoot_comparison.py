"""Compare overshoot="keep" and "clip" against the font as drawn.

IoU against a clipped target would always be 1.0, which hides the change. So both
modes are also scored against the same unclipped reference masks.
Run: .venv/Scripts/python.exe experiments/overshoot_comparison.py
"""
import numpy as np

from lula.hull import feasibility
from lula.metrics import compare
from lula.pipeline import reconstruct
from lula.typography import TypeSettings, rasterize_pair

for pair in (("UHURU", "FREEDOM"), ("TUMAINI", "HOPE"), ("UPENDO", "LOVE")):
    *ref, keep = rasterize_pair(*pair, TypeSettings(cap_rows=128))
    for mode in ("keep", "clip"):
        *m, rec = rasterize_pair(*pair, TypeSettings(cap_rows=128, overshoot=mode))
        r = reconstruct(*m, {"spacing_m": 0.005})
        top, below = (keep["rows_above_cap"], keep["rows_below_baseline"]) if mode == "clip" else (0, 0)
        line = []
        for k, full in zip("ab", ref):
            p = np.pad(r["projection"][k], ((top, below), (0, 0)))
            assert p.shape == full.shape, "column trim differs between modes"
            line.append(f"own {r['metrics'][k]['iou']:.4f} vs font {compare(full, p)['iou']:.4f}")
        ok = all(w["topology_preserved"] for w in rec["words"])
        print(f"{pair[0]}/{pair[1]} {mode}: A {line[0]} | B {line[1]} | "
              f"feasible {feasibility(*m)['feasible']} | topology {ok} | "
              f"clipped px {[w['pixels_clipped'] for w in rec['words']]}")
