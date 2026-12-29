import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { check, parseProgram, emit, schema, packPicture, readPicture, packPhoto } from '../src/index.js'
import { imageType } from '../src/picture.js'
const source = 'photo "The lake" depth 0.7 focus 0.3\n'
const scene = 'world "Studio" grid off shadows off angle 30 pitch 12\n'
const grid = { width: 2, height: 2, map: Uint8Array.of(0, 32, 128, 255) }
const example = (name) => new Uint8Array(readFileSync(new URL('../buddy3d/' + name, import.meta.url)))
const jpg = example('examples/lake.jpg'),
  png = example('examples/rove-gt.png'),
  webp = example('lake.webp')

test('Buddy photo language, schema, defaults and diagnostics agree', () => {
  const lake = readFileSync(new URL('../examples/photos/lake.buddy', import.meta.url), 'utf8')
  assert.equal(emit(parseProgram(lake)), lake)
  assert.deepEqual(check(source).summary, { title: 'The lake', depth: 0.7, focus: 0.3 })
  assert.equal(emit(parseProgram(source)), source)
  assert.equal(schema('photo').maxItems, 1)
  assert.equal(schema('photo').items, false)
  assert.equal(parseProgram('photo "Test"')[0].depth, 0.65)
  for (const bad of [
    source + source,
    source + 'app "script"',
    source.trim() + ' depth 0.8',
    'photo "X" depth 2',
    'photo "X" focus -1',
    'photo "X" url "file"',
  ])
    assert.equal(check(bad).ok, false)
  assert.throws(() => emit([{ kind: 'photo', label: 'X', focus: 3 }]))
})
test('world source and optional PNG poster round trip with their camera', () => {
  const world = readPicture(packPicture(scene))
  assert.equal(world.kind, 'world')
  assert.deepEqual(world.view, { angle: 30, pitch: 12, zoom: 1 })
  assert.equal(world.poster.length, 0)
  const withPoster = readPicture(packPicture(scene, { poster: png, zoom: 2 }))
  assert.equal(withPoster.source, scene)
  assert.deepEqual(withPoster.poster, png)
  assert.equal(withPoster.view.zoom, 2)
  assert.throws(() => packPicture(scene, { poster: jpg }), /PNG/)
  assert.throws(() => packPicture(scene, { angle: Infinity }))
  assert.throws(() => packPicture(source))
})
test('photo originals are byte-identical for JPEG, PNG and WebP', () => {
  for (const [type, image] of [
    ['image/jpeg', jpg],
    ['image/png', png],
    ['image/webp', webp],
  ]) {
    const data = packPhoto(source, image, grid)
    const file = new Uint8Array(data.length + 1)
    file.set(data, 1)
    const picture = readPicture(file.subarray(1))
    assert.equal(picture.kind, 'photo')
    assert.equal(picture.source, source)
    assert.equal(picture.type, type)
    assert.deepEqual(picture.image, image)
    assert.deepEqual(picture.map, grid.map)
    assert.equal(picture.width, grid.width)
    assert.equal(picture.photo.focus, 0.3)
  }
})
test('damaged, oversized and unrecognized files are rejected', () => {
  const bytes = packPhoto(source, webp, grid)
  for (const i of [0, 8, 10, 12, 16, 28, 32, 48, bytes.length - 1]) {
    const bad = bytes.slice()
    bad[i] ^= 16
    assert.throws(() => readPicture(bad))
  }
  assert.throws(() => readPicture(bytes.subarray(0, bytes.length - 1)))
  assert.throws(() => readPicture(new Uint8Array(17 * 1024 * 1024)))
  assert.throws(() => packPhoto(source, webp, { ...grid, width: 513 }))
  assert.throws(() => packPhoto(source, webp, { ...grid, map: grid.map.slice(1) }))
  assert.throws(() =>
    packPhoto(source, new TextEncoder().encode('<svg onload="alert(42)"></svg>'), grid),
  )
  const huge = png.slice()
  huge[16] = 127
  assert.throws(() => imageType(huge), /megapixel/)
  assert.throws(() => imageType(new Uint8Array([255, 216])))
})
