from itertools import combinations

import numpy as np
import pytest

from lula import sparse
from lula.build import make_volume
from lula.hull import build_hull, make_frames
from lula.synthetic import F, FLAG, RING, BAR
from lula.typography import TypeSettings, rasterize_pair

PAIRS = [(F, FLAG), (RING, FLAG), (F, BAR)]


def hull_of(a, b):
    _, fa, fb = make_frames(a, b)
    return build_hull(a, b, fa, fb)


@pytest.fixture(scope="module")
def words():
    a, b, _ = rasterize_pair("UPENDO", "LOVE", TypeSettings(cap_rows=24))
    return hull_of(a, b)


def covers(s, hull):
    return (s.any(0) == hull.any(0)).all() and (s.any(1) == hull.any(1)).all()


@pytest.mark.parametrize("pair", PAIRS)
def test_ribbon_meets_the_lower_bound(pair):
    v = hull_of(*pair)
    r = sparse.ribbon(v)
    assert r.sum() == sparse.lower_bound(v) and covers(r, v) and not (r & ~v).any()


def test_lower_bound_is_tight_by_exhaustive_search():
    """No smaller cover exists for one row, checked over every subset."""
    for na in range(1, 4):
        for nb in range(1, 4):
            v = np.ones((na, nb, 1), bool)
            cells = list(np.ndindex(na, nb))
            best = None
            for size in range(1, len(cells) + 1):
                for c in combinations(cells, size):
                    if {i for i, _ in c} == set(range(na)) and {j for _, j in c} == set(range(nb)):
                        best = size
                        break
                if best:
                    break
            assert best == sparse.lower_bound(v)


def test_certify_rejects_missing_shadow_and_stray_voxels():
    v = hull_of(F, FLAG)
    r = sparse.ribbon(v)
    for idx in np.argwhere(r):  # a minimum cover has no spare voxels
        bad = r.copy()
        bad[tuple(idx)] = False
        with pytest.raises(AssertionError, match="loses shadow"):
            sparse.certify(bad, v)
    bad = r.copy()
    bad[tuple(np.argwhere(~v)[0])] = True
    with pytest.raises(AssertionError, match="leaves"):
        sparse.certify(bad, v)


@pytest.mark.parametrize("radius", [0, 1, 3, 50])
def test_thickening_is_always_safe(words, radius):
    r = sparse.ribbon(words)
    t = sparse.thicken(r, words, radius)
    sparse.certify(t, words)
    assert (r & ~t).sum() == 0
    if radius == 0:
        assert np.array_equal(t, r)
    if radius == 1:
        assert t.sum() > r.sum()
    if radius == 50:
        assert t.sum() > r.sum()


def test_thicken_is_a_box_of_the_requested_radius():
    hull = np.ones((9, 9, 9), bool)
    v = np.zeros_like(hull)
    v[4, 4, 4] = True
    t = sparse.thicken(v, hull, 2)
    assert t.sum() == 125 and t[2:7, 2:7, 2:7].all()


def test_repair_restores_any_damaged_volume(words):
    rng = np.random.default_rng(5)
    for keep in (0.0, 0.001, 0.05):
        v = words & (rng.random(words.shape) < keep)
        fixed, n = sparse.repair(v, words)
        sparse.certify(fixed, words)
        assert (v & ~fixed).sum() == 0 and n > 0
    full, n = sparse.repair(words, words)
    assert n == 0 and np.array_equal(full, words)


def test_scatter_is_seeded_sparse_and_exact(words):
    one, _ = sparse.scatter(words, 4, 1, 1)
    two, _ = sparse.scatter(words, 4, 1, 1)
    other, _ = sparse.scatter(words, 4, 2, 1)
    assert np.array_equal(one, two) and not np.array_equal(one, other)
    for s in (one, other):
        assert covers(s, words) and s.sum() < words.sum() / 4


def test_letter_blocks_minimum_for_upendo_love(words):
    """Counted by hand. Overshoot rows force both U and O of UPENDO onto the O of
    LOVE; P, E, N, D must then cover L, V, E. Maps of 4 letters to {L, O, V, E}
    that hit L, V and E: 4^4 - 3*3^4 + 3*2^4 - 1 = 60."""
    a, b, _ = rasterize_pair("UPENDO", "LOVE", TypeSettings(cap_rows=128))
    v, info = sparse.letter_blocks(hull_of(a, b))
    assert (info["letters_a"], info["letters_b"], info["blocks_kept"]) == (6, 4, 6)
    assert info["tied_solutions"] == 60
    assert [0, 1] in info["pairs_a_b"] and [5, 1] in info["pairs_a_b"]


@pytest.mark.parametrize("pair", PAIRS)
@pytest.mark.parametrize("spec", [
    {"base": "hull"}, {"base": "letters"}, {"base": "ribbon", "thickness": 1},
    {"base": "scatter", "cell": 2, "seed": 3, "thickness": 1}])
def test_every_variant_matches_the_hull_shadow(pair, spec):
    hull = hull_of(*pair)
    v, _ = make_volume(hull, spec)
    assert covers(v, hull) and not (v & ~hull).any()


def test_empty_hull_is_harmless():
    v = np.zeros((3, 4, 5), bool)
    assert sparse.lower_bound(v) == 0 and not sparse.ribbon(v).any()
    assert not sparse.scatter(v, 2, 0)[0].any()
