import assert from 'node:assert/strict'
import test from 'node:test'
import {
  check,
  parseProgram,
  emit,
  props,
  schema,
  packPicture,
  readPicture,
  subject,
  reconstruct,
  sourceGLB,
} from '../src/index.js'
import { sculpt } from '../src/sculpt.js'
const cell = '460,-380,#ff8866,#2222ff'
const head = 'world "Object" grid off shadows off\nsculpt "Piece" width 3 depth 2\n'
const bands = (rows) =>
  head +
  rows.map((row) => 'band "' + [...row].map((v) => (v === 'X' ? cell : '-')).join(' ') + '"\n').join('')
function closed({ positions, indices, normals, colors }) {
  const edges = new Map()
  assert.equal(positions.length, normals.length)
  assert.equal(positions.length, colors.length)
  assert(colors.every((c) => c >= 0 && c <= 1))
  for (let i = 0; i < normals.length; i += 3)
    assert(Math.abs(1 - Math.hypot(normals[i], normals[i + 1], normals[i + 2])) < 0.00001)
  for (let i = 0; i < indices.length; i += 3) {
    const face = indices.slice(i, i + 3)
    for (let k = 0; k < 3; k++) {
      const a = face[k],
        b = face[(k + 1) % 3]
      assert(a * 3 < positions.length && a !== b)
      assert(!edges.has(a + ':' + b))
      edges.set(a + ':' + b, true)
    }
  }
  for (const key of edges.keys()) assert(edges.has(key.split(':').reverse().join(':')))
}
test('coded geometry closes sides, holes, diagonal contacts and disconnected objects', () => {
  for (const data of [
    ['X'],
    ['X-', '-X'],
    ['-X', 'X-'],
    ['XXX', 'X-X', 'XXX'],
    ['XX-X', 'X-X-', 'XX-X'],
  ]) {
    const s = bands(data)
    assert(check(s).ok)
    assert.equal(emit(parseProgram(s)), s)
    closed(sculpt(props(parseProgram(s)[1])).geometry)
  }
  assert(
    schema('world')
      .items.oneOf.find((s) => s.properties.kind.const === 'sculpt')
      .required.includes('bands'),
  )
})
test('sculpt syntax bounds and geometry are checked before allocation', () => {
  closed(sculpt(props(parseProgram(head)[1])).geometry)
  for (const s of [
    bands(['--']),
    bands(['XX', 'X']),
    bands(['X'.repeat(385)]),
    bands(Array(385).fill('X')),
    head + 'band "10,11,#ffffff,#008899"',
    head + 'band "1001,-1,#121212,#121212"',
    head + 'band "0,-2,pink,blue"',
    head + 'band "- invalid"',
    head + 'box\nband "500,-500,#fff000,#ccdd11"',
    head + 'band "bad"\nworld "x"',
  ]) {
    assert.equal(check(s).ok, false)
  }
  assert.throws(() => sourceGLB('world "Other"\nbox'))
  assert(!check('world "x"\n' + ' '.repeat(65536)).ok)
})
const depth = { width: 2, height: 2, map: Uint8Array.of(32, 64, 128, 255) }
function solid(r, g, b, n = 10) {
  const pixels = new Uint8Array(n * n * 4)
  for (let i = 0; i < pixels.length; i += 4) pixels.set([r, g, b, 255], i)
  return { pixels, width: n, height: n, depth }
}
test('explicit alpha gives the silhouette, distinct back views change the reverse pigment', () => {
  const front = solid(255, 0, 0)
  front.pixels[3] = 0
  front.pixels[7] = 0
  front.mask = { width: 2, height: 2, map: new Uint8Array(4) }
  const shape = subject(front)
  assert.equal(shape.active[0], 0)
  const src = reconstruct(shape, { rear: subject(solid(0, 0, 255)), label: 'Test' })
  const pic = readPicture(packPicture(src))
  assert.equal(pic.poster.length, 0)
  assert.equal(pic.kind, 'world')
  assert.equal(pic.source, src)
  assert(src.includes('#ff0000,#0000ff'))
  assert(!src.includes('data:'))
  const geometry = sculpt(props(parseProgram(src)[1])).geometry
  closed(geometry)
  const data = sourceGLB(src)
  const header = new DataView(data.buffer)
  assert.equal(header.getUint32(0, true), 0x46546c67)
  assert.equal(header.getUint32(8, true), data.length)
  const json = JSON.parse(new TextDecoder().decode(data.subarray(20, 20 + header.getUint32(12, true))))
  assert(!json.images && !json.textures && !json.buffers[0].uri)
  assert.equal(json.animations[0].channels[0].target.path, 'rotation')
  assert.equal(json.accessors[json.animations[0].samplers[0].input].max[0], 8)
  assert.equal(
    json.accessors[json.meshes[0].primitives[0].attributes.COLOR_0].count,
    geometry.positions.length / 3,
  )
})
test('the photo compiler writes deterministic and editable code over the normal scene limit', () => {
  const input = subject(solid(132, 156, 255, 90))
  const source = reconstruct(input)
  assert(source.length > 65536)
  assert.equal(reconstruct(input), source)
  assert.equal(emit(parseProgram(source)), source.slice(source.indexOf('world ')))
  assert.equal(readPicture(packPicture(source)).source, source)
})

