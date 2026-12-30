import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { check, emit, parseProgram, schema, renderVoice, sounds } from '../src/index.js'
import { request } from '../src/protocol.js'

const header = 'voice "Test" speaker bruno\n'
const fromBytes = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
test('voice examples round-trip, including through MCP', () => {
  for (const file of readdirSync('examples/voice')) {
    const source = readFileSync('examples/voice/' + file, 'utf8')
    const result = check(source)
    assert(result.ok, JSON.stringify(result))
    assert.equal(result.kind, 'voice')
    assert.equal(emit(parseProgram(source)), source)
  }
  const tools = request({ id: 1, jsonrpc: '2.0', method: 'tools/list' }).result.tools
  assert(tools.find((t) => t.name === 'buddy_schema').inputSchema.properties.kind.enum.includes('voice'))
  const spec = schema('voice')
  assert.equal(spec.prefixItems[0].properties.kind.const, 'voice')
  assert.equal(spec.items.oneOf[0].properties.speaker.enum.length, 8)
  assert.throws(() =>
    emit([
      { kind: 'voice', label: 'a' },
      { kind: 'sound', sound: 'rain', url: 'external' },
    ]),
  )
})
test('voice checks reject unsafe or oversized timelines with a source location', () => {
  for (const line of [
    'say "Hello" speaker fake',
    'say ""',
    'say "Hi" pitch 13',
    'say "Hi" rate 0',
    'say "Hi" pitch NaN',
    'say "Hi" pan -2',
    'say "Hi" volume 0.1 volume 0.2',
    'sound rain at 50 duration 12',
    'sound unknown',
    'pause -3',
    'sound bird file "x"',
    'voice "Second"',
    'say "' + 'x'.repeat(161) + '"',
  ]) {
    const report = check(header + line)
    assert(!report.ok, line)
    assert.equal(report.diagnostics[0].line, 2)
  }
  assert(!check(header).ok)
  assert(!check(header + 'pause 0.3').ok)
  assert(!check(header + 'sound rain\n'.repeat(49)).ok)
  assert(!check(header + ('say "' + 'a'.repeat(150) + '"\n').repeat(5)).ok)
})
test('sound synthesis is repeatable, finite, audible and requires no speech engine', async () => {
  const signatures = new Set()
  for (const name of sounds) {
    const src = header + 'sound ' + name + ' duration 1\n'
    const a = await renderVoice(src)
    assert.deepEqual(a, await renderVoice(src))
    assert.equal(a.length, 96044)
    const samples = new Int16Array(a.buffer, 44)
    assert(
      samples.some((x) => Math.abs(x) > 700),
      name,
    )
    signatures.add(Buffer.from(a.slice(16000, 16256)).toString('base64'))
  }
  assert.equal(signatures.size, sounds.length)
})
test('an explicit start overlays without moving the cursor. Pauses, panning and voice overrides are respected', async () => {
  const calls = []
  const speak = async (...args) => {
    calls.push(args)
    return new Float32Array(2400).fill(0.5)
  }
  const bytes = await renderVoice(
    header + 'say "A" pan -1\npause 0.1\nsay "C" at 0.25 speaker leo rate 1.1 pan 1\nsay "B" pan -1',
    { speak },
  )
  assert.deepEqual(calls, [
    ['A', 'bruno', 1],
    ['C', 'leo', 1.1],
    ['B', 'bruno', 1],
  ])
  const view = fromBytes(bytes)
  assert.equal(view.getUint32(24, true), 24000)
  assert.equal(view.getUint16(22, true), 2)
  assert.equal(view.getUint32(40, true), 8400 * 4)
  const pixel = (i, c) => view.getInt16(44 + i * 4 + c * 2, true)
  assert(pixel(200, 0) > 0)
  assert.equal(pixel(200, 1), 0)
  assert.equal(pixel(3000, 0), 0)
  assert(pixel(6300, 0) > 0 && pixel(6300, 1) > 0)
  await assert.rejects(renderVoice(header + 'say "test"'), /speech engine/)
  await assert.rejects(
    renderVoice(header + 'say "test"', { speak: async () => Float32Array.of(NaN) }),
    /Invalid speech/,
  )
  await assert.rejects(renderVoice(header + 'pause 60\nsay "Too long"', { speak }), /60 seconds/)
})
test('voice CLI can render a sound-only program with no model assets', () => {
  const result = spawnSync(process.execPath, ['bin/buddy.js', 'voice', '-'], {
    input: header + 'sound bird duration 0.5',
    env: { ...process.env, BUDDY_VOICE_ASSETS: 'missing' },
  })
  assert.equal(result.status, 0)
  assert.equal(result.stdout.length, 48044)
  assert.equal(result.stdout.toString('ascii', 0, 4), 'RIFF')
  assert.equal(result.stdout.toString('ascii', 8, 12), 'WAVE')
})
