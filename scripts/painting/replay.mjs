// Stream 12 seconds of raw, progressive RGBA frames at 24 fps to FFmpeg.
import { readFileSync } from 'node:fs'
import { once } from 'node:events'
import { parsePainting, paintSurface } from '../../src/painting.js'
const nodes = parsePainting(readFileSync(process.argv[2], 'utf8'))
const surface = paintSurface(nodes)
const frames = 24 * 12
let data
for (let frame = 0; frame < frames; frame++) {
  const t = Math.min(1, frame / (24 * 9.5))
  const pos = 1 - (1 - t) ** 1.22
  const end =
    t === 1
      ? nodes.length
      : Math.min(nodes.length, 1 + Math.floor(Math.expm1(pos * Math.log(nodes.length))))
  if (frame <= 24 * 9.5) {
    surface.advance(end)
    data = surface.pixels(nodes[0].grain * Math.max(0, Math.min(1, (t - 0.82) / 0.18)))
  }
  if (!process.stdout.write(data)) await once(process.stdout, 'drain')
}
