import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync as read } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { check, parseProgram, emit, schema } from 'buddy-lang/agent'
import { trainLanguage, compileLanguage } from 'buddy-lang/pretrain'
import { englishReader, makeVectors } from '../model-a/english.js'
import { development, fresh } from './english-prompts.mjs'

const program =
  'pretrain "Tiny" objective next vocabulary 32 width 16 window 2 epochs 5 rate 0.06 seed 1'
const masked = program.replace('next', 'masked')
const train = 'red birds fly\nblue fish swim\nblue birds fly\nred fish swim\n'.repeat(70)
const next = trainLanguage(program, train)
const fill = trainLanguage(masked, train)

test('Buddy pretraining supports a checked and reversible one-line plan', () => {
  assert.deepEqual(parseProgram(emit(parseProgram(program))), parseProgram(program))
  assert.equal(schema('pretrain').maxItems, 1)
  for (const name of ['english', 'masked']) {
    const report = check(read('examples/pretrain/' + name + '.buddy', 'utf8'))
    assert(report.ok)
    assert.equal(report.summary.maxParameters, 2113471)
  }
  for (const bad of [
    program + '\n' + program,
    program + ' extra',
    program.replace('next', 'unknown'),
    program.replace('32', '99000'),
    program.replace('rate 0.06', 'rate -1'),
  ])
    assert(!check(bad).ok)
  assert.throws(() => trainLanguage(program, 'one\ntwo'), /two words/)
  assert.throws(() => trainLanguage(program, 'x'.repeat(65537)), /long documents/)
})

test('train from plain text, score unseen lines and preserve learned weights during evaluation', () => {
  assert.deepEqual(trainLanguage(program, train), next)
  for (const model of [next, fill]) {
    assert(model.history.at(-1) < model.history[0])
    const lm = compileLanguage(model)
    const before = JSON.stringify(model)
    const report = lm.score('birds fly\nfish swim\nnew birds fly')
    assert.equal(report.unknown, 1)
    assert.equal(report.targets, model === next ? 4 : 7)
    assert(report.perplexity < report.unigramPerplexity)
    assert(!model.vocabulary.includes('new'))
    assert.equal(JSON.stringify(model), before)
    assert.equal(lm.embeddings.length, model.config.width * model.vocabulary.length)
    const dist = lm.predict(model === next ? 'red birds' : 'red [MASK] fly', 32)
    assert(Math.abs(dist.reduce((s, r) => s + r.probability, 0) - 1) < 1e-8)
  }
  assert.equal(compileLanguage(next).predict('blue fish')[0].word, 'swim')
  assert.equal(compileLanguage(fill).predict('red [MASK] fly')[0].word, 'birds')
  assert.equal(compileLanguage(fill).predict('red [MASK] swim')[0].word, 'fish')
  assert.throws(() => compileLanguage(fill).predict('red'), /MASK/)
  assert.throws(() => compileLanguage(next).predict('red [MASK]'), /prefix/)
  assert.throws(() => compileLanguage(next).score(''), /containing words/)
})

test('a rare-word bucket bounds the vocabulary and damaged checkpoints are rejected', () => {
  const tiny = trainLanguage(program.replace('32', '4'), train)
  assert.equal(tiny.vocabulary.length, 4)
  assert.equal(tiny.counts[0], 420)
  for (const patch of [
    { bits: 6 },
    { format: 'unknown' },
    { parameters: 0 },
    { counts: [] },
    { weights: 'bad' },
    { vocabulary: next.vocabulary.map(() => '<unk>') },
    { config: { ...next.config, width: 129 } },
  ])
    assert.throws(() => compileLanguage({ ...next, ...patch }), /Invalid/)
})

test('CLI pretraining, completion and held-out scoring exchange plain JSON', () => {
  const run = (args, input) =>
    JSON.parse(
      execFileSync(process.execPath, ['bin/buddy.js', ...args], {
        input,
        stdio: ['pipe', 'pipe', 'pipe'],
        maxBuffer: 8000000,
      }),
    )
  const model = run(['train', 'examples/pretrain/english.buddy', '-'], train)
  assert.equal(run(['complete', '-', 'blue birds'], JSON.stringify(model))[0].word, 'fly')
  const result = run(['score', '-', 'examples/pretrain/english.buddy'], JSON.stringify(model))
  assert(result.unknown > 0 && result.loss > 0)
})

test('the optional dictionary keeps its license and uses learned vectors to rank definitions', (t) => {
  const pack = JSON.parse(gunzipSync(read('model-a/english-v1.bin')))
  assert.equal(pack.notice, read('model-a/wordnet-license.txt', 'utf8'))
  assert.equal(pack.vocabulary.length, 16384)
  assert.equal(Object.keys(pack.entries).length, 76883)
  assert.equal(pack.objective, 'masked')
  for (const name of ['next', 'masked']) {
    const artifact = JSON.parse(read('model-a/pretrained/' + name + '.json'))
    const language = compileLanguage(artifact)
    const report = JSON.parse(
      read('examples/pretrain/' + (name === 'next' ? 'english' : name) + '-report.json'),
    )
    assert.deepEqual(artifact.config, report.config)
    assert.deepEqual(artifact.history, report.history)
    assert.equal(artifact.notice, pack.notice)
    assert.equal(artifact.words, report.words)
    assert.equal(artifact.parameters, report.parameters)
    assert.deepEqual(artifact.vocabulary, pack.vocabulary)
    assert(report.test.perplexity < report.test.unigramPerplexity)
    if (name === 'masked') assert(makeVectors(artifact, language.embeddings).vectors === pack.vectors)
  }
  const reader = englishReader(pack)
  assert.equal(reader.lookup('constructorXYZ', ''), '')
  assert.equal(reader.lookup('__proto__', ''), '')
  assert.match(reader.lookup('glaciers', ''), /ice/)
  assert.throws(() => englishReader({ ...pack, width: 0 }), /Invalid/)
  for (const samples of [development, fresh]) {
    let baseline = 0,
      ranked = 0
    for (const [word, text, i] of samples) {
      const expected = pack.entries[word][i][1]
      if (reader.rank(word, text, false)[0].gloss === expected) baseline++
      if (reader.rank(word, text)[0].gloss === expected) ranked++
    }
    t.diagnostic(
      JSON.stringify({
        set: samples === development ? 'dev' : 'fresh',
        baseline,
        ranked,
        total: samples.length,
      }),
    )
    assert(ranked > baseline)
  }
})
