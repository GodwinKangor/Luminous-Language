"""Cross-check the TypeScript engine with the Python silhouette validator.

The TypeScript tests (exhibition: npm test) write their UPENDO / LOVE facets to
exhibition/test-output. This test rebuilds them as triangles with the Python
code and requires both shadows to match the masks exactly. Skipped when the
TypeScript tests have not been run.
"""
import json

import numpy as np
import pytest

from lula import mesh, pieces
from lula.hull import make_frames
from lula.pipeline import load_mask
from lula.typography import REPO

PRISMS = REPO / "exhibition/test-output/upendo_love_prisms.json"
MASKS = REPO / "exhibition/test-fixtures/upendo_love_masks.json"


def masks():
    j = json.loads(MASKS.read_text())
    return [np.array([c == "1" for c in j[k]["ink"]]).reshape(j[k]["rows"], j[k]["cols"]) for k in "ab"]


@pytest.mark.skipif(not PRISMS.exists(), reason="run the TypeScript tests first")
def test_typescript_facets_cast_exact_shadows():
    a, b = masks()
    grid, fa, fb = make_frames(a, b, 0.005, 1.0)
    prisms = [(p["z0"], p["z1"], [tuple(c) for c in p["quad"]]) for p in json.loads(PRISMS.read_text())]
    m = mesh_from(prisms, grid)
    assert m.is_watertight
    for mask, f in ((a, fa), (b, fb)):
        s = mesh.silhouette(m, f.matrix(), f.mask_shape, 4)
        assert np.array_equal(s, mask.repeat(4, 0).repeat(4, 1))


def mesh_from(prisms, grid):
    return pieces.prism_mesh(prisms, grid)


def test_fixture_matches_the_build():
    build = REPO / "artworks/upendo_love/build"
    if not (build / "mask_a.png").exists():
        pytest.skip("build upendo_love first")
    a, b = masks()
    assert np.array_equal(a, load_mask(build / "mask_a.png"))
    assert np.array_equal(b, load_mask(build / "mask_b.png"))
