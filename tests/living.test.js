import { test } from 'node:test'
import assert from 'node:assert/strict'
import { check, parseProgram, emit, schema } from '../src/agent.js'
import * as T from 'three'
import { props } from '../src/language.js'
import { shell, strands } from '../src/living.js'
import { profilePoint, product, transform, Point } from '../src/spatial.js'
import { readFile } from 'node:fs/promises'
import { build } from 'esbuild'

test('animated procedural objects are Buddy nodes with agent round trips', () => {
  const source = `world "Swim" medium water current 1 0 0 gravity 2
joint "Bell" motion float
shell parent "Bell" profile "0,1|0.5,0.8|1,0" lobes 12 flute 0.13 pulse 0.22 rate 0.7 finish membrane opacity 0.65
strands parent "Bell" count 12 length 3 radius 0.7 thickness 0.02 drag 3
sphere parent "Bell" finish metal roughness 0.16`
  const result = check(source)
  assert.equal(result.ok, true, JSON.stringify(result))
  const nodes = parseProgram(source)
  assert.deepEqual(parseProgram(emit(nodes)), nodes)
  assert.equal(
    schema('world').items.oneOf.find((x) => x.properties.kind.const === 'strands').properties.count.type,
    'integer',
  )
})

test('bad profiles, cyclic links and excessive amounts fail before building geometry', () => {
  for (const [code, line] of [
    ['E_PROFILE', 'shell profile "0,1|0,2"'],
    ['E_PROFILE', 'shell profile "0,1|1,-0.2"'],
    ['E_PROFILE', 'shell profile "0,1|1,NaN"'],
    ['E_PROFILE', 'shell profile "0,0|1,0"'],
    ['E_PARENT', 'joint "Root" parent "Root"'],
    ['E_PARENT', 'box parent "Later"\njoint "Later"'],
    ['E_JOINT', 'joint "Root"\njoint "Root"'],
    ['E_ACTION', 'joint "Root"\nbox parent "Root" action player'],
    ['E_LIMIT', 'strands count 64\n'.repeat(4)],
    ['E_LIMIT', 'shell\n'.repeat(25)],
    ['E_NUMBER', 'strands count 4.5'],
    ['E_NUMBER', 'shell lobes 41'],
    ['E_NUMBER', 'box roughness 2'],
    ['E_ENUM', 'sphere finish imported'],
  ]) {
    const r = check('world "x"\n' + line)
    assert.equal(r.diagnostics[0]?.code, code, line)
  }
})

test('a profile forms a continuous 3D surface that contracts and reopens', () => {
  const rig = shell(props({ kind: 'shell', pulse: 0.3, rate: 0.5, profile: '0,1|0.5,0.8|1,0' }))
  const pos = rig.geometry.positions
  assert.equal(pos[2], 1)
  assert.ok(pos[72] > 0.99)
  assert.ok(pos[146] < -0.99)
  rig.update(1)
  assert.ok(Math.abs(pos[2] - 0.7) < 1e-6)
  rig.update(2)
  assert.equal(pos[2], 1)
  assert.ok(rig.geometry.normals.every(Number.isFinite))
})
test('pinned strands retain length and momentum, even after reversing the current', () => {
  const n = props({ kind: 'strands', count: 1, radius: 0, length: 2 })
  const w = props({ kind: 'world', current: [7, 0, 0] })
  const sim = strands(n),
    chain = sim.chains[0].points
  const anchor = new T.Matrix4().makeTranslation(1, 2, 3).elements
  for (let i = 0; i <= 120; i++) sim.update(i / 60, w, anchor)
  const end = new T.Vector3().copy(chain.at(-1))
  assert.ok(end.x > 1.5)
  w.current = [-7, 0, 0]
  sim.update(121 / 60, w, anchor)
  assert.ok(end.distanceTo(chain.at(-1)) < 0.12)
  for (let i = 122; i <= 240; i++) sim.update(i / 60, w, anchor)
  assert.ok(chain.at(-1).x < 0.7)
  assert.deepEqual(Object.values(chain[0]), [1, 2, 3])
  for (let i = 1; i < chain.length; i++)
    assert.ok(
      Math.abs(new T.Vector3().copy(chain[i]).distanceTo(chain[i - 1]) - 2 / (chain.length - 1)) < 1e-6,
    )
  assert.ok(sim.geometry.normals.every(Number.isFinite))
})

