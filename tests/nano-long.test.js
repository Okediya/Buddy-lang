import test from 'node:test'
import assert from 'node:assert/strict'
import { tokenNetwork, compileNano, networkTextDataset } from '../src/nano.js'
import { quantize } from '../src/chat/quantize.js'
import { trainingInput } from '../bin/train-network.js'

const tiny = 'network "Long smoke" tokens 2048\nembedding 260 24\ntransformer 3 1\nlinear 260\n'
const full = 'network "Nano Long" tokens 2048\nembedding 3712 384\ntransformer 6 4\nlinear 3712\n'
test('2048 model passes dimension, parameter and work bounds', () => {
  assert.equal(tokenNetwork(full).context, 2048)
  assert.equal(tokenNetwork(full).parameters, 10738816)
  assert.throws(() => tokenNetwork(tiny.replace('2048', '4096')))
  assert.throws(
    () => tokenNetwork(full.replace('transformer 6 4', 'transformer 6 5')),
    /Long Nano|budget/i,
  )
  const data = {
    train: ['A short document.'],
    valid: ['Another document.'],
    objective: 'causal-text',
    training: { batch: 64 },
  }
  const packed = trainingInput(tiny, data)
  assert.equal(packed.meta.batch, 64)
  assert.equal(networkTextDataset(tiny, data).config.context, 2048)
})

test('WASM and JS consume near-2048 context with the same generated tokens', () => {
  const cfg = tokenNetwork(tiny)
  const vocab = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'))
  const weights = new Float32Array(cfg.parameters)
  // Nonzero inputs and a deterministic ASCII output head.
  for (let i = 0; i < weights.length; i++) weights[i] = Math.sin(i * 19) * 0.01
  weights[weights.length - 260 + 4 + 97] = 4
  const m = {
    format: 'buddy.nano.q1',
    source: tiny,
    vocab,
    parameters: cfg.parameters,
    bits: 8,
    weights: quantize(weights, 8),
  }
  const history = Array.from({ length: 19 }, (_, i) => [
    'Prompt ' + i + ' contains a name and a color and a city.',
    'I understood your statement and will retain the details.',
  ])
  const a = compileNano(m, { engine: 'wasm' })('What did I say earlier?', { history, maxTokens: 4 })
  const b = compileNano(m, { engine: 'js' })('What did I say earlier?', { history, maxTokens: 4 })
  assert.deepEqual(a, b)
  assert(a.promptTokens > 1750)
  assert(a.retained > 16)
  assert.equal(a.text, 'aaaa')
  const capped = compileNano(m, { engine: 'wasm' })('Hi')
  assert.equal(capped.replyTokens, 64)
})
