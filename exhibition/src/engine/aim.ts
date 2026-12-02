/**
 * Aiming the lights. World: right-handed, Z up, metres.
 *
 * Both lights stay level (horizontal), as parallel beams. Light A, which casts the
 * Swahili word on wall A (the plane y = wallA), can swing by angle a; light B, which
 * casts the English word on wall B (the plane x = wallB), by angle b. Level light
 * keeps every point's shadow at its own height, so the two words still share rows,
 * which is what makes an exact sculpture possible. A light that is raised, lowered
 * or spreads from a point would break that, so it is not offered.
 *
 * A point's shadow lands on wall A at sA = x + (wallA - y) * kA and on wall B at
 * sB = y + (wallB - x) * kB, with kA = tan a and kB = -tan b. Both are affine in
 * (x, y), so the engine builds the sculpture in (sA, sB) coordinates, where it is
 * the straight-on construction, and maps it to the world. Flat slabs stay flat.
 */

export interface Room { wallA: number; wallB: number }
export interface Aim { a: number; b: number } // degrees
export type V3 = [number, number, number]

export const STRAIGHT: Aim = { a: 0, b: 0 }
export const ANGLE_LIMIT = 35
export const ROOM_MARGIN = 0.3 // metres between sculpture and walls
export const WALL_LENGTH = 14 // metres of wall from the corner

const rad = (d: number) => (d * Math.PI) / 180

export function directions(aim: Aim): { a: V3; b: V3 } {
  if (Math.abs(aim.a) > ANGLE_LIMIT + 1e-9 || Math.abs(aim.b) > ANGLE_LIMIT + 1e-9) throw new Error(`angles are limited to ±${ANGLE_LIMIT}°`)
  return { a: [Math.sin(rad(aim.a)), Math.cos(rad(aim.a)), 0], b: [-Math.cos(rad(aim.b)), Math.sin(rad(aim.b)), 0] }
}

/** Placement of a sculpture's lattice: cell (u, v, z) has wall coordinates oA + u s, oB + v s. */
export interface Frame {
  aim: Aim
  room: Room
  spacing: number
  nx: number
  ny: number
  nz: number
  oA: number
  oB: number
  zMin: number
}

function slopes(aim: Aim) {
  return { kA: Math.tan(rad(aim.a)), kB: -Math.tan(rad(aim.b)) }
}

/**
 * The lattice is placed so the sculpture's centre stays at x = y = 0 whatever the
 * aim: the words slide along their walls as the lights swing, as real shadows do.
 */
export function makeFrame(nx: number, ny: number, nz: number, spacing: number, zMin: number, aim: Aim, room: Room): Frame {
  const { kA, kB } = slopes(aim)
  return { aim, room, spacing, nx, ny, nz, zMin, oA: room.wallA * kA - (nx * spacing) / 2, oB: room.wallB * kB - (ny * spacing) / 2 }
}

export function wallToWorld(f: Frame, sA: number, sB: number): [number, number] {
  const { kA, kB } = slopes(f.aim)
  const rA = sA - f.room.wallA * kA, rB = sB - f.room.wallB * kB
  const det = 1 - kA * kB
  return [(rA + kA * rB) / det, (rB + kB * rA) / det]
}

export function worldToWall(f: Frame, x: number, y: number): [number, number] {
  const { kA, kB } = slopes(f.aim)
  return [x + (f.room.wallA - y) * kA, y + (f.room.wallB - x) * kB]
}

export function voxelToWorld(f: Frame, u: number, v: number, z: number): V3 {
  const [x, y] = wallToWorld(f, f.oA + u * f.spacing, f.oB + v * f.spacing)
  return [x, y, f.zMin + z * f.spacing]
}

/** Corners of the lattice's footprint in the world, and its height range. */
export function footprint(f: Frame): { corners: [number, number][]; zMin: number; zMax: number } {
  const corners = ([[0, 0], [f.nx, 0], [f.nx, f.ny], [0, f.ny]] as const).map(([u, v]) => {
    const p = voxelToWorld(f, u, v, 0)
    return [p[0], p[1]] as [number, number]
  })
  return { corners, zMin: f.zMin, zMax: f.zMin + f.nz * f.spacing }
}

/** World bounding box of the footprint: [min, max]. */
export function bounds(f: Frame): { min: V3; max: V3 } {
  const { corners, zMin, zMax } = footprint(f)
  const xs = corners.map(c => c[0]), ys = corners.map(c => c[1])
  return { min: [Math.min(...xs), Math.min(...ys), zMin], max: [Math.max(...xs), Math.max(...ys), zMax] }
}

export function fits(f: Frame): boolean {
  const b = bounds(f)
  return b.min[0] >= f.room.wallB + ROOM_MARGIN && b.max[1] <= f.room.wallA - ROOM_MARGIN &&
    f.oA >= f.room.wallB + 0.1 && f.oA + f.nx * f.spacing <= f.room.wallB + WALL_LENGTH &&
    f.oB + f.ny * f.spacing <= f.room.wallA - 0.1 && f.oB >= f.room.wallA - WALL_LENGTH
}

/** Largest spacing up to `nominal` at which the sculpture and both words fit the room. */
export function fitSpacing(nx: number, ny: number, nz: number, nominal: number, zMin: number, aim: Aim, room: Room): number {
  if (fits(makeFrame(nx, ny, nz, nominal, zMin, aim, room))) return nominal
  let lo = 0, hi = nominal
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2
    if (fits(makeFrame(nx, ny, nz, mid, zMin, aim, room))) lo = mid
    else hi = mid
  }
  if (lo <= 0) throw new Error('the words do not fit the room at this angle')
  return lo
}
