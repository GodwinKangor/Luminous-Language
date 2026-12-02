/**
 * Sculpture materials. Only "matte" is the measured configuration; the others
 * are explorations and the page says so.
 *
 * Shadow maps in a real-time renderer are all-or-nothing, so for see-through
 * materials the shadow is weakened by a fixed amount. Real glass also bends
 * light into bright caustics inside its shadow; that is not simulated.
 */
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

export type MaterialKind = 'matte' | 'shiny' | 'frosted' | 'glass'

export const MATERIAL_INFO: Record<MaterialKind, { label: string; shadow: number; note: string }> = {
  matte: { label: 'Matte', shadow: 1, note: 'Opaque charcoal that scatters light evenly. This is the measured configuration.' },
  shiny: { label: 'Polished', shadow: 1, note: 'Opaque polished metal. It reflects the room but blocks light just the same, so the words are unchanged.' },
  frosted: { label: 'Frosted', shadow: 0.55, note: 'Frosted glass lets part of the light through, so the words turn grey. Approximation: the shadow is weakened by a fixed amount.' },
  glass: { label: 'Glass', shadow: 0.2, note: 'Clear glass lets most light through, so the words almost vanish. Approximation: caustics are not simulated.' },
}

let envMap: THREE.Texture | null = null
export function environment(renderer: THREE.WebGLRenderer) {
  if (!envMap) {
    const pmrem = new THREE.PMREMGenerator(renderer)
    envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    pmrem.dispose()
  }
  return envMap
}

const cache = new Map<MaterialKind, THREE.Material>()

export function sculptureMaterial(kind: MaterialKind, renderer: THREE.WebGLRenderer): THREE.Material {
  if (!cache.has(kind)) {
    const env = environment(renderer)
    const m = {
      matte: () => new THREE.MeshStandardMaterial({ color: '#141416', roughness: 0.55, metalness: 0.15, flatShading: true }),
      shiny: () => new THREE.MeshStandardMaterial({ color: '#c9c6c0', roughness: 0.12, metalness: 1, flatShading: true, envMap: env, envMapIntensity: 1.2 }),
      frosted: () => new THREE.MeshPhysicalMaterial({ color: '#e4ecf1', roughness: 0.45, metalness: 0, transmission: 0.9, thickness: 0.03, ior: 1.5, flatShading: true, envMap: env, envMapIntensity: 0.6 }),
      glass: () => new THREE.MeshPhysicalMaterial({ color: '#f2f8fb', roughness: 0.03, metalness: 0, transmission: 1, thickness: 0.02, ior: 1.5, flatShading: true, envMap: env, envMapIntensity: 1 }),
    }[kind]()
    cache.set(kind, m)
  }
  return cache.get(kind)!
}

let roleMaterials: { mirror: THREE.Material; block: THREE.Material } | null = null

/** Mirror pieces: polished silver plates and matte black blockers. */
export function mirrorPieceMaterials(renderer: THREE.WebGLRenderer) {
  roleMaterials ??= {
    mirror: new THREE.MeshStandardMaterial({ color: '#e8ebee', roughness: 0.04, metalness: 1, flatShading: true, envMap: environment(renderer), envMapIntensity: 1.3 }),
    block: new THREE.MeshStandardMaterial({ color: '#0b0b0c', roughness: 0.9, metalness: 0, flatShading: true }),
  }
  return roleMaterials
}
