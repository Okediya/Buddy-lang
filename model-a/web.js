// Only search terms from this turn can leave the tab. The reference service
// never receives prior messages, model output, saved notes or attachments.
export function publicTopic(message) {
  const text = message
    .trim()
    .replace(/[?!.]+$/, '')
    .replace(/^(?:can you |could you |please )?tell me about /i, 'Explain ')
    .trim()
  if (
    text.length > 140 ||
    !/^(?:please )?(?:who|what|whos|whats|where|when|how|why|which|does|do|did|can|is|are|define|explain|look up|search(?: for)?|find out about)\b/i.test(
      text,
    ) ||
    /[^\p{L}\p{M}0-9 '’.,()-]/u.test(text) ||
    /\d{5}|\b(?:i|i'm|my|mine|we|our|your|you|me|myself|ours|he|she|it|they|him|her|password|passcode|secret|private|address|email|phone|account|balance|payment|card|token|key|medical|diagnosis|symptoms|remember|forget|attached|attachment|file|notes|weather|tomorrow|stock price)\b/i.test(
      text,
    )
  )
    return ''
  const query = text
    .replace(
      /^(?:please )?(?:who(?: is| was| are| were|['’]s)|what(?: is| was| are| were|['’]s)|whos|whats|where is|define|explain|tell me about|look up|search for|search|find out about)\s+/i,
      '',
    )
    .replace(/^(?:the |an? )/i, '')
    .trim()
  if (
    query.length < 3 ||
    query.split(/\s+/).length > 14 ||
    /^(?:hey|hi|hello|why|really|thanks|yes|no|okay|ok|lol|how|who|what|when|where|that|this|more|help|please|sorry|nice|great|stop|again)$/i.test(
      query,
    )
  )
    return ''
  return query
}
const root = 'https://en.wikipedia.org'
async function request(path, signal) {
  const r = await fetch(root + path, {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
    redirect: 'error',
    signal,
  })
  if (!r.ok || !r.body) throw Error('Source unavailable')
  return r.body.pipeThrough(new TextDecoderStream()).getReader()
}
async function search(query, signal) {
  const reader = await request(
    '/w/api.php?action=query&list=search&srsearch=' +
      encodeURIComponent(query) +
      '&srlimit=3&srprop=&format=json&origin=*',
    signal,
  )
  let json = ''
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      json += value
      if (json.length > 60000) throw Error('Search too large')
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  const rows = JSON.parse(json).query?.search ?? []
  const terms =
    query
      .toLowerCase()
      .match(/[\p{L}0-9]+/gu)
      ?.filter(
        (s) => s.length > 2 && !/^(the|for|why|how|does|was|are|when|where|who|can|what)$/.test(s),
      ) ?? []
  return rows.find(
    (row) =>
      row.ns === 0 &&
      typeof row.title === 'string' &&
      terms.some((t) => row.title.toLowerCase().includes(t)),
  )?.title
}

// Stream only the plain-text extract. Decode complete JSON escapes, even if
// a Unicode escape or a UTF-8 code point spans two network chunks.
function partial(json) {
  const field = /"extract"\s*:\s*"/.exec(json)
  if (!field || !/"type"\s*:\s*"standard"/.test(json)) return ''
  const body = json.slice(field.index + field[0].length)
  let i = 0
  while (i < body.length && body[i] !== '"') {
    if (body[i] === '\\') {
      const n = body[i + 1] === 'u' ? 6 : 2
      if (i + n > body.length) break
      i += n
    } else i++
  }
  try {
    return JSON.parse('"' + body.slice(0, i) + '"')
  } catch {
    return ''
  }
}
function excerpt(text) {
  if (text.length <= 1800) return text
  const prefix = text.slice(0, 1798)
  const stop = prefix.lastIndexOf('. ')
  return stop > 800 ? prefix.slice(0, stop + 1) : prefix.trimEnd() + '…'
}
async function summary(title, signal, progress) {
  if (!title || title.length > 160 || /[\x00-\x1f/:?#]/.test(title)) throw Error('Missing topic')
  const reader = await request(
    '/api/rest_v1/page/summary/' + encodeURIComponent(title.replaceAll(' ', '_')),
    signal,
  )
  let json = ''
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      json += value
      if (json.length > 160000) throw Error('Article too large')
      const answer = partial(json)
      if (answer) progress(excerpt(answer))
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  const page = JSON.parse(json)
  if (
    page.type !== 'standard' ||
    typeof page.title !== 'string' ||
    page.title.length > 160 ||
    !page.title ||
    typeof page.extract !== 'string' ||
    !page.extract.trim()
  )
    throw Error('Not an article')
  return {
    title: page.title,
    answer: excerpt(page.extract),
    href: root + '/wiki/' + encodeURIComponent(page.title.replaceAll(' ', '_')),
  }
}
export async function wikipedia(query, signal, progress) {
  if (!query || query.length > 140) throw Error('Missing search query')
  const direct = query.replace(/^\p{L}/u, (c) => c.toUpperCase())
  if (!/^(who|how|why|what|when|where|can|is|did|does|do|are|which) /i.test(query)) {
    try {
      return await summary(direct, signal, progress)
    } catch (e) {
      if (signal.aborted) throw e
    }
  }
  const found = await search(query, signal)
  if (!found || found === direct) throw Error('No matching reference')
  return summary(found, signal, progress)
}
