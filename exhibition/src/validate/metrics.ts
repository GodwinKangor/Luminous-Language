/**
 * Score a rendered wall shadow (port of engine/lula/shadow.py).
 * ratio: light with the sculpture / light without, row 0 at the top.
 */
export const THRESHOLD = 0.5
export const SEAM = 0.05
export const INTERIOR = 3
export const MAX_SEAM = 0.001
export const MIN_IOU = 0.95

export interface Score {
  iou: number | null
  precision: number | null
  recall: number | null
  interiorSeamFraction: number | null
  interiorMaxLight: number | null
}

/** mask: image order, 1 = ink. Padded by `margin` and scaled by `px` to match the render. */
export function scoreShadow(ratio: Float32Array, w: number, h: number, mask: Uint8Array, rows: number, cols: number, px: number, margin: number): Score {
  const R = rows + 2 * margin, C = cols + 2 * margin
  if (w !== C * px || h !== R * px) throw new Error(`render ${w}x${h} does not match target ${C * px}x${R * px}`)
  const padded = new Uint8Array(R * C)
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) padded[(r + margin) * C + c + margin] = mask[r * cols + c]
  // Interior: erode INTERIOR times with a 3x3 square.
  let inner = padded
  for (let k = 0; k < INTERIOR; k++) {
    const next = new Uint8Array(R * C)
    for (let r = 1; r < R - 1; r++) {
      for (let c = 1; c < C - 1; c++) {
        let all = 1
        for (let dr = -1; dr <= 1 && all; dr++) for (let dc = -1; dc <= 1 && all; dc++) all = inner[(r + dr) * C + c + dc]
        next[r * C + c] = all
      }
    }
    inner = next
  }
  let tp = 0, fp = 0, fn = 0, nInner = 0, seams = 0, maxLight = 0
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const cell = Math.floor(y / px) * C + Math.floor(x / px)
      const t = padded[cell] === 1
      const v = ratio[y * w + x]
      if (!Number.isFinite(v)) throw new Error('render contains non-finite values')
      const p = v < THRESHOLD
      if (t && p) tp++
      else if (p) fp++
      else if (t) fn++
      if (inner[cell]) {
        nInner++
        if (v > SEAM) seams++
        maxLight = Math.max(maxLight, v)
      }
    }
  }
  const ratioOf = (n: number, d: number) => (d ? n / d : null)
  return {
    iou: ratioOf(tp, tp + fp + fn), precision: ratioOf(tp, tp + fp), recall: ratioOf(tp, tp + fn),
    interiorSeamFraction: ratioOf(seams, nInner), interiorMaxLight: nInner ? maxLight : null,
  }
}
