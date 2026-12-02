/**
 * Limits the reflected beam to the light the mirror actually sends.
 *
 * A real-time directional light lights an endless slab of space; light reflected
 * by a mirror only exists downstream of the mirror, in a beam with the mirror's
 * outline. Materials patched here trace each shaded point back along the
 * reflected direction and keep that light only if the line passes through the
 * mirror. Other lights are untouched. The source beam itself is not limited.
 */
import * as THREE from 'three'
import type { MirrorPlacement } from '../engine/mirror'
import { toThree } from '../data'

export const beam = {
  uBeamOn: { value: 0 },
  uBeamDir: { value: new THREE.Vector3(-1, 0, 0) }, // direction the reflected light travels (three.js)
  uBeamDirView: { value: new THREE.Vector3() }, // towards the light, in view space, as three.js stores it
  uBeamCentre: { value: new THREE.Vector3() }, // mirror centre (three.js)
  uBeamAcross: { value: new THREE.Vector3() }, // unit vector across the beam, horizontal
  uBeamHalf: { value: new THREE.Vector2() }, // half width across the beam, half height
}

/**
 * Reflected light from mirror pieces (see reflectionPass.ts). The pass renders, from
 * the light wall looking back along the reflected direction, which reflecting faces
 * the source lights. Each wall point looks itself up in that picture.
 */
export const reflection = {
  uReflOn: { value: 0 },
  uReflMap: { value: null as THREE.Texture | null },
  uReflMatrix: { value: new THREE.Matrix4() }, // world -> reflection-pass clip space
  uReflScale: { value: 0 }, // turns a lit face's rendered value back into irradiance
  uReflDirView: { value: new THREE.Vector3() }, // towards the mirrors, view space
}

/** Point the mask at a mirror and the direction its light leaves in (world, Z up). */
export function setBeam(mirror: MirrorPlacement | null, dB: [number, number, number] | null) {
  beam.uBeamOn.value = mirror && dB ? 1 : 0
  if (!mirror || !dB) return
  const d = toThree(dB).normalize()
  const across = new THREE.Vector3(-d.z, 0, d.x) // horizontal, perpendicular to d
  beam.uBeamDir.value.copy(d)
  beam.uBeamCentre.value.copy(toThree(mirror.centre))
  beam.uBeamAcross.value.copy(across)
  const along = toThree([mirror.along[0], mirror.along[1], 0])
  beam.uBeamHalf.value.set((mirror.width * Math.abs(along.dot(across))) / 2, mirror.height / 2)
}

/** Call before each render with the camera being rendered from. */
export function updateBeamView(camera: THREE.Camera) {
  beam.uBeamDirView.value.copy(beam.uBeamDir.value).negate().transformDirection(camera.matrixWorldInverse)
  reflection.uReflDirView.value.copy(reflectionDir).negate().transformDirection(camera.matrixWorldInverse)
}

/** Direction reflected light travels (three.js); set by the reflection pass. */
export const reflectionDir = new THREE.Vector3(-1, 0, 0)

const LOOP = 'getDirectionalLightInfo( directionalLight, directLight );'

export function withBeamMask<T extends THREE.Material>(material: T): T {
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, beam, reflection)
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'varying vec3 vLulaWorld;\nvoid main() {')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n  vLulaWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;')
    if (!shader.fragmentShader.includes('#include <lights_fragment_begin>')) throw new Error('material has no light loop to patch')
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `varying vec3 vLulaWorld;
uniform float uBeamOn;
uniform vec3 uBeamDir, uBeamDirView, uBeamCentre, uBeamAcross;
uniform vec2 uBeamHalf;
uniform float uReflOn, uReflScale;
uniform sampler2D uReflMap;
uniform mat4 uReflMatrix;
uniform vec3 uReflDirView;
vec3 lulaReflected( vec3 n ) {
  if ( uReflOn < 0.5 ) return vec3( 0.0 );
  float cosine = dot( n, uReflDirView );
  if ( cosine <= 0.0 ) return vec3( 0.0 );
  vec4 c = uReflMatrix * vec4( vLulaWorld, 1.0 );
  vec2 uv = c.xy / c.w * 0.5 + 0.5;
  if ( any( lessThan( uv, vec2( 0.0 ) ) ) || any( greaterThan( uv, vec2( 1.0 ) ) ) ) return vec3( 0.0 );
  return texture2D( uReflMap, uv ).rgb * uReflScale * cosine;
}
float lulaBeam( vec3 towardsLight ) {
  if ( uBeamOn < 0.5 || dot( towardsLight, uBeamDirView ) < 0.99999 ) return 1.0; // not the reflected light
  float t = dot( vLulaWorld - uBeamCentre, uBeamDir );
  if ( t < 0.0 ) return 0.0; // behind the mirror
  vec3 q = vLulaWorld - uBeamDir * t; // where this point's light left the mirror plane
  float u = dot( q - uBeamCentre, uBeamAcross );
  float v = q.y - uBeamCentre.y;
  return ( abs( u ) <= uBeamHalf.x && abs( v ) <= uBeamHalf.y ) ? 1.0 : 0.0;
}
void main() {`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  reflectedLight.directDiffuse += lulaReflected( geometryNormal ) * BRDF_Lambert( diffuseColor.rgb );`)
      .replace('#include <lights_fragment_begin>',
        THREE.ShaderChunk.lights_fragment_begin.replace(LOOP, `${LOOP}\n\t\tdirectLight.color *= lulaBeam( directionalLight.direction );`))
  }
  material.customProgramCacheKey = () => 'lula-beam-mask'
  return material
}
