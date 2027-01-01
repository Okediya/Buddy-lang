import { compileChat, words } from 'buddy-lang/chat'

// The transformer sees a question and a list of available fields. Names,
// dates and quoted text bypass the fixed vocabulary and are copied once.
const months =
  'January February March April May June July August September October November December'.split(' ')
const month = '(?:' + months.join('|') + ')'
const year = '[12]\\d{3}'
const date = '(?:' + month + ' \\d{1,2},? |\\d{1,2} ' + month + ' |' + month + ' |)' + year
const place = '[\\p{Lu}][\\p{L}’\\x27-]*(?:(?: |, )[\\p{Lu}][\\p{L}’\\x27-]*){0,6}'
const born = new RegExp(
  '^(?:was born |\\(born )(?:on |in )?(' + date + ')(?:,? in (' + place + '))?(?:\\)|\\.|$)',
  'u',
)
const life = new RegExp('^\\((' + date + ') [–—-] (' + date + ')\\)')
const founding = new RegExp(
  '^was (?:founded|established) (?:on |in )(' + date + ')(?=\\.|,| by | in |$)',
)
const based = new RegExp('^(?:is )?(?:based|headquartered) in (' + place + ')(?:\\.|$)', 'u')

function calendar(text) {
  const y = Number(text.slice(-4))
  const m = months.findIndex((name) => text.includes(name))
  const d = Number(text.match(/\b\d{1,2}\b/)?.[0])
  if (m < 0 || !d) return
  const value = new Date(y, m, d)
  if (value.getMonth() === m && value.getDate() === d) return value
}
function elapsed(start, end) {
  if (!start || !end || end < start) return
  const early =
    end.getMonth() < start.getMonth() ||
    (end.getMonth() === start.getMonth() && end.getDate() < start.getDate())
  const n = end.getFullYear() - start.getFullYear() - Number(early)
  if (n > 0 && n <= 125) return years(n)
}
const years = (n) => n + (n === 1 ? ' year' : ' years')
const dated = (text) => (calendar(text) ? 'on ' : 'in ') + text
const normalize = (text) => words(text).join(' ')
const allowedWords = new Set(
  (
    'when exactly what year where how old long who tell me about explain did do is are was were ' +
    'subject he she it they date of birth birthday age born die died live based located ' +
    'headquartered founded established start now actually really please'
  ).split(' '),
)

