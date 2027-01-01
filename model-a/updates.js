// Only the same-origin service worker can install a release. No chat content
// is sent with an update check. Keep active conversations in memory.
export function updates(ready, onChange) {
  const sw = navigator.serviceWorker
  const button = document.getElementById('update-check')
  const info = document.getElementById('update-status')
  const report = (text) => {
    info.textContent = text
  }
  if (!sw) {
    report('This browser cannot install offline updates.')
    return Promise.resolve(false)
  }
  let current = sw.controller,
    registration,
    busy = false,
    pending = false,
    checked = 0
  sw.addEventListener('controllerchange', () => {
    if (current && sw.controller && sw.controller !== current) {
      pending = true
      button.disabled = true
      report('New version saved. Start a new chat to use it.')
      onChange()
    }
    current = sw.controller
  })
  function installed(worker) {
    return new Promise((resolve, reject) => {
      function changed() {
        if (worker.state === 'activated') resolve()
        else if (worker.state === 'redundant') reject(Error('Installation failed'))
        else return
        worker.removeEventListener('statechange', changed)
      }
      worker.addEventListener('statechange', changed)
      changed()
    })
  }
  async function check(initial = false) {
    if (busy || pending) return
    busy = true
    button.disabled = true
    checked = Date.now()
    const before = Boolean(current)
    try {
      if (!navigator.onLine && !initial) throw Error('Offline')
      if (!initial) report('Checking for updates…')
      if (!registration) {
        registration = await sw.register('./sw.js', { scope: './', updateViaCache: 'none' })
      } else await registration.update()
      const worker = registration.installing ?? registration.waiting
      if (worker) await installed(worker)
      if (!registration.active) throw Error('No active worker')
      if (!pending)
        report(
          navigator.onLine
            ? 'Automatic updates on. No new version pending.'
            : 'Offline. Updates resume when you reconnect.',
        )
      if (!initial && !before) await ready()
      return true
    } catch {
      if (!pending)
        report(
          navigator.onLine
            ? 'Update unavailable. I’ll try again later.'
            : 'Offline. Updates resume when you reconnect.',
        )
      if (!registration?.active) registration = null
      return Boolean(current)
    } finally {
      busy = false
      button.disabled = pending
    }
  }
  button.onclick = () => check()
  window.addEventListener('online', () => check())
  const whenVisible = () => {
    if (document.visibilityState === 'visible' && navigator.onLine && Date.now() - checked >= 3600000)
      check()
  }
  document.addEventListener('visibilitychange', whenVisible)
  setInterval(whenVisible, 3600000)
  return check(true)
}
