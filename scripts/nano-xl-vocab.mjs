import fs from 'node:fs'
import { tokenNetwork } from '../src/nano.js'

const [modelPath, output] = process.argv.slice(2)
if (!modelPath || !output) throw Error('Usage: node scripts/nano-xl-vocab.mjs nano-base.json vocabulary-xl.json')
const base = JSON.parse(fs.readFileSync(modelPath,'utf8'))
const source = fs.readFileSync(new URL('../examples/nano/model-a-nano-xl.buddy',import.meta.url),'utf8')
const config = tokenNetwork(source)
if (base?.format !== 'buddy.nano.q1' || base.vocab?.length !== config.vocabulary-4)
  throw Error('Provide Buddy Nano’s existing tokenizer')
fs.writeFileSync(output,JSON.stringify({format:'buddy.nano.q1',source,vocab:base.vocab,parameters:config.parameters,experimental:true}))
console.log(JSON.stringify(config))
