import { readFileSync, writeFileSync } from 'node:fs'
const read = (path) => readFileSync(new URL('../offline/' + path, import.meta.url), 'utf8')
const html = read('index.html')
  .replace(
    /href="(\.\/assets\/mark-[^"]+\.svg)"/,
    (_, file) => 'href="data:image/svg+xml;base64,' + Buffer.from(read(file)).toString('base64') + '"',
  )
  .replace(
    /<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/,
    (_, file) => '<style>' + read(file) + '</style>',
  )
  .replace(
    /<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/,
    (_, file) =>
      '<script type="module">/*\n' +
      read('licenses.txt') +
      '\n*/\n' +
      read(file).replace(/<\/script/gi, '<\\/script') +
      '</script>',
  )
if (html.includes('./assets/')) throw Error('Offline build still references external assets')
writeFileSync('offline/Buddy-Lang.html', html)
