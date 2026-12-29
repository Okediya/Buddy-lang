import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { basename } from 'node:path'
import { playground } from '../bin/playground.js'
const url = 'https://getbuddyai.app/buddy-lang/'
const live = process.env.BUDDY_LIVE === '1'
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: process.env.BUDDY_CPU === '1' ? ['--disable-webgl'] : ['--enable-unsafe-swiftshader'],
})
const bridge = await playground()
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 940 }, reducedMotion: 'reduce' })
  const errors = []
  await page.context().grantPermissions(['local-network-access'], { origin: new URL(url).origin })
  page.setDefaultTimeout(45000)
  page.on('pageerror', (err) => {
    console.log('ERROR', err.message)
    errors.push(err.message)
  })
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.log(msg.text().slice(0, 200))
  })
  if (!live)
    await page.context().route(url + '**', async (route) => {
      const path = new URL(route.request().url()).pathname
      const folder = path.startsWith('/buddy-lang/mona-lisa/') ? 'mona-lisa/' : ''
      const file = folder + (path.endsWith('/') ? 'index.html' : basename(path))
      await route.fulfill({ path: 'site-dist/' + file })
    })
  await mkdir('test-output', { recursive: true })
  await page.goto(url)
  await page.waitForSelector('#output canvas')
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: 'test-output/home.png' })
  for (const width of [360, 390, 680, 768, 840, 1024, 1400]) {
    await page.setViewportSize({ width, height: 850 })
    assert(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      'overflow at ' + width,
    )
    if (width === 390) await page.screenshot({ path: 'test-output/phone.png' })
  }
  await page.click('.actions a')
  await page.screenshot({ path: 'test-output/pg.png' })
  if (!live) {
    await page.selectOption('#example', 'medusa')
    await page.waitForSelector('#output canvas')
    assert.equal(await page.inputValue('#code'), await readFile('examples/medusa.buddy', 'utf8'))
    await page.screenshot({ path: 'test-output/site-medusa.png' })
    await page.click('[data-mode=painting]')
    await page.waitForSelector('#output canvas[aria-label="Afterglow"]')
    assert.equal(
      await page.inputValue('#code'),
      await readFile('examples/paintings/sunset.buddy', 'utf8'),
    )
    assert.equal(page.url(), url + '#painting')
    const [image] = await Promise.all([page.waitForEvent('download'), page.click('.save-art')])
    assert.equal(image.suggestedFilename(), 'sunset.png')
    assert.equal((await readFile(await image.path())).readUInt32BE(16), 800)
    await page.screenshot({ path: 'test-output/site-paint.png', fullPage: true })
    for (const width of [320, 390, 721, 820, 900, 980, 1400]) {
      await page.setViewportSize({ width, height: 850 })
      assert(
        await page.evaluate(() => {
          const bar = document.querySelector('.bar')
          return (
            bar.scrollWidth <= bar.clientWidth + 1 &&
            document.documentElement.scrollWidth <= innerWidth + 1
          )
        }),
        'painting overflow at ' + width,
      )
      if (width === 390)
        await page.screenshot({ path: 'test-output/site-paint-phone.png', fullPage: true })
    }
    const [portrait] = await Promise.all([page.waitForEvent('popup'), page.click('.portrait .button')])
    await portrait.waitForSelector('#phase:text("Complete")')
    assert.equal(await portrait.textContent('#count'), '67,468 brush marks')
    await portrait.close()
    const painting = await readFile('examples/paintings/light.buddy', 'utf8')
    await page.fill('#code', painting)
    await page.click('#run')
    await page.waitForSelector('#output canvas[aria-label="A window"]')
    assert.equal(await page.locator('#output canvas').getAttribute('width'), '320')
    page.once('dialog', (d) => d.accept())
    await page.click('#reset')
    await page.click('[data-mode=world]')
    await page.selectOption('#example', 'ripple')
    await page.waitForSelector('#output canvas')
    assert.equal(await page.inputValue('#code'), await readFile('examples/ripple.buddy', 'utf8'))
  }
  const rove = await readFile('examples/rove-01.buddy', 'utf8')
  await page.click('#open-rove')
  await page.waitForSelector('.rove-panel')
  assert.equal(await page.inputValue('#example'), 'rove-01')
  assert.equal(await page.inputValue('#code'), rove)
  assert.equal(page.url(), url + '#rove-01')
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  )
  await page.screenshot({ path: 'test-output/rove-desktop.png' })
  const car = page.locator('#output canvas')
  const front = await car.screenshot()
  await page.click('.rove-views button[data-angle="90"]')
  const side = await car.screenshot()
  assert(!front.equals(side), 'Side view should rotate the car')
  await page.click('.rove-colors [title=Ember]')
  assert(!side.equals(await car.screenshot()), 'Paint should change the rendered car')
  const ember = rove.replaceAll('#176458', '#dc5828')
  assert.equal(await page.inputValue('#code'), ember)
  assert.equal(await page.innerText('.rove-colors span'), 'Ember')
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#download')])
  assert.equal(download.suggestedFilename(), 'rove-01.buddy')
  assert.equal(await readFile(await download.path(), 'utf8'), ember)
  const edited =
    ember.replace('group "paint" color #dc5828', 'color #dc5828 group "paint"') +
    '// Keep this change and this color #dc5828'
  await page.fill('#code', edited)
  await page.click('.rove-colors [title=Dune]')
  assert.equal(await page.inputValue('#code'), edited)
  await page.click('#run')
  await page.click('.rove-colors [title=Dune]')
  assert.equal(
    await page.inputValue('#code'),
    edited.replaceAll('#dc5828', '#c4ad8b').replace('this color #c4ad8b', 'this color #dc5828'),
  )
  await page.selectOption('#example', 'hello')
  assert.equal(await page.locator('.rove-panel').count(), 0)
  await page.selectOption('#example', 'rove-01')
  await page.waitForSelector('.rove-panel')
  assert.equal(await page.innerText('.rove-colors span'), 'Dune')
  page.once('dialog', (d) => d.accept())
  await page.click('#reset')
  await page.waitForSelector('.rove-panel')
  assert.equal(await page.inputValue('#code'), rove)
  await page.reload()
  await page.waitForSelector('.rove-views')
  assert.equal(await page.inputValue('#code'), rove)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('#playground').evaluate((el) => el.scrollIntoView())
  await page.click('.rove-views [data-angle="143"]')
  await page.screenshot({ path: 'test-output/rove-phone.png' })
  const box = await page.locator('#output canvas').boundingBox()
  assert(box.y >= 0 && box.y + box.height <= 844)
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  await page.setViewportSize({ width: 1400, height: 850 })
  await page.selectOption('#example', 'hello')
  console.log('Passed ROVE 01 deep link, camera, paint edits, download, reset and mobile layout.')
  await page.click('[data-mode="app"]')
  await page.click('[data-event="increment"]')
  await page.getByText('Current step 1').waitFor()
  await page.click('[data-mode="model"]')
  await page.waitForSelector('.results form')
  await page.fill('.results input', '0, 1')
  await page.click('.results form button')
  assert.match(await page.textContent('.results [role=status]'), /Class 1/)
  await page.click('[data-mode="network"]')
  assert.match(await page.textContent('.results'), /Output shape/)
  await page.click('[data-mode="world"]')
  await page.fill('#code', 'world "Test"\nfox colro blue')
  await page.click('#run')
  await page.waitForSelector('#check.bad')
  await page.click('#open-grove')
  await page.waitForFunction(() => document.querySelector('#code').value.startsWith('world "Pinecone'))
  await page.click('#lessons button')
  await page.click('#try')
  await page.click('header .connect')
  await page.selectOption('#provider', 'custom')
  await page.fill('#endpoint', 'https://provider.example/v1/chat/completions')
  await page.fill('#model', 'demo-model')
  await page.fill('#key', 'temporary-test-key')
  await page.fill('#prompt', 'Make a test world')
  let got = false
  await page.context().route('https://provider.example/**', async (r) => {
    const req = r.request()
    const headers = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'authorization, content-type',
    }
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers })
    assert.equal(req.headers().authorization, 'Bearer temporary-test-key')
    assert(!req.postData().includes('colro'))
    got = true
    return r.fulfill({ json: { choices: [{ message: { content: 'world "API test"\nfox' } }] }, headers })
  })
  await page.click('#ask')
  await page.waitForSelector('#draft')
  assert(got)
  assert.equal(
    await page.evaluate(() => JSON.stringify(localStorage).includes('temporary-test-key')),
    false,
  )
  await page.click('#apply')
  assert.match(await page.inputValue('#code'), /API test/)
  await page.click('[data-mode=app]')
  await page.click('[data-mode=world]')
  assert.equal(await page.locator('#output canvas').count(), 0)
  await page.click('#run')
  await page.waitForSelector('#output canvas')
  await page.click('header .connect')
  await page.selectOption('#provider', 'openai')
  assert.equal(await page.inputValue('#key'), '')
  await page.click('[data-ai="agent"]')
  const token = bridge.invoke('buddy_connect', {}).url
  await page.fill('#pair-link', token)
  await page.click('#pair')
  await page.waitForSelector('#send-agent')
  assert(!bridge.invoke('buddy_read').shared)
  await page.click('#send-agent')
  await page.waitForFunction(() =>
    document.querySelector('#ai-status').textContent.includes('Shared this'),
  )
  assert.match(bridge.invoke('buddy_read').source, /API test/)
  bridge.invoke('buddy_propose', { source: 'world "Hi"\ntext "Paired"' })
  await page.waitForSelector('#draft')
  assert.match(await page.inputValue('#code'), /API test/)
  await page.click('#apply')
  assert.match(await page.inputValue('#code'), /Paired/)
  await page.click('header .connect')
  await page.click('#disconnect')
  await page.waitForFunction(() => document.querySelector('#ai-status').textContent.includes('revoked'))
  await page.keyboard.press('Escape')
  await page.goto(url + '#code=' + encodeURIComponent('world "Shared"\nfox'))
  await page.waitForFunction(() => document.querySelector('#code').value.includes('Shared'))
  assert.equal(await page.locator('#output canvas').count(), 0)
  if (live) {
    await page.click('#watch')
    await page.waitForFunction(() => document.querySelector('video').currentTime > 0.2)
  }
  assert.deepEqual(errors, [])
  console.log(
    'Passed desktop and mobile, worlds, apps, ML, PyTorch, syntax, tutorials, mock provider and local MCP sessions.',
  )
} finally {
  bridge.close()
  await browser.close()
}
