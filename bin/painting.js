import { build } from 'esbuild'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parsePainting } from '../src/painting.js'
import { escapeHTML } from '../src/web.js'

// The page contains program text and a generic renderer. No pre-rendered surface.
export async function paintingPage(source) {
  const [header] = parsePainting(source)
  const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
  const js = await build({
    entryPoints: [fileURLToPath(new URL('../src/painting-player.js', import.meta.url))],
    bundle: true,
    format: 'iife',
    minify: true,
    write: false,
  })
  const page = read('../src/painting.html')
  const fields = {
    title: escapeHTML(header.label),
    source: JSON.stringify(source).replaceAll('<', '\\u003c'),
    script: js.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'),
    license: read('../LICENSE').replaceAll('*/', '* /'),
  }
  return page.replace(/%(title|source|script|license)%/g, (_, key) => fields[key])
}
