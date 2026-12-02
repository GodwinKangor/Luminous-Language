import json

import numpy as np
import pytest
import trimesh

from lula import build, mesh, morph, pieces
from lula.hull import build_hull, make_frames
from lula.pipeline import load_config, reconstruct
from lula.synthetic import F, FLAG, RING
from lula.typography import TypeSettings, rasterize_pair


def hull_of(a, b):
    _, fa, fb = make_frames(a, b)
    return build_hull(a, b, fa, fb)


@pytest.fixture(scope="module")
def words():
    a, b, _ = rasterize_pair("UPENDO", "LOVE", TypeSettings(cap_rows=32))
    return hull_of(a, b)


def covers(v, hull):
    return all(np.array_equal(v.any(k), hull.any(k)) for k in (0, 1)) and not (v & ~hull).any()


def test_segments_split_runs_evenly():
    ink = np.array([0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 1, 1, 0], bool)
    assert pieces.segments(ink, 3) == [(1, 3), (3, 6), (6, 8), (10, 12)]
    assert pieces.segments(ink, 100) == [(1, 8), (10, 12)]
    assert pieces.segments(np.zeros(5, bool), 3) == []


@pytest.mark.parametrize("form", ["solid", "blade"])
@pytest.mark.parametrize("band,width,thickness,overlap", [(4, 6, 0, 0), (8, 12, 1, 1), (3, 3, 2, 2)])
def test_every_setting_covers_exactly(words, form, band, width, thickness, overlap):
    v, plist, solids, info = pieces.crystals(words, band, width, 3, overlap, form, thickness)
    assert covers(v, words) and info["pieces"] == len(plist) == len(solids)
    union = np.zeros_like(words)
    for p, (box, solid) in zip(plist, solids):
        assert (solid & ~words[box]).sum() == 0          # each piece stays inside the hull
        union[box] |= solid
        core = p.box(words.shape)
        assert all(b.start <= c.start and c.stop <= b.stop for b, c in zip(box, core))
    assert np.array_equal(union, v)


@pytest.mark.parametrize("pair", [(F, FLAG), (RING, FLAG)])
def test_small_shapes(pair):
    hull = hull_of(*pair)
    for form in ("solid", "blade"):
        v, *_ = pieces.crystals(hull, 2, 2, 0, 0, form)
        assert covers(v, hull)


def test_blade_is_a_minimum_row_cover():
    core = np.ones((5, 3, 2), bool)
    core[:, :, 1] = False
    core[1:4, 1, 1] = True
    for flip in (False, True):
        b = pieces.blade(core, flip)
        assert b[:, :, 0].sum() == 5 and b[:, :, 1].sum() == 3
        assert all(np.array_equal(b.any(k), core.any(k)) for k in (0, 1))
    up, down = pieces.blade(core, False)[:, :, 0], pieces.blade(core, True)[:, :, 0]
    assert up[0, 0] and up[4, 2] and down[0, 2] and down[4, 0]


def test_blades_are_lighter_than_solids(words):
    solid, *_ = pieces.crystals(words, 8, 12, 1, 1, "solid")
    blade, *_ = pieces.crystals(words, 8, 12, 1, 1, "blade")
    assert blade.sum() < solid.sum() / 2


def test_seeded(words):
    one = pieces.crystals(words, 8, 12, 5, 1, "blade")
    two = pieces.crystals(words, 8, 12, 5, 1, "blade")
    other = pieces.crystals(words, 8, 12, 6, 1, "blade")
    assert one[1] == two[1] and np.array_equal(one[0], two[0])
    assert one[1] != other[1]


def test_bad_settings(words):
    for args in ((0, 4, 0, 1, "solid"), (4, 0, 0, 1, "solid"), (4, 4, 0, -1, "solid"),
                 (4, 4, 0, 1, "cubes")):
        with pytest.raises(ValueError):
            pieces.crystals(words, *args)


def test_glb_has_one_movable_node_per_piece(words, tmp_path):
    from lula.frames import Grid
    grid = Grid((words.shape), 0.01, (1.0, -2.0, 3.0))
    _, plist, solids, _ = pieces.crystals(words, 8, 12, 1, 1, "solid")
    parts = []
    for p, (box, solid) in zip(plist, solids):
        g = Grid(solid.shape, grid.spacing, tuple(
            np.asarray(grid.origin) + np.array([s.start for s in box]) * grid.spacing))
        parts.append((f"piece_{p.id:03d}", mesh.block_mesh(solid, g)))
    merged, info = mesh.save_pieces(parts, tmp_path / "x")
    scene = trimesh.load(tmp_path / info["glb"], process=False)
    assert sorted(scene.graph.nodes_geometry) == sorted(n for n, _ in parts)
    for name, m in parts[:5]:
        transform, geom = scene.graph[name]
        local = scene.geometry[geom]
        assert np.abs(local.bounds.mean(0)).max() < 1e-6       # centred on its node
        world = (local.vertices + transform[:3, 3]) @ mesh.TO_Y_UP
        np.testing.assert_allclose(np.sort(world, 0), np.sort(m.vertices, 0), atol=1e-5)
    back = mesh.load_world(tmp_path / info["glb"])
    np.testing.assert_allclose(back.bounds, merged.bounds, atol=1e-5)


