// Optional native integration tests. Run with npm run test:trace.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
import { createRenderer } from 'buddy-lang/trace'

mkdirSync('test-output', { recursive: true })
execFileSync('c++', [
  '-std=c++17',
  '-Wall',
  '-Wextra',
  '-pedantic',
  'tests/optics.cpp',
  '-o',
  'test-output/optics',
])
execFileSync('test-output/optics')
console.log('Fresnel, Snell, attenuation, volume priorities and total internal reflection passed')

function decode(file, w, h) {
  assert.equal(file.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  assert.equal(file.readUInt32BE(16), w)
  assert.equal(file.readUInt32BE(20), h)
  const bytes = inflateSync(file.subarray(41, 41 + file.readUInt32BE(33)))
  assert.equal(bytes.length, h * (3 * w + 1))
  return bytes
}
const sum = (bytes) => bytes.reduce((s, x) => s + x, 0)
const renderer = createRenderer()
try {
  const target =
    'world "Labels" angle 0 pitch 0 focus 0 frame 4 aspect 1 fov 60\n' +
    'joint "Stand"\nbox hidden on\nsphere size 2 finish glass\n'
  const opts = { width: 33, samples: 3 }
  const capture = renderer.capture(target, opts)
  assert.deepEqual(capture.rgb, renderer.render(target, opts))
  assert.equal(capture.ids[24], 8)
  assert.equal(capture.ids[25], 0)
  assert.equal(capture.depth[24], 16)
  assert.equal(capture.depth[25], 0)
  const unpack = (b) => inflateSync(b.subarray(41, 41 + b.readUInt32BE(33)))
  const ids = unpack(capture.ids),
    depth = unpack(capture.depth)
  assert.equal(ids[16 * 34 + 17], 3)
  assert.equal(ids[1], 0)
  assert.equal(depth.readUInt16BE(1), 0)
  const range = depth.readUInt16BE(16 * 67 + 33) * capture.depthStep
  assert.ok(Math.abs(range - (2 / Math.tan(Math.PI / 6) - 1)) < capture.depthStep)
  const [obj] = capture.objects
  assert.equal(obj.id, 3)
  assert.equal(obj.pixels, ids.filter((x) => x === 3).length)
  assert.deepEqual(obj.box, [8, 8, 17, 17])
  const empty = renderer.capture('world "Empty" aspect 1', opts)
  assert.equal(empty.depthStep, 0)
  assert.ok(unpack(empty.depth).every((x) => x === 0))
  console.log('RGB parity, first-surface distance, stable IDs, bounds and empty sky passed')
  const frame = (source, time = 0) =>
    decode(renderer.render(source, { width: 96, samples: 8, time }), 96, 64)
  const world =
    'world "Check" background #000000 angle 0 pitch 0 focus 0 frame 3 aspect 1.5 light 0 denoise off\n'
  const background = 'box at 0 0 -2 width 8 height 6 depth 0.1 finish light color #ffffff'
  const ball = 'sphere size 2 finish glass color #ffffff roughness 0 ior 1\n'
  const neutral = frame(world + ball + background)
  assert.deepEqual(neutral, frame(world + background), 'Index-matched glass does not darken the image')
  const tinted = frame(world + ball.replace('#ffffff', '#80ffff') + background)
  const center = 32 * (96 * 3 + 1) + 1 + 48 * 3
  assert.ok(tinted[center] < neutral[center] / 2)
  assert.equal(tinted[center + 1], neutral[center + 1])
  const moving = 'sphere color #ff9900 finish light track "0,-1,0,0,0,0,0,1|1,1,0,0,0,0,0,1"'
  assert.notDeepEqual(frame(world + moving), frame(world + moving, 1))
  const sample = readFileSync('examples/water.buddy', 'utf8')
  const pixels = frame(sample)
  assert.deepEqual(pixels, frame(sample), 'Render should be deterministic')
  assert.ok(
    sum(pixels) > sum(frame(sample.replace('caustics on', 'caustics off'))),
    'The receiver gains light',
  )
  assert.notDeepEqual(pixels, frame(sample.replace('ior 1.333 color', 'ior 1 color')))
  const dry = sample
    .replace('lathe "Water"', 'lathe "Water" hidden on')
    .replace('joint "Drops"', 'joint "Drops" hidden on')
  assert.notDeepEqual(pixels, frame(dry))
  assert.notDeepEqual(pixels, frame(sample.replace('sun studio', 'sun sunset')))
  assert.notDeepEqual(pixels, frame(sample.replace('caustics on', 'denoise off')))
  const slosh = readFileSync('examples/slosh.buddy', 'utf8')
  const waves = frame(slosh)
  assert.notDeepEqual(waves, frame(slosh, 0.6))
  assert.deepEqual(waves, frame(slosh))
  const car = readFileSync('examples/rove-gt.buddy', 'utf8')
  const carPixels = decode(renderer.render(car, { width: 96, samples: 2, time: 0.25 }), 96, 52)
  assert.ok(new Set(carPixels).size > 50)
  console.log(
    'PNG, index matching, tint, animation, deterministic water, caustics, sun, noise filter and ROVE GT passed',
  )
} finally {
  renderer.close()
}
