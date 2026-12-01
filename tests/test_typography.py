import numpy as np
import pytest

from lula.typography import TypeSettings, rasterize_pair, topology

PAIRS = [("UHURU", "FREEDOM"), ("TUMAINI", "HOPE"), ("UPENDO", "LOVE")]
# Counted from the letters (A D O P R have one counter each), not from output.
HOLES = {"UHURU": 1, "FREEDOM": 3, "TUMAINI": 1, "HOPE": 2, "UPENDO": 3, "LOVE": 1}


@pytest.mark.parametrize("pair", PAIRS)
def test_words_keep_letters_counters_and_shared_rows_at_128(pair):
    a, b, rec = rasterize_pair(*pair, TypeSettings(cap_rows=128))
    assert a.shape[0] == b.shape[0] and a.dtype == bool
    for word, m in zip(pair, (a, b)):
        assert topology(m) == {"components": len(word), "holes": HOLES[word]}
    assert rec["baseline_row"] - rec["cap_top_row"] == 128
    assert all(w["topology_preserved"] for w in rec["words"])


@pytest.mark.parametrize("pair,bad", [(PAIRS[0], "FREEDOM"), (PAIRS[1], "TUMAINI")])
def test_aliased_m_at_64_rows_is_flagged(pair, bad):
    """The hairline slits of M close up into a spurious hole at 64 rows."""
    _, _, rec = rasterize_pair(*pair, TypeSettings(cap_rows=64))
    for w in rec["words"]:
        assert w["reference_topology"]["holes"] == HOLES[w["text"]]
        assert w["topology_preserved"] == (w["text"] != bad)


def test_orientation_is_upright_and_unmirrored():
    f, ell, _ = rasterize_pair("F", "L", TypeSettings(padding=0))
    h, w = f.shape
    assert f[:, : w // 2].sum() > f[:, w // 2:].sum()    # stem on the left
    assert f[: h // 2].sum() > f[h // 2:].sum()          # arms at the top
    assert ell[:, : ell.shape[1] // 2].sum() > ell[:, ell.shape[1] // 2:].sum()
    assert ell[h // 2:].sum() > ell[: h // 2].sum()      # foot at the bottom


def test_flat_capitals_fill_exactly_cap_rows():
    a, b, rec = rasterize_pair("H", "E", TypeSettings(cap_rows=64))
    assert a.shape[0] == 64 and a[0].any() and a[-1].any() and b[0].any() and b[-1].any()
    assert rec["rows_above_cap"] == rec["rows_below_baseline"] == 0


def test_aspect_ratio_is_consistent_across_resolution():
    ratios = []
    for n in (64, 128, 256):
        a, _, _ = rasterize_pair("UHURU", "FREEDOM", TypeSettings(cap_rows=n, padding=0))
        ratios.append(a.shape[1] / n)
    assert np.ptp(ratios) < 2 / 64


def test_overshoot_is_kept_by_default_and_clip_is_recorded():
    _, b, keep = rasterize_pair("UHURU", "FREEDOM", TypeSettings())
    assert keep["rows_above_cap"] > 0
    assert all(w["pixels_clipped"] == 0 for w in keep["words"])
    a2, b2, clip = rasterize_pair("UHURU", "FREEDOM", TypeSettings(overshoot="clip"))
    assert a2.shape[0] == 64
    assert clip["words"][1]["pixels_clipped"] == b.sum() - b2.sum() > 0


def test_deterministic():
    one, two = (rasterize_pair("UPENDO", "LOVE", TypeSettings()) for _ in range(2))
    assert np.array_equal(one[0], two[0]) and np.array_equal(one[1], two[1])
    assert one[2] == two[2]


def test_tracking_only_adds_space():
    a, _, _ = rasterize_pair("HH", "H", TypeSettings())
    c, _, _ = rasterize_pair("HH", "H", TypeSettings(tracking=10))
    assert c.shape[1] - a.shape[1] == 10 and c.sum() == a.sum()


def test_errors():
    with pytest.raises(ValueError, match="visible"):
        rasterize_pair("", "A", TypeSettings())
    with pytest.raises(ValueError, match="no glyph"):
        rasterize_pair("A", "中", TypeSettings())
    for bad in ({"threshold": 0}, {"cap_rows": 1}, {"overshoot": "squash"}):
        with pytest.raises(ValueError):
            TypeSettings(**bad)
