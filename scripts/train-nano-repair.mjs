import { readFileSync, writeFileSync } from 'node:fs'
import { trainNetwork } from '../bin/train-network.js'
import { repairData } from './nano-repair-data.mjs'
const path = process.argv[2]
if (!path) throw Error('Usage: node scripts/train-nano-repair.mjs base.json [full-precision.f32]')
const model = JSON.parse(readFileSync(path, 'utf8'))
const data = repairData()
const trained = await trainNetwork(model.source, data, {
  initialModel: model,
  onBest: process.argv[3]
    ? (weights) => writeFileSync(process.argv[3], Buffer.from(weights.buffer))
    : undefined,
})
console.log(JSON.stringify(trained))
