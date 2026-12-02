"""Command line: python -m lula reconstruct artworks/uhuru_freedom/config.json"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

from . import build, morph, shadow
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
    bld = sub.add_parser("build", help="reconstruct, then export and validate the variants")
    bld.add_argument("config", type=Path)
    bld.add_argument("--only", nargs="+", help="variant names")
    bld.add_argument("--out", type=Path)
    shd = sub.add_parser("score-shadow", help="score Blender shadow renders")
    shd.add_argument("build_dir", type=Path)
    shd.add_argument("variant")
    mor = sub.add_parser("morph", help="match the pieces of two built artworks")
    mor.add_argument("source", type=Path, help="build folder")
    mor.add_argument("target", type=Path, help="build folder")
    mor.add_argument("--variant", default="crystals")
    web_p = sub.add_parser("export-web", help="copy verified artworks to exhibition/public/data")
    web_p.add_argument("builds", nargs="+", type=Path, help="build folders, in gallery order")
    args = p.parse_args(argv)
    if args.cmd == "export-web":
        from . import web
        index = web.export(args.builds)
        print(f"exported {len(index['artworks'])} artworks and {len(index['morphs'])} morphs")
        return 0
    if args.cmd == "morph":
        plan = morph.write(args.source, args.target, args.variant)
        print(f"{plan['source']} -> {plan['target']}: {plan['summary']}")
        return 0
    if args.cmd == "score-shadow":
        record = shadow.evaluate(args.build_dir, args.variant)
        shadow.report(record)
        return 0 if record["accepted"] else 2
    if args.cmd == "build":
        manifest = build.build(args.config, args.only, args.out)
        report(manifest)
        build.report(manifest)
        return 0 if all(v["accepted"] for v in manifest["geometry_variants"].values()) else 2
    configs = args.configs or sorted((REPO / "artworks").glob("*/config.json"))
    if args.out and len(configs) != 1:
        p.error("--out needs exactly one config")
    for c in configs:
        report(run(c, args.out))
    return 0


if __name__ == "__main__":
    sys.exit(main())
