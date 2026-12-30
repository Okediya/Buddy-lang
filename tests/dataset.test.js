import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { check, emit, parseProgram, schema } from 'buddy-lang/agent'
import { props } from 'buddy-lang/language'
import { compilePlan, writeDataset } from 'buddy-lang/dataset'
import { dropState } from '../src/drop.js'
import { scene } from '../src/trace/scene.js'
import { renderVoice } from 'buddy-lang/voice-audio'

const source = 'world "Drop" gravity 10\nsphere "Test" size 2 at 0 6 0 drop on restitution 0.5'
const parse = (path) => JSON.parse(readFileSync(path, 'utf8'))
const temporary = (t) => {
  const root = mkdtempSync(join(tmpdir(), 'buddy-dataset-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  return join(root, 'out')
}

test('drop schema, diagnostics, analytical collisions and shared scene poses', () => {
  const ast = parseProgram(source)
  const n = props(ast[1])
  assert.deepEqual(parseProgram(emit(ast)), ast)
  const fields = schema('world').items.oneOf.find((s) => s.properties.kind.const === 'sphere').properties
  assert.equal(fields.drop.type, 'boolean')
  assert.equal(fields.restitution.maximum, 0.95)
  for (const invalid of [
    source.replace('10', '0'),
    source.replace('6', '0'),
    source + ' action player',
    source + ' motion spin',
    source.replace('sphere', 'joint "Root"\nsphere') + ' parent "Root"',
    source.replace('0.5', '1'),
    source.replace('sphere', 'box'),
    source + ' track "0,0,0,0,0,0,0,1 1,0,0,0,0,0,0,1"',
  ])
    assert.equal(check(invalid).ok, false, invalid)
  assert.deepEqual(dropState(n, 10, 0.5), { height: 4.75, velocityY: -5 })
  assert.deepEqual(dropState(n, 10, 1), { height: 1, velocityY: 5 })
  const hits = []
  assert.deepEqual(dropState(n, 10, 2), { height: 1, velocityY: 2.5 })
  assert.deepEqual(
    dropState(n, 10, 500, (x) => hits.push(x)),
    { height: 1, velocityY: 0 },
  )
  assert.deepEqual(hits.slice(0, 2), [
    { at: 1, speed: 10 },
    { at: 2, speed: 5 },
  ])
  assert.deepEqual(dropState({ ...n, restitution: 0 }, 10, 1), { height: 1, velocityY: 0 })
  assert.equal(scene(source, { time: 1.5 }, true).objects[0].matrix[13], 2.25)
})

test('each edit starts from original source, is range checked and keeps a record', () => {
  const { records } = compilePlan(source, {
    items: [
      { id: 'a', changes: [{ node: 0, field: 'gravity', value: 5 }] },
      { id: 'b', split: 'test', changes: [{ node: 1, field: 'color', value: '#abcdef' }] },
    ],
  })
  assert.equal(records[0].world.gravity, 5)
  assert.equal(records[1].world.gravity, 10)
  assert.deepEqual(records[1].edits, [{ node: 1, field: 'color', before: '#ff875e', after: '#abcdef' }])
  assert.equal(records[1].ast[1].color, '#abcdef')
  const item = { id: 'x' }
  const edit = (field, value) => ({ node: 0, field, value })
  for (const plan of [
    null,
    { extra: true },
    { items: [] },
    { items: [item, item] },
    { items: [{ id: '../x' }] },
    { items: [item, { id: 'same', split: 'test', changes: [edit('gravity', 10)] }] },
    { fps: 0 },
    { width: 4096, frames: 32, samples: 512 },
    { video: 'yes' },
    { items: [{ id: 'foo', split: 'sample' }] },
    ...[
      [edit('__proto__', 1)],
      [edit('kind', 'world')],
      [edit('gravity', 41)],
      [edit('gravity', '1')],
      [edit('gravity', 4), edit('gravity', 2)],
    ].map((changes) => ({ items: [{ id: 'x', changes }] })),
  ])
    assert.throws(() => compilePlan(source, plan), { name: 'BuddyError' })
  assert.throws(() => compilePlan('voice "v"\nsound rain', { width: 512 }))
  assert.throws(() => compilePlan('world "w"', { impacts: true }))
})

test('contacts, frame window and procedural sound agree to one audio sample', async () => {
  const {
    records: [{ contacts, audioCode }],
  } = compilePlan(source, { fps: 12, frames: 24, impacts: true })
  assert.deepEqual(contacts, [{ id: 1, at: 1, speed: 10 }])
  const wav = Buffer.from(await renderVoice(audioCode))
  assert.equal(wav.byteLength, 44 + 2 * 24000 * 4)
  assert.ok(wav.subarray(44, 44 + 24000 * 4).every((v) => v === 0))
  assert.ok(wav.subarray(44 + 24000 * 4).some((v) => v !== 0))
})

test('voice and painting exports are self-contained, hashed, and refuse to overwrite', async (t) => {
  for (const [src, kind, field] of [
    ['voice "Room"\nsound rain duration 0.2', 'voice', 'wav'],
    [readFileSync('examples/paintings/light.buddy', 'utf8'), 'painting', 'png'],
  ]) {
    const dest = temporary(t)
    const result = await writeDataset(src, dest)
    assert.equal(result.kind, kind)
    const record = parse(join(dest, 'records.jsonl'))
    const manifest = parse(join(dest, 'manifest.json'))
    assert.equal(manifest.synthetic, true)
    assert.equal(readFileSync(join(dest, 'original.buddy'), 'utf8'), src)
    assert.ok(manifest.sha256[record[field]])
    for (const [file, hash] of Object.entries(manifest.sha256))
      assert.equal(
        createHash('sha256')
          .update(readFileSync(join(dest, file)))
          .digest('hex'),
        hash,
      )
    await assert.rejects(writeDataset(src, dest), { code: 'EEXIST' })
    assert.ok(existsSync(join(dest, 'manifest.json')))
  }
})

test('failed speech synthesis leaves no partial dataset', async (t) => {
  const dest = temporary(t)
  await assert.rejects(writeDataset('voice "Room"\nsay "Hello"', dest), /speech engine/)
  assert.equal(existsSync(dest), false)
})
