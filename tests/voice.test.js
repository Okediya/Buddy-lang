import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { check, emit, parseProgram, schema, renderVoice, sounds, instruments } from '../src/index.js'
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
    'note flute 200',
    'note guitar 24',
    'note bass 4001',
    'note kick NaN',
    'note snare 160 tone 1.4',
    'note guitar 440 duration 0.01',
    'note hat 3100 at 58 duration 3',
    'note bass 110 pan 0.2 pan 0.6',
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
  assert(check(header + 'note hat 3100 at 0 duration 0.02\n'.repeat(256)).ok)
  assert(!check(header + 'note hat 3100 at 0 duration 0.02\n'.repeat(257)).ok)
  assert(!check(header + 'note guitar 330 at 0 duration 12\n'.repeat(16)).ok)
  assert(!check(header + ('say "' + 'a'.repeat(150) + '"\n').repeat(5)).ok)
})
test('notes are editable through the agent schema and render in stereo without voice assets', async () => {
  const signatures = new Set()
  assert.deepEqual(
    schema('voice').items.oneOf.find((n) => n.properties.kind.const === 'note').properties.instrument
      .enum,
    instruments,
  )
  for (const name of instruments) {
    const src = header + 'note ' + name + ' 220 at 0.1 duration 0.4 tone 0.35 pan -1\n'
    assert.equal(check(src).summary.notes, 1)
    assert.equal(emit(parseProgram(src)), src)
    const bytes = await renderVoice(src)
    assert.deepEqual(await renderVoice(header + 'pause 0.05\n' + src.slice(header.length)), bytes)
    const view = fromBytes(bytes)
    assert.equal(bytes.length, 44 + 12000 * 4)
    let peak = 0
    for (let i = 0; i < 12000; i++) {
      const left = view.getInt16(44 + 4 * i, true)
      if (i < 2400) assert.equal(left, 0)
      assert.equal(view.getInt16(46 + 4 * i, true), 0)
      peak = Math.max(peak, Math.abs(left))
    }
    assert(peak > 100)
    signatures.add(bytes.slice(10000, 10064).join(','))
  }
  assert.equal(signatures.size, instruments.length)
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

test('timed speech controls pitch, respects the cursor and round trips through the agent schema', async () => {
  const source =
    'voice "Question" speaker hugo phone 0.45\n' +
    'say "Hello?" duration 0.8 fromHz 135 toHz 225\n' +
    'sound wind duration 0.1 cutoff 125 at 0 volume 0\npause 0.2\n'
  assert.equal(emit(parseProgram(source)), source)
  const speak = async () =>
    Float32Array.from({ length: 24000 }, (_, i) => 0.6 * Math.sin((i * 2 * Math.PI * 170) / 24000))
  const bytes = await renderVoice(source, { speak })
  assert.equal(bytes.length, 44 + 24000 * 4)
  const samples = new Int16Array(bytes.buffer, 44)
  const pitch = (start) => {
    let count = 0
    for (let i = start; i < start + 2400; i++) if (samples[i * 2] <= 0 && samples[i * 2 + 2] > 0) count++
    return count * 10
  }
  assert(Math.abs(pitch(2400) - 135) < 25)
  assert(Math.abs(pitch(16320) - 225) < 25)
  assert(samples.slice(2 * 19200).every((x) => x === 0))
  for (const tail of [
    'duration 1 fromHz 165',
    'duration 0.1',
    'fromHz 130 toHz 220',
    'duration 1 fromHz 10 toHz 120',
    'duration 1 pitch 2',
    'duration 2 at 59',
  ])
    assert(!check(header + 'say "Hi" ' + tail).ok)
  assert(!check(header + 'sound wind cutoff 20').ok)
  assert(!check('voice "Test" phone 2\nsound wind').ok)
  const tiny = await renderVoice(header + 'say "Hi" duration 0.2', {
    speak: async () => Float32Array.of(0),
  })
  assert(new Int16Array(tiny.buffer, 44).every((x) => x === 0))
})
