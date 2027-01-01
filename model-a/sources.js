import { articleURL, publicTopic, request, wikipedia } from './web.js'

const encyclopedia = 'Wikipedia'
const instant = 'DuckDuckGo Instant Answers'
const books = 'Open Library'
const papers = 'Crossref'
const dictionary = 'Free Dictionary'
export const sources = [encyclopedia, instant, books, papers, dictionary]

export const normalized = (text) =>
  text
    .toLowerCase()
    .replace(/^(?:a|an|the) /, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
const plain = (value) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '')

// Intent chooses a source, but only a topic taken from the current message
// can become a search term. Never expand a pronoun using conversation state.
export function publicRequest(message, state = {}) {
  if (
    state.checkWeb === false ||
    state.reading ||
    state.remembered ||
    state.inferred ||
    state.calculation ||
    state.sceneReady ||
    state.origin === 'Model A · From your question' ||
    state.meaning ||
    /^(?:app|world|chat|model|painting|voice) "/.test(state.dialogue)
  )
    return
  let topic = publicTopic(message)
  if (
    !topic ||
    /^(?:another|again|same|more|example|real life example|some code|buddy code|something else|next|up|new$|going on|one more|good$|happening|else|about what|so|wrong|that|those|these|both|the other|others|people mean|the last)\b/i.test(
      topic,
    ) ||
    /\b(?:instead|example of|simpler|say again|chatbot|model a|buddy lang|buddy language)\b/i.test(topic)
  )
    return
  let kind = 'general'
  if (/^(?:research |scientific |academic )?paper (?:called |titled )?/i.test(topic)) {
    kind = 'paper'
    topic = topic.replace(/^(?:research |scientific |academic )?paper (?:called |titled )?/i, '')
  } else if (/\b(?:who wrote|author of)\b/i.test(message) || /^(?:book|novel) /i.test(topic)) {
    kind = 'book'
    topic = topic.replace(/^(?:book|novel) (?:called |titled )?/i, '')
  } else if (/\b(?:define|definition of|meaning of)\b|what does .+ mean[?!. ]*$/i.test(message)) {
    topic = topic.replace(/^(?:definition|meaning) of /i, '')
    if (/^[a-z]{3,24}$/i.test(topic)) kind = 'word'
  }
  const name = normalized(topic)
  if (name.length < 2 || !/\p{L}/u.test(name)) return
  return { topic, kind, key: kind + ' ' + name }
}

async function json(url, signal) {
  const reader = await request(url, signal)
  let body = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      body += value
      if (body.length > 256000) throw Error('Response too large')
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  return JSON.parse(body)
}

// Rebuild links from a short identifier, including for saved results.
// No arbitrary link supplied by a remote response or localStorage is opened.
export function referenceURL({ source, title, id }) {
  if (!plain(title) || title.length > 160 || /[\x00-\x1f]/.test(title)) return ''
  switch (source) {
    case encyclopedia:
      return articleURL(title)
    case books:
      return /^\/works\/OL\d+W$/.test(id) ? 'https://openlibrary.org' + id : ''
    case papers:
      return /^10\.\d{4,9}\/[a-z0-9._;()/:+-]{1,165}$/i.test(id) ? 'https://doi.org/' + id : ''
    case dictionary:
      return /^[a-z]+$/i.test(title)
        ? 'https://en.wiktionary.org/wiki/' + title.toLowerCase() + '#English'
        : ''
    case instant:
      return 'https://duckduckgo.com/?q=' + encodeURIComponent(title)
    default:
      return ''
  }
}

