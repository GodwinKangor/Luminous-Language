/**
 * The shared room, its two aimable parallel-beam lights, and the flashlight
 * bodies that show where each beam comes from. three.js is Y up.
 */
import * as THREE from 'three'
import { directions, type Aim, type Room } from '../engine/aim'
import { toThree, type PieceSet } from '../data'

export type { Room }

export const LIGHT_DISTANCE = 8
export const FLASHLIGHT_DISTANCE = 3.7
export const SHADOW_MAP = new THREE.Vector2(8192, 2048)

/** Direction a light travels, in three.js coordinates. */
export function lightDirection(kind: 'a' | 'b', aim: Aim): THREE.Vector3 {
  return toThree(directions(aim)[kind])
}

export function centreOf(set: Pick<PieceSet, 'bounds'>): THREE.Vector3 {
  const { min, max } = set.bounds
  return toThree([(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2])
}

/**
 * A directional light aimed through `centre`. Its orthographic shadow camera is
 * wide enough for the whole room at any allowed angle.
 */
export function makeLight(kind: 'a' | 'b', centre: THREE.Vector3, intensity: number, color: THREE.ColorRepresentation, aim: Aim) {
  const light = new THREE.DirectionalLight(color, intensity)
  light.castShadow = true
  light.shadow.mapSize.copy(SHADOW_MAP)
  const cam = light.shadow.camera as THREE.OrthographicCamera
  cam.left = -3.6
  cam.right = 3.6
  cam.top = 0.85
  cam.bottom = -0.85
  cam.near = 0.5
  cam.far = 2 * LIGHT_DISTANCE
  cam.updateProjectionMatrix()
  light.shadow.bias = -0.00005
  light.shadow.normalBias = 0
  light.name = `light_${kind}`
  aimLight(light, kind, centre, aim)
  return light
}

export function aimLight(light: THREE.DirectionalLight, kind: 'a' | 'b', centre: THREE.Vector3, aim: Aim) {
  light.position.copy(centre).addScaledVector(lightDirection(kind, aim), -LIGHT_DISTANCE)
  light.target.position.copy(centre)
  light.target.updateMatrixWorld()
}

/**
 * A large flashlight: a barrel with a glowing lens as wide as the beam's core.
 * Only a marker for where the parallel beam comes from; it casts no shadow.
 */
export function makeFlashlight(color: THREE.ColorRepresentation) {
  const g = new THREE.Group()
  const body = new THREE.MeshStandardMaterial({ color: '#2b2b2e', roughness: 0.4, metalness: 0.7 })
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.34, 1.1, 48, 1, true), body)
  barrel.rotation.x = Math.PI / 2 // along the local z axis
  const back = new THREE.Mesh(new THREE.CircleGeometry(0.34, 48), body)
  back.position.z = -0.55
  back.rotation.y = Math.PI
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.4, 48), new THREE.MeshBasicMaterial({ color, toneMapped: false }))
  lens.name = 'lens'
  lens.position.z = 0.551
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.025, 12, 64), body)
  rim.position.z = 0.55
  g.add(barrel, back, lens, rim)
  g.traverse(o => { o.castShadow = false; o.receiveShadow = false })
  return g
}

/** Put a flashlight on its beam, lens facing the sculpture. */
export function placeFlashlight(f: THREE.Object3D, kind: 'a' | 'b', centre: THREE.Vector3, aim: Aim) {
  const d = lightDirection(kind, aim)
  f.position.copy(centre).addScaledVector(d, -FLASHLIGHT_DISTANCE)
  f.lookAt(centre)
}

/** Wall planes and floor. */
export function makeRoom(room: Room, material: THREE.Material, floorMaterial: THREE.Material, only?: 'a' | 'b') {
  const g = new THREE.Group()
  const height = 4.2, reach = 14
  const corner = toThree([room.wallB, room.wallA, 0])
  if (only !== 'b') {
    const a = new THREE.Mesh(new THREE.PlaneGeometry(reach, height), material)
    a.position.set(corner.x + reach / 2, height / 2, corner.z) // faces +z: towards the sculpture
    a.receiveShadow = true
    a.name = 'wall_a'
    g.add(a)
  }
  if (only !== 'a') {
    const b = new THREE.Mesh(new THREE.PlaneGeometry(reach, height), material)
    b.rotation.y = Math.PI / 2 // faces +x
    b.position.set(corner.x, height / 2, corner.z + reach / 2)
    b.receiveShadow = true
    b.name = 'wall_b'
    g.add(b)
  }
  if (!only) {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(reach, reach), floorMaterial)
    f.rotation.x = -Math.PI / 2
    f.position.set(corner.x + reach / 2, 0, corner.z + reach / 2)
    f.receiveShadow = true
    f.name = 'floor'
    g.add(f)
  }
  return g
}

// ---- one source and a mirror --------------------------------------------------

/** Objects only the source light's shadow camera (and the viewer) see. */
export const MIRROR_LAYER = 3
/** Any non-zero layer makes three.js use a shadow camera's own layers, not the viewer's. */
export const PRIVATE_LAYER = 5

export const MIRROR_REFLECTANCE = 0.9

/** A thin silvered slab, 1 x 1 m, to be scaled to the mirror's size. */
export function makeMirrorMesh(material: THREE.Material) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.03), material)
  m.name = 'mirror'
  m.castShadow = true // it blocks the source beam behind it
  m.receiveShadow = false
  m.layers.set(MIRROR_LAYER)
  return m
}

export function placeMirrorMesh(mesh: THREE.Object3D, p: { centre: [number, number, number]; normal: [number, number]; width: number; height: number }) {
  const c = toThree(p.centre)
  mesh.position.copy(c)
  mesh.scale.set(p.width, p.height, 1)
  mesh.lookAt(c.clone().add(toThree([p.normal[0], p.normal[1], 0])))
  mesh.updateMatrixWorld()
}

/**
 * Light A's shadow window must include the mirror (its shadow lands on wall A);
 * light B's must not see the mirror at all (its light starts there).
 */
export function setShadowLayers(lights: { a: THREE.DirectionalLight; b: THREE.DirectionalLight }, mirror: boolean) {
  for (const [k, l] of Object.entries(lights)) {
    const layers = l.shadow.camera.layers
    layers.set(0)
    layers.enable(PRIVATE_LAYER)
    if (mirror && k === 'a') layers.enable(MIRROR_LAYER)
  }
}

/** Widen a light's orthographic shadow window sideways to cover `points` (three.js). */
export function fitShadowWindow(light: THREE.DirectionalLight, points: THREE.Vector3[], margin = 0.3) {
  const cam = light.shadow.camera as THREE.OrthographicCamera
  const dir = light.target.position.clone().sub(light.position).normalize()
  const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize()
  const offs = points.map(p => p.clone().sub(light.target.position).dot(right))
  cam.left = Math.min(-3.6, Math.min(...offs) - margin)
  cam.right = Math.max(3.6, Math.max(...offs) + margin)
  cam.updateProjectionMatrix()
}

export function resetShadowWindow(light: THREE.DirectionalLight) {
  const cam = light.shadow.camera as THREE.OrthographicCamera
  cam.left = -3.6
  cam.right = 3.6
  cam.updateProjectionMatrix()
}