def entry(node, centre):
    return {"node": node, "centre_m": centre}


def test_morph_pairs_nearest_and_never_drops_a_piece():
    src = [entry("s0", [0, 0, 0]), entry("s1", [10, 0, 0]), entry("s2", [10.5, 0, 0])]
    dst = [entry("t0", [9, 0, 0]), entry("t1", [1, 0, 0])]
    moves = morph.plan(src, dst)
    pairs = {(m["from"], m["to"], m["kind"]) for m in moves}
    assert ("s0", "t1", "move") in pairs
    assert {m["from"] for m in moves} == {"s0", "s1", "s2"}
    assert {m["to"] for m in moves} == {"t0", "t1"}
    assert sum(m["kind"] == "merge" for m in moves) == 1
    back = morph.plan(dst, src)
    assert sum(m["kind"] == "split" for m in back) == 1
    assert {m["to"] for m in back} == {"s0", "s1", "s2"}


def test_morph_total_travel_is_minimal():
    rng = np.random.default_rng(0)
    src = [entry(f"s{i}", rng.random(3).tolist()) for i in range(6)]
    dst = [entry(f"t{i}", rng.random(3).tolist()) for i in range(6)]
    from itertools import permutations
    cost = lambda perm: sum(np.sum((np.array(src[i]["centre_m"]) - dst[j]["centre_m"]) ** 2)
                            for i, j in enumerate(perm))
    best = min(cost(p) for p in permutations(range(6)))
    moves = morph.plan(src, dst)
    got = sum(m["distance_m"] ** 2 for m in moves)
    assert got == pytest.approx(best)


def test_shared_room_puts_walls_at_the_same_place(tmp_path):
    cfg = {"spacing_m": 0.1, "walls_m": {"a": 3.0, "b": -3.0}}
    for a, b in ((F, FLAG), (RING, np.ones((7, 2), bool))):
        r = reconstruct(a, b, cfg)
        from lula.pipeline import wall_distance
        for k in "ab":
            gap = wall_distance(cfg, k, r["frames"][k])
            w = r["frames"][k].wall(gap)
            axis = 1 if k == "a" else 0
            assert w["point"][axis] == pytest.approx(cfg["walls_m"][k])


def test_wall_inside_the_sculpture_is_refused():
    from lula.pipeline import wall_distance
    r = reconstruct(F, FLAG, {"spacing_m": 1.0})
    with pytest.raises(ValueError, match="inside"):
        wall_distance({"walls_m": {"a": 0.1, "b": -9}}, "a", r["frames"]["a"])


def test_both_wall_settings_refused(tmp_path):
    p = tmp_path / "c.json"
    p.write_text(json.dumps({"id": "x", "spacing_m": 1, "synthetic": "asymmetric",
                             "walls_m": {"a": 9, "b": -9}, "wall_distance_m": 1}))
    with pytest.raises(ValueError, match="not both"):
        load_config(p)


def test_build_and_morph_end_to_end(tmp_path):
    dirs = []
    for name, case in (("one", "asymmetric"), ("two", "holes")):
        p = tmp_path / name / "config.json"
        p.parent.mkdir()
        p.write_text(json.dumps({
            "id": name, "spacing_m": 0.1, "synthetic": case, "walls_m": {"a": 3, "b": -3},
            "variants": {"crystals": {"base": "crystals", "form": "blade", "band": 2,
                                      "max_width": 3, "thickness": 0, "overlap": 0}}}))
        m = build.build(p)
        rec = m["geometry_variants"]["crystals"]
        assert rec["accepted"] and len(rec["piece_list"]) == rec["pieces"] == rec["files"]["pieces"]
        dirs.append(p.parent / "build")
    out = morph.write(*dirs)
    assert out["summary"]["move"] >= 1 and (dirs[0] / "morph_to_two.json").exists()



@pytest.fixture(scope="module")
def framed():
    a, b, _ = rasterize_pair("UPENDO", "LOVE", TypeSettings(cap_rows=32))
    grid, fa, fb = make_frames(a, b, 1.0)
    return a, b, grid, fa, fb, build_hull(a, b, fa, fb)


def facet_prisms(hull, band=6, width=8, seed=2, grow=1, tau=2):
    _, plist, solids, _ = pieces.crystals(hull, band, width, seed, grow, "facet", tau)
    assert solids is None
    a, b = hull.any(1), hull.any(0)
    return [q for p in plist for q in pieces.facet_rows(a, b, p, grow, tau)]


@pytest.mark.parametrize("grow,tau,seed", [(0, 1, 0), (1, 2, 1), (2, 0.5, 2), (1, 50, 3)])
def test_facets_cast_exact_shadows(framed, grow, tau, seed):
    a, b, grid, fa, fb, hull = framed
    m = pieces.prism_mesh(facet_prisms(hull, seed=seed, grow=grow, tau=tau), grid)
    for mask, f in ((a, fa), (b, fb)):
        s = mesh.silhouette(m, f.matrix(), f.mask_shape, 3)
        assert np.array_equal(s, mask.repeat(3, 0).repeat(3, 1))


