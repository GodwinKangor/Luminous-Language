import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { castShadows, DEFAULTS, hullShadows, pairBand, rng, sculpt, segments, type Mask } from './sculpt'
import { assign, plan } from './morph'

const FIXTURE = join(__dirname, '../../test-fixtures/upendo_love_masks.json')

function load(): { a: Mask; b: Mask } {
  const j = JSON.parse(readFileSync(FIXTURE, 'utf8'))
  const mk = (m: { rows: number; cols: number; ink: string }): Mask => ({
    rows: m.rows, cols: m.cols, data: Uint8Array.from(m.ink, c => (c === '1' ? 1 : 0)),
  })
  return { a: mk(j.a), b: mk(j.b) }
}

function parse(art: string): Mask {
  const lines = art.trim().split('\n')
  return { rows: lines.length, cols: lines[0].length, data: Uint8Array.from(lines.join(''), c => (c === '#' ? 1 : 0)) }
}

const F = parse(`
#####
#....
####.
#....
#....
#....
#....`)
const FLAG = parse(`
#........
##.......
####.....
#######..
#........
#......##
#......##`)

describe('segments', () => {
  it('matches the Python engine', () => {
    const ink = Uint8Array.from([0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 1, 1, 0])
    expect(segments(ink, 3)).toEqual([[1, 3], [3, 6], [6, 8], [10, 12]])
    expect(segments(ink, 100)).toEqual([[1, 8], [10, 12]])
  })
})

describe('pairing', () => {
  it('covers both words in random bands', () => {
    const r = rng(11)
    for (let trial = 0; trial < 400; trial++) {
      const h = 1 + Math.floor(r() * 5)
      const mk = () => Array.from({ length: 1 + Math.floor(r() * 4) }, () => Uint8Array.from({ length: h }, () => +(r() < 0.5)))
      const ra = mk(), rb = mk()
      const pairs = pairBand(ra, rb, h, rng(trial))
      for (let z = 0; z < h; z++) {
        const both = ra.some(x => x[z]) && rb.some(x => x[z])
        ra.forEach((row, i) => expect(!row[z] || !both || pairs.some(([pi, pj]) => pi === i && rb[pj][z])).toBe(true))
        rb.forEach((row, j) => expect(!row[z] || !both || pairs.some(([pi, pj]) => pj === j && ra[pi][z])).toBe(true))
      }
    }
  })
})

describe('sculpt', () => {
  const exact = (A: Mask, B: Mask, opt = {}) => {
    const o = { ...DEFAULTS, spacing: 0.01, ...opt }
    const { shadows, pieces } = sculpt(A, B, o)
    const cast = castShadows(shadows, pieces)
    expect(Array.from(cast.a)).toEqual(Array.from(shadows.a))
    expect(Array.from(cast.b)).toEqual(Array.from(shadows.b))
    return { shadows, pieces }
  }

  it('casts exactly the asymmetric fixture', () => {
    for (const band of [1, 2, 7]) for (const maxWidth of [1, 3, 40]) exact(F, FLAG, { band, maxWidth })
  })

  it('casts exactly UPENDO / LOVE at 128 rows for several seeds', () => {
    const { a, b } = load()
    for (const seed of [1, 7, 99]) {
      const { pieces } = exact(a, b, { seed, spacing: 0.005 })
      expect(pieces.length).toBeGreaterThan(150)
    }
  })

  it('reports pixels that no geometry can cover', () => {
    const bar = parse(`
.....
####.
####.
####.
####.
####.
.....`)
    const S = hullShadows(F, bar)
    expect(S.uncoverable).toEqual({ a: 6, b: 0 })
  })

  it('places geometry in the shared room, centred on each piece', () => {
    const { a, b } = load()
    const { pieces } = sculpt(a, b, { ...DEFAULTS, spacing: 0.005 })
    for (const p of pieces.slice(0, 20)) {
      let lo = Infinity, hi = -Infinity
      for (let i = 1; i < p.positions.length; i += 3) { lo = Math.min(lo, p.positions[i]); hi = Math.max(hi, p.positions[i]) }
      expect(lo).toBeCloseTo(-hi, 6)                         // centred
      expect(p.centre[1]).toBeGreaterThan(1.0)               // three.js y = world height
      expect(p.centre[1]).toBeLessThan(1.0 + 132 * 0.005 + 0.01)
    }
  })

  it('writes facets for the Python cross-check', () => {
    // tests/test_web_engine.py rebuilds these prisms as triangles and runs the Python
    // silhouette validator on them.
    const { a, b } = load()
    const { pieces } = sculpt(a, b, { ...DEFAULTS, spacing: 0.005 })
    const dir = join(__dirname, '../../test-output')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'upendo_love_prisms.json'), JSON.stringify(pieces.flatMap(p => p.prisms)))
  })
})

describe('morph', () => {
  it('assignment is optimal against brute force', () => {
    const r = rng(3)
    for (let t = 0; t < 30; t++) {
      const n = 1 + Math.floor(r() * 5), m = n + Math.floor(r() * 3)
      const cost = Array.from({ length: n }, () => Array.from({ length: m }, () => r()))
      const got = assign(cost).reduce((s, c, i) => s + cost[i][c], 0)
      let best = Infinity
      const rec = (i: number, used: Set<number>, s: number) => {
        if (i === n) { best = Math.min(best, s); return }
        for (let j = 0; j < m; j++) if (!used.has(j)) { used.add(j); rec(i + 1, used, s + cost[i][j]); used.delete(j) }
      }
      rec(0, new Set(), 0)
      expect(got).toBeCloseTo(best, 9)
    }
  })

  it('never drops a piece', () => {
    const src: [number, number, number][] = [[0, 0, 0], [10, 0, 0], [10.5, 0, 0]]
    const dst: [number, number, number][] = [[9, 0, 0], [1, 0, 0]]
    const moves = plan(src, dst)
    expect(new Set(moves.map(m => m.from))).toEqual(new Set([0, 1, 2]))
    expect(new Set(moves.map(m => m.to))).toEqual(new Set([0, 1]))
    expect(moves.filter(m => m.kind === 'merge')).toHaveLength(1)
    expect(moves).toContainEqual({ from: 0, to: 1, kind: 'move' })
    const back = plan(dst, src)
    expect(back.filter(m => m.kind === 'split')).toHaveLength(1)
  })
})
