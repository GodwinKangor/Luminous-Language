import { OrbitControls } from '@react-three/drei'
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { Reflector } from 'three/examples/jsm/objects/Reflector.js'
import type { OrbitControls as OrbitImpl } from 'three-stdlib'
import { ANGLE_LIMIT, directions, footprint, type Aim } from '../engine/aim'
import type { MirrorPlacement } from '../engine/mirror'
import { toThree, type PieceSet } from '../data'
import { setBeam, updateBeamView, withBeamMask } from './beamMask'
import { MATERIAL_INFO, mirrorPieceMaterials, sculptureMaterial, type MaterialKind } from './materials'
import { reflect } from '../engine/mirror'
import { ReflectionPass, SCULPTURE_LAYER } from './reflectionPass'
import { Rays } from './Rays'
import {
  aimLight, fitShadowWindow, makeFlashlight, makeLight, makeMirrorMesh, makeRoom, MIRROR_LAYER, MIRROR_REFLECTANCE,
  placeFlashlight, placeMirrorMesh, resetShadowWindow, setShadowLayers, type Room,
} from './room'
import { MorphingSculpture, Sculpture, type Morph } from './Sculpture'

export type LightMode = 'both' | 'a' | 'b'
export type Setup = 'two' | 'one' | 'pieces'

export interface LightStyle { color: string; intensity: number }

export interface GalleryHandle { resetView: () => void }

const plaster = withBeamMask(new THREE.MeshStandardMaterial({ color: '#c8c3bb', roughness: 1 }))
const floor = withBeamMask(new THREE.MeshStandardMaterial({ color: '#2a2826', roughness: 0.95 }))
const shadowOnly = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })

const HOME_TARGET = toThree([-0.4, 0.4, 1.18])
const HOME_POSITION = HOME_TARGET.clone().add(toThree([1, -1, 0.62]).normalize().multiplyScalar(11.5))
const CENTRE = new THREE.Vector3(0, 1.33, 0)

interface LightProps {
  setup: Setup
  mode: LightMode
  aim: Aim
  mirror: MirrorPlacement | null
  set: PieceSet | null
  styles: { a: LightStyle; b: LightStyle }
  shadowStrength: number
  onDrag: (kind: 'a' | 'b', angle: number) => void
  onDragState: (kind: 'a' | 'b' | null) => void
}

