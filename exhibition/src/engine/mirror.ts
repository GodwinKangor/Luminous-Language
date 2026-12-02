/**
 * One light source, two shadows: a flat mirror beside the sculpture.
 *
 * The source's parallel beam (direction A) passes the sculpture and casts the
 * Swahili word on wall A. Part of the same beam hits a mirror, which reflects it
 * as a parallel beam in direction B through the same pieces, casting the English
 * word on wall B. A flat mirror keeps a parallel beam parallel, so the exact
 * two-light construction applies unchanged; only where the light comes from
 * changes.
 *
 * Reflection: a mirror with horizontal unit normal n turns direction d into
 * d - 2 (d . n) n. For a mirror turned by tau degrees from its home position
 * (45 degrees, facing the source and the sculpture), light A at angle a reflects
 * to light B at angle b = -a - 2 tau.
 */
import { ANGLE_LIMIT, directions, fitSpacing, footprint, makeFrame, type Aim, type Frame, type Room } from './aim'

export type V2 = [number, number]

export interface MirrorPlacement {
  centre: [number, number, number] // world, Z up
  normal: V2 // horizontal, facing the source and the sculpture
  along: V2 // horizontal direction across the mirror
  width: number
  height: number
  /** Cross-section of the reflected beam: width across direction B, height. */
  beam: { width: number; height: number }
}

export const MIRROR_TURN_LIMIT = 20
const MARGIN = 0.3 // clearance between mirror and sculpture, metres
const BEAM_MARGIN = 0.25 // reflected beam wider than the sculpture on each side
const HEIGHT_MARGIN = 0.15

const dot = (p: V2, q: V2) => p[0] * q[0] + p[1] * q[1]
const perp = (p: V2): V2 => [-p[1], p[0]]
const norm = (p: V2): V2 => { const l = Math.hypot(p[0], p[1]); return [p[0] / l, p[1] / l] }

export function reflect(d: V2, n: V2): V2 {
  const k = 2 * dot(d, n)
  return [d[0] - k * n[0], d[1] - k * n[1]]
}

/** Light B's angle when the mirror is turned by tau from its home position. */
export function reflectedAngle(a: number, tau: number): number {
  return 0 - a - 2 * tau
}

/** The mirror normal that reflects direction A into direction B. */
export function mirrorNormal(aim: Aim): V2 {
  const d = directions(aim)
  return norm([d.b[0] - d.a[0], d.b[1] - d.a[1]])
}

function interval(points: V2[], axis: V2): [number, number] {
  const v = points.map(p => dot(p, axis))
  return [Math.min(...v), Math.max(...v)]
}

/** Shortest distance from segment pq to the convex polygon `poly` (0 if they meet). */
function segmentPolygonDistance(p: V2, q: V2, poly: V2[]): number {
  const inside = (x: V2) => {
    let sign = 0
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length]
      const c = (b[0] - a[0]) * (x[1] - a[1]) - (b[1] - a[1]) * (x[0] - a[0])
      if (c !== 0) { if (sign && Math.sign(c) !== sign) return false; sign = Math.sign(c) }
    }
    return true
  }
  if (inside(p) || inside(q)) return 0
  const segSeg = (a: V2, b: V2, c: V2, d: V2) => {
    const cross = (u: V2, v: V2) => u[0] * v[1] - u[1] * v[0]
    const r: V2 = [b[0] - a[0], b[1] - a[1]], s: V2 = [d[0] - c[0], d[1] - c[1]]
    const den = cross(r, s)
    if (den !== 0) {
      const t = cross([c[0] - a[0], c[1] - a[1]], s) / den, u = cross([c[0] - a[0], c[1] - a[1]], r) / den
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return 0
    }
    const pt = (x: V2, a1: V2, b1: V2) => {
      const ab: V2 = [b1[0] - a1[0], b1[1] - a1[1]]
      const t = Math.max(0, Math.min(1, dot([x[0] - a1[0], x[1] - a1[1]], ab) / dot(ab, ab)))
      return Math.hypot(x[0] - a1[0] - t * ab[0], x[1] - a1[1] - t * ab[1])
    }
    return Math.min(pt(a, c, d), pt(b, c, d), pt(c, a, b), pt(d, a, b))
  }
  let best = Infinity
  for (let i = 0; i < poly.length; i++) best = Math.min(best, segSeg(p, q, poly[i], poly[(i + 1) % poly.length]))
  return best
}

