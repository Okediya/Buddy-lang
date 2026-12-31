import { BuddyError, lines } from './syntax.js'
import { words } from './chat/plan.js'
import { quantize, unpack } from './chat/quantize.js'

export const languageRanges = {
  vocabulary: [4, 32768],
  width: [4, 128],
  window: [1, 12],
  epochs: [1, 30],
  rate: [0.00001, 0.2],
  seed: [0, 2147483647],
}
export const objectives = ['next', 'masked']
export function parsePretrain(source) {
  let header
  lines(source, ({ here, take, quoted, choice, number, peek, fail }) => {
    const start = here()
    if (header || take() !== 'pretrain') fail('E_KIND', 'Use a single pretrain header', undefined, start)
    const label = quoted(80)
    if (!label.trim()) fail('E_LABEL', 'Give this model a name', undefined, start)
    choice('Setting', ['objective'])
    header = { kind: 'pretrain', label, objective: choice('Objective', objectives) }
    for (const [name, [min, max]] of Object.entries(languageRanges)) {
      choice('Setting', [name])
      header[name] = number(name, min, max, name !== 'rate')
    }
    if (peek() !== undefined) fail('E_EXTRA', 'Unexpected pretraining setting')
  })
  if (!header) throw new BuddyError('E_KIND', 'Start with pretrain and a name')
  return [header]
}
export function pretrainLine(h) {
  return (
    'pretrain ' +
    JSON.stringify(h.label) +
    ' objective ' +
    h.objective +
    Object.keys(languageRanges)
      .map((k) => ' ' + k + ' ' + h[k])
      .join('') +
    '\n'
  )
}
export const parameterCount = (v, d) => v * d + (v - 1) * (d + 1)
export const corpusLimit = 48 * 1024 * 1024
const badData = (message) => {
  throw new BuddyError('E_DATA', message)
}
function tokenize(text, accept) {
  if (typeof text !== 'string' || text.length > corpusLimit) badData('Use up to 48 MiB of text')
  let count = 0
  for (const match of text.matchAll(/[^\r\n]+/g)) {
    if (match[0].length > 65536) badData('Split long documents into lines of at most 65536 characters')
    const row = words(match[0])
    count += row.length
    if (count > 8000000) badData('Use up to 8 million words')
    if (row.length) accept(row)
  }
  if (!count) badData('Supply a plain text corpus containing words')
  return count
}

function dataset(text, ids) {
  const rows = [],
    starts = [0]
  let unknown = 0
  const total = tokenize(text, (row) => {
    for (const word of row) {
      const id = ids.get(word) ?? 0
      if (!id) unknown++
      rows.push(id)
    }
    starts.push(rows.length)
  })
  return { tokens: Uint16Array.from(rows), starts: Uint32Array.from(starts), total, unknown }
}

// A binary word tree makes each training step logarithmic in vocabulary size.
// Leaves v..2v-1 are word IDs. Internal nodes 1..v-1 learn left/right logits.
function engine(config, counts, parameters) {
  const { width: d, window: k, objective } = config,
    v = counts.length
  const input = parameters.subarray(0, v * d),
    output = parameters.subarray(v * d, (2 * v - 1) * d)
  const bias = parameters.subarray((2 * v - 1) * d)
  const pooled = new Float32Array(d),
    grad = new Float32Array(d)
  const context = new Int32Array(k * 2),
    position = new Float32Array(k * 2)
  const total = counts.reduce((a, b) => a + b, 0)
  function pool(tokens, index, start, end) {
    const stop = objective === 'next' ? index : Math.min(end, index + k + 1)
    const begin = Math.max(start, index - k)
    let n = 0,
      norm = 0
    pooled.fill(0)
    for (let i = begin; i < stop; i++) {
      if (i === index) continue
      const factor = 1 / Math.sqrt(Math.abs(index - i))
      const offset = tokens[i] * d
      context[n] = offset
      position[n++] = factor
      norm += factor * factor
      for (let j = 0; j < d; j++) pooled[j] += factor * input[offset + j]
    }
    if (n) {
      const scale = 1 / Math.sqrt(norm)
      for (let j = 0; j < d; j++) pooled[j] *= scale
      for (let i = 0; i < n; i++) position[i] *= scale
    }
    return n
  }
  function logit(parent) {
    let z = bias[parent - 1]
    const offset = (parent - 1) * d
    for (let j = 0; j < d; j++) z += pooled[j] * output[offset + j]
    return z
  }
  function pass(data, order, rate = 0) {
    const { tokens, starts, total: size, unknown } = data
    let cost = 0,
      baseline = 0,
      targets = 0
    for (let r = 0; r < order.length; r++) {
      const row = order[r],
        start = starts[row],
        end = starts[row + 1]
      for (let at = start; at < end; at++) {
        const n = pool(tokens, at, start, end)
        if (!n) continue
        const id = tokens[at]
        targets++
        baseline += Math.log(total / counts[id])
        if (rate) grad.fill(0)
        for (let node = id + v; node > 1; node >>= 1) {
          const parent = node >> 1,
            bit = node & 1,
            z = logit(parent)
          const wrong = bit ? -z : z
          cost += Math.max(0, wrong) + Math.log1p(Math.exp(-Math.abs(z)))
          if (!rate) continue
          const step = rate * (bit - 1 / (1 + Math.exp(-z)))
          bias[parent - 1] += step
          const offset = (parent - 1) * d
          for (let j = 0; j < d; j++) {
            grad[j] += step * output[offset + j]
            output[offset + j] += step * pooled[j]
          }
        }
        if (rate)
          for (let i = 0; i < n; i++) {
            const offset = context[i],
              scale = position[i]
            for (let j = 0; j < d; j++) input[offset + j] += scale * grad[j]
          }
      }
    }
    if (!targets) badData('Include at least one line with two words')
    if (!Number.isFinite(cost))
      throw new BuddyError('E_TRAIN', 'Training diverged. Lower the learning rate.')
    return {
      words: size,
      unknown,
      targets,
      loss: cost / targets,
      perplexity: Math.exp(cost / targets),
      unigramPerplexity: Math.exp(baseline / targets),
    }
  }
  function distribution(left, right) {
    const tokens = [...left, 0, ...right]
    if (!pool(tokens, left.length, 0, tokens.length)) badData('Give the model some context')
    const probabilities = new Float64Array(2 * v)
    probabilities[1] = 1
    for (let node = 1; node < v; node++) {
      const right = 1 / (1 + Math.exp(-logit(node)))
      probabilities[node * 2] = probabilities[node] * (1 - right)
      probabilities[node * 2 + 1] = probabilities[node] * right
    }
    return probabilities.subarray(v)
  }
  return { pass, distribution }
}
const indices = (n) => Uint32Array.from({ length: n }, (_, i) => i)

