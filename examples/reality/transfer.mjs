// Recreate the benchmark with one command from the package root.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { compile } from 'buddy-lang/ml'
import { writeDataset } from 'buddy-lang/dataset'
import { plan } from './transfer-plan.mjs'
import { pixels } from './pixels.mjs'
import { fitDetector, fitGravity, measurements, summarize } from './track.mjs'

const [, , dest] = process.argv
if (!dest) throw new Error('Use transfer.mjs NEW_OUTPUT_DIRECTORY')
mkdirSync(dest)
const root = join(dest, 'data')
await writeDataset(readFileSync(new URL('./drop.buddy', import.meta.url), 'utf8'), root, plan)
const read = (name) => readFileSync(join(root, name))
const rows = (name) =>
  read(name + '.jsonl')
    .toString()
    .trim()
    .split('\n')
    .map((row) => JSON.parse(row))
const records = rows('records'),
  frames = rows('frames')
const training = records.filter((r) => r.split === 'train')
const tests = records.filter((r) => r.split !== 'train')
function pair(record) {
  const shots = frames.filter((f) => f.id === record.id)
  if (shots.length !== 2 || shots[0].time !== 0 || shots[1].time !== 0.5)
    throw new Error('Expected two frames half a second apart')
  return shots
}
const detector = fitDetector(
  training.flatMap((r) =>
    pair(r).map((f) => ({
      rgb: pixels(read(f.rgb)),
      ids: pixels(read(f.ids), 1).data,
    })),
  ),
)
const classify = compile(detector.model)
const measure = (record) =>
  measurements(
    pair(record).map((f) => pixels(read(f.rgb))),
    classify,
  )
const samples = training.map((r) => ({ ...measure(r), gravity: r.world.gravity }))
const original = fitGravity(samples, 'original')
const scaled = fitGravity(samples, 'scaled')
const results = tests.map((r) => {
  const m = measure(r)
  // Score the already predicted regions against ID labels. No label
  // or scene property is available to the pixel classifier at inference.
  const iou = m.locations.map((location, i) => {
    if (!location) return 0
    const mask = pixels(read(pair(r)[i].ids), 1).data
    const target = mask.reduce((sum, id) => sum + (id === 1), 0)
    const intersection = location.region.reduce((sum, index) => sum + (mask[index] === 1), 0)
    return intersection / (target + location.region.length - intersection)
  })
  return {
    id: r.id,
    split: r.split,
    group: r.id.split('-')[0],
    gravity: r.world.gravity,
    iou,
    original: original.estimate(m.original),
    scaled: scaled.estimate(m.scaled),
  }
})
const groups = Object.entries(Object.groupBy(results, (r) => r.group)).map(([group, rows]) => ({
  group,
  split: rows[0].split,
  original: summarize(rows, 'original'),
  scaled: summarize(rows, 'scaled'),
  meanIoU: rows.flatMap((r) => r.iou).reduce((a, b) => a + b, 0) / (rows.length * 2),
}))
const save = (name, data) =>
  writeFileSync(join(dest, name), typeof data === 'string' ? data : JSON.stringify(data, null, 2) + '\n')
save('report.json', { groups, results })
for (const [key, artifact] of Object.entries({ detector, original, scaled })) {
  save(key + '.buddy', artifact.source)
  save(key + '.json', artifact.model)
}
console.table(
  groups.map(({ group, original, scaled }) => ({
    group,
    oldCount: original.detected,
    oldError: original.mae,
    newCount: scaled.detected,
    newError: scaled.mae,
  })),
)
