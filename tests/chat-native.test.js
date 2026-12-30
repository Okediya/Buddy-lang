import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync as read } from 'node:fs'
import { compileChat, trainChat } from 'buddy-lang/chat'
import { instantiate } from '../src/chat/engine.js'
import fit from '../src/chat/fit-wasm.js'
const tiny = read('examples/chat/tiny.buddy', 'utf8')
const cli = (...args) =>
  JSON.parse(
    execFileSync(process.execPath, ['bin/buddy.js', ...args], {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, BUDDY_PYTHON: 'nonexistent-python' },
      maxBuffer: 10000000,
    }),
  )
const model = JSON.parse(read('model-a/weights.json', 'utf8'))

test('the native backward pass agrees with finite differences across every parameter family', () => {
  // Odd head widths exercise the tail of the vectorized inner products.
  const { api, params } = instantiate(fit, { width: 9, heads: 3, layers: 2 }, 12, 8)
  api.initialize(123)
  new Int32Array(api.memory.buffer, api.tokens(), 8).set([1, 5, 6, 5, 2, 9, 11, 10])
  const loss = () => {
    api.clear_grad()
    return api.learn(5, 8)
  }
  assert(Number.isFinite(loss()))
  const gradient = new Float32Array(api.memory.buffer, api.gradients(), params.length).slice()
  const sizes = [12 * 9, 96 * 9]
  for (let l = 0; l < 2; l++) {
    // One weight tensor and bias per norm, QKV, projection, norm, FF up and down.
    for (const [input,output] of [[1,9],[9,27],[9,9],[1,9],[9,36],[36,9]])
      sizes.push(input*output,output)
  }
  sizes.push(12 * 9, 12)
  let start = 0
  for (const size of sizes) {
    let k = start
    for (let j = start; j < start + size; j++) if (Math.abs(gradient[j]) > Math.abs(gradient[k])) k = j
    const saved = params[k],
      epsilon = 0.003
    params[k] = saved + epsilon
    const plus = loss()
    params[k] = saved - epsilon
    const minus = loss()
    params[k] = saved
    const measured = (plus - minus) / (2 * epsilon)
    assert(
      Math.abs(gradient[k] - measured) < 0.004 + 0.003 * Math.abs(measured),
      k + ' gradient ' + gradient[k] + ' vs ' + measured,
    )
    start += size
  }
  assert.equal(start, params.length)
  assert.equal(api.learn(1, 7), -1)
  assert.equal(api.learn(5, 97), -1)
  assert.equal(api.generate(97), -1)
})

test('bundled C training is deterministic and the CLI works without Python', () => {
  const history = []
  const a = trainChat(tiny, { onEpoch: (info) => history.push(info.loss) })
  assert.deepEqual(history, a.loss)
  assert(a.loss.at(-1) < a.loss[0] * 0.01)
  const b = cli('train', 'examples/chat/tiny.buddy')
  assert.equal(a.engine, 'buddy-c-wasm')
  assert(a.weights === b.weights)
  for (const engine of ['wasm', 'js']) {
    const ask = compileChat(a, { engine })
    assert.equal(ask.engine, engine)
    assert.equal(ask('HI!').text, 'Hi! Ask me about basil.')
    assert.equal(ask('when should i water it').text, 'Water when the top layer of soil feels dry.')
  }
  assert.throws(() => trainChat('chat "bad"'), /question and answer/)
  assert.throws(() => compileChat(b, { engine: 'abc' }), /auto, wasm or js/)
})

test('v1 weights have matching replies, scores and termination on both decoders', () => {
  const native = compileChat(model, { engine: 'wasm' })
  const reference = compileChat(model, { engine: 'js' })
  for (const prompt of [
    'Hi',
    'What is gravity',
    'blue sphere',
    'draw an orange tube',
    'tell me a story',
    'what is bitcoin',
    'nowherezzz',
    'hi '.repeat(94),
  ]) {
    const a = native(prompt),
      b = reference(prompt)
    assert.equal(a.text, b.text)
    assert.equal(a.complete, b.complete)
    assert.equal(a.coverage, b.coverage)
    assert(Math.abs(a.confidence - b.confidence) < 0.0001)
  }
})

test(
  'direct host CPU and bundled runtimes exchange v1 weights',
  { skip: process.env.BUDDY_TEST_CC !== '1' },
  () => {
    const model = cli('train', 'examples/chat/tiny.buddy', '--cpu')
    assert.equal(model.engine, 'buddy-c-cpu')
    assert.equal(compileChat(model)('hi').text, 'Hi! Ask me about basil.')
    const out = cli('ask', 'model-a/weights.json', 'draw a blue ball', '--cpu')
    assert.equal(out.text, 'sphere at 0 1 0 color #326bff')
  },
)
