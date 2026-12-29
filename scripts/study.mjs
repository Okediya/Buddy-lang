import { build } from 'esbuild'
import { mkdirSync, readFileSync as read, writeFileSync } from 'node:fs'
const result = await build({
  metafile: true,
  entryPoints: ['studio/index.js'],
  bundle: true,
  write: false,
  loader: { '.ttf': 'dataurl', '.buddy': 'text' },
  minify: true,
})
if (Object.keys(result.metafile.inputs).some((p) => p.includes('node_modules/three/')))
  throw Error('The direct renderer must be independent from Three.js')
const licenses = [
  'LICENSE',
  ...['lucide/LICENSE', '@fontsource-variable/inter/LICENSE'].map((p) => 'node_modules/' + p),
]
  .map((p) => read(p, 'utf8'))
  .join('\n')
const script = '/*\n' + licenses + '\n*/\n' + result.outputFiles[0].text
const page = read('studio/index.html', 'utf8')
  .replace('LOGODATA', () => read('mark.svg', 'utf8'))
  .replace(
    'INTERDATA',
    read('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2', 'base64'),
  )
  .replace('STUDIOJS', () => script.replace(/<\/script/gi, '<\\/script'))
mkdirSync('offline', { recursive: true })
writeFileSync('offline/Medusa.html', page)
