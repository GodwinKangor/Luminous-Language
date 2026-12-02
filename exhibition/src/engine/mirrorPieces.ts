/**
 * One light, mirror pieces: one word in shadow, the other in reflected light.
 *
 * A single parallel source shines towards the "shadow wall". Every piece blocks
 * it, so the shadow word appears there as before. Some pieces are flat mirrors:
 * each catches a slice of the beam and reflects it onto the other, "light wall",
 * which the source does not light (it travels parallel to it). The light word is
 * made of those reflections. The rest of the blocking is done by matte black
 * pieces that reflect nothing.
 *
 * Work in lattice coordinates: s along the shadow wall, l along the light wall,
 * z up. Rays of the source keep s constant; reflected rays keep l constant. A flat
 * mirror plate spanning s in [s0, s1] and l in [l0, l1] as the anti-diagonal of
 * that rectangle sends the light arriving at s0 to l1 and at s1 to l0. A mirror
 * keeps a beam's width, so (l1 - l0) cos(aL) = (s1 - s0) cos(aS), where aS and aL
 * are the angles of the source and of the reflected light from their walls'
 * normals. Here the reflected light always meets its wall square on (aL = 0).
 *
 * Within one row, mirror plates take disjoint s ranges (so none shades another)
 * and disjoint l ranges (so no reflection crosses another plate); blockers take
 * the leftover s ranges and sit outside the light word's l range (so they never
 * cut a reflection). That makes every row exact by construction, which
 * mirrorPieces.test.ts then checks by tracing rays against the triangles.
 */
import { directions, fitSpacing, makeFrame, voxelToWorld, type Aim, type Frame, type Room } from './aim'
import { hullShadows, type Mask, type Quad, type Prism } from './sculpt'
import type { V3 } from './aim'

export type Role = 'mirror' | 'block'
export type ShadowSide = 'a' | 'b' // which wall gets the shadow word

export interface MirrorPiecePrism extends Prism { role: Role }

export interface MirrorPiece {
  id: number
  role: Role
  prisms: MirrorPiecePrism[]
  centre: V3 // three.js, Y up
  positions: Float32Array // Y up, relative to centre
}

export interface MirrorPieceResult {
  frame: Frame
  shadowSide: ShadowSide
  pieces: MirrorPiece[]
  /** Cells of the light word that no mirror can light (not enough shadow ink in that row). */
  unlit: number
  /** Cells of the shadow word that hull logic cannot cover (rows the other word lacks). */
  uncoverable: number
  mirrorNormal: [number, number] // world, horizontal, facing the source and the light wall
}

const PLATE = 2 // voxels of mirror thickness behind the reflecting face
const BLOCK = 3 // voxels of blocker depth
const CLEAR = 1 // voxels kept free on each side of every reflected beam
const SPREAD = 24 // blockers may sit this many voxels beyond the light word on either side

/** Rows of ink for the shadow word (s) and the light word (l), lattice order, z up. */
function lattice(A: Mask, B: Mask, side: ShadowSide) {
  const S = hullShadows(A, B) // shadow word must respect shared rows; light word is used as drawn
  const nz = A.rows
  const shadow = side === 'a' ? S.a : S.b
  const ns = side === 'a' ? S.nx : S.ny
  const lightMask = side === 'a' ? B : A
  const nl = lightMask.cols
  const light = new Uint8Array(nl * nz)
  for (let z = 0; z < nz; z++) for (let c = 0; c < nl; c++) light[c * nz + z] = lightMask.data[(nz - 1 - z) * nl + c]
  const uncoverable = side === 'a' ? S.uncoverable.a : S.uncoverable.b
  return { shadow, light, ns, nl, nz, uncoverable }
}

function runs(get: (i: number) => number, n: number): [number, number][] {
  const out: [number, number][] = []
  let start = -1
  for (let i = 0; i <= n; i++) {
    const on = i < n && get(i)
    if (on && start < 0) start = i
    if (!on && start >= 0) { out.push([start, i]); start = -1 }
  }
  return out
}

interface RowItem { role: Role; s: [number, number]; l: [number, number] }

/**
 * Pair light runs with slices of shadow runs, in order. k = dl / ds.
 * Blockers for the leftover shadow ink go into gaps between this row's reflected beams,
 * at depths chosen by `seed(s0)` (any stable number per blocker), so that together they
 * do not stand in one slab that spells the shadow word.
 */
