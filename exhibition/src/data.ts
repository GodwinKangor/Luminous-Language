import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { bounds as frameBounds, makeFrame, STRAIGHT, type Frame, type Room } from './engine/aim'
import type { MirrorPieceResult, Role, ShadowSide } from './engine/mirrorPieces'
import type { BuiltPiece, Mask } from './engine/sculpt'
import { markMirror } from './scene/reflectionPass'

export interface Projection {
  light_direction: [number, number, number]
  mask_shape: [number, number]
  wall: { point: [number, number, number]; normal: [number, number, number] }
}

export interface Artwork {
  id: string
  title: string
  words: { a: string; b: string }
  glb: string
  masks: { a: string; b: string }
  grid: { shape_xyz: [number, number, number]; spacing_m: number; bounds_min_m: [number, number, number]; bounds_max_m: [number, number, number] }
  projections: { a: Projection; b: Projection }
  pieces: { node: string; centre_m: [number, number, number] }[]
  triangles: number
  verified: { mesh_iou: { a: number; b: number }; rendered_iou: { a: number; b: number }; renderer: string; sun_degrees: number }
  stills: Partial<Record<'both' | 'light_a' | 'light_b', WebImage>>
  process: Partial<Record<'mask_a' | 'mask_b' | 'clay' | 'shadow_a' | 'shadow_b' | 'compare_a', WebImage>>
  pieces_count: number
  rendered_seams: { a: number | null; b: number | null }
  shadow_controls: Record<'control_mirror' | 'control_half_voxel' | 'control_absent', { a: number | null; b: number | null }>
}

export interface WebImage { src: string; width: number; height: number }

export interface Index {
  schema: string
  artworks: Artwork[]
  morphs: { from: string; to: string; file: string }[]
  font: string
}

export interface MorphFile {
  moves: { from: string; to: string; kind: 'move' | 'merge' | 'split' }[]
}

/** A sculpture ready to draw: pieces with Y-up centres and geometry around them. */
export interface PieceSet {
  key: string
  names: string[]
  centres: THREE.Vector3[]
  geometries: THREE.BufferGeometry[]
  bounds: { min: [number, number, number]; max: [number, number, number] } // world, Z up
  frame: Frame // lattice placement and the light angles it was built for
  verified: boolean // Blender-verified curated build
  /** Mirror-piece sculptures: each piece's role, which wall gets the shadow word, the mirrors' normal. */
  mirrorPieces?: { roles: Role[]; shadowSide: ShadowSide; normal: [number, number] }
  masks?: { a: Mask; b: Mask }
}

/** World (Z up) to three.js (Y up). */
export const toThree = (v: readonly number[]) => new THREE.Vector3(v[0], v[2], -v[1])

export async function loadIndex(): Promise<Index> {
  const r = await fetch('data/index.json')
  if (!r.ok) throw new Error('data/index.json missing: run lula export-web')
  return r.json()
}

export async function loadJSON<T>(url: string): Promise<T> {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${url}: ${r.status}`)
  return r.json()
}

export async function loadMask(url: string): Promise<Mask> {
  const img = new Image()
  img.src = url
  await img.decode()
  const c = document.createElement('canvas')
  c.width = img.width
  c.height = img.height
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.drawImage(img, 0, 0)
  const px = g.getImageData(0, 0, c.width, c.height).data
  const data = new Uint8Array(c.width * c.height)
  for (let i = 0; i < data.length; i++) data[i] = +(px[i * 4] > 127)
  return { rows: c.height, cols: c.width, data }
}

function flat(geometry: THREE.BufferGeometry) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry
  g.computeVertexNormals() // non-indexed: one normal per face, so hard edges
  g.computeBoundingSphere()
  return g
}

const glbCache = new Map<string, Promise<PieceSet>>()

export function loadArtworkSet(art: Artwork, room: Room): Promise<PieceSet> {
  if (!glbCache.has(art.id)) {
    glbCache.set(art.id, new GLTFLoader().loadAsync(art.glb).then(gltf => {
      const byName = new Map<string, THREE.Mesh>()
      gltf.scene.traverse(o => { if ((o as THREE.Mesh).isMesh) byName.set(o.name, o as THREE.Mesh) })
      const names = art.pieces.map(p => p.node)
      const meshes = names.map(n => {
        const m = byName.get(n)
        if (!m) throw new Error(`${art.id}: GLB has no node ${n}`)
        return m
      })
      gltf.scene.updateMatrixWorld(true)
      return {
        key: art.id, names,
        centres: meshes.map(m => new THREE.Vector3().setFromMatrixPosition(m.matrixWorld)),
        geometries: meshes.map(m => flat(m.geometry.clone())),
        bounds: { min: art.grid.bounds_min_m, max: art.grid.bounds_max_m },
        frame: makeFrame(art.grid.shape_xyz[0], art.grid.shape_xyz[1], art.grid.shape_xyz[2], art.grid.spacing_m, art.grid.bounds_min_m[2], STRAIGHT, room),
        verified: true,
      }
    }))
  }
  return glbCache.get(art.id)!
}

export function liveSet(key: string, pieces: BuiltPiece[], frame: Frame, masks: { a: Mask; b: Mask }): PieceSet {
  return {
    key, names: pieces.map(p => `piece_${p.id}`), masks, frame, bounds: frameBounds(frame), verified: false,
    centres: pieces.map(p => new THREE.Vector3(...p.centre)),
    geometries: pieces.map(p => {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(p.positions, 3))
      return flat(g)
    }),
  }
}

export function mirrorPieceSet(key: string, res: MirrorPieceResult, masks: { a: Mask; b: Mask }): PieceSet {
  return {
    key, masks, frame: res.frame, bounds: frameBounds(res.frame), verified: false,
    names: res.pieces.map(p => `${p.role}_${p.id}`),
    centres: res.pieces.map(p => new THREE.Vector3(...p.centre)),
    geometries: res.pieces.map(p => {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(p.positions, 3))
      const f = flat(g)
      markMirror(f, p.role === 'mirror')
      return f
    }),
    mirrorPieces: { roles: res.pieces.map(p => p.role), shadowSide: res.shadowSide, normal: res.mirrorNormal },
  }
}
