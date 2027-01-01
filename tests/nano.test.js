import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { check, emit, parseProgram } from 'buddy-lang/agent'
import { tokenNetwork, networkDataset, compileNano } from 'buddy-lang/nano'
import { bytePairCodec } from '../src/chat/bytepair.js'
import { trainingInput, checkpointReader, blasFlags } from '../bin/train-network.js'
import { corpus } from '../scripts/nano-data.mjs'

const source = readFileSync('examples/nano/model-a-nano.buddy', 'utf8')
const tiny = 'network "Tiny" tokens 40\nembedding 260 24\ntransformer 3 1\nlinear 260\n'
const data = {
  train: [
    ['hi', 'Hello', 'why', 'yes'],
    ['hey', 'Hello'],
  ],
  valid: [['hello', 'Hello']],
}
test('the Nano Buddy program round-trips with exactly ten million parameters', () => {
  assert.equal(check(source).summary.parameters, 10000000)
  assert.deepEqual(tokenNetwork(emit(parseProgram(source))), {
    width: 384,
    context: 124,
    heads: 6,
    layers: 4,
    vocabulary: 3712,
    parameters: 10000000,
  })
  assert.throws(() => tokenNetwork(tiny.replace('linear 260', 'linear 259')), /matching/)
  assert.throws(() => tokenNetwork(tiny.replace('tokens 40', 'tokens 4096')), /Dimension|range|between/i)
})
test('shared tokens encode turn boundaries and arbitrary UTF-8, validation is isolated', () => {
  const { vocab, train } = networkDataset(tiny, data)
  const codec = bytePairCodec(vocab, true)
  const text = " It's okay.  你好 👋"
  assert.equal(codec.decode(codec.encode(text)), text)
  assert.deepEqual(
    train[0].filter((n) => n < 4),
    [1, 2, 3, 1, 2, 3],
  )
  assert.throws(() => networkDataset(tiny, { ...data, valid: [['HI?', 'different']] }), /validation/)
  assert.throws(() => networkDataset(tiny, { ...data, valid: [['Q']] }), /Alternate/)
  assert.throws(() => networkDataset(tiny, { ...data, valid: [['long', 'x'.repeat(70)]] }), /context/)
  assert.throws(() => trainingInput(tiny, { ...data, training: { batch: 5 } }), /batch/)
  assert.throws(() => trainingInput(tiny, { ...data, training: { bits: 3 } }), /quantization bits/)
})
test('the released corpus and token IDs reproduce the original training input', () => {
  const { meta } = trainingInput(source, corpus())
  assert.equal(meta.train, 3090)
  assert.equal(meta.valid, 33)
  assert.equal(meta.tokens, 97210)
  assert.equal(meta.hash, '09606af7d4bc3db51b2105fb7b5e459d0c05184fb08777e9e8a53cde2ffd9273')
})
test('selection uses validation loss even when subsequent training loss improves', () => {
  const { meta } = trainingInput(tiny, { ...data, training: { epochs: 2 } })
  const reader = checkpointReader(meta)
  const frame = new Float32Array(meta.parameters + 5)
  frame.set([6, 3, 2, 1, 20])
  const bytes = Buffer.from(frame.buffer)
  reader.push(bytes.subarray(0, 7))
  assert.throws(() => reader.finish(), /Missing/)
  reader.push(bytes.subarray(7))
  frame.set([6, 1, 3, 2, 20])
  reader.push(bytes)
  const model = reader.finish()
  assert.equal(model.epoch, 1)
  const run = compileNano(model)
  assert.equal(run.engine, 'js')
  assert.throws(() => compileNano({ ...model, weights: '' }), /Invalid/)
  assert.throws(() => compileNano({ ...model, source }), /Invalid/)
  assert.throws(() => run('hi', { temperature: 12 }), /temperature/)
  assert.throws(() => run('x'.repeat(70)), /context/)
  assert.equal(run('ok', { history: [['hi', 'hello']] }).retained, 1)
  assert.equal(run('ok', { history: [['hi', 'hello'.repeat(8)]] }).retained, 0)
})
test(
  'native packed attention, loss mask and gradients agree with finite differences',
  { skip: !process.env.BUDDY_TEST_CC },
  () => {
    const dir = mkdtempSync(join(tmpdir(), 'nano-grad-'))
    try {
      const path = join(dir, 'grad')
      execFileSync('cc', [
        '-std=c11',
        '-O2',
        'tests/nano-gradients.c',
        '-o',
        path,
        ...blasFlags(),
        '-lm',
      ])
      execFileSync(path)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  },
)
test(
  'CLI fits, saves, validates and decodes a new token network on CPU',
  { skip: !process.env.BUDDY_TEST_CC },
  () => {
    const dir = mkdtempSync(join(tmpdir(), 'nano-cli-'))
    try {
      const program = join(dir, 'tiny.buddy')
      writeFileSync(program, tiny)
      const examples = {
        train: [
          ['hey', 'Hi'],
          ['yo', 'Hi'],
          ['hello', 'Hi'],
          ['hi', 'Hi'],
        ],
        valid: [['hola', 'Hi']],
        training: { batch: 64, epochs: 32, rate: 0.01, seed: 91 },
      }
      const json = execFileSync(process.execPath, ['bin/buddy.js', 'train', program, '-'], {
        input: JSON.stringify(examples),
        stdio: ['pipe', 'pipe', 'pipe'],
      })
      const m = JSON.parse(json)
      assert(m.metrics[m.epoch - 1].validation < m.metrics[0].initial * 0.5)
      const result = JSON.parse(
        execFileSync(process.execPath, ['bin/buddy.js', 'ask', '-', 'hello'], { input: json }),
      )
      assert.equal(result.text, 'Hi')
      assert.equal(result.complete, true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  },
)
