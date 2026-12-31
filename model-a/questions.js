import { rephrase, meaningIndex } from './meaning.js'
import { words } from 'buddy-lang/chat'

// This index holds only questions. A match supplies a better phrasing to
// the decoder. It cannot return a stored answer or a missing object color.
const filler = new Set(
  (
    'a an the it its about please kindly very really exactly simply actually right now just some something little ' +
    'do does did are is was be in on to of for and that this at would could can how what why when where which will ' +
    'explain tell me like so much give you your i my we our today then more all want know any there able am has ' +
    'have had get should with by need quickly briefly let us say locally basically bit called also plain ' +
    'simple mean means using uses having around into out if anyone anybody possible'
  ).split(' '),
)
const forms = new Map(
  Object.entries({
    favourite: 'favorite',
    colour: 'color',
    colours: 'colors',
    modelling: 'modeling',
    whats: 'what',
    wht: 'what',
    "what's": 'what',
    "i'm": 'i',
    im: 'i',
    ur: 'your',
    u: 'you',
    programming: 'coding',
    functions: 'function',
    variables: 'variable',
    loops: 'loop',
    works: 'work',
    tokens: 'token',
    networks: 'network',
    models: 'model',
    planets: 'planet',
    weights: 'weight',
    started: 'start',
    words: 'terms',
    basics: 'basic',
    saved: 'save',
    saves: 'save',
    chats: 'chat',
    messages: 'chat',
    store: 'save',
    looks: 'look',
    forms: 'form',
    training: 'train',
    trained: 'train',
    biggest: 'largest',
    chatting: 'chat',
    jokes: 'joke',
    stories: 'story',
  }),
)
const stem = (token) => forms.get(token) ?? token
const shape = /^(?:sphere|box|cube|ball|tree|pine|tube|cylinder)$/
const color = /^(?:red|blue|green|yellow|purple|pink|orange|white|black)$/

function near(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false
  if (b.length > a.length) return near(b, a)
  let i = 0
  while (i < b.length && a[i] === b[i]) i++
  if (a.length !== b.length) return a.slice(i + 1) === b.slice(i)
  return (
    a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
  )
}

