import fs from 'node:fs'
import { cleanTurn, networkDataset } from '../src/nano.js'

const [checkpoint, humanPath, replayPath, output] = process.argv.slice(2)
if (!checkpoint || !humanPath || !replayPath || !output)
  throw Error('Usage: node scripts/nano-mix-dialogues.mjs checkpoint.json human.json replay.json output.json')
const model = JSON.parse(fs.readFileSync(checkpoint, 'utf8'))
const human = JSON.parse(fs.readFileSync(humanPath, 'utf8'))
const replay = JSON.parse(fs.readFileSync(replayPath, 'utf8'))
const roots = new Set()
const keep = (row) => {
  const key = cleanTurn(row[0], true)
  if (roots.has(key)) return false
  roots.add(key)
  return true
}
const valid = [...human.valid, ...replay.valid].filter(keep)
const train = [...replay.train, ...human.train].filter(keep)
const data = { train, valid, training: { batch: 2048, epochs: 1, rate: .00003, seed: 852, bits: 6 } }
const encoded = networkDataset(model.source, data, { fixedVocabulary: model.vocab })
fs.writeFileSync(output, JSON.stringify(data))
console.log({
  train: train.length,
  valid: valid.length,
  tokens: encoded.train.reduce((sum, row) => sum + row.length - 1, 0),
  long: encoded.train.filter(row => row.length > 1000).length,
})
