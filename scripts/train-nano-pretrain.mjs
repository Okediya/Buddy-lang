import { readFileSync, writeFileSync } from 'node:fs'
import { trainNetwork } from '../bin/train-network.js'

const [network, corpus, fullPrecision] = process.argv.slice(2)
if (!network || !corpus)
  throw Error('Usage: node scripts/train-nano-pretrain.mjs network.buddy corpus.json [best.f32]')
const source = readFileSync(network, 'utf8')
const documents = JSON.parse(readFileSync(corpus, 'utf8'))
const result = await trainNetwork(
  source,
  { ...documents, objective: 'causal-text' },
  {
    onBest: fullPrecision
      ? (weights) => writeFileSync(fullPrecision, Buffer.from(weights.buffer))
      : undefined,
  },
)
console.log(JSON.stringify(result))
