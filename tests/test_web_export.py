import json

import numpy as np
import pytest
from PIL import Image

from lula import web
from lula.typography import REPO


def test_masks_are_scaled_without_blurring(tmp_path):
    src = tmp_path / "m.png"
    a = np.zeros((4, 10), np.uint8)
    a[1:3, 2:5] = 255
    Image.fromarray(a).save(src)
    info = web._image(src, tmp_path / "m.webp", "data/x", nearest=True, max_width=40)
    out = np.asarray(Image.open(tmp_path / "m.webp").convert("L"))
    assert (info["width"], info["height"]) == (40, 16)
    assert set(np.unique(out)) <= {0, 255}            # lossless and nearest: no grey edges
    assert np.array_equal(out[::4, ::4] > 127, a > 127)


def test_photos_are_limited_in_width(tmp_path):
    src = tmp_path / "p.png"
    Image.new("RGB", (3000, 1000), (90, 90, 90)).save(src)
    info = web._image(src, tmp_path / "p.webp", "data/x", max_width=1600)
    assert (info["width"], info["height"]) == (1600, 533)
    assert info["src"] == "data/x/p.webp"


def test_export_refuses_unvalidated_artworks(tmp_path):
    build = tmp_path / "b"
    build.mkdir()
    (build / "manifest.json").write_text(json.dumps({
        "id": "x", "sculpture": "v", "geometry_variants": {"v": {"accepted": True, "piece_list": []}},
        "metrics": {"rendered_shadow": None}}))
    with pytest.raises(ValueError, match="not accepted"):
        web.export([build], tmp_path / "out")


@pytest.mark.skipif(not (REPO / "exhibition/public/data/index.json").exists(), reason="run export-web first")
def test_exported_index_only_lists_verified_work():
    index = json.loads((REPO / "exhibition/public/data/index.json").read_text(encoding="utf-8"))
    for a in index["artworks"]:
        assert min(a["verified"]["rendered_iou"].values()) >= 0.95
        assert max(a["shadow_controls"]["control_mirror"].values()) < 0.95
        for img in [*a["stills"].values(), *a["process"].values()]:
            assert (REPO / "exhibition/public" / img["src"]).exists()
