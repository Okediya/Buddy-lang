import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { chatPlan, compactChat, compileChat, indexText, words } from 'buddy-lang/chat'
import { conversation } from '../model-a/session.js'
import { topicFeatures } from '../model-a/meaning.js'
import { fresh, heldOut } from './offline-prompts.mjs'

const original = JSON.parse(read('model-a/weights.json'))
const model = compactChat(original)
const context = JSON.parse(read('model-a/context.json', 'utf8'))
const plan = chatPlan(read('examples/chat/model-a.buddy', 'utf8'))
const questions = plan.nodes.slice(1).map((n) => words(n.label).join(' '))
const features = topicFeatures(plan.nodes)
const source = read('examples/chat/assistant.buddy', 'utf8')
function open() {
  let message
  const app = conversation(source, model, () => message, questions, features, context)
  return {
    app,
    async send(s) {
      message = s
      await app.dispatch('send')
      return app.state()
    },
  }
}

test('compact weights are portable, deterministic and bounded', () => {
  assert.equal(model.bits, 6)
  assert.equal(original.format, 'buddy.chat.v1')
  assert(JSON.stringify(model).length < JSON.stringify(original).length * 0.23)
  for (const bits of [4, 6, 8]) {
    const m = compactChat(original, bits)
    for (const engine of ['js', 'wasm']) {
      const ask = compileChat(m, { engine })
      assert.match(ask('hello').text, /Model A/)
      assert.equal(ask('draw a blue ball').text, 'sphere at 0 1 0 color #326bff')
    }
  }
  assert.throws(() => compactChat(original, 3), /bits/)
  assert.throws(() => compactChat(model), /original/)
  for (const patch of [
    { bits: 0 },
    { bits: 8 },
    { weights: model.weights.slice(4) },
    { weights: '/////w' + model.weights.slice(6) },
  ]) {
    assert.throws(() => compileChat({ ...model, ...patch }), /Invalid buddy.chat/)
  }
  const run = (args, input) =>
    JSON.parse(
      execFileSync(process.execPath, ['bin/buddy.js', ...args], { input, maxBuffer: 8 * 1024 * 1024 }),
    )
  const encoded = run(['compact', 'model-a/weights.json'])
  assert.equal(encoded.weights === model.weights, true)
  assert.match(run(['ask', '-', 'Explain inference'], JSON.stringify(encoded)).text, /prediction/)
  if (process.env.BUDDY_TEST_CC === '1')
    assert.match(
      run(['ask', '-', 'Explain inference', '--cpu'], JSON.stringify(encoded)).text,
      /prediction/,
    )
})

test('search quotes the user’s own text, tracks a subject and declines missing information', () => {
  const find = indexText(
    'June bought two tickets.\nLinen Day begins on Saturday. Linen Day costs 24 euros.\nThe lodge is in Malmö.',
  )
  assert.match(find('When does Linen Day start?'), /^Line 2 · .*Saturday/)
  assert.match(find('How much does it cost?', 'When does Linen Day start?'), /24 euros/)
  assert.match(find('Where is the lodge located?'), /Malmö/)
  assert.equal(find('What is the price of the lodge?'), '')
  assert.equal(find('How many birds are there?'), '')
  assert.equal(find('Who wrote Macbeth?'), '')
  assert.match(find('Summarize'), /Linen/)
  for (const text of ['', '   ', 'x'.repeat(100001), 'no\0text']) assert.throws(() => indexText(text))
})

test('memory and text mode are local to the chat and reset together', async () => {
  const { app, send } = open()
  assert.match((await send('Remember that the Sundial project opens on Thursday.')).response, /remember/)
  const r = await send('When does the Sundial project start?')
  assert.match(r.remembered, /Thursday/)
  assert.equal(r.generated, false)
  assert(!/Thursday/.test((await open().send('When does the Sundial project start?')).response))
  app.setText('The Sundial project opens on Monday.')
  await app.dispatch('changeText')
  const fromFile = await send('When does the Sundial project start?')
  assert(fromFile.reading && !fromFile.generated)
  assert.match(fromFile.response, /Monday/)
  assert.match((await send('What is gravity?')).response, /couldn’t find/)
  await app.dispatch('clear')
  assert.equal(app.state().reading, false)
  assert.equal(app.state().memory, '')
  assert.match((await send('What is gravity?')).response, /pull/)
  assert.match((await send('Compare HTML and CSS')).response, /HTML.*CSS/s)
  assert.match((await send('Compare HTML and zigglepuff')).response, /haven’t learned/)
  assert.match((await send('Who created Buddy Lang?')).response, /haven’t learned/)
  assert.match((await send('What is the capital of Mongolia?')).response, /haven’t learned/)
})

test('additional conversational checks use the compact web model', async (t) => {
  const { app, send } = open()
  let matches = 0
  for (const [q, term] of fresh) {
    await app.dispatch('clear')
    const result = await send(q)
    if (result.generated && term.test(result.response)) matches++
  }
  t.diagnostic('Additional prompts with a matching term ' + matches + '/' + fresh.length)
  assert(matches >= 9)
})

test('new questions after selecting the matcher', async (t) => {
  const { app, send } = open()
  let count = 0
  for (const [q, pattern] of heldOut) {
    assert(!questions.includes(words(q).join(' ')), q)
    await app.dispatch('clear')
    const state = await send(q)
    if (state.generated && pattern.test(state.response)) count++
  }
  t.diagnostic('Held-out prompts with a matching term ' + count + '/' + heldOut.length)
  assert(count >= 12)
})

// The slow check is opt-in for release builds.
test(
  'the six-bit model reproduces all training replies',
  { skip: process.env.BUDDY_AUDIT_CHAT !== '1' },
  () => {
    const ask = compileChat(model)
    for (const { q, a } of plan.rows) {
      const input = q.map((i) => plan.inputs[i]).join(' ')
      const answer = ask(input)
      assert(answer.complete, input)
      assert.equal(answer.text, a.map((i) => plan.outputs[i]).join(''), input)
    }
  },
)
