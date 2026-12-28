import { chromium } from 'playwright-core'
import { mkdir, readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const url = process.env.BUDDY_LANG_URL || 'http://localhost:5173'
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await page.goto(url)
  await page.waitForSelector('#tools button')
  assert.equal(await page.title(), 'Buddy Lang — 3D design playground')
  await page.evaluate(() => document.fonts.ready)
  await mkdir('test-output', { recursive: true })
  await page.screenshot({ path: 'test-output/desktop.png' })
  for (const width of [320, 366, 375, 550, 551, 560, 768, 901, 1024, 1051]) {
    await page.setViewportSize({ width, height: 800 })
    const brand = await page.locator('.brand').boundingBox()
    const mode = await page.locator('#mode').boundingBox()
    const actions = await page.locator('#actions').boundingBox()
    assert.ok(
      brand.x + brand.width <= mode.x && mode.x + mode.width <= actions.x,
      'header overlap at ' + width,
    )
  }
  const legacy = 'world "Earlier save"\ntext "Hello"\n'
  await page.evaluate((value) => {
    localStorage.clear()
    localStorage.setItem('strata01-current', 'game')
    localStorage.setItem('strata01-game', value)
  }, legacy)
  await page.reload()
  await page.waitForSelector('#tools button')
  assert.equal(await page.inputValue('#source'), legacy)
  const imported = 'world "Saved file"\nbox at 0 0 0\n'
  await page.setInputFiles('#open', {
    name: 'saved.strata',
    mimeType: 'text/plain',
    buffer: Buffer.from(imported),
  })
  await page.waitForFunction(() => document.querySelector('#source').value.includes('Saved file'))
  await page.locator('[data-do=export]').click()
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('[data-do=save-buddy]').click(),
  ])
  assert.equal(file.suggestedFilename(), 'saved-file.buddy')
  assert.equal(await readFile(await file.path(), 'utf8'), imported)
  await page.reload()
  await page.waitForSelector('#tools button')
  assert.equal(await page.inputValue('#source'), imported)
  console.log('Verified responsive branding, legacy saves, import, .buddy export and reload')
} finally {
  await browser.close()
}
