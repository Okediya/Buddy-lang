// stdout is the checkpoint. Progress is written to stderr by the CPU backend.
import { readFileSync } from 'node:fs'
import { trainNetwork } from '../bin/train-network.js'
import { corpus } from './nano-data.mjs'
const source = readFileSync(new URL('../examples/nano/model-a-nano.buddy', import.meta.url), 'utf8')
const data = { ...corpus(), training: { batch: 384, epochs: 12, rate: 0.00065, seed: 119, bits: 4 } }
if (process.argv[2] === '--data') console.log(JSON.stringify(data))
else console.log(JSON.stringify(await trainNetwork(source, data)))
