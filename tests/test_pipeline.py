import hashlib
import json
from pathlib import Path

import numpy as np
import pytest

from lula.cli import main
from lula.pipeline import load_config, load_mask, run
from lula.typography import REPO

FIXTURE = REPO / "artworks/fixture_asymmetric"
KNOWN_GOOD = FIXTURE / "known_good"


def test_fixture_matches_committed_known_good(tmp_path):
    run(FIXTURE / "config.json", tmp_path)
    for name in ("mask_a", "mask_b"):
        np.testing.assert_array_equal(load_mask(tmp_path / f"{name}.png"),
                                      load_mask(KNOWN_GOOD / f"{name}.png"))
    got = np.load(tmp_path / "occupancy.npz")["volume"]
    want = json.loads((KNOWN_GOOD / "occupied.json").read_text())
    assert np.argwhere(got).tolist() == want


@pytest.mark.parametrize("artwork", ["uhuru_freedom", "tumaini_hope", "upendo_love"])
def test_word_artworks_run_and_losses_are_fully_explained(artwork, tmp_path):
    m = run(REPO / "artworks" / artwork / "config.json", tmp_path)
    for k in "ab":
        x = m["metrics"]["occupancy_projection"][k]
        assert x["fp"] == 0
        assert x["fn"] == m["feasibility"][f"infeasible_pixels_{k}"]
    assert m["metrics"]["mesh_projection"] is None      # not measured yet
    assert m["metrics"]["rendered_shadow"] is None
    saved = json.loads((tmp_path / "manifest.json").read_text(encoding="utf-8"))
    assert saved == json.loads(json.dumps(m))


def test_manifest_matrix_reproduces_saved_projection(tmp_path):
    """What Blender and the web will consume must be enough on its own."""
    run(FIXTURE / "config.json", tmp_path)
    m = json.loads((tmp_path / "manifest.json").read_text())
    g, idx = m["grid"], np.argwhere(np.load(tmp_path / "occupancy.npz")["volume"])
    p = np.array(g["bounds_min_m"]) + (idx + 0.5) * g["spacing_m"]
    for k in "ab":
        pr = m["projections"][k]
        rc = np.c_[p, np.ones(len(p))] @ np.array(pr["world_to_mask_2x4"]).T
        out = np.zeros(pr["mask_shape"], bool)
        out[tuple(np.rint(rc).astype(int).T)] = True
        np.testing.assert_array_equal(out, load_mask(tmp_path / f"projection_{k}.png"))


def test_rerun_is_byte_identical(tmp_path):
    digests = []
    for sub in "xy":
        run(REPO / "artworks/upendo_love/config.json", tmp_path / sub)
        digests.append({p.name: hashlib.sha256(p.read_bytes()).hexdigest()
                        for p in (tmp_path / sub).glob("*.png")})
        with np.load(tmp_path / sub / "occupancy.npz") as z:
            digests[-1]["volume"] = hashlib.sha256(z["volume"].tobytes()).hexdigest()
    assert digests[0] == digests[1] and len(digests[0]) == 7


def test_config_errors(tmp_path):
    p = tmp_path / "c.json"
    p.write_text('{"id": "x", "spacing_m": 1, "synthetic": "asymmetric", "typo": 1}')
    with pytest.raises(ValueError, match="unknown"):
        load_config(p)
    p.write_text('{"id": "x", "spacing_m": 1, "swahili": "UHURU"}')
    with pytest.raises(ValueError, match="english"):
        load_config(p)


def test_cli_reports_infeasible_rows(tmp_path, capsys):
    cfg = REPO / "artworks/fixture_incompatible/config.json"
    assert main(["reconstruct", str(cfg), "--out", str(tmp_path)]) == 0
    assert "INFEASIBLE ROWS  only A: [0, 6]" in capsys.readouterr().out


def test_bundled_font_is_the_licensed_one():
    d = REPO / "engine/fonts/archivo_black"
    assert hashlib.sha256((d / "ArchivoBlack-Regular.ttf").read_bytes()).hexdigest() == (
        "dd9a89a019b4849f66ab75455fe7bdf931311042cbb0f0f97acc061539703180")
    assert "SIL Open Font License" in Path(d / "OFL.txt").read_text(encoding="utf-8")
