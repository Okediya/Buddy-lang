// Render an offline edit with the same fixed-clock Chromium pipeline as capture.mjs.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createHash } from 'node:crypto'
import { chromium } from 'playwright-core'
import { recording } from '../../examples/reality/recording.mjs'

const [root, output, ...times] = process.argv.slice(2)
if (!root || !output) throw Error('See scripts/gravity/README.md for the required experiment files')
if (times.some((t) => !/^\d+(?:\.\d+)?$/.test(t) || +t >= 64))
  throw Error('Review times must be in seconds, from 0 up to but excluding 64.')
const file = (name) => join(root, name)
const read = (name) => readFileSync(file(name), 'utf8')
const json = (name) => JSON.parse(read(name))
const asset = (name) => readFileSync(name).toString('base64')
const meta = {
  study: json('training/report.json'),
  real: json('predictions/measurements.json'),
  paths: read('predictions/trajectory.buddy')
    .trim()
    .split('\n')
    .filter((x) => x.startsWith('sample '))
    .map((s) => [0, ...s.split(' -> ')[0].split(' ').slice(1).map(Number)]),
  font: asset(process.env.SERIF || '/usr/share/fonts/opentype/urw-base35/P052-Roman.otf'),
  italic: asset(process.env.ITALIC || '/usr/share/fonts/opentype/urw-base35/P052-Italic.otf'),
  sans: asset('src/fonts/Inter.ttf'),
}
// The film names the recording's author and labels the two experiments on screen.
const digest = createHash('sha256')
  .update(readFileSync(file('footage.mp4')))
  .digest('hex')
if (
  digest !== '988f64ac19350b4781be0886df144dc24a78f3dd3691108abc5a8daa2b7c6cd0' ||
  digest !== meta.real.videoSha256 ||
  !meta.real.frozen?.length ||
  meta.real.centers.length !== 17 ||
  meta.paths.length !== 320 ||
  meta.paths.some((row) => row.length !== 17 || !row.every(Number.isFinite)) ||
  meta.study.observations.length !== 12 ||
  meta.study.observations.some(({ id }) => !/^[a-z][a-z0-9-]{0,47}$/.test(id))
)
  throw Error('Use the original recording and both studies listed in scripts/gravity/README.md.')
const { images } = recording(file('footage.mp4'))
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: ['--disable-gpu', '--disable-dev-shm-usage'],
})
let encoder
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
  await page.route('**/*', (r) => r.abort())
  page.on('pageerror', console.error)
  await page.setContent('<canvas width="1920" height="1080"></canvas>')
  await page.addScriptTag({ content: readFileSync('scripts/gravity/edit.js', 'utf8') })
  await page.evaluate((m) => start(m), meta)
  const names = { orb: 'orb.png', mark: 'mark.png' }
  for (let i = 0; i < 72; i++) {
    const n = String(i).padStart(4, '0') + '.png'
    names['hero' + i] = 'film/earth/rgb-' + n
    if (i === 12) for (const k of ['ids', 'depth']) names[k] = 'film/earth/' + k + '-' + n
  }
  for (const [j, entry] of meta.study.observations.entries())
    for (let i = 0; i < 21; i++)
      names['v' + j + '_' + i] = 'data/' + entry.id + '/rgb-' + String(i).padStart(4, '0') + '.png'
  const shots = Object.entries(names)
  while (shots.length) {
    const batch = shots.splice(0, 12).map(([key, name]) => [key, asset(file(name))])
    await page.evaluate((b) => pictures(b), batch)
  }
  for (const [i, { data, width, height }] of images.entries())
    await page.evaluate((args) => movieFrame(...args), [i, width, height, data.toString('base64')])
  await page.evaluate(() => prepare())
  const get = async (time) => Buffer.from(await page.evaluate((t) => draw(t), time), 'base64')
  if (times.length) {
    for (const t of times) writeFileSync(join(output, t + '.jpg'), await get(+t))
  } else {
    const music = existsSync(file('Gravity.wav'))
    const effects = ['-i', file('foley.wav')]
    const sound = music
      ? [
          ...effects,
          '-i',
          file('Gravity.wav'),
          '-filter_complex',
          '[2:a]volume=0.87,afade=t=out:st=62:d=1.8[score];[1:a]volume=0.65[fx];[score][fx]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.94:level=false:latency=1[mix]',
          '-map',
          '0:v',
          '-map',
          '[mix]',
        ]
      : [...effects, '-af', 'apad=whole_dur=64']
    encoder = spawn(
      'ffmpeg',
      [
        '-v',
        'error',
        '-n',
        '-f',
        'image2pipe',
        '-framerate',
        '30',
        '-c:v',
        'mjpeg',
        '-i',
        'pipe:0',
        ...sound,
        '-c:v',
        'libx264',
        '-crf',
        '16',
        '-preset',
        'veryfast',
        '-threads',
        '2',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-ar',
        '48000',
        '-movflags',
        '+faststart',
        '-metadata',
        'title=Can AI learn gravity from code? | Buddy Lang',
        '-metadata',
        'comment=Classroom footage cropped, slowed and annotated. Loo Kang Wee, Tracker Video Analysis, Bouncing Ball (2012). https://www.compadre.org/Portal/items/detail.cfm?ID=11705 / https://creativecommons.org/licenses/by/3.0/',
        output,
      ],
      { stdio: ['pipe', 'ignore', 'inherit'] },
    )
    const done = once(encoder, 'close')
    encoder.stdin.on('error', (e) => console.error(e.message))
    for (let frame = 0; frame < 1920; frame++) {
      const data = await get(frame / 30)
      if (encoder.exitCode !== null) throw Error('FFmpeg stopped')
      if (!encoder.stdin.write(data)) await once(encoder.stdin, 'drain')
      if (frame % 120 === 0) console.log(frame / 30, 's', new Date().toISOString())
    }
    encoder.stdin.end()
    if ((await done)[0] !== 0) throw Error('FFmpeg failed')
  }
} finally {
  encoder?.stdin.end()
  await browser.close()
}
