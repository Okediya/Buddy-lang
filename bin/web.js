import { build } from 'esbuild'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createApp } from '../src/app.js'
import { html, escapeHTML as esc } from '../src/web.js'

const style = `
*{box-sizing:border-box}body{margin:0;color:#172047;background:linear-gradient(160deg,#edf4ff,#f9f6ff 75%);min-height:100vh;font:18px/1.55 system-ui,sans-serif}
main{width:min(1100px,90vw);margin:auto;padding:clamp(28px,8vh,120px) 0}
h1,h2{line-height:1.08;letter-spacing:-.045em;margin:0 0 16px;text-wrap:balance}
h1{font-size:clamp(44px,6vw,88px)}h2{font-size:28px}p{overflow-wrap:anywhere;color:#414d6a}
section{padding:clamp(20px,3vw,40px);border-radius:22px;background:white;box-shadow:0 10px 36px #2733680c}
section p:last-child{margin-bottom:0}.buddy-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,var(--minimum)),1fr));gap:20px;margin:36px 0}
button{margin:8px 12px 8px 0;border:none;padding:14px 22px;background:#5234c8;color:white;border-radius:14px;cursor:pointer;font:inherit;font-weight:650}
button:hover{background:#3517b3}button:focus-visible{outline:4px solid #e8800b;outline-offset:4px}button+button{background:#243354}
img,canvas{display:block;max-width:100%;border-radius:16px}canvas{width:100%;height:clamp(280px,52vh,650px)}
[role=status]{font-size:15px;margin-top:8px}h1,h2,button{overflow-wrap:anywhere}
`
export async function web(source, assets = {}) {
  const app = createApp(source)
  const initial = html(app.view(), assets)
  const root = fileURLToPath(new URL('../', import.meta.url))
  const scene = /^\s*scene\s/m.test(source)
  const code = `
    import {mountApp} from './src/web.js'
    ${scene ? "import {mount} from './src/runtime.js'" : ''}
    const {source,assets}=JSON.parse(document.querySelector('#data').textContent)
    mountApp(document.querySelector('main'),source,{assets${scene ? ',mountScene:mount' : ''}})
  `
  const bundle = await build({
    stdin: { contents: code, resolveDir: root },
    format: 'iife',
    bundle: true,
    write: false,
    minify: true,
    loader: { '.ttf': 'dataurl' },
    legalComments: 'inline',
  })
  const data = JSON.stringify({ source, assets }).replaceAll('<', '\\u003c')
  const licenses = [
    'LICENSE',
    ...(scene
      ? [
          'src/fonts/Inter-LICENSE.txt',
          'src/fonts/Fredoka-LICENSE.txt',
          'node_modules/three/LICENSE',
          'node_modules/opentype.js/LICENSE',
          'node_modules/tiny-inflate/LICENSE',
          'node_modules/string.prototype.codepointat/LICENSE-MIT.txt',
        ]
      : []),
  ]
  const resolve = createRequire(import.meta.url).resolve
  const notices = licenses
    .map((path) => {
      if (!path.startsWith('node_modules/')) return readFileSync(root + path, 'utf8')
      const [, pkg, file] = path.split('/')
      const found = resolve
        .paths(pkg)
        .map((dir) => join(dir, pkg, file))
        .find(existsSync)
      if (!found) throw Error('Missing license for ' + pkg)
      return readFileSync(found, 'utf8')
    })
    .join('\n')
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(app.title)}</title><meta name="description" content="${esc(app.description)}">
<style>${style}</style></head><body><main>${initial}</main>
<script type="application/json" id="data">${data}</script>
<script>/*${notices.replaceAll('*/', '* /')}*/\n${bundle.outputFiles[0].text.replace(/<\/script/gi, '<\\/script')}</script></body></html>\n`
}
