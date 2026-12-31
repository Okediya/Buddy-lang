import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { parseProgram, emit, check, schema } from 'buddy-lang/agent'
import { chatPlan, compileChat, compactChat, words } from 'buddy-lang/chat'
import { conversation } from '../model-a/session.js'
import { chatPage } from '../bin/chat-page.js'

const model = JSON.parse(read('model-a/weights.json', 'utf8'))
const source = read('examples/chat/model-a.buddy', 'utf8')
const app = read('examples/chat/assistant.buddy', 'utf8')
const plan = chatPlan(source)
const ask = compileChat(model)
test('chat data, typed nodes, CLI training plan and exported weights agree', () => {
  for (const program of [source, read('examples/chat/tiny.buddy', 'utf8')]) {
    const nodes = parseProgram(program)
    assert.deepEqual(parseProgram(emit(nodes)), nodes)
  }
  assert.equal(schema('chat').prefixItems[0].properties.kind.const, 'chat')
  assert.equal(check(source).summary.examples, 1859)
  assert.equal(check(plan.network).ok, true)
  assert.equal(model.examples, plan.rows.length)
  for (const k of ['inputs', 'outputs', 'network', 'config', 'parameters'])
    assert.deepEqual(model[k], plan[k])
  assert.equal(model.loss.length, model.config.epochs)
  assert(model.loss.at(-1) < model.loss[0])
  assert.equal(model.parameters, 573541)
  const cli = execFileSync(process.execPath, ['bin/buddy.js', 'ask', 'model-a/weights.json', 'Hello!'])
  assert.deepEqual(JSON.parse(cli), ask('hello'))
})
test('diagnose invalid chat source and refuse malformed artifacts', () => {
  for (const [body, code] of [
    ['', 'E_DATA'],
    ['also "Hi"', 'E_KIND'],
    ['pair "!!!" "Hi"', 'E_DATA'],
    ['pair "Hi" "one"\nalso "HI!"', 'E_DUPLICATE'],
    ['pair "hello" " "', 'E_DATA'],
    ['pair "' + 'a '.repeat(94) + '" "ok"', 'E_LIMIT'],
    ['pair "hey" "hey" more', 'E_EXTRA'],
  ])
    assert.equal(check('chat "Test"\n' + body).diagnostics[0].code, code)
  assert.equal(
    check('chat "Invalid" width 8 heads 3 layers 1 epochs 1 rate 0.002 seed 17').diagnostics[0].code,
    'E_SHAPE',
  )
  for (const invalid of [
    null,
    {},
    { ...model, inputs: [] },
    { ...model, parameters: 10 },
    { ...model, weights: model.weights.slice(4) },
    { ...model, weights: '/////w' + model.weights.slice(6) },
  ])
    assert.throws(() => compileChat(invalid), /Invalid buddy.chat/)
  assert.equal(ask('florpynorp').coverage, 0)
  assert.throws(() => ask('hello '.repeat(96)), /94 words/)
})
test('all 48 held-out color and object prompts decode to valid Buddy scenes', () => {
  const compact = compileChat(compactChat(model))
  const known = new Set(plan.nodes.slice(1).map((n) => words(n.label).join(' ')))
  for (const [kind, syn, color, hex] of [
    ['sphere', 'ball', 'blue', '#326bff'],
    ['box', 'cube', 'yellow', '#ffcd32'],
    ['cylinder', 'tube', 'orange', '#ff683a'],
    ['tree', 'pine', 'pink', '#ff69ac'],
  ]) {
    const expected = kind + ' at 0 1 0 color ' + hex
    assert(!plan.nodes.some((n) => n.reply === expected))
    for (const name of [kind, syn]) {
      for (const prefix of ['draw a ', 'make a ', 'create a ', 'show me a ', '', 'code a ']) {
        const prompt =
          (color === 'orange' ? prefix.replace(/ a $/, ' an ') : prefix) + color + ' ' + name
        assert(!known.has(prompt))
        const result = ask(prompt)
        const small = compact(prompt)
        assert.equal(small.text, expected, prompt)
        assert(small.complete && small.confidence >= 0.8)
        assert.equal(result.text, expected, prompt)
        assert(result.complete && result.coverage === 1 && result.confidence >= 0.8)
        assert(check('world "Studio" grid off focus 1\n' + result.text).ok)
      }
    }
  }
})
test('the app distinguishes generated replies from memory and out-of-scope handling', async () => {
  let message
  const session = conversation(
    app,
    model,
    () => message,
    plan.nodes.slice(1).map((n) => words(n.label).join(' ')),
  )
  async function send(input, pattern, generated = true) {
    message = input
    await session.dispatch('send')
    assert.match(session.state().response, pattern)
    assert.equal(session.state().generated, generated)
  }
  await send('Hi there, how are you doing?', /day/)
  await send('My name is Ada', /Ada/, false)
  await send('What is Buddy Lang?', /creating worlds/)
  await send('tell me more', /sphere at/)
  await send('make it purple', /#914bff/)
  await send('what is my name', /Ada/, false)
  await send('who is the president of brazil', /haven’t learned/, false)
  await send('tell me a joke', /robot/)
  await send('one more', /developer/)
  await session.dispatch('clear')
  await send('what is my name', /don’t know/, false)
})
test('standalone pages escape embedded labels', async () => {
  const html = await chatPage({
    ...model,
    config: { ...model.config, label: '</script><script>alert(1)</script>' },
  })
  assert(!html.includes('<script>alert'))
  assert(html.includes('&lt;/script&gt;'))
})
