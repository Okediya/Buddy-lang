// Build with npm run offline and npm run ripple before running this test.
import { chromium } from 'playwright-core'
import { readFile, mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { parse } from '../src/language.js'
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  await mkdir('test-output', { recursive: true })
  const page = await browser.newPage({ viewport: { width: 1050, height: 740 }, reducedMotion: 'reduce' })
  page.setDefaultTimeout(60000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' || m.text().includes('icon name was not found')) errors.push(m.text())
  })
  await page.context().setOffline(true)
  const paint = () =>
    page.evaluate(
      () =>
        new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    )
  const pixels = () => page.evaluate(() => document.querySelector('canvas').toDataURL('image/jpeg', 0.5))
  const glOK = async () =>
    assert.equal(
      await page.evaluate(() => document.querySelector('canvas').getContext('webgl2').getError()),
      0,
    )
  const click = (id) => page.locator('#' + id).click()
  await page.setContent(await readFile('offline/Ripple.html', 'utf8'))
  await paint()
  assert.deepEqual(errors, [])
  assert.equal(await page.textContent('#message'), '')
  await page.screenshot({ path: 'test-output/ripple.png' })
  assert.equal(await page.getAttribute('#play', 'aria-label'), 'Play')
  const before = await pixels()
  await click('wire')
  await paint()
  assert.equal(await page.getAttribute('#wire', 'aria-pressed'), 'true')
  assert.ok((await pixels()) !== before, 'wireframe must change pixels')
  await click('wire')
  await page.locator('canvas').click()
  await paint()
  assert.equal(await page.getAttribute('#play', 'aria-label'), 'Pause')
  await click('play')
  await paint()
  assert.ok((await pixels()) !== before, 'wave motion changes the rendered surface')
  await page.locator('#slosh').fill('0.08')
  await click('source')
  assert.match(await page.inputValue('#code'), /slosh 0.08/)
  await page.fill('#code', 'world "Error"\nliquid radius 0')
  await click('run')
  assert.match(await page.textContent('#error'), /Line 2/)
  await click('original')
  await click('run')
  await click('play')
  const [file] = await Promise.all([page.waitForEvent('download'), click('save')])
  assert.equal(parse(await readFile(await file.path(), 'utf8')).at(-1).kind, 'liquid')
  await page.setViewportSize({ width: 390, height: 844 })
  await paint()
  await page.screenshot({ path: 'test-output/ripple-phone.png' })
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
  await glOK()
  console.log('Native water, controls, mesh, source diagnostics, download and mobile layout passed')
  await page.goto('about:blank')
  await page.setViewportSize({ width: 1100, height: 720 })
  await page.setContent(await readFile('offline/Buddy-Lang.html', 'utf8'))
  const action = (name) => page.locator('[data-do="' + name + '"]').click()
  await page.waitForSelector('#tools button')
  await action('blank')
  await action('shapes')
  await action('add-liquid')
  await page.fill('[data-prop=slosh]', '0.26')
  await action('code')
  assert.match(await page.inputValue('#source'), /slosh 0.26/)
  await action('design')
  await action('play')
  await paint()
  await action('stop')
  await action('export')
  const [model] = await Promise.all([page.waitForEvent('download'), action('save-glb')])
  const bytes = await readFile(await model.path())
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF')
  const gltf = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString())
  assert.ok(gltf.materials.some((m) => m.extensions?.KHR_materials_transmission))
  await action('export')
  const [standalone] = await Promise.all([page.waitForEvent('download'), action('save-html')])
  await page.goto('about:blank')
  await page.setContent(await readFile(await standalone.path(), 'utf8'))
  await page.waitForFunction(() => document.querySelector('canvas')?.width > 300)
  await paint()
  await glOK()
  assert.deepEqual(errors, [])
  console.log('Full editor creation, preview, GLB and standalone export passed')
} finally {
  await browser.close()
}
