import { BuddyError, lines } from '../syntax.js'
import { parseNetwork } from '../network.js'
import { trainBytePair, bytePairCodec, maxMerges } from './bytepair.js'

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
      (n.bytepair === undefined ? '' : ' tokenizer bytepair ' + n.bytepair) +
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
      if (peek() === undefined || peek() === 'tokenizer')
        Object.assign(node, { width: 64, heads: 4, layers: 2, epochs: 55, rate: 0.003, seed: 17 })
      else
        for (const [k, [min, max]] of Object.entries(chatRanges)) {
          choice('Setting', [k])
          node[k] = number(k, min, max, k !== 'rate')
        }
      if (peek() === 'tokenizer') {
        take()
        choice('Tokenizer', ['bytepair'])
        node.bytepair = number('bytepair', 0, maxMerges, true)
      }
      if (node.width % node.heads)
        fail('E_SHAPE', 'Width must divide evenly across heads', undefined, start)
      nodes.push(node)
    } else {
      if (rows.length >= chatLimits.rows) fail('E_LIMIT', 'Use up to 2048 examples', undefined, start)
      if (kind !== 'pair' && !(kind === 'also' && answer))
        fail('E_KIND', 'Use pair "question" "answer", then optional also lines', undefined, start)
      const label = quoted(320),
        bytepair = nodes[0].bytepair !== undefined
      const key = bytepair ? label : words(label).join(' ')
      if (!key.trim()) fail('E_DATA', 'Give the question at least one word', undefined, start)
      if (seen.has(key))
        fail('E_DUPLICATE', 'The same question already appears in training', undefined, start)
      seen.add(key)
      if (kind === 'pair') answer = quoted(900, { multiline: true })
      if (!answer.trim()) fail('E_DATA', 'Supply a nonempty answer', undefined, start)
      if (bytepair) {
        rows.push({ question: label, answer, start })
      } else {
        const question = key.split(' '),
          parts = answer.match(/\s*\S+/gu)
        longest = Math.max(longest, question.length + parts.length + 2)
        if (longest > chatLimits.context)
          fail('E_LIMIT', 'Use at most 94 words per training pair', undefined, start)
        rows.push({ q: question.map((w) => id(inputs, w)), a: parts.map((w) => id(outputs, w)) })
        if (inputs.size + outputs.size + 4 > chatLimits.vocabulary)
          fail('E_LIMIT', 'Vocabulary exceeds 2048 tokens', undefined, start)
      }
      nodes.push(kind === 'pair' ? { kind, label, reply: answer } : { kind, label })
    }
    if (peek() !== undefined) fail('E_EXTRA', 'Unexpected chat property')
  })
  if (!rows.length) throw new BuddyError('E_DATA', 'Include at least one question and answer pair')
  const { label, width, heads, layers } = nodes[0]
  if (nodes[0].bytepair !== undefined) {
    const texts = nodes.slice(1).flatMap((n) => (n.kind === 'pair' ? [n.label, n.reply] : [n.label]))
    const vocab = trainBytePair(texts, nodes[0].bytepair)
    const { encode } = bytePairCodec(vocab)
    for (const token of vocab) {
      id(inputs, token)
      id(outputs, token)
    }
    const answers = new Map()
    for (const [i, { question, answer, start }] of rows.entries()) {
      const q = encode(question)
      if (!answers.has(answer)) answers.set(answer, encode(answer))
      const a = answers.get(answer)
      if (q.length + a.length + 2 > chatLimits.context)
        throw new BuddyError('E_LIMIT', 'Use at most 94 byte-pair tokens per training pair', start)
      rows[i] = { q, a }
    }
  }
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
