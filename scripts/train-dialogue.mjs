import { compactChat, trainChat, compileChat, chatPlan } from 'buddy-lang/chat'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { codeDataset } from './lesson-code.mjs'
for (const [name, source] of [
  ['dialogue', readFileSync('examples/chat/dialogue.buddy', 'utf8')],
  ['code', codeDataset()],
]) {
  const model = compactChat(trainChat(source), 6)
  model.sourceHash = createHash('sha256').update(source).digest('hex')
  const predict = compileChat(model)
  let correct = 0
  let label
  for (const row of chatPlan(source).nodes.slice(1)) {
    label = row.reply ?? label
    const result = predict(row.label)
    if (result.complete && result.text === label) correct++
  }
  console.log(
    model.parameters,
    'parameters,',
    correct,
    '/',
    model.examples,
    'training labels reproduced',
  )
  if (correct !== model.examples) throw Error('Check training data and hyperparameters')
  writeFileSync('model-a/' + name + '.json', JSON.stringify(model) + '\n')
}
