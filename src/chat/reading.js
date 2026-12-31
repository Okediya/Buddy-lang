import { BuddyError } from '../syntax.js'
import { words } from './plan.js'

// Extract evidence from user-supplied text, without feeding the text to a
// command interpreter or treating its sentences as instructions.
export const textLimit = 100000
const ignore = new Set(
  (
    'the a an of and in on it or to as by if for with this that these those from ' +
    'i my we our your me you its they their he she him her his them us is were was has are have had be been being ' +
    'please can could will would should does do did about at into up out there who what why where when ' +
    'which how much many show tell give explain according text file notes say said any some also ' +
    'then again now more than here so name called'
  ).split(' '),
)
const aliases = new Map()
for (const group of [
  'cost costs price priced fee charge charges',
  'begin starts start opens begins opening started began',
  'end ends closes finish finishes closing',
  'date day',
  'time hour',
  'need require needs requires required necessary',
  'make made makes making',
  'build built builds create created creates',
  'own owns owned owner',
  'located location based situated',
  'held happens happening',
  'use used uses using',
  'lead leads led leader',
  'ship ships shipped shipping',
  'buy bought purchase',
  'arrive arrived arrival arrives',
  'leave leaves left departed departure',
  'author wrote written writes write',
  'speak speaks spoken',
  'meet meets meeting met',
  'kid kids child children',
  'colour color',
  'store stored stores',
  'find found',
]) {
  const list = group.split(' ')
  for (const w of list) aliases.set(w, list[0])
}
function term(w) {
  w = w.replace(/'s$/, '')
  return aliases.get(w) ?? (w.length > 4 ? w.replace(/ies$/, 'y').replace(/([^su])s$/, '$1') : w)
}
function terms(text) {
  return words(text.normalize('NFKD').replace(/\p{M}/gu, ''))
    .filter((w) => !ignore.has(w))
    .map(term)
}
const clock = /\b(?:[0-2]?\d[:.]\d\d|[0-9]+\s*(?:am|pm)|noon|midnight|morning|evening)\b/i
const date =
  /\b(?:[12]\d{3}|(?:mon|tues|wednes|thurs|fri|satur|sun)day|january|february|march|april|may|june|july|august|september|october|november|december|tomorrow|yesterday|today)\b/i
const place =
  /\b(?:at|in|near|on|located|inside|outside|behind|under|room|street|city|hall|beside|north|east|south|west|next to)\b/i

export function indexText(text) {
  if (typeof text !== 'string' || !text.trim() || text.length > textLimit || text.includes('\0'))
    throw new BuddyError('E_INPUT', 'Use 1 to 100,000 characters of plain text')
  const rows = [],
    frequency = new Map()
  let total = 0
  for (const [line, body] of text.split(/\r\n?|\n/).entries()) {
    for (const sentence of body.split(/(?<=[.!?。！？])\s+/u)) {
      for (const part of sentence.match(/.{1,550}(?:\s|$)|.{1,550}/gu) ?? []) {
        const quote = part.trim()
        if (!quote) continue
        const tokens = terms(quote)
        if (!tokens.length) continue
        if (rows.length >= 5000)
          throw new BuddyError('E_LIMIT', 'Use a shorter passage with up to 5,000 sentences')
        const counts = new Map()
        for (const w of tokens) counts.set(w, (counts.get(w) ?? 0) + 1)
        for (const w of counts.keys()) frequency.set(w, (frequency.get(w) ?? 0) + 1)
        total += tokens.length
        rows.push({ quote, line: line + 1, length: tokens.length, counts })
      }
    }
  }
  if (!rows.length) throw new BuddyError('E_INPUT', 'Add text with some searchable words')
  const avg = total / rows.length
  const idf = (w) =>
    Math.log(1 + (rows.length - (frequency.get(w) ?? 0) + 0.5) / ((frequency.get(w) ?? 0) + 0.5))
  function summary() {
    // Prefer sentences with recurring, informative words. Keep source order.
    const ranked = rows.map(({ counts, length }, i) => {
      let score = 0
      for (const word of counts.keys()) score += Math.log(frequency.get(word)) * idf(word)
      return { i, score: score / Math.sqrt(length) + 1 / (1 + i) }
    })
    const seen = new Set(),
      selected = []
    for (const { i } of ranked.sort((a, b) => b.score - a.score)) {
      if (seen.has(rows[i].quote)) continue
      seen.add(rows[i].quote)
      selected.push(i)
      if (selected.length === 3) break
    }
    return selected
      .sort((a, b) => a - b)
      .map((i) => rows[i].quote)
      .join('\n\n')
  }
  return function lookup(question, previous = '') {
    if (!question.trim() || question.length > 1024) return ''
    const clean = words(question).join(' ')
    if (
      /^(?:please )?(?:summari[zs]e|give me a summary|summary|key points|tldr)(?: (?:the |this |my )?(?:text|notes|file|document|passage|it))?$/.test(
        clean,
      )
    )
      return summary()
    const when = /\bwhen\b|\bwhat (?:day|date|time)\b/.test(clean)
    const where = /\bwhere\b/.test(clean)
    const money = /\b(?:how much|cost|price|fee)\b/.test(clean)
    const amount = /\bhow many\b/.test(clean)
    const why = /\bwhy\b/.test(clean)
    const filter = new Set([
      'document',
      'passage',
      'detail',
      'mention',
      'information',
      'talk',
      'happened',
    ])
    if (when) {
      filter.add('date')
      filter.add('time')
    }
    if (/\b(?:colou?r|shade)\b/.test(clean)) filter.add('colour')
    if (where) filter.add('located')
    if (money) filter.add('cost')
    const subjects = (s) => [...new Set(terms(s).filter((w) => !filter.has(w)))]
    const query = subjects(question)
    if (query.length > 40) return ''
    const refer = /\b(?:it|its|they|there|that|he|she|them|his|her|those|this)\b/.test(clean)
    const old =
      previous && (refer || !query.length) ? subjects(previous).filter((t) => frequency.has(t)) : []
    const context = old.filter((t) => !query.includes(t))
    if (!query.length && !context.length) return ''
    const must = query.filter((w) => !frequency.has(w))
    if (must.length || (!query.length && !when && !where && !money && !why && !amount)) return ''
    let best = '',
      top = 0
    for (const row of rows) {
      const s = row.quote
      if (
        when &&
        !clock.test(s) &&
        !date.test(s) &&
        !/\b\d+\s+(?:minutes?|days?|years?|hours?)\b/i.test(s)
      )
        continue
      if (where && !place.test(s)) continue
      if (money && !/(?:\p{Sc}|\b(?:free|dollars?|naira|euros?|usd|ngn|pounds?)\b)/iu.test(s)) continue
      if (
        amount &&
        !/\d|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|hundred|thousand)\b/i.test(s)
      )
        continue
      if (why && !/\b(?:because|due to|as a result|since|reason|caused|in order to|so that)\b/i.test(s))
        continue
      if (!query.every((w) => row.counts.has(w))) continue
      if (context.length && !context.some((w) => row.counts.has(w))) continue
      // BM25, with a smaller contribution from the previous subject.
      let score = 0
      for (const w of [...query, ...context]) {
        const f = row.counts.get(w) ?? 0
        score +=
          ((idf(w) * f * 2.2) / (f + 1.2 * (0.25 + (0.75 * row.length) / avg))) *
          (query.includes(w) ? 1 : 0.65)
      }
      if (score > top) {
        top = score
        best = 'Line ' + row.line + ' · ' + s
      }
    }
    return best
  }
}
