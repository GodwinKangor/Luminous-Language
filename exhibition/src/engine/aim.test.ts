import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { bounds, directions, fitSpacing, fits, makeFrame, wallToWorld, worldToWall, type Aim } from './aim'
import { DEFAULTS, sculpt, type Mask } from './sculpt'

const room = { wallA: 3, wallB: -3 }

function load(): { a: Mask; b: Mask } {
  const j = JSON.parse(readFileSync(join(__dirname, '../../test-fixtures/upendo_love_masks.json'), 'utf8'))
  const mk = (m: { rows: number; cols: number; ink: string }): Mask => ({ rows: m.rows, cols: m.cols, data: Uint8Array.from(m.ink, c => (c === '1' ? 1 : 0)) })
  return { a: mk(j.a), b: mk(j.b) }
}

describe('aim geometry', () => {
  it('wall and world coordinates invert each other', () => {
    for (const aim of [{ a: 0, b: 0 }, { a: 30, b: -25 }, { a: -35, b: 35 }]) {
      const f = makeFrame(10, 10, 10, 0.01, 1, aim, room)
      for (const [x, y] of [[0, 0], [0.7, -1.2], [-2, 2]]) {
        const [sA, sB] = worldToWall(f, x, y)
        const [x2, y2] = wallToWorld(f, sA, sB)
        expect(x2).toBeCloseTo(x, 12)
        expect(y2).toBeCloseTo(y, 12)
      }
    }
  })

  it('a shadow really lands where worldToWall says, following the light', () => {
    const aim = { a: 20, b: -30 }
    const f = makeFrame(10, 10, 10, 0.01, 1, aim, room)
    const d = directions(aim)
    const p: [number, number] = [0.4, -0.9]
    const tA = (room.wallA - p[1]) / d.a[1], tB = (room.wallB - p[0]) / d.b[0]
    const [sA, sB] = worldToWall(f, ...p)
    expect(p[0] + tA * d.a[0]).toBeCloseTo(sA, 12)
    expect(p[1] + tB * d.b[1]).toBeCloseTo(sB, 12)
  })

  it('straight-on frames match the curated builds', () => {
    const f = makeFrame(860, 540, 132, 0.005, 1, { a: 0, b: 0 }, room)
    expect(f.oA).toBeCloseTo(-2.15, 12)
    expect(f.oB).toBeCloseTo(-1.35, 12)
    expect(bounds(f).min[0]).toBeCloseTo(-2.15, 12)
  })

  it('angles beyond the limit are refused', () => {
    expect(() => directions({ a: 40, b: 0 })).toThrow()
  })

  it('fitSpacing shrinks a sculpture only when it would not fit', () => {
    expect(fitSpacing(860, 540, 132, 0.005, 1, { a: 0, b: 0 }, room)).toBe(0.005)
    const s = fitSpacing(860, 540, 132, 0.005, 1, { a: 35, b: -35 }, room)
    expect(s).toBeLessThanOrEqual(0.005)
    expect(fits(makeFrame(860, 540, 132, s, 1, { a: 35, b: -35 }, room))).toBe(true)
  })
})

/** Cast a ray back from the centre of every sampled wall pixel against the real triangles. */
function rayCheck(aim: Aim, step: number) {
  const { a, b } = load()
  const spacing = fitSpacing(a.cols, b.cols, a.rows, 0.005, 1, aim, room)
  const { shadows: S, pieces, frame } = sculpt(a, b, { ...DEFAULTS, spacing, aim, room })
  const meshes = pieces.map(p => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(p.positions, 3))
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
    m.position.set(...p.centre)
    m.updateMatrixWorld()
    return m
  })
  const d = directions(aim)
  const caster = new THREE.Raycaster()
  let checked = 0, wrong = 0
  for (const wall of ['a', 'b'] as const) {
    const n = wall === 'a' ? S.nx : S.ny
    const dir = wall === 'a' ? d.a : d.b
    const back = new THREE.Vector3(-dir[0], -dir[2], dir[1]) // world -d in three.js
    for (let c = 0; c < n; c += step) {
      for (let z = 0; z < S.nz; z += step) {
        const s = (wall === 'a' ? frame.oA : frame.oB) + (c + 0.5) * spacing
        const h = frame.zMin + (z + 0.5) * spacing
        const world = wall === 'a' ? [s, room.wallA, h] : [room.wallB, s, h]
        caster.set(new THREE.Vector3(world[0], world[2], -world[1]), back)
        caster.far = 20
        const hit = caster.intersectObjects(meshes, false).length > 0
        const ink = !!(wall === 'a' ? S.a : S.b)[c * S.nz + z]
        checked++
        if (hit !== ink) wrong++
      }
    }
  }
  return { checked, wrong, spacing }
}

describe('aimed sculptures cast exact shadows (ray test against triangles)', () => {
  for (const aim of [{ a: 0, b: 0 }, { a: 25, b: -20 }, { a: -35, b: 35 }, { a: 35, b: 10 }]) {
    it(`aim ${aim.a}°, ${aim.b}°`, () => {
      const r = rayCheck(aim, 3)
      expect(r.checked).toBeGreaterThan(20000)
      expect(r.wrong).toBe(0)
    }, 120_000)
  }
})
