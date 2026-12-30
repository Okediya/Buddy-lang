// Node-only, opt-in offline rendering. The compiler sees only the packaged C++
// translation unit. Never compile or run a program supplied in scene data.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir, endianness } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { crc32, deflateSync } from 'node:zlib'
import { BuddyError } from '../syntax.js'
import { scene } from './scene.js'
import { isPainting, renderPainting } from '../painting.js'

function uint(n) {
  const b = Buffer.alloc(4)
  b.writeUInt32BE(n)
  return b
}
function chunk(type, bytes = Buffer.alloc(0)) {
  const block = Buffer.concat([Buffer.from(type), bytes])
  return Buffer.concat([uint(bytes.length), block, uint(crc32(block))])
}
function png(width, height, pixels, bits = 8, colorType = 2) {
  const header = Buffer.concat([uint(width), uint(height), Buffer.from([bits, colorType, 0, 0, 0])])
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels)),
    chunk('IEND'),
  ])
}

// Keep label sampling independent of RGB noise, anti-aliasing and lens blur.
// The worker skips hidden nodes and joints. Remap its dense IDs to source indices.
function labels({ width, height, objects, camera }, bytes) {
  const count = width * height
  const distances = new DataView(bytes.buffer, bytes.byteOffset + count, count * 4)
  const little = endianness() === 'LE'
  const ids = Buffer.alloc((width + 1) * height)
  const depth = Buffer.alloc((2 * width + 1) * height)
  const bounds = objects.map(() => [width, height, -1, -1])
  for (const object of objects) object.pixels = 0
  let max = 0
  for (let i = 0; i < count; i++) max = Math.max(max, distances.getFloat32(4 * i, little))
  const depthStep = max / 65535
  for (let i = 0; i < count; i++) {
    const index = bytes[i] - 1
    if (index < 0) continue
    const object = objects[index],
      b = bounds[index]
    const x = i % width,
      y = Math.floor(i / width)
    object.pixels++
    b[0] = Math.min(b[0], x)
    b[1] = Math.min(b[1], y)
    b[2] = Math.max(b[2], x)
    b[3] = Math.max(b[3], y)
    ids[i + y + 1] = object.id
    depth.writeUInt16BE(
      Math.max(1, Math.round(distances.getFloat32(4 * i, little) / depthStep)),
      2 * i + y + 1,
    )
  }
  objects.forEach((object, index) => {
    const [x, y, right, bottom] = bounds[index]
    object.box = object.pixels ? [x, y, right - x + 1, bottom - y + 1] : null
  })
  return {
    width,
    height,
    objects,
    camera,
    depthStep,
    ids: png(width, height, ids, 8, 0),
    depth: png(width, height, depth, 16, 0),
  }
}

// Reuse a private binary for a sequence of frames, then remove it with close().
export function createRenderer() {
  let dir, binary
  function close() {
    if (dir) rmSync(dir, { recursive: true, force: true })
    dir = binary = undefined
  }
  function render(source, options, annotate = false) {
    if (isPainting(source)) {
      if (annotate) throw new BuddyError('E_ARGUMENT', 'Geometry labels require a world')
      if (options?.samples !== undefined || options?.time !== undefined)
        throw new BuddyError('E_ARGUMENT', 'Painting renders accept only a width')
      const { width, height, data } = renderPainting(source, options?.width)
      const rows = Buffer.alloc((width * 3 + 1) * height)
      let p = 0,
        q = 0
      for (let y = 0; y < height; y++) {
        q++ // PNG filter byte: none
        for (let x = 0; x < width; x++, p += 4) {
          rows[q++] = data[p]
          rows[q++] = data[p + 1]
          rows[q++] = data[p + 2]
        }
      }
      return png(width, height, rows)
    }
    const spec = scene(source, options, annotate)
    const { width, height, input } = spec
    if (!binary) {
      dir = mkdtempSync(join(tmpdir(), 'buddy-trace-'))
      binary = join(dir, 'trace')
      const cpp = fileURLToPath(new URL('./trace.cpp', import.meta.url))
      const build = spawnSync('c++', ['-std=c++17', '-O3', '-pthread', cpp, '-o', binary], {
        cwd: dir,
        timeout: 60000,
      })
      if (build.status !== 0) {
        close()
        throw new BuddyError(
          'E_COMPILER',
          'Offline rendering requires a C++17 compiler named c++',
          undefined,
          build.stderr?.toString().slice(0, 400),
        )
      }
    }
    const size = height * (width * 3 + 1)
    const total = size + (annotate ? 5 * width * height : 0)
    const run = spawnSync(binary, annotate ? ['--labels'] : [], {
      cwd: dir,
      input,
      timeout: 1800000,
      maxBuffer: total + 65536,
    })
    if (run.status !== 0 || run.stdout?.length !== total)
      throw new BuddyError(
        'E_RENDER',
        run.error?.code === 'ETIMEDOUT'
          ? 'Render exceeded 30 minutes. Reduce resolution or samples.'
          : 'Offline worker failed to render the scene',
      )
    const rgb = png(width, height, run.stdout.subarray(0, size))
    return annotate ? { rgb, ...labels(spec, run.stdout.subarray(size)) } : rgb
  }
  return { render, capture: (source, options) => render(source, options, true), close }
}

export function render(source, options) {
  const renderer = createRenderer()
  try {
    return renderer.render(source, options)
  } finally {
    renderer.close()
  }
}
