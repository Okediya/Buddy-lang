import { readFileSync, writeFileSync } from 'node:fs'
import { trainNetwork } from '../bin/train-network.js'
const [checkpoint, corpus, initialFloat32, outputFloat32] = process.argv.slice(2)
if (!checkpoint || !corpus)
  throw Error(
    'Usage: node scripts/train-nano-instruct.mjs checkpoint.json dialogues.json [initial.f32] [best.f32]',
  )
const model = JSON.parse(readFileSync(checkpoint, 'utf8'))
const data = JSON.parse(readFileSync(corpus, 'utf8'))
delete data.objective
let initialWeights
if (initialFloat32) {
  const bytes = readFileSync(initialFloat32)
  if (bytes.length !== model.parameters * 4) throw Error('Float32 checkpoint size does not match model')
  initialWeights = new Float32Array(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  )
}
const result = await trainNetwork(model.source, data, {
  initialModel: model,
  initialWeights,
  onBest: outputFloat32
    ? (weights) => writeFileSync(outputFloat32, Buffer.from(weights.buffer))
    : undefined,
})
console.log(JSON.stringify(result))
