import { topicFeatures } from './meaning.js'
import { chatPlan, words, compactChat } from 'buddy-lang/chat'
import { build } from 'esbuild'
import { readFileSync as read, writeFileSync as write, mkdirSync, copyFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
const outdir = 'site-dist/model-a'
const output = (name) => join(outdir, name)
mkdirSync(outdir, { recursive: true })
// Keep the full v1 download available for older clients, outside the offline cache.
copyFileSync('model-a/weights.json', output('weights.json'))
const files = ['index.html', 'style.css', 'buddy.svg']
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
// Distribute only the wording of the public questions in the matcher.
const plan = chatPlan(read('examples/chat/model-a.buddy', 'utf8'))
const model = JSON.parse(read('model-a/weights.json', 'utf8'))
if (
  plan.rows.length !== model.examples ||
  plan.network !== model.network ||
  JSON.stringify(plan.inputs) !== JSON.stringify(model.inputs) ||
  JSON.stringify(plan.outputs) !== JSON.stringify(model.outputs)
)
  throw new Error('Model A source and weights do not match')
const questions = plan.nodes.slice(1).map((n) => words(n.label).join(' '))
write(output('compact.json'), JSON.stringify(compactChat(model, 6)) + '\n')
files.push('compact.json')
const entries = ['app.js']
await build({
  entryPoints: entries.map((n) => 'model-a/' + n),
  outdir,
  define: {
    MODEL_A_TOPICS: JSON.stringify(topicFeatures(plan.nodes)),
    MODEL_A_QUESTIONS: JSON.stringify(questions),
  },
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
