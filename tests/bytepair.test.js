import test from 'node:test'
import assert from 'node:assert/strict'
import { check, parseProgram, emit, schema } from 'buddy-lang/agent'
import {
  bytePairCodec,
  trainBytePair,
  chatPlan,
  compileChat,
  compactChat,
  trainChat,
} from 'buddy-lang/chat'
import { askCPU, trainCPU } from '../bin/cpu-chat.js'
import { chatWithDecoder } from '../src/chat.js'

const tiny = [
  'chat "Greetings" width 16 heads 2 layers 1 epochs 100 rate 0.006 seed 17 tokenizer bytepair 64',
  'pair "Hello?" "Hi!"',
  'also "hello"',
  'pair "👋" "🌍"',
].join('\n')
const trained = trainChat(tiny)

test('byte-pair encoding is deterministic and preserves unseen Unicode exactly', () => {
  const corpus = ['testing tester test tested', 'tést, tést', 'bookkeeper book']
  const vocab = trainBytePair(corpus, 64)
  assert.deepEqual(vocab, trainBytePair(corpus.reverse(), 64))
  const { encode, decode } = bytePairCodec(vocab)
  assert(encode('test').length < 4)
  for (const text of [
    '中文  مرحبا नमस्ते こんにちは',
    '👩🏾‍💻🇳🇬',
    'Mi ò mọ̀',
    '\ufeffa\r\n B!\tC',
    '\u0000',
    'hello...  , world!',
    'e\u0301',
    'é',
    '⚡3D',
    'a'.repeat(1024),
    '',
  ])
    assert.equal(decode(encode(text)), text)
  assert.notDeepEqual(encode('é'), encode('e\u0301'))
  assert.deepEqual(bytePairCodec(trainBytePair([], 0)).encode('é'), [195, 169])
  assert.throws(() => decode([0xc3]), /UTF-8/)
  assert.throws(() => encode('\ud800'), /Unicode/)
  assert.throws(() => trainBytePair(['a'.repeat(65537)]), /65536/)
})

test('optional chat grammar, schema, token budgets, and exact round trips', () => {
  const nodes = parseProgram(tiny)
  assert.equal(schema('chat').prefixItems[0].properties.bytepair.maximum, 766)
  assert.deepEqual(parseProgram(emit(nodes)), nodes)
  assert.equal(check(tiny).summary.tokenizer, 'bytepair')
  assert.equal(check(tiny).summary.examples, 3)
  assert.equal(check(tiny.replace('bytepair 64', 'bytepair 767')).diagnostics[0].code, 'E_NUMBER')
  const raw = 'chat "Byte" tokenizer bytepair 0\n'
  assert(check(raw + 'pair "A" "1"\nalso "a"\nalso "!"').ok)
  assert(check(raw + 'pair "A" "1"\nalso "A"').diagnostics[0].code === 'E_DUPLICATE')
  const tooLong = check(raw + 'pair "' + '🌍'.repeat(24) + '" "a"')
  assert.equal(tooLong.diagnostics[0].code, 'E_LIMIT')
  assert.equal(tooLong.diagnostics[0].line, 2)
  const plan = chatPlan(tiny)
  const codec = bytePairCodec(plan.inputs)
  assert.deepEqual(plan.inputs, plan.outputs)
  assert.deepEqual(
    plan.rows.map(({ q, a }) => [codec.decode(q), codec.decode(a)]),
    [
      ['Hello?', 'Hi!'],
      ['hello', 'Hi!'],
      ['👋', '🌍'],
    ],
  )
})

test('training, compact weights, and both offline decoders use every input byte', () => {
  assert.equal(trained.format, 'buddy.chat.bpe.v1')
  for (const model of [trained, compactChat(trained), compactChat(trained, 8)]) {
    for (const engine of ['js', 'wasm']) {
      const ask = compileChat(model, { engine })
      assert.equal(ask('Hello?').text, 'Hi!')
      assert.equal(ask('👋').text, '🌍')
      assert.equal(ask('陌生的名字').coverage, 1)
      assert.equal(ask('').coverage, 0)
      assert.throws(() => ask('😀'.repeat(96)), /94/)
    }
  }
  const input = '¡Hello! 東京 🕊️'
  let seen
  const ask = chatWithDecoder(trained, () => (tokens) => {
    seen = tokens
    return { reply: [0xf0, 0x9f], confidence: 1, complete: true }
  })
  assert.deepEqual(ask(input), { text: '', complete: false, confidence: 0, coverage: 1 })
  assert.equal(bytePairCodec(trained.inputs).decode(seen.map((t) => t - 4)), input)
})
test('reject malformed merge references, artifact family changes and expansion bombs', () => {
  for (const next of ['256:1', '00:00', '-1:1', '9999:0', '0:0:0']) {
    const vocab = trained.inputs.slice()
    vocab[256] = next
    assert.throws(() => compileChat({ ...trained, inputs: vocab, outputs: vocab }), /Invalid/)
  }
  const long = trained.inputs.slice(0, 256)
  let i = 1
  for (let j = 0; j < 7; j++) i = long.push(i + ':' + i) - 1
  assert.throws(() => bytePairCodec(long), /Invalid/)
  assert.throws(() => compileChat({ ...trained, format: 'buddy.chat.v1' }), /Invalid/)
  assert.throws(() => compileChat({ ...trained, outputs: [...trained.outputs].reverse() }), /Invalid/)
})
test(
  'compiled CPU and bundled trainers can exchange byte-pair models',
  { skip: process.env.BUDDY_TEST_CC !== '1' },
  () => {
    assert.equal(askCPU(compactChat(trained), '👋').text, '🌍')
    assert.equal(compileChat(trainCPU(tiny))('Hello?').text, 'Hi!')
  },
)
