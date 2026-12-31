import { BuddyError, lines } from '../syntax.js'
import { parseNetwork } from '../network.js'

// Prompts and replies have distinct vocabularies. 0 = padding, 1 = begin,
// 2 = reply boundary, 3 = end. Word boundaries are part of reply tokens.
export const chatRanges = {
  width: [8, 128],
  heads: [1, 8],
  layers: [1, 4],
  epochs: [1, 200],
  rate: [0.00001, 0.1],
  seed: [0, 2147483647],
}
export const chatLimits = { rows: 2048, context: 96, vocabulary: 2048 }
export const words = (text) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replaceAll('’', "'")
    .match(/[\p{L}\p{N}]+(?:'[\p{L}]+)?/gu) ?? []
export function chatLine(n) {
  const head = n.kind + ' ' + JSON.stringify(n.label)
  if (n.kind === 'chat')
    return (
      head +
      Object.keys(chatRanges)
        .map((key) => ' ' + key + ' ' + n[key])
        .join('') +
      '\n'
    )
  return head + (n.kind === 'pair' ? ' ' + JSON.stringify(n.reply) : '') + '\n'
}

export function chatPlan(source) {
  const nodes = [],
    rows = [],
    inputs = new Map(),
    outputs = new Map(),
    seen = new Set()
  const id = (map, w) => {
    if (!map.has(w)) map.set(w, map.size)
    return map.get(w)
  }
  let answer,
    longest = 0
  lines(source, ({ here, peek, take, fail, choice, number, quoted }) => {
    const start = here(),
      kind = take()
    if (!nodes.length) {
      if (kind !== 'chat') fail('E_KIND', 'Start with chat and a name', undefined, start)
      const label = quoted(80),
        node = { kind, label }
      if (!label.trim()) fail('E_LABEL', 'Add a chat name', undefined, start)
      if (peek() === undefined)
        Object.assign(node, { width: 64, heads: 4, layers: 2, epochs: 55, rate: 0.003, seed: 17 })
      else
        for (const [k, [min, max]] of Object.entries(chatRanges)) {
          choice('Setting', [k])
          node[k] = number(k, min, max, k !== 'rate')
        }
      if (node.width % node.heads)
        fail('E_SHAPE', 'Width must divide evenly across heads', undefined, start)
      nodes.push(node)
    } else {
      if (rows.length >= chatLimits.rows) fail('E_LIMIT', 'Use up to 2048 examples', undefined, start)
      if (kind !== 'pair' && !(kind === 'also' && answer))
        fail('E_KIND', 'Use pair "question" "answer", then optional also lines', undefined, start)
      const label = quoted(320),
        question = words(label)
      if (!question.length) fail('E_DATA', 'Give the question at least one word', undefined, start)
      const key = question.join(' ')
      if (seen.has(key))
        fail('E_DUPLICATE', 'The same question already appears in training', undefined, start)
      seen.add(key)
      if (kind === 'pair') answer = quoted(900)
      const parts = answer.match(/\s*\S+/gu)
      if (!parts) fail('E_DATA', 'Supply a nonempty answer', undefined, start)
      longest = Math.max(longest, question.length + parts.length + 2)
      if (longest > chatLimits.context)
        fail('E_LIMIT', 'Use at most 94 words per training pair', undefined, start)
      rows.push({ q: question.map((w) => id(inputs, w)), a: parts.map((w) => id(outputs, w)) })
      if (inputs.size + outputs.size + 4 > chatLimits.vocabulary)
        fail('E_LIMIT', 'Vocabulary exceeds 2048 tokens', undefined, start)
      nodes.push(kind === 'pair' ? { kind, label, reply: answer } : { kind, label })
    }
    if (peek() !== undefined) fail('E_EXTRA', 'Unexpected chat property')
  })
  if (!rows.length) throw new BuddyError('E_DATA', 'Include at least one question and answer pair')
  const { label, width, heads, layers } = nodes[0]
  const vocabulary = inputs.size + outputs.size + 4
  const network =
    [
      'network ' + JSON.stringify(label) + ' tokens ' + chatLimits.context,
      'embedding ' + vocabulary + ' ' + width,
      'transformer ' + heads + ' ' + layers,
      'linear ' + vocabulary,
    ].join('\n') + '\n'
  const { parameters } = parseNetwork(network)
  return {
    nodes,
    rows,
    inputs: [...inputs.keys()],
    outputs: [...outputs.keys()],
    network,
    parameters,
    config: nodes[0],
  }
}
export const parseChat = (source) => chatPlan(source).nodes
