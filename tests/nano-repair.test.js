import test from 'node:test'
import assert from 'node:assert/strict'
import { repairData } from '../scripts/nano-repair-data.mjs'
import { cleanTurn, networkDataset, networkTextDataset } from '../src/nano.js'
import { trainingInput } from '../bin/train-network.js'
import { quantize } from '../src/chat/quantize.js'

test('repair validation has disjoint assistant targets', () => {
  const { train, valid } = repairData()
  const targets = new Set(
    train.flatMap((row) => row.filter((_, i) => i % 2).map((s) => cleanTurn(s, false).toLowerCase())),
  )
  assert(train.length > 400)
  for (const row of valid)
    for (let i = 1; i < row.length; i += 2) assert(!targets.has(cleanTurn(row[i], false).toLowerCase()))
})

test('warm start preserves vocabulary and makes checkpoint identity part of training data', () => {
  const source = 'network "Tiny" tokens 40\nembedding 260 24\ntransformer 3 1\nlinear 260\n'
  const data = { train: [['hi', 'Hello']], valid: [['hey', 'Greetings']] }
  const base = trainingInput(source, data)
  const weights = new Float32Array(base.meta.parameters).fill(0.1)
  const initialModel = {
    format: 'buddy.nano.q1',
    source,
    vocab: base.meta.vocab,
    parameters: base.meta.parameters,
    bits: 6,
    weights: quantize(weights, 6),
  }
  const warm = trainingInput(source, data, { initialModel })
  assert.deepEqual(warm.meta.vocab, base.meta.vocab)
  assert.equal(warm.bytes.length, base.bytes.length + weights.byteLength)
  assert.notEqual(warm.meta.hash, base.meta.hash)
  assert.match(warm.meta.initialCheckpoint, /^[0-9a-f]{64}$/)
  assert.throws(
    () => trainingInput(source, data, { initialModel: { ...initialModel, source: 'different' } }),
    /match/,
  )
  assert.throws(
    () => trainingInput(source, data, { initialModel: { ...initialModel, weights: 'invalid' } }),
    /Invalid/,
  )
  assert.throws(() => networkDataset(source, data, { fixedVocabulary: [] }), /vocabulary/)
})

test('causal text windows are disjoint and use the same decoder vocabulary', () => {
  const source = 'network "Tiny" tokens 40\nembedding 260 24\ntransformer 3 1\nlinear 260\n'
  const corpus = {
    train: ['An apple is a fruit.', 'Cats are curious animals.'],
    valid: ['Dogs enjoy walking.'],
  }
  const encoded = networkTextDataset(source, corpus)
  for (const row of [...encoded.train, ...encoded.valid]) {
    assert.equal(row[0], 0)
    assert.equal(row.at(-1), 3)
    assert(row.slice(1, -1).every((id) => id >= 4))
    assert(row.length <= 41)
  }
  assert.throws(
    () => networkTextDataset(source, { ...corpus, valid: ['An apple is a fruit.'] }),
    /Hold out/,
  )
  const pre = trainingInput(source, { ...corpus, objective: 'causal-text' })
  assert.equal(pre.meta.objective, 'causal-text')
})
