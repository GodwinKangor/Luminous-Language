/**
 * Visible light rays. Each light is a parallel beam (a Sun light), so rays are
 * drawn parallel, never as a cone. Every ray is cast against the sculpture's
 * real triangles: a ray that hits a piece stops there (it is part of a letter's
 * shadow), a ray that misses runs on to the wall.
 */
import * as THREE from 'three'
import { toThree, type PieceSet } from '../data'
import { lightDirection, type Room } from './room'

export interface TracedRays {
  blocked: Float32Array // segment endpoints, 6 floats per ray, three.js coordinates
  open: Float32Array
  blockedAlong: Float32Array // metres from the ray's start, per endpoint
  openAlong: Float32Array
  count: { blocked: number; open: number }
}

export const LEAD_IN = 1.4 // metres of ray drawn before the sculpture's bounding box

/**
 * Cast a lattice of parallel rays through the sculpture's bounding box.
 * stepU, stepZ: spacing across the beam and vertically, in metres.
 */
export function traceRays(objects: THREE.Object3D[], set: Pick<PieceSet, 'bounds'>, kind: 'a' | 'b', room: Room, stepU: number, stepZ: number): TracedRays {
  const { min, max } = set.bounds
  const d = lightDirection(kind)
  const caster = new THREE.Raycaster()
  const blocked: number[] = [], open: number[] = [], bAlong: number[] = [], oAlong: number[] = []
  // u runs across the beam: world x for light A, world y for light B.
  const [u0, u1] = kind === 'a' ? [min[0], max[0]] : [min[1], max[1]]
  const start = (u: number, z: number) => kind === 'a'
    ? toThree([u, min[1] - LEAD_IN, z])
    : toThree([max[0] + LEAD_IN, u, z])
  const wallDistance = kind === 'a' ? room.wallA - (min[1] - LEAD_IN) : (max[0] + LEAD_IN) - room.wallB
  for (let u = u0 + stepU / 2; u < u1; u += stepU) {
    for (let z = min[2] + stepZ / 2; z < max[2]; z += stepZ) {
      const o = start(u, z)
      caster.set(o, d)
      caster.far = wallDistance
      const hit = caster.intersectObjects(objects, false)[0]
      const length = hit ? hit.distance : wallDistance
      const end = o.clone().addScaledVector(d, length)
      if (hit) { blocked.push(...o.toArray(), ...end.toArray()); bAlong.push(0, length) }
      else { open.push(...o.toArray(), ...end.toArray()); oAlong.push(0, length) }
    }
  }
  return {
    blocked: new Float32Array(blocked), open: new Float32Array(open),
    blockedAlong: new Float32Array(bAlong), openAlong: new Float32Array(oAlong),
    count: { blocked: blocked.length / 6, open: open.length / 6 },
  }
}

/** Lines with a soft pulse travelling along the light direction. */
export function rayMaterial(color: THREE.ColorRepresentation, base: number, pulse: number) {
  return new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, color: { value: new THREE.Color(color) }, base: { value: base }, pulse: { value: pulse } },
    vertexShader: /* glsl */ `
      attribute float along;
      varying float vAlong;
      void main() {
        vAlong = along;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float time, base, pulse;
      uniform vec3 color;
      varying float vAlong;
      void main() {
        float p = fract(vAlong * 0.45 - time * 0.35);
        float a = base + pulse * smoothstep(0.82, 1.0, p);
        gl_FragColor = vec4(color * a, a);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  })
}

export function rayLines(positions: Float32Array, along: Float32Array, material: THREE.Material) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  g.setAttribute('along', new THREE.BufferAttribute(along, 1))
  const lines = new THREE.LineSegments(g, material)
  lines.frustumCulled = false
  lines.castShadow = false
  lines.receiveShadow = false
  return lines
}

