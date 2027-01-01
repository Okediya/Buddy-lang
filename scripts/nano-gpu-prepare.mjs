import { readFileSync, writeFileSync } from 'node:fs'
import { trainingInput } from '../bin/train-network.js'
const [checkpoint, corpus, binary, metadata, initialRaw] = process.argv.slice(2)
if (!checkpoint || !corpus || !binary || !metadata)
  throw Error('Usage: node scripts/nano-gpu-prepare.mjs checkpoint.json corpus.json train.bin meta.json [initial.f32]')
const model = JSON.parse(readFileSync(checkpoint, 'utf8'))
const data = JSON.parse(readFileSync(corpus, 'utf8'))
let initialWeights
if (initialRaw) {
  const bytes = readFileSync(initialRaw)
  if (bytes.length !== model.parameters * 4) throw Error('Incorrect float32 weight count')
  initialWeights = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))
}
const { meta, bytes } = trainingInput(model.source, data, { initialModel: model, initialWeights })
writeFileSync(binary, bytes)
writeFileSync(metadata, JSON.stringify(meta))
console.log(JSON.stringify({ train: meta.train, valid: meta.valid, tokens: meta.tokens, parameters: meta.parameters }))
