import { describe, expect, it } from 'vitest'
import { scoreShadow } from './metrics'

const PX = 2, MARGIN = 2
const rows = 20, cols = 30
const mask = new Uint8Array(rows * cols)
for (let r = 2; r < 18; r++) for (let c = 3; c < 27; c++) mask[r * cols + c] = 1

function ideal(m: Uint8Array) {
  const R = rows + 2 * MARGIN, C = cols + 2 * MARGIN, w = C * PX, h = R * PX
  const out = new Float32Array(w * h).fill(1)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const r = Math.floor(y / PX) - MARGIN, c = Math.floor(x / PX) - MARGIN
    if (r >= 0 && r < rows && c >= 0 && c < cols && m[r * cols + c]) out[y * w + x] = 0
  }
  return { out, w, h }
}

describe('scoreShadow', () => {
  it('perfect shadow', () => {
    const { out, w, h } = ideal(mask)
    expect(scoreShadow(out, w, h, mask, rows, cols, PX, MARGIN)).toEqual({
      iou: 1, precision: 1, recall: 1, interiorSeamFraction: 0, interiorMaxLight: 0,
    })
  })

  it('mirrored shadow is detected', () => {
    const half = new Uint8Array(rows * cols)
    for (let r = 2; r < 18; r++) for (let c = 3; c < 10; c++) half[r * cols + c] = 1
    const mirrored = new Uint8Array(rows * cols)
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) mirrored[r * cols + c] = half[r * cols + cols - 1 - c]
    const { out, w, h } = ideal(mirrored)
    expect(scoreShadow(out, w, h, half, rows, cols, PX, MARGIN).iou).toBe(0)
  })

  it('a seam inside the word is reported although IoU is perfect', () => {
    const { out, w, h } = ideal(mask)
    for (let y = 0; y < h; y++) if (out[y * w + 30] === 0) out[y * w + 30] = 0.4
    const s = scoreShadow(out, w, h, mask, rows, cols, PX, MARGIN)
    expect(s.iou).toBe(1)
    expect(s.interiorMaxLight).toBeCloseTo(0.4)
    expect(s.interiorSeamFraction).toBeGreaterThan(0)
  })

  it('rejects mismatched sizes and bad values', () => {
    const { out, w, h } = ideal(mask)
    expect(() => scoreShadow(out, w - 1, h, mask, rows, cols, PX, MARGIN)).toThrow()
    out[0] = NaN
    expect(() => scoreShadow(out, w, h, mask, rows, cols, PX, MARGIN)).toThrow()
  })
})