def test_facets_stay_inside_the_hull(framed):
    *_, hull = framed
    rng = np.random.default_rng(0)
    checked = 0
    for z0, z1, quad in facet_prisms(hull):
        q = np.asarray(quad, float)
        for _ in range(20):  # random convex combinations: strictly inside the quad
            x, y = (rng.dirichlet(np.ones(4)) * 0.98 + 0.005) @ q
            assert hull[int(np.floor(x)), int(np.floor(y)), int(rng.uniform(z0, z1))]
            checked += 1
    assert checked > 1000


def test_facet_meshes_are_closed_and_outward(framed):
    *_, grid, _, _, hull = framed
    prisms = facet_prisms(hull)
    m = pieces.prism_mesh(prisms, grid)
    assert m.is_watertight and m.is_winding_consistent
    def area(q):  # shoelace
        x, y = np.asarray(q, float).T
        return 0.5 * abs(x @ np.roll(y, -1) - y @ np.roll(x, -1))
    expect = sum((z1 - z0) * area(q) for z0, z1, q in prisms)
    assert mesh.signed_volume(m) == pytest.approx(expect)


def test_facet_flip_changes_the_slant_only(framed):
    *_, hull = framed
    p = pieces.Piece(0, 0, (0, hull.shape[0]), (0, hull.shape[1]), (10, 11))
    up = pieces.facet_rows(hull.any(1), hull.any(0), p, 0, 1)
    down = pieces.facet_rows(hull.any(1), hull.any(0), pieces.Piece(0, 0, p.x, p.y, p.z, True), 0, 1)
    assert len(up) == len(down) and up != down
    assert sorted(x for _, _, q in up for x, _ in q) == sorted(x for _, _, q in down for x, _ in q)


def test_facets_are_much_lighter_than_voxel_blades(framed):
    from lula.frames import Grid
    *_, grid, _, _, hull = framed
    _, _, solids, _ = pieces.crystals(hull, 6, 8, 2, 1, "blade", 1)
    voxel = sum(len(mesh.block_mesh(s, Grid(s.shape, 1.0, (0, 0, 0))).faces) for _, s in solids)
    # 2.9x lighter at this 32-row test size; 12x for the 128-row artworks.
    assert len(pieces.prism_mesh(facet_prisms(hull), grid).faces) < voxel / 2


def test_empty_piece_is_an_error(framed):
    *_, grid, _, _, _ = framed
    with pytest.raises(ValueError, match="no geometry"):
        pieces.prism_mesh([], grid)


def test_pairing_covers_both_words_for_random_bands():
    """Direct check of the pairing step, including bands where the random start
    pairs segments that share no rows."""
    rng = np.random.default_rng(11)
    for trial in range(400):
        h = int(rng.integers(1, 6))
        ra = rng.random((int(rng.integers(1, 5)), h)) < 0.5
        rb = rng.random((int(rng.integers(1, 5)), h)) < 0.5
        both = ra.any(0) & rb.any(0)
        pairs = pieces._pair_band(ra.copy(), rb.copy(), np.random.default_rng(trial))
        got_a, got_b = np.zeros_like(ra), np.zeros_like(rb)
        for i, j in pairs:
            got_a[i] |= ra[i] & rb[j]
            got_b[j] |= rb[j] & ra[i]
        np.testing.assert_array_equal(got_a, ra & both)
        np.testing.assert_array_equal(got_b, rb & both)


def test_facet_slant_follows_flip(framed):
    *_, hull = framed
    a, b = hull.any(1), hull.any(0)
    for flip in (False, True):
        p = pieces.Piece(0, 0, (0, hull.shape[0]), (0, hull.shape[1]), (8, 24), flip)
        for _, _, q in pieces.facet_rows(a, b, p, 0, 1):
            (x0, y_start), _, (x1, y_end), _ = q
            if x1 > x0 + 1:
                assert (y_end < y_start) if flip else (y_end > y_start)


@pytest.mark.parametrize("grow", [0, 1, 3])
def test_facets_grow_by_exactly_the_overlap(framed, grow):
    *_, hull = framed
    a, b = hull.any(1), hull.any(0)
    _, plist, _, _ = pieces.crystals(hull, 6, 8, 2, grow, "facet", 1)
    for p in plist[:40]:
        prisms = pieces.facet_rows(a, b, p, grow, 1)
        xs = [x for _, _, q in prisms for x, _ in q]
        ys = [y for _, _, q in prisms for _, y in q]
        zs = [z for z0, z1, _ in prisms for z in (z0, z1)]
        assert min(xs) >= p.x[0] - grow and max(xs) <= p.x[1] + grow
        assert min(ys) >= p.y[0] - grow and max(ys) <= p.y[1] + grow
        assert min(zs) >= p.z[0] - grow and max(zs) <= p.z[1] + grow
