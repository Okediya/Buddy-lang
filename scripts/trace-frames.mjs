// Render a deterministic sequence into a new directory. File paths and frame
// counts come from the host command line, never the scene being rendered.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createRenderer } from 'buddy-lang/trace'

const [file, directory, ...params] = process.argv.slice(2)
const [frames = 48, fps = 20, width = 432, samples = 8] = params.map(Number)
if (
  !file ||
  !directory ||
  params.length > 4 ||
  ![frames, fps, width, samples].every(Number.isInteger) ||
  frames < 1 ||
  frames > 3600 ||
  fps < 1 ||
  fps > 120 ||
  (frames - 1) / fps > 600
) {
  console.error('Usage: npm run trace:frames -- FILE NEW_DIRECTORY [frames] [fps] [width] [samples]')
  process.exitCode = 1
} else {
  const renderer = createRenderer()
  try {
    const source = readFileSync(file, 'utf8')
    mkdirSync(directory)
    for (let i = 0; i < frames; i++) {
      const png = renderer.render(source, { width, samples, time: i / fps })
      writeFileSync(join(directory, String(i).padStart(4, '0') + '.png'), png, { flag: 'wx' })
      console.log('Frame ' + (i + 1) + ' of ' + frames)
    }
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  } finally {
    renderer.close()
  }
}
