/**
 * Crystal sculpture generation in the browser: a port of engine/lula/pieces.py
 * ("facet" form) with the same conventions as docs/MATH.md.
 *
 * World is right-handed, Z up, metres. Light A travels +Y (Swahili wall), light B
 * travels -X (English wall). Masks are image order: row 0 is the top.
 * Output geometry is Y up for three.js: world (x, y, z) becomes (x, z, -y).
 *
 * The random pairing uses a different generator from the Python engine, so
 * pieces differ in detail from the curated builds; the method is the same.
 */

import { makeFrame, STRAIGHT, voxelToWorld, type Aim, type Frame, type Room } from './aim'

export interface Mask {
  rows: number
  cols: number
  data: Uint8Array // 1 = ink (blocks light), row-major, row 0 at the top
}

export interface SculptOptions {
  spacing: number // metres per voxel
  zMin: number // height of the grid's bottom, metres
  aim?: Aim // light angles; straight-on when omitted
  room?: Room
  band: number
  maxWidth: number
  seed: number
  overlap: number
  thickness: number // slab width along x, voxels
}

export const DEFAULTS: Omit<SculptOptions, 'spacing'> = {
  zMin: 1.0, band: 16, maxWidth: 40, seed: 7, overlap: 1, thickness: 2,
}

export type Quad = [[number, number], [number, number], [number, number], [number, number]]
export interface Prism { z0: number; z1: number; quad: Quad }

export interface PieceBox {
  id: number
  x: [number, number]
  y: [number, number]
  z: [number, number]
  flip: boolean
}

export interface BuiltPiece {
  id: number
  box: PieceBox
  prisms: Prism[]
  centre: [number, number, number] // Y up
  positions: Float32Array // triangles, Y up, relative to centre
}

export interface Shadows {
  nx: number
  ny: number
  nz: number
  a: Uint8Array // a[x * nz + z]: shadow of the hull on wall A
  b: Uint8Array // b[y * nz + z]
  uncoverable: { a: number; b: number } // target pixels no geometry can cover
}

/** Seeded generator (mulberry32). */
export function rng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function permutation(n: number, rand: () => number): number[] {
  const p = Array.from({ length: n }, (_, i) => i)
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[p[i], p[j]] = [p[j], p[i]]
  }
  return p
}

/** Shadows of the visual hull: a pixel survives only if its row has ink in the other word. */
export function hullShadows(A: Mask, B: Mask): Shadows {
  if (A.rows !== B.rows) throw new Error('masks must have the same number of rows')
  const nz = A.rows, nx = A.cols, ny = B.cols
  const rowA = new Uint8Array(nz), rowB = new Uint8Array(nz)
  for (let z = 0; z < nz; z++) {
    const r = nz - 1 - z
    for (let x = 0; x < nx; x++) if (A.data[r * nx + x]) { rowA[z] = 1; break }
    for (let y = 0; y < ny; y++) if (B.data[r * ny + y]) { rowB[z] = 1; break }
  }
  const a = new Uint8Array(nx * nz), b = new Uint8Array(ny * nz)
  const uncoverable = { a: 0, b: 0 }
  for (let z = 0; z < nz; z++) {
    const r = nz - 1 - z
    for (let x = 0; x < nx; x++) {
      if (!A.data[r * nx + x]) continue
      if (rowB[z]) a[x * nz + z] = 1
      else uncoverable.a++
    }
    for (let y = 0; y < ny; y++) {
      if (!B.data[r * ny + y]) continue
      if (rowA[z]) b[y * nz + z] = 1
      else uncoverable.b++
    }
  }
  return { nx, ny, nz, a, b, uncoverable }
}

/** Runs of ink [start, end) in column range [c0, c1) of one row. */
function runs(get: (i: number) => number, c0: number, c1: number): [number, number][] {
  const out: [number, number][] = []
  let start = -1
  for (let i = c0; i < c1; i++) {
    if (get(i) && start < 0) start = i
    if (!get(i) && start >= 0) { out.push([start, i]); start = -1 }
  }
  if (start >= 0) out.push([start, c1])
  return out
}

/** Runs split evenly into parts no wider than maxWidth (matches pieces.segments). */
export function segments(ink: Uint8Array, maxWidth: number): [number, number][] {
  const out: [number, number][] = []
  for (const [a, b] of runs(i => ink[i], 0, ink.length)) {
    const n = Math.ceil((b - a) / maxWidth)
    const cuts = Array.from({ length: n + 1 }, (_, k) => Math.round(a + ((b - a) * k) / n))
    for (let k = 0; k < n; k++) out.push([cuts[k], cuts[k + 1]])
  }
  return out
}

