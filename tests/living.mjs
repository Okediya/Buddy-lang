import { chromium } from 'playwright-core'
import { readFile, mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { parse } from '../src/language.js'

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1160, height: 760 } })
  page.setDefaultTimeout(60000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.context().setOffline(true)
  await mkdir('test-output', { recursive: true })
  const shot = async (name) => page.screenshot({ path: 'test-output/' + name + '.png' })
  const click = (id) => page.locator('#' + id).click()
  await page.setContent(await readFile('offline/Medusa.html', 'utf8'))
  await page.waitForFunction(() => document.querySelector('#message').textContent.includes('Running'))
  await click('play')
  await shot('medusa')
  const pixels = () => page.evaluate(() => document.querySelector('canvas').toDataURL('image/jpeg', 0.5))
  const surface = await pixels()
  await click('mesh')
  await page.waitForFunction(() => document.querySelector('#mesh').ariaPressed === 'true')
  await shot('wire')
  assert.ok((await pixels()) !== surface, 'wireframe changes the rendered pixels')
  await click('mesh')
  await page.mouse.move(535, 380)
  await page.mouse.down()
  await page.mouse.move(660, 475, { steps: 3 })
  await page.mouse.up()
  assert.equal(await page.getAttribute('#orbit', 'aria-pressed'), 'false')
  assert.ok((await pixels()) !== surface, 'manual camera movement while paused')
  await click('orbit')
  await page.locator('#flow').fill('-4')
  assert.equal(await page.textContent('#amount'), '-4.0')
  await click('play')
  await page.mouse.click(620, 440)
  await click('sourceButton')
  const code = page.locator('#code')
  const original = await code.inputValue()
  await click('play')
  const before = await pixels()
  await code.fill('world "Error"\nshell parent "missing"')
  await click('run')
  assert.match(await page.textContent('#message'), /Line 2/)
  assert.ok((await pixels()) === before, 'failed edits keep the last image intact')
  await code.fill('world "Solid" grid off shadows off\nbox')
  await click('run')
  assert.match(await page.textContent('#message'), /full Buddy editor/)
  assert.ok((await pixels()) === before)
  await code.fill(
    'world "Spark" grid off shadows off medium space view ortho\nshell finish metal motion spin',
  )
  await click('run')
  assert.match(await page.textContent('#message'), /Running 1/)
  assert.ok((await pixels()) !== before)
  await code.fill(original.replace('count 40', 'count 16').replace('color #51a5ff', 'color #fc5662'))
  await click('run')
  assert.match(await page.textContent('#message'), /Running 10/)
  await shot('script')
  const [file] = await Promise.all([page.waitForEvent('download'), click('save')])
  const nodes = parse(await readFile(await file.path(), 'utf8'))
  assert.equal(nodes.find((n) => n.label === 'Threads').count, 16)
  assert.deepEqual(nodes[0].current, [-4, 0, -0.35])
  await click('switch')
  assert.match(await code.inputValue(), /joint "Ship"/)
  assert.match(await page.textContent('#message'), /Running 26/)
  await click('close')
  await shot('ignition')
  const ignition = await pixels()
  await click('play')
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  )
  await click('play')
  assert.ok((await pixels()) !== ignition, 'rocket moves with playback')
  assert.equal(
    await page.evaluate(() => document.querySelector('canvas').getContext('webgl2').getError()),
    0,
  )
  await click('switch')
  await click('sourceButton')
  assert.match(await code.inputValue(), /count 16/)
  await click('reset')
  await click('close')
  await page.setViewportSize({ width: 390, height: 824 })
  await shot('medusa-mobile')
  assert.ok(
    await page.evaluate(
      () => document.querySelector('nav').scrollWidth <= document.querySelector('nav').clientWidth,
    ),
  )
  await click('sourceButton')
  await shot('script-mobile')
  assert.ok(await code.isVisible())
  await page.goto('about:blank')
  await page.setViewportSize({ width: 1160, height: 760 })
  await page.setContent(await readFile('offline/Buddy-Lang.html', 'utf8'))
  const action = (name) => page.locator('[data-do="' + name + '"]').click()
  await page.waitForSelector('#tools button')
  await action('project')
  await action('medusa')
  await action('code')
  assert.match(await page.inputValue('#source'), /shell "Mantle"/)
  await action('design')
  await action('layers')
  await action('layer-1')
  await page.fill('[data-prop=label]', 'Jelly')
  await page.keyboard.press('Tab')
  await action('code')
  assert.equal((await page.inputValue('#source')).split('parent "Jelly"').length, 10)
  await action('design')
  await action('export')
  const [model] = await Promise.all([page.waitForEvent('download'), action('save-glb')])
  const bytes = await readFile(await model.path())
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF')
  const gltf = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString())
  assert.equal(gltf.meshes.length, 9)
  assert.equal(gltf.scenes[0].nodes.length, 1)
  await action('export')
  const [standalone] = await Promise.all([page.waitForEvent('download'), action('save-html')])
  await page.goto('about:blank')
  await page.setContent(await readFile(await standalone.path(), 'utf8'))
  await page.waitForFunction(() => document.title === 'Medusa')
  await page.waitForFunction(() => document.querySelector('canvas').width > 300)
  assert.equal(
    await page.evaluate(() => document.querySelector('canvas').getContext('webgl2').getError()),
    0,
  )
  console.log('Full editor opened Medusa and exported a single hierarchy with nine meshes')
  assert.deepEqual(errors, [])
  console.log(
    'Offline playback, mesh, current, editable source, diagnostics, download and phone layout passed',
  )
} finally {
  await browser.close()
}