/** Beams, flashlights and (with one source) the mirror. Dragging a flashlight swings its beam. */
function Lights({ setup, mode, aim, mirror, set, styles, shadowStrength, onDrag, onDragState }: LightProps) {
  const { camera, gl, controls } = useThree() as unknown as { camera: THREE.Camera; gl: THREE.WebGLRenderer; controls: OrbitImpl | null }
  const rig = useMemo(() => {
    const out = {} as Record<'a' | 'b', { light: THREE.DirectionalLight; torch: THREE.Group }>
    for (const k of ['a', 'b'] as const) out[k] = { light: makeLight(k, CENTRE, 1, '#fff', { a: 0, b: 0 }), torch: makeFlashlight('#fff') }
    return out
  }, [])
  const glass = useMemo(() => {
    const caster = makeMirrorMesh(shadowOnly) // invisible: blocks the source beam
    const face = new Reflector(new THREE.PlaneGeometry(1, 1), {
      color: 0xb9bec4, textureWidth: 1024, textureHeight: 512, clipBias: 0.003,
    })
    face.layers.set(MIRROR_LAYER)
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.04, 1.1, 0.04), new THREE.MeshStandardMaterial({ color: '#9a9ca0', roughness: 0.35, metalness: 0.8 }))
    frame.layers.set(MIRROR_LAYER)
    return { caster, face, frame }
  }, [])
  useEffect(() => { camera.layers.enable(MIRROR_LAYER) }, [camera])

  const one = setup === 'one'
  const source = setup === 'pieces' ? (set?.mirrorPieces?.shadowSide ?? 'a') : null
  setShadowLayers({ a: rig.a.light, b: rig.b.light }, one)
  for (const k of ['a', 'b'] as const) {
    const { light, torch } = rig[k]
    const on = source ? k === source : mode === 'both' || mode === k
    const style = one || source ? styles.a : styles[k]
    aimLight(light, k, CENTRE, aim)
    placeFlashlight(torch, k, CENTRE, aim)
    torch.visible = source ? k === source : !one || k === 'a'
    light.visible = on
    light.layers.enable(SCULPTURE_LAYER) // the reflection pass needs the source
    light.color.set(style.color)
    light.intensity = style.intensity * (one && k === 'b' ? MIRROR_REFLECTANCE : 1)
    light.shadow.intensity = shadowStrength
    const lens = torch.getObjectByName('lens') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
    lens.material.color.set(on || one ? style.color : '#222')
  }

  const showMirror = one && !!mirror
  glass.caster.visible = glass.face.visible = glass.frame.visible = showMirror
  if (mirror) {
    placeMirrorMesh(glass.caster, mirror)
    placeMirrorMesh(glass.face, { ...mirror, width: mirror.width * 0.98, height: mirror.height * 0.94 })
    glass.face.position.add(toThree([mirror.normal[0], mirror.normal[1], 0]).multiplyScalar(0.016))
    placeMirrorMesh(glass.frame, mirror)
  }
  // The reflected beam exists only where the mirror sends it (see beamMask.ts).
  setBeam(showMirror ? mirror : null, showMirror ? directions(aim).b : null)
  if (showMirror && set) {
    const { corners } = footprint(set.frame)
    const ends = [-1, 1].map(s => toThree([mirror!.centre[0] + (s * mirror!.along[0] * mirror!.width) / 2, mirror!.centre[1] + (s * mirror!.along[1] * mirror!.width) / 2, CENTRE.y]))
    fitShadowWindow(rig.a.light, [...corners.map(c => toThree([c[0], c[1], CENTRE.y])), ...ends])
  } else resetShadowWindow(rig.a.light)
  resetShadowWindow(rig.b.light)
  useFrame(({ camera: c }) => updateBeamView(c), -1)

  const drag = useRef<'a' | 'b' | null>(null)
  useEffect(() => {
    const el = gl.domElement
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -CENTRE.y)
    const ray = new THREE.Raycaster(), hit = new THREE.Vector3(), ndc = new THREE.Vector2()
    const move = (e: PointerEvent) => {
      const k = drag.current
      if (!k) return
      const r = el.getBoundingClientRect()
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      ray.setFromCamera(ndc, camera)
      if (!ray.ray.intersectPlane(plane, hit)) return
      const x = hit.x - CENTRE.x, y = -(hit.z - CENTRE.z) // world x, y relative to the sculpture
      // Flashlight A sits at -dA = (-sin a, -cos a); flashlight B at -dB = (cos b, -sin b).
      const deg = (k === 'a' ? Math.atan2(-x, -y) : Math.atan2(-y, x)) * 180 / Math.PI
      onDrag(k, Math.max(-ANGLE_LIMIT, Math.min(ANGLE_LIMIT, Math.round(deg))))
    }
    const up = () => {
      if (!drag.current) return
      drag.current = null
      if (controls) controls.enabled = true
      onDragState(null)
    }
    el.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    return () => { el.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
  }, [camera, gl, controls, onDrag, onDragState])

  const grab = (k: 'a' | 'b') => (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    drag.current = k
    if (controls) controls.enabled = false
    onDragState(k)
  }

  return (
    <>
      {(['a', 'b'] as const).map(k => (
        <group key={k}>
          <primitive object={rig[k].light} />
          <primitive object={rig[k].light.target} />
          <primitive object={rig[k].torch} onPointerDown={grab(k)}
            onPointerOver={() => { gl.domElement.style.cursor = 'grab' }} onPointerOut={() => { gl.domElement.style.cursor = '' }} />
        </group>
      ))}
      <primitive object={glass.caster} />
      <primitive object={glass.frame} />
      <primitive object={glass.face} />
      <hemisphereLight args={['#ffffff', '#202020', 0.12]} />
    </>
  )
}

/**
 * Mirror pieces: render what the light wall sees looking back along the reflected
 * direction, every frame, so moving the source or the pieces moves the light.
 */
