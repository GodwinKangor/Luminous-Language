"""Coordinate conventions. Expected values are worked out by hand, not by the engine."""
import numpy as np
import pytest

from lula.frames import Frame, Grid
from lula.hull import build_hull, make_frames, project, project_world
from lula.synthetic import F, FLAG

COMBOS = [(a, b) for a in ("+Y", "-Y") for b in ("+X", "-X")]


@pytest.mark.parametrize("m", [F, FLAG])
def test_synthetic_shapes_detect_every_flip(m):
    for t in (m[::-1], m[:, ::-1], m[::-1, ::-1]):
        assert not np.array_equal(m, t)


@pytest.mark.parametrize("direction,right", [
    ("+Y", (1, 0, 0)), ("-Y", (-1, 0, 0)), ("-X", (0, 1, 0)), ("+X", (0, -1, 0))])
def test_viewer_right_hand(direction, right):
    f = Frame(direction, Grid.centered((2, 3, 4), 1.0))
    np.testing.assert_array_equal(f.u, right)
    # (right, up, toward viewer) must be a right-handed basis.
    np.testing.assert_array_equal(np.cross(f.u, (0, 0, 1)), -f.d)


@pytest.mark.parametrize("direction,corner", [
    # World centre of the voxel seen at the TOP LEFT of the wall; None = any depth.
    ("+Y", (-0.75, None, 11.75)), ("-Y", (0.75, None, 11.75)),
    ("-X", (None, -1.25, 11.75)), ("+X", (None, 1.25, 11.75))])
def test_top_left_pixel_world_position(direction, corner):
    f = Frame(direction, Grid.centered((4, 6, 4), 0.5, z_min=10.0))
    p = [0.123 if c is None else c for c in corner]
    np.testing.assert_allclose(f.world_to_mask(p), [[0, 0]], atol=1e-12)


def test_matrix_is_pixel_centred_and_scaled():
    f = Frame("+Y", Grid((4, 6, 4), 0.5, (0, 0, 0)))
    # Lower-left corner of the grid is half a pixel outside the lower-left centre.
    np.testing.assert_allclose(f.world_to_mask((0, 0, 0)), [[3.5, -0.5]])
    np.testing.assert_allclose(f.world_to_mask((2, 0, 2)), [[-0.5, 3.5]])


@pytest.mark.parametrize("da,db,ix,iy", [
    ("+Y", "-X", 0, 0), ("-Y", "-X", 2, 0), ("+Y", "+X", 0, 3), ("-Y", "+X", 2, 3)])
def test_single_top_left_pixel_places_expected_voxel(da, db, ix, iy):
    a, b = np.zeros((5, 3), bool), np.zeros((5, 4), bool)
    a[0, 0] = b[0, 0] = True
    _, fa, fb = make_frames(a, b, dir_a=da, dir_b=db)
    assert np.argwhere(build_hull(a, b, fa, fb)).tolist() == [[ix, iy, 4]]


@pytest.mark.parametrize("da,db", COMBOS)
def test_text_is_never_mirrored_for_any_light_side(da, db):
    _, fa, fb = make_frames(F, FLAG, 0.1, 1.0, da, db)
    v = build_hull(F, FLAG, fa, fb)
    for m, f in ((F, fa), (FLAG, fb)):
        np.testing.assert_array_equal(project(v, f), m)
        np.testing.assert_array_equal(project_world(v, f), m)


@pytest.mark.parametrize("direction", ["+X", "-X", "+Y", "-Y"])
def test_axis_round_trip_and_wall(direction):
    f = Frame(direction, Grid.centered((4, 6, 5), 0.5))
    m = np.random.default_rng(0).random(f.mask_shape) > 0.5
    np.testing.assert_array_equal(f.axes_to_mask(f.mask_to_axes(m)), m)
    w = f.wall(2.0)
    np.testing.assert_array_equal(w["normal"], -f.d)
    half = 1.0 if direction[1] == "X" else 1.5
    assert np.dot(w["point"], f.d) == pytest.approx(half + 2.0)


def test_lights_must_be_perpendicular_and_valid():
    with pytest.raises(ValueError):
        make_frames(F, FLAG, dir_a="+Y", dir_b="-Y")
    with pytest.raises(ValueError):
        make_frames(F, FLAG, dir_a="+Z")
    with pytest.raises(ValueError):
        Grid((1, 1, 0), 1.0, (0, 0, 0))
    with pytest.raises(ValueError):
        Grid((1, 1, 1), 0.0, (0, 0, 0))
