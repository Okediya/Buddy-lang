import { parse, props } from './language.js'
import { sculpt } from './sculpt.js'
import { BuddyError } from './syntax.js'
// glTF 2.0 binary export. A single reusable object with vertex colors
// and a removable eight-second turntable animation, with no external files.
export function assetGLB({ positions, normals, colors, indices }, name = 'Sculpt', credit = '') {
  const views = [],
    accessors = [],
    buffers = []
  let length = 0
  function attribute(data, type, target, extra = {}) {
    const view = views.length
    views.push({
      buffer: 0,
      byteOffset: length,
      byteLength: data.byteLength,
      ...(target ? { target } : {}),
    })
    accessors.push({
      bufferView: view,
      componentType: data instanceof Uint32Array ? 5125 : 5126,
      type,
      count: data.length / { VEC3: 3, VEC4: 4, SCALAR: 1 }[type],
      ...extra,
    })
    buffers.push(new Uint8Array(data.buffer, data.byteOffset, data.byteLength))
    length += data.byteLength
    return view
  }
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < positions.length; i++) {
    const k = i % 3
    min[k] = Math.min(min[k], positions[i])
    max[k] = Math.max(max[k], positions[i])
  }
  const attributes = {
    POSITION: attribute(positions, 'VEC3', 34962, { min, max }),
    NORMAL: attribute(normals, 'VEC3', 34962),
    COLOR_0: attribute(colors, 'VEC3', 34962),
  }
  const primitive = { attributes, indices: attribute(indices, 'SCALAR', 34963), material: 0 }
  const times = attribute(new Float32Array([0, 2, 4, 6, 8]), 'SCALAR', 0, { min: [0], max: [8] })
  const q = Math.SQRT1_2
  const rotation = attribute(
    new Float32Array([0, 0, 0, 1, 0, q, 0, q, 0, 1, 0, 0, 0, q, 0, -q, 0, 0, 0, -1]),
    'VEC4',
  )
  const doc = {
    asset: {
      version: '2.0',
      generator: 'Buddy Lang • Buddy3D',
      ...(credit ? { copyright: credit } : {}),
    },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name, mesh: 0 }],
    meshes: [{ name, primitives: [primitive] }],
    materials: [
      { name: 'Vertex pigment', pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.73 } },
    ],
    animations: [
      {
        name: 'Turntable',
        samplers: [{ input: times, output: rotation, interpolation: 'LINEAR' }],
        channels: [{ sampler: 0, target: { node: 0, path: 'rotation' } }],
      },
    ],
    buffers: [{ byteLength: length }],
    bufferViews: views,
    accessors,
  }
  const json = new TextEncoder().encode(JSON.stringify(doc))
  const padded = (json.length + 3) & ~3
  const bytes = new Uint8Array(28 + padded + length)
  const header = new DataView(bytes.buffer)
  const u32 = (offset, value) => header.setUint32(offset, value, true)
  u32(0, 0x46546c67)
  u32(4, 2)
  u32(8, bytes.length)
  u32(12, padded)
  u32(16, 0x4e4f534a)
  bytes.fill(32, 20, 20 + padded)
  bytes.set(json, 20)
  u32(20 + padded, length)
  u32(24 + padded, 0x004e4942)
  buffers.forEach((data, i) => bytes.set(data, 28 + padded + views[i].byteOffset))
  return bytes
}

// Keep the mesh in its local space so an animator can place and rig it.
export function sourceGLB(source) {
  const [world, object, ...rest] = parse(source)
  if (object?.kind !== 'sculpt' || rest.length)
    throw new BuddyError('E_ASSET', 'Export a world with one sculpt for an animated GLB')
  const credit = source.split('\n', 1)[0].startsWith('// Credit: ')
    ? source.split('\n', 1)[0].slice(11, 1000)
    : ''
  return assetGLB(sculpt(props(object)).geometry, world.label, credit)
}