// Parse only assertions made about the leading subject. A date from another
// sentence, a quotation or a relative's biography must not become its birth date.
function fields(name, text, now) {
  const lead = text.replace(/\s+/g, ' ').trim()
  const match = /^([\p{Lu}\d][\p{L}\d.'’ -]{0,90}?) (?=\(|was |is )/u.exec(lead)
  if (!match) return
  const full = match[1]
  if (/\b(?:and|or|not|neither|nor|if)\b/i.test(full)) return
  if (
    name &&
    !normalize(name)
      .replace(/\bthe /, '')
      .split(' ')
      .every((part) => normalize(full).split(' ').includes(part))
  )
    return
  const rest = lead.slice(match[0].length)
  const result = { name: name || full }
  const range = life.exec(rest)
  const birth = born.exec(rest)
  const event = founding.exec(rest)
  const home = based.exec(rest)
  if (birth || range) {
    const stamp = birth ?? range
    const after = rest.slice(stamp[0].length)
    const description = /^ ((?:is|was) (?:an? |the )[^.!?]{3,200}\.)(?: |$)/.exec(after)
    if (description && !/\b[A-Z]\.$/.test(description[1])) result.intro = full + ' ' + description[1]
    result.birth = dated(stamp[1])
    if (range) result.death = dated(range[2])
    if (birth?.[2]) result.place = birth[2]
    const start = calendar(stamp[1])
    if (range) {
      const end = calendar(range[2])
      if (end && start && end < start) return
      result.lifespan = elapsed(start, end)
    } else if (!/\b(?:died|death|dead|deceased|was a|was an)\b/i.test(lead))
      result.age = elapsed(start, now)
  } else if (event) result.founding = dated(event[1])
  else if (home) result.base = home[1]
  else {
    const intro = /^is (?:an? |the )[^.!?]{3,200}\.(?: |$)/.exec(rest)
    if (!intro || /\b[A-Z]\.\s*$/.test(intro[0])) return
    const more = rest.slice(intro[0].length)
    const tail = more.startsWith(full + ' ')
      ? more.slice(full.length + 1)
      : more.startsWith('It ')
        ? more.slice(3)
        : ''
    const first = founding.exec(tail)
    const base =
      based.exec(tail) ??
      based.exec(
        intro[0]
          .trim()
          .match(/ (?:based|headquartered) in .+$/)?.[0]
          .trim() ?? '',
      )
    if (!first && !base) return
    result.intro = full + ' ' + intro[0].trim()
    if (first) result.founding = dated(first[1])
    if (base) result.base = base[1]
  }
  return result
}

// Constrain complete clauses as well as field names. An available birth
// date is never permitted to fill a date of death or founding slot.
const clauses = new Set([
  '@name was born @birth.',
  '@name was born @birth in @place.',
  '@name was born in @place @birth.',
  '@name died @death.',
  '@name is @age old.',
  '@name was @lifespan old at death.',
  'Born @birth, @name died @death.',
  '@name was founded @founding.',
  '@name is based in @base.',
  '@start and @end are @difference apart.',
])
export function fillAnswer(template, facts, required) {
  if (!template.includes('@' + required)) return ''
  if (template.startsWith('@intro ') !== (required === 'intro')) return ''
  const parts = template.replace(/^@intro /, '').split(/(?<=\.) /)
  if (parts.length > 2 || new Set(parts).size !== parts.length || parts.some((p) => !clauses.has(p)))
    return ''
  if (
    template.match(/@[a-z]+/g).some((key) => !Object.hasOwn(facts, key.slice(1)) || !facts[key.slice(1)])
  )
    return ''
  return template.replace(/@([a-z]+)/g, (_, key) => facts[key])
}

export function answerReader(model) {
  const predict = compileChat(model)
  function generate(prompt, facts, required) {
    if (!facts[required]) return ''
    const keys = Object.keys(facts).filter(
      (k) => k !== 'name' && facts[k] && (!['age', 'lifespan'].includes(k) || k === required),
    )
    const result = predict(prompt + ' facts ' + keys.join(' '))
    if (!result.complete || result.coverage < 0.8 || result.confidence < 0.8) return ''
    return fillAnswer(result.text, facts, required)
  }
  return function answer(question, name = '', passage = '', now = new Date()) {
    if (!passage) {
      const gap =
        /^how (?:many years|long|far apart) (?:between |from |are )([12]\d{3}) (?:to|and) ([12]\d{3})[?.!]?$/i.exec(
          question.trim(),
        )
      if (gap) {
        const [, start, end] = gap
        const difference = years(Math.abs(Number(start) - Number(end)))
        return generate(
          normalize(question).replace(start, 'start').replace(end, 'end'),
          { start, end, difference },
          'difference',
        )
      }
      const split = /^([^.!?\n]{3,240}\.)\s+((?:how|when|where|what) .+)$/i.exec(question)
      if (!split) return ''
      passage = split[1]
      question = split[2]
    }
    const facts = fields(name, passage, now)
    if (!facts) return ''
    let prompt = normalize(question).replace(
      /^(?:(?:and|so|then|please|can you tell me|do you know) )+/,
      '',
    )
    const subject = normalize(facts.name)
    if (!subject) return ''
    prompt = (' ' + prompt + ' ').replace(' ' + subject + ' ', ' subject ').trim()
    // Do not mistake "when was her daughter born?" for a question about her.
    if (
      !/\b(?:subject|he|she|it|they)\b/.test(prompt) ||
      prompt.split(' ').some((word) => !allowedWords.has(word)) ||
      (!facts.death && /\b(?:died|how long did)\b/.test(prompt))
    )
      return ''
    let required
    if (/^(?:how old|how long did .+ live|what (?:is|was) .+ age)/.test(prompt))
      required = facts.death ? 'lifespan' : 'age'
    else if (/^where .*born$/.test(prompt)) required = 'place'
    else if (/^(?:when|what year|what is) .*(?:birth|born|birthday)$/.test(prompt)) required = 'birth'
    else if (/^(?:when|what year) .*die$/.test(prompt)) required = 'death'
    else if (/^where .*(?:located|headquartered|based)$/.test(prompt)) required = 'base'
    else if (/^(?:when|what year) .*(?:founded|established|start)$/.test(prompt)) required = 'founding'
    else if (/^(?:who (?:was|is)|tell me about|what is|explain) subject$/.test(prompt))
      required = 'intro'
    else return ''
    return generate(prompt, facts, required)
  }
}
