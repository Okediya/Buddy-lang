import { englishReader } from './english.js'

// Separate from the default app cache. Only the user's click makes a request.
const cacheName = 'buddy-english-v1'
const url = new URL(ENGLISH_FILE, document.baseURI).href
const size = (ENGLISH_BYTES / 1000000).toFixed(1) + ' MB'
async function decode(buffer) {
  if (buffer.byteLength !== ENGLISH_BYTES) throw Error('Wrong pack size')
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', buffer))
  if (Array.from(digest, (x) => x.toString(16).padStart(2, '0')).join('') !== ENGLISH_DIGEST)
    throw Error('Incomplete pack')
  const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'))
  return englishReader(await new Response(stream).json())
}

export async function englishControls(app) {
  const el = (id) => document.getElementById(id)
  const toggle = el('english-toggle'),
    status = el('english-status'),
    shortcut = el('english-open')
  const label = shortcut.querySelector('span')
  const show = () => {
    const dialog = el('options')
    if (!dialog.open) dialog.showModal()
    toggle.scrollIntoView({ block: 'nearest' })
    toggle.focus()
  }
  shortcut.onclick = show
  let enabled = false
  function render(note) {
    label.textContent = enabled ? 'English pack installed' : 'English pack · ' + size
    status.textContent =
      note ||
      (enabled
        ? 'Ready offline. Try “Define glacier” or “What does trunk mean in a car?”'
        : 'Adds definitions and related words for 76,883 English words. Model A uses nearby words to rank possible meanings.')
    toggle.textContent = enabled ? 'Remove pack' : 'Download · ' + size
    toggle.disabled = false
  }
  if (!('caches' in window) || !window.crypto?.subtle || !window.DecompressionStream) {
    status.textContent = 'This browser cannot store the English pack. You can still use the small model.'
    return
  }
  try {
    const stored = await caches.match(url, { cacheName })
    if (stored) {
      app.setEnglish(await decode(await stored.arrayBuffer()))
      enabled = true
    }
    render()
  } catch {
    render('Could not read the saved English pack. Download it again to retry.')
  }
  shortcut.hidden = false
  toggle.onclick = async () => {
    toggle.disabled = true
    try {
      if (enabled) {
        await caches.delete(cacheName)
        app.setEnglish(null)
        enabled = false
      } else {
        status.textContent = 'Downloading and checking the English pack…'
        const response = await fetch(url, { cache: 'no-store', credentials: 'omit' })
        if (!response.ok) throw Error('Download failed')
        const bytes = await response.arrayBuffer()
        const reader = await decode(bytes)
        const cache = await caches.open(cacheName)
        await cache.put(url, new Response(bytes))
        app.setEnglish(reader)
        enabled = true
      }
      render()
    } catch {
      render(
        enabled
          ? 'Could not remove the English pack. Try again.'
          : 'Download failed. Check your connection and free space, then try again.',
      )
    }
  }
}
