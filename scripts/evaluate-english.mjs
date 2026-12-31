import { readFileSync as read } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { englishReader, makeVectors } from '../model-a/english.js'
import { compileLanguage } from '../src/pretrain.js'
import { development, fresh } from '../tests/english-prompts.mjs'
const pack = JSON.parse(gunzipSync(read('model-a/english-v1.bin')))
function compare(pack, samples) {
  const reader = englishReader(pack)
  let exact = 0,
    ranked = 0,
    top3 = 0
  for (const [word, text, index] of samples) {
    const gloss = pack.entries[word][index][1]
    if (reader.rank(word, text, false)[0].gloss === gloss) exact++
    const matches = reader.rank(word, text)
    if (matches[0].gloss === gloss) ranked++
    if (matches.slice(0, 3).some((r) => r.gloss === gloss)) top3++
  }
  console.log({
    objective: pack.objective,
    split: samples === fresh ? 'fresh' : 'development',
    cases: samples.length,
    exact,
    ranked,
    top3,
  })
}
if (process.argv[2]) {
  const model = JSON.parse(read(process.argv[2]))
  compare({ ...pack, ...makeVectors(model, compileLanguage(model).embeddings) }, development)
}
compare(pack, development)
compare(pack, fresh)
