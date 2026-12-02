import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import type { PieceSet } from '../data'
import { rayLines, rayMaterial, traceRays } from './rayTrace'
import type { Room } from './room'

const COLOURS = { a: '#ffd39a', b: '#a9ccff' } as const

/**
 * Parallel rays for the lights that are on. Rays stopped by the sculpture are
 * bright (they make the letters); rays that reach the wall are faint.
 */
export function Rays({ set, room, kinds, animate }: { set: PieceSet; room: Room; kinds: ('a' | 'b')[]; animate: boolean }) {
  const { group, materials, counts } = useMemo(() => {
    const meshes = set.geometries.map((g, i) => {
      const m = new THREE.Mesh(g)
      m.position.copy(set.centres[i])
      m.updateMatrixWorld()
      return m
    })
    const group = new THREE.Group()
    group.name = 'rays'
    const materials: THREE.ShaderMaterial[] = []
    const counts: Record<string, { blocked: number; open: number }> = {}
    const step = (set.bounds.max[2] - set.bounds.min[2]) / 14
    for (const kind of kinds) {
      const r = traceRays(meshes, set, kind, room, step * 1.6, step)
      const hit = rayMaterial(COLOURS[kind], 0.16, 0.75)
      const miss = rayMaterial(COLOURS[kind], 0.025, 0.12)
      materials.push(hit, miss)
      group.add(rayLines(r.blocked, r.blockedAlong, hit), rayLines(r.open, r.openAlong, miss))
      counts[kind] = r.count
    }
    return { group, materials, counts }
  }, [set, room, kinds.join()]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => {
    group.traverse(o => (o as THREE.LineSegments).geometry?.dispose())
    materials.forEach(m => m.dispose())
  }, [group, materials])

  useFrame(({ clock }) => {
    if (!animate) return
    for (const m of materials) m.uniforms.time.value = clock.elapsedTime
  })

  group.userData.counts = counts
  return <primitive object={group} />
}
