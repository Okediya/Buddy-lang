import { build } from 'esbuild'
import { readFileSync as read, writeFileSync as write, mkdirSync, copyFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
const outdir = 'site-dist/model-a'
const output = (name) => join(outdir, name)
mkdirSync(outdir, { recursive: true })
const files = ['index.html', 'style.css', 'buddy.svg', 'weights.json']
for (const file of files) copyFileSync('model-a/' + file, output(file))
for (const file of ['model-a.buddy', 'assistant.buddy']) {
  copyFileSync('examples/chat/' + file, output(file))
  files.push(file)
}
copyFileSync(
  'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
  output('inter.woff2'),
)
files.push('inter.woff2')
const notices = ['LICENSE', 'src/fonts/Inter-LICENSE.txt']
write(output('licenses.txt'), notices.map((f) => read(f, 'utf8')).join('\n\n'))
const entries = ['app.js']
await build({
  entryPoints: entries.map((n) => 'model-a/' + n),
  outdir,
  bundle: true,
  format: 'esm',
  minify: true,
  target: 'es2022',
  loader: { '.buddy': 'text' },
})
files.push(...entries, 'licenses.txt')
const hash = createHash('sha256')
for (const file of files) hash.update(file).update(read(output(file)))
const service = read('model-a/sw.js', 'utf8')
hash.update(service)
write(
  output('sw.js'),
  service
    .replace('__REVISION__', hash.digest('hex').slice(0, 20))
    .replace('__FILES__', JSON.stringify(files.map((f) => (f === 'index.html' ? './' : f)))),
)
console.log('Built Model A in ' + outdir)
