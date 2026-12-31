import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { chatPlan, compileChat, compactChat, words } from 'buddy-lang/chat'
import { senses } from '../scripts/context-data.mjs'
import { examplesFor, wordReader } from '../model-a/context.js'
import { conversation } from '../model-a/session.js'
import { topicFeatures } from '../model-a/meaning.js'
import { contexts, harder, fresh } from './context-prompts.mjs'
const source = read('examples/chat/context.buddy', 'utf8')
const plan = chatPlan(source)
const model = JSON.parse(read('model-a/context.json', 'utf8'))
const base = compactChat(JSON.parse(read('model-a/weights.json', 'utf8')))
const appSource = read('examples/chat/assistant.buddy', 'utf8')
const chat = chatPlan(read('examples/chat/model-a.buddy', 'utf8'))
const questions = chat.nodes.slice(1).map((n) => words(n.label).join(' '))
const topics = topicFeatures(chat.nodes)
function open() {
  let message
  const app = conversation(appSource, base, () => message, questions, topics, model)
  return {
    app,
    async send(value) {
      message = value
      await app.dispatch('send')
      return app.state()
    },
  }
}

test('context checkpoint agrees with the Buddy source and its example buttons', () => {
  assert.equal(model.format, 'buddy.chat.bpe.q1')
  assert.equal(model.bits, 6)
  assert.equal(model.examples, plan.rows.length)
  assert(model.loss.at(-1) < model.loss[0] / 100)
  for (const key of ['parameters', 'config', 'inputs', 'outputs', 'network'])
    assert.deepEqual(model[key], plan[key])
  assert.equal(model.parameters, 120260)
  const reader = wordReader(model)
  for (const [word, ...rows] of senses) {
    assert.equal(examplesFor(word).length, rows.length)
    for (const [answer, example] of rows)
      assert.equal(reader.wordReply(example, word, ''), answer, example)
  }
})

test('compare full sentence decoding and the chat workflow on evaluation sentences', async (t) => {
  const known = new Set(plan.nodes.slice(1).map((n) => n.label))
  const ask = compileChat(model)
  const { app, send } = open()
  for (const group of [contexts, harder, fresh]) {
    let correct = 0,
      raw = 0,
      clarified = 0,
      incorrect = 0
    for (const [word, i, sentence] of group) {
      const expected = senses.find((row) => row[0] === word)[i + 1][0]
      const prompt = word + ': ' + sentence.toLowerCase().replace(/[.?!]+$/, '')
      assert(!known.has(prompt), prompt)
      const out = ask(prompt)
      if (out.complete && out.text === expected) raw++
      await app.dispatch('clear')
      assert.match((await send('What does ' + word + ' mean?')).meaning, /several meanings/)
      const state = await send(sentence)
      if (state.meaning === expected) correct++
      else if (state.meaning.endsWith('?')) clarified++
      else if (state.meaning) incorrect++
    }
    t.diagnostic(JSON.stringify({ total: group.length, raw, correct, clarified, incorrect }))
    assert.equal(incorrect, 0)
    if (group === contexts) assert(correct >= 30)
    if (group === harder) assert.equal(clarified, harder.length)
  }
})

test('word context uses the current turn and respects uncertainty, attachments and resets', async () => {
  const { app, send } = open()
  assert.match((await send('What is a bank?')).meaning, /several meanings/)
  assert.match((await send('A river')).meaning, /river/)
  assert.match((await send('What about money?')).meaning, /financial/)
  assert.match((await send('What does “bank” mean in “a river”?')).meaning, /river/)
  assert.match((await send('What does bank mean in money and fishing?')).meaning, /several meanings/)
  assert.match((await send('What does bank mean in “not a river”?')).meaning, /several meanings/)
  assert.equal((await send('What is my bank balance?')).meaning, '')
  assert.equal((await send('river')).meaning, '')
  assert.match((await send('what is Model A?')).response, /Model A/)
  await send('What is a bat?')
  await app.dispatch('clear')
  assert.equal((await send('baseball')).meaning, '')
  app.setText('The bank is closed.')
  await app.dispatch('changeText')
  const state = await send('What does bank mean?')
  assert(state.reading && !state.meaning)
})

test('teach an unfamiliar term, update its definition, and remove it across chats', async () => {
  const { app, send } = open()
  assert.match((await send('What is Zavi?')).response, /teach me/)
  await send('Zavi means a tiny robot.')
  assert.equal((await send('Define Zavi')).remembered, 'Zavi means a tiny robot.')
  await send('Zavi means a planet.')
  const notes = await send('Show my notes')
  assert(!notes.response.includes('robot'))
  assert.equal((await send('What does zavi mean?')).remembered, 'Zavi means a planet.')
  await send('Sùúrù means patience.')
  assert.equal((await send('What is Sùúrù?')).remembered, 'Sùúrù means patience.')
  await send('🪐 means my home world.')
  assert.equal((await send('Define 🪐')).remembered, '🪐 means my home world.')
  await send('Vorel means river.')
  assert.match((await send('What does bank mean in “Beside the Vorel”?')).meaning, /river/)
  assert(!/planet/.test((await open().send('Define Zavi')).response))
  await send('Forget my notes')
  assert(!/planet/.test((await send('Define Zavi')).response))
  await send('Nova means a flower.')
  await app.dispatch('clear')
  assert(!/flower/.test((await send('Define Nova')).response))
})

test('replay the entire context checkpoint', { skip: process.env.BUDDY_AUDIT_CHAT !== '1' }, (t) => {
  const ask = compileChat(model)
  let expected,
    correct = 0
  for (const row of plan.nodes.slice(1)) {
    if (row.kind === 'pair') expected = row.reply
    const result = ask(row.label)
    if (result.complete && result.text === expected) correct++
  }
  t.diagnostic(correct + ' exact training replies out of ' + plan.rows.length)
  assert(correct >= plan.rows.length * 0.99)
})
