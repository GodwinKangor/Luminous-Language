/**
 * The shared room and its two calibrated lights, in three.js (Y up).
 * Light A (Swahili) travels world +Y, light B (English) travels world -X.
 */
import * as THREE from 'three'
import { toThree, type PieceSet } from '../data'

export interface Room {
  wallA: number // world y of wall A
  wallB: number // world x of wall B
}

export const LIGHT_DISTANCE = 8
export const SHADOW_MAP = new THREE.Vector2(8192, 2048)

export function lightDirection(kind: 'a' | 'b'): THREE.Vector3 {
  return toThree(kind === 'a' ? [0, 1, 0] : [-1, 0, 0])
}

export function centreOf(set: Pick<PieceSet, 'bounds'>): THREE.Vector3 {
  const { min, max } = set.bounds
  return toThree([(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2])
}

/**
 * A directional light aimed through `centre`, with an orthographic shadow camera
 * that covers the whole room width at the sculpture's height.
 */
export function makeLight(kind: 'a' | 'b', centre: THREE.Vector3, intensity: number, color: THREE.ColorRepresentation) {
  const light = new THREE.DirectionalLight(color, intensity)
  const d = lightDirection(kind)
  light.position.copy(centre).addScaledVector(d, -LIGHT_DISTANCE)
  light.target.position.copy(centre)
  light.castShadow = true
  light.shadow.mapSize.copy(SHADOW_MAP)
  const cam = light.shadow.camera as THREE.OrthographicCamera
  cam.left = -3.4
  cam.right = 3.4
  cam.top = 0.85
  cam.bottom = -0.85
  cam.near = 0.5
  cam.far = 2 * LIGHT_DISTANCE
  cam.updateProjectionMatrix()
  light.shadow.bias = -0.00005
  light.shadow.normalBias = 0
  light.name = `light_${kind}`
  return light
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
    g.add(f)
  }
  return g
}
