import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { check, parseProgram, emit, schema } from '../src/agent.js'
import { props } from '../src/language.js'
import { patches, layout, patch } from '../src/patch.js'
import { NativeStage } from '../src/native.js'
import { frames } from '../src/timeline.js'

test('ROVE GT can be checked, emitted and meshed without assets', async () => {
  const src = await readFile('examples/rove-gt.buddy', 'utf8')
  const nodes = parseProgram(src)
  assert.deepEqual(parseProgram(emit(nodes)), nodes)
  assert.equal(nodes[0].medium, 'gallery')
  let vertices = 0,
    triangles = 0
  for (const obj of nodes.slice(1)) {
    if (obj.kind === 'joint') continue
    assert.ok(patches.includes(obj.kind))
    const n = props(obj)
    const { count } = layout(n)
    const { geometry: g } = patch(n)
    assert.equal(g.positions.length, 3 * count)
    assert.ok(g.indices.every((i) => i < count))
    assert.ok(g.positions.every(Number.isFinite))
    assert.ok(g.normals.every(Number.isFinite))
    vertices += count
    triangles += g.indices.length / 3
  }
  assert.ok(vertices > 100000)
  assert.ok(triangles > 150000)
  assert.equal(
    schema('world').items.oneOf.find((v) => v.properties.kind.const === 'loft').properties.steps.type,
    'integer',
  )
  console.log('ROVE GT', vertices, 'vertices', triangles, 'triangles')
})
test('lofts preserve control stations and mirrored winding', () => {
  const n = props({ kind: 'loft', mirror: true, points: '0,0,1 2,0,1|0,1,2 3,1,2', steps: 1 })
  const { positions: p, indices } = patch(n).geometry
  assert.deepEqual(Array.from(p.slice(9, 12)), [3, 1, 2])
  assert.deepEqual(Array.from(p.slice(21, 24)), [-3, 1, 2])
  assert.deepEqual(Array.from(indices.slice(6, 9)), [4, 6, 5])
})
test('rotational and linear arrays place separate copies around local X', () => {
  const n = props({
    kind: 'lathe',
    points: '1,2 3,2',
    sides: 4,
    copies: 4,
    radial: true,
    step: [1, 0, 0],
  })
  const p = patch(n).geometry.positions
  assert.equal(p[30], 2)
  assert.ok(Math.abs(p[31]) < 1e-6)
  assert.equal(p[32], 2)
  assert.deepEqual(Array.from(p.slice(0, 3)), [1, 2, 0])
})
test('bad dimensions, unsafe sizes and invalid profiles fail before rendering', () => {
  for (const [line, code] of [
    ['loft points "0,1,2 0,2,4|0,1,2"', 'E_POINTS'],
    ['lathe points "0,1 2,-2"', 'E_POINTS'],
    ['tube points "0,0,0 1,,1"', 'E_POINTS'],
    ['tube points "1,1,1 2,Infinity,2"', 'E_POINTS'],
    ['loft steps 1.5', 'E_NUMBER'],
    ['loft mirror on copies 144 steps 16', 'E_LIMIT'],
    ['tube copies 145', 'E_NUMBER'],
    ['tube copies 140 sides 32 steps 10 mirror on', 'E_LIMIT'],
    ['loft copies 100 steps 16 mirror on\n'.repeat(14), 'E_LIMIT'],
  ]) {
    const r = check('world "P"\n' + line)
    assert.equal(r.diagnostics[0]?.code, code, line)
  }
})
test('both axles roll about their own centers while calipers stay fixed', async () => {
  const [w, ...objects] = parseProgram(await readFile('examples/rove-gt.buddy', 'utf8'))
  const stage = Object.create(NativeStage.prototype)
  const joints = new Map()
  stage.time = 0
  stage.angle = w.angle
  stage.world = props(w)
  stage.items = objects.map((o) => {
    const item = { n: props(o), parent: joints.get(o.parent), keys: o.track ? frames(o.track) : null }
    if (o.kind === 'joint') joints.set(o.label, item)
    return item
  })
  stage.tick(0)
  const initial = stage.items.map((o) => o.matrix)
  stage.tick(0.5)
  const axles = new Set()
  stage.items.forEach(({ n, matrix }, i) => {
    if (n.parent) {
      axles.add(n.parent)
      assert.notDeepEqual(initial[i], matrix)
      assert.deepEqual(initial[i].slice(12), matrix.slice(12))
    } else if (n.kind !== 'joint') assert.deepEqual(initial[i], matrix)
  })
  assert.equal(axles.size, 2)
})