test('pinned chains follow a rotated joint and a tap changes their velocity', () => {
  const n = props({ kind: 'strands', count: 1, radius: 1, length: 2, drag: 0 })
  const world = props({ kind: 'world', gravity: 0 })
  const parent = new T.Matrix4().makeRotationY(Math.PI / 2).setPosition(2, 1, 0).elements
  const sim = strands(n)
  const points = sim.chains[0].points
  sim.update(0, world, parent)
  const root = new T.Vector3(3, 1, 0)
  assert.ok(root.distanceTo(points[0]) < 1e-12)
  const rest = new T.Vector3().copy(points.at(-1))
  sim.update(0.5, world, parent)
  assert.ok(rest.distanceTo(points.at(-1)) < 1e-9)
  sim.impulse(rest.clone().add(new T.Vector3(-0.5, 0, 0)), 6)
  sim.update(0.55, world, parent)
  assert.ok(points.at(-1).x > rest.x + 0.1)
  assert.ok(root.distanceTo(points[0]) < 1e-12)
  sim.update(0, world, parent)
  assert.ok(rest.distanceTo(points.at(-1)) < 1e-9)
})

test('a fixed anchor produces the same result at 24 and 60 fps', () => {
  const n = props({ kind: 'strands', count: 2, flutter: 2, pulse: 0.3 })
  const w = props({ kind: 'world', current: [2, 0, 1] })
  function render(fps) {
    const sim = strands(n)
    for (let i = 0; i <= fps; i++) sim.update(i / fps, w)
    return sim.geometry.positions
  }
  assert.deepEqual(render(24), render(60))
})

test('the direct renderer, parser, geometry and physics bundle without third-party modules', async () => {
  const result = await build({
    entryPoints: ['src/native.js'],
    bundle: true,
    write: false,
    metafile: true,
  })
  for (const path of Object.keys(result.metafile.inputs)) assert.ok(path.startsWith('src/'), path)
  assert.deepEqual(result.metafile.outputs['native.js'].imports, [])
  const source = await readFile('examples/medusa.buddy', 'utf8')
  const nodes = parseProgram(source)
  assert.equal(nodes.filter((n) => n.kind === 'shell').length, 5)
  assert.equal(
    nodes.reduce((sum, n) => sum + (n.count || 0), 0),
    116,
  )
  assert.deepEqual(parseProgram(emit(nodes)), nodes)
})

test('direct and full editor transforms and profile curves agree', () => {
  const a = transform([2, 4, 3], [-13, 52, 77], 1.4)
  const b = transform([0, 2, -2], [15, -12, 4], 0.6)
  const m = product(a, b)
  const basis = (at, angles, scale) =>
    new T.Matrix4().compose(
      new T.Vector3(...at),
      new T.Quaternion().setFromEuler(new T.Euler(...angles.map((x) => (x * Math.PI) / 180), 'YXZ')),
      new T.Vector3().setScalar(scale),
    )
  const expected = basis([2, 4, 3], [-13, 52, 77], 1.4).multiply(basis([0, 2, -2], [15, -12, 4], 0.6))
  m.forEach((v, i) => assert.ok(Math.abs(v - expected.elements[i]) < 1e-12))
  const point = new Point(0.1, 0.3, 1).applyMatrix4(m).toLocal(m, 1 / 0.84 ** 2)
  assert.ok(new T.Vector3(0.1, 0.3, 1).distanceTo(point) < 1e-12)
  const pairs = [
    [0, 1],
    [0.05, 1.4],
    [0.25, 1.1],
    [0.9, 0],
  ]
  const curve = new T.CatmullRomCurve3(pairs.map(([y, x]) => new T.Vector3(x, y, 0)))
  for (let i = 0; i <= 60; i++) {
    const [y, x] = profilePoint(pairs, i / 60)
    assert.ok(curve.getPoint(i / 60).distanceTo(new T.Vector3(x, y, 0)) < 1e-10)
  }
})
