import numpy as np
import pytest

from lula import hull
from lula.hull import build_hull, feasibility, make_frames, project, project_world
from lula.metrics import compare
from lula.pipeline import reconstruct
from lula.synthetic import BAR, CASES, F, FLAG, RING
from lula.typography import topology

CFG = {"spacing_m": 1.0}


def test_matches_brute_force_definition():
    rng = np.random.default_rng(7)
    a, b = rng.random((5, 4)) > 0.5, rng.random((5, 3)) > 0.5
    _, fa, fb = make_frames(a, b)  # +Y / -X: columns run along +x and +y
    v = build_hull(a, b, fa, fb)
    for x in range(4):
        for y in range(3):
            for z in range(5):
                assert v[x, y, z] == (a[4 - z, x] and b[4 - z, y])


def test_hull_is_maximal():
    """Adding any other voxel puts shadow where a target has none."""
    _, fa, fb = make_frames(F, FLAG)
    v = build_hull(F, FLAG, fa, fb)
    for idx in np.argwhere(~v):
        w = v.copy()
        w[tuple(idx)] = True
        assert (project(w, fa) & ~F).any() or (project(w, fb) & ~FLAG).any()


@pytest.mark.parametrize("case", ["asymmetric", "holes"])
def test_compatible_shapes_are_exact(case):
    r = reconstruct(*CASES[case], CFG)
    assert r["feasibility"]["feasible"]
    for k in "ab":
        assert r["metrics"][k]["iou"] == 1.0


def test_hole_and_island_survive_projection():
    assert topology(RING) == {"components": 2, "holes": 1}
    r = reconstruct(RING, FLAG, CFG)
    assert topology(r["projection"]["a"]) == {"components": 2, "holes": 1}


def test_incompatible_rows_are_reported_not_hidden():
    r = reconstruct(F, BAR, CFG)
    f = r["feasibility"]
    assert (f["rows_only_in_a"], f["rows_only_in_b"]) == ([0, 6], [])
    assert f["infeasible_pixels_a"] == 6  # 5 in the top row of F, 1 in the bottom
    assert r["metrics"]["a"]["fn"] == 6 and r["metrics"]["a"]["fp"] == 0
    assert r["metrics"]["a"]["iou"] == pytest.approx(8 / 14)


def test_infeasible_pixels_equal_false_negatives_on_random_masks():
    rng = np.random.default_rng(3)
    for _ in range(50):
        h, wa, wb = rng.integers(1, 9, 3)
        a, b = rng.random((h, wa)) > 0.8, rng.random((h, wb)) > 0.8
        r = reconstruct(a, b, CFG)
        for k in "ab":
            assert r["metrics"][k]["fp"] == 0
            assert r["metrics"][k]["fn"] == r["feasibility"][f"infeasible_pixels_{k}"]


def test_empty_mask_gives_empty_volume_and_undefined_precision():
    r = reconstruct(*CASES["empty"], CFG)
    assert not r["volume"].any()
    assert r["metrics"]["b"]["iou"] is None  # nothing to compare: not a perfect score
    assert r["metrics"]["a"]["iou"] == 0.0 and r["metrics"]["a"]["precision"] is None
    assert r["feasibility"]["infeasible_pixels_a"] == F.sum()


def test_unequal_widths_and_height_mismatch():
    r = reconstruct(np.ones((4, 2), bool), np.ones((4, 11), bool), CFG)
    assert r["volume"].shape == (2, 11, 4)
    with pytest.raises(ValueError, match="vertical size"):
        make_frames(np.ones((4, 2), bool), np.ones((5, 2), bool))


@pytest.mark.parametrize("bad", [np.zeros((0, 3)), np.zeros((2, 2, 2)), np.full((2, 2), 128)])
def test_invalid_masks_rejected(bad):
    with pytest.raises(ValueError):
        hull.as_mask(bad)


def test_memory_guard(monkeypatch):
    monkeypatch.setattr(hull, "MAX_VOXELS", 10)
    _, fa, fb = make_frames(F, FLAG)
    with pytest.raises(MemoryError):
        build_hull(F, FLAG, fa, fb)


@pytest.mark.parametrize("damage", [
    lambda v: np.zeros_like(v), lambda v: np.ones_like(v), lambda v: v[::-1],
    lambda v: v[:, ::-1], lambda v: v[:, :, ::-1], lambda v: np.roll(v, 1, 0),
    lambda v: np.roll(v, 1, 2)])
def test_replaced_or_transformed_geometry_is_detected(damage):
    """Both shadows matching must be a property of THIS geometry."""
    _, fa, fb = make_frames(F, FLAG)
    v = damage(build_hull(F, FLAG, fa, fb))
    scores = [compare(F, project_world(v, fa))["iou"],
              compare(FLAG, project_world(v, fb))["iou"]]
    assert min(scores) < 1.0


def test_metrics_known_values():
    t = np.array([[1, 1, 0, 0]], bool)
    p = np.array([[1, 0, 1, 0]], bool)
    assert compare(t, p) == {"iou": 1 / 3, "precision": 0.5, "recall": 0.5,
                             "tp": 1, "fp": 1, "fn": 1}
    with pytest.raises(ValueError):
        compare(t, p.T)
