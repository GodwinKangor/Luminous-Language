"""Scoring of rendered shadows, with hand-made light arrays. No Blender needed."""
import json

import numpy as np
import pytest

from lula import build, shadow
from lula.hull import build_hull, make_frames
from lula.pipeline import save_mask
from lula.synthetic import F, FLAG

PX, MARGIN = 4, 2


def ideal(mask):
    return 1.0 - np.pad(mask, MARGIN).repeat(PX, 0).repeat(PX, 1).astype(np.float32)


BIG = np.zeros((20, 30), bool)
BIG[2:18, 3:27] = True


def test_perfect_shadow():
    s = shadow.score(ideal(BIG), BIG, PX, MARGIN)
    assert (s["iou"], s["light_inside_word"], s["light_outside_word"]) == (1.0, 0.0, 1.0)
    assert s["penumbra_fraction"] == s["interior_seam_fraction"] == s["interior_max_light"] == 0


def test_mirrored_or_flipped_shadow_is_detected():
    for wrong in (F[:, ::-1], F[::-1]):
        assert shadow.score(ideal(wrong), F, PX, MARGIN)["iou"] < 0.8


def test_stray_shadow_in_the_margin_counts():
    r = ideal(BIG)
    r[0, :] = 0
    s = shadow.score(r, BIG, PX, MARGIN)
    assert s["fp"] == r.shape[1] and s["iou"] < 1


def test_thin_seam_is_reported_even_though_iou_is_perfect():
    r = ideal(BIG)
    r[:, 60][r[:, 60] == 0] = 0.4  # one-pixel line of 40% light through the middle
    s = shadow.score(r, BIG, PX, MARGIN)
    assert s["iou"] == 1.0
    assert s["interior_max_light"] == pytest.approx(0.4)
    # Interior is 10 x 18 mask pixels, 72 render columns; one of them leaks.
    assert s["interior_seam_fraction"] == pytest.approx(1 / 72)


def test_soft_outline_is_not_a_seam():
    r = ideal(BIG)
    r[4 * PX, 5 * PX:29 * PX] = 0.4  # along the top edge of the word
    s = shadow.score(r, BIG, PX, MARGIN)
    assert s["interior_max_light"] == 0 and s["penumbra_fraction"] > 0


def test_bad_renders_rejected():
    with pytest.raises(ValueError, match="does not match"):
        shadow.score(ideal(F)[1:], F, PX, MARGIN)
    r = ideal(F)
    r[0, 0] = np.nan
    with pytest.raises(ValueError, match="non-finite"):
        shadow.score(r, F, PX, MARGIN)


@pytest.fixture
def rendered(tmp_path):
    """A build folder whose renders are ideal and whose controls are clearly wrong."""
    masks = {"a": BIG, "b": BIG[:, :25]}
    folder = tmp_path / "shadow" / "v"
    folder.mkdir(parents=True)
    for k, m in masks.items():
        save_mask(tmp_path / f"mask_{k}.png", m)
        np.save(folder / f"main_{k}.npy", ideal(m))
        np.save(folder / f"control_mirror_{k}.npy", ideal(~m))
        np.save(folder / f"control_absent_{k}.npy", ideal(m & False))
        np.save(folder / f"control_half_voxel_{k}.npy", np.roll(ideal(m), PX // 2, 1))
    (folder / "render_log.json").write_text(json.dumps(
        {"mesh_sha256": "x", "cases": {"main": {}}, "px_per_voxel": PX, "margin": MARGIN}))
    (tmp_path / "manifest.json").write_text(json.dumps(
        {"geometry_variants": {"v": {"sha256": {"ply": "x"}}},
         "metrics": {"rendered_shadow": None}}))
    return tmp_path, masks, folder


def test_accepts_good_render_and_records_it(rendered):
    path, _, folder = rendered
    assert shadow.evaluate(path, "v")["accepted"]
    saved = json.loads((path / "manifest.json").read_text())["metrics"]["rendered_shadow"]["v"]
    assert saved["results"]["main"]["a"]["iou"] == 1.0
    assert (folder / "compare_a.png").exists()


@pytest.mark.parametrize("control", ["control_mirror", "control_absent", "control_half_voxel"])
@pytest.mark.parametrize("wall", ["a", "b"])
def test_not_accepted_if_any_control_passes(rendered, control, wall):
    path, masks, folder = rendered
    np.save(folder / f"{control}_{wall}.npy", ideal(masks[wall]))
    r = shadow.evaluate(path, "v")
    assert not r["accepted"] and not r["controls_rejected"]


@pytest.mark.parametrize("wall", ["a", "b"])
def test_not_accepted_with_poor_iou_or_visible_seams(rendered, wall):
    path, masks, folder = rendered
    r = ideal(masks[wall])
    r[:, 60] = 0.4 + 0.6 * (r[:, 60] > 0)
    np.save(folder / f"main_{wall}.npy", r)
    assert not shadow.evaluate(path, "v")["accepted"]
    np.save(folder / f"main_{wall}.npy", np.roll(ideal(masks[wall]), 2 * PX, 1))
    assert not shadow.evaluate(path, "v")["accepted"]


def test_renders_of_another_mesh_are_refused(rendered):
    path, _, folder = rendered
    log = json.loads((folder / "render_log.json").read_text())
    log["mesh_sha256"] = "other"
    (folder / "render_log.json").write_text(json.dumps(log))
    with pytest.raises(ValueError, match="different mesh"):
        shadow.evaluate(path, "v")


def test_overlap_grows_fragments_without_changing_the_shadow():
    _, fa, fb = make_frames(F, FLAG)
    hull = build_hull(F, FLAG, fa, fb)
    spec = {"base": "ribbon"}
    thin, _ = build.make_volume(hull, spec)
    thick, _ = build.make_volume(hull, {**spec, "overlap": 1})
    assert thick.sum() > thin.sum() and not (thin & ~thick).any()
    for axis in (0, 1):
        assert np.array_equal(thin.any(axis), thick.any(axis))


@pytest.mark.parametrize("wall", ["a", "b"])
def test_poor_iou_alone_on_one_wall_is_enough_to_refuse(rendered, wall):
    """A shadow that is too fat: no seams, and every control still looks wrong."""
    path, masks, folder = rendered
    for k, m in masks.items():
        np.save(folder / f"control_half_voxel_{k}.npy", ideal(m & False))
    assert shadow.evaluate(path, "v")["accepted"]
    fat = masks[wall].copy()
    fat[1:19] |= fat[2]
    np.save(folder / f"main_{wall}.npy", ideal(fat))
    r = shadow.evaluate(path, "v")
    assert r["controls_rejected"] and 0.8 < r["results"]["main"][wall]["iou"] < 0.95
    assert not r["accepted"]
