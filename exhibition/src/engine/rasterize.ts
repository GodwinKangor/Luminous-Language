/**
 * Words to masks in the browser (port of engine/lula/typography.py, simplified).
 * Same rules: one font size and baseline for both words, the capital H exactly
 * `capRows` rows tall, 50% coverage threshold, overshoot kept, 2 columns padding.
 * The browser's text renderer is not FreeType, so edges can differ by a pixel
 * from the Python masks.
 */
import type { Mask } from './sculpt'

export const FONT_FAMILY = 'LuLaArchivoBlack'

export async function loadFont(url: string): Promise<void> {
  if ([...document.fonts].some(f => f.family === FONT_FAMILY)) return
  const face = new FontFace(FONT_FAMILY, `url(${url})`)
  await face.load()
  document.fonts.add(face)
}

export const WORD_PATTERN = /^[A-Z]{1,12}$/

export function rasterizePair(wordA: string, wordB: string, capRows = 128, ss = 4, padding = 2): { a: Mask; b: Mask } {
  for (const w of [wordA, wordB]) if (!WORD_PATTERN.test(w)) throw new Error('use 1 to 12 capital letters A-Z')
  const probe = document.createElement('canvas').getContext('2d')!
  probe.font = `1000px ${FONT_FAMILY}`
  const cap = probe.measureText('H').actualBoundingBoxAscent
  if (!(cap > 0)) throw new Error('font not loaded')
  const size = (1000 * capRows * ss) / cap
  const above = 2 * capRows * ss, below = capRows * ss
  const inks = [wordA, wordB].map(word => {
    probe.font = `${size}px ${FONT_FAMILY}`
    const margin = capRows * ss
    let width = Math.ceil(probe.measureText(word).width) + 2 * margin
    width = Math.ceil(width / ss) * ss
    const c = document.createElement('canvas')
    c.width = width
    c.height = above + below
    const g = c.getContext('2d', { willReadFrequently: true })!
    g.fillStyle = '#000'
    g.fillRect(0, 0, c.width, c.height)
    g.fillStyle = '#fff'
    g.font = `${size}px ${FONT_FAMILY}`
    g.textBaseline = 'alphabetic'
    g.fillText(word, margin, above)
    const px = g.getImageData(0, 0, c.width, c.height).data
    const rows = c.height / ss, cols = c.width / ss
    const ink = new Uint8Array(rows * cols)
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        let sum = 0
        for (let i = 0; i < ss; i++) for (let j = 0; j < ss; j++) sum += px[((r * ss + i) * c.width + col * ss + j) * 4]
        ink[r * cols + col] = +(sum / (ss * ss * 255) >= 0.5)
      }
    }
    return { ink, rows, cols }
  })
  const base = 2 * capRows, capTop = base - capRows
  let top = capTop, bottom = base
  for (const { ink, rows, cols } of inks) {
    for (let r = 0; r < rows; r++) {
      let any = false
      for (let col = 0; col < cols && !any; col++) any = !!ink[r * cols + col]
      if (any) { top = Math.min(top, r); bottom = Math.max(bottom, r + 1) }
    }
  }
  const [a, b] = inks.map(({ ink, cols }) => {
    let c0 = cols, c1 = 0
    for (let r = top; r < bottom; r++) for (let col = 0; col < cols; col++) if (ink[r * cols + col]) { c0 = Math.min(c0, col); c1 = Math.max(c1, col + 1) }
    const w = c1 - c0 + 2 * padding, h = bottom - top
    const data = new Uint8Array(w * h)
    for (let r = 0; r < h; r++) for (let col = c0; col < c1; col++) data[r * w + col - c0 + padding] = ink[(r + top) * cols + col]
    return { rows: h, cols: w, data }
  })
  return { a, b }
}
