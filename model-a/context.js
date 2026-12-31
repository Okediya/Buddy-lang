import { compileChat, words } from 'buddy-lang/chat'
import { senses } from '../scripts/context-data.mjs'

// Keep a list of supported subjects, surrounding vocabulary and allowable
// answers. Only the transformer maps the surrounding words to a meaning.
const dictionary = new Map(
  senses.map(([word, ...rows]) => [
    word,
    {
      clues: new Set(rows.flatMap(([, , cues]) => cues.split(' '))),
      meanings: new Set(rows.map(([meaning]) => meaning)),
      examples: rows.map(([, example]) => example),
    },
  ]),
)
const key = (s) => s.normalize('NFC').toLowerCase()
export const examplesFor = (word) => dictionary.get(word)?.examples ?? []
const term = /^[^\s“”"‘’?,.!:;]{1,48}$/u
const unquote = (s) => s.trim().replace(/^["“‘']|["”’']$/gu, '')
const strip = (s) =>
  s
    .trim()
    .replace(/[.?!]+$/u, '')
    .trim()

// Custom definitions live alongside other session notes. Preserve original
// spelling in the reply, including diacritics and non-Latin scripts.
export function definition(text) {
  const match = /^(.{1,52}?) means (.{1,320})$/iu.exec(text.trim())
  if (!match || text.endsWith('?')) return null
  const name = unquote(match[1])
  if (!term.test(name) || !strip(match[2]) || /^(?:it|that|this|what|which|who|why|he|she)$/i.test(name))
    return null
  return { name, value: strip(match[2]) }
}

export function question(message) {
  const text = strip(message)
  const match =
    /^(?:please |can you )?(?:what does (?:the word )?(.+?) mean|(?:define|explain|what is the meaning of|what['’]s the meaning of|what is|what['’]s|meaning of) (?:a |an |the word )?(.+?))(?:(?: (?:in this sentence|in|when|here|as in)\b[ :,-]*|[,:] +)(.*)|$)/iu.exec(
      text,
    )
  const name = unquote(match ? (match[1] ?? match[2]) : text)
  if (!term.test(name)) return null
  return { name, context: unquote(match?.[3] ?? ''), explicit: Boolean(match) }
}
export function recallDefinition(message, memory) {
  const request = question(message)
  if (!request || request.context) return ''
  const item = lookup(request.name, memory)
  return item ? item.name + ' means ' + item.value + '.' : ''
}
function lookup(name, memory) {
  for (const line of memory.split('\n')) {
    const item = definition(line)
    if (item && key(name) === key(item.name)) return item
  }
}

export function teachHint(message) {
  const request = question(message)
  if (!request?.explicit || request.context) return ''
  return (
    'I haven’t learned “' +
    request.name +
    '” yet. You can teach me by typing “' +
    request.name +
    ' means …”'
  )
}

function identify(message, previous) {
  const direct = question(message)
  if (direct && dictionary.has(key(direct.name))) return { word: key(direct.name), text: direct.context }
  const text = strip(message)
  for (const [word, { examples }] of dictionary)
    if (examples.some((s) => strip(s).toLowerCase() === text.toLowerCase())) return { word, text }
  const terms = words(text)
  const prior = dictionary.get(previous)
  if (
    prior &&
    !direct?.explicit &&
    (terms.includes(previous) || terms.some((t) => prior.clues.has(t))) &&
    (!message.endsWith('?') || /^what about\b/i.test(text)) &&
    !/^(?:who|what(?! about)|why|how|where|when|can|could|please|tell|draw|make|give|remember|forget|show|write|explain)\b/i.test(
      text,
    )
  )
    return { word: previous, text }
  // Accept a natural example sentence, without intercepting unrelated
  // requests such as "What is my bank balance?" or "Draw a blue ball".
  if (
    !/^(?:the|a|an|i|he|she|it|we|they|my|our|his|her)\b/i.test(text) ||
    message.endsWith('?') ||
    /\b(?:means|than)\b/i.test(text)
  )
    return null
  const targets = [
    ...new Set(
      terms.filter((t) => dictionary.has(t) && terms.some((c) => dictionary.get(t).clues.has(c))),
    ),
  ]
  return targets.length === 1 ? { word: targets[0], text } : null
}

export function wordReader(model) {
  const predict = compileChat(model)
  function explain(word, text, memory) {
    const { clues, meanings, examples } = dictionary.get(word)
    const question =
      '“' + word + '” has several meanings. Can you give me a sentence or choose an example?'
    const tokens = words(text)
    if (tokens.length > 32 || /\b(?:not|never|without|neither|isn't|wasn't|except)\b/i.test(text))
      return question
    const infer = (context) => {
      let result
      try {
        result = predict(word + ': ' + context)
      } catch (error) {
        if (error.diagnostic?.code === 'E_INPUT') return ''
        throw error
      }
      return result.complete && result.confidence >= 0.8 && meanings.has(result.text) ? result.text : ''
    }
    const normalized = strip(text).toLowerCase()
    if (examples.some((s) => strip(s).toLowerCase() === normalized)) return infer(normalized) || question
    // Expand only explicit, single-word definitions from this chat. Neither
    // the original term nor the definition is added to the trained model.
    const expanded = tokens.map((t) => {
      if (clues.has(t) || t === word) return t
      const recalled = lookup(t, memory)
      return recalled && term.test(recalled.value) ? key(recalled.value) : t
    })
    const focus = [...new Set(expanded.filter((t) => clues.has(t)))]
    if (!focus.length || focus.length > 6) return question
    const votes = new Set(focus.map(infer).filter(Boolean))
    if (votes.size !== 1) return question
    const full = infer(normalized)
    const [answer] = votes
    if (full && full !== answer) return question
    return answer
  }
  return {
    wordSubject(message, previous) {
      return identify(message, previous)?.word ?? ''
    },
    wordReply(message, previous, memory) {
      if (definition(message) || recallDefinition(message, memory)) return ''
      const request = identify(message, previous)
      return request ? explain(request.word, request.text, memory) : ''
    },
  }
}
