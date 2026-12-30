// A controlled experiment with a fixed camera, colour and release height.
// Input is the displacement of the orange pixels in two RGB frames.
// The true acceleration is used as a training/evaluation target only.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { inflateSync } from 'node:zlib'
import { train, predict } from 'buddy-lang/ml'

const [, , root, output] = process.argv
if (!root || !output) throw new Error('Use learn.mjs DATA_DIRECTORY NEW_RESULTS_DIRECTORY')
const read = (name) => readFileSync(join(root, name))
const manifest = JSON.parse(read('manifest.json'))
if (manifest.format !== 'buddy-dataset/1' || manifest.kind !== 'world')
  throw new Error('Expected a Buddy world dataset')
for (const [name, hash] of Object.entries(manifest.sha256)) {
  if (
    !/^(?:[a-z][a-z0-9-]*\/)?[a-z][a-z0-9-]*\.[a-z0-9]+$/.test(name) ||
    createHash('sha256').update(read(name)).digest('hex') !== hash
  )
    throw new Error('Invalid dataset file ' + name)
}
const rows = (name) =>
  read(name)
    .toString()
    .trim()
    .split('\n')
    .map((row) => JSON.parse(row))

// Buddy writes a single IDAT chunk with non-interlaced, unfiltered 8-bit RGB.
function center(png) {
  const w = png.readUInt32BE(16),
    h = png.readUInt32BE(20)
  if (!w || !h || w > 4096 || h > 4096 || png[24] !== 8 || png[25] !== 2)
    throw new Error('Expected a Buddy RGB PNG')
  const bytes = inflateSync(png.subarray(41, 41 + png.readUInt32BE(33)), {
    maxOutputLength: h * (1 + 3 * w),
  })
  let sum = 0,
    total = 0,
    offset = 0
  for (let y = 0; y < h; y++) {
    if (bytes[offset++] !== 0) throw new Error('Expected unfiltered rows')
    for (let x = 0; x < w; x++) {
      const red = bytes[offset++],
        green = bytes[offset++],
        blue = bytes[offset++]
      const weight = Math.max(0, red - Math.max(green, blue) - 35)
      sum += weight * (y + 0.5)
      total += weight
    }
  }
  if (!total) throw new Error('The orange ball is missing')
  return sum / (total * h)
}

const frames = rows('frames.jsonl')
const observations = rows('records.jsonl').map(({ id, split, world }) => {
  const position = (time) => {
    const frame = frames.find((row) => row.id === id && row.time === time)
    if (!frame || !/^[a-z][a-z0-9-]*\/rgb-\d{4}\.png$/.test(frame.rgb) || !manifest.sha256[frame.rgb])
      throw new Error('Missing RGB frame at ' + time + 's')
    return center(read(frame.rgb))
  }
  const start = position(0),
    end = position(0.5)
  return { id, split, start, end, displacement: end - start, gravity: world.gravity }
})
const training = observations.filter((row) => row.split === 'train')
const tests = observations.filter((row) => row.split === 'test')
if (training.length < 2 || tests.length < 1)
  throw new Error('Use at least two training runs and one test run')
const source =
  [
    '// x = fall distance / image height. y = gravity in world units per second squared.',
    'model "Gravity from two frames" inputs 1 outputs 1 seed 7',
    'train epochs 1800 rate 0.25',
    ...training.map((row) => 'sample ' + row.displacement + ' -> ' + row.gravity),
    ...tests.map((row) => 'test ' + row.displacement + ' -> ' + row.gravity),
  ].join('\n') + '\n'
const { model, metrics } = train(source)
const mean = training.reduce((sum, r) => sum + r.gravity, 0) / training.length
for (const row of observations) {
  row.predicted = predict(model, [row.displacement]).values[0]
  row.error = Math.abs(row.gravity - row.predicted)
}
const summary = {
  training: training.length,
  tests: tests.length,
  meanAbsoluteError: tests.reduce((sum, r) => sum + r.error, 0) / tests.length,
  baselineError: tests.reduce((sum, r) => sum + Math.abs(mean - r.gravity), 0) / tests.length,
}
mkdirSync(output)
for (const [name, data] of Object.entries({
  'gravity.buddy': source,
  'model.json': model,
  'report.json': { summary, observations, metrics },
}))
  writeFileSync(
    join(output, name),
    typeof data === 'string' ? data : JSON.stringify(data, null, 2) + '\n',
    { flag: 'wx' },
  )
console.log(JSON.stringify(summary))
