// Save an offline still from a .buddy file using the direct WebGL 2 backend.
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { readFile, writeFile } from 'node:fs/promises'
import { parse } from '../src/language.js'
const [input, output, az, el] = process.argv.slice(2)
if (!input || !output) throw Error('Usage node scripts/still.mjs world.buddy render.png [angle] [pitch]')
const source = await readFile(input, 'utf8')
const [w] = parse(source)
const angle = Number(az ?? w.angle ?? 26),
  pitch = Number(el ?? w.pitch ?? 26)
if (!Number.isFinite(angle) || !Number.isFinite(pitch)) throw Error('Provide numeric angles in degrees')
const bundle = await build({
  entryPoints: ['src/native.js'],
  bundle: true,
  globalName: 'Buddy',
  format: 'iife',
  write: false,
})
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 3840, height: 2160 } })
  await page.context().setOffline(true)
  await page.setContent('<style>body{margin:0}canvas{width:100vw;height:100vh}</style><canvas></canvas>')
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  const data = await page.evaluate(
    ({ source, angle, pitch }) => {
      const stage = new Buddy.NativeStage(document.querySelector('canvas'))
      stage.load(source)
      stage.angle = angle
      stage.pitch = pitch
      stage.render()
      const result = stage.canvas.toDataURL('image/png')
      if (stage.gl.getError() || !result.startsWith('data:image/png;base64,'))
        throw Error('Failed to render at 4K')
      stage.destroy()
      return result.split(',')[1]
    },
    { source, angle, pitch },
  )
  await writeFile(output, Buffer.from(data, 'base64'), { flag: 'wx' })
  console.log('Saved 3840 × 2160', output)
} finally {
  await browser.close()
}
