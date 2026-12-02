/**
 * Measures this browser's real shadows, like blender/shadow_validation.py.
 *
 * URL: ?validate=<artwork id>&wall=a|b[&aim=A,B][&control=mirror|absent]
 *      ?validate=live&words=SWAHILI,ENGLISH&wall=a|b[&aim=A,B]
 * The wall is rendered in linear light with only its own light, with and
 * without the sculpture, by an orthographic camera that faces the wall
 * square-on at the word. The result is published on window.__lula for
 * scripts/validate-web.mjs.
 */
import { Canvas, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import type { Mask } from '../engine/sculpt'
import { toThree, type PieceSet } from '../data'
import { directions, footprint } from '../engine/aim'
import type { MirrorPlacement } from '../engine/mirror'
import { setBeam, updateBeamView, withBeamMask } from '../scene/beamMask'
import { reflect } from '../engine/mirror'
import { ReflectionPass, SCULPTURE_LAYER } from '../scene/reflectionPass'
import { fitShadowWindow, makeLight, makeMirrorMesh, makeRoom, MIRROR_REFLECTANCE, placeMirrorMesh, setShadowLayers, type Room } from '../scene/room'
import { Sculpture } from '../scene/Sculpture'
import { scoreShadow, type Score } from './metrics'

export const PX = 2
export const MARGIN = 8
const CAMERA_GAP = 0.05 // metres in front of the wall

declare global {
  interface Window { __lula?: { status: 'done' | 'error'; score?: Score; error?: string; renderer?: string; size?: [number, number]; aim?: { a: number; b: number } } }
}

const white = withBeamMask(new THREE.MeshLambertMaterial({ color: '#ffffff' }))
const dark = new THREE.MeshLambertMaterial({ color: '#111111' })

interface LightWord {
  pass: ReflectionPass
  reference: THREE.DirectionalLight
  configure: () => void
}

/**
 * For a word made of light (mirror pieces) the lit render has only the reflections and
 * the reference has a plain light of the same strength along the reflected direction.
 * Their ratio is the share of each wall point the mirrors light; it is scored as
 * 1 - ratio so that lit letters count like dark ones.
 */
function Measure({ set, mask, kind, control, lightWord }: { set: PieceSet; mask: Mask; kind: 'a' | 'b'; control: string; lightWord: LightWord | null }) {
  const { gl, scene } = useThree()
  useEffect(() => {
    try {
      const f = set.frame
      const s = f.spacing
      if (mask.rows !== f.nz || mask.cols !== (kind === 'a' ? f.nx : f.ny)) throw new Error('mask does not match the sculpture')
      const zc = f.zMin + (f.nz * s) / 2
      const centre = kind === 'a'
        ? toThree([f.oA + (f.nx * s) / 2, f.room.wallA - CAMERA_GAP, zc])
        : toThree([f.room.wallB + CAMERA_GAP, f.oB + (f.ny * s) / 2, zc])
      const into = toThree(kind === 'a' ? [0, 1, 0] : [-1, 0, 0]) // towards the wall
      const W = (mask.cols + 2 * MARGIN) * s, H = (mask.rows + 2 * MARGIN) * s
      const cam = new THREE.OrthographicCamera(-W / 2, W / 2, H / 2, -H / 2, 1e-3, 4 * CAMERA_GAP)
      cam.position.copy(centre)
      cam.up.set(0, 1, 0)
      cam.lookAt(centre.clone().add(into))
      cam.updateMatrixWorld()
      const w = (mask.cols + 2 * MARGIN) * PX, h = (mask.rows + 2 * MARGIN) * PX
      const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType })
      const read = (reflections: boolean) => {
        if (lightWord) {
          lightWord.reference.visible = !reflections
          if (reflections) { lightWord.configure(); lightWord.pass.render(gl, scene, MIRROR_REFLECTANCE) } else ReflectionPass.off()
        }
        gl.setRenderTarget(rt)
        updateBeamView(cam)
        gl.shadowMap.needsUpdate = true
        gl.render(scene, cam)
        const px = new Float32Array(w * h * 4)
        gl.readRenderTargetPixels(rt, 0, 0, w, h, px)
        gl.setRenderTarget(null)
        const out = new Float32Array(w * h)
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[(h - 1 - y) * w + x] = px[(y * w + x) * 4] // flip rows
        return out
      }
      const sculpture = scene.getObjectByName('sculpture')!
      if (control === 'mirror') sculpture.scale.set(-1, 1, -1) // half turn about the vertical axis
      sculpture.visible = control !== 'absent'
      const lit = read(true)
      sculpture.visible = false
      const reference = read(false)
      let lowest = Infinity
      const ratio = new Float32Array(w * h)
      for (let i = 0; i < ratio.length; i++) {
        lowest = Math.min(lowest, reference[i])
        ratio[i] = lightWord ? 1 - lit[i] / reference[i] : lit[i] / reference[i]
      }
      if (!(lowest > 0.05)) throw new Error('wall is not evenly lit without the sculpture')
      if (new URLSearchParams(location.search).get('debug') === '1') (window as unknown as { __lulaRatio: number[] }).__lulaRatio = Array.from(ratio)
      const ctx = gl.getContext()
      const dbg = ctx.getExtension('WEBGL_debug_renderer_info')
      window.__lula = {
        status: 'done', score: scoreShadow(ratio, w, h, mask.data, mask.rows, mask.cols, PX, MARGIN), aim: f.aim,
        renderer: dbg ? String(ctx.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : 'unknown', size: [w, h],
      }
      rt.dispose()
    } catch (e) {
      window.__lula = { status: 'error', error: String(e) }
    }
  }, [gl, scene, set, mask, kind, control, lightWord])
  return null
}

