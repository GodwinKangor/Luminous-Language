"""Match the pieces of one built artwork to the pieces of another.

Both artworks share one room, so piece centres are comparable. A minimum total
squared travel matching pairs as many pieces as possible. When the counts differ,
each extra piece is paired with the nearest piece on the other side, so it appears
to split off from it or merge into it. Nothing is created or lost without a partner.

The plan is data only. Playback (paths, timing, shape cross-fade) belongs to the viewer.
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from scipy.optimize import linear_sum_assignment


def plan(source: list[dict], target: list[dict]) -> list[dict]:
    """Moves between two piece lists, each piece carrying "node" and "centre_m"."""
    if not source or not target:
        raise ValueError("both artworks need at least one piece")
    a = np.array([p["centre_m"] for p in source])
    b = np.array([p["centre_m"] for p in target])
    cost = ((a[:, None] - b[None]) ** 2).sum(-1)
    rows, cols = linear_sum_assignment(cost)
    moves = [{"from": source[i]["node"], "to": target[j]["node"], "kind": "move",
              "distance_m": float(np.sqrt(cost[i, j]))} for i, j in zip(rows, cols)]
    for i in sorted(set(range(len(source))) - set(rows)):
        j = int(np.argmin(cost[i]))
        moves.append({"from": source[i]["node"], "to": target[j]["node"], "kind": "merge",
                      "distance_m": float(np.sqrt(cost[i, j]))})
    for j in sorted(set(range(len(target))) - set(cols)):
        i = int(np.argmin(cost[:, j]))
        moves.append({"from": source[i]["node"], "to": target[j]["node"], "kind": "split",
                      "distance_m": float(np.sqrt(cost[i, j]))})
    return moves


def _pieces(build_dir: Path, variant: str):
    m = json.loads((Path(build_dir) / "manifest.json").read_text(encoding="utf-8"))
    rec = m["geometry_variants"].get(variant)
    if not rec or "piece_list" not in rec:
        raise ValueError(f"{build_dir}: variant {variant!r} has no pieces; build it first")
    if not rec["accepted"]:
        raise ValueError(f"{build_dir}: variant {variant!r} was rejected")
    return m, rec


def write(source_dir: Path, target_dir: Path, variant: str = "crystals") -> dict:
    ms, rs = _pieces(source_dir, variant)
    mt, rt = _pieces(target_dir, variant)
    for k in "ab":
        if ms["projections"][k]["wall"] != mt["projections"][k]["wall"] and \
                ms["config"].get("walls_m") != mt["config"].get("walls_m"):
            raise ValueError("the artworks are not in the same room (walls_m differs)")
    moves = plan(rs["piece_list"], rt["piece_list"])
    kinds = {k: sum(m["kind"] == k for m in moves) for k in ("move", "merge", "split")}
    out = {"source": ms["id"], "target": mt["id"], "variant": variant,
           "source_glb_sha256": rs["sha256"]["glb"], "target_glb_sha256": rt["sha256"]["glb"],
           "summary": {**kinds, "mean_distance_m": round(float(np.mean(
               [m["distance_m"] for m in moves])), 4)}, "moves": moves}
    path = Path(source_dir) / f"morph_to_{mt['id']}.json"
    path.write_text(json.dumps(out, indent=1) + "\n", encoding="utf-8")
    return out
