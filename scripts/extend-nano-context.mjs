import { readFileSync, writeFileSync } from 'node:fs'
import { tokenNetwork } from '../src/nano.js'
import { quantize, unpack } from '../src/chat/quantize.js'

const [input, positions, rawOutput] = process.argv.slice(2)
if (!input || !positions)
  throw Error('Usage: node scripts/extend-nano-context.mjs base.json positions [initial.f32]')
const base = JSON.parse(readFileSync(input, 'utf8'))
const old = tokenNetwork(base.source)
const context = Number(positions)
if (!Number.isInteger(context) || context <= old.context || context > 2048)
  throw Error('Choose a larger context up to 2048')
const source = base.source.replace(/\btokens\s+\d+/, 'tokens ' + context)
const config = tokenNetwork(source)
const previous = unpack(base, old.parameters, () => {
  throw Error('Invalid checkpoint')
})
const weights = new Float32Array(config.parameters)
const embedding = old.width * old.vocabulary
const oldEnd = embedding + old.width * old.context
const newEnd = embedding + old.width * context
weights.set(previous.subarray(0, oldEnd))
let state = 103
const rand = () => {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0
  return state / 4294967296
}
const positionsOld = previous.subarray(embedding, oldEnd)
let mean = 0,
  square = 0
for (const v of positionsOld) {
  mean += v
  square += v * v
}
mean /= positionsOld.length
const sd = Math.sqrt(Math.max(0, square / positionsOld.length - mean * mean))
for (let i = oldEnd; i < newEnd; i++) weights[i] = mean + Math.sqrt(12) * sd * (rand() - 0.5)
weights.set(previous.subarray(oldEnd), newEnd)
if (rawOutput) writeFileSync(rawOutput, Buffer.from(weights.buffer))
console.log(
  JSON.stringify({
    ...base,
    source,
    parameters: config.parameters,
    weights: quantize(weights, base.bits),
    contextExtension: { from: old.context, to: context, trained: false },
  }),
)
