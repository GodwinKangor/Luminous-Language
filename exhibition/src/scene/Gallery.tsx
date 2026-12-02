import { OrbitControls } from '@react-three/drei'
import { Canvas, useThree } from '@react-three/fiber'
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { OrbitControls as OrbitImpl } from 'three-stdlib'
import { toThree, type PieceSet } from '../data'
import { makeLight, makeRoom, type Room } from './room'
import { Rays } from './Rays'
import { MorphingSculpture, Sculpture, type Morph } from './Sculpture'

export type LightMode = 'both' | 'a' | 'b'

export interface GalleryHandle { resetView: () => void }

const charcoal = new THREE.MeshStandardMaterial({ color: '#141416', roughness: 0.55, metalness: 0.15, flatShading: true })
const plaster = new THREE.MeshStandardMaterial({ color: '#c8c3bb', roughness: 1 })
const floor = new THREE.MeshStandardMaterial({ color: '#2a2826', roughness: 0.95 })

const HOME_TARGET = toThree([-0.9, 0.9, 1.18])
const HOME_POSITION = HOME_TARGET.clone().add(toThree([1, -1, 0.62]).normalize().multiplyScalar(9.6))

function Lights({ mode, room }: { mode: LightMode; room: Room }) {
  const centre = new THREE.Vector3(0, 1.33, 0)
  const lights = useMemo(() => ({
    a: makeLight('a', centre, 2.6, '#ffdcae'),
    b: makeLight('b', centre, 2.6, '#bcd8ff'),
  }), [room]) // eslint-disable-line react-hooks/exhaustive-deps
  lights.a.visible = mode !== 'b'
  lights.b.visible = mode !== 'a'
  return (
    <>
      <primitive object={lights.a} />
      <primitive object={lights.a.target} />
      <primitive object={lights.b} />
      <primitive object={lights.b.target} />
      <hemisphereLight args={['#ffffff', '#202020', 0.12]} />
    </>
  )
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
  return <OrbitControls ref={ref} target={HOME_TARGET} enablePan={false} minDistance={3} maxDistance={16}
    maxPolarAngle={Math.PI / 2 - 0.05} makeDefault />
}

interface Props {
  room: Room
  set: PieceSet | null
  morph: Morph | null
  onMorphDone: () => void
  lights: LightMode
  rays: boolean
  animate: boolean
  label: string
}

export const Gallery = forwardRef<GalleryHandle, Props>(function Gallery({ room, set, morph, onMorphDone, lights, rays, animate, label }, handle) {
  const roomGroup = useMemo(() => makeRoom(room, plaster, floor), [room])
  useEffect(() => () => roomGroup.traverse(o => (o as THREE.Mesh).geometry?.dispose()), [roomGroup])
  return (
    <Canvas shadows={{ type: THREE.PCFShadowMap }} dpr={[1, 2]} role="img" aria-label={label}
      camera={{ position: HOME_POSITION.toArray(), fov: 40, near: 0.1, far: 60 }}
      gl={{ antialias: true, toneMapping: THREE.AgXToneMapping, preserveDrawingBuffer: true }}>
      <color attach="background" args={['#0c0c0d']} />
      <primitive object={roomGroup} />
      <Lights mode={lights} room={room} />
      {morph ? <MorphingSculpture morph={morph} material={charcoal} onDone={onMorphDone} />
        : set ? <Sculpture set={set} material={charcoal} /> : null}
      {rays && set && !morph && (
        <Rays set={set} room={room} animate={animate} kinds={lights === 'both' ? ['a', 'b'] : [lights]} />
      )}
      <Controls handle={handle} />
    </Canvas>
  )
})
