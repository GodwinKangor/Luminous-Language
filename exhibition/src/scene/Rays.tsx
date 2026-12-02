import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import type { MirrorPlacement } from '../engine/mirror'
import { toThree, type PieceSet } from '../data'
import { lightDirection } from './room'
import { reflect } from '../engine/mirror'
import { rayLines, rayMaterial, traceMirrorRays, traceRays } from './rayTrace'

/**
 * Parallel rays for the lights that are on, along the angles the sculpture was
 * built for. Rays stopped by the sculpture are bright (they make the letters);
 * rays that reach the wall are faint.
 */
export function Rays({ set, kinds, animate, colours, mirror }: { set: PieceSet; kinds: ('a' | 'b')[]; animate: boolean; colours: { a: string; b: string }; mirror: MirrorPlacement | null }) {
  const { group, materials } = useMemo(() => {
    const meshes = set.geometries.map((g, i) => {
      const m = new THREE.Mesh(g)
      m.position.copy(set.centres[i])
      m.updateMatrixWorld()
      m.userData.role = set.mirrorPieces?.roles[i]
      return m
    })
    const group = new THREE.Group()
    group.name = 'rays'
    const materials: THREE.ShaderMaterial[] = []
    const step = (set.frame.nz * set.frame.spacing) / 14
    const mp = set.mirrorPieces
    if (mp) {
      // One source: rays to the shadow word, and their bounces off the mirror plates.
      const side = mp.shadowSide
      const d = lightDirection(side, set.frame.aim)
      const r2 = reflect([d.x, -d.z], mp.normal) // three.js (x, z) is world (x, -y)
      const dL = toThree([r2[0], r2[1], 0]).normalize()
      const r = traceMirrorRays(meshes, set.frame, side, toThree([mp.normal[0], mp.normal[1], 0]).normalize(), dL, step * 1.6, step)
      const hit = rayMaterial(colours.a, 0.11, 0.6), miss = rayMaterial(colours.a, 0.025, 0.12), bounce = rayMaterial(colours.a, 0.16, 0.7)
      materials.push(hit, miss, bounce)
      group.add(rayLines(r.blocked, r.blockedAlong, hit), rayLines(r.open, r.openAlong, miss), rayLines(r.bounced, r.bouncedAlong, bounce))
      return { group, materials }
    }
    for (const kind of kinds) {
      // With one source, the English beam starts on the mirror and is fed by the source.
      const start = mirror && kind === 'b' ? {
        point: toThree(mirror.centre), normal: toThree([mirror.normal[0], mirror.normal[1], 0]),
        feed: lightDirection('a', set.frame.aim),
      } : undefined
      const r = traceRays(meshes, set.frame, kind, step * 1.6, step, start)
      if (start) {
        const incoming = rayMaterial(colours[kind], 0.05, 0.3)
        materials.push(incoming)
        group.add(rayLines(r.feed, r.feedAlong, incoming))
      }
      const hit = rayMaterial(colours[kind], 0.11, 0.6)
      const miss = rayMaterial(colours[kind], 0.025, 0.12)
      materials.push(hit, miss)
      group.add(rayLines(r.blocked, r.blockedAlong, hit), rayLines(r.open, r.openAlong, miss))
    }
    return { group, materials }
  }, [set, kinds.join(), colours.a, colours.b, mirror]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => {
    group.traverse(o => (o as THREE.LineSegments).geometry?.dispose())
    materials.forEach(m => m.dispose())
  }, [group, materials])

  useFrame(({ clock }) => {
    if (!animate) return
    for (const m of materials) m.uniforms.time.value = clock.elapsedTime
  })
  return <primitive object={group} />
}
