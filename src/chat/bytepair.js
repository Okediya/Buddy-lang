import { BuddyError, sourceLimit } from '../syntax.js'

// 4 special IDs and distinct input/output banks share a 2,048-token budget.
export const maxMerges = 766
const base = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'))
const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
const pair = (a, b) => a * 4096 + b
function chunks(text, shared) {
  if (typeof text !== 'string' || text.length > sourceLimit || /[\uD800-\uDFFF]/u.test(text))
    throw new BuddyError('E_INPUT', 'Use well-formed Unicode up to 65536 characters')
  // Preserve every byte. Merges never span word, punctuation or space boundaries.
  if (shared) return text.match(/ ?[\p{L}\p{M}\p{N}]+(?:'[\p{L}]+)?| ?[^\p{L}\p{M}\p{N}\s]+|\s/gu) ?? []
  return text.match(/[\p{L}\p{M}\p{N}]+|\s+|[^\p{L}\p{M}\p{N}\s]+/gu) ?? []
}

function replace(ids, code, id) {
  let n = 0
  for (let i = 0; i < ids.length; i++) {
    if (i + 1 < ids.length && pair(ids[i], ids[i + 1]) === code) {
      ids[n++] = id
      i++
    } else ids[n++] = ids[i]
  }
  ids.length = n
}

// Learn only from the training split. Ties break on the numeric pair, making
// the result independent of the order of the examples and the host locale.
export function trainBytePair(texts, merges = 256) {
  if (!Number.isInteger(merges) || merges < 0 || merges > maxMerges)
    throw new BuddyError('E_ARGUMENT', 'Use 0 to 766 byte-pair merges')
  if (!Array.isArray(texts) || texts.length > 4096)
    throw new BuddyError('E_DATA', 'Supply an array of up to 4096 training strings')
  return fit(texts, merges, false)
}

// A token network uses one shared bank for user and assistant turns.
// Allow a leading space inside a word token to avoid doubling sequence length.
export function trainSharedPairs(texts, merges) {
  if (
    !Number.isInteger(merges) ||
    merges < 0 ||
    merges > 3836 ||
    !Array.isArray(texts) ||
    texts.length > 200000
  )
    throw new BuddyError('E_LIMIT', 'Invalid shared tokenizer training size')
  return fit(texts, merges, true)
}

function fit(texts, merges, shared) {
  const freq = new Map()
  let length = 0
  for (const text of texts) {
    for (const chunk of chunks(text, shared)) freq.set(chunk, (freq.get(chunk) ?? 0) + 1)
    length += text.length
    if (length > (shared ? 4000000 : sourceLimit))
      throw new BuddyError('E_LIMIT', 'Tokenizer training corpus too large')
  }
  const corpus = [...freq].map(([word, count]) => ({ ids: [...encoder.encode(word)], count }))
  if (shared && corpus.reduce((n, chunk) => n + chunk.ids.length, 0) > 65536)
    throw new BuddyError('E_LIMIT', 'Limit distinct tokenizer chunks to 65536 bytes')
  const vocab = base.slice(),
    sizes = base.map(() => 1)
  for (let i = 0; i < merges; i++) {
    const counts = new Map()
    let winner = -1,
      highest = shared ? 0 : 1
    for (const { ids, count } of corpus) {
      for (let j = 1; j < ids.length; j++) {
        if (sizes[ids[j - 1]] + sizes[ids[j]] > 64) continue
        const code = pair(ids[j - 1], ids[j])
        const score = count + (counts.get(code) ?? 0)
        counts.set(code, score)
        if (score > highest || (score === highest && code < winner)) {
          highest = score
          winner = code
        }
      }
    }
    if (winner < 0) break
    const a = winner >> 12,
      b = winner & 4095
    for (const { ids } of corpus) replace(ids, winner, vocab.length)
    vocab.push(a + ':' + b)
    sizes.push(sizes[a] + sizes[b])
  }
  return vocab
}

export function bytePairCodec(vocab, shared = false) {
  const bad = () => {
    throw new BuddyError('E_MODEL', 'Invalid byte-pair vocabulary')
  }
  if (!Array.isArray(vocab) || vocab.length < 256 || vocab.length > (shared ? 4092 : 256 + maxMerges))
    bad()
  const bytes = [],
    ranks = new Map()
  for (const [id, token] of vocab.entries()) {
    if (id < 256) {
      if (token !== base[id]) bad()
      bytes.push([id])
      continue
    }
    if (typeof token !== 'string' || !/^\d{1,4}:\d{1,4}$/.test(token)) bad()
    const [a, b] = token.split(':').map(Number)
    if (token !== a + ':' + b || a >= id || b >= id || ranks.has(pair(a, b))) bad()
    if (bytes[a].length + bytes[b].length > 64) bad()
    bytes.push([...bytes[a], ...bytes[b]])
    ranks.set(pair(a, b), id)
  }
  function encode(text) {
    const result = []
    for (const chunk of chunks(text, shared)) {
      const ids = [...encoder.encode(chunk)]
      for (;;) {
        let best = Infinity,
          winner
        for (let j = 1; j < ids.length; j++) {
          const code = pair(ids[j - 1], ids[j])
          const rank = ranks.get(code)
          if (rank < best) {
            best = rank
            winner = code
          }
        }
        if (best === Infinity) break
        replace(ids, winner, best)
      }
      for (const id of ids) result.push(id)
    }
    return result
  }
  function decode(tokens) {
    const body = []
    for (const id of tokens) {
      if (!Number.isInteger(id) || !bytes[id] || body.length + bytes[id].length > 4 * sourceLimit)
        throw new BuddyError('E_INPUT', 'Invalid or oversized byte-pair sequence')
      body.push(...bytes[id])
    }
    try {
      return decoder.decode(Uint8Array.from(body))
    } catch {
      throw new BuddyError('E_UTF8', 'The tokens do not form complete UTF-8 text')
    }
  }
  return { encode, decode }
}
