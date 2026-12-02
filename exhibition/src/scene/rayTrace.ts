/**
 * Visible light rays. Each light is a parallel beam, so rays are drawn parallel,
 * never as a cone. Rays are laid out on the wall's own lattice (one per sampled
 * mask pixel), traced back along the light to a start beyond the sculpture, then
 * cast forward against the sculpture's real triangles: a ray that hits a piece
 * stops there (it is part of a letter's shadow), one that misses reaches the wall.
 */
import * as THREE from 'three'
import { voxelToWorld, type Frame } from '../engine/aim'
import { toThree } from '../data'
import { lightDirection } from './room'

export interface TracedRays {
  blocked: Float32Array // segment endpoints, 6 floats per ray, three.js coordinates
  open: Float32Array
  blockedAlong: Float32Array // metres from the ray's start, per endpoint
  openAlong: Float32Array
  feed: Float32Array // incoming source rays up to the mirror, when the beam starts at a mirror
  feedAlong: Float32Array
  count: { blocked: number; open: number }
}

/** A beam that starts on a mirror plane, fed by a source travelling `feed` (three.js). */
export interface MirrorStart { point: THREE.Vector3; normal: THREE.Vector3; feed: THREE.Vector3 }

export const FEED_LENGTH = 2.4 // metres of incoming source ray drawn before the mirror

export const LEAD_IN = 0.9 // metres of ray drawn before the sculpture

/** stepU, stepZ: spacing along the wall and vertically, in metres. */
export function traceRays(objects: THREE.Object3D[], frame: Frame, kind: 'a' | 'b', stepU: number, stepZ: number, start?: MirrorStart): TracedRays {
  const d = lightDirection(kind, frame.aim)
  const s = frame.spacing
  const u0 = kind === 'a' ? frame.oA : frame.oB
  const u1 = u0 + (kind === 'a' ? frame.nx : frame.ny) * s
  const zMax = frame.zMin + frame.nz * s
  // How far back along the light the sculpture can reach: every footprint corner.
  const corners: THREE.Vector3[] = []
  for (const u of [0, frame.nx]) for (const v of [0, frame.ny]) corners.push(toThree(voxelToWorld(frame, u, v, 0)))
  const caster = new THREE.Raycaster()
  const blocked: number[] = [], open: number[] = [], bAlong: number[] = [], oAlong: number[] = [], feed: number[] = [], fAlong: number[] = []
  for (let u = u0 + stepU / 2; u < u1; u += stepU) {
    for (let z = frame.zMin + stepZ / 2; z < zMax; z += stepZ) {
      const onWall = toThree(kind === 'a' ? [u, frame.room.wallA, z] : [frame.room.wallB, u, z])
      // From a mirror: the ray starts where it leaves the mirror plane.
      const reach = start
        ? onWall.clone().sub(start.point).dot(start.normal) / d.dot(start.normal)
        : Math.max(...corners.map(c => onWall.clone().sub(c).dot(d))) + LEAD_IN
      const o = onWall.clone().addScaledVector(d, -reach)
      if (start) {
        const from = o.clone().addScaledVector(start.feed, -FEED_LENGTH)
        feed.push(...from.toArray(), ...o.toArray())
        fAlong.push(0, FEED_LENGTH)
      }
      caster.set(o, d)
      caster.far = reach
      const hit = caster.intersectObjects(objects, false)[0]
      const length = hit ? hit.distance : reach
      const end = o.clone().addScaledVector(d, length)
      if (hit) { blocked.push(...o.toArray(), ...end.toArray()); bAlong.push(0, length) }
      else { open.push(...o.toArray(), ...end.toArray()); oAlong.push(0, length) }
    }
  }
  return {
    blocked: new Float32Array(blocked), open: new Float32Array(open),
    blockedAlong: new Float32Array(bAlong), openAlong: new Float32Array(oAlong),
    feed: new Float32Array(feed), feedAlong: new Float32Array(fAlong),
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

export interface MirrorRays extends TracedRays {
  bounced: Float32Array // reflected segments, from the mirror to where they stop
  bouncedAlong: Float32Array
}

/**
 * Mirror pieces: source rays across the shadow word's lattice. A ray that meets a
 * mirror's reflecting face (normal n) bounces, and the bounce is traced on against
 * the same triangles until it meets the light wall or anything else.
 */
export function traceMirrorRays(objects: THREE.Object3D[], frame: Frame, side: 'a' | 'b', n: THREE.Vector3, dL: THREE.Vector3, stepU: number, stepZ: number): MirrorRays {
  const base = traceRays(objects, frame, side, stepU, stepZ)
  const caster = new THREE.Raycaster()
  const bounced: number[] = [], along: number[] = []
  const light = side === 'a' ? 'b' : 'a'
  for (let i = 0; i < base.blocked.length; i += 6) {
    const o = new THREE.Vector3(base.blocked[i], base.blocked[i + 1], base.blocked[i + 2])
    const e = new THREE.Vector3(base.blocked[i + 3], base.blocked[i + 4], base.blocked[i + 5])
    const d = e.clone().sub(o).normalize()
    caster.set(o, d)
    caster.far = o.distanceTo(e) + 1e-4
    const hit = caster.intersectObjects(objects, false)[0]
    if (!hit || hit.object.userData.role !== 'mirror') continue
    const faceN = hit.face!.normal.clone().transformDirection(hit.object.matrixWorld)
    if (faceN.dot(n) < 0.999) continue // an edge or the back of a plate
    const start = hit.point.clone().addScaledVector(dL, 1e-5)
    // Distance along dL to the light wall (three.js: wall B is x = wallB, wall A is z = -wallA).
    const wall = light === 'b' ? (frame.room.wallB - start.x) / dL.x : (-frame.room.wallA - start.z) / dL.z
    caster.set(start, dL)
    caster.far = Math.abs(wall)
    const block = caster.intersectObjects(objects, false)[0]
    const len = block ? block.distance : Math.abs(wall)
    const end = start.clone().addScaledVector(dL, len)
    bounced.push(...start.toArray(), ...end.toArray())
    along.push(base.blockedAlong[i / 3 + 1], base.blockedAlong[i / 3 + 1] + len)
  }
  return { ...base, bounced: new Float32Array(bounced), bouncedAlong: new Float32Array(along) }
}
