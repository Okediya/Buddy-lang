import { chromium } from 'playwright-core'
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { extname, basename } from 'node:path'
import assert from 'node:assert/strict'
import { readPicture } from '../src/picture.js'

const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname
  const file = path.endsWith('/') ? 'index.html' : basename(path)
  try {
    const bytes = await readFile('site-dist/buddy3d/' + file)
    res.setHeader(
      'Content-Type',
      {
        '.html': 'text/html',
        '.js': 'text/javascript',
        '.mjs': 'text/javascript',
        '.wasm': 'application/wasm',
        '.css': 'text/css',
        '.svg': 'image/svg+xml',
        '.webp': 'image/webp',
        '.woff2': 'font/woff2',
      }[extname(file)] ?? 'application/octet-stream',
    )
    res.setHeader(
      'Content-Security-Policy',
      file === 'depth.js'
        ? "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; base-uri 'none'"
        : "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:",
    )
    res.end(bytes)
  } catch {
    res.writeHead(404)
    res.end()
  }
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const url = process.env.BUDDY3D_URL || 'http://127.0.0.1:' + server.address().port + '/buddy3d/'
const dir = 'test-output/buddy3d/'
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader'],
})
const errors = []
async function init(phone) {
  const p = await browser.newPage({
    viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 960 },
    isMobile: phone,
    hasTouch: phone,
    reducedMotion: 'reduce',
  })
  p.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e.message.slice(0, 300))
  })
  p.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text().slice(0, 290))
  })
  p.on('request', (req) => {
    if (req.method() !== 'GET') errors.push('Unexpected ' + req.method())
  })
  p.setDefaultTimeout(75000)
  await p.goto(url)
  return p
}
async function ready(p) {
  await p.locator('#busy').waitFor({ state: 'hidden' })
  const error = await p.locator('#message').textContent()
  assert.equal(error, '')
  assert(await p.locator('#stage canvas').count())
}
async function choose(p, file, button) {
  const [picker] = await Promise.all([p.waitForEvent('filechooser'), p.click(button)])
  await picker.setFiles(file)
  await ready(p)
}
async function download(p, id, path) {
  const [download] = await Promise.all([p.waitForEvent('download'), p.click(id)])
  await download.saveAs(path)
  if (id === '#download') await p.locator('#saved form button').click()
  return readFile(path)
}
try {
  const p = await init(false)
  await ready(p)
  await p.screenshot({ path: dir + 'desk.png' })
  await p.click('#auto')
  await p.waitForTimeout(750)
  await p.screenshot({ path: dir + 'auto.png' })
  await p.click('#reset')
  await p.click('#expand')
  await p.keyboard.press('Escape')
  assert.equal(await p.getAttribute('#expand', 'aria-pressed'), 'false')
  const source = 'buddy3d/examples/portrait.png'
  const original = await readFile(source)
  await choose(p, source, '#choose')
  assert(await p.locator('#glb').isVisible())
  const scene = readPicture(await download(p, '#download', dir + 'object.buddy3d'))
  assert.equal(scene.kind, 'world')
  assert.equal(scene.poster.length, 0)
  assert(scene.source.includes('\nsculpt ') && scene.source.includes('\nband '))
  const code = await download(p, '#extract', dir + 'object.buddy')
  assert(code.toString() === scene.source)
  const glb = await download(p, '#glb', dir + 'object.glb')
  assert.equal(glb.readUInt32LE(0), 0x46546c67)
  const doc = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)))
  assert(!doc.images && doc.animations[0].channels[0].target.path === 'rotation')
  await p.click('#wire')
  assert.equal(await p.getAttribute('#wire', 'aria-pressed'), 'true')
  await p.click('#wire')
  await p.click('#whole')
  await ready(p)
  assert.equal(await p.textContent('#whole'), 'Isolate subject')
  await p.setInputFiles('#rearFile', source)
  await ready(p)
  assert.match(await p.textContent('#method'), /Rear photo fitted/)
  await p.click('#rear')
  await ready(p)
  assert.match(await p.textContent('#method'), /estimated/)
  console.log('Verified mesh generation, code, animation, rear view and full-frame mode')
  await p.click('#flat')
  await p.locator('#depth').press('ArrowRight')
  const pic = readPicture(await download(p, '#download', dir + 'test.buddy3d'))
  assert.equal(pic.photo.depth, 0.66)
  assert.equal(Buffer.compare(original, pic.image), 0)
  assert(Math.max(...pic.map) > 200)
  assert(Math.min(...pic.map) < 20)
  console.log('Converted PNG and verified original bytes, depth and strength')
  await p.close()
  const mobile = await init(true)
  await ready(mobile)
  await mobile.screenshot({ path: dir + 'mobile.png', fullPage: true })
  const block = (req) => {
    if (/wasm|\.bin|depth\.js|onnx/.test(req.url())) errors.push('Unexpected inference on reopen')
  }
  mobile.on('request', block)
  await choose(mobile, dir + 'object.buddy3d', '#open')
  assert(await mobile.locator('#glb').isVisible())
  await choose(mobile, dir + 'object.buddy', '#open')
  assert(await mobile.locator('#glb').isVisible())
  await choose(mobile, dir + 'test.buddy3d', '#open')
  const stage = mobile.locator('#stage')
  const clean = await mobile.addStyleTag({
    content: '.toolbar,#hint{opacity:0!important}#stage{outline:none!important}',
  })
  const initial = await stage.screenshot({ path: dir + 'photo.png' })
  await stage.press('ArrowRight')
  await stage.press('ArrowUp')
  const moved = await stage.screenshot({ path: dir + 'drag.png' })
  assert(!moved.equals(initial))
  await mobile.locator('#original').evaluate((btn) => btn.click())
  assert((await stage.screenshot()).equals(initial))
  assert.equal(Buffer.compare(original, await download(mobile, '#extract', dir + 'original.png')), 0)
  await clean.evaluate((style) => style.remove())
  await mobile.click('#tilt')
  await mobile.locator('#tilt[aria-pressed="true"]').waitFor({ timeout: 4000 })
  await mobile.evaluate(() => {
    for (let i = 0; i < 6; i++)
      window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { gamma: i * 4, beta: 15 }))
  })
  assert.equal(await mobile.locator('#tilt').getAttribute('aria-pressed'), 'true')
  assert(await mobile.locator('#stage canvas').isVisible())
  console.log('Reopened on mobile, simulated tilt, tested drag and exact original recovery')
  mobile.off('request', block)
  await choose(mobile, 'buddy3d/examples/lake.jpg', '#choose')
  await mobile.screenshot({ path: dir + 'phone-upload.png', fullPage: true })
  assert(await mobile.locator('#glb').isVisible())
  await mobile.click('#flat')
  const jpeg = readPicture(await download(mobile, '#download', dir + 'mobile.buddy3d'))
  assert.equal(Buffer.compare(await readFile('buddy3d/examples/lake.jpg'), jpeg.image), 0)
  await mobile.click('[data-id=rove-gt]')
  await ready(mobile)
  await mobile.screenshot({ path: dir + 'car.png' })
  const car = await stage.screenshot()
  await stage.press('ArrowRight')
  assert(!(await stage.screenshot()).equals(car))
  await mobile.setInputFiles('#file', {
    name: 'bad.buddy3d',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('bad'),
  })
  await mobile.locator('#message').waitFor()
  assert.match(await mobile.locator('#message').textContent(), /Buddy3D/)
  assert.deepEqual(errors, [])
  console.log('Passed JPEG conversion, scene rotation and invalid file rejection at ' + url)
} finally {
  await browser.close()
  server.close()
}
