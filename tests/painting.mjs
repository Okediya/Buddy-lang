import { chromium } from 'playwright-core'
import { strict as assert } from 'node:assert'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { paintingPage } from '../bin/painting.js'
import { renderPainting } from '../src/painting.js'

const folder = 'test-output/painting'
mkdirSync(folder, { recursive: true })
const src = readFileSync('examples/paintings/mona-lisa.buddy', 'utf8')
const file = folder + '/mona-lisa.html'
writeFileSync(file, await paintingPage(src))
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  headless: true,
})
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1360, height: 850 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (!r.url().startsWith('file:')) errors.push(r.url())
  })
  await page.setContent(readFileSync(file, 'utf8'))
  await page.waitForSelector('#phase:text("Complete")', { timeout: 12000 })
  const snapshot = () =>
    page.evaluate(() => {
      const c = document.querySelector('#canvas')
      const bytes = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
      return bytes.reduce((a, b) => (Math.imul(a, 31) + b) >>> 0, 0)
    })
  const final = await snapshot()
  const image = renderPainting(src)
  assert.equal(
    final,
    image.data.reduce((a, b) => (Math.imul(a, 31) + b) >>> 0, 0),
  )
  for (const [width, height] of [
    [1360, 850],
    [390, 844],
    [320, 700],
  ]) {
    await page.setViewportSize({ width, height })
    await page.screenshot({ path: folder + '/' + width + '.png', fullPage: true })
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    const bounds = await page.locator('canvas').boundingBox()
    assert(Math.abs(bounds.width / bounds.height - image.width / image.height) < 0.01)
  }
  await page.click('#inspect')
  await page.selectOption('#layers', { index: 6 })
  assert.match(await page.locator('#text').innerText(), /Glazes/)
  await page.click('#next')
  await page.click('#prev')
  const [program] = await Promise.all([page.waitForEvent('download'), page.click('#save')])
  assert.equal(readFileSync(await program.path(), 'utf8'), src)
  await page.click('#close')
  await page.click('#grain')
  assert.notEqual(await snapshot(), final)
  await page.click('#grain')
  await page.click('#play')
  await page.waitForFunction(() => document.querySelector('#phase').textContent !== 'Complete')
  await page.click('#play')
  assert.notEqual(await snapshot(), final)
  await page.locator('#scrub').press('End')
  await page.waitForSelector('#phase:text("Complete")')
  assert.equal(await snapshot(), final)
  await page.click('#expand')
  await page.click('canvas')
  assert(await page.locator('body.detail').count())
  await page.keyboard.press('Escape')
  const [png] = await Promise.all([page.waitForEvent('download'), page.click('#png')])
  assert.equal(readFileSync(await png.path()).readUInt32BE(16), image.width)
  assert.deepEqual(errors, [])
  console.log('Offline painting player passed at desktop, phone and narrow widths')
} finally {
  await browser.close()
}
