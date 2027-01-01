import { calculate } from '../model-a/arithmetic.js'

const name = "([\\p{L}\\p{M}][\\p{L}\\p{M}'’ -]{0,47}?)"
const capture = (text, pattern) => text.match(pattern)?.[1]?.trim()
const simple = (s) => s?.replace(/[.!?]+$/, '').trim()
const format = (source, text, retained = 0) => ({
  text,
  source,
  complete: true,
  retained,
  promptTokens: 0,
  replyTokens: 0,
})

function factsFrom(text) {
  if (typeof text !== 'string' || text.length > 256) return {}
  const q = text.trim().normalize('NFKC')
  const flags = 'iu'
  const nameValue =
    capture(
      q,
      new RegExp(
        '^my name is (?:actually )?' + name + '(?=\\s*(?:[.!?]|$|and my favorite colou?r|and i like))',
        flags,
      ),
    ) ?? capture(q, new RegExp('^(?:please )?call me ' + name + '[.!]?$', flags))
  const color =
    capture(q, /\bmy favorite colou?r is ([\p{L}\p{M} -]{1,30})(?=[.!?]|$)/iu) ??
    capture(q, /^i like the colou?r ([\p{L}\p{M} -]{1,30})[.!]?$/iu)
  const dog = capture(
    q,
    new RegExp('^(?:i have a dog|my dog is) (?:named |called )' + name + '[.!]?$', flags),
  )
  const cat = capture(
    q,
    new RegExp('^(?:i have a cat|my cat is) (?:named |called )' + name + '[.!]?$', flags),
  )
  const city = capture(q, new RegExp('^i live in ' + name + '[.!]?$', flags))
  return Object.fromEntries(
    Object.entries({
      name: simple(nameValue),
      color: simple(color),
      dog: simple(dog),
      cat: simple(cat),
      city: simple(city),
    }).filter(([, v]) => v),
  )
}

export function nanoLocalReply(message, { history = [] } = {}) {
  if (typeof message !== 'string') return null
  const q = message.trim().normalize('NFKC')
  const result = calculate(q.replace(/[?=\s]+$/, ''))
  if (result) return format('Local calculator', result)
  const facts = {}
  let retained = 0
  if (Array.isArray(history))
    for (const row of history.slice(-32)) {
      if (!Array.isArray(row)) continue
      const next = factsFrom(row[0])
      if (Object.keys(next).length) retained++
      Object.assign(facts, next)
    }
  const newly = factsFrom(q)
  if (Object.keys(newly).length) {
    const parts = []
    if (newly.name) parts.push('Nice to meet you, ' + newly.name + '!')
    if (newly.color) parts.push('Your favorite color is ' + newly.color + '.')
    if (newly.dog) parts.push('Your dog is named ' + newly.dog + '.')
    if (newly.cat) parts.push('Your cat is named ' + newly.cat + '.')
    if (newly.city) parts.push('You live in ' + newly.city + '.')
    return format('Local chat memory', parts.join(' '))
  }
  const normalized = q
    .toLowerCase()
    .replace(/[?.!]+$/, '')
    .trim()
  const nameAsk = /^(?:what is|what's|whats) my name(?: now)?$|^which name did i ask you to use$/
  const colorAsk = /^(?:what is|what's|whats) my favorite colou?r$/
  const bothAsk =
    /^(?:what is|what's|whats) my name and (?:my )?favorite colou?r$|^what do you remember about me$/
  const dogAsk =
    /^(?:what is|what's|whats) my dog(?:'s|’s) name$|^what (?:is my dog called|did i name my dog)$/
  const catAsk =
    /^(?:what is|what's|whats) my cat(?:'s|’s) name$|^what (?:is my cat called|did i name my cat)$/
  const cityAsk = /^(?:what city|where) do i live(?: in)?$/
  const answer = (text) => format('Local chat memory', text, retained)
  if (bothAsk.test(normalized)) {
    const parts = []
    if (facts.name) parts.push('Your name is ' + facts.name + '.')
    if (facts.color) parts.push('Your favorite color is ' + facts.color + '.')
    if (facts.dog) parts.push('Your dog is named ' + facts.dog + '.')
    if (facts.cat) parts.push('Your cat is named ' + facts.cat + '.')
    if (facts.city) parts.push('You live in ' + facts.city + '.')
    return answer(parts.join(' ') || 'I do not have those details in this chat.')
  }
  if (nameAsk.test(normalized))
    return answer(facts.name ? 'Your name is ' + facts.name + '.' : 'I do not know your name yet.')
  if (colorAsk.test(normalized))
    return answer(
      facts.color
        ? 'Your favorite color is ' + facts.color + '.'
        : 'I do not know your favorite color yet.',
    )
  if (dogAsk.test(normalized))
    return answer(
      facts.dog ? 'Your dog is named ' + facts.dog + '.' : 'I do not know your dog’s name yet.',
    )
  if (catAsk.test(normalized))
    return answer(
      facts.cat ? 'Your cat is named ' + facts.cat + '.' : 'I do not know your cat’s name yet.',
    )
  if (cityAsk.test(normalized))
    return answer(facts.city ? 'You live in ' + facts.city + '.' : 'I do not know where you live yet.')
  return null
}