/** Choose segment pairs so every coverable (segment, row) is covered. */
export function pairBand(ra: Uint8Array[], rb: Uint8Array[], h: number, rand: () => number): [number, number][] {
  const na = ra.length, nb = rb.length
  const both = new Uint8Array(h)
  for (let z = 0; z < h; z++) both[z] = +(ra.some(r => r[z]) && rb.some(r => r[z]))
  const ua = ra.map(r => r.map((v, z) => v & both[z]))
  const ub = rb.map(r => r.map((v, z) => v & both[z]))
  const pairs = new Set<string>()
  const take = (i: number, j: number) => {
    pairs.add(`${i},${j}`)
    for (let z = 0; z < h; z++) {
      if (rb[j][z]) ua[i][z] = 0
      if (ra[i][z]) ub[j][z] = 0
    }
  }
  const n = Math.max(na, nb)
  const cycle = (m: number) => {
    const out: number[] = []
    while (out.length < n) out.push(...permutation(m, rand))
    return out.slice(0, n)
  }
  const pa = cycle(na), pb = cycle(nb)
  for (let k = 0; k < n; k++) {
    if (ra[pa[k]].some((v, z) => v && rb[pb[k]][z])) take(pa[k], pb[k])
  }
  const noise = Array.from({ length: na * nb }, () => rand() * 0.5)
  const left = () => ua.some(r => r.some(Boolean)) || ub.some(r => r.some(Boolean))
  while (left()) {
    let best = -1, bi = 0, bj = 0, bestGain = 0
    for (let i = 0; i < na; i++) {
      for (let j = 0; j < nb; j++) {
        let gain = 0
        for (let z = 0; z < h; z++) gain += (ua[i][z] & rb[j][z]) + (ra[i][z] & ub[j][z])
        const score = gain + noise[i * nb + j]
        if (score > best) { best = score; bi = i; bj = j; bestGain = gain }
      }
    }
    if (bestGain === 0) throw new Error('coverable rows left uncovered')
    take(bi, bj)
  }
  return [...pairs].map(s => s.split(',').map(Number) as [number, number]).sort((p, q) => p[0] - q[0] || p[1] - q[1])
}

/** Piece boxes: bands, stroke segments, pairing. */
export function pieceBoxes(S: Shadows, opt: SculptOptions): PieceBox[] {
  const rand = rng(opt.seed)
  const out: PieceBox[] = []
  for (let z0 = 0; z0 < S.nz; z0 += opt.band) {
    const z1 = Math.min(S.nz, z0 + opt.band), h = z1 - z0
    const inkA = new Uint8Array(S.nx), inkB = new Uint8Array(S.ny)
    for (let x = 0; x < S.nx; x++) for (let z = z0; z < z1; z++) if (S.a[x * S.nz + z]) { inkA[x] = 1; break }
    for (let y = 0; y < S.ny; y++) for (let z = z0; z < z1; z++) if (S.b[y * S.nz + z]) { inkB[y] = 1; break }
    const sa = segments(inkA, opt.maxWidth), sb = segments(inkB, opt.maxWidth)
    if (!sa.length || !sb.length) continue
    const rows = (src: Uint8Array, [c0, c1]: [number, number]) => {
      const r = new Uint8Array(h)
      for (let c = c0; c < c1; c++) for (let z = 0; z < h; z++) if (src[c * S.nz + z0 + z]) r[z] = 1
      return r
    }
    const ra = sa.map(s => rows(S.a, s)), rb = sb.map(s => rows(S.b, s))
    for (const [i, j] of pairBand(ra, rb, h, rand)) {
      out.push({ id: out.length, x: sa[i], y: sb[j], z: [z0, z1], flip: rand() < 0.5 })
    }
  }
  return out
}

