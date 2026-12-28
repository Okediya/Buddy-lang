import { defineConfig } from 'vite'
import { build } from 'esbuild'
import { readFileSync } from 'node:fs'

function notices(paths) {
  return paths.map((path) => readFileSync(path, 'utf8')).join('\n')
}
const runtimeLicenses = notices([
  'LICENSE',
  'src/fonts/Fredoka-LICENSE.txt',
  'src/fonts/Inter-LICENSE.txt',
  'node_modules/three/LICENSE',
  'node_modules/opentype.js/LICENSE',
  'node_modules/tiny-inflate/LICENSE',
  'node_modules/string.prototype.codepointat/LICENSE-MIT.txt',
])
const editorLicenses = runtimeLicenses + '\n' + notices(['node_modules/lucide/LICENSE'])

export default defineConfig(({ mode }) => ({
  base: './',
  build:
    mode === 'offline'
      ? {
          assetsInlineLimit: Infinity,
          outDir: 'offline',
          rollupOptions: { output: { inlineDynamicImports: true } },
        }
      : {},
  plugins: [
    {
      name: 'standalone-player',
      resolveId(id) {
        if (id === 'virtual:buddy-lang-player') return '\0' + id
      },
      async load(id) {
        if (id !== '\0virtual:buddy-lang-player') return
        const result = await build({
          entryPoints: ['src/player.js'],
          bundle: true,
          minify: true,
          write: false,
          loader: { '.ttf': 'dataurl' },
          metafile: true,
        })
        Object.keys(result.metafile.inputs)
          .filter((x) => x.startsWith('src/'))
          .forEach((x) => this.addWatchFile(x.split('?')[0]))
        return (
          'export default ' +
          JSON.stringify('/*\n' + runtimeLicenses + '\n*/\n' + result.outputFiles[0].text)
        )
      },
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'licenses.txt', source: editorLicenses })
      },
    },
  ],
}))
