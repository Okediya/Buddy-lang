import { readFileSync as read, writeFileSync as write } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { compileLanguage } from '../src/pretrain.js'
import { makeVectors } from '../model-a/english.js'

// The pack contains the input embeddings only. There is no generation head
// or training corpus in the web app. Preserve the WordNet license in full.
const [file, output = 'model-a/english-v1.bin'] = process.argv.slice(2)
const { notice, entries } = JSON.parse(read(0, 'utf8'))
const model = JSON.parse(read(file, 'utf8'))
if (!notice || model.notice !== notice) throw new Error('Missing or mismatched data license')
const { embeddings } = compileLanguage(model)
const data = { format: 'buddy.english.v1', notice, entries, ...makeVectors(model, embeddings) }
const bytes = gzipSync(JSON.stringify(data), { level: 9 })
console.log({ bytes: bytes.length, words: Object.keys(entries).length, objective: data.objective })
write(output, bytes)
write('model-a/wordnet-license.txt', notice)
