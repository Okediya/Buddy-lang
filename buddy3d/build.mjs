import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { build } from 'esbuild'
import { packPhoto, packPicture } from '../src/picture.js'
import { sourceGLB } from '../src/asset-glb.js'
import { photoLine } from '../src/photo.js'

const root = 'site-dist/buddy3d/'
const cache = (process.env.BUDDY3D_ASSETS || 'test-output/buddy-depth') + '/'
await mkdir(root, { recursive: true })
const out = (name, bytes) => writeFile(root + name, bytes)
const copy = (src, dest) => copyFile(src, root + dest)
async function checked(name, digest) {
  const bytes = await readFile(cache + name)
  if (createHash('sha256').update(bytes).digest('hex') !== digest)
    throw Error('Unexpected asset ' + name)
  return bytes
}
const model = await checked(
  'model.onnx',
  'fcf51f1b230362b28690bb9d1809bf0431f29cad20534e3f589bd7285547f20d',
)
await out(
  'subject-v1.onnx',
  await checked('u2netp.onnx', '309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8'),
)
const split = Math.ceil(model.length / 2)
await out('depth-v1-a.bin', model.subarray(0, split))
await out('depth-v1-b.bin', model.subarray(split))
for (const [name, hash] of Object.entries({
  'ort.wasm.min.js': '65e09376df69107e881b5c34d2d37aed333a366b6d941073ec518168e269b87d',
  'ort-wasm-simd-threaded.mjs': '30dd851d9c00622940500f71ddd2ff8820c5cb65270816080175b958705385a8',
  'ort-wasm-simd-threaded.wasm': '71aef04959c5c1b6de461b6538e2058e306610034a85aad2742d0c7fd4533fe4',
}))
  await out(name, await checked('package/dist/' + name, hash))
for (const name of ['ORT-LICENSE.txt', 'ORT-NOTICES.txt']) await copy(cache + name, name)
await copy('buddy3d/examples/lake.jpg', 'cover.jpg')
await copy('buddy3d/Apache-2.0.txt', 'Apache-2.0.txt')
await copy('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2', 'inter.woff2')
await copy('node_modules/@fontsource-variable/inter/LICENSE', 'Inter-LICENSE.txt')
await copy('node_modules/lucide/LICENSE', 'Lucide-LICENSE.txt')
await copy('LICENSE', 'Buddy-LICENSE.txt')
for (const name of [
  'mark.svg',
  'studio.css',
  'depth.js',
  'credits.txt',
  'lake.webp',
  'apple.webp',
  'portrait.webp',
  'rove-gt.webp',
])
  await copy('buddy3d/' + name, name)
const apple = await readFile('buddy3d/examples/apple.buddy', 'utf8')
await out('apple.buddy', apple)
await out('apple.buddy3d', packPicture(apple))
await out('apple.glb', sourceGLB(apple))
await out(
  'rove-gt.buddy3d',
  packPicture(await readFile('examples/rove-gt.buddy', 'utf8'), {
    poster: await readFile('buddy3d/examples/rove-gt.png'),
  }),
)
for (const [id, label, suffix] of [
  ['lake', 'Moraine Lake', 'jpg'],
  ['portrait', 'Mona Lisa', 'png'],
]) {
  const grid = await readFile('buddy3d/examples/' + id + '.depth')
  await out(
    id + '.buddy3d',
    packPhoto(photoLine({ label }), await readFile('buddy3d/examples/' + id + '.' + suffix), {
      width: grid.readUInt16LE(0),
      height: grid.readUInt16LE(2),
      map: grid.subarray(4),
    }),
  )
}
await build({
  entryPoints: ['buddy3d/studio.js'],
  bundle: true,
  format: 'esm',
  target: 'es2020',
  minify: true,
  outfile: root + 'studio.js',
})
// Keep previously cached scripts and styles from being paired with new markup.
let page = await readFile('buddy3d/index.html', 'utf8')
for (const name of ['studio.css', 'studio.js']) {
  const version = createHash('sha256')
    .update(await readFile(root + name))
    .digest('hex')
    .slice(0, 12)
  page = page.replace('"' + name + '"', '"' + name + '?v=' + version + '"')
}
await out('index.html', page)
