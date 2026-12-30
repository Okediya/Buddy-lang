import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { check, schema, parseProgram, emit } from 'buddy-lang/agent'
import { train, compile, predict } from 'buddy-lang/ml'
import { request } from '../src/protocol.js'

const read = (name) => readFileSync('examples/ml/' + name + '.buddy', 'utf8')
const xor = read('xor')
const cli = (args, input = '') =>
  spawnSync(process.execPath, ['bin/buddy.js', ...args], { input, encoding: 'utf8' })

for (const file of readdirSync('examples', { recursive: true }).filter((f) => f.endsWith('.buddy'))) {
  test('agent roundtrip ' + file, () => {
    const src = readFileSync('examples/' + file, 'utf8')
    const report = check(src)
    assert(report.ok, JSON.stringify(report))
    const nodes = parseProgram(src)
    assert.deepEqual(parseProgram(emit(nodes)), nodes)
    assert.equal(schema(report.kind).prefixItems[0].properties.kind.const, report.kind)
  })
}
test('reject malformed nodes, injection and prototype keys', () => {
  const w = { kind: 'world', label: 'safe' }
  for (const n of [
    { kind: 'box', size: '1\nfox' },
    { kind: 'box', at: [0, 0] },
    { kind: 'box', size: NaN },
    JSON.parse('{"kind":"box","__proto__":{}}'),
    { kind: 'text', label: 'a\nb' },
    { kind: 'box', label: {} },
    { kind: 'button', label: 'click', action: 'constructor' },
    { kind: 'box', size: 1, kind2: 'scene' },
  ]) {
    assert.throws(() => emit([w, n]))
  }
  assert.throws(() => emit([{ kind: 'model', label: 'a', inputs: 2, classes: 2, outputs: 1 }]))
  assert.throws(() =>
    emit([
      { kind: 'app', label: 'a', description: 'demo' },
      { kind: 'statement', line: 'text "a"\ntext "b"' },
    ]),
  )
})
test('actionable multi-line errors have stable locations', () => {
  const { diagnostics: d } = check('world "Hi"\n  box colro #abc\nfox size -1')
  assert.equal(d.length, 2)
  assert.deepEqual([d[0].line, d[0].column, d[0].code], [2, 7, 'E_PROPERTY'])
  assert.match(d[0].hint, /color/)
  assert.deepEqual([d[1].line, d[1].column, d[1].code], [3, 10, 'E_NUMBER'])
  assert.equal(check('world "Hi"\n' + 'bad\n'.repeat(100)).diagnostics.length, 12)
  assert(!check('a'.repeat(65537)).ok)
})
test('held-out data never affects learned weights', () => {
  const src = read('iris')
  const result = train(src)
  assert.deepEqual(result.model, train(src.replace(/^test .*$/gm, '')).model)
  assert.equal(result.metrics.train.rows, 120)
  assert.equal(result.metrics.test.rows, 30)
  assert(result.metrics.test.accuracy > 0.9)
  assert(result.metrics.train.loss < result.metrics.initialLoss)
})
test('train XOR, save weights, reload, predict with independent buffers', () => {
  const a = train(xor)
  assert.deepEqual(train(xor), a)
  assert.deepEqual(
    a.predictions.map((p) => p.class),
    [0, 1, 1, 0],
  )
  const model = JSON.parse(JSON.stringify(a.model))
  const f = compile(model)
  const prediction = f([1, 0])
  model.layers[0].weights.fill(0)
  f([1, 1])
  assert.deepEqual(f([1, 0]), prediction)
  assert.equal(prediction.class, 1)
  assert(Math.abs(prediction.probabilities.reduce((a, b) => a + b) - 1) < 1e-12)
  assert.throws(() => f([1]))
  assert.throws(() => f([1, Infinity]))
  model.layers[0].weights.pop()
  assert.throws(() => compile(model))
  assert.throws(() =>
    compile({
      format: 'buddy.dense.v1',
      inputs: 1,
      layers: [{ units: 1, activation: 'js', weights: [1, 2] }],
    }),
  )
})
test('linear, multi-output, external samples and hidden activations', () => {
  const { model, metrics } = train(read('line'))
  assert(Math.abs(predict(model, [3]).values[0] - 7) < 0.0001)
  assert(metrics.test.loss < 0.0001)
  const result = train(
    'model "Multiple" inputs 1 outputs 2\ndense 5 relu\ndense 4 sigmoid\ntrain rate 0.03',
    {
      samples: [
        { x: [1], y: [1, -1] },
        { x: [2], y: [2, -2] },
      ],
    },
  )
  assert(result.metrics.train.loss < result.metrics.initialLoss)
  assert.equal(predict(result.model, [1]).values.length, 2)
  assert.throws(() => train(xor, { samples: [{ x: [1, 2], y: [1.2] }] }))
})
test('resource caps and shape checks precede training', () => {
  for (const bad of [
    'inputs 0 classes 1',
    'inputs 1 outputs 1 classes 2',
    'inputs 1 outputs NaN',
    'inputs 1 classes 2\nsample 0 -> 2',
    'inputs 1 outputs 2\nsample 0 -> 1',
    'inputs 1 outputs 2\ntrain epochs 10001',
    'inputs 128 outputs 1\ndense 256 relu\ntrain epochs 9000\nsample 1 -> 0',
    'inputs 2 classes 2\ntrain epochs 10000\ndense 1 tanh',
    'inputs 2 classes 2\ndense 3 js',
    'inputs 2 classes 2\ntrain epochs 2 rate 0.1 epochs 2',
  ])
    assert(!check('model "x" ' + bad).ok, bad)
  const large =
    'model "x" inputs 1 outputs 1\ndense 100 tanh\ndense 100 relu\ntrain epochs 9000\nsample 0 -> 1'
  assert.equal(check(large).diagnostics[0].code, 'E_BUDGET')
  assert.throws(() => train('model "model" inputs 1 outputs 1'), /sample/)
  assert(!check('network "x" shape 1 8 8\nconv2d 8 11').ok)
  assert(!check('network "x" tokens 4\nembedding 256 15\ntransformer 4 1').ok)
  assert(!check('network "x" tokens 100\nembedding 65536 1024').ok)
  assert.deepEqual(check(read('digits')).summary.shape, [10])
})
test('CLI train to JSON and infer, errors return nonzero', () => {
  const m = cli(['train', '-'], xor)
  assert.equal(m.status, 0, m.stderr)
  const out = cli(['predict', '-', '[0,1]'], m.stdout)
  assert.equal(JSON.parse(out.stdout).class, 1)
  const bad = cli(['check', '-'], 'world "demo"\njunk')
  assert.equal(bad.status, 1)
  assert.equal(JSON.parse(bad.stdout).diagnostics[0].code, 'E_KIND')
  assert.equal(cli(['emit', '-'], '[').status, 1)
})
test('MCP negotiation and tools are bounded and side effect free', () => {
  const rpc = (id, method, params) => ({ id, method, params, jsonrpc: '2.0' })
  const commands = [
    rpc(1, 'initialize', { protocolVersion: '2025-06-18' }),
    rpc(undefined, 'notifications/initialized'),
    rpc(2, 'tools/list'),
    rpc(3, 'tools/call', { name: 'buddy_train', arguments: { source: xor } }),
  ]
  const p = cli(['mcp'], commands.map((c) => JSON.stringify(c) + '\n').join(''))
  const replies = p.stdout
    .trim()
    .split('\n')
    .map((s) => JSON.parse(s))
  assert.deepEqual(
    replies.map((r) => r.id),
    [1, 2, 3],
  )
  const { name, version } = JSON.parse(readFileSync('package.json', 'utf8'))
  assert.deepEqual(replies[0].result.serverInfo, { name, version })
  assert.equal(cli(['--version']).stdout.trim(), version)
  assert.equal(cli(['--help']).stdout.split('\n')[0], 'Buddy Lang ' + version)
  assert.equal(replies[1].result.tools.length, 5)
  assert.equal(JSON.parse(replies[2].result.content[0].text).metrics.train.accuracy, 1)
  assert(
    request(rpc(4, 'tools/call', { name: 'buddy_emit', arguments: { nodes: [{}] } })).result.isError,
  )
  assert.equal(request(rpc(5, 'unknown')).error.code, -32601)
})

test('Node entry point works without DOM or font loading', async () => {
  const buddy = await import('buddy-lang')
  assert(buddy.check(xor).ok)
  assert.equal(buddy.parseNetwork(read('tokens')).parameters, 44096)
  assert.equal(buddy.predict(buddy.train(xor).model, [0, 1]).class, 1)
})
