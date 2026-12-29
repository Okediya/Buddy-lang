import { build } from 'esbuild'
import { mkdirSync, readFileSync as read, writeFileSync } from 'node:fs'
const gt = process.argv.includes('--gt')
const ripple = process.argv.includes('--ripple')
const entry = gt ? 'studio/gt' : ripple ? 'studio/ripple' : 'studio/index'
const result = await build({
  metafile: true,
  entryPoints: [entry + '.js'],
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
const page = read(entry + '.html', 'utf8')
  .replace('LOGODATA', () => read('mark.svg', 'utf8'))
  .replace(
    'INTERDATA',
    read('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2', 'base64'),
  )
  .replace('STUDIOJS', () => script.replace(/<\/script/gi, '<\\/script'))
mkdirSync('offline', { recursive: true })
writeFileSync(gt ? 'offline/ROVE-GT.html' : ripple ? 'offline/Ripple.html' : 'offline/Medusa.html', page)
