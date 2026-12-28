// Run the packaged editor from memory with no network.
import { chromium } from 'playwright-core'
import { readFile } from 'node:fs/promises'
import { PerspectiveCamera, Vector3 } from 'three'
import { parse, props } from '../src/language.js'
import assert from 'node:assert/strict'

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 940, height: 670 } })
  await page.context().setOffline(true)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.setContent(await readFile('offline/Buddy-Lang.html', 'utf8'))
  await page.locator('[data-do=play]').click()
  const { x, y, width, height } = await page.locator('#world').boundingBox()
  const [world, ...objects] = parse(await readFile('examples/game.buddy', 'utf8'))
  const { angle, pitch, fov, frame, focus } = props(world)
  const rad = Math.PI / 180
  const camera = new PerspectiveCamera(fov, width / height, 0.01, 500)
  camera.position.setFromSphericalCoords(
    frame / (2 * Math.tan((fov * rad) / 2)),
    (90 - pitch) * rad,
    angle * rad,
  )
  camera.position.y += focus
  camera.lookAt(0, focus, 0)
  camera.updateMatrixWorld()
  let collected = 0
  for (const n of objects.filter((o) => o.action === 'collect')) {
    const v = new Vector3(n.at[0], 0, n.at[2]).project(camera)
    await page.mouse.click(x + ((v.x + 1) * width) / 2, y + ((1 - v.y) * height) / 2)
    await page
      .locator('#hud')
      .filter({ hasText: ++collected + ' / 3' })
      .waitFor({ timeout: 45000 })
    console.log(await page.locator('#hud').textContent())
  }
  await page.locator('[data-do=restart]').click()
  assert.match(await page.locator('#hud').textContent(), /0 \/ 3/)
  await page.locator('[data-do=stop]').click()
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
