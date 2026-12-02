/**
 * Light reflected by mirror pieces, computed from the geometry every frame.
 *
 * Flat mirrors keep parallel light parallel, so every reflection travels in one
 * direction dL to the light wall. A wall point is lit by reflection exactly when,
 * looking back from it along -dL, the first thing it sees is a mirror's reflecting
 * face that the source itself lights. This pass renders that picture: an
 * orthographic camera behind the light wall looks back along -dL at the pieces
 * only, with a material that shows reflecting faces lit by the source (with its
 * real shadow map) and everything else black. Wall shaders then read their own
 * point from it (beamMask.ts). Nothing here knows what the word should be.
 */
import * as THREE from 'three'
import { reflection, reflectionDir } from './beamMask'

/** Pieces and the source light carry this layer; the pass sees nothing else. */
export const SCULPTURE_LAYER = 6

const SIZE = new THREE.Vector2(4096, 1024)

/** Lit reflecting faces show the source's light; every other surface is black. */
function makeFaceMaterial() {
  const m = new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true })
  const uniforms = { uMirrorN: { value: new THREE.Vector3() } }
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'attribute float aMirror;\nvarying float vMirror;\nvoid main() {\n  vMirror = aMirror;')
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform vec3 uMirrorN;\nvarying float vMirror;\nvoid main() {')
      .replace('#include <opaque_fragment>', '  outgoingLight *= vMirror * step( 0.995, dot( normal, uMirrorN ) );\n#include <opaque_fragment>')
  }
  m.customProgramCacheKey = () => 'lula-mirror-faces'
  m.userData.uniforms = uniforms
  return m
}

/**
 * Mirror plates that meet edge to edge are separate triangles, and rounding can leave
 * single unlit texels along the shared edge although no light can pass there (the ray
 * tests in mirrorPieces.test.ts check the geometry itself). A morphological closing,
 * max then min over 3 x 3 texels, fills cracks narrower than two texels (about 2.4 mm
 * on the wall) and puts real edges back where they were.
 */
function closingMaterial(op: 'max' | 'min') {
  return new THREE.ShaderMaterial({
    uniforms: { map: { value: null as THREE.Texture | null }, texel: { value: new THREE.Vector2(1 / SIZE.x, 1 / SIZE.y) } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D map; uniform vec2 texel; varying vec2 vUv;
      void main() {
        vec4 v = texture2D(map, vUv);
        for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
          vec4 c = texture2D(map, vUv + vec2(float(i), float(j)) * texel);
          v = ${op}(v, c);
        }
        gl_FragColor = v;
      }`,
    depthTest: false, depthWrite: false,
  })
}

const targetOptions = { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter } as const

export class ReflectionPass {
  readonly target = new THREE.WebGLRenderTarget(SIZE.x, SIZE.y, targetOptions)
  private readonly grown = new THREE.WebGLRenderTarget(SIZE.x, SIZE.y, targetOptions)
  private readonly closed = new THREE.WebGLRenderTarget(SIZE.x, SIZE.y, targetOptions)
  private readonly dilate = closingMaterial('max')
  private readonly erode = closingMaterial('min')
  private readonly quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2))
  private readonly quadScene = new THREE.Scene()
  private readonly quadCamera = new THREE.Camera()
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 30)
  private readonly material = makeFaceMaterial()
  private readonly normalWorld = new THREE.Vector3()
  private scale = 0

  constructor() {
    this.camera.layers.set(SCULPTURE_LAYER)
    this.quad.frustumCulled = false
    this.quadScene.add(this.quad)
  }

  private closeCracks(renderer: THREE.WebGLRenderer) {
    this.dilate.uniforms.map.value = this.target.texture
    this.quad.material = this.dilate
    renderer.setRenderTarget(this.grown)
    renderer.render(this.quadScene, this.quadCamera)
    this.erode.uniforms.map.value = this.grown.texture
    this.quad.material = this.erode
    renderer.setRenderTarget(this.closed)
    renderer.render(this.quadScene, this.quadCamera)
  }

  /**
   * dL: direction reflected light travels; n: mirror face normal (both three.js);
   * dS: direction the source travels; region: wall points the pass must cover.
   */
  configure(dL: THREE.Vector3, n: THREE.Vector3, dS: THREE.Vector3, region: THREE.Vector3[]) {
    const centre = region.reduce((c, p) => c.add(p), new THREE.Vector3()).multiplyScalar(1 / region.length)
    this.camera.position.copy(centre).addScaledVector(dL, 0.5) // just behind the light wall
    this.camera.up.set(0, 1, 0)
    this.camera.lookAt(centre.clone().sub(dL))
    this.camera.updateMatrixWorld()
    const inv = this.camera.matrixWorldInverse
    const xs = region.map(p => p.clone().applyMatrix4(inv))
    const pad = 0.15
    this.camera.left = Math.min(...xs.map(p => p.x)) - pad
    this.camera.right = Math.max(...xs.map(p => p.x)) + pad
    this.camera.bottom = Math.min(...xs.map(p => p.y)) - pad
    this.camera.top = Math.max(...xs.map(p => p.y)) + pad
    this.camera.updateProjectionMatrix()
    this.normalWorld.copy(n)
    // A lit face renders as I cos(i) / pi (Lambert); the reflected beam carries I.
    const cosIncidence = Math.max(1e-3, -dS.dot(n))
    this.scale = Math.PI / cosIncidence
    reflectionDir.copy(dL)
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, reflectance: number) {
    const uniforms = this.material.userData.uniforms as { uMirrorN: { value: THREE.Vector3 } }
    uniforms.uMirrorN.value.copy(this.normalWorld).transformDirection(this.camera.matrixWorldInverse)
    const background = scene.background, override = scene.overrideMaterial
    const clear = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha()
    scene.background = null
    scene.overrideMaterial = this.material
    renderer.setClearColor(0x000000, 1)
    renderer.setRenderTarget(this.target)
    renderer.clear()
    renderer.render(scene, this.camera)
    this.closeCracks(renderer)
    renderer.setRenderTarget(null)
    renderer.setClearColor(clear, alpha)
    scene.background = background
    scene.overrideMaterial = override
    reflection.uReflOn.value = 1
    reflection.uReflMap.value = this.closed.texture
    reflection.uReflMatrix.value.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse)
    reflection.uReflScale.value = this.scale * reflectance
  }

  static off() {
    reflection.uReflOn.value = 0
  }

  dispose() {
    for (const t of [this.target, this.grown, this.closed]) t.dispose()
    for (const m of [this.material, this.dilate, this.erode]) m.dispose()
    this.quad.geometry.dispose()
  }
}

/** Mark a geometry's faces as reflecting (1) or not (0) for the pass. */
export function markMirror(geometry: THREE.BufferGeometry, mirror: boolean) {
  const n = geometry.getAttribute('position').count
  geometry.setAttribute('aMirror', new THREE.BufferAttribute(new Float32Array(n).fill(mirror ? 1 : 0), 1))
}
