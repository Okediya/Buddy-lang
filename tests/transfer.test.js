import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { compilePlan } from 'buddy-lang/dataset'
import { compile } from 'buddy-lang/ml'
import { plan } from '../examples/reality/transfer-plan.mjs'
import { locate, fitDetector, measurements, summarize } from '../examples/reality/track.mjs'
import { pixels } from '../examples/reality/pixels.mjs'

test('the transfer study separates the final camera, color and gravity values', () => {
  const { records, settings } = compilePlan(readFileSync('examples/reality/drop.buddy', 'utf8'), plan)
  assert.equal((settings.frames - 1) / settings.fps, 0.5)
  assert.deepEqual(
    ['train', 'validation', 'test'].map((split) => records.filter((r) => r.split === split).length),
    [8, 28, 4],
  )
  const seen = records.filter((r) => r.split !== 'test')
  for (const item of records.filter((r) => r.split === 'test')) {
    for (const field of ['gravity', 'frame', 'pitch'])
      assert(!seen.some((r) => r.world[field] === item.world[field]))
    assert(!seen.some((r) => r.ast[1].color === item.ast[1].color))
  }
  assert.ok(records.every((r) => r.ast[1].drop && r.ast[1].size === 1.18))
})

function image(y, color = [240, 60, 5], scale = 1) {
  const width = 20 * scale,
    height = 20 * scale,
    data = Buffer.alloc(width * height * 3, 140)
  const ids = new Uint8Array(width * height)
  for (let i = 0; i < ids.length; i++) {
    const u = i % width,
      v = Math.floor(i / width)
    if (u >= 8 * scale && u < 12 * scale && v >= y * scale && v < (y + 4) * scale) {
      ids[i] = 1
      data.set(color, i * 3)
    }
  }
  return { rgb: { width, height, data }, ids }
}

test('only training needs IDs and measuring in diameters survives a change of scale and hue', () => {
  const train = image(1)
  const classify = compile(fitDetector([train]).model)
  const first = measurements([image(2).rgb, image(8).rgb], classify)
  const blue = [5, 60, 240]
  const second = measurements([image(2, blue, 2).rgb, image(8, blue, 2).rgb], classify)
  assert.ok(Math.abs(first.original - 0.3) < 1e-9)
  assert.equal(second.original, null)
  assert.ok(second.scaled > 0)
  assert.equal(second.scaled, first.scaled)
  assert.equal(locate(image(0).rgb, classify), null)
  // A dark foreground-like panel at the border is bigger than the ball.
  const { rgb } = image(2)
  for (let p = 0; p < 60; p++) rgb.data.set(blue, p * 3 + 3 * 20 * 14)
  assert.equal(locate(rgb, classify).center, 4)
})

test('detection misses are counted separately and never scored as zero error', () => {
  const miss = { gravity: 5, estimate: null }
  assert.deepEqual(summarize([miss], 'estimate'), { detected: 0, total: 1, mae: null })
  assert.deepEqual(summarize([miss, { gravity: 12, estimate: 10 }], 'estimate'), {
    detected: 1,
    total: 2,
    mae: 2,
  })
  assert.throws(() => pixels(Buffer.alloc(30)), /Expected a Buddy/)
})
