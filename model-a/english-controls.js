import { englishReader } from './english.js'
import { nounIndex } from './knowledge.js'

async function data(file, bytes, sha) {
  const url = new URL(file, document.baseURI).href
  const response =
    (await window.caches?.match(url).catch(() => null)) ?? (await fetch(url, { cache: 'no-store' }))
  if (!response.ok) throw Error('Reference unavailable')
  const buffer = await response.arrayBuffer()
  if (buffer.byteLength !== bytes) throw Error('Wrong file size')
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', buffer))
  if (Array.from(digest, (x) => x.toString(16).padStart(2, '0')).join('') !== sha)
    throw Error('Incomplete reference')
  const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(stream).json()
}

export async function englishControls(app) {
  const status = document.getElementById('english-status')
  const world = document.getElementById('atlas-status')
  const atlas = data('atlas-v1.bin', ATLAS_BYTES, ATLAS_DIGEST)
    .then((records) => {
      app.setAtlas(records)
      const counts = [
        records.people.length,
        records.cities.length,
        Object.keys(records.countries).length,
        records.elements.length,
      ].map((n) => n.toLocaleString('en-US'))
      world.textContent =
        counts[0] +
        ' public biographies, ' +
        counts[1] +
        ' places, ' +
        counts[2] +
        ' countries and territories, and ' +
        counts[3] +
        ' elements. Try “Who is Burna Boy?” then “Where was he born?”'
      return true
    })
    .catch(() => {
      world.textContent = 'World facts are unavailable. Reconnect and reload to try again.'
      return false
    })
  try {
    const english = await data(ENGLISH_FILE, ENGLISH_BYTES, ENGLISH_DIGEST)
    const reader = englishReader(english)
    app.setEnglish(reader)
    const graph = await data('nouns-v1.bin', NOUN_BYTES, NOUN_DIGEST)
    app.setEnglish(reader, nounIndex(graph, english))
    status.textContent = '76,883 dictionary entries and 82,115 linked concepts from WordNet 3.0.'
    return await atlas
  } catch {
    status.textContent =
      'Some offline references couldn’t load. Chat still works. Reconnect or reload to try again.'
    return false
  }
}
