import { BuddyError, lines } from './syntax.js'

export const dialogueRanges = {
  batch: [4, 2048],
  epochs: [1, 200],
  rate: [0.000001, 0.1],
  seed: [1, 2147483647],
}
export const dialogueBits = [4, 6, 8]
export const dialogueLimit = 2048

export function cleanTurn(text, user, at) {
  if (typeof text !== 'string' || text.length > 4096)
    throw new BuddyError('E_INPUT', 'Use up to 4096 characters per turn', at)
  if (/[\uD800-\uDFFF]/u.test(text)) throw new BuddyError('E_INPUT', 'Use well-formed Unicode text', at)
  text = text.normalize('NFKC').replaceAll('’', "'").trim().replace(/\s+/gu, ' ')
  if (user)
    text = text
      .toLowerCase()
      .replace(/[?!.]+$/, '')
      .trim()
  if (!text) throw new BuddyError('E_INPUT', 'Give each speaker a nonempty message', at)
  return ' ' + text
}
export function dialogueLine(node) {
  const head = node.kind + ' ' + JSON.stringify(node.label)
  if (node.kind !== 'dialogues')
    return head + (node.kind === 'also' ? '' : ' ' + JSON.stringify(node.reply)) + '\n'
  return (
    head +
    [...Object.keys(dialogueRanges), 'bits']
      .filter((k) => node[k] !== undefined)
      .map((k) => ' ' + k + ' ' + node[k])
      .join('') +
    '\n'
  )
}

// Each block starts a fresh context. "also" applies to the most recent turn.
// Bound the product of alternatives before allocating any expanded rows.
export function dialoguePlan(source) {
  const nodes = [],
    blocks = [],
    training = {}
  const openings = new Map()
  let block, turn, seen
  lines(source, ({ here, peek, take, quoted, number, fail }) => {
    const start = here(),
      kind = take()
    const error = (message, code = 'E_DATA') => fail(code, message, undefined, start)
    if (!nodes.length) {
      if (kind !== 'dialogues') error('Begin with dialogues and a name', 'E_KIND')
      const label = quoted(80)
      if (!label.trim()) error('Give this dataset a name', 'E_LABEL')
      while (peek() !== undefined) {
        const key = take()
        if (Object.hasOwn(training, key)) error('Duplicate setting ' + key, 'E_ARGUMENT')
        if (key === 'bits') {
          training.bits = number(key, 4, 8, true)
          if (!dialogueBits.includes(training.bits)) error('Use 4, 6 or 8 bits', 'E_NUMBER')
        } else {
          if (!Object.hasOwn(dialogueRanges, key)) error('Unknown training setting ' + key, 'E_KIND')
          training[key] = number(key, ...dialogueRanges[key], key !== 'rate')
        }
      }
      nodes.push({ kind, label, ...training })
      return
    }
    if (nodes.length > dialogueLimit) error('Use at most 2048 dialogue lines', 'E_LIMIT')
    if (kind === 'pair' || kind === 'validate') {
      block = { split: kind === 'pair' ? 'train' : 'valid', turns: [], start }
      blocks.push(block)
    } else if (!block || (kind !== 'then' && kind !== 'also'))
      error('Start with pair or validate, then use also or then', 'E_KIND')
    const label = quoted(4096)
    const key = cleanTurn(label, true, start)
    if (kind === 'also') nodes.push({ kind, label })
    else {
      if (block.turns.length >= 32) error('Use up to 32 turns per conversation', 'E_LIMIT')
      const reply = quoted(4096)
      cleanTurn(reply, false, start)
      nodes.push({ kind, label, reply })
      turn = { questions: [], reply }
      seen = new Set()
      block.turns.push(turn)
    }
    if (peek() !== undefined) fail('E_TRAILING', 'Unexpected text after the turn')
    if (seen.has(key)) error('Duplicate wording for the same turn')
    seen.add(key)
    turn.questions.push(label)
    if (block.turns.length === 1) {
      if (openings.has(key) && openings.get(key) !== block.split)
        error('Keep validation prompts out of the training set')
      openings.set(key, block.split)
    }
  })
  const train = [],
    valid = []
  let total = 0,
    characters = 0
  for (const { split, turns, start } of blocks) {
    let count = 1,
      length = 0
    for (const { questions, reply } of turns) {
      const prompts = questions.reduce((n, q) => n + cleanTurn(q, true).length, 0)
      length =
        length * questions.length + count * (prompts + questions.length * cleanTurn(reply, false).length)
      count *= questions.length
    }
    total += count
    characters += length
    if (total > 20000 || characters > 4000000)
      throw new BuddyError(
        'E_LIMIT',
        'Reduce alternatives to stay within 20000 conversations and four million characters',
        start,
      )
    const rows = split === 'valid' ? valid : train
    function expand(index, row) {
      if (index === turns.length) return rows.push(row)
      const { questions, reply } = turns[index]
      for (const q of questions) expand(index + 1, [...row, q, reply])
    }
    expand(0, [])
  }
  if (!train.length || !valid.length)
    throw new BuddyError('E_DATA', 'Include at least one pair and one separate validate conversation')
  return { nodes, blocks, train, valid, training }
}
