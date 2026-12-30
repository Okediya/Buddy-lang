import { test } from 'node:test'
import assert from 'node:assert/strict'
import { trainMotion, inferMotion, quadratic, count } from '../examples/reality/trajectory.mjs'
import { trackStrip } from '../examples/reality/strip.mjs'
import { train } from 'buddy-lang/ml'

const times = Array.from({ length: count }, (_, i) => i / 25)
test('simulation-only trajectory model survives replay and unseen accelerations with camera drift', () => {
  const { program, items, metrics, model } = trainMotion(times)
  assert.equal(metrics.train.rows, 320)
  assert.equal(metrics.parameters, 17)
  assert.deepEqual(train(program).model, model)
  for (const g of [4.75, 7.25, 9.81, 11.25, 14.25]) {
    assert.ok(!items.some((r) => r.changes[0].value === g))
    const y = times.map((t) => 0.35 - 0.12 * t + (g * t * t) / 2)
    assert.ok(Math.abs(inferMotion(model, y) - g) < 0.05)
    assert.ok(Math.abs(quadratic(times, y) - g) < 1e-9)
  }
  assert.throws(() => inferMotion(model, times.slice(1)), /complete/)
})
test('timing checks keep synthetic trajectories in flight', () => {
  for (const invalid of [
    [],
    times.map(() => 0),
    times.map((t) => t * 3),
    times.map((t) => t * 0.1),
    times.map((t) => t + 0.1),
  ])
    assert.throws(() => trainMotion(invalid), /timestamp/)
})
test('assisted color tracking rejects a stationary scene and ignores a static red marker', () => {
  const options = { x: 18, y: 15, pixelsPerMeter: 50 }
  const frames = times.map((_, i) => {
    const width = 40,
      height = 160,
      data = Buffer.alloc(3 * width * height, 120)
    for (let j = 0; j < height; j++)
      for (let k = 0; k < width; k++) {
        if (k === 14 || Math.hypot(k - options.x, j - options.y - i * 6) < 3)
          data.set([225, 40, 10], 3 * (j * width + k))
      }
    return { width, height, data }
  })
  const track = trackStrip(frames, times, options)
  track.forEach((v, i) => assert.ok(Math.abs(v - options.y - i * 6) < 1e-6))
  assert.throws(
    () =>
      trackStrip(
        times.map(() => frames[0]),
        times,
        options,
      ),
    /Insufficient/,
  )
  assert.throws(() => trackStrip(frames, times, { ...options, x: -1 }), /pixels/)
})
