import { build } from 'esbuild'
import { mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const output=resolve(process.argv[2]??join(root,'site-dist','4dedit'))
mkdirSync(output,{recursive:true})
copyFileSync(join(root,'4dedit','style.css'),join(output,'style.css'))
writeFileSync(join(output,'index.html'),readFileSync(join(root,'4dedit','index.html'),'utf8').replace('./editor.js','./app.js'))
await build({entryPoints:[join(root,'4dedit','editor.js')],bundle:true,platform:'browser',format:'esm',target:'es2022',minify:true,outfile:join(output,'app.js'),legalComments:'none'})
