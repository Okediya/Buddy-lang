import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { check, parseProgram, emit, schema } from '../src/agent.js'
import { props } from '../src/language.js'
import { liquid, frequencies } from '../src/liquid.js'
import { transform, Point } from '../src/spatial.js'
import { scene } from '../src/trace/scene.js'

const water = (overrides) => props({ kind: 'liquid', ...overrides })
const world = props({ kind: 'world' })
const close = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) <= tolerance, a + ' vs ' + b)

// Integrate signed tetrahedra, independently of the solver's height correction.
function volume({ positions: p, indices, normals }, verifyEdges = false) {
  let v = 0
  const edges = new Map()
  function edge(i, j) {
    const a = p.slice(i, i + 3).join(','),
      b = p.slice(j, j + 3).join(',')
    const key = a < b ? a + '/' + b : b + '/' + a
    edges.set(key, (edges.get(key) ?? 0) + (a < b ? 1 : -1))
  }
  for (let k = 0; k < indices.length; k += 3) {
    const a = indices[k] * 3,
      b = indices[k + 1] * 3,
      c = indices[k + 2] * 3
    v +=
      p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) +
      p[a + 1] * (p[b + 2] * p[c] - p[b] * p[c + 2]) +
      p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c])
    if (verifyEdges) {
      edge(a, b)
      edge(b, c)
      edge(c, a)
    }
  }
  if (verifyEdges) {
    assert.ok(
      [...edges.values()].every((x) => x === 0),
      'all seams must close',
    )
    for (let k = 0; k < normals.length; k += 3)
      close(Math.hypot(normals[k], normals[k + 1], normals[k + 2]), 1)
  }
  return v / 6
}

test('liquid schema matches the checked numeric ranges and work limits', () => {
  const spec = schema('world').items.oneOf.find((n) => n.properties.kind.const === 'liquid')
  assert.equal(spec.properties.radius.minimum, 0.01)
  assert.equal(spec.properties.sides.minimum, 12)
  for (const row of [
    'radius 0',
    'sides 8',
    'sides 12.1',
    'height 0',
    'slosh 0.41',
    'damping -1',
    'ripple 0.21',
    'meniscus 0.11',
    'heading 400',
  ])
    assert.equal(check('world "Tank"\nliquid ' + row).diagnostics[0].code, 'E_NUMBER', row)
  assert.equal(check('world "Tank"\n' + 'liquid\n'.repeat(13)).diagnostics[0].code, 'E_LIMIT')
  for (const f of ['slosh', 'ripple']) {
    const nodes = parseProgram(readFileSync('examples/' + f + '.buddy', 'utf8'))
    assert.deepEqual(parseProgram(emit(nodes)), nodes)
  }
})
test('closed moving mesh keeps its signed volume, including the contact line', () => {
  for (const sides of [13, 96, 192]) {
    const n = water({
      sides,
      radius: 1.4,
      height: 0.35,
      slosh: 0.4,
      ripple: 0.2,
      meniscus: 0.1,
      heading: 71,
    })
    const rig = liquid(n)
    const expected = (n.height * n.radius ** 2 * sides * Math.sin((2 * Math.PI) / sides)) / 2
    for (const t of [0, 0.05, 0.2, 0.76, 1.25, 5, 300]) {
      rig.update(t, world)
      close(volume(rig.geometry, t === 0.05), expected)
      assert.ok(rig.geometry.positions.every(Number.isFinite))
      for (let j = 1; j < rig.geometry.positions.length; j += 3)
        assert.ok(rig.geometry.positions[j] >= 0)
    }
  }
})
test('wave period follows finite depth, gravity and world scale', () => {
  const n = water({ radius: 1, height: 1, slosh: 0.25, ripple: 0, damping: 0, meniscus: 0 })
  const w = frequencies(n, 9.81)[0]
  close(w, Math.sqrt(9.81 * 1.84118378 * Math.tanh(1.84118378)))
  close(frequencies(n, 4 * 9.81)[0], 2 * w)
  close(frequencies(n, 9.81, 4)[0], w / 2)
  assert.ok(frequencies({ ...n, height: 0.1 }, 9.81)[0] < w)
  const rig = liquid(n)
  const p = rig.geometry.positions
  const east = p.findIndex((v, i) => i % 3 === 0 && v === 1) + 1
  close(p[east], 1.25)
  rig.update(Math.PI / w, world)
  close(p[east], 0.75)
  rig.update(Math.PI / w, { ...world, gravity: 0 })
  close(p[east], 1.25)
  rig.update((2 * Math.PI) / w, world, transform([0, 0, 0], [0, 0, 0], 4))
  close(p[east], 0.75)
})
test('frame-independent sampling, damped settling, tap response and reset', () => {
  const n = water(),
    a = liquid(n),
    b = liquid(n)
  for (let i = 0; i <= 60; i++) a.update(i / 60, world)
  b.update(1, world)
  assert.deepEqual(a.geometry.positions, b.geometry.positions)
  a.update(100, world)
  const rest = liquid(water({ slosh: 0, ripple: 0 }))
  assert.deepEqual(a.geometry.positions, rest.geometry.positions)
  const m = transform([6, 0, 2], [0, 90, 0], 2)
  a.update(100, world, m)
  const v = volume(a.geometry)
  a.impulse(new Point(0, 0, 0), 8)
  a.update(100.2, world, m)
  close(volume(a.geometry), v)
  assert.deepEqual(a.geometry.positions, rest.geometry.positions)
  for (let i = 0; i < 32; i++) a.impulse(new Point(6, 0, 3), 15)
  a.update(100.4, world, m)
  close(volume(a.geometry), v)
  assert.notDeepEqual(a.geometry.positions, rest.geometry.positions)
  a.update(100.4, world, m, true)
  assert.deepEqual(a.geometry.positions, rest.geometry.positions)
})
test('sample time reaches offline liquid geometry without moving a static vessel', () => {
  const source = readFileSync('examples/slosh.buddy', 'utf8')
  assert.ok(!scene(source).input.equals(scene(source, { time: 0.5 }).input))
  const still = source.replace('slosh 0.31 ripple 0.123', 'slosh 0 ripple 0')
  assert.ok(scene(still).input.equals(scene(still, { time: 0.5 }).input))
})
