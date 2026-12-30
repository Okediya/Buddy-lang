// Run only AFTER predictions have been saved. This scorer is specific to the
// 2023 Tracker archive credited in REAL-VIDEO.md. No labels enter training.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { inferMotion, quadratic, count } from './trajectory.mjs'

const [, , dir, source, video] = process.argv
if (!dir || !source || !video) throw new Error('Use score-real.mjs PREDICTIONS SOURCE.trk ORIGINAL.mp4')
const hash = (data) => createHash('sha256').update(data).digest('hex')
const trk = readFileSync(source),
  mp4 = readFileSync(video)
const read = (name) => JSON.parse(readFileSync(join(dir, name + '.json')))
const prediction = read('measurements')
if (
  hash(trk) !== 'c2d77944a7ecf233466831b75f0e6079ce91768467ec14f2032b7a01721955f1' ||
  hash(mp4) !== '988f64ac19350b4781be0886df144dc24a78f3dd3691108abc5a8daa2b7c6cd0' ||
  prediction.videoSha256 !== hash(mp4) ||
  prediction.calibration.start !== 0 ||
  prediction.times.length !== count ||
  prediction.times.some((t, i) => Math.abs(t - i * 0.04) > 1e-6)
)
  throw new Error('Use the original 2023 ComPADRE recording, Tracker file and the first 17 frames')
const xml = trk.toString('utf8')
const scale = Number(xml.match(/name="yscale" type="double">([^<]+)/)[1])
if (scale !== prediction.calibration.pixelsPerMeter) throw new Error('Mismatched ruler calibration')
const reference = Array.from(
  xml.matchAll(/<object class="[^"]+PointMass\$FrameData">([\s\S]*?)<\/object>/g),
  (m) => Number(m[1].match(/name="y" type="double">([^<]+)/)[1]),
).slice(0, count)
if (reference.length !== count || !reference.every(Number.isFinite))
  throw new Error('Missing reference positions')
const error = reference.map((v, i) => Math.abs(v - prediction.centers[i]))
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length
const positions = reference.map((v) => (v - reference[0]) / scale)
const scores = {
  reference,
  error,
  meanAbsolutePixels: mean(error),
  meanAfterSeedPixels: mean(error.slice(1)),
  maxPixels: Math.max(...error),
  referenceQuadratic: quadratic(prediction.times, positions),
  referenceModel: inferMotion(read('trajectory'), positions),
}
const html = readFileSync(new URL('./real-view.html', import.meta.url), 'utf8')
const payload = {
  prediction,
  scores,
  program: readFileSync(join(dir, 'trajectory.buddy'), 'utf8'),
  movie: mp4.toString('base64'),
}
writeFileSync(
  join(dir, 'report.html'),
  html.replace(/\/\*REPLAY\*\/\s*null/, () => JSON.stringify(payload).replaceAll('<', '\\u003c')),
)
writeFileSync(join(dir, 'scores.json'), JSON.stringify(scores, null, 2) + '\n')
console.log(JSON.stringify(scores))
