// This page is deliberately outside all offline manifests. Old versions
// cache the app even when the URL has a new query string.
async function refresh() {
  if (!navigator.serviceWorker) return location.replace('../')
  const reg = await navigator.serviceWorker.register('../sw.js', {
    scope: '../',
    updateViaCache: 'none',
  })
  if (!reg.installing && !reg.waiting) await reg.update()
  const worker = reg.installing ?? reg.waiting ?? reg.active
  if (!worker) throw Error('Missing worker')
  await new Promise((resolve, reject) => {
    function changed() {
      if (worker.state === 'activated') resolve()
      else if (worker.state === 'redundant') reject(Error('Install failed'))
      else return
      worker.removeEventListener('statechange', changed)
    }
    worker.addEventListener('statechange', changed)
    changed()
  })
  location.replace('../')
}
refresh().catch(() => {
  document.querySelector('[role="status"]').textContent =
    'I couldn’t verify an update. Reconnect and reload this page, or open your saved version.'
})
