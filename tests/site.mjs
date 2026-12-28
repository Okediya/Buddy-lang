import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { basename } from 'node:path'
import { playground } from '../bin/playground.js'
const url = 'https://getbuddyai.app/buddy-lang/'
const live = process.env.BUDDY_LIVE === '1'
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader'],
})
const bridge = await playground()
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 940 }, reducedMotion: 'reduce' })
  const errors = []
  await page.context().grantPermissions(['local-network-access'], { origin: new URL(url).origin })
  page.setDefaultTimeout(15000)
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
      const file = path.endsWith('/') ? 'index.html' : basename(path)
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
