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
  args: process.env.BUDDY_CPU === '1' ? ['--disable-webgl'] : ['--enable-unsafe-swiftshader'],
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
  if (process.env.BUDDY_CPU === '1')
    await p.addInitScript(() => {
      delete AbortSignal.prototype.throwIfAborted
    })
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
// Check the pixels a visitor actually sees. A canvas with a successful
// network response and working controls can still be blank.
async function visibleSamples() {
  const p = await init(true)
  await ready(p)
  await p.addStyleTag({
    content: '.toolbar,#hint{opacity:0!important} #stage:focus-visible{outline:none!important}',
  })
  const stage = p.locator('#stage')
  const engine = () => p.getAttribute('#viewer', 'data-renderer')
  async function pixels(label) {
    const shot = await stage.screenshot({ path: dir + label + '.png' })
    const range = await p.evaluate(async (data) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
      const canvas = document.createElement('canvas')
      canvas.width = 64
      canvas.height = 64
      const ctx = canvas.getContext('2d')
      ctx.drawImage(bitmap, 0, 0, 64, 64)
      bitmap.close()
      const values = ctx.getImageData(8, 8, 48, 48).data
      let lo = 255,
        hi = 0
      for (let i = 0; i < values.length; i += 4) {
        const l = (values[i] + values[i + 1] + values[i + 2]) / 3
        lo = Math.min(lo, l)
        hi = Math.max(hi, l)
      }
      return hi - lo
    }, shot.toString('base64'))
    assert(range > 40, label + ' has no visible subject')
    return shot
  }
  if (process.env.BUDDY_CPU === '1') assert.equal(await engine(), 'software')
  else {
    assert.equal(await engine(), 'webgl2')
    await pixels('gpu-apple')
    await stage.evaluate((s) =>
      s.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext(),
    )
    await p.waitForSelector('#viewer[data-renderer="software"]')
  }
  for (const id of ['apple', 'lake', 'portrait', 'rove-gt']) {
    if (id !== 'apple') await p.click('[data-id="' + id + '"]')
    await ready(p)
    assert.equal(await engine(), 'software')
    assert.equal(await p.locator('#problem').isVisible(), false)
    const initial = await pixels('cpu-' + id)
    await stage.press('ArrowRight')
    const moved = await pixels('cpu-' + id + '-moved')
    assert(!initial.equals(moved), 'The ' + id + ' sample did not respond to input')
    console.log('Visible and interactive without WebGL:', id)
  }
  if (process.env.BUDDY_CPU !== '1') {
    await p.addInitScript(() => {
      WebGL2RenderingContext.prototype.readPixels = function (x, y, w, h, format, type, pixels) {
        pixels.fill(0)
      }
    })
    await p.goto(url)
    await ready(p)
    assert.equal(await engine(), 'software')
    await pixels('black-frame-recovery')
    console.log('Recovered after a simulated black first frame')
  }
  await p.goto(url + '?compat=1')
  await ready(p)
  assert.equal(await engine(), 'software')
  await pixels('compatibility-link')
  await p.close()
}
try {
  await visibleSamples()
  if (process.env.BUDDY_VIEW_ONLY !== '1') await fullTest()
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  server.close()
}
async function fullTest() {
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
  assert.equal(await p.textContent('#whole'), 'Isolate subject')
  // Compare pixels on the real 3D canvas against the browser's independent
  // decode of the upload. Skip the outer border to avoid subpixel rounding.
  const difference = await p.locator('#stage').evaluate((stage) => {
    const model = stage.querySelector('canvas'),
      original = stage.querySelector('img')
    if (model.hidden || !original.hidden) throw Error('Expected mesh to be visible')
    const canvas = document.createElement('canvas')
    const w = (canvas.width = model.width),
      h = (canvas.height = model.height)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    const scale = Math.min(w / original.naturalWidth, h / original.naturalHeight)
    const width = original.naturalWidth * scale,
      height = original.naturalHeight * scale
    const x = (w - width) / 2,
      y = (h - height) / 2
    ctx.drawImage(model, 0, 0)
    const sample = () =>
      ctx.getImageData(Math.ceil(x) + 4, Math.ceil(y) + 4, Math.floor(width) - 8, Math.floor(height) - 8)
        .data
    const actual = sample()
    ctx.drawImage(original, x, y, width, height)
    const expected = sample()
    let sum = 0
    for (let i = 0; i < actual.length; i++) if (i % 4 !== 3) sum += Math.abs(actual[i] - expected[i])
    return sum / (actual.length * 0.75)
  })
  console.log('Front view mean absolute RGB error (out of 255):', difference)
  assert(difference < 4)
  await p.click('#original')
  assert(await p.locator('#stage img').isVisible())
  await p.click('#view3d')
  assert(await p.locator('#stage canvas').isVisible())
  const scene = readPicture(await download(p, '#download', dir + 'object.buddy3d'))
  assert.equal(scene.kind, 'world')
  assert.equal(scene.poster.length, 0)
  assert(scene.source.includes('\nsculpt ') && scene.source.includes('\nband '))
  const code = await download(p, '#extract', dir + 'object.buddy')
  assert(code.toString() === scene.source)
  const glb = await download(p, '#glb', dir + 'object.glb')
  assert.equal(glb.readUInt32LE(0), 0x46546c67)
  const doc = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)))
  assert.equal(doc.images.length, 1)
  assert(doc.images[0].mimeType === 'image/png' && doc.images[0].uri === undefined)
  assert(doc.animations[0].channels[0].target.path === 'rotation')
  assert(doc.meshes[0].primitives[0].attributes.TEXCOORD_0 !== undefined)
  assert(scene.source.includes('\npigment front "'))
  await p.click('#wire')
  assert.equal(await p.getAttribute('#wire', 'aria-pressed'), 'true')
  await p.click('#wire')
  await p.click('#whole')
  await ready(p)
  assert.equal(await p.textContent('#whole'), 'Use full frame')
  await p.click('#whole')
  await ready(p)
  assert.equal(await p.textContent('#whole'), 'Isolate subject')
  await p.setInputFiles('#rearFile', source)
  await ready(p)
  assert.match(await p.textContent('#method'), /Rear photo fitted/)
  const rearCode = await download(p, '#extract', dir + 'two-sided.buddy')
  assert(rearCode.includes('\npigment rear "'))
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
  assert.equal(await mobile.textContent('#whole'), 'Isolate subject')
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
}
