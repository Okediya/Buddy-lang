import { chatPage } from '../bin/chat-page.js'
import { chromium } from 'playwright-core'
import { createServer } from 'node:http'
import { readFile, writeFile, mkdir, mkdtemp, rm } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import assert from 'node:assert/strict'
const server = createServer(async (req, res) => {
  const file = req.url.slice('/model-a/'.length) || 'index.html'
  if (!req.url.startsWith('/model-a/') || !/^[\w.-]+$/.test(file)) return res.writeHead(404).end()
  try {
    const data = await readFile('site-dist/model-a/' + file)
    res.writeHead(200, {
      'Content-Type':
        {
          '.woff2': 'font/woff2',
          '.svg': 'image/svg+xml',
          '.html': 'text/html',
          '.css': 'text/css',
          '.js': 'text/javascript',
          '.json': 'application/json',
        }[extname(file)] || 'text/plain',
      'Content-Security-Policy':
        "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; connect-src 'self'; base-uri 'none'",
    })
    res.end(data)
  } catch {
    res.writeHead(404).end()
  }
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const url = process.env.MODEL_A_URL || 'http://127.0.0.1:' + server.address().port + '/model-a/'
const path = await mkdtemp(join(tmpdir(), 'buddy-chat-'))
await mkdir('test-output', { recursive: true })
const errors = []
try {
  for (const offline of [false, true]) {
    const context = await chromium.launchPersistentContext(path, {
      executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
      viewport: offline ? { width: 390, height: 844 } : { width: 1280, height: 800 },
      offline,
    })
    try {
      const page = await context.newPage()
      page.setDefaultTimeout(12000)
      page.on('pageerror', (err) => errors.push(err.message))
      page.on('console', (msg) => {
        if (msg.type() === 'error') console.error(msg.text().slice(0, 160))
      })
      page.on('request', (req) => {
        if (!req.url().startsWith(url) || req.method() !== 'GET') errors.push(req.url())
      })
      await page.goto(url)
      await page.getByText('Ready offline', { exact: true }).waitFor()
      await page.evaluate(() => document.fonts.ready)
      const screen = offline ? 'mobile' : 'desktop'
      await page.screenshot({ path: 'test-output/model-a-' + screen + '.png' })
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      await page.locator('#settings').click()
      assert.match(await page.locator('#state').innerText(), /573,541/)
      assert.match(await page.locator('#stats').innerText(), /WebAssembly/)
      await page.locator('#close').click()
      await page.getByText('Draw a blue ball', { exact: true }).click()
      const reply = () => page.locator('.answer').last().innerText()
      const send = async (text) => {
        const n = await page.locator('.answer').count()
        await page.locator('textarea').fill(text)
        await page.keyboard.press('Enter')
        await page.locator('.answer').nth(n).waitFor()
        return reply()
      }
      assert.match(await reply(), /sphere at 0 1 0 color #326bff/)
      assert.match(await send('Make it red'), /sphere at 0 1 0 color #ff4141/)
      await page.screenshot({ path: 'test-output/model-a-' + screen + '-chat.png' })
      assert.match(await send('Explain model weights'), /number|adjust/)
      assert.match(await send('What is 17 times 12?'), /204/)
      assert.equal(await page.locator('.actions small').last().innerText(), 'Calculator')
      assert.match(await send('My name is Lesley'), /Lesley/)
      assert.match(await send('What is my name?'), /Lesley/)
      assert.match(await send('What is bitcoin?'), /haven’t learned/)
      assert.match(await send('Can gravity affect a submarine?'), /haven’t learned/)
      await page.getByRole('button', { name: 'Explain gravity', exact: true }).click()
      await page.locator('.answer').filter({ hasText: /Earth/ }).last().waitFor()
      await page.locator('#new').click()
      assert.equal(await page.locator('.answer').count(), 0)
      assert.match(await send('What is my name?'), /don’t know/)
      assert.match(await send('who are you'), /Model A/)
      assert.match(await send('Explain gravity'), /Earth/)
      assert.match(await send('Tell me more'), /ball/)
      if (offline) {
        await page.reload()
        await page.getByText('Ready offline', { exact: true }).waitFor()
        assert.match(await send('Hello'), /Model A/)
        const standalone = await context.newPage()
        const exported = join(path, 'exported.html')
        await writeFile(
          exported,
          await chatPage(JSON.parse(await readFile('model-a/weights.json', 'utf8'))),
        )
        standalone.on('request', (req) => errors.push(req.url()))
        await standalone.setContent(await readFile(exported, 'utf8'))
        await standalone.locator('input').fill('Who are you?')
        await standalone.keyboard.press('Enter')
        assert.match(await standalone.locator('.reply').innerText(), /Model A/)
        console.log('Standalone HTML file passed')
      }
      console.log(screen, offline ? 'offline after browser restart and reload' : 'online', 'passed')
    } finally {
      await context.close()
    }
    // Stop the origin completely before restarting the browser.
    if (!offline) await new Promise((resolve) => server.close(resolve))
  }
  assert.deepEqual(errors, [])
} finally {
  server.close()
  await rm(path, { recursive: true, force: true })
}