export function ValidateView({ set, mask, kind, room, control, mirror }: { set: PieceSet; mask: Mask; kind: 'a' | 'b'; room: Room; control: string; mirror: MirrorPlacement | null }) {
  const roomGroup = useMemo(() => makeRoom(room, white, white, kind), [room, kind])
  const { light, caster, lightWord } = useMemo(() => {
    const centre = new THREE.Vector3(0, set.frame.zMin + (set.frame.nz * set.frame.spacing) / 2, 0)
    const mp = set.mirrorPieces
    if (mp && kind !== mp.shadowSide) {
      // Light wall of mirror pieces: the source only feeds the reflection pass (its layer),
      // the measuring camera sees the wall lit by reflections alone.
      const source = makeLight(mp.shadowSide, centre, 3, '#ffffff', set.frame.aim)
      const ghost = makeLight(kind, centre, 0, '#000', set.frame.aim)
      setShadowLayers(mp.shadowSide === 'a' ? { a: source, b: ghost } : { a: ghost, b: source }, false)
      source.layers.set(SCULPTURE_LAYER)
      const d = directions(set.frame.aim)
      const r2 = reflect([d[mp.shadowSide][0], d[mp.shadowSide][1]], mp.normal)
      const dL = toThree([r2[0], r2[1], 0]).normalize()
      const reference = new THREE.DirectionalLight('#ffffff', 3 * MIRROR_REFLECTANCE)
      reference.position.copy(centre).addScaledVector(dL, -8)
      reference.target.position.copy(centre)
      reference.target.updateMatrixWorld()
      const pass = new ReflectionPass()
      const f = set.frame, s = f.spacing
      const region: THREE.Vector3[] = []
      for (const z of [f.zMin, f.zMin + f.nz * s]) {
        if (kind === 'b') for (const u of [f.oB - 0.3, f.oB + f.ny * s + 0.3]) region.push(toThree([f.room.wallB, u, z]))
        else for (const u of [f.oA - 0.3, f.oA + f.nx * s + 0.3]) region.push(toThree([u, f.room.wallA, z]))
      }
      const configure = () => pass.configure(dL, toThree([mp.normal[0], mp.normal[1], 0]).normalize(), toThree(d[mp.shadowSide]).normalize(), region)
      setBeam(null, null)
      return { light: source, caster: null, lightWord: { pass, reference, configure } }
    }
    const light = makeLight(kind, centre, kind === 'b' && mirror ? 3 * MIRROR_REFLECTANCE : 3, '#ffffff', set.frame.aim)
    const other = makeLight(kind === 'a' ? 'b' : 'a', centre, 0, '#000', set.frame.aim)
    setShadowLayers(kind === 'a' ? { a: light, b: other } : { a: other, b: light }, !!mirror)
    let caster: THREE.Mesh | null = null
    if (mirror) {
      // One source: on wall A the mirror blocks part of the source beam; on wall B the
      // light is the reflection, limited to what the mirror sends.
      caster = makeMirrorMesh(dark)
      placeMirrorMesh(caster, mirror)
      if (kind === 'a') {
        const { corners } = footprint(set.frame)
        const ends = [-1, 1].map(s => toThree([mirror.centre[0] + (s * mirror.along[0] * mirror.width) / 2, mirror.centre[1] + (s * mirror.along[1] * mirror.width) / 2, centre.y]))
        fitShadowWindow(light, [...corners.map(c => toThree([c[0], c[1], centre.y])), ...ends])
      }
    }
    setBeam(kind === 'b' ? mirror : null, kind === 'b' && mirror ? directions(set.frame.aim).b : null)
    return { light, caster, lightWord: null as LightWord | null }
  }, [set, kind, mirror])
  return (
    <Canvas shadows={{ type: THREE.PCFShadowMap }} flat linear frameloop="never" style={{ width: 64, height: 64 }}>
      <primitive object={roomGroup} />
      <primitive object={light} />
      <primitive object={light.target} />
      {caster && <primitive object={caster} />}
      {lightWord && <primitive object={lightWord.reference} />}
      {lightWord && <primitive object={lightWord.reference.target} />}
      <Sculpture set={set} material={dark} />
      <Measure set={set} mask={mask} kind={kind} control={control} lightWord={lightWord} />
    </Canvas>
  )
}
