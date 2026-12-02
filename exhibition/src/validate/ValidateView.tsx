/**
 * Measures this browser's real shadows, like blender/shadow_validation.py.
 *
 * URL: ?validate=<artwork id>&wall=a|b[&control=mirror|absent]
 *      ?validate=live&words=SWAHILI,ENGLISH&wall=a|b
 * The wall is rendered in linear light with only its own light, with and
 * without the sculpture, by an orthographic camera registered to the mask. The
 * result is published on window.__lula for scripts/validate-web.mjs.
 */
import { Canvas, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import type { Mask } from '../engine/sculpt'
import { toThree, type PieceSet } from '../data'
import { centreOf, lightDirection, makeLight, makeRoom, type Room } from '../scene/room'
import { Sculpture } from '../scene/Sculpture'
import { scoreShadow, type Score } from './metrics'

export const PX = 2
export const MARGIN = 8

declare global {
  interface Window { __lula?: { status: 'done' | 'error'; score?: Score; error?: string; renderer?: string; size?: [number, number] } }
}

const white = new THREE.MeshLambertMaterial({ color: '#ffffff' })
const dark = new THREE.MeshLambertMaterial({ color: '#111111' })

function Measure({ set, mask, kind, room, control }: { set: PieceSet; mask: Mask; kind: 'a' | 'b'; room: Room; control: string }) {
  const { gl, scene } = useThree()
  useEffect(() => {
    try {
      const { min, max } = set.bounds
      const s = (max[2] - min[2]) / mask.rows
      const d = lightDirection(kind)
      // Registration: the mask's centre is the grid centre seen along the light.
      const zc = (min[2] + max[2]) / 2
      const centre = kind === 'a'
        ? toThree([(min[0] + max[0]) / 2, (room.wallA + max[1]) / 2, zc])
        : toThree([(room.wallB + min[0]) / 2, (min[1] + max[1]) / 2, zc])
      const W = (mask.cols + 2 * MARGIN) * s, H = (mask.rows + 2 * MARGIN) * s
      const cam = new THREE.OrthographicCamera(-W / 2, W / 2, H / 2, -H / 2, 1e-3, 10)
      cam.position.copy(centre)
      cam.up.set(0, 1, 0)
      cam.lookAt(centre.clone().add(d))
      cam.updateMatrixWorld()
      const w = (mask.cols + 2 * MARGIN) * PX, h = (mask.rows + 2 * MARGIN) * PX
      const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType })
      const read = () => {
        gl.setRenderTarget(rt)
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
      if (control === 'mirror') { sculpture.scale.set(-1, 1, -1) } // half turn about the vertical axis
      sculpture.visible = control !== 'absent'
      const lit = read()
      sculpture.visible = false
      const reference = read()
      let lowest = Infinity
      const ratio = new Float32Array(w * h)
      for (let i = 0; i < ratio.length; i++) { lowest = Math.min(lowest, reference[i]); ratio[i] = lit[i] / reference[i] }
      if (!(lowest > 0.05)) throw new Error('wall is not evenly lit without the sculpture')
      const ctx = gl.getContext()
      const dbg = ctx.getExtension('WEBGL_debug_renderer_info')
      window.__lula = {
        status: 'done', score: scoreShadow(ratio, w, h, mask.data, mask.rows, mask.cols, PX, MARGIN),
        renderer: dbg ? String(ctx.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : 'unknown', size: [w, h],
      }
      rt.dispose()
    } catch (e) {
      window.__lula = { status: 'error', error: String(e) }
    }
  }, [gl, scene, set, mask, kind, room, control])
  return null
}

export function ValidateView({ set, mask, kind, room, control }: { set: PieceSet; mask: Mask; kind: 'a' | 'b'; room: Room; control: string }) {
  const roomGroup = useMemo(() => makeRoom(room, white, white, kind), [room, kind])
  const light = useMemo(() => makeLight(kind, centreOf(set), 3, '#ffffff'), [set, kind])
  return (
    <Canvas shadows={{ type: THREE.PCFShadowMap }} flat linear frameloop="never" style={{ width: 64, height: 64 }}>
      <primitive object={roomGroup} />
      <primitive object={light} />
      <primitive object={light.target} />
      <Sculpture set={set} material={dark} />
      <Measure set={set} mask={mask} kind={kind} room={room} control={control} />
    </Canvas>
  )
}
