import json
import struct
from collections import Counter

import numpy as np
import pytest
import trimesh

from lula import build, mesh
from lula.frames import Grid
from lula.hull import build_hull, make_frames
from lula.metrics import compare
from lula.synthetic import F, FLAG, RING
from lula.typography import REPO

FIXTURE = REPO / "artworks/fixture_asymmetric/config.json"


def exposed_area(v):
    p = np.pad(v, 1).astype(int)
    return sum(np.abs(np.diff(p, axis=k)).sum() for k in range(3))


def iou(m, mask, frame, ss=4):
    return compare(mask.repeat(ss, 0).repeat(ss, 1),
                   mesh.silhouette(m, frame.matrix(), frame.mask_shape, ss))["iou"]


@pytest.fixture(scope="module")
def scene():
    grid, fa, fb = make_frames(F, FLAG, 0.1, 1.0)
    v = build_hull(F, FLAG, fa, fb)
    return grid, fa, fb, v, mesh.block_mesh(v, grid)


def test_rectangles_partition_random_masks():
    rng = np.random.default_rng(0)
    for p in (0.2, 0.5, 0.9):
        m = rng.random((13, 17)) < p
        hits = np.zeros(m.shape, int)
        for r0, r1, c0, c1 in mesh.rectangles(m):
            hits[r0:r1, c0:c1] += 1
        np.testing.assert_array_equal(hits, m.astype(int))
    assert len(mesh.rectangles(np.ones((5, 8), bool))) == 1


def test_single_voxel_is_an_outward_cube():
    m = mesh.block_mesh(np.ones((1, 1, 1), bool), Grid((1, 1, 1), 2.0, (10, 20, 30)))
    assert (len(m.vertices), len(m.faces)) == (8, 12)
    np.testing.assert_allclose(m.bounds, [[10, 20, 30], [12, 22, 32]])
    assert mesh.signed_volume(m) == pytest.approx(8)
    outward = np.einsum("ij,ij->i", m.face_normals, m.triangles_center - (11, 21, 31))
    assert (outward > 0).all()


@pytest.mark.parametrize("merge", [True, False])
def test_random_volumes_have_exact_volume_and_area(merge):
    rng = np.random.default_rng(1)
    for p in (0.1, 0.5, 0.95):
        v = rng.random((6, 7, 8)) < p
        m = mesh.block_mesh(v, Grid((6, 7, 8), 0.5, (1, -2, 3)), merge)
        assert mesh.signed_volume(m) == pytest.approx(v.sum() * 0.125)
        assert m.area == pytest.approx(exposed_area(v) * 0.25)  # so no internal faces


def test_unmerged_mesh_is_closed():
    v = np.random.default_rng(2).random((5, 5, 5)) < 0.5
    m = mesh.block_mesh(v, Grid((5, 5, 5), 1.0, (0, 0, 0)), merge=False)
    e = Counter(map(tuple, np.concatenate([m.faces[:, [0, 1]], m.faces[:, [1, 2]],
                                           m.faces[:, [2, 0]]])))
    assert all(e[(b, a)] == n for (a, b), n in e.items())


def test_silhouette_matches_both_words(scene):
    _, fa, fb, _, m = scene
    assert iou(m, F, fa) == 1.0 and iou(m, FLAG, fb) == 1.0


@pytest.mark.parametrize("ss", [1, 2, 5])
def test_silhouette_keeps_holes(ss):
    grid, fa, fb = make_frames(RING, FLAG, 0.1)
    m = mesh.block_mesh(build_hull(RING, FLAG, fa, fb), grid)
    assert iou(m, RING, fa, ss) == 1.0


def test_silhouette_of_a_known_triangle():
    """Right triangle, legs of 4 units: 4x4 pixel grid, 1 sample per pixel centre.
    Centres (col+.5, row+.5) are inside when col + row + 1 <= 4."""
    m = trimesh.Trimesh([[0, 0, 4], [4, 0, 4], [0, 0, 0]], [[0, 1, 2]], process=False)
    _, fa, _ = make_frames(np.ones((4, 4), bool), np.ones((4, 1), bool))
    fa_matrix = fa.matrix() + [[0, 0, 0, 0], [0, 0, 0, -2.0]]  # grid is centred on x = 0
    s = mesh.silhouette(m, fa_matrix, (4, 4), 1)
    want = np.add.outer(np.arange(4), np.arange(4)) + 1 <= 4
    np.testing.assert_array_equal(s, want)


@pytest.mark.parametrize("damage", [
    lambda v: v * [-1, 1, 1], lambda v: v * [1, -1, 1], lambda v: v * [1, 1, -1] + [0, 0, 2.7],
    lambda v: v + [0.05, 0, 0], lambda v: v + [0, 0, 0.05], lambda v: v * 1.1,
    lambda v: v[:, [1, 0, 2]], lambda v: v[:, [0, 2, 1]]])
def test_transformed_mesh_is_detected(scene, damage):
    _, fa, fb, _, m = scene
    bad = trimesh.Trimesh(damage(m.vertices), m.faces, process=False)
    assert min(iou(bad, F, fa), iou(bad, FLAG, fb)) < 1.0


def test_removed_or_added_geometry_is_detected(scene):
    grid, fa, fb, v, _ = scene
    missing, extra = v.copy(), v.copy()
    missing[:, :, -1] = False
    extra[tuple(np.argwhere(~v)[0])] = True
    for bad in (missing, extra):
        m = mesh.block_mesh(bad, grid)
        assert min(iou(m, F, fa), iou(m, FLAG, fb)) < 1.0


