import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { check, emit, parseProgram, schema } from '../src/agent.js'
import { scene } from '../src/trace/scene.js'
import { render } from 'buddy-lang/trace'

const water = readFileSync('examples/water.buddy', 'utf8')
test('offline scene properties check, round trip and have bounded schemas', () => {
  const nodes = parseProgram(water)
  assert.deepEqual(parseProgram(emit(nodes)), nodes)
  const fields = (type) =>
    schema('world').items.oneOf.find(({ properties }) => properties.kind.const === type).properties
  assert.equal(fields('sphere').ior.minimum, 1)
  assert.equal(fields('lathe').ior.maximum, 3)
  assert.equal(schema('world').prefixItems[0].properties.sunDirection.maxItems, 3)
  assert.equal(schema('world').prefixItems[0].properties.denoise.type, 'boolean')
  for (const suffix of [
    'sunDirection 0 0 0',
    'sunRadius 100',
    'caustics yes',
    'aperture -1',
    '\nsphere ior 0.9',
    '\nlathe grain 2',
    '\nbox ior NaN',
  ]) {
    assert.equal(check('world "Stage" ' + suffix).ok, false, suffix)
  }
})

test('offline backend checks work budgets and unsupported geometry before compilation', () => {
  const src = 'world "Set" aspect 0.5'
  for (const options of [
    { width: 2049 },
    { samples: 1.5 },
    { time: Infinity },
    { width: 2048, samples: 512 },
    { width: NaN },
  ])
    assert.throws(
      () => render(src, options),
      (e) => e.diagnostic?.code === 'E_RENDER_LIMIT',
    )
  assert.throws(
    () => render(src + '\n// Unsupported geometry\n  tree'),
    (e) =>
      e.diagnostic?.code === 'E_RENDER_KIND' && e.diagnostic.line === 3 && e.diagnostic.column === 3,
  )
  assert.deepEqual(scene(src + '\njoint "X" hidden on\ntree parent "X"'), scene(src))
  const cli = spawnSync(process.execPath, ['bin/buddy.js', 'render', '-', '128', '0'], { input: water })
  assert.equal(cli.status, 1)
  assert.equal(cli.stdout.byteLength, 0)
  assert.equal(JSON.parse(cli.stderr).diagnostics[0].code, 'E_RENDER_LIMIT')
})

test('geometry, light and camera changes reach the renderer at a given time', () => {
  const source =
    'world "Shot" aspect 1.5\njoint "Base" track "0,0,0,0,0,0,0,1|1,1,0,0,0,0,0,1"\nsphere parent "Base"'
  const still = scene(source)
  assert.equal(still.width, 720)
  assert.equal(still.height, 480)
  assert.deepEqual(still, scene('world "Shot" aspect 1.5\nsphere'))
  assert.deepEqual(scene(source, { time: 1 }), scene('world "Shot" aspect 1.5\nsphere at 1 0 0'))
  assert.notDeepEqual(
    scene(source.replace('aspect', 'orbit 24 aspect'), { time: 1 }),
    scene(source, { time: 1 }),
  )
  assert.notDeepEqual(scene(source.replace('aspect', 'sunDirection 1 1 1 aspect')), still)
})
