import { patches, finishes } from './patch.js'
import * as T from 'three'
import { noise, finishShader, seeds, dustVertex, dustFragment } from './optics.js'
export { backdrop } from './optics.js'

// The glTF-compatible base remains a standard PBR material. Film detail is
// procedural and evaluated at the surface for every view, including the back.
export function surface(n) {
  if (n.kind === 'liquid' && n.finish === 'glass') {
    return new T.MeshPhysicalMaterial({
      color: n.color,
      roughness: n.roughness,
      ior: n.ior,
      transmission: 0.94,
      thickness: n.height,
      attenuationDistance: n.radius * 2,
      attenuationColor: n.color,
      transparent: n.opacity < 1,
      opacity: n.opacity,
      side: T.DoubleSide,
      depthWrite: n.opacity >= 1,
      emissive: n.color,
      emissiveIntensity: n.glow,
    })
  }
  const dynamic =
    n.kind === 'liquid' || patches.includes(n.kind) || n.kind === 'shell' || n.kind === 'strands'
  const material = new T.MeshStandardMaterial({
    color: n.color,
    roughness: n.roughness,
    metalness: n.finish === 'metal' ? 0.94 : 0,
    opacity: n.opacity,
    transparent: n.opacity < 1,
    depthWrite: n.opacity >= 1,
    emissive: n.color,
    emissiveIntensity: n.glow + (n.finish === 'light' ? 1 : 0),
    side: dynamic ? T.DoubleSide : T.FrontSide,
  })
  if (finishes.includes(n.finish) || n.finish === 'standard' || n.finish === 'light') return material
  const ribs = n.lobes ?? 5
  material.customProgramCacheKey = () => n.finish + ':' + ribs
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec2 buddyUV;\n' +
      shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n buddyUV=uv;')
    shader.fragmentShader =
      'varying vec2 buddyUV;\n' +
      noise +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        finishShader(n) + '#include <opaque_fragment>',
      )
  }
  return material
}
export function particles(w) {
  const xyz = seeds(w)
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.BufferAttribute(xyz, 3))
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: {
      clock: { value: 0 },
      span: { value: w.frame },
      focus: { value: w.focus },
      flow: { value: new T.Vector3().fromArray(w.current) },
    },
    vertexShader: dustVertex,
    fragmentShader: dustFragment,
  })
  const cloud = new T.Points(geometry, material)
  cloud.frustumCulled = false
  return cloud
}
