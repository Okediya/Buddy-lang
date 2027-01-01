import { build } from 'esbuild'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { compileNano } from '../src/nano.js'

// Model bytes never become executable source, including in an offline file.
export async function nanoPage(model) {
  compileNano(model)
  const relative = (file) => new URL(file, import.meta.url)
  const read = (file) => readFile(relative(file), 'utf8')
  const [html, styles, icon, worker, app, license] = await Promise.all([
    read('nano/index.html'),
    read('nano/style.css'),
    readFile(relative('../model-a/buddy.svg')),
    ...['worker', 'app'].map((name) =>
      build({
        entryPoints: [fileURLToPath(relative('nano/' + name + '.js'))],
        bundle: true,
        format: 'iife',
        write: false,
        minify: true,
        target: 'es2022',
        legalComments: 'none',
      }).then((result) => result.outputFiles[0].text),
    ),
    read('../LICENSE'),
  ])
  const values = {
    styles,
    icon: 'data:image/svg+xml;base64,' + icon.toString('base64'),
    worker,
    app,
    data: JSON.stringify(model).replaceAll('<', '\\u003c'),
    license: license.replaceAll('<', '&lt;'),
  }
  return html.replace(/\{\{(\w+)\}\}/g, (_, key) => values[key])
}