/** Flat slabs for one piece (matches pieces.facet_rows). Voxel coordinates. */
export function facetRows(S: Shadows, p: PieceBox, grow: number, tau: number): Prism[] {
  const x0 = Math.max(0, p.x[0] - grow), x1 = Math.min(S.nx, p.x[1] + grow)
  const y0 = Math.max(0, p.y[0] - grow), y1 = Math.min(S.ny, p.y[1] + grow)
  const rows: { z0: number; z1: number; quads: Quad[]; key: string }[] = []
  for (let z = Math.max(0, p.z[0] - grow); z < Math.min(S.nz, p.z[1] + grow); z++) {
    const ra = runs(x => S.a[x * S.nz + z], x0, x1)
    let rb = runs(y => S.b[y * S.nz + z], y0, y1)
    const quads: Quad[] = []
    if (ra.length && rb.length) {
      const n = Math.max(ra.length, rb.length)
      if (p.flip) rb = rb.slice().reverse()
      for (let k = 0; k < n; k++) {
        const [xa0, xa1] = ra[Math.floor((k * ra.length) / n)]
        const [yb0, yb1] = rb[Math.floor((k * rb.length) / n)]
        const t = Math.min(tau, xa1 - xa0)
        const [lo, hi] = p.flip ? [yb1, yb0] : [yb0, yb1]
        quads.push([[xa0, lo], [xa0 + t, lo], [xa1, hi], [xa1 - t, hi]])
      }
    }
    const key = JSON.stringify(quads)
    const last = rows[rows.length - 1]
    if (last && last.z1 === z && last.key === key) last.z1 = z + 1
    else rows.push({ z0: z, z1: z + 1, quads, key })
  }
  return rows.flatMap(r => r.quads.map(quad => ({ z0: r.z0, z1: r.z1, quad })))
}

export const DEFAULT_ROOM: Room = { wallA: 3, wallB: -3 }

/**
 * Closed, outward triangles (Y up, metres) for a list of prisms. The lattice maps
 * to the world by an affine map with positive determinant, so winding survives.
 */
export function prismTriangles(prisms: Prism[], frame: Frame): Float32Array {
  const out = new Float32Array(prisms.length * 12 * 9)
  let o = 0
  const put = (u: number, v: number, z: number) => {
    const [x, y, h] = voxelToWorld(frame, u, v, z)
    out[o++] = x // world (x, y, z) -> three (x, z, -y)
    out[o++] = h
    out[o++] = -y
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
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      tri(lo[i], lo[j], hi[j]); tri(lo[i], hi[j], hi[i])
    }
  }
  return out
}

/** Masks in, movable pieces out. */
export function sculpt(A: Mask, B: Mask, opt: SculptOptions): { shadows: Shadows; pieces: BuiltPiece[]; frame: Frame } {
  const S = hullShadows(A, B)
  const frame = makeFrame(S.nx, S.ny, S.nz, opt.spacing, opt.zMin, opt.aim ?? STRAIGHT, opt.room ?? DEFAULT_ROOM)
  const pieces: BuiltPiece[] = []
  for (const box of pieceBoxes(S, opt)) {
    const prisms = facetRows(S, box, opt.overlap, opt.thickness)
    if (!prisms.length) continue
    const tris = prismTriangles(prisms, frame)
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
    for (let i = 0; i < tris.length; i++) {
      lo[i % 3] = Math.min(lo[i % 3], tris[i])
      hi[i % 3] = Math.max(hi[i % 3], tris[i])
    }
    const centre: [number, number, number] = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2]
    for (let i = 0; i < tris.length; i++) tris[i] -= centre[i % 3]
    pieces.push({ id: pieces.length, box, prisms, centre, positions: tris })
  }
  return { shadows: S, pieces, frame }
}

/**
 * Exact check of what the prisms cast, without rasterising: each slab is a convex
 * parallelogram, so seen along a light it covers exactly the interval between its
 * extreme corners. Returns the cells covered on each wall.
 */
export function castShadows(S: Shadows, pieces: { prisms: Prism[] }[]) {
  const a = new Uint8Array(S.nx * S.nz), b = new Uint8Array(S.ny * S.nz)
  for (const p of pieces) {
    for (const { z0, z1, quad } of p.prisms) {
      const xs = quad.map(c => c[0]), ys = quad.map(c => c[1])
      const xa = Math.min(...xs), xb = Math.max(...xs), ya = Math.min(...ys), yb = Math.max(...ys)
      if (![xa, xb, ya, yb].every(Number.isInteger)) throw new Error('slab corners must lie on voxel edges')
      for (let z = z0; z < z1; z++) {
        for (let x = xa; x < xb; x++) a[x * S.nz + z] = 1
        for (let y = ya; y < yb; y++) b[y * S.nz + z] = 1
      }
    }
  }
  return { a, b }
}
