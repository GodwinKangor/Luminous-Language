import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { toThree } from '../data'
import { lightDirection } from './room'
import { LEAD_IN, traceRays } from './rayTrace'

// One 0.2 m cube in world space at x in [0, 0.2], y in [0, 0.2], z in [1, 1.2].
function cube() {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.MeshBasicMaterial())
  m.position.copy(toThree([0.1, 0.1, 1.1]))
  m.updateMatrixWorld()
  return m
}
const room = { wallA: 3, wallB: -3 }
const bounds = { min: [-0.5, -0.5, 1.0] as [number, number, number], max: [0.5, 0.5, 1.2] as [number, number, number] }

describe('traceRays', () => {
  it('rays through the cube stop on its near face; the rest reach the wall', () => {
    const r = traceRays([cube()], { bounds }, 'a', room, 0.1, 0.1)
    // u = -0.45..0.45 (10 columns) x z = 1.05, 1.15 (2 rows); 2 columns pass through x in [0, 0.2].
    expect(r.count).toEqual({ blocked: 4, open: 16 })
    for (let i = 0; i < r.blocked.length; i += 6) {
      const end = new THREE.Vector3(r.blocked[i + 3], r.blocked[i + 4], r.blocked[i + 5])
      expect(-end.z).toBeCloseTo(0, 6) // world y of the near face
    }
    for (let i = 0; i < r.open.length; i += 6) expect(-r.open[i + 5]).toBeCloseTo(room.wallA, 6)
  })

  it('rays are parallel to the light and start before the sculpture', () => {
    for (const kind of ['a', 'b'] as const) {
      const r = traceRays([cube()], { bounds }, kind, room, 0.1, 0.1)
      const d = lightDirection(kind)
      for (const arr of [r.blocked, r.open]) {
        for (let i = 0; i < arr.length; i += 6) {
          const v = new THREE.Vector3(arr[i + 3] - arr[i], arr[i + 4] - arr[i + 1], arr[i + 5] - arr[i + 2]).normalize()
          expect(v.dot(d)).toBeCloseTo(1, 9)
        }
      }
      expect(r.blockedAlong[1]).toBeGreaterThan(LEAD_IN - 1e-9)
    }
  })

  it('light B is blocked by the cube on the +x face', () => {
    const r = traceRays([cube()], { bounds }, 'b', room, 0.1, 0.1)
    expect(r.count.blocked).toBe(4)
    for (let i = 0; i < r.blocked.length; i += 6) expect(r.blocked[i + 3]).toBeCloseTo(0.2, 6)
  })

  it('nothing to hit, nothing blocked', () => {
    const r = traceRays([], { bounds }, 'a', room, 0.1, 0.1)
    expect(r.count.blocked).toBe(0)
  })
})
