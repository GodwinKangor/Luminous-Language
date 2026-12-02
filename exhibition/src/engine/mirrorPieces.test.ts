/**
 * Geometric-optics check of mirror pieces, against the real triangles.
 * Shadow wall: a ray traced back from each pixel along the source must hit a piece
 * exactly where the shadow word has ink. Light wall: a ray traced back from each
 * pixel along the reflected direction must first meet a mirror's reflecting face,
 * and that point must be in the source's light, exactly where the light word has ink.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { directions } from './aim'
import { buildMirrorPieces, chooseShadowSide, planRow, type MirrorPieceResult } from './mirrorPieces'
import type { Mask } from './sculpt'

const room = { wallA: 3, wallB: -3 }

function load(): { a: Mask; b: Mask } {
  const j = JSON.parse(readFileSync(join(__dirname, '../../test-fixtures/upendo_love_masks.json'), 'utf8'))
  const mk = (m: { rows: number; cols: number; ink: string }): Mask => ({ rows: m.rows, cols: m.cols, data: Uint8Array.from(m.ink, c => (c === '1' ? 1 : 0)) })
  return { a: mk(j.a), b: mk(j.b) }
}
const swap = (m: { a: Mask; b: Mask }) => ({ a: m.b, b: m.a })
const toThree = (v: number[]) => new THREE.Vector3(v[0], v[2], -v[1])

function trace(res: MirrorPieceResult, masks: { a: Mask; b: Mask }, step: number) {
  const meshes = res.pieces.map(p => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(p.positions, 3))
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
    m.position.set(...p.centre)
    m.updateMatrixWorld()
    m.userData.role = p.role
    return m
  })
  const f = res.frame, side = res.shadowSide
  const d = directions(f.aim)
  const dS = toThree(side === 'a' ? d.a : d.b), dL = toThree(side === 'a' ? d.b : d.a)
  const n = toThree([res.mirrorNormal[0], res.mirrorNormal[1], 0])
  const caster = new THREE.Raycaster()
  const wallPoint = (wall: 'a' | 'b', c: number, z: number) => {
    const s = (wall === 'a' ? f.oA : f.oB) + (c + 0.5) * f.spacing, h = f.zMin + (z + 0.5) * f.spacing
    return toThree(wall === 'a' ? [s, room.wallA, h] : [room.wallB, s, h])
  }
  const lightWall = side === 'a' ? 'b' : 'a'
  const cells = (m: Mask) => (c: number, z: number) => !!m.data[(m.rows - 1 - z) * m.cols + c]
  const shadowInk = cells(side === 'a' ? masks.a : masks.b), lightInk = cells(side === 'a' ? masks.b : masks.a)
  const ns = side === 'a' ? f.nx : f.ny, nl = side === 'a' ? f.ny : f.nx
  let wrongShadow = 0, wrongLight = 0, checked = 0
  for (let c = 0; c < ns; c += step) for (let z = 0; z < f.nz; z += step) {
    caster.set(wallPoint(side, c, z), dS.clone().negate()); caster.far = 30
    if ((caster.intersectObjects(meshes, false).length > 0) !== shadowInk(c, z)) wrongShadow++
    checked++
  }
  for (let c = 0; c < nl; c += step) for (let z = 0; z < f.nz; z += step) {
    caster.set(wallPoint(lightWall, c, z), dL.clone().negate()); caster.far = 30
    const first = caster.intersectObjects(meshes, false)[0]
    let lit = false
    if (first && first.object.userData.role === 'mirror') {
      const faceN = first.face!.normal.clone().transformDirection(first.object.matrixWorld)
      if (faceN.dot(n) > 0.999) { // the reflecting face, not an edge or the back
        caster.set(first.point.clone().addScaledVector(dS, -1e-6), dS.clone().negate()); caster.far = 30
        lit = caster.intersectObjects(meshes, false).length === 0 // nothing between it and the source
      }
    }
    if (lit !== lightInk(c, z)) wrongLight++
    checked++
  }
  return { wrongShadow, wrongLight, checked }
}

describe('row planning', () => {
  it('lights every light run when there is enough shadow ink, with disjoint ranges', () => {
    const { items, unlit } = planRow([[0, 10], [20, 25]], [[3, 9], [12, 15]], 1, 3)
    expect(unlit).toBe(0)
    const mirrors = items.filter(i => i.role === 'mirror')
    expect(mirrors.reduce((t, i) => t + (i.l[1] - i.l[0]), 0)).toBe(9)
    for (const p of mirrors) for (const q of mirrors) if (p !== q) {
      expect(p.s[1] <= q.s[0] || q.s[1] <= p.s[0]).toBe(true)
      expect(p.l[1] <= q.l[0] || q.l[1] <= p.l[0]).toBe(true)
    }
    const used = items.reduce((t, i) => t + (i.s[1] - i.s[0]), 0)
    expect(used).toBe(15) // every shadow cell blocked: mirrors plus blockers
    // Blockers keep out of every reflected beam in their row.
    for (const bl of items.filter(i => i.role === 'block')) for (const m of mirrors) {
      expect(bl.l[1] <= m.l[0] || m.l[1] <= bl.l[0]).toBe(true)
    }
  })

  it('reports light it cannot make, and scales widths by k', () => {
    expect(planRow([[0, 4]], [[0, 10]], 1, 0).unlit).toBe(6)
    const { items, unlit } = planRow([[0, 10]], [[0, 5]], 0.5, 0)
    expect(unlit).toBe(0)
    expect(items[0].s[1] - items[0].s[0]).toBeCloseTo(10, 9) // 5 of light needs 10 of shadow at k = 0.5
  })
})

describe('blockers are not a stencil of the word', () => {
  it('spread over many depths instead of one slab', () => {
    const { a, b } = load()
    const res = buildMirrorPieces(a, b, { nominal: 0.005, zMin: 1, room, sourceAngle: 0 })
    const depths = new Set<number>()
    for (const p of res.pieces) if (p.role === 'block') for (const pr of p.prisms) depths.add(Math.round(Math.min(...pr.quad.map(q => q[1]))))
    expect(depths.size).toBeGreaterThan(20)
  })
})

describe('mirror pieces cast one word in shadow and the other in light (ray test)', () => {
  const masks = load()
  it('chooses the wall the physics allows', () => {
    expect(chooseShadowSide(masks.a, masks.b).side).toBe('a') // UPENDO in shadow, LOVE in light
    expect(chooseShadowSide(masks.b, masks.a).side).toBe('b') // same, sides swapped
  })
  for (const [label, m, angle] of [['UPENDO shadow / LOVE light', masks, 0], ['swing 20°', masks, 20], ['swing -25°', masks, -25], ['sides swapped', swap(masks), 15]] as const) {
    it(label, () => {
      const res = buildMirrorPieces(m.a, m.b, { nominal: 0.005, zMin: 1, room, sourceAngle: angle })
      // Light budget, computed independently: a mirror keeps the beam's width, and a swung
      // source delivers cos(angle) of light width per unit of shadow width.
      const k = Math.cos((angle * Math.PI) / 180)
      const shadow = res.shadowSide === 'a' ? m.a : m.b, light = res.shadowSide === 'a' ? m.b : m.a
      let expected = 0
      for (let r = 0; r < light.rows; r++) {
        let ls = 0, ll = 0
        for (let c = 0; c < shadow.cols; c++) ls += shadow.data[r * shadow.cols + c]
        for (let c = 0; c < light.cols; c++) ll += light.data[r * light.cols + c]
        expected += Math.max(0, ll - ls * k)
      }
      expect(res.unlit).toBeCloseTo(expected, 6)
      expect(res.unlit).toBeLessThan(10)
      const r = trace(res, m, 3)
      expect(r.checked).toBeGreaterThan(20000)
      expect(r.wrongShadow).toBe(0)
      // Only cells the budget could not light may differ (sampled every 3rd pixel).
      expect(r.wrongLight).toBeLessThanOrEqual(Math.ceil(res.unlit))
    }, 120_000)
  }
})
