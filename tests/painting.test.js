import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { check, emit, parseProgram, schema } from 'buddy-lang/agent'
import { renderPainting, paintSurface } from 'buddy-lang/painting'
import { render } from 'buddy-lang/trace'
import { paintingPage } from '../bin/painting.js'

const head = 'painting "Ochre" size 9 9 ground #504030 grain 0 seed 1'
const layer = 'layer "Light" strength 1'
const mark = 'dab 4 4 radii 4 2 turn 0 tint 80 16 -16'
const src = [head, layer, mark].join('\n')
const sample = (image, x, y) =>
  Array.from(image.data.slice(4 * (y * image.width + x), 4 * (y * image.width + x + 1)))

test('signed brush, orientation, cubic edge and layer strength', () => {
  const img = renderPainting(src)
  assert.deepEqual(sample(img, 4, 4), [160, 80, 32, 255])
  assert.deepEqual(sample(img, 4, 6), [80, 64, 48, 255])
  assert.deepEqual(sample(img, 6, 4), [114, 71, 41, 255])
  const rotated = renderPainting(src.replace('turn 0', 'turn 90'))
  assert.deepEqual(sample(rotated, 4, 6), sample(img, 6, 4))
  assert.deepEqual(
    sample(renderPainting(src.replace('strength 1', 'strength 0.5')), 4, 4),
    [120, 72, 40, 255],
  )
  assert.deepEqual(sample(renderPainting(src, 27), 13, 13), sample(img, 4, 4))
})

test('painting nodes, stage playback, seed and labels round trip', () => {
  const text =
    '// painting\n' + src.replace('grain 0', 'grain 8') + '\nlayer "Last // light" strength 0.5\n' + mark
  const nodes = parseProgram(text)
  assert.deepEqual(parseProgram(emit(nodes)), nodes)
  assert.equal(schema('painting').maxItems, 100000)
  const panel = paintSurface(nodes)
  panel.advance(3)
  assert.deepEqual(panel.pixels(0), renderPainting(src).data)
  panel.advance()
  const done = panel.pixels()
  assert.deepEqual(done, renderPainting(text).data)
  assert.notDeepEqual(done, renderPainting(text.replace('seed 1', 'seed 2')).data)
  assert.deepEqual(check(text).summary, { title: 'Ochre', width: 9, height: 9, layers: 2, dabs: 2 })
})

test('diagnostics reject unsafe inputs, excessive work, and unknown statements', () => {
  for (const bad of [
    head + '\n' + mark,
    head + '\nimage "file.jpg"',
    src + ' unknown',
    src.replace('4 2', '-1 3'),
    src.replace('turn 0', 'turn NaN'),
    head.replace('9 9', '4096 4096'),
    head.replace('#504030', '#999'),
    src + '\n' + (layer + '\n').repeat(256),
    src + '\n' + (mark.replace('4 2', '4096 4096') + '\n').repeat(4),
  ]) {
    const report = check(bad)
    assert.equal(report.ok, false)
    assert.ok(report.diagnostics[0].line)
  }
  assert.equal(check(head + '\n' + mark).diagnostics[0].code, 'E_LAYER')
  assert.throws(() => render(src, { width: 4097 }), /4096/)
  assert.throws(() => render(src, { samples: 8 }), /only a width/)
  assert.throws(() => emit([...parseProgram(src), { kind: 'dab', at: [0, 0] }]), /Invalid JSON/)
  assert.equal(check('world "ok"\n//' + ' '.repeat(66000)).ok, false)
})

test('CLI renders an asset-free PNG and safely embeds the source in HTML', async () => {
  const cmd = spawnSync(process.execPath, ['bin/buddy.js', 'render', '-', '27'], { input: src })
  assert.equal(cmd.status, 0)
  assert.deepEqual(cmd.stdout, render(src, { width: 27 }))
  assert.equal(cmd.stdout.readUInt32BE(16), 27)
  const untrusted = src.replace('Ochre', '</script><img src=x>') + '\n// %source%'
  const page = await paintingPage(untrusted)
  assert(!page.includes('<img'))
  assert.equal(JSON.parse(page.match(/id="source">([\s\S]+?)<\/script>/)[1]), untrusted)
})

test('full Mona Lisa validates and renders from brush instructions alone', () => {
  const text = readFileSync('examples/paintings/mona-lisa.buddy', 'utf8')
  const checked = check(text)
  assert.deepEqual(checked.summary, {
    title: 'Mona Lisa',
    width: 859,
    height: 1280,
    layers: 27,
    dabs: 67468,
  })
  assert(text.length > 65536)
  const png = render(text)
  assert.equal(png.readUInt32BE(16), 859)
  assert.equal(png.readUInt32BE(20), 1280)
})
