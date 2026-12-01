"""Word rasterisation with one shared font size and baseline per artwork."""
from __future__ import annotations

import hashlib
from dataclasses import asdict, dataclass
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont, features
from scipy import ndimage

REPO = Path(__file__).resolve().parents[2]
OVERSHOOT_MODES = ("keep", "clip")


@dataclass(frozen=True)
class TypeSettings:
    """cap_rows: voxel rows from baseline to flat cap height (glyph H).

    overshoot: "keep" renders the font as drawn. "clip" drops rows above the cap
    height and below the baseline, which is a typographic change and is recorded.
    """

    font: str = "engine/fonts/archivo_black/ArchivoBlack-Regular.ttf"
    cap_rows: int = 64
    supersample: int = 8
    threshold: float = 0.5
    tracking: float = 0.0  # extra letter spacing, in output pixels
    padding: int = 2       # empty columns on the left and right
    overshoot: str = "keep"

    def __post_init__(self):
        if self.cap_rows < 4 or self.supersample < 1 or self.padding < 0:
            raise ValueError("cap_rows >= 4, supersample >= 1 and padding >= 0 are required")
        if not 0 < self.threshold < 1:
            raise ValueError("threshold must be between 0 and 1")
        if self.overshoot not in OVERSHOOT_MODES:
            raise ValueError(f"overshoot must be one of {OVERSHOOT_MODES}")

    @property
    def font_path(self) -> Path:
        p = Path(self.font)
        return p if p.is_absolute() else REPO / p


def sha256(path: Path) -> str:
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def _load(settings: TypeSettings):
    """Font scaled so glyph H is cap_rows * supersample tall (to 1/64 px)."""
    def font(size):
        return ImageFont.truetype(str(settings.font_path), size,
                                  layout_engine=ImageFont.Layout.BASIC)
    box = font(2000).getbbox("H", anchor="ls")
    want = settings.cap_rows * settings.supersample
    return font(round(2000 * want / (box[3] - box[1]) * 64) / 64)


def _check_glyphs(text, font):
    missing = bytes(font.getmask("￿"))
    bad = [c for c in text if not c.isspace() and bytes(font.getmask(c)) == missing]
    if bad:
        raise ValueError(f"font has no glyph for {bad!r} in {text!r}")


def _pen_positions(text, font, extra):
    """Pen x per glyph. Prefix lengths keep whatever kerning FreeType applies."""
    return [font.getlength(text[: i + 1]) - font.getlength(ch) + i * extra
            for i, ch in enumerate(text)]


def topology(mask) -> dict:
    """Ink components (8-connected) and enclosed holes (4-connected background)."""
    m = np.asarray(mask, bool)
    _, ink = ndimage.label(m, structure=np.ones((3, 3)))
    _, bg = ndimage.label(np.pad(~m, 1, constant_values=True))
    return {"components": int(ink), "holes": int(bg - 1)}


def _ink(word: str, font, settings: TypeSettings, above: int, below: int):
    """Rasterise on a generous canvas with the baseline `above` hi-res rows down.

    Returns (ink, topology of the supersampled glyphs before downsampling).
    """
    ss = settings.supersample
    margin = settings.cap_rows * ss
    xs = _pen_positions(word, font, settings.tracking * ss)
    width = int(np.ceil(max(xs) + font.getlength(word[-1]))) + 2 * margin
    width = -(-width // ss) * ss
    hi = np.zeros((above + below, width), np.uint8)
    for x, ch in zip(xs, word):
        # Draw glyphs separately and keep the maximum, so overlaps never erase ink.
        layer = Image.new("L", (width, above + below), 0)
        ImageDraw.Draw(layer).text((margin + x, above), ch, font=font, fill=255, anchor="ls")
        hi = np.maximum(hi, np.asarray(layer))
    cov = hi.reshape(hi.shape[0] // ss, ss, width // ss, ss).mean((1, 3)) / 255.0
    ink = cov >= settings.threshold
    if not ink.any():
        raise ValueError(f"{word!r} produced an empty mask")
    if ink[0].any() or ink[-1].any() or ink[:, 0].any() or ink[:, -1].any():
        raise ValueError(f"{word!r} does not fit its raster canvas")
    return ink, topology(hi >= 128)


def rasterize_pair(word_a: str, word_b: str, settings: TypeSettings):
    """Return (mask_a, mask_b, record). Row 0 is the top; True blocks light.

    Both words use the same size and baseline, and identical row counts.
    """
    for word in (word_a, word_b):
        if not word or not word.strip():
            raise ValueError("word must contain visible characters")
    cap = settings.cap_rows
    font = _load(settings)
    for word in (word_a, word_b):
        _check_glyphs(word, font)
    base = 2 * cap  # first row below the baseline, on a whole output pixel
    ss = settings.supersample
    inks, references = zip(*(_ink(w, font, settings, base * ss, cap * ss)
                             for w in (word_a, word_b)))

    cap_top = base - cap
    rows = np.flatnonzero(inks[0].any(1) | inks[1].any(1))
    natural = int(min(rows[0], cap_top)), int(max(rows[-1] + 1, base))
    top, bottom = (cap_top, base) if settings.overshoot == "clip" else natural

    masks, words = [], []
    for word, ink, ref in zip((word_a, word_b), inks, references):
        cols = np.flatnonzero(ink[top:bottom].any(0))
        m = np.pad(ink[top:bottom, cols[0]: cols[-1] + 1], ((0, 0), (settings.padding,) * 2))
        masks.append(m)
        words.append({"text": word, "shape": list(m.shape), "pixels": int(m.sum()),
                      "pixels_clipped": int(ink.sum() - m.sum()), **topology(m),
                      "reference_topology": ref, "topology_preserved": topology(m) == ref})
    record = {"settings": asdict(settings), "font_sha256": sha256(settings.font_path),
              "font_name": list(font.getname()), "font_license": "SIL OFL 1.1",
              "font_size_px": font.size, "freetype": features.version("freetype2"),
              "layout": "basic", "baseline_row": base - top, "cap_top_row": cap_top - top,
              "rows_above_cap": cap_top - natural[0], "rows_below_baseline": natural[1] - base,
              "words": words}
    return masks[0], masks[1], record
