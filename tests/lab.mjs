import { chromium } from 'playwright-core'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { web } from '../bin/web.js'
import { predict } from '../src/ml.js'
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const errors = []
  const page = await browser.newPage({ viewport: { width: 1220, height: 820 } })
  page.setDefaultTimeout(20000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.context().setOffline(true)
  const open = async (path) => page.setContent(await readFile(path, 'utf8'))
  await mkdir('test-output', { recursive: true })
  await open('offline/Buddy-Lang.html')
  await page.locator('[data-do=lab]').click()
  const train = async () => {
    await page.click('#lab-run')
    await page.waitForFunction(
      () => document.querySelector('#model-check').textContent === 'Training complete',
    )
  }
  await train()
  await page.fill('#features', '1, 0')
  await page.click('#probe button')
  assert.match(await page.textContent('#prediction'), /Class 1/)
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('#save-model')])
  assert.equal(predict(JSON.parse(await readFile(await file.path(), 'utf8')), [1, 1]).class, 0)
  await page.selectOption('#dataset', 'iris')
  await train()
  assert.match(await page.textContent('#evaluation'), /Held-out test · 100%/)
  await page.screenshot({ path: 'test-output/lab.png' })
  await page.fill('#model-code', 'model "Test" inputs 1 classes 2\nsample 1 -> 3')
  assert(await page.isDisabled('#lab-run'))
  assert.match(await page.textContent('#model-check'), /Line 2/)
  await page.setViewportSize({ width: 360, height: 730 })
  await page.selectOption('#dataset', 'line')
  await train()
  assert.match(await page.textContent('#prediction'), /Output 7/)
  assert(await page.locator('#lab').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  await page.click('#lab-close')
  for (const name of ['counter', 'gallery']) {
    const html = await web(await readFile('examples/apps/' + name + '.buddy', 'utf8'))
    const path = 'test-output/' + name + '.html'
    await writeFile(path, html)
    await open(path)
    await page.waitForSelector('main [role=status]', { state: 'attached' })
    assert(await page.locator('meta[name=description]').getAttribute('content'))
    assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth + 1))
    if (name === 'counter') {
      await page.click('[data-event=increment]')
      await page.getByText('Current step 1').waitFor()
      await page.setViewportSize({ width: 1080, height: 800 })
      await page.screenshot({ path: 'test-output/app.png' })
      await page.click('[data-event=reset]')
      await page.getByText('Ready to start.').waitFor()
    } else {
      await page.waitForFunction(() => document.querySelector('canvas').width > 300)
      await page.click('[data-event=resize]')
      await page.waitForFunction(() => document.querySelector('canvas').width > 300)
    }
  }
  assert.deepEqual(errors, [])
  console.log(
    'Offline model training, errors, saved weights, prediction, layout, interactive HTML and 3D app passed',
  )
} finally {
  await browser.close()
}
