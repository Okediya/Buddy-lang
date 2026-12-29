// Render the real Buddy Stage with a fixed clock, without a server or network requests.
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { readFileSync } from 'node:fs'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { parse } from '../src/language.js'
const [input, output, seconds = '12', mode] = process.argv.slice(2)
const direct = mode === '--native'
const fps = 24,
  count = Math.round(Number(seconds) * fps)
if (
  (mode !== undefined && !direct) ||
  !input ||
  !output ||
  !Number.isSafeInteger(count) ||
  count < 1 ||
  count > fps * 600
)
  throw Error('Usage node scripts/capture.mjs scene.buddy file.mp4 [seconds up to 600] [--native]')
const source = readFileSync(input, 'utf8')
parse(source)
const { outputFiles } = await build({
  stdin: {
    contents: `${direct ? "import {NativeStage as Stage} from './src/native.js'" : "import {Stage,ready} from './src/runtime.js'"}
window.start=async source=>{
 ${direct ? '' : 'await ready'}
 const stage=new Stage(document.querySelector('canvas'))
 stage.load(source)
 ${direct ? '' : 'stage.play(true)'}
 window.frame=(i,fps)=>{
  stage.tick(i/fps,1/fps)
  stage.render()
  return stage.canvas.toDataURL('image/jpeg',.98).split(',')[1]
 }
}`,
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  minify: true,
  loader: { '.ttf': 'dataurl' },
})
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader'],
})
let encoder
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
  await page.context().setOffline(true)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.setContent('<style>*{margin:0}canvas{width:100vw;height:100vh}</style><canvas></canvas>')
  await page.addScriptTag({ content: outputFiles[0].text })
  await page.evaluate((source) => window.start(source), source)
  encoder = spawn(
    'ffmpeg',
    [
      '-n',
      '-v',
      'error',
      '-f',
      'image2pipe',
      '-vcodec',
      'mjpeg',
      '-framerate',
      String(fps),
      '-i',
      'pipe:0',
      '-an',
      '-c:v',
      'libx264',
      '-threads',
      '2',
      '-preset',
      'veryfast',
      '-crf',
      '16',
      '-vf',
      'scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p',
      '-colorspace',
      'bt709',
      '-color_trc',
      'bt709',
      '-color_primaries',
      'bt709',
      '-movflags',
      '+faststart',
      output,
    ],
    { stdio: ['pipe', 'inherit', 'inherit'] },
  )
  const done = once(encoder, 'close')
  encoder.stdin.on('error', (e) => errors.push(e.message))
  for (let i = 0; i < count; i++) {
    const b64 = await page.evaluate(([i, fps]) => window.frame(i, fps), [i, fps])
    if (errors.length || encoder.exitCode !== null) throw Error(errors.join('\n') || 'Encoder exited')
    if (!encoder.stdin.write(Buffer.from(b64, 'base64'))) await once(encoder.stdin, 'drain')
    if (i % 24 === 0) console.log(i, '/', count, new Date().toISOString())
  }
  encoder.stdin.end()
  if ((await done)[0] !== 0) throw Error('FFmpeg failed')
} finally {
  encoder?.stdin.end()
  await browser.close()
}
