// Build an offline viewer for the supplied gravity experiment. Only the preview
// maps are colourised. Training and the downloadable labels use the original PNGs.
import { readFileSync as read, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { inflateSync, deflateSync, crc32 } from 'node:zlib'
const [, , data, training, film, destination] = process.argv
if (!destination) throw new Error('Use view.mjs DATA TRAINING FILM OUTPUT.html')
const template = read(new URL('./viewer.html', import.meta.url), 'utf8')
const report = JSON.parse(read(join(training, 'report.json')))
const rows = (path, name) =>
  read(join(path, name + '.jsonl'), 'utf8')
    .trim()
    .split('\n')
    .map((row) => JSON.parse(row))
const bytes = (x) => x.toString('base64')
function uint(n) {
  const b = Buffer.alloc(4)
  b.writeUInt32BE(n)
  return b
}
function chunk(key, data = Buffer.alloc(0)) {
  const block = Buffer.concat([Buffer.from(key), data])
  return Buffer.concat([uint(data.length), block, uint(crc32(block))])
}
const idColors = [
  [6, 15, 28],
  [255, 85, 31],
  [72, 107, 119],
  [23, 48, 56],
  [30, 183, 172],
  [239, 218, 165],
  [205, 142, 213],
  [96, 144, 235],
]
// Palette PNGs keep the interactive overlays small, including mobile use.
function preview(png, step) {
  const width = png.readUInt32BE(16),
    height = png.readUInt32BE(20)
  if (!width || !height || width > 4096 || height > 4096) throw new Error('Bad preview dimensions')
  const pixels = inflateSync(png.subarray(41, 41 + png.readUInt32BE(33)), {
    maxOutputLength: (width * 2 + 1) * height,
  })
  const w = Math.min(288, width),
    h = Math.round((height * w) / width)
  const out = Buffer.alloc((w + 1) * h)
  const depth = step !== undefined
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const offset =
        Math.floor(((y + 0.5) * height) / h) * (1 + (depth ? 2 : 1) * width) +
        1 +
        Math.floor(((x + 0.5) * width) / w) * (depth ? 2 : 1)
      const id = depth ? pixels.readUInt16BE(offset) * step : pixels[offset]
      out[y * (w + 1) + x + 1] = depth
        ? Math.max(0, Math.min(63, Math.round((19 - id) * 7)))
        : id % idColors.length
    }
  const colors = depth
    ? Array.from({ length: 64 }, (_, i) => [9 + i * 3.78, 26 + i * 3.58, 56 + i * 3.1])
    : idColors
  const head = Buffer.concat([uint(w), uint(h), Buffer.from([8, 3, 0, 0, 0])])
  return bytes(
    Buffer.concat([
      png.subarray(0, 8),
      chunk('IHDR', head),
      chunk('PLTE', Buffer.from(colors.flat())),
      chunk('IDAT', deflateSync(out)),
      chunk('IEND'),
    ]),
  )
}
const table = rows(data, 'frames')
const { settings } = JSON.parse(read(join(data, 'manifest.json')))
const runs = report.observations.map((o) => {
  const { id } = o
  if (!/^[a-z][a-z0-9-]*$/.test(id)) throw new Error('Bad ID')
  const hero = id === 'earth',
    root = hero ? film : data
  const frames = (hero ? rows(film, 'frames') : table).filter((f) => f.id === id)
  const file = (name) => read(join(root, id, name))
  const fps = hero ? JSON.parse(read(join(film, 'manifest.json'))).settings.fps : settings.fps
  const capture = frames.map((f) => {
    const suffix = '-' + String(f.frame).padStart(4, '0') + '.png'
    const { height, velocityY, box } = f.objects[0]
    return {
      height,
      velocityY,
      box,
      ids: preview(file('ids' + suffix)),
      depth: preview(file('depth' + suffix), f.depthStep),
    }
  })
  return {
    ...o,
    video: bytes(file('clip.mp4')),
    source: file('program.buddy').toString(),
    sound: file('sound.buddy').toString(),
    fps,
    capture,
  }
})
const payload = { runs, summary: report.summary, model: read(join(training, 'gravity.buddy'), 'utf8') }
writeFileSync(
  destination,
  template.replace(/\/\*BUDDY_DATA\*\/\s*null/, () =>
    JSON.stringify(payload).replaceAll('<', '\\u003c'),
  ),
  { flag: 'wx' },
)
