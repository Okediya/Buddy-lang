// Only search terms from this turn can leave the tab. The reference service
// never receives prior messages, model output, saved notes or attachments.
export function publicTopic(message) {
  if (typeof message !== 'string' || message.length > 160) return ''
  const text = message
    .trim()
    .replace(/[?!.]+$/, '')
    .replace(/ +/g, ' ')
    .replace(
      /^(?:what (?:do you know|can you tell me) about|(?:can you |could you )?tell me more about|teach me about) /i,
      'Explain ',
    )
    .replace(
      /^(?:please |hey |hi )?(?:(?:can|could|would) you (?:please )?|do you know )?(?:tell me |show me )?(?=about |who |what |how |where |when |why |explain |define |search |look up )/i,
      '',
    )
    .replace(
      /^(?:who|what) (.+?) (is|was|are|were)$/i,
      (all, topic, verb) => all.split(' ')[0] + ' ' + verb + ' ' + topic,
    )
    .replace(/ (?:please|in simple (?:terms|words))$/i, '')
    .trim()
  if (
    text.length > 140 ||
    /[^\p{L}\p{M}0-9 '’()-]/u.test(text) ||
    /\d{5}|(?:\d[ -]?){6}|[\p{L}\d]{25}|\b(?:i|my|mine|we|our|your|you|me|myself|ours|yours|he|she|it|they|him|her|his|them|their|this|that|here|there|password|passcode|pin|otp|secret|confidential|private|address|email|phone|mobile number|account|balance|payment|card|token|key|ssn|passport|medical|diagnosis|symptoms|remember|forget|attached|attachment|file|notes?|message|conversation|chat history|weather|today|latest|current|currently|right now|tomorrow|stock price|nearby)\b/iu.test(
      text,
    )
  )
    return ''
  if (
    /\b(?:mine|us|yourself|ourselves|myself|i['’]m|we['’]re|family|friend|mom|dad|sister|brother|neighbor|patient|personal|contact|location|salary|banking|prescription|therapy|therapist|medication|illness|symptom|disease|health|pregnant|insurance|id|username|login|codeword|access code|wallet|api key|street|avenue|apartment|postcode|zip code|birthday|confession|attached|document|saved|previous|earlier|confide|sensitive)\b/i.test(
      text,
    )
  )
    return ''
  const topic =
    text.match(
      /^(?:how (?:tall|large|big|long|high|far away)|what size) (?:is|are|was|were) (.+)$/i,
    )?.[1] ??
    text.match(/^is (?:a |an |the )?(.+?) (?:a|an) [\p{L} ]+$/iu)?.[1] ??
    text.match(
      /^when (?:was|were) (.+) (?:invented|discovered|built|published|released|created)$/i,
    )?.[1] ??
    text.match(/^how many (?:protons|electrons|neutrons|moons|legs) (?:does|do) (.+) have$/i)?.[1] ??
    text.match(/^what does (.+) mean$/i)?.[1] ??
    text.match(
      /^(?:who (?:is|was) the author of|what (?:is|was) the (?:capital|population|currency|atomic number|atomic mass|chemical symbol|president|founder|height) of) (.+)$/i,
    )?.[1] ??
    text.match(
      /^(?:when|where|what year) (?:was|were|is|are) (.+) (?:born|established|founded|based|headquartered|located)$/i,
    )?.[1] ??
    text.match(/^(?:when|what year) did (.+) (?:die|pass away|start)$/i)?.[1] ??
    text.match(/^what (?:is|was) (.+) (?:famous|known) for$/i)?.[1] ??
    text.match(/^what did (.+) (?:invent|discover|write|create)$/i)?.[1] ??
    text.match(/^who (?:wrote|directed|painted|discovered|composed) (.+)$/i)?.[1] ??
    text.match(/^how (?:does|do) (.+) work$/i)?.[1] ??
    text.match(
      /^(?:who(?: is| was| are| were|['’]s)|what(?: is| was| are| were|['’]s| about)|whos|whats|where (?:is|was|are)|how old (?:is|was|are)|how about|who (?:founded|created|invented)|define|explain|about|look up|search for|search|find out about) (.+)$/i,
    )?.[1] ??
    (/^(?:how|why|when|what|which|who|where) (?:do|does|did|is|was|are|were|can|causes|makes|invented|discovered) /i.test(
      text,
    )
      ? text
      : '')
  const term = topic.replace(/^(?:the |an? )/i, '').trim()
  const query = /^(?:AI|ML|VR|AR|UK|EU)$/i.test(term) ? term.toUpperCase() : term
  if (
    (query.length < 3 && !/^(?:AI|ML|VR|AR|UK|EU)$/.test(query)) ||
    query.split(/\s+/).length > 9 ||
    !/\p{L}/u.test(query) ||
    /^(?:hey|hi|hello|why|really|thanks|yes|no|okay|ok|lol|how|who|what|when|where|that|this|more|help|please|sorry|nice|great|stop|again)$/i.test(
      query,
    )
  )
    return ''
  return query
}
const root = 'https://en.wikipedia.org'
export const articleURL = (title) => root + '/wiki/' + encodeURIComponent(title.replaceAll(' ', '_'))
export async function request(url, signal) {
  const r = await fetch(url, {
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
    root +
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
      terms.filter((t) => row.title.toLowerCase().includes(t)).length >=
        Math.max(1, Math.ceil(terms.length * 0.6)),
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
    root + '/api/rest_v1/page/summary/' + encodeURIComponent(title.replaceAll(' ', '_')),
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
    href: articleURL(page.title),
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
