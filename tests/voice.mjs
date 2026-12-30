import { chromium } from 'playwright-core'
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { extname } from 'node:path'
import assert from 'node:assert/strict'

const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname.slice(1)
  if (!/^[a-zA-Z0-9._-]*(?:\/[a-zA-Z0-9._-]+)?$/.test(path) || path.includes('..')) {
    res.writeHead(404).end()
    return
  }
  try {
    const file = path || 'index.html'
    const bytes = await readFile('site-dist/' + file)
    res.setHeader(
      'Content-Type',
      {
        '.html': 'text/html',
        '.js': 'text/javascript',
        '.css': 'text/css',
        '.mjs': 'text/javascript',
        '.wasm': 'application/wasm',
        '.wav': 'audio/wav',
        '.svg': 'image/svg+xml',
        '.woff2': 'font/woff2',
      }[extname(file)] || 'application/octet-stream',
    )
    res.setHeader(
      'Content-Security-Policy',
      file === 'voice-worker.js'
        ? "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; worker-src 'none'; base-uri 'none'"
        : "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:",
    )
    res.end(bytes)
  } catch {
    res.writeHead(404).end()
  }
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const url =
  (process.env.BUDDY_LIVE === '1'
    ? 'https://getbuddyai.app/buddy-lang/'
    : 'http://127.0.0.1:' + server.address().port + '/') + '#voice'
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: ['--disable-webgl'],
})
const dir = 'test-output/'
await mkdir(dir, { recursive: true })
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 850 },
    isMobile: true,
    hasTouch: true,
  })
  const errors = [],
    requests = []
  p.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e.message)
  })
  p.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text().slice(0, 250))
  })
  p.context().on('request', (req) => {
    requests.push(req.url())
    if (req.method() !== 'GET') errors.push('Unexpected POST')
  })
  p.setDefaultTimeout(90000)
  await p.goto(url)
  await p.locator('.voice-save').waitFor()
  await p.screenshot({ path: dir + 'voice-mobile.png' })
  assert.equal(await p.getAttribute('[data-mode=voice]', 'aria-pressed'), 'true')
  assert(!requests.some((u) => u.endsWith('onnx')))
  await p.click('.voice-play')
  await p.waitForFunction(() => document.querySelector('.voice-wave input').value > 0)
  await p.click('.voice-play')
  await p.selectOption('#example', 'shore')
  await p.locator('.voice-save').waitFor()
  assert(!requests.some((u) => u.endsWith('onnx')))
  await p.fill('#code', 'voice "One"\nsay "Welcome back." speaker leo rate 1.1 pitch -1')
  await p.click('#run')
  await p.waitForFunction(() => document.querySelector('.voice-stop')?.hidden)
  console.log('Speech status:', await p.textContent('.voice-status'))
  assert(await p.isVisible('.voice-save'))
  const [wav] = await Promise.all([p.waitForEvent('download'), p.click('.voice-save')])
  await wav.saveAs(dir + 'voice-test.wav')
  const bytes = await readFile(dir + 'voice-test.wav')
  console.log('Audio bytes:', bytes.length)
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF')
  assert.equal(bytes.readUInt32LE(24), 24000)
  assert(bytes.length > 24000)
  assert(requests.some((u) => u.endsWith('/leo.bin')))
  assert(!requests.some((u) => /welcome|%20back/i.test(u)))
  await p.click('.voice-play')
  await p.waitForFunction(() => document.querySelector('.voice-wave input').value > 0)
  await p.setViewportSize({ width: 1360, height: 880 })
  await p.locator('#studio').screenshot({ path: dir + 'voice-desk.png' })
  await p.fill('#code', 'voice "Broken"\nsay "Hello" pitch 30')
  await p.click('#run')
  assert.match(await p.textContent('#check'), /Line 2/)
  await p.fill('#code', 'voice "Cancel"\nsay "This is a cancellation test."')
  await p.click('#run')
  await p.click('.voice-stop')
  assert.match(await p.textContent('.voice-status'), /Stopped/)
  await p.click('[data-mode=painting]')
  assert.equal(await p.locator('.voice-panel').count(), 0)
  assert.deepEqual(errors, [])
  console.log('Voice, playback, WAV download, errors, cancel and tab disposal passed at', url)
} finally {
  await browser.close()
  server.close()
}
