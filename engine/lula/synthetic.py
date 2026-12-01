"""Synthetic masks with known answers. Asymmetric in both axes on purpose."""
from __future__ import annotations

import numpy as np


def parse(art: str) -> np.ndarray:
    lines = art.strip().splitlines()
    w = max(len(line) for line in lines)
    return np.array([[c == "#" for c in line.ljust(w, ".")] for line in lines])


F = parse("""
#####
#....
####.
#....
#....
#....
#....
""")

# Differs from F and from each of its own mirror images.
FLAG = parse("""
#........
##.......
####.....
#######..
#........
#......##
#......##
""")

# An enclosed ring with an island in the middle.
RING = parse("""
.#####.
##...##
#.....#
#..#..#
#.....#
##...##
.#####.
""")

# Rows 0 and 6 are empty, so it is incompatible with F.
BAR = parse("""
.....
####.
####.
####.
####.
####.
.....
""")

CASES = {"asymmetric": (F, FLAG), "holes": (RING, FLAG),
         "incompatible": (F, BAR), "empty": (F, np.zeros((7, 4), bool))}