export function planRow(shadowRuns: [number, number][], lightRuns: [number, number][], k: number, lMin: number,
  lMax = lMin, seed: (s0: number) => number = () => 0) {
  const items: RowItem[] = []
  let unlit = 0
  let r = 0, at = shadowRuns.length ? shadowRuns[0][0] : 0
  for (const [l0, l1] of lightRuns) {
    let l = l0
    while (l < l1 - 1e-9) {
      while (r < shadowRuns.length && at >= shadowRuns[r][1] - 1e-9) { r++; if (r < shadowRuns.length) at = shadowRuns[r][0] }
      if (r >= shadowRuns.length) { unlit += l1 - l; break }
      const take = Math.min((l1 - l) / k, shadowRuns[r][1] - at)
      items.push({ role: 'mirror', s: [at, at + take], l: [l, l + take * k] })
      at += take
      l += take * k
    }
  }
  // Leftover shadow ink: matte blockers, each in a gap between this row's reflected beams.
  // Their shadow ranges are leftovers, so they cannot shade a mirror; their depth ranges
  // avoid every beam, so they cannot cut a reflection.
  const beams = items.map(it => [it.l[0] - CLEAR, it.l[1] + CLEAR]).sort((p, q) => p[0] - q[0])
  const gaps: [number, number][] = []
  let from = lMin - SPREAD
  for (const [b0, b1] of beams) { if (b0 - from >= BLOCK) gaps.push([from, b0]); from = Math.max(from, b1) }
  if (lMax + SPREAD - from >= BLOCK) gaps.push([from, lMax + SPREAD])
  for (let i = r; i < shadowRuns.length; i++) {
    const s0 = i === r ? at : shadowRuns[i][0], s1 = shadowRuns[i][1]
    if (s1 - s0 <= 1e-9) continue
    const h = seed(s0)
    const [g0, g1] = gaps[Math.floor(h * gaps.length) % gaps.length]
    const l0 = Math.round(g0 + ((h * 7.31) % 1) * (g1 - g0 - BLOCK))
    items.push({ role: 'block', s: [s0, s1], l: [l0, l0 + BLOCK] })
  }
  return { items, unlit }
}

/** Lattice quad (s, l) of a row item, as the (sA, sB) quad the frame maps to the world. */
function itemQuad(it: RowItem, side: ShadowSide): Quad {
  const [s0, s1] = it.s, [l0, l1] = it.l
  let q: [number, number][]
  if (it.role === 'block') q = [[s0, l0], [s1, l0], [s1, l1], [s0, l1]]
  else {
    // Reflecting face: anti-diagonal from (s0, l1) to (s1, l0). Thickness goes behind it,
    // away from the source and the light wall, inside the rectangle.
    const t = Math.min(PLATE, (s1 - s0) / 2, (l1 - l0) / 2)
    q = side === 'a'
      ? [[s0, l1], [s1, l0], [s1, l0 + t], [s0 + t, l1]] // face looks towards -s, -l
      : [[s0, l1], [s1, l0], [s1 - t, l0], [s0, l1 - t]] // face looks towards +s, +l
  }
  // Frame coordinates are (sA, sB): for side 'a' s = sA, l = sB; for side 'b' swap.
  return (side === 'a' ? q : q.map(([s, l]) => [l, s])) as Quad
}

function triangles(prisms: Prism[], frame: Frame): Float32Array {
  const out = new Float32Array(prisms.length * 12 * 9)
  let o = 0
  const put = (u: number, v: number, z: number) => {
    const [x, y, h] = voxelToWorld(frame, u, v, z)
    out[o++] = x; out[o++] = h; out[o++] = -y // world -> three.js
  }
  for (const { z0, z1, quad } of prisms) {
    let q = quad.slice()
    let area = 0
    for (let i = 0; i < 4; i++) area += q[i][0] * q[(i + 1) % 4][1] - q[(i + 1) % 4][0] * q[i][1]
    if (area < 0) q = q.reverse()
    const tri = (a: number[], b: number[], c: number[]) => { put(a[0], a[1], a[2]); put(b[0], b[1], b[2]); put(c[0], c[1], c[2]) }
    const lo = q.map(([u, v]) => [u, v, z0]), hi = q.map(([u, v]) => [u, v, z1])
    tri(lo[0], lo[2], lo[1]); tri(lo[0], lo[3], lo[2])
    tri(hi[0], hi[1], hi[2]); tri(hi[0], hi[2], hi[3])
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; tri(lo[i], lo[j], hi[j]); tri(lo[i], hi[j], hi[i]) }
  }
  return out
}

