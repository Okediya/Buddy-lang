// Pass the exported HTML path. All browser network access is disabled.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { compileNano } from '../src/nano.js'

const file = resolve(process.argv[2] || 'test-output/nano/nano.html')
const html = readFileSync(file, 'utf8')
const browser = await chromium.launch({
  args: ['--no-sandbox'],
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
})
try {
  for (const [width, height] of [
    [1280, 800],
    [390, 844],
  ]) {
    const context = await browser.newContext({ viewport: { width, height }, offline: true })
    const page = await context.newPage()
    const errors = []
    page.setDefaultTimeout(15000)
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('request', (r) => {
      if (/^https?:/.test(r.url())) errors.push(r.url())
    })
    page.on('console', (m) => {
      if (m.type() === 'error') console.error(m.text().slice(0, 160))
    })
    await page.setContent(html)
    await page.waitForSelector('#status.ready')
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    if (process.env.NANO_SCREENSHOTS)
      await page.screenshot({ path: 'test-output/nano/home-' + width + '.png' })
    const send = async (text) => {
      await page.fill('#message', text)
      await page.keyboard.press('Enter')
      await page.waitForSelector('#status.ready')
      const reply = page.locator('.message:not(.user) span').last()
      return reply.innerText()
    }
    await page.locator('#starters button').last().click()
    await page.waitForSelector('#status.ready')
    assert.match(await page.locator('#thread').innerText(), /meet you, Maya/i)
    const follow = page.locator('#follow')
    if (await follow.count()) {
      for (const question of ['My favorite color is green.', 'What do you remember about me?']) {
        assert.equal(await follow.innerText(), question)
        await follow.click()
        await page.waitForSelector('#status.ready')
      }
      assert.match(await page.locator('.message:not(.user) span').last().innerText(), /Maya.*green/i)
      assert(!(await follow.isVisible()))
    } else {
      await send('My favorite color is green.')
      assert.match(await send('What do you remember about me?'), /Maya.*green/i)
    }
    if (process.env.NANO_SCREENSHOTS)
      await page.screenshot({ path: 'test-output/nano/chat-' + width + '.png' })
    await page.locator('#new').click()
    assert.equal(await page.locator('#thread .message').count(), 0)
    assert(!(await follow.isVisible()))
    assert.equal(await send('What is 7 plus 5?'), '12')
    assert.match(await page.locator('.message:not(.user) .meta').last().innerText(), /Local calculator/)
    await page.locator('#new').click()
    await page.locator('#details').click()
    await page.locator('#local-tools').uncheck()
    await page.locator('#close').click()
    const prompt = 'Tell me a story about a rabbit and a flower.'
    const result = await send(prompt)
    assert.match(result, /rabbit.*flower/i)
    assert.match(await send('What did the rabbit find?'), /flower/i)
    await page.locator('#details').click()
    assert.match(await page.innerText('#stats'), /10,000,000/)
    assert.match(await page.innerText('#info'), /WebAssembly/)
    const download = async (id) => {
      const [saved] = await Promise.all([page.waitForEvent('download'), page.locator(id).click()])
      return readFileSync(await saved.path(), 'utf8')
    }
    const source = await download('#network')
    const model = JSON.parse(await download('#weights'))
    assert.equal(model.source, source)
    for (const engine of ['js', 'wasm']) {
      const generate = compileNano(model, { engine })
      assert.equal(generate.engine, engine)
      assert.equal(generate(prompt).text, result)
    }
    await page.locator('#close').click()
    await page.goto('about:blank')
    await page.setContent(html)
    await page.waitForSelector('#status.ready')
    assert.equal(await page.locator('.message').count(), 0)
    assert.deepEqual(errors, [])
    console.log(
      'Verified offline chat, fresh context, downloads and both inference engines at width',
      width,
    )
    await context.close()
  }
} finally {
  await browser.close()
}
