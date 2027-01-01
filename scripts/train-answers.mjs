import { compactChat, trainChat, compileChat, chatPlan } from 'buddy-lang/chat'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
const name = process.argv.includes('--atlas') ? 'atlas' : 'answers'
const source = readFileSync('examples/chat/' + name + '.buddy', 'utf8')
const plan = chatPlan(source)
const model = compactChat(trainChat(source), 6)
model.sourceHash = createHash('sha256').update(source).digest('hex')
const run = compileChat(model)
let correct = 0,
  expected
for (const row of plan.nodes.slice(1)) {
  expected = row.reply ?? expected
  const answer = run(row.label)
  if (answer.complete && answer.text === expected) correct++
  else if (process.env.DEBUG) console.log(row.label, answer.text)
}
console.log(
  model.parameters,
  'parameters,',
  correct,
  '/',
  model.examples,
  'training targets reproduced after compression',
)
if (correct / model.examples < 0.98) throw Error('Too many errors on training set')
writeFileSync('model-a/' + name + '.json', JSON.stringify(model) + '\n')
