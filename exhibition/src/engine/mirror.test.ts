import { describe, expect, it } from 'vitest'
import { directions, footprint, makeFrame, worldToWall } from './aim'
import { fitSpacing } from './aim'
import { feasibleTurn, mirrorNormal, placeMirror, reflect, reflectedAngle, type V2 } from './mirror'

const room = { wallA: 3, wallB: -3 }
const frameFor = (a: number, b: number) => makeFrame(860, 540, 132, 0.005, 1, { a, b }, room)

describe('mirror optics', () => {
  it('the mirror normal reflects light A exactly into light B', () => {
    for (const [a, b] of [[0, 0], [20, -10], [-30, 35], [35, -35]]) {
      const d = directions({ a, b })
      const r = reflect([d.a[0], d.a[1]], mirrorNormal({ a, b }))
      expect(r[0]).toBeCloseTo(d.b[0], 12)
      expect(r[1]).toBeCloseTo(d.b[1], 12)
    }
  })

  it('the mirror faces the light it reflects', () => {
    const d = directions({ a: 10, b: -5 })
    const n = mirrorNormal({ a: 10, b: -5 })
    expect(d.a[0] * n[0] + d.a[1] * n[1]).toBeLessThan(0) // light arrives on the front
    expect(d.b[0] * n[0] + d.b[1] * n[1]).toBeGreaterThan(0) // and leaves from it
  })

  it('turning the mirror by tau turns the reflection by 2 tau; swinging the source swings it back', () => {
    expect(reflectedAngle(0, 0)).toBe(0)
    expect(reflectedAngle(0, 10)).toBe(-20)
    expect(reflectedAngle(15, 0)).toBe(-15)
    // Check against an actual reflection: home mirror normal (-1,-1)/sqrt 2, turned by tau.
    for (const [a, tau] of [[0, 0], [12, 0], [-20, 7], [5, -12]]) {
      const phi = ((225 + tau) * Math.PI) / 180
      const n: V2 = [Math.cos(phi), Math.sin(phi)]
      const dA = directions({ a, b: 0 }).a
      const r = reflect([dA[0], dA[1]], n)
      const b = reflectedAngle(a, tau)
      const dB = directions({ a, b }).b
      expect(r[0]).toBeCloseTo(dB[0], 12)
      expect(r[1]).toBeCloseTo(dB[1], 12)
    }
  })
})

describe('mirror placement', () => {
  for (const [a, b] of [[0, 0], [20, 0], [-25, 25], [30, -10], [-10, 30]]) {
    it(`a ${a}°, b ${b}°: beam covers the sculpture, nothing shades anything, mirror shadow misses the word`, () => {
      const f = frameFor(a, b)
      const m = placeMirror(f)
      const d = directions(f.aim)
      const { corners } = footprint(f)
      // 1. The reflected beam, a band along B of width m.beam.width through the mirror, holds the sculpture.
      const across: V2 = [-d.b[1], d.b[0]]
      const c = m.centre[0] * across[0] + m.centre[1] * across[1]
      for (const p of corners) expect(Math.abs(p[0] * across[0] + p[1] * across[1] - c)).toBeLessThan(m.beam.width / 2)
      // ...and the mirror's projected width across the beam is the beam's width.
      expect(m.width * Math.abs(m.along[0] * across[0] + m.along[1] * across[1])).toBeCloseTo(m.beam.width, 9)
      // 2. The mirror is upstream of the sculpture along B.
      const upstream = (m.centre[0] * d.b[0] + m.centre[1] * d.b[1])
      for (const p of corners) expect(upstream).toBeLessThan(p[0] * d.b[0] + p[1] * d.b[1])
      // 3. The mirror's shadow on wall A misses the word.
      const ends: V2[] = [-1, 1].map(k => [m.centre[0] + (k * m.along[0] * m.width) / 2, m.centre[1] + (k * m.along[1] * m.width) / 2])
      const shadow = ends.map(e => worldToWall(f, e[0], e[1])[0])
      const [w0, w1] = [f.oA, f.oA + f.nx * f.spacing]
      expect(Math.min(...shadow) > w1 || Math.max(...shadow) < w0).toBe(true)
      // 4. Inside the room.
      for (const e of ends) { expect(e[0]).toBeGreaterThan(room.wallB); expect(e[1]).toBeLessThan(room.wallA) }
      expect(m.height).toBeGreaterThan(132 * 0.005)
    })
  }
})

describe('motorised mirror', () => {
  const dims = { nx: 860, ny: 540, nz: 132 }
  it('refuses a placement that cannot fit', () => {
    expect(() => placeMirror(frameFor(20, -20))).toThrow(/no room/)
  })
  const fitsAt = (d: { nx: number; ny: number; nz: number }, a: number, tau: number) => {
    const b = reflectedAngle(a, tau)
    if (Math.abs(b) > 35) return false
    try {
      const sp = fitSpacing(d.nx, d.ny, d.nz, 0.005, 1, { a, b }, room)
      placeMirror(makeFrame(d.nx, d.ny, d.nz, sp, 1, { a, b }, room))
      return true
    } catch { return false }
  }
  for (const d of [dims, { nx: 741, ny: 992, nz: 132 }]) {
    it(`returns a turn that fits and no smaller one does (${d.nx} x ${d.ny})`, () => {
      expect(feasibleTurn(d, 0.005, 1, room, 0, 0)).toBe(fitsAt(d, 0, 0) ? 0 : feasibleTurn(d, 0.005, 1, room, 0, 0))
      for (let a = -35; a <= 35; a += 5) {
        for (const wanted of [0, 8, -8]) {
          const t = feasibleTurn(d, 0.005, 1, room, a, wanted)
          expect(fitsAt(d, a, t)).toBe(true)
          for (let k = 0; k < Math.abs(t - wanted); k++) {
            expect(fitsAt(d, a, wanted - k)).toBe(false)
            expect(fitsAt(d, a, wanted + k)).toBe(false)
          }
        }
      }
    }, 60_000)
  }
})
