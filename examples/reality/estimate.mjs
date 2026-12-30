// Inference using two Buddy RGB renders 0.5 seconds apart and saved weights.
// No dataset, camera parameters or scene program are read.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { compile } from 'buddy-lang/ml'
import { pixels } from './pixels.mjs'
import { measurements } from './track.mjs'

const [, , dir, first, last] = process.argv
if (!dir || !first || !last) throw new Error('Use estimate.mjs STUDY FIRST.png HALF_SECOND.png')
const load = (name) => compile(JSON.parse(readFileSync(join(dir, name + '.json'), 'utf8')))
const pair = [first, last].map((file) => pixels(readFileSync(file)))
const { scaled, original } = measurements(pair, load('detector'))
const predict = (key, x) => (x === null ? null : load(key)([x]).values[0])
console.log(
  JSON.stringify({
    original: predict('original', original),
    scaled: predict('scaled', scaled),
    units: 'm/s²',
  }),
)