export function trainLanguage(source, text, { onEpoch } = {}) {
  const [config] = parsePretrain(source)
  const freq = new Map()
  const size = tokenize(text, (row) => {
    for (const word of row) {
      if (word.length > 128) badData('Use words of at most 128 characters')
      freq.set(word, (freq.get(word) ?? 0) + 1)
      if (freq.size > 500000) badData('Use at most 500000 distinct words')
    }
  })
  if (size * config.width * config.epochs > 2400000000) badData('Reduce corpus size, epochs or width')
  const sorted = [...freq]
    .sort(([a, x], [b, y]) => y - x || (a < b ? -1 : a > b ? 1 : 0))
    .slice(0, config.vocabulary - 1)
  if (!sorted.length) badData('No words in vocabulary')
  const vocabulary = ['<unk>', ...sorted.map((x) => x[0])]
  const data = dataset(text, new Map(vocabulary.map((w, i) => [w, i])))
  const counts = [Math.max(1, data.unknown), ...sorted.map((x) => x[1])]
  const v = counts.length,
    d = config.width
  const params = new Float32Array(parameterCount(v, d))
  let state = config.seed + 1
  function random() {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    return (state >>> 0) / 4294967296
  }
  for (let i = 0; i < v * d; i++) params[i] = (random() - 0.5) * 0.2
  const mass = new Float64Array(2 * v)
  mass.set(counts, v)
  for (let i = v - 1; i >= 1; i--) {
    mass[i] = mass[2 * i] + mass[2 * i + 1]
    params[(2 * v - 1) * d + i - 1] = Math.log(mass[2 * i + 1] / mass[2 * i])
  }
  const { pass } = engine(config, counts, params)
  const history = [],
    order = indices(data.starts.length - 1)
  for (let epoch = 1; epoch <= config.epochs; epoch++) {
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1)),
        t = order[i]
      order[i] = order[j]
      order[j] = t
    }
    const rate = config.rate * (1 - (0.8 * (epoch - 1)) / Math.max(1, config.epochs - 1))
    const report = pass(data, order, rate)
    history.push(report.loss)
    onEpoch?.({ epoch, rate, ...report })
  }
  return {
    format: 'buddy.language.v1',
    config,
    vocabulary,
    counts,
    history,
    words: size,
    parameters: params.length,
    bits: 8,
    weights: quantize(params, 8),
  }
}

export function compileLanguage(model) {
  const bad = () => {
    throw new BuddyError('E_MODEL', 'Invalid Buddy language model')
  }
  if (model?.format !== 'buddy.language.v1' || model.bits !== 8) bad()
  const { config, vocabulary, counts, parameters } = model
  if (!config || !objectives.includes(config.objective)) bad()
  for (const [k, [lo, hi]] of Object.entries(languageRanges)) {
    const x = config[k]
    if (!Number.isFinite(x) || x < lo || x > hi || (k !== 'rate' && !Number.isInteger(x))) bad()
  }
  if (
    !Array.isArray(vocabulary) ||
    vocabulary.length < 2 ||
    vocabulary.length > config.vocabulary ||
    vocabulary[0] !== '<unk>' ||
    vocabulary.some((w) => typeof w !== 'string' || !w || w.length > 128) ||
    !Array.isArray(counts) ||
    counts.length !== vocabulary.length ||
    counts.some((n) => !Number.isInteger(n) || n < 1 || n > 8000000) ||
    parameters !== parameterCount(vocabulary.length, config.width)
  )
    bad()
  const ids = new Map(vocabulary.map((w, i) => [w, i]))
  if (ids.size !== vocabulary.length) bad()
  const params = unpack(model, parameters, bad)
  const { pass, distribution } = engine(config, counts, params)
  function score(text) {
    const data = dataset(text, ids)
    return pass(data, indices(data.starts.length - 1))
  }
  function predict(text, limit = 5) {
    if (
      typeof text !== 'string' ||
      text.length > 4096 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100
    )
      badData('Supply a short prompt and 1 to 100 results')
    const parts = text.split('[MASK]')
    if (parts.length !== (config.objective === 'next' ? 1 : 2))
      badData(config.objective === 'next' ? 'Supply a prefix' : 'Use one [MASK] marker')
    const encode = (s) => words(s).map((w) => ids.get(w) ?? 0)
    const probs = distribution(encode(parts[0]), encode(parts[1] ?? ''))
    return Array.from(probs, (probability, i) => ({ word: vocabulary[i], probability }))
      .sort((a, b) => b.probability - a.probability)
      .slice(0, limit)
  }
  return { score, predict, embeddings: params.slice(0, config.width * vocabulary.length) }
}