test('pigment rows round-trip independently from the geometry and keep the mesh closed', () => {
  const src = bands(['XX-', 'X-X', 'XXX']) + 'pigment front "/wAAAP8A"\npigment rear "AAD/"\n'
  const nodes = parseProgram(src)
  assert.equal(emit(nodes), src)
  assert.equal(readPicture(packPicture(src)).source, src)
  const geo = sculpt(props(nodes[1])).geometry
  closed(geo)
  assert.deepEqual([...geo.layers[0].ink.pixels], [255, 0, 0, 0, 255, 0])
  assert.deepEqual([...geo.layers[1].ink.pixels], [0, 0, 255])
  assert.equal(geo.layers[2].ink, null)
  assert.equal(
    geo.layers.reduce((sum, l) => sum + l.count, 0),
    geo.indices.length,
  )
  assert(geo.uv.every((x) => x >= 0 && x <= 1))
  assert.equal(geo.uv.length, (geo.positions.length / 3) * 2)
  for (const row of [
    'pigment left "AAAA"',
    'pigment front "A"',
    'pigment front "AAAA"',
    'pigment rear "123="',
    'pigment rear "AAAA" 4',
    'band "-"',
  ]) {
    assert.equal(check(src + row).ok, false, row)
  }
  assert(!check(head + 'pigment front "AAAA"').ok)
  assert(!check(bands(['X']) + 'pigment front "' + 'AAAA'.repeat(1441) + '"').ok)
  assert(!check(bands(['X']) + 'pigment front "AAAA"\n'.repeat(1441)).ok)
  assert(
    !check(
      bands(['X']) +
        ('pigment front "' + 'AAAA'.repeat(1440) + '"\n').repeat(1440) +
        ('pigment rear "' + 'AAAA'.repeat(1440) + '"\n').repeat(17),
    ).ok,
  )
})

test('full-frame relief preserves every RGB sample and fits the opposite view horizontally', async () => {
  const view = subject(solid(250, 100, 40, 3), true)
  const detail = solid(0, 0, 0, 8)
  for (let i = 0; i < 64; i++) detail.pixels.set([i, i * 2, 255 - i], 4 * i)
  const program = reconstruct(view, { detail, rear: view, rearDetail: detail })
  const geo = sculpt(props(parseProgram(program)[1])).geometry
  const colors = detail.pixels.filter((_, i) => i % 4 !== 3)
  assert.deepEqual(geo.layers[0].ink.pixels, colors)
  assert.deepEqual(geo.layers[1].ink.pixels.slice(0, 3), colors.slice(21, 24))
  assert.equal(geo.layers[1].ink.pixels[24], 15)
  const bytes = Buffer.from(sourceGLB(program)),
    length = bytes.readUInt32LE(12)
  const doc = JSON.parse(bytes.toString('utf8', 20, 20 + length))
  assert.equal(doc.meshes[0].primitives.length, 3)
  assert.deepEqual(doc.extensionsUsed, ['KHR_materials_unlit'])
  assert.equal(doc.images.length, 2)
  const { inflateSync } = await import('node:zlib')
  for (const [index, image] of doc.images.entries()) {
    const { byteOffset, byteLength } = doc.bufferViews[image.bufferView]
    const start = 28 + length + byteOffset
    assert.equal(start % 4, 0)
    const png = bytes.subarray(start, start + byteLength)
    assert.equal(png.readUInt32BE(16), 8)
    assert.equal(png.readUInt32BE(20), 8)
    const data = inflateSync(png.subarray(41, 41 + png.readUInt32BE(33)))
    for (let y = 0; y < 8; y++) {
      assert.equal(data[25 * y], 0)
      assert.deepEqual(
        [...data.subarray(25 * y + 1, 25 * y + 25)],
        [...geo.layers[index].ink.pixels.slice(24 * y, 24 * y + 24)],
      )
    }
  }
})

test('the isolated pigment field does not encode pixels from the removed background', () => {
  const input = solid(16, 35, 254)
  for (let y = 3; y < 7; y++)
    for (let x = 3; x < 7; x++) input.pixels.set([103, 45, 22, 0], (10 * y + x) * 4)
  const source = reconstruct(subject(input), { detail: input })
  const { pixels } = sculpt(props(parseProgram(source)[1])).geometry.layers[0].ink
  assert(!pixels.includes(103))
  assert.equal(pixels[0], 16)
  assert.equal(pixels[3 * 44], 0)
})