def test_files_round_trip_and_glb_is_y_up_without_normals(scene, tmp_path):
    _, fa, fb, _, m = scene
    info = mesh.save(m, tmp_path / "x")
    for name in (info["ply"], info["glb"]):
        back = mesh.load_world(tmp_path / name)
        np.testing.assert_allclose(back.bounds, m.bounds, atol=1e-6)
        assert mesh.signed_volume(back) == pytest.approx(mesh.signed_volume(m), rel=1e-5)
        assert iou(back, F, fa) == 1.0 and iou(back, FLAG, fb) == 1.0
    raw = (tmp_path / info["glb"]).read_bytes()
    doc = json.loads(raw[20:20 + struct.unpack("<I", raw[12:16])[0]])
    prim = doc["meshes"][0]["primitives"][0]
    assert "NORMAL" not in prim["attributes"]
    acc = doc["accessors"][prim["attributes"]["POSITION"]]
    lo, hi = m.bounds  # glTF (x, y, z) = world (x, z, -y)
    np.testing.assert_allclose(acc["min"], [lo[0], lo[2], -hi[1]], atol=1e-6)
    np.testing.assert_allclose(acc["max"], [hi[0], hi[2], -lo[1]], atol=1e-6)


def test_smooth_mesh_is_outward_and_in_place():
    v = np.zeros((20, 20, 20), bool)
    v[4:16, 4:16, 4:16] = True
    m = mesh.smooth_mesh(v, Grid((20, 20, 20), 0.5, (0, 0, 0)))
    np.testing.assert_allclose(m.bounds, [[2, 2, 2], [8, 8, 8]], atol=0.05)
    assert 0.9 * 216 < mesh.signed_volume(m) < 216.5


def test_empty_volume_is_an_error():
    with pytest.raises(ValueError, match="empty"):
        mesh.block_mesh(np.zeros((2, 2, 2), bool), Grid((2, 2, 2), 1.0, (0, 0, 0)))


def test_build_fixture_end_to_end(tmp_path):
    m = build.build(FIXTURE, out_dir=tmp_path)
    for name, rec in m["geometry_variants"].items():
        assert rec["accepted"] and (tmp_path / "variants" / rec["files"]["glb"]).exists()
        assert rec["mesh_volume_m3"] == pytest.approx(rec["voxel_volume_m3"])
        for ext in ("ply", "glb"):
            for k in "ab":
                assert m["metrics"]["mesh_projection"]["variants"][name][ext][k]["iou"] == 1.0
    assert m["metrics"]["rendered_shadow"] is None
    assert m["geometry_variants"]["ribbon"]["voxels"] == 25


def write_config(tmp_path, variants):
    cfg = {"id": "t", "spacing_m": 0.1, "synthetic": "asymmetric", "variants": variants}
    p = tmp_path / "config.json"
    p.write_text(json.dumps(cfg))
    return p


def test_smooth_mesh_below_threshold_is_rejected_and_removed(tmp_path):
    p = write_config(tmp_path, {"s": {"base": "hull", "style": "smooth", "min_iou": 0.999}})
    m = build.build(p)
    rec = m["geometry_variants"]["s"]
    assert not rec["accepted"]
    assert not list((tmp_path / "build/variants").iterdir())
    assert m["metrics"]["mesh_projection"]["variants"]["s"]["glb"]["a"]["iou"] < 0.999


def test_lossy_block_mesh_is_rejected(tmp_path, monkeypatch):
    real = build.meshing.block_mesh

    def shifted(volume, grid):
        m = real(volume, grid)
        m.vertices = m.vertices + [grid.spacing / 2, 0, 0]
        return m
    monkeypatch.setattr(build.meshing, "block_mesh", shifted)
    m = build.build(write_config(tmp_path, {"h": {"base": "hull"}}))
    assert not m["geometry_variants"]["h"]["accepted"]


def test_bad_variant_specs(tmp_path):
    for bad in ({"base": "nope"}, {"base": "hull", "style": "x"}, {"base": "hull", "typo": 1}):
        with pytest.raises(ValueError):
            build.build(write_config(tmp_path, {"v": bad}))
    with pytest.raises(ValueError, match="no variants"):
        build.build(write_config(tmp_path, {}))
    with pytest.raises(ValueError, match="unknown variants"):
        build.build(write_config(tmp_path, {"v": {"base": "hull"}}), only=["w"])


def test_glb_axes_against_literal_coordinates(tmp_path):
    """Off-centre on every axis, read with no engine code: a mirrored or swapped
    axis cannot cancel out, unlike in a save/load round trip."""
    m = mesh.block_mesh(np.ones((1, 1, 1), bool), Grid((1, 1, 1), 1.0, (10, 20, 30)))
    info = mesh.save(m, tmp_path / "x")
    raw = (tmp_path / info["glb"]).read_bytes()
    n = struct.unpack("<I", raw[12:16])[0]
    doc = json.loads(raw[20:20 + n])
    acc = doc["accessors"][doc["meshes"][0]["primitives"][0]["attributes"]["POSITION"]]
    assert acc["min"] == [10, 30, -21] and acc["max"] == [11, 31, -20]
    assert all("matrix" not in node or node["matrix"] == np.eye(4).ravel().tolist()
               for node in doc["nodes"])
    tri = trimesh.load(tmp_path / info["glb"], force="mesh", process=False)
    assert tri.volume == pytest.approx(1.0)  # still outward, so a rotation, not a reflection
