import { readFileSync, writeFileSync, mkdirSync, createReadStream } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { compile } from 'buddy-lang/ml'
import { trainMotion, inferMotion, quadratic } from './trajectory.mjs'
import { recording } from './recording.mjs'
import { trackStrip } from './strip.mjs'
import { measurements } from './track.mjs'

const [, , file, output, configPath, previous] = process.argv
if (!file || !output || !configPath)
  throw new Error('Use real.mjs FILE.mp4 NEW_DIRECTORY CALIBRATION.json [STUDY]')
const calibration = JSON.parse(readFileSync(configPath, 'utf8'))
const hash = createHash('sha256')
for await (const chunk of createReadStream(file)) hash.update(chunk)
const videoSha256 = hash.digest('hex')
const { images, times } = recording(file, calibration.start)
const fitted = trainMotion(times)
const centers = trackStrip(images, times, calibration)
const positions = centers.map((c) => (c - centers[0]) / calibration.pixelsPerMeter)
const result = {
  videoSha256,
  calibration,
  times,
  centers,
  positions,
  gravity: inferMotion(fitted.model, positions),
  quadratic: quadratic(times, positions),
}
if (previous) {
  const load = (key) => compile(JSON.parse(readFileSync(join(previous, key + '.json'))))
  const detect = load('detector'),
    estimate = load('scaled')
  const after = times.findIndex((t) => t >= 0.5)
  if (after < 0) throw new Error('The old model requires at least half a second of footage')
  const indices = times[after] === 0.5 ? [after] : [after - 1, after]
  result.frozen = indices.map((index) => {
    const { locations, scaled } = measurements([images[0], images[index]], detect)
    return {
      index,
      time: times[index],
      centers: locations.map((v) => v?.center ?? null),
      estimate: scaled === null ? null : estimate([scaled]).values[0],
    }
  })
}
mkdirSync(output)
const write = (path, data) =>
  writeFileSync(
    join(output, path),
    typeof data === 'string' ? data : JSON.stringify(data, null, 2) + '\n',
    { flag: 'wx' },
  )
write('measurements.json', result)
write('trajectory.buddy', fitted.program)
write('trajectory.json', fitted.model)
write('training.buddy', fitted.world + '\n')
write('plan.json', { items: fitted.items })
console.log(JSON.stringify(result))
