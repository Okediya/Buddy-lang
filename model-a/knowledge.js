import { chatPlan, words } from 'buddy-lang/chat'
import { casual } from './dialogue.js'

const normalize = (text) => words(text).join(' ')
const upper = (text) => text[0].toUpperCase() + text.slice(1)
const sentence = (text) => text.replace(/[.?!]*$/, '.')
const checkAgain =
  /^(?:(?:wait|oh|wow|but) )?(?:really|for real|is that (?:right|true|so|correct)|are you (?:really )?sure|seriously|no way|how do you know|is it true|tell me more|more|go on|what else|yes really)$/

// IDs refer to noun senses, not just spelling. Only a path of explicit
// WordNet hypernyms can justify a category answer. No path means unknown.
export function nounIndex({ format, rows, senses }, english) {
  if (format !== 'buddy.nouns.v1' || !Array.isArray(rows) || rows.length > 100000)
    throw Error('Invalid noun graph')
  const names = new Map()
  for (const [id, [labels, parents, definition]] of rows.entries()) {
    if (
      !Array.isArray(labels) ||
      !parents.every((n) => Number.isInteger(n) && n >= 0 && n < rows.length)
    )
      throw Error('Invalid noun')
    if (typeof definition === 'number') {
      const name = labels[Math.floor(definition / 5)].toLowerCase()
      rows[id][2] = english.entries[name][definition % 5][1]
    }
    for (const label of labels) {
      const name = label.toLowerCase()
      if (!names.has(name)) names.set(name, id)
    }
  }
  function ids(name) {
    for (const key of [
      name,
      name.replace(/ies$/, 'y'),
      name.replace(/es$/, ''),
      name.replace(/s$/, ''),
    ]) {
      if (!names.has(key)) continue
      return Object.hasOwn(senses, key) ? senses[key] : [names.get(key)]
    }
    return []
  }
  function path(from, to) {
    const goals = new Set(to),
      seen = new Set(from),
      queue = from.map((id) => [id])
    for (let i = 0; i < queue.length && i < 120; i++) {
      const chain = queue[i]
      if (chain.length > 18) continue
      for (const parent of rows[chain.at(-1)][1]) {
        if (seen.has(parent)) continue
        if (goals.has(parent)) return [...chain, parent]
        seen.add(parent)
        queue.push([...chain, parent])
      }
    }
  }
  const label = (id) => rows[id][0][0]
  function find(prompt) {
    const category = prompt.match(
      /^(?:is|are) (?:an? |the )?(.{2,50}?) (?:an? |a kind of |a type of )?([a-z]{3,28})$/,
    )
    if (category) {
      const child = category[1],
        parent = category[2]
      const route = path(ids(child).slice(0, 3), ids(parent).slice(0, 3))
      if (route) {
        const chain = route.map(label)
        const brief = chain.length > 5 ? [chain[0], chain[1], ...chain.slice(-2)] : chain
        const single = label(route[0])
        const group = chain.at(-1)
        const article = (word) => (/^[aeiou]/i.test(word) ? 'an ' : 'a ')
        const specific = single.toLowerCase() === child || single.toLowerCase() + 's' === child
        return {
          topic: child,
          answer:
            (specific
              ? 'Yes. ' + upper(article(single)) + single + ' is ' + article(group) + group + '.'
              : 'One meaning of “' +
                child +
                '” is “' +
                single +
                '”, which is ' +
                article(group) +
                group +
                '.') +
            '\n\n' +
            brief.join(' → '),
        }
      }
    }
    const m = prompt.match(
      /^(who is|who was|tell me about|what is|what are|what's|define|explain|where is|where was|more) (?:a |an |the )?(.{2,70})$/,
    )
    if (!m) return
    const [, task, topic] = m
    const candidates = ids(topic)
    if (!candidates.length) return
    const id = candidates.find((n) => {
      const [labels, , description] = rows[n]
      if (task.startsWith('who'))
        return labels.some((x) => /^[A-Z].* [A-Z]/.test(x)) && /\b\d{3,4}\b/.test(description)
      if (task.startsWith('where'))
        return /\b(?:town|country|city|capital|port|located|island|region|river|province|lake|mountain|state|village|continent)\b/i.test(
          description,
        )
      return true
    })
    if (id === undefined) return
    const [labels, parents, gloss] = rows[id]
    const name = labels.find((x) => x.toLowerCase() === topic) ?? labels[0]
    const extra = parents.map(label).slice(0, 2).join(', ')
    return {
      topic,
      answer:
        task === 'more' && extra
          ? upper(name) + ' belongs to the category “' + extra + '”. ' + sentence(upper(gloss))
          : sentence(upper(name) + ' — ' + gloss),
    }
  }
  return { find }
}

export function referenceReader(source) {
  const facts = new Map()
  let info
  for (const node of chatPlan(source).nodes.slice(1)) {
    if (node.kind === 'pair') {
      const key = normalize(node.label)
      info = { answer: node.reply, topic: key.replace(/^(?:who is|what is|more) /, '') }
    }
    facts.set(normalize(node.label), info)
  }
  const card = (key) => facts.get(key)
  return (prompt, previous, nouns, atlas, follow) => {
    let text = casual(prompt)
      .replace(/^(?:do you know |can you tell me )who (.+?) (?:is|was)$/, 'who is $1')
      .replace(/^who(?:'s|s| was) /, 'who is ')
      .replace(/^(?:what's|whats) /, 'what is ')
      .replace(/^(?:and |sorry |no )?(?:i meant|i mean|what about|how about) /, 'tell me about ')
    const subject = previous.replace(/^(?:word|ref|web) /, '')
    if (
      previous.startsWith('atlas ') &&
      follow &&
      /^(?:and|for|how about|what about|i meant) /.test(prompt)
    ) {
      const continued = atlas?.(prompt, previous, undefined, follow)
      if (continued) return continued
    }
    const confirmation = checkAgain.test(normalize(prompt))
    if (confirmation && previous.startsWith('ref ')) {
      const more = card('more ' + subject)
      if (more) return { ...more, by: 'Buddy reference' }
      const details = atlas?.('more about ' + subject)
      if (details) return details
      const saved = card('who is ' + subject) ?? card('what is ' + subject)
      if (saved)
        return {
          ...saved,
          by: 'Buddy reference',
          answer: 'That’s what my saved notes say. ' + saved.answer,
        }
      text = 'more ' + subject
    }
    if (previous.startsWith('ref ') && /^(?:when|where|what|why|which|did|how|who) /.test(text)) {
      text = text.replace(/\b(?:she|he|they|it)\b/, subject)
      if (text === 'how old is elon musk') {
        const now = new Date()
        const age =
          now.getFullYear() -
          1971 -
          Number(now.getMonth() < 5 || (now.getMonth() === 5 && now.getDate() < 28))
        return {
          topic: subject,
          by: 'Buddy reference',
          answer:
            'Elon Musk was born on June 28, 1971. Based on your device’s date, he is ' +
            age +
            ' years old.',
        }
      }
    }
    const name = text.replace(/^(?:tell me about |what is |who is |explain |define )/, '')
    const result = card(text) ?? card('who is ' + name) ?? card('what is ' + name)
    if (result)
      return {
        ...result,
        by: 'Buddy reference',
        topic: name.includes('elon musk') ? 'elon musk' : result.topic,
      }
    const known = atlas?.(previous.startsWith('ref ') ? text : prompt, previous)
    if (known) return known
    // Prefer the existing specialized models for familiar definitions.
    if (
      /^(?:who is|where is|where was|more|are |is )/.test(text) ||
      /^(?:tell me about|what is|what are|explain|define) (?:an? |the )?\w+ \w+/.test(text)
    ) {
      const row = nouns?.find(text)
      if (row) return { ...row, by: 'WordNet 3.0' }
    }
  }
}

export const confirmation = (prompt) => checkAgain.test(normalize(prompt))
