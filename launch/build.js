import { build } from 'esbuild'
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
const root = 'site-dist'
mkdirSync(root, { recursive: true })
const read = (file) => readFileSync(file, 'utf8')
const version = JSON.parse(read('package.json')).version
const pkg = process.env.BUDDY_REGISTRY === '0' ? 'github:Okediya/Buddy-lang#v' + version : 'buddy-lang'
writeFileSync(join(root, 'index.html'), read('launch/index.html').replaceAll('%package%', pkg))
for (const name of ['grove.webp', 'social.png', 'buddy-lang.mp4', 'captions.vtt']) {
  const p = 'launch/assets/' + name
  if (existsSync(p)) copyFileSync(p, join(root, name))
}
copyFileSync('mark.svg', join(root, 'mark.svg'))
copyFileSync(
  'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
  join(root, 'inter.woff2'),
)
copyFileSync('launch/site.css', join(root, 'site.css'))
const notices = [
  'LICENSE',
  'src/fonts/Fredoka-LICENSE.txt',
  'src/fonts/Inter-LICENSE.txt',
  ...[
    'three/LICENSE',
    'opentype.js/LICENSE',
    'tiny-inflate/LICENSE',
    'string.prototype.codepointat/LICENSE-MIT.txt',
    'lucide/LICENSE',
  ].map((x) => 'node_modules/' + x),
]
writeFileSync(join(root, 'licenses.txt'), notices.map(read).join('\n'))
await build({
  entryPoints: ['launch/site.js', 'launch/link.js', 'src/trainer.js'],
  bundle: true,
  minify: true,
  outbase: 'launch',
  entryNames: '[name]',
  assetNames: '[name]-[hash]',
  outdir: root,
  format: 'esm',
  target: 'es2022',
  loader: { '.ttf': 'file', '.buddy': 'text' },
  define: { PACKAGE_SPEC: JSON.stringify(pkg === 'buddy-lang' ? pkg + '@' + version : pkg) },
})
console.log('Built /buddy-lang/ using', pkg)
