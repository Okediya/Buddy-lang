import { decoder } from './chat-inference.js'
import { BuddyError, lines } from './syntax.js'
import { parseNetwork } from './network.js'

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
export const chatLimits = { rows: 768, context: 96, vocabulary: 2048 }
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
      if (rows.length >= chatLimits.rows) fail('E_LIMIT', 'Use up to 768 examples', undefined, start)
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

export function compileChat(model) {
  const bad = () => {
    throw new BuddyError('E_MODEL', 'Invalid buddy.chat.v1 artifact')
  }
  if (model?.format !== 'buddy.chat.v1') bad()
  const { config, inputs, outputs, weights } = model
  const { context, vocabulary } = chatLimits
  for (const k of ['width', 'heads', 'layers']) {
    const n = config?.[k],
      [min, max] = chatRanges[k]
    if (!Number.isInteger(n) || n < min || n > max) bad()
  }
  const { width: d, heads, layers } = config
  if (d % heads || !Array.isArray(inputs) || !Array.isArray(outputs)) bad()
  const offset = 4 + inputs.length,
    vocab = offset + outputs.length
  if (vocab > vocabulary) bad()
  for (const list of [inputs, outputs]) {
    if (
      !list.length ||
      list.some((s) => typeof s !== 'string' || !s || s.length > 1024) ||
      new Set(list).size !== list.length
    )
      bad()
  }
  const size = (vocab + context) * d + layers * (12 * d * d + 13 * d) + vocab * (d + 1)
  if (
    model.parameters !== size ||
    typeof weights !== 'string' ||
    weights.length !== 4 * Math.ceil((size * 4) / 3)
  )
    bad()
  let binary
  try {
    binary = atob(weights)
  } catch {
    bad()
  }
  if (binary.length !== size * 4) bad()
  const bytes = new DataView(Uint8Array.from(binary, (c) => c.charCodeAt(0)).buffer)
  const data = Float32Array.from({ length: size }, (_, i) => bytes.getFloat32(i * 4, true))
  if (!data.every(Number.isFinite)) bad()
  const run = decoder(data, config, vocab, context, offset)
  const ids = new Map(inputs.map((word, i) => [word, i + 4]))
  return (message) => {
    if (typeof message !== 'string' || message.length > 1024)
      throw new BuddyError('E_INPUT', 'Use up to 1024 characters')
    const prompt = words(message)
    if (prompt.length > context - 2) throw new BuddyError('E_INPUT', 'Use at most 94 words')
    const known = prompt.filter((t) => ids.has(t))
    if (!known.length) return { text: '', confidence: 0, coverage: 0, complete: false }
    const { reply, ...info } = run(known.map((t) => ids.get(t)))
    return {
      text: reply.map((i) => outputs[i]).join(''),
      coverage: known.length / prompt.length,
      ...info,
    }
  }
}
