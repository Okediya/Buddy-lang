import { englishReader } from './english.js'

async function decode(buffer) {
  if (buffer.byteLength !== ENGLISH_BYTES) throw Error('Wrong English file size')
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', buffer))
  if (Array.from(digest, (x) => x.toString(16).padStart(2, '0')).join('') !== ENGLISH_DIGEST)
    throw Error('Incomplete English file')
  const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'))
  return englishReader(await new Response(stream).json())
}

export async function englishControls(app) {
  const status = document.getElementById('english-status')
  const url = new URL(ENGLISH_FILE, document.baseURI).href
  try {
    // The worker normally finishes the one network transfer before this read.
    // Cache Storage can also be ready before the worker controls the first tab.
    const response =
      (await window.caches?.match(url).catch(() => null)) ?? (await fetch(url, { cache: 'no-store' }))
    if (!response.ok) throw Error('English unavailable')
    app.setEnglish(await decode(await response.arrayBuffer()))
    status.textContent = '76,883 word entries from WordNet 3.0. Try “Define glacier”.'
    return true
  } catch {
    status.textContent =
      'The dictionary couldn’t load. Chat still works. Reconnect or reload to try again.'
    return false
  }
}
