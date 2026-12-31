// Only this subdirectory's public assets. Includes the network weights.
const prefix = 'buddy-model-a-'
const version = prefix + '__REVISION__'
const urls = __FILES__.map((path) => new URL(path, self.registration.scope).href)
// Public weight downloads use portable JSON. Store the large base64 field
// as raw bytes on device and restore the same JSON for offline downloads.
const weightFiles = urls.filter((url) => /\/(?:compact|context)\.json$/.test(url))
// Keep the downloadable training sources available offline. Older browsers
// can store these as plain text and still fit the same cache budget.
const sources =
  typeof CompressionStream === 'function' && typeof DecompressionStream === 'function'
    ? urls.filter((url) => url.endsWith('.buddy'))
    : []
async function storeSource(cache, url) {
  const response = await fetch(url, { cache: 'no-cache' })
  if (!response.ok) throw new Error('Could not cache the training file')
  const compressed = response.body.pipeThrough(new CompressionStream('gzip'))
  await cache.put(url, new Response(compressed, { headers: { 'X-Buddy-Source': 'gzip' } }))
}
async function pack(cache, url) {
  const response = await fetch(url, { cache: 'no-cache' })
  if (!response.ok) throw new Error('Could not cache the model')
  const model = await response.json()
  const bytes = Uint8Array.from(atob(model.weights), (c) => c.charCodeAt(0))
  model.weights = ''
  await cache.put(url, new Response(new Blob([JSON.stringify(model), '\n', bytes])))
}
async function restore(response) {
  const data = new Uint8Array(await response.arrayBuffer())
  const newline = data.indexOf(10)
  const model = JSON.parse(new TextDecoder().decode(data.subarray(0, newline)))
  let raw = ''
  for (let i = newline + 1; i < data.length; i += 8192)
    raw += String.fromCharCode(...data.subarray(i, i + 8192))
  model.weights = btoa(raw)
  return new Response(JSON.stringify(model) + '\n', { headers: { 'Content-Type': 'application/json' } })
}
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(version)
      const assets = urls.filter((url) => !weightFiles.includes(url) && !sources.includes(url))
      await Promise.all([
        cache.addAll(assets.map((url) => new Request(url, { cache: 'no-cache' }))),
        ...weightFiles.map((url) => pack(cache, url)),
        ...sources.map((url) => storeSource(cache, url)),
      ])
      await self.skipWaiting()
    })(),
  )
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith(prefix) && key !== version) await caches.delete(key)
      await self.clients.claim()
    })(),
  )
})
self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  url.search = ''
  if (!urls.includes(url.href)) return
  event.respondWith(
    (async () => {
      const cached = await (await caches.open(version)).match(url.href)
      if (!cached) return fetch(request)
      if (cached.headers.get('X-Buddy-Source') === 'gzip')
        return new Response(cached.body.pipeThrough(new DecompressionStream('gzip')), {
          headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': 'attachment' },
        })
      return weightFiles.includes(url.href) ? restore(cached) : cached
    })(),
  )
})