async function specialist({ kind, topic }, signal) {
  const q = encodeURIComponent(topic)
  const matches = (s) => normalized(plain(s)) === normalized(topic)
  if (kind === 'book') {
    const data = await json(
      'https://openlibrary.org/search.json?title=' +
        q +
        '&limit=3&fields=key,title,author_name,first_publish_year',
      signal,
    )
    const row = data.docs.find((d) => matches(d.title) && plain(d.author_name?.[0]))
    if (!row) return
    const authors =
      row.author_name.slice(0, 4).map(plain).join(', ') +
      (row.author_name.length > 4 ? ' and others' : '')
    const year = Number.isInteger(row.first_publish_year)
      ? ' First published in ' + row.first_publish_year + '.'
      : ''
    return {
      title: plain(row.title),
      source: books,
      id: row.key,
      answer: plain(row.title) + ' was written by ' + authors + '.' + year,
    }
  }
  if (kind === 'paper') {
    const data = await json(
      'https://api.crossref.org/works?query.title=' +
        q +
        '&rows=12&select=title,DOI,author,published,container-title',
      signal,
    )
    // Index entries, book reviews and reprints can outrank the original.
    // Prefer an exact title including its article, then a normalized match.
    const candidates = data.message.items.filter(
      (d) =>
        matches(d.title?.[0]) &&
        d.author?.length &&
        typeof d.DOI === 'string' &&
        referenceURL({ source: papers, title: plain(d.title[0]), id: d.DOI }),
    )
    const row =
      candidates.find((d) => plain(d.title[0]).toLowerCase() === topic.toLowerCase()) ?? candidates[0]
    if (!row) return
    const authors = row.author
      .slice(0, 10)
      .map((a) => plain([a.given, a.family].filter(Boolean).join(' ')) || plain(a.name))
      .filter(Boolean)
    if (!authors.length) return
    const year = row.published?.['date-parts']?.[0]?.[0]
    return {
      title: plain(row.title[0]),
      source: papers,
      id: row.DOI,
      answer:
        plain(row.title[0]) +
        (Number.isInteger(year) ? ' (' + year + ')' : '') +
        ' was written by ' +
        authors.join(', ') +
        (row.author.length > 10 ? ' and others' : '') +
        '.',
    }
  }
  if (kind === 'word') {
    const rows = await json('https://api.dictionaryapi.dev/api/v2/entries/en/' + q.toLowerCase(), signal)
    const row = rows.find((r) => matches(r.word))
    const meaning = row?.meanings?.find((m) => plain(m.definitions?.[0]?.definition))
    if (!meaning) return
    return {
      title: plain(row.word),
      source: dictionary,
      answer: plain(meaning.definitions[0].definition),
    }
  }
}

async function duck(topic, signal) {
  const data = await json(
    'https://api.duckduckgo.com/?q=' +
      encodeURIComponent(topic) +
      '&format=json&no_html=1&skip_disambig=1&no_redirect=1',
    signal,
  )
  const title = plain(data.Heading)
  const answer = plain(data.AbstractText) || plain(data.Abstract)
  if (data.Type === 'D' || !answer || !title || answer.length > 1800) return
  // Instant Answers often mirrors Wikipedia. Treat the two as one source.
  return {
    title,
    answer,
    source:
      data.AbstractSource === 'Wikipedia' || /^https:\/\/en\.wikipedia\.org\//.test(data.AbstractURL)
        ? encyclopedia
        : instant,
  }
}

function relevant(query, title) {
  const terms = normalized(query)
    .split(' ')
    .filter(
      (t) =>
        !/^(?:how|do|does|did|what|why|is|was|are|can|the|of|who|when|a|an|where|which|in|for|to|and|work)$/.test(
          t,
        ),
    )
  const words = new Set(normalized(title).split(' '))
  return terms.length > 0 && terms.filter((t) => words.has(t)).length >= Math.ceil(terms.length * 0.75)
}

export function valid(result) {
  return !!(
    result &&
    typeof result.title === 'string' &&
    typeof result.answer === 'string' &&
    result.answer.trim() &&
    result.answer.length <= 1800 &&
    (result.id === undefined || (typeof result.id === 'string' && result.id.length <= 200)) &&
    referenceURL(result)
  )
}

// A timeout or malformed payload from one service cannot discard a good match
// from a different one. Preference is used only after relevance checks.
export async function checkSources(query, signal, progress = () => {}, preference = () => 0) {
  const controller = new AbortController()
  const stop = () => controller.abort()
  signal.throwIfAborted()
  signal.addEventListener('abort', stop, { once: true })
  const timeout = setTimeout(stop, 6500)
  const local = controller.signal
  try {
    const tasks = [
      wikipedia(query.topic, local, progress).then(({ title, answer }) => ({
        title,
        answer,
        source: encyclopedia,
      })),
      query.kind === 'general' ? duck(query.topic, local) : specialist(query, local),
    ]
    const matches = new Map()
    for (const outcome of await Promise.allSettled(tasks)) {
      signal.throwIfAborted()
      const result = outcome.value
      if (!valid(result) || !relevant(query.topic, result.title) || matches.has(result.source)) continue
      const weight = preference(result.source)
      if (weight === -Infinity) continue
      matches.set(result.source, {
        result,
        weight: weight + (result.source === encyclopedia ? 0.1 : result.source === instant ? 0 : 0.6),
      })
    }
    return [...matches.values()].sort((a, b) => b.weight - a.weight).map((m) => m.result)
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', stop)
  }
}
