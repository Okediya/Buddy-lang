import { words } from 'buddy-lang/chat'

// Use a centered, length-normalized copy of the word vectors. The constant
// scale lets a browser compare vectors without reconstructing training tensors.
export function makeVectors({ config, vocabulary }, embeddings) {
  const { width, objective } = config
  const avg = new Float64Array(width)
  for (let i = width; i < embeddings.length; i++)
    avg[i % width] += embeddings[i] / (vocabulary.length - 1)
  const bytes = new Int8Array(embeddings.length)
  for (let start = width; start < bytes.length; start += width) {
    let sq = 0
    for (let i = 0; i < width; i++) sq += (embeddings[start + i] - avg[i]) ** 2
    for (let i = 0; i < width; i++)
      bytes[start + i] = Math.round((127 * (embeddings[start + i] - avg[i])) / (Math.sqrt(sq) || 1))
  }
  let raw = ''
  const unsigned = new Uint8Array(bytes.buffer)
  for (let i = 0; i < bytes.length; i += 8192)
    raw += String.fromCharCode(...unsigned.subarray(i, i + 8192))
  return { objective, width, vocabulary, vectors: btoa(raw) }
}
const skip = new Set(
  'a an the it its they her he she you your his i me my them their our we is am are was were be been being do does did that this those these by or and as not of for on at in to from with out over before after about how here there very more into could can may if then through have has had will would when what who someone something usually also such which often like other all one two so up down any without'.split(
    ' ',
  ),
)

export function englishReader({ format, entries, vocabulary, width, vectors }) {
  if (
    format !== 'buddy.english.v1' ||
    !Number.isInteger(width) ||
    width < 4 ||
    width > 128 ||
    !Array.isArray(vocabulary) ||
    vocabulary.length > 32768 ||
    !entries ||
    typeof entries !== 'object'
  )
    throw Error('Invalid English file')
  const ids = new Map(vocabulary.map((t, i) => [t, i]))
  const data = Int8Array.from(atob(vectors), (s) => s.charCodeAt(0))
  if (data.length !== width * vocabulary.length) throw Error('Invalid English vectors')
  function head(s) {
    if (Object.hasOwn(entries, s)) return s
    const forms = []
    if (s.endsWith('ies')) forms.push(s.slice(0, -3) + 'y')
    if (s.endsWith('es')) forms.push(s.slice(0, -2))
    if (s.endsWith('s')) forms.push(s.slice(0, -1))
    for (const suffix of ['ed', 'ing'])
      if (s.endsWith(suffix)) {
        const stem = s.slice(0, -suffix.length)
        forms.push(stem, stem + 'e', stem.slice(0, -1))
      }
    return forms.find((x) => Object.hasOwn(entries, x)) ?? s
  }
  function affinity(a, b) {
    if (a === b) return 1
    const ia = ids.get(a),
      ib = ids.get(b)
    if (!ia || !ib) return 0
    let sum = 0
    for (let i = 0; i < width; i++) sum += data[ia * width + i] * data[ib * width + i]
    return sum / (127 * 127)
  }
  function terms(s, word) {
    return [
      ...new Set(
        words(s)
          .filter((t) => t.length > 2 && !skip.has(t))
          .map(head)
          .filter((t) => t !== word && !skip.has(t)),
      ),
    ]
  }
  function rank(subject, context = '', semantic = true) {
    const word = head(subject.toLowerCase())
    if (!Object.hasOwn(entries, word)) return []
    const query = terms(context, word).slice(0, 24)
    const sentence = words(context)
    const before = sentence[sentence.indexOf(subject.toLowerCase()) - 1]
    const noun = ['a', 'an', 'the', 'my', 'his', 'her', 'our', 'their', 'your'].includes(before)
    return entries[word]
      .map(([pos, gloss, synonyms]) => {
        const refs = terms(gloss + ' ' + synonyms.join(' '), word)
        let score = noun && pos === 'noun' ? 0.18 : 0
        for (const cue of query) {
          if (refs.includes(cue)) {
            score += 1
            continue
          }
          if (
            Object.hasOwn(entries, cue) &&
            entries[cue][0][2].some((alias) => refs.includes(alias.toLowerCase()))
          ) {
            score += 0.8
            continue
          }
          if (!semantic) continue
          let best = 0
          for (const ref of refs) best = Math.max(best, affinity(cue, ref))
          score += Math.max(0, best - 0.35)
        }
        return { word, pos, gloss, synonyms, score }
      })
      .sort((a, b) => b.score - a.score)
  }
  function lookup(word, text) {
    const result = rank(word, text)
    if (!result.length) return ''
    const shown = result.slice(0, 3)
    const title =
      result[0].word +
      (shown.length === 1 ? '' : text ? ' · Possible meanings in context' : ' · Possible meanings')
    const definitions = shown.map(({ pos, gloss, synonyms }, i) => {
      const related = synonyms.length ? '  ·  ' + synonyms.join(', ') : ''
      return (shown.length > 1 ? i + 1 + '. ' : '') + pos + ' — ' + gloss + related
    })
    return title + '\n\n' + definitions.join('\n\n')
  }
  return { rank, affinity, lookup }
}