/**
 * Where to put the mirror for a sculpture built for `frame.aim`, or why it cannot go.
 * Rules: the reflected beam covers the sculpture; the mirror keeps clear of the
 * sculpture; the sculpture neither shades the mirror nor is shaded by it (their
 * shadows along light A do not overlap, so the mirror's own shadow on wall A misses
 * the word); the mirror stays inside the room.
 */
export function placeMirror(frame: Frame): MirrorPlacement {
  const d = directions(frame.aim)
  const dA: V2 = [d.a[0], d.a[1]], dB: V2 = [d.b[0], d.b[1]]
  const n = mirrorNormal(frame.aim)
  const along = perp(n)
  const { corners, zMin, zMax } = footprint(frame)
  const across = perp(dB) // across the reflected beam
  const [b0, b1] = interval(corners, across)
  const beamWidth = b1 - b0 + 2 * BEAM_MARGIN
  const width = beamWidth / Math.abs(dot(along, across))
  const height = zMax - zMin + 2 * HEIGHT_MARGIN
  const sideA = perp(dA)
  const [s0, s1] = interval(corners, sideA)
  const mid = (b0 + b1) / 2
  for (let dist = 1.5; dist <= 9; dist += 0.05) {
    // The beam axis passes through the sculpture's middle; the mirror sits upstream on it.
    const c: V2 = [mid * across[0] - dist * dB[0], mid * across[1] - dist * dB[1]]
    const p: V2 = [c[0] - (along[0] * width) / 2, c[1] - (along[1] * width) / 2]
    const q: V2 = [c[0] + (along[0] * width) / 2, c[1] + (along[1] * width) / 2]
    if (segmentPolygonDistance(p, q, corners) < MARGIN) continue
    const [m0, m1] = interval([p, q], sideA)
    if (!(m0 > s1 + 0.1 || m1 < s0 - 0.1)) continue // shadows along A overlap
    if (Math.min(p[0], q[0]) < frame.room.wallB + MARGIN || Math.max(p[1], q[1]) > frame.room.wallA - MARGIN) continue
    return { centre: [c[0], c[1], (zMin + zMax) / 2], normal: n, along, width, height, beam: { width: beamWidth, height } }
  }
  throw new Error('there is no room for the mirror at these angles')
}

/**
 * The mirror is on a motorised mount. Given the source angle and the turn the
 * visitor asked for, return that turn if the mirror fits there, otherwise the
 * nearest turn (in whole degrees) at which it does.
 */
export function feasibleTurn(dims: { nx: number; ny: number; nz: number }, nominal: number, zMin: number, room: Room, a: number, wanted: number): number {
  const fitsAt = (tau: number) => {
    const b = reflectedAngle(a, tau)
    if (Math.abs(b) > ANGLE_LIMIT || Math.abs(tau) > MIRROR_TURN_LIMIT) return false
    try {
      const s = fitSpacing(dims.nx, dims.ny, dims.nz, nominal, zMin, { a, b }, room)
      placeMirror(makeFrame(dims.nx, dims.ny, dims.nz, s, zMin, { a, b }, room))
      return true
    } catch { return false }
  }
  const start = Math.round(wanted)
  for (let k = 0; k <= 2 * MIRROR_TURN_LIMIT; k++) {
    for (const t of k === 0 ? [start] : [start - k, start + k]) if (fitsAt(t)) return t
  }
  throw new Error('there is no room for the mirror at this angle of the light')
}
