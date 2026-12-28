// Use an installed browser. BUDDY_LANG_URL can point at either dev or preview.
import { chromium } from 'playwright-core'
import { mkdir, readFile, stat } from 'node:fs/promises'
import assert from 'node:assert/strict'

const out = 'test-output'
await mkdir(out, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1120, height: 760 } })
  const errors = []
  page.on('pageerror', (err) => {
    errors.push(err.message)
    console.error(err)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text().slice(0, 250))
  })
  page.setDefaultTimeout(25000)
  const click = (id) => page.locator('[data-do="' + id + '"]').click()
  const shot = async (name) => {
    await page.waitForTimeout(300)
    await page.screenshot({ path: out + '/' + name + '.png' })
  }
  const download = async (ext) => {
    await click('export')
    const [file] = await Promise.all([
      page.waitForEvent('download', { timeout: 200000 }),
      click('save-' + ext),
    ])
    const path = out + '/' + file.suggestedFilename()
    await file.saveAs(path)
    const bytes = (await stat(path)).size
    console.log(path, bytes)
    assert(bytes > 20)
    return path
  }
  await page.goto(process.env.BUDDY_LANG_URL || process.env.STRATA_URL || 'http://localhost:5173')
  await page.waitForSelector('#tools button')
  assert.match(await page.title(), /^Buddy Lang/)
  await shot('game')
  await click('play')
  await page.getByText('0 / 3', { exact: false }).waitFor()
  await page.keyboard.down('ArrowLeft')
  await page.waitForTimeout(900)
  await page.keyboard.up('ArrowLeft')
  console.log('Game', await page.locator('#hud').textContent())
  await click('stop')
  await click('app')
  await shot('app')
  await click('play')
  await shot('dashboard-play')
  await click('stop')
  await click('code')
  await shot('code')
  await page.fill('#source', 'world "Invalid"\nwrong')
  await page.waitForSelector('#check.error')
  await page.fill(
    '#source',
    'world "Sample" angle 0 pitch 0 focus 0\nbutton "Press" action toggle target "a"\ntext "Shown!" group "a" hidden on at 0 2 0\n',
  )
  await page.waitForSelector('#check:not(.error)')
  await click('design')
  await click('play')
  await page.locator('#world').click()
  await page.getByText('Press · On').waitFor()
  await click('stop')
  await click('blank')
  await click('add-text')
  await page.fill('[data-prop=label]', 'Buddy Lang')
  await page.keyboard.press('Tab')
  await click('code')
  assert.match(await page.inputValue('#source'), /text "Buddy Lang"/)
  await click('design')
  await click('layers')
  await click('layer-1')
  await click('copy')
  await click('delete')
  await click('undo')
  await click('redo')
  await page.getByRole('button', { name: 'Fit view' }).click()
  await page.reload()
  await page.waitForSelector('#tools button')
  await click('code')
  assert.match(await page.inputValue('#source'), /text "Buddy Lang"/)
  await click('design')
  await click('motion')
  await shot('motion')
  const src = await download('buddy')
  assert.ok(src.endsWith('.buddy'))
  assert.match(await readFile(src, 'utf8'), /Bubble/)
  const png = await download('png')
  assert.equal((await readFile(png)).toString('ascii', 1, 4), 'PNG')
  const glb = await download('glb')
  assert.equal((await readFile(glb)).toString('ascii', 0, 4), 'glTF')
  const html = await download('html')
  await download('webm')
  await page.setViewportSize({ width: 390, height: 844 })
  await click('game')
  await shot('mobile')
  await click('adjust')
  await click('hide')
  await page.goto('about:blank')
  await page.context().setOffline(true)
  await page.setContent(await readFile(html, 'utf8'))
  await page.waitForFunction(() => document.title === 'Bubble Pop')
  await shot('offline')
  assert.deepEqual(errors, [])
  console.log('Editor smoke checks passed')
} finally {
  await browser.close()
}
