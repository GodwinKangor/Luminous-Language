import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { PieceSet } from '../data'
import { SCULPTURE_LAYER } from './reflectionPass'

export interface Morph {
  from: PieceSet
  to: PieceSet
  moves: { from: number; to: number }[]
  seconds: number
  frozenAt?: number // 0..1, for still images and tests
}

const smooth = (t: number) => t * t * (3 - 2 * t)

/** One static sculpture: a mesh per piece at its centre. Geometry never changes. */
export function Sculpture({ set, material, roles, name = 'sculpture' }: { set: PieceSet; material: THREE.Material; roles?: { mirror: THREE.Material; block: THREE.Material }; name?: string }) {
  const group = useMemo(() => {
    const g = new THREE.Group()
    g.name = name
    set.geometries.forEach((geo, i) => {
      const role = set.mirrorPieces?.roles[i]
      const m = new THREE.Mesh(geo, role && roles ? roles[role] : material)
      m.layers.enable(SCULPTURE_LAYER)
      m.position.copy(set.centres[i])
      m.castShadow = true
      m.receiveShadow = true
      m.name = set.names[i]
      g.add(m)
    })
    return g
  }, [set, material, roles, name])
  return <primitive object={group} />
}

/**
 * Pieces travel from one sculpture to the other. Each move draws the outgoing
 * shape shrinking and the incoming shape growing at the same moving position,
 * so every piece changes shape in flight and lands exactly in place.
 */
export function MorphingSculpture({ morph, material, roles, onDone }: { morph: Morph; material: THREE.Material; roles?: { mirror: THREE.Material; block: THREE.Material }; onDone: () => void }) {
  const start = useRef<number | null>(null)
  const finished = useRef(false)
  const { group, items } = useMemo(() => {
    const g = new THREE.Group()
    g.name = 'sculpture'
    const top = Math.max(...morph.to.centres.map(c => c.y)), bottom = Math.min(...morph.to.centres.map(c => c.y))
    const items = morph.moves.map(mv => {
      const pick = (s: PieceSet, i: number) => { const r = s.mirrorPieces?.roles[i]; return r && roles ? roles[r] : material }
      const a = new THREE.Mesh(morph.from.geometries[mv.from], pick(morph.from, mv.from))
      const b = new THREE.Mesh(morph.to.geometries[mv.to], pick(morph.to, mv.to))
      for (const m of [a, b]) { m.castShadow = true; m.receiveShadow = true; m.layers.enable(SCULPTURE_LAYER); g.add(m) }
      const p = morph.to.centres[mv.to]
      const delay = 0.35 * (top > bottom ? (p.y - bottom) / (top - bottom) : 0) // rises from the floor up
      return { a, b, from: morph.from.centres[mv.from], to: p, delay }
    })
    return { group: g, items }
  }, [morph, material, roles])

  useEffect(() => { start.current = null; finished.current = false }, [morph])

  useFrame(({ clock }) => {
    if (start.current === null) start.current = clock.elapsedTime
    const t = morph.frozenAt ?? (morph.seconds > 0 ? (clock.elapsedTime - start.current) / morph.seconds : 1)
    const pos = new THREE.Vector3()
    for (const it of items) {
      const e = smooth(Math.min(1, Math.max(0, (t - it.delay) / 0.65)))
      pos.lerpVectors(it.from, it.to, e)
      pos.y += Math.sin(Math.PI * e) * 0.35
      it.a.position.copy(pos)
      it.b.position.copy(pos)
      it.a.scale.setScalar(Math.max(1e-4, 1 - e))
      it.b.scale.setScalar(Math.max(1e-4, e))
      it.a.visible = e < 1
      it.b.visible = e > 0
    }
    if (t >= 1 && morph.frozenAt === undefined && !finished.current) {
      finished.current = true
      onDone()
    }
  })
  return <primitive object={group} />
}
