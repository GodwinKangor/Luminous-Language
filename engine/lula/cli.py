"""Command line: python -m lula reconstruct artworks/uhuru_freedom/config.json"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

from .pipeline import run
from .typography import REPO


def _fmt(v):
    return "undefined" if v is None else f"{v:.4f}"


def report(m: dict) -> None:
    f, s = m["feasibility"], m["grid"]["shape_xyz"]
    print(f"{m['id']}: grid {s[0]}x{s[1]}x{s[2]}, {m['volume']['occupied_voxels']:,} voxels")
    for k in "ab":
        x = m["metrics"]["occupancy_projection"][k]
        print(f"  {k.upper()}  IoU {_fmt(x['iou'])}  precision {_fmt(x['precision'])}  "
              f"recall {_fmt(x['recall'])}  FP {x['fp']}  FN {x['fn']}  "
              f"infeasible {f['infeasible_pixels_' + k]}/{f['target_pixels_' + k]}")
    for w in (m["typography"] or {}).get("words", []):
        if not w["topology_preserved"]:
            print(f"  TOPOLOGY CHANGED  {w['text']}: {w['holes']} holes / {w['components']} parts, "
                  f"font has {w['reference_topology']['holes']} / "
                  f"{w['reference_topology']['components']} (raise cap_rows)")
    if not f["feasible"]:
        print(f"  INFEASIBLE ROWS  only A: {f['rows_only_in_a']}  only B: {f['rows_only_in_b']}")


def main(argv=None) -> int:
    p = argparse.ArgumentParser(prog="lula")
    sub = p.add_subparsers(dest="cmd", required=True)
    rec = sub.add_parser("reconstruct", help="run one or more artwork configs")
    rec.add_argument("configs", nargs="*", type=Path, help="default: every artworks/*/config.json")
    rec.add_argument("--out", type=Path, help="output folder (single config only)")
    args = p.parse_args(argv)
    configs = args.configs or sorted((REPO / "artworks").glob("*/config.json"))
    if args.out and len(configs) != 1:
        p.error("--out needs exactly one config")
    for c in configs:
        report(run(c, args.out))
    return 0


if __name__ == "__main__":
    sys.exit(main())
