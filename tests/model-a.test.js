import { topicFeatures } from '../model-a/meaning.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { chatPlan, compileChat, compactChat, trainChat, words } from 'buddy-lang/chat'
import { conversation } from '../model-a/session.js'
import { calculate } from '../model-a/arithmetic.js'
import { development, challenge, unsupported } from './model-a-prompts.mjs'

const artifact = compactChat(JSON.parse(read('model-a/weights.json', 'utf8')))
const context = JSON.parse(read('model-a/context.json', 'utf8'))
const source = read('examples/chat/assistant.buddy', 'utf8')
const plan = chatPlan(read('examples/chat/model-a.buddy', 'utf8'))
const questions = plan.nodes.slice(1).map((n) => words(n.label).join(' '))
function open() {
  let message
  const app = conversation(
    source,
    artifact,
    () => message,
    questions,
    topicFeatures(plan.nodes),
    context,
  )
  return {
    reset: () => app.dispatch('clear'),
    async ask(text) {
      message = text
      await app.dispatch('send')
      return app.state()
    },
  }
}

for (const [label, samples] of [
  ['development', development],
  ['challenge', challenge],
]) {
  test(label + ' phrasing, comparing raw decoder to the web app with question matching', async (t) => {
    const raw = compileChat(artifact),
      chat = open()
    const known = new Set(questions)
    let direct = 0,
      web = 0
    for (const [q, expected] of samples) {
      assert(!known.has(words(q).join(' ')), q)
      await chat.reset()
      const output = raw(q)
      const state = await chat.ask(q)
      if (output.complete && expected.test(output.text)) direct++
      if (state.generated && expected.test(state.response)) web++
    }
    t.diagnostic('Concept matches out of ' + samples.length + ' prompts. Raw ' + direct + ', app ' + web)
    assert(direct >= (samples === development ? 25 : 8))
    assert(web >= (samples === development ? 38 : 17))
  })
}
test('unsupported subjects are declined', async () => {
  const chat = open(),
    known = new Set(questions)
  for (const q of unsupported) {
    assert(!known.has(words(q).join(' ')))
    await chat.reset()
    assert.match((await chat.ask(q)).response, /haven’t learned/, q)
  }
})

test('separate, resettable conversations support names, follow-ups and an on-device calculator', async () => {
  const a = open(),
    b = open()
  assert.match((await a.ask('Hi, my name is Sam Green')).response, /Sam Green/)
  assert.match((await b.ask('What is my name?')).response, /don’t know/)
  assert.match((await a.ask('What did I say my name was?')).response, /Sam Green/)
  const first = await a.ask('Tell me a joke')
  const second = await a.ask('Another one')
  const third = await a.ask('one more please')
  assert([first, second, third].every((s) => s.generated))
  assert.equal(new Set([first.response, second.response, third.response]).size, 3)
  assert.match((await a.ask('give me a riddle')).response, /keys/)
  assert.match((await a.ask('I give up')).response, /piano/i)
  assert.match((await a.ask('What is gravty?')).response, /mass|pull/)
  assert.match((await a.ask('How does AI work?')).response, /patterns/)
  assert.match((await a.ask('What do you think?')).response, /haven’t learned/)
  const math = await a.ask('What is 15% of 260?')
  assert(!math.generated)
  assert.equal(math.calculation, '39')
  assert.equal(math.response, '39')
  await a.reset()
  assert.match((await a.ask('who am i')).response, /don’t know/)
  assert.equal((await a.ask('how about a red and blue cube?')).sceneReady, false)
  assert.match(
    (await a.ask('could you make me a blue ball please')).response,
    /sphere at 0 1 0 color #326bff/,
  )
  assert.match((await a.ask('now red')).response, /#ff4141/)
})
test('arithmetic respects precedence and rejects arbitrary expressions', () => {
  for (const [input, expected] of [
    ['2+3*4', '14'],
    ['(2 + 3)*4', '20'],
    ['2 x 3 x 4', '24'],
    ['what is -5 times 7?', '-35'],
    ['how much is 3 divided by 4?', '0.75'],
    ['0.2+0.1', '0.3'],
    ['3/0', 'Division by zero is undefined.'],
    ['2 +', ''],
    ['2+3!', ''],
    ['9007199254740991 + 0', '9007199254740991'],
    ['9007199254740992 - 1', ''],
    ['2 3', ''],
    ['2+2;alert(1)', ''],
    ['who is 5/7', ''],
    ['.', ''],
    ['55', ''],
  ])
    assert.equal(calculate(input), expected, input)
})

test('the chat source limit is checked before writing the native row buffer', () => {
  const rows = Array.from(
    { length: 2048 },
    (_, i) => 'also "' + (i % 64) + ' ' + Math.floor(i / 64) + '"',
  )
  const full = 'chat "Limits"\npair "hello" "hello"\n' + rows.slice(0, -1).join('\n')
  assert.equal(chatPlan(full).rows.length, 2048)
  const trained = trainChat(
    full.replace('"Limits"', '"Limits" width 8 heads 1 layers 1 epochs 1 rate 0.002 seed 17'),
  )
  assert.equal(trained.examples, 2048)
  assert(Number.isFinite(trained.loss[0]))
  assert.throws(() => chatPlan(full + '\n' + rows.at(-1)), /2048 examples/)
})