export function questionIndex(questions, features = []) {
  const semantic = meaningIndex(features)
  const exact = new Set(questions),
    vocabulary = new Set(),
    frequencies = new Map()
  const rows = questions.map((text) => {
    const tokens = new Set(words(text).map(stem))
    for (const t of tokens) {
      vocabulary.add(t)
      frequencies.set(t, 1 + (frequencies.get(t) ?? 0))
    }
    return { text, tokens }
  })
  function correct(t) {
    if (filler.has(t) || vocabulary.has(t) || t.length < 6 || t.length > 22) return t
    const matches = []
    for (const v of vocabulary) if (near(t, v)) matches.push(v)
    return matches.length === 1 ? matches[0] : t
  }
  const weight = (t) => (filler.has(t) ? 0.15 : Math.log(1 + rows.length / (frequencies.get(t) ?? 1)))
  // Offer a shorter question on a known subject only when the user opts in.
  const topics = rows.filter(({ text }) => /^explain [a-z0-9]+(?: [a-z0-9]+){0,2}$/.test(text))
  function related(prompt) {
    if (prompt.length > 1024) return ''
    const input = words(prompt)
    if (input.length > 32) return ''
    const query = new Set(input.map(stem).map(correct))
    if (!query.size) return ''
    let suggestion = '',
      best = 0
    for (const row of topics) {
      const terms = [...row.tokens].filter((t) => !filler.has(t))
      if (!terms.length || !terms.every((t) => query.has(t)) || row.text === prompt) continue
      const score = terms.reduce((sum, t) => sum + weight(t), 0)
      if (score > best) {
        suggestion = row.text
        best = score
      }
    }
    return suggestion
  }
  function nearest(prompt) {
    if (exact.has(prompt)) return prompt
    prompt = prompt
      .replace(
        /^(?:hey|hello|hi) (?:there )?(?:buddy |model a )?(?=what|who|can|how|please|tell|draw)/,
        '',
      )
      .replace(/^(?:can|does|will) model a /, 'can you ')
      .replace(/\b(?:with no|without) (?:the )?internet\b/, 'offline')
      .replace(/\b(?:our|the) planet\b/, 'earth')
    if (exact.has(prompt)) return prompt
    const definition = prompt
      .replace(/^how (?:does|do) (.+) work$/, 'explain $1')
      .replace(/^what(?: is|'s|s) the meaning of (.+)$/, 'what is $1')
    if (exact.has(definition)) return definition
    const tokens = words(prompt).map(stem).map(correct)
    if (!tokens.length || tokens.length > 32) return ''
    // Preserve unseen combinations. Never retrieve a neighboring color/shape.
    const shapes = tokens.filter((t) => shape.test(t)),
      colors = tokens.filter((t) => color.test(t))
    if (shapes.length && colors.length) {
      if (
        shapes.length !== 1 ||
        colors.length !== 1 ||
        tokens.some(
          (t) =>
            !filler.has(t) &&
            !color.test(t) &&
            !shape.test(t) &&
            !['create', 'make', 'generate', 'show', 'draw', 'code', '3d', 'paint'].includes(t),
        )
      )
        return ''
      return 'draw ' + (colors[0] === 'orange' ? 'an ' : 'a ') + colors[0] + ' ' + shapes[0]
    }
    const query = new Set(tokens)
    // Do not turn an unrecognized name or subject into a confident guess.
    for (const t of query) if (!filler.has(t) && !vocabulary.has(t)) return ''
    const focus = [...query].filter((t) => !filler.has(t))
    if (!focus.length) return ''
    let best = '',
      high = 0
    for (const row of rows) {
      if (!focus.some((t) => row.tokens.has(t))) continue
      if (query.has('capital') && !focus.every((t) => row.tokens.has(t) || t === 'city')) continue
      if (query.has('not') !== row.tokens.has('not')) continue
      let match = 0,
        extra = 0,
        missing = 0
      for (const t of query) {
        if (row.tokens.has(t)) match += weight(t)
        else missing += weight(t)
      }
      for (const t of row.tokens) if (!query.has(t)) extra += weight(t)
      const score = match / (match + extra + 0.72 * missing)
      if (score > high) {
        high = score
        best = row.text
      }
    }
    return high >= 0.63 ? best : ''
  }
  function match(prompt) {
    if (exact.has(prompt)) return prompt
    const cleaned = rephrase(prompt)
    if (!cleaned) return ''
    if (exact.has(cleaned)) return cleaned
    if (
      /^who (?:built|created|developed|made|programmed|invented) /.test(cleaned) &&
      !/\b(?:you|model a)\b/.test(cleaned)
    )
      return ''
    if (
      /^how (?:old|tall|big|much|long|many|heavy|fast)\b/.test(cleaned) &&
      !/\b(?:you|your)\b/.test(cleaned) &&
      !/^how many (?:planets|continents)/.test(cleaned)
    )
      return ''
    if (/\b(?:not|no|never|isn't|don't|except|instead of|other than|doesn't)\b/.test(cleaned)) return ''
    if (/\b(?:invented|price|costs?|today's|boiling|temperature|buy|owns)\b/.test(cleaned)) return ''
    return nearest(cleaned) || nearest(prompt) || semantic(cleaned)
  }
  // Compose two independent definitions. Don't silently drop an unknown side.
  function comparison(prompt) {
    const pair = prompt.match(
      /^(?:(?:can you |what is the |what's the |explain the |tell me the |the )?(?:difference between |compare ))?(.{1,52}?) (vs|versus|and|with|to) (.{1,52})$/,
    )
    if (!pair || !/\b(?:compare|difference between|vs|versus)\b/.test(prompt)) return null
    const parts = [pair[1], pair[3]].map((s) => s.replace(/^(?:an?|the) /, ''))
    const questions = parts.map((s) =>
      ['explain ' + s, 'what is ' + s, 'what is a ' + s, 'what is an ' + s, 'what are ' + s].find((q) =>
        exact.has(q),
      ),
    )
    return questions.every(Boolean) && questions[0] !== questions[1] ? questions : []
  }
  return Object.assign(match, { related, comparison })
}
