import fs from 'node:fs'
import { trainNetwork } from '../bin/train-network.js'
const m = JSON.parse(fs.readFileSync('nano-2048-init.json'))
const data = JSON.parse(fs.readFileSync('pilot-pretrain.json'))
const bytes = fs.readFileSync('nano-2048-init.f32')
const initialWeights = new Float32Array(
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
)
const result = await trainNetwork(m.source, data, {
  initialModel: m,
  initialWeights,
  onBest: (weights) => fs.writeFileSync('pilot-pretrained.f32', Buffer.from(weights.buffer)),
})
fs.writeFileSync('pilot-pretrained.json', JSON.stringify(result))