/** Which wall should hold the shadow word: the one whose word has more ink in more rows. */
export function chooseShadowSide(A: Mask, B: Mask): { side: ShadowSide; unlit: { a: number; b: number } } {
  const unlit = { a: 0, b: 0 }
  for (const side of ['a', 'b'] as const) {
    const L = lattice(A, B, side)
    for (let z = 0; z < L.nz; z++) {
      let ls = 0, ll = 0
      for (let c = 0; c < L.ns; c++) ls += L.shadow[c * L.nz + z]
      for (let c = 0; c < L.nl; c++) ll += L.light[c * L.nz + z]
      unlit[side] += Math.max(0, ll - ls)
    }
  }
  return { side: unlit.a <= unlit.b ? 'a' : 'b', unlit }
}

export const SOURCE_LIMIT = 35

export interface MirrorPieceOptions {
  nominal: number // metres per voxel before fitting the room
  zMin: number
  room: Room
  sourceAngle: number // degrees, the source's swing from its wall's normal
  side?: ShadowSide // which wall gets the shadow word; chosen automatically when omitted
  band?: number
  bucket?: number
}

export function aimFor(side: ShadowSide, sourceAngle: number): Aim {
  return side === 'a' ? { a: sourceAngle, b: 0 } : { a: 0, b: sourceAngle }
}

export function buildMirrorPieces(A: Mask, B: Mask, opt: MirrorPieceOptions): MirrorPieceResult {
  const side = opt.side ?? chooseShadowSide(A, B).side
  const L = lattice(A, B, side)
  const aim = aimFor(side, opt.sourceAngle)
  const nx = side === 'a' ? L.ns : L.nl, ny = side === 'a' ? L.nl : L.ns
  const spacing = fitSpacing(nx, ny, L.nz, opt.nominal, opt.zMin, aim, opt.room)
  const frame = makeFrame(nx, ny, L.nz, spacing, opt.zMin, aim, opt.room)
  const k = Math.cos((opt.sourceAngle * Math.PI) / 180) // dl / ds, light meets its wall square on
  let lMin = L.nl, lMax = 0
  for (let c = 0; c < L.nl; c++) for (let z = 0; z < L.nz; z++) if (L.light[c * L.nz + z]) { lMin = Math.min(lMin, c); lMax = Math.max(lMax, c + 1); break }
  const band = opt.band ?? 16, bucket = opt.bucket ?? 40
  // Stable per band and per stretch of shadow word, so blockers line up into solid pieces.
  const hash = (a: number, b: number) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x) }

  // Plan every row, then merge identical consecutive rows into prisms.
  let unlit = 0
  const merged: { z0: number; z1: number; items: RowItem[]; key: string }[] = []
  for (let z = 0; z < L.nz; z++) {
    const sr = runs(c => L.shadow[c * L.nz + z], L.ns)
    const lr = runs(c => L.light[c * L.nz + z], L.nl)
    const plan = planRow(sr, lr, k, lMin, lMax, s0 => hash(Math.floor(z / band), Math.floor(s0 / 12)))
    unlit += plan.unlit
    const key = JSON.stringify(plan.items)
    const last = merged[merged.length - 1]
    if (last && last.z1 === z && last.key === key) last.z1 = z + 1
    else merged.push({ z0: z, z1: z + 1, items: plan.items, key })
  }

  // Group prisms into movable pieces: by band, role and position along their own wall.
  const groups = new Map<string, { role: Role; prisms: MirrorPiecePrism[] }>()
  for (const row of merged) {
    for (const it of row.items) {
      const pos = it.role === 'mirror' ? it.l[0] : it.s[0]
      const key = `${Math.floor(row.z0 / band)}:${it.role}:${Math.floor(pos / bucket)}`
      if (!groups.has(key)) groups.set(key, { role: it.role, prisms: [] })
      groups.get(key)!.prisms.push({ z0: row.z0, z1: row.z1, quad: itemQuad(it, side), role: it.role })
    }
  }
  const pieces: MirrorPiece[] = []
  for (const { role, prisms } of groups.values()) {
    const tris = triangles(prisms, frame)
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
    for (let i = 0; i < tris.length; i++) { lo[i % 3] = Math.min(lo[i % 3], tris[i]); hi[i % 3] = Math.max(hi[i % 3], tris[i]) }
    const centre: V3 = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2]
    for (let i = 0; i < tris.length; i++) tris[i] -= centre[i % 3]
    pieces.push({ id: pieces.length, role, prisms, centre, positions: tris })
  }
  const d = directions(aim)
  const dS = side === 'a' ? d.a : d.b, dL = side === 'a' ? d.b : d.a
  const nrm = [dL[0] - dS[0], dL[1] - dS[1]], len = Math.hypot(nrm[0], nrm[1])
  return { frame, shadowSide: side, pieces, unlit, uncoverable: L.uncoverable, mirrorNormal: [nrm[0] / len, nrm[1] / len] }
}
