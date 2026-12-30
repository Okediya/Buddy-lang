// Unit: metres, seconds. Gravity is only a target during synthetic training.
// Never pass a recorded track or its annotations to this generator.
import { compilePlan } from 'buddy-lang/dataset'
import { train, compile } from 'buddy-lang/ml'
import { scene } from '../../src/trace/scene.js'
import first from './gravity.json' with { type: 'json' }

export const count = 17
const feature = (positions) => positions.map((y) => y - positions[0]).slice(1)
const world = 'world "Calibration" gravity 8\nsphere "Ball" at 0 5 0 size 0.1 drop on'

export function trainMotion(times) {
  if (
    times.length !== count ||
    times[0] !== 0 ||
    times.some((t, i) => !Number.isFinite(t) || (i && t <= times[i - 1])) ||
    times.at(-1) < 0.24 ||
    times.at(-1) > 0.7
  )
    throw new Error('Use 17 increasing timestamps spanning 0.24 to 0.70 seconds, starting at zero')
  const items = first.items.filter((r) => r.split !== 'test')
  const { records } = compilePlan(world, { items })
  const source = [
    '// In metres from the initial position, downward positive. Output is gravity divided by 10.',
    'model "Drop trajectory" inputs 16 outputs 1 seed 7',
    'train epochs 1400 rate 0.035',
  ]
  const fraction = times.map((t) => t / times.at(-1))
  let seed = 714
  const noise = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296 - 0.5
  for (const record of records) {
    const centers = times.map((time) => scene(record.code, { time }, true).objects[0].height)
    // Vary constant vertical camera drift independently of acceleration.
    // Add synthetic tracking noise up to a centimetre in either direction.
    for (const drift of [-0.8, -0.4, 0, 0.4, 0.8])
      for (let sample = 0; sample < 8; sample++) {
        const y = centers.map((h, i) => -h + drift * fraction[i] + 0.02 * noise())
        source.push(
          'sample ' +
            feature(y)
              .map((v) => v.toFixed(5))
              .join(' ') +
            ' -> ' +
            record.world.gravity / 10,
        )
      }
  }
  const program = source.join('\n') + '\n'
  const { model, metrics } = train(program)
  return { program, model, metrics, world, items }
}

export function inferMotion(model, positions) {
  if (positions.length !== count || !positions.every(Number.isFinite))
    throw new Error('A complete track is required')
  return compile(model)(feature(positions)).values[0] * 10
}

// A separate, non-ML reference. Remove the best constant and linear trend
// from t² before fitting it to the measured positions.
export function quadratic(times, positions) {
  const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length
  const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0)
  const t = times.map((x) => x - mean(times))
  const square = t.map((x) => x * x)
  const slope = dot(t, square) / dot(t, t)
  const residual = square.map((x, i) => x - mean(square) - slope * t[i])
  return (2 * dot(residual, positions)) / dot(residual, residual)
}
