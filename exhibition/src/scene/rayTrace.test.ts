import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { makeFrame } from '../engine/aim'
import { toThree } from '../data'
import { lightDirection } from './room'
import { LEAD_IN, traceRays } from './rayTrace'

const room = { wallA: 3, wallB: -3 }

// One 0.2 m cube in world space at x in [0, 0.2], y in [0, 0.2], z in [1, 1.2].
function cube() {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.MeshBasicMaterial())
  m.position.copy(toThree([0.1, 0.1, 1.1]))
  m.updateMatrixWorld()
  return m
}
// A 1 m x 1 m x 0.2 m lattice, 0.1 m cells, straight-on: oA = oB = -0.5.
const straight = makeFrame(10, 10, 2, 0.1, 1.0, { a: 0, b: 0 }, room)

describe('traceRays', () => {
  it('rays through the cube stop on its near face; the rest reach the wall', () => {
    const r = traceRays([cube()], straight, 'a', 0.1, 0.1)
    expect(r.count).toEqual({ blocked: 4, open: 16 })
    for (let i = 0; i < r.blocked.length; i += 6) expect(-r.blocked[i + 5]).toBeCloseTo(0, 6) // world y of near face
    for (let i = 0; i < r.open.length; i += 6) expect(-r.open[i + 5]).toBeCloseTo(room.wallA, 6)
  })

  it('light B is blocked by the cube on its +x face', () => {
    const r = traceRays([cube()], straight, 'b', 0.1, 0.1)
    expect(r.count.blocked).toBe(4)
    for (let i = 0; i < r.blocked.length; i += 6) expect(r.blocked[i + 3]).toBeCloseTo(0.2, 6)
  })

  it('aimed rays are parallel to the light, start before the sculpture, and end on the wall lattice', () => {
    for (const aim of [{ a: 25, b: -15 }, { a: -35, b: 35 }]) {
      const f = makeFrame(10, 10, 2, 0.1, 1.0, aim, room)
      for (const kind of ['a', 'b'] as const) {
        const r = traceRays([], f, kind, 0.1, 0.1)
        const d = lightDirection(kind, aim)
        expect(r.count.open).toBe(20)
        for (let i = 0; i < r.open.length; i += 6) {
          const a = new THREE.Vector3(r.open[i], r.open[i + 1], r.open[i + 2])
          const e = new THREE.Vector3(r.open[i + 3], r.open[i + 4], r.open[i + 5])
          expect(e.clone().sub(a).normalize().dot(d)).toBeCloseTo(1, 6)
          expect(r.openAlong[i / 3 + 1]).toBeGreaterThan(LEAD_IN - 1e-9)
          // the end point is on the wall, at a lattice cell centre
          const wallCoord = kind === 'a' ? e.x : -e.z
          const u = (wallCoord - (kind === 'a' ? f.oA : f.oB)) / 0.1 - 0.5
          expect(Math.abs(u - Math.round(u))).toBeLessThan(1e-5) // float32 endpoints
          expect(kind === 'a' ? -e.z : e.x).toBeCloseTo(kind === "a" ? room.wallA : room.wallB, 5)
        }
      }
    }
  })

  it('nothing to hit, nothing blocked', () => {
    expect(traceRays([], straight, 'a', 0.1, 0.1).count.blocked).toBe(0)
  })
})

describe('rays from a mirror', () => {
  it('start on the mirror plane and are fed along the source direction', () => {
    const f = makeFrame(10, 10, 2, 0.1, 1.0, { a: 0, b: 0 }, room)
    const point = toThree([2, 0, 1.1]), normal = toThree([-Math.SQRT1_2, -Math.SQRT1_2, 0])
    const feed = lightDirection('a', f.aim)
    const r = traceRays([], f, 'b', 0.1, 0.1, { point, normal, feed })
    expect(r.count.open).toBe(20)
    expect(r.feed.length).toBe(r.open.length)
    for (let i = 0; i < r.open.length; i += 6) {
      const o = new THREE.Vector3(r.open[i], r.open[i + 1], r.open[i + 2])
      expect(o.clone().sub(point).dot(normal)).toBeCloseTo(0, 5) // on the mirror plane
      const from = new THREE.Vector3(r.feed[i], r.feed[i + 1], r.feed[i + 2])
      const to = new THREE.Vector3(r.feed[i + 3], r.feed[i + 4], r.feed[i + 5])
      expect(to.distanceTo(o)).toBeCloseTo(0, 5) // feed ends where the reflected ray starts
      expect(to.clone().sub(from).normalize().dot(feed)).toBeCloseTo(1, 6)
    }
  })
})

describe('rays bouncing off mirror pieces', () => {
  it('bounce parallel to the reflected direction and land on the light word', async () => {
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const { buildMirrorPieces } = await import('../engine/mirrorPieces')
    const { reflect } = await import('../engine/mirror')
    const { traceMirrorRays } = await import('./rayTrace')
    const j = JSON.parse(readFileSync(join(__dirname, '../../test-fixtures/upendo_love_masks.json'), 'utf8'))
    const mk = (m: { rows: number; cols: number; ink: string }) => ({ rows: m.rows, cols: m.cols, data: Uint8Array.from(m.ink, (c: string) => (c === '1' ? 1 : 0)) })
    const A = mk(j.a), B = mk(j.b)
    const res = buildMirrorPieces(A, B, { nominal: 0.005, zMin: 1, room, sourceAngle: 0 })
    const meshes = res.pieces.map(p => {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(p.positions, 3))
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
      m.position.set(...p.centre); m.updateMatrixWorld(); m.userData.role = p.role
      return m
    })
    const r2 = reflect([0, 1], res.mirrorNormal)
    const dL = toThree([r2[0], r2[1], 0]).normalize()
    const r = traceMirrorRays(meshes, res.frame, 'a', toThree([res.mirrorNormal[0], res.mirrorNormal[1], 0]).normalize(), dL, 0.0313, 0.0291) // off the 5 mm lattice: no grazing rays
    expect(r.bounced.length / 6).toBeGreaterThan(50)
    const f = res.frame
    for (let i = 0; i < r.bounced.length; i += 6) {
      const a = new THREE.Vector3(r.bounced[i], r.bounced[i + 1], r.bounced[i + 2])
      const e = new THREE.Vector3(r.bounced[i + 3], r.bounced[i + 4], r.bounced[i + 5])
      expect(e.clone().sub(a).normalize().dot(dL)).toBeCloseTo(1, 5)
      expect(e.x).toBeCloseTo(room.wallB, 4) // reaches the light wall, nothing in the way
      // Inside LOVE. Rays that land on a cell edge (float32 endpoints) may count either neighbour.
      const cu = (-e.z - f.oB) / f.spacing, zu = (e.y - f.zMin) / f.spacing
      const near = (u: number) => [...new Set([Math.floor(u - 1e-4), Math.floor(u + 1e-4)])]
      const ink = near(cu).some(c => near(zu).some(z => B.data[(B.rows - 1 - z) * B.cols + c] === 1))
      expect(ink).toBe(true)
    }
  })
})
