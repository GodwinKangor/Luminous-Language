"""Binary silhouette comparison. Undefined ratios are None, never 1.0."""
from __future__ import annotations

import numpy as np


def compare(target, predicted) -> dict:
    t, p = np.asarray(target, bool), np.asarray(predicted, bool)
    if t.shape != p.shape:
        raise ValueError(f"shape mismatch: {t.shape} vs {p.shape}")
    tp, fp, fn = int((t & p).sum()), int((~t & p).sum()), int((t & ~p).sum())

    def ratio(n, d):
        return n / d if d else None

    return {"iou": ratio(tp, tp + fp + fn), "precision": ratio(tp, tp + fp),
            "recall": ratio(tp, tp + fn), "tp": tp, "fp": fp, "fn": fn}
