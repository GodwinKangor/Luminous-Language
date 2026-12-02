/**
 * Piece matching between two sculptures (port of engine/lula/morph.py).
 * Minimum total squared travel; extra pieces split from or merge into their
 * nearest partner, so nothing appears or vanishes without one.
 */

export interface Move {
  from: number
  to: number
  kind: 'move' | 'merge' | 'split'
}

type V3 = [number, number, number]

const d2 = (p: V3, q: V3) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2

/** Hungarian algorithm (shortest augmenting path), rows <= cols. Returns col for each row. */
export function assign(cost: number[][]): number[] {
  const n = cost.length, m = cost[0].length
  if (n > m) throw new Error('assign needs rows <= cols')
  const u = new Float64Array(n + 1), v = new Float64Array(m + 1)
  const p = new Int32Array(m + 1), way = new Int32Array(m + 1)
  for (let i = 1; i <= n; i++) {
    p[0] = i
    let j0 = 0
    const minv = new Float64Array(m + 1).fill(Infinity)
    const used = new Uint8Array(m + 1)
    do {
      used[j0] = 1
      const i0 = p[j0]
      let delta = Infinity, j1 = 0
      for (let j = 1; j <= m; j++) {
        if (used[j]) continue
        const cur = cost[i0 - 1][j - 1] - u[i0] - v[j]
        if (cur < minv[j]) { minv[j] = cur; way[j] = j0 }
        if (minv[j] < delta) { delta = minv[j]; j1 = j }
      }
      for (let j = 0; j <= m; j++) {
        if (used[j]) { u[p[j]] += delta; v[j] -= delta } else minv[j] -= delta
      }
      j0 = j1
    } while (p[j0] !== 0)
    do {
      const j1 = way[j0]
      p[j0] = p[j1]
      j0 = j1
    } while (j0)
  }
  const out = new Array<number>(n).fill(-1)
  for (let j = 1; j <= m; j++) if (p[j]) out[p[j] - 1] = j - 1
  return out
}

export function plan(source: V3[], target: V3[]): Move[] {
  if (!source.length || !target.length) throw new Error('both sculptures need pieces')
  const swap = source.length > target.length
  const rows = swap ? target : source, cols = swap ? source : target
  const cost = rows.map(p => cols.map(q => d2(p, q)))
  const match = assign(cost)
  const moves: Move[] = []
  const usedS = new Set<number>(), usedT = new Set<number>()
  match.forEach((c, r) => {
    const [s, t] = swap ? [c, r] : [r, c]
    moves.push({ from: s, to: t, kind: 'move' })
    usedS.add(s); usedT.add(t)
  })
  source.forEach((p, s) => {
    if (usedS.has(s)) return
    let best = 0
    target.forEach((q, t) => { if (d2(p, q) < d2(p, target[best])) best = t })
    moves.push({ from: s, to: best, kind: 'merge' })
  })
  target.forEach((q, t) => {
    if (usedT.has(t)) return
    let best = 0
    source.forEach((p, s) => { if (d2(p, q) < d2(source[best], q)) best = s })
    moves.push({ from: best, to: t, kind: 'split' })
  })
  return moves
}
