import { writeFileSync as write } from 'node:fs'
import { trainChat, compactChat, compileChat, chatPlan } from '../src/chat.js'
import { senses } from './context-data.mjs'
import { examples } from './context-examples.mjs'
const lines = [
  'chat "Model A context" width 32 heads 4 layers 2 epochs 32 rate 0.004 seed 17 tokenizer bytepair 448',
]
for (const [word, ...meanings] of senses) {
  for (const [sense, [definition, example, cues]] of meanings.entries()) {
    const contexts = [...new Set(cues.split(' '))]
    const rows = [
      example.toLowerCase().replace(/\.$/, ''),
      ...examples[word][sense].map((s) => s.toLowerCase()),
    ]
    for (const [i, cue] of contexts.entries()) {
      const frames = [
        'it was about ',
        'i mean the one related to ',
        'think of ',
        'in a sentence about ',
        'the word ' + word + ' and ',
        'here it concerns ',
        'we were discussing ',
        'a reference to ',
      ]
      rows.push(cue, frames[i % frames.length] + cue)
    }
    for (const [i, context] of rows.entries()) {
      const prompt = JSON.stringify(word + ': ' + context)
      lines.push(i ? 'also ' + prompt : 'pair ' + prompt + ' ' + JSON.stringify(definition))
    }
  }
}
const source = lines.join('\n') + '\n'
console.log('Source characters', source.length)
const plan = chatPlan(source)
console.log(
  'Examples',
  plan.rows.length,
  'parameters',
  plan.parameters,
  'longest',
  Math.max(...plan.rows.map((r) => r.q.length + r.a.length)),
)
write('examples/chat/context.buddy', source)
if (process.argv.includes('--source-only')) process.exit(0)
const model = trainChat(source, {
  onEpoch({ epoch, loss }) {
    if (epoch === 1 || epoch % 4 === 0) console.log({ epoch, loss })
  },
})
const packed = compactChat(model, 6)
write('model-a/context.json', JSON.stringify(packed) + '\n')
const ask = compileChat(packed)
let expected,
  exact = 0,
  confident = 0
for (const row of plan.nodes.slice(1)) {
  if (row.kind === 'pair') expected = row.reply
  const r = ask(row.label)
  if (r.complete && r.text === expected) {
    exact++
    if (r.confidence >= 0.8) confident++
  }
}
console.log({ exact, confident })
