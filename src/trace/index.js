// Node-only, opt-in offline rendering. The compiler sees only the packaged C++
// translation unit. Never compile or run a program supplied in scene data.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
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
function png(width, height, pixels) {
  const header = Buffer.concat([uint(width), uint(height), Buffer.from([8, 2, 0, 0, 0])])
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels)),
    chunk('IEND'),
  ])
}

// Reuse a private binary for a sequence of frames, then remove it with close().
export function createRenderer() {
  let dir, binary
  function close() {
    if (dir) rmSync(dir, { recursive: true, force: true })
    dir = binary = undefined
  }
  function render(source, options) {
    if (isPainting(source)) {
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
    const { width, height, input } = scene(source, options)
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
    const run = spawnSync(binary, [], { cwd: dir, input, timeout: 1800000, maxBuffer: size + 65536 })
    if (run.status !== 0 || run.stdout?.length !== size)
      throw new BuddyError(
        'E_RENDER',
        run.error?.code === 'ETIMEDOUT'
          ? 'Render exceeded 30 minutes. Reduce resolution or samples.'
          : 'Offline worker failed to render the scene',
      )
    return png(width, height, run.stdout)
  }
  return { render, close }
}

export function render(source, options) {
  const renderer = createRenderer()
  try {
    return renderer.render(source, options)
  } finally {
    renderer.close()
  }
}