function Reflections({ set, aim, reflectance }: { set: PieceSet | null; aim: Aim; reflectance: number }) {
  const { gl, scene } = useThree()
  const pass = useMemo(() => new ReflectionPass(), [])
  useEffect(() => () => { ReflectionPass.off(); pass.dispose() }, [pass])
  useFrame(() => {
    const mp = set?.mirrorPieces
    if (!set || !mp) { ReflectionPass.off(); return }
    const side = mp.shadowSide, other = side === 'a' ? 'b' : 'a'
    const d = directions(aim)
    const dS = toThree(d[side]).normalize()
    const n = toThree([mp.normal[0], mp.normal[1], 0]).normalize()
    // The pieces stay put while the source swings, so use the live reflection, not the planned one.
    const r = reflect([d[side][0], d[side][1]], mp.normal)
    const dL = toThree([r[0], r[1], 0]).normalize()
    const f = set.frame, s = f.spacing, extra = 1.2
    const region: THREE.Vector3[] = []
    for (const z of [f.zMin, f.zMin + f.nz * s]) {
      if (other === 'b') for (const u of [f.oB - extra, f.oB + f.ny * s + extra]) region.push(toThree([f.room.wallB, u, z]))
      else for (const u of [f.oA - extra, f.oA + f.nx * s + extra]) region.push(toThree([u, f.room.wallA, z]))
    }
    pass.configure(dL, n, dS, region)
    pass.render(gl, scene, reflectance)
  }, -2)
  return null
}

function Controls({ handle }: { handle: React.Ref<GalleryHandle> }) {
  const ref = useRef<OrbitImpl>(null)
  const { camera } = useThree()
  useImperativeHandle(handle, () => ({
    resetView: () => {
      camera.position.copy(HOME_POSITION)
      ref.current?.target.copy(HOME_TARGET)
      ref.current?.update()
    },
  }))
  return <OrbitControls ref={ref} target={HOME_TARGET} enablePan={false} minDistance={3} maxDistance={20}
    maxPolarAngle={Math.PI / 2 - 0.05} makeDefault />
}

function Pieces({ set, morph, onMorphDone, material }: { set: PieceSet | null; morph: Morph | null; onMorphDone: () => void; material: MaterialKind }) {
  const { gl } = useThree()
  const m = sculptureMaterial(material, gl)
  const roles = mirrorPieceMaterials(gl)
  return morph ? <MorphingSculpture morph={morph} material={m} roles={roles} onDone={onMorphDone} />
    : set ? <Sculpture set={set} material={m} roles={roles} /> : null
}

interface Props {
  room: Room
  set: PieceSet | null
  morph: Morph | null
  onMorphDone: () => void
  setup: Setup
  lights: LightMode
  aim: Aim
  mirror: MirrorPlacement | null
  styles: { a: LightStyle; b: LightStyle }
  material: MaterialKind
  onDrag: (kind: 'a' | 'b', angle: number) => void
  onDragState: (kind: 'a' | 'b' | null) => void
  rays: boolean
  animate: boolean
  label: string
}

export const Gallery = forwardRef<GalleryHandle, Props>(function Gallery(p, handle) {
  const roomGroup = useMemo(() => makeRoom(p.room, plaster, floor), [p.room])
  useEffect(() => () => roomGroup.traverse(o => (o as THREE.Mesh).geometry?.dispose()), [roomGroup])
  const raysMatchLights = p.set && p.set.frame.aim.a === p.aim.a && p.set.frame.aim.b === p.aim.b
  const one = p.setup === 'one'
  return (
    <Canvas shadows={{ type: THREE.PCFShadowMap }} dpr={[1, 2]} role="img" aria-label={p.label}
      camera={{ position: HOME_POSITION.toArray(), fov: 40, near: 0.1, far: 60 }}
      gl={{ antialias: true, toneMapping: THREE.AgXToneMapping, preserveDrawingBuffer: true }}>
      <color attach="background" args={['#0c0c0d']} />
      <primitive object={roomGroup} />
      <Lights setup={p.setup} mode={p.lights} aim={p.aim} mirror={p.mirror} set={p.set} styles={p.styles}
        shadowStrength={MATERIAL_INFO[p.material].shadow} onDrag={p.onDrag} onDragState={p.onDragState} />
      <Pieces set={p.set} morph={p.morph} onMorphDone={p.onMorphDone} material={p.material} />
      {p.setup === 'pieces' && <Reflections set={p.morph ? null : p.set} aim={p.aim} reflectance={MIRROR_REFLECTANCE} />}
      {p.rays && p.set && !p.morph && raysMatchLights && (
        <Rays set={p.set} animate={p.animate} kinds={p.lights === 'both' ? ['a', 'b'] : [p.lights]}
          colours={{ a: p.styles.a.color, b: one ? p.styles.a.color : p.styles.b.color }} mirror={one ? p.mirror : null} />
      )}
      <Controls handle={handle} />
    </Canvas>
  )
})
