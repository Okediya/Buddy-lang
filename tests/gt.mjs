import { chromium } from 'playwright-core'
import { mkdir, readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { parse } from '../src/language.js'
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  await mkdir('test-output', { recursive: true })
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' })
  page.setDefaultTimeout(75000)
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e.message)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.context().setOffline(true)
  await page.setContent(await readFile('offline/ROVE-GT.html', 'utf8'))
  const shot = async (id) => {
    await page.screenshot({ path: 'test-output/gt-' + id + '.jpg', quality: 92 })
    console.log(id)
  }
  const click = (s) => page.locator(s).click()
  const rendered = () =>
    page.evaluate(
      () =>
        new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    )
  await rendered()
  assert.equal(await page.textContent('#notice'), '')
  await shot('studio')
  await click('[data-view=side]')
  await click('[title="Liquid silver"]')
  await rendered()
  await shot('silver')
  await click('#lamps')
  assert.equal(await page.getAttribute('#lamps', 'aria-pressed'), 'false')
  await click('#source')
  await shot('code')
  const [buddy] = await Promise.all([page.waitForEvent('download'), click('#save')])
  const src = await readFile(await buddy.path(), 'utf8')
  const nodes = parse(src)
  assert.ok(nodes.filter((n) => n.finish === 'lacquer').every((n) => n.color === '#c8d0de'))
  const draft = page.locator('#code')
  await draft.fill('world "Oops"\nloft points "0,1,2"')
  await click('#run')
  assert.match(await page.textContent('#status'), /Line 2/)
  await draft.fill(src.replace('angle 52', 'angle -53'))
  await click('#run')
  assert.match(await page.textContent('#status'), /objects/)
  await click('#close')
  await page.setViewportSize({ width: 390, height: 844 })
  await rendered()
  await shot('mobile')
  assert.ok(
    await page.evaluate(
      () => document.querySelector('footer').scrollWidth <= document.querySelector('footer').clientWidth,
    ),
  )
  await click('#mesh')
  await rendered()
  await shot('wire')
  await click('#mesh')
  await click('#play')
  await rendered()
  await click('#play')
  await click('#orbit')
  await rendered()
  await click('#orbit')
  await click('[data-view=back]')
  await rendered()
  const [png] = await Promise.all([page.waitForEvent('download'), click('#photo')])
  const file = await readFile(await png.path())
  assert.equal(file.toString('ascii', 1, 4), 'PNG')
  assert.ok(file.length > 20000)
  assert.equal(
    await page.evaluate(() => document.querySelector('canvas').getContext('webgl2').getError()),
    0,
  )
  assert.deepEqual(errors, [])
  console.log(
    'Offline studio, paint, cameras, wireframe, motion, controls, editing, diagnostics and downloads passed.',
  )
} finally {
  await browser.close()
}
