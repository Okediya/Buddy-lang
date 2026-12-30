// Only this subdirectory's public assets. Includes the network weights.
const prefix = 'buddy-model-a-'
const version = prefix + '__REVISION__'
const urls = __FILES__.map((path) => new URL(path, self.registration.scope).href)
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(version)
      await cache.addAll(urls.map((url) => new Request(url, { cache: 'no-cache' })))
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
    (async () => (await (await caches.open(version)).match(url.href)) || fetch(request))(),
  )
})
