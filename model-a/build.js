import { chatPlan, compactChat } from 'buddy-lang/chat'
import { build } from 'esbuild'
import { readFileSync as read, writeFileSync as write, mkdirSync, copyFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { codeDataset } from '../scripts/lesson-code.mjs'
const outdir = 'site-dist/model-a'
const output = (name) => join(outdir, name)
mkdirSync(outdir, { recursive: true })
mkdirSync(output('latest'), { recursive: true })
for (const path of ['latest/index.html', 'latest/update.js'])
  copyFileSync('model-a/' + path, output(path))
// Keep the full v1 download available for older clients, outside the offline cache.
copyFileSync('model-a/weights.json', output('weights.json'))
const files = ['index.html', 'style.css', 'buddy.svg']
for (const file of files) copyFileSync('model-a/' + file, output(file))
for (const file of [
  'model-a.buddy',
  'assistant.buddy',
  'context.buddy',
  'dialogue.buddy',
  'answers.buddy',
  'atlas.buddy',
  'lessons.buddy',
  'knowledge.buddy',
]) {
  copyFileSync('examples/chat/' + file, output(file))
  files.push(file)
}
write(output('code.buddy'), codeDataset())
files.push('code.buddy')
for (const name of ['dialogue', 'code', 'answers', 'atlas']) {
  const weights = JSON.parse(read('model-a/' + name + '.json', 'utf8'))
  if (
    createHash('sha256')
      .update(read(output(name + '.buddy')))
      .digest('hex') !== weights.sourceHash
  )
    throw Error(name + ' training changed. Rebuild the matching chat weights.')
  copyFileSync('model-a/' + name + '.json', output(name + '.json'))
  files.push(name + '.json')
}
copyFileSync('examples/ml/relations.buddy', output('relations.buddy'))
files.push('relations.buddy')
const contextPlan = chatPlan(read('examples/chat/context.buddy', 'utf8'))
const contextModel = JSON.parse(read('model-a/context.json', 'utf8'))
if (
  contextPlan.network !== contextModel.network ||
  contextPlan.rows.length !== contextModel.examples ||
  JSON.stringify(contextPlan.inputs) !== JSON.stringify(contextModel.inputs)
)
  throw new Error('Context source and weights do not match')
copyFileSync('model-a/context.json', output('context.json'))
files.push('context.json')
copyFileSync(
  'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
  output('inter.woff2'),
)
files.push('inter.woff2')
const notices = ['LICENSE', 'src/fonts/Inter-LICENSE.txt', 'model-a/wordnet-license.txt']
const packName = 'english-v1.bin'
const pack = read('model-a/' + packName)
const nouns = read('model-a/nouns-v1.bin')
const atlas = read('model-a/atlas-v1.bin')
write(output('atlas-v1.bin'), atlas)
copyFileSync('model-a/atlas-sources.txt', output('atlas-sources.txt'))
files.push('atlas-v1.bin', 'atlas-sources.txt')
write(output('nouns-v1.bin'), nouns)
files.push('nouns-v1.bin')
files.push(packName)
write(output(packName), pack)
write(output('licenses.txt'), notices.map((f) => read(f, 'utf8')).join('\n\n'))
// The client builds its indexes from the offline copy of the Buddy training file.
const plan = chatPlan(read('examples/chat/model-a.buddy', 'utf8'))
const model = JSON.parse(read('model-a/weights.json', 'utf8'))
if (
  plan.rows.length !== model.examples ||
  plan.network !== model.network ||
  JSON.stringify(plan.inputs) !== JSON.stringify(model.inputs) ||
  JSON.stringify(plan.outputs) !== JSON.stringify(model.outputs)
)
  throw new Error('Model A source and weights do not match')
write(output('compact.json'), JSON.stringify(compactChat(model, 6)) + '\n')
files.push('compact.json')
const entries = ['app.js']
await build({
  entryPoints: entries.map((n) => 'model-a/' + n),
  outdir,
  bundle: true,
  define: {
    MODEL_INTEGRITY: JSON.stringify(
      Object.fromEntries(
        files
          .filter((name) => /\.(json|buddy)$/.test(name))
          .map((name) => [
            name,
            'sha256-' +
              createHash('sha256')
                .update(read(output(name)))
                .digest('base64'),
          ]),
      ),
    ),
    ENGLISH_DIGEST: JSON.stringify(createHash('sha256').update(pack).digest('hex')),
    ENGLISH_BYTES: String(pack.length),
    ENGLISH_FILE: JSON.stringify(packName),
    NOUN_DIGEST: JSON.stringify(createHash('sha256').update(nouns).digest('hex')),
    NOUN_BYTES: String(nouns.length),
    ATLAS_DIGEST: JSON.stringify(createHash('sha256').update(atlas).digest('hex')),
    ATLAS_BYTES: String(atlas.length),
  },
  format: 'esm',
  minify: true,
  target: 'es2022',
  loader: { '.buddy': 'text' },
})
files.push(...entries, 'licenses.txt')
// A first visit can load HTML before the CDN has invalidated its scripts.
// Give the HTML's two build-dependent links content-specific URLs as well.
let html = read(output('index.html'), 'utf8')
for (const file of ['app.js', 'style.css']) {
  const id = createHash('sha256')
    .update(read(output(file)))
    .digest('hex')
    .slice(0, 20)
  html = html.replace('./' + file + '"', './' + file + '?v=' + id + '"')
}
write(output('index.html'), html)
const hash = createHash('sha256')
const manifest = files.map((file) => {
  const body = read(output(file))
  hash.update(file).update(body)
  return [
    file === 'index.html' ? './' : file,
    'sha256-' + createHash('sha256').update(body).digest('base64'),
  ]
})
const service = read('model-a/sw.js', 'utf8')
hash.update(service)
write(
  output('sw.js'),
  service
    .replace('__REVISION__', hash.digest('hex').slice(0, 20))
    .replace('__FILES__', JSON.stringify(manifest)),
)
console.log('Built Model A in ' + outdir)
