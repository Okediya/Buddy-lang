import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { check, emit, parseProgram, schema } from 'buddy-lang/agent'
import { dialoguePlan, compileNano } from 'buddy-lang/nano'
import { trainingInput } from '../bin/train-network.js'
import { everyday } from '../scripts/nano-everyday.mjs'
import { extraProbes, knownPrompts, promptKey } from '../scripts/nano-probes.mjs'

const file = (name) => readFileSync('examples/nano/' + name + '.buddy', 'utf8')
const source = `dialogues "Study" epochs 2 batch 128 bits 4
pair "I have a test" "What subject?"
also "There's an exam"
then "Biology" "Try drawing a cell."
also "It's biology"
then "Thanks!" "You're welcome!"
validate "I have a quiz" "What subject?"
then "Biology" "Try drawing a cell."
`

test('dialogues round-trip and combine alternatives within each conversation only', () => {
  assert.deepEqual(check(source).summary, { title: 'Study', train: 4, valid: 1, turns: 12 })
  assert.deepEqual(parseProgram(emit(parseProgram(source))), parseProgram(source))
  assert.deepEqual(schema('dialogues').prefixItems[0].properties.bits.enum, [4, 6, 8])
  const { train, valid, training } = dialoguePlan(source)
  assert.deepEqual(training, { epochs: 2, batch: 128, bits: 4 })
  assert.deepEqual(train[3], [
    "There's an exam",
    'What subject?',
    "It's biology",
    'Try drawing a cell.',
    'Thanks!',
    "You're welcome!",
  ])
  assert.deepEqual(valid, [['I have a quiz', 'What subject?', 'Biology', 'Try drawing a cell.']])
  const program = file('everyday')
  assert.deepEqual(parseProgram(emit(parseProgram(program))), parseProgram(program))
  const { meta } = trainingInput(file('practice'), dialoguePlan(program))
  assert.equal(meta.train, 252)
  assert.equal(meta.valid, 42)
  assert.equal(meta.parameters, 433216)
})

test('dialogues diagnose ordering, budget, duplicate and validation errors before training', () => {
  const minimal = 'dialogues "test"\npair "hello" "Hi"\nvalidate "hey" "Hi"'
  for (const [s, code, line] of [
    [minimal.replace('pair', 'then'), 'E_KIND', 2],
    [minimal.replace('pair', 'also'), 'E_KIND', 2],
    [minimal.replace('hey', 'HELLO?'), 'E_DATA', 3],
    [minimal.replace('hello', '??!'), 'E_INPUT', 2],
    [minimal.replace('hello', '\\ud800'), 'E_INPUT', 2],
    [minimal + '\nalso "Hey!"', 'E_DATA', 4],
    [minimal + ' extra', 'E_TRAILING', 3],
    [minimal.replace('"test"', '"test" bits 7'), 'E_NUMBER', 1],
    [minimal.replace('"test"', '"test" seed 1 seed 2'), 'E_ARGUMENT', 1],
    [minimal.replace('"test"', '"test" __proto__ 1'), 'E_KIND', 1],
    [minimal + '\n' + 'then "q" "a"\nalso "r"\n'.repeat(15), 'E_LIMIT', 3],
    [
      minimal + '\n' + 'then "q" "' + 'a'.repeat(4096) + '"\n' + 'then "q" "a"\nalso "r"\n'.repeat(10),
      'E_LIMIT',
      3,
    ],
    [minimal + '\n' + 'then "q" "a"\n'.repeat(32), 'E_LIMIT', 35],
  ]) {
    const d = check(s).diagnostics[0]
    assert.equal(d.code, code)
    assert.equal(d.line, line)
  }
  assert.throws(() => dialoguePlan('dialogues "test"\npair "a" "b"'), /validate/)
  assert.throws(() => emit([{ kind: 'dialogues', label: 'test', epochs: 300 }]), /Invalid JSON/)
  assert.equal(dialoguePlan(minimal + '\n' + 'then "q" "a"\nalso "r"\n'.repeat(10)).valid.length, 1024)
})

test('the expanded corpus reproduces the packed input and keeps evaluation sequences separate', () => {
  const data = everyday()
  const { meta } = trainingInput(file('model-a-nano'), data)
  assert.equal(meta.hash, 'fff84be64c812f2ee1d6bfaaad6a57bd599fa23d64cf7431e6edd84437bbb733')
  assert.deepEqual([meta.train, meta.valid, meta.tokens], [6248, 125, 217117])
  const known = knownPrompts(data)
  const { results } = JSON.parse(readFileSync('examples/nano/evaluation.json', 'utf8'))
  const extra = extraProbes()
  assert.equal(extra.length, 50)
  const all = [...results.map((r) => r.history), ...extra.map((r) => r.turns)]
  const keys = all.map((row) => promptKey(row.map(([q]) => q)))
  assert.equal(new Set(keys).size, 90)
  for (const key of keys) assert(!known.has(key), key)
  const text = JSON.stringify(data).toLowerCase()
  for (const { group, turns } of extra) {
    if (group === 'unseen names') assert(!text.includes(turns[0][0].slice(11, -1).toLowerCase()))
    if (group === 'pet names' || group === 'new combinations') {
      const [, first, second] = turns.at(-1)
      assert(!data.train.some((row) => first.test(row.join(' ')) && second.test(row.join(' '))))
    }
  }
})

test(
  'CLI trains directly on Buddy dialogues and produces usable weights',
  { skip: !process.env.BUDDY_TEST_CC },
  () => {
    const model = JSON.parse(
      execFileSync(process.execPath, ['bin/buddy.js', 'train', 'examples/nano/practice.buddy', '-'], {
        input: file('everyday').replace('epochs 30', 'epochs 1'),
        stdio: ['pipe', 'pipe', 'pipe'],
      }),
    )
    assert.deepEqual([model.epochs, model.bits, model.train, model.valid], [1, 4, 252, 42])
    assert.equal(typeof compileNano(model)('hello').text, 'string')
  },
)
