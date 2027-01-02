import { parseNetwork } from './network.js'
import { BuddyError } from './syntax.js'
import { cleanTurn } from './dialogues.js'
export { cleanTurn, dialoguePlan } from './dialogues.js'
import { bytePairCodec, trainSharedPairs } from './chat/bytepair.js'
import { decoder, generateTokens } from './chat-inference.js'
import { instantiate } from './chat/engine.js'
import nanoWasm from './chat/nano-wasm.js'
import nanoLongWasm from './chat/nano-long-wasm.js'
import nanoXLWasm from './chat/nano-xl-wasm.js'
import { unpack } from './chat/quantize.js'

// 0 reserved, 1 user, 2 assistant, 3 end of turn. Shared token IDs start at 4.
export function tokenNetwork(source) {
  const { nodes, parameters } = parseNetwork(source)
  const [network, embedding, block, output] = nodes
  if (
    nodes.length !== 4 ||
    network.input !== 'tokens' ||
    embedding.kind !== 'embedding' ||
    block.kind !== 'transformer' ||
    output.kind !== 'linear' ||
    embedding.vocabulary !== output.units
  )
    throw new BuddyError(
      'E_SHAPE',
      'Use tokens, embedding, transformer and a linear layer matching the vocabulary',
    )
  const { width, vocabulary } = embedding,
    context = network.shape[0]
  if (
    width < 8 ||
    width > 512 ||
    block.heads > 16 ||
    context < 4 ||
    context > 2048 ||
    vocabulary < 260 ||
    vocabulary > 4096
  )
    throw new BuddyError(
      'E_LIMIT',
      'Use width 8–512, up to 16 heads, 4–2048 positions and 260–4096 tokens',
    )
  const xl = context === 2048 && width === 512 && block.heads === 8 && block.depth === 8
  if (context > 256 && !xl && (width > 384 || block.heads > 8 || block.depth > 4))
    throw new BuddyError(
      'E_LIMIT',
      'Long Nano supports width up to 384 and four blocks, or XL: 2048 positions, width 512, eight heads and eight blocks',
    )
  return { width, heads: block.heads, layers: block.depth, vocabulary, context, parameters }
}
export function networkDataset(source, data, { fixedVocabulary } = {}) {
  const config = tokenNetwork(source)
  let characters = 0
  function prepare(rows, max) {
    if (!Array.isArray(rows) || !rows.length || rows.length > max)
      throw new BuddyError('E_DATA', 'Supply a nonempty, bounded conversation split')
    return rows.map((turns) => {
      if (!Array.isArray(turns) || !turns.length || turns.length % 2 || turns.length > 64)
        throw new BuddyError('E_DATA', 'Alternate user and assistant text in each conversation')
      return turns.map((s, i) => {
        const clean = cleanTurn(s, i % 2 === 0)
        if ((characters += clean.length) > 4000000)
          throw new BuddyError('E_LIMIT', 'Use up to four million characters')
        return clean
      })
    })
  }
  const train = prepare(data?.train, 200000),
    valid = prepare(data?.valid, 20000)
  // Every assistant turn contributes to loss, including intermediate turns.
  const keys = new Set()
  for (const row of train)
    for (let i = 1; i < row.length; i += 2) keys.add(JSON.stringify(row.slice(0, i)))
  if (valid.some((row) => row.some((_, i) => i % 2 && keys.has(JSON.stringify(row.slice(0, i))))))
    throw new BuddyError('E_DATA', 'Keep validation prompts out of the training set')
  const vocab = fixedVocabulary ?? trainSharedPairs(train.flat(), config.vocabulary - 260)
  if (vocab.length + 4 !== config.vocabulary)
    throw new BuddyError('E_DATA', 'Reduce vocabulary or supply more distinct training text')
  const codec = bytePairCodec(vocab, true)
  const encode = (turns) => {
    const ids = []
    for (const [i, text] of turns.entries()) {
      ids.push(i % 2 ? 2 : 1, ...codec.encode(text).map((t) => t + 4))
      if (i % 2) ids.push(3)
    }
    if (ids.length > config.context + 1)
      throw new BuddyError('E_LIMIT', 'Conversation exceeds the network context')
    return ids
  }
  return { config, vocab, train: train.map(encode), valid: valid.map(encode) }
}

export function networkTextDataset(source, data, { fixedVocabulary } = {}) {
  const config = tokenNetwork(source)
  let characters = 0
  function documents(items, limit) {
    if (!Array.isArray(items) || !items.length || items.length > limit)
      throw new BuddyError('E_DATA', 'Supply two nonempty text document splits')
    return [
      ...new Set(
        items.map((text) => {
          if (typeof text !== 'string' || !text.trim() || /[\uD800-\uDFFF]/u.test(text))
            throw new BuddyError('E_DATA', 'Supply nonempty well-formed text documents')
          const clean = text.normalize('NFKC').replace(/\s+/gu, ' ').trim()
          if (clean.length > 65535 || (characters += clean.length) > 4000000)
            throw new BuddyError(
              'E_LIMIT',
              'Use documents up to 65,535 characters and four million total characters',
            )
          return clean
        }),
      ),
    ]
  }
  const train = documents(data.train, 200000)
  const valid = documents(data.valid, 20000)
  const known = new Set(train)
  if (valid.some((doc) => known.has(doc)))
    throw new BuddyError('E_DATA', 'Hold out entire validation documents')
  const vocab = fixedVocabulary ?? trainSharedPairs(train, config.vocabulary - 260)
  if (vocab.length + 4 !== config.vocabulary)
    throw new BuddyError('E_DATA', 'Reduce vocabulary or supply more distinct training text')
  const codec = bytePairCodec(vocab, true)
  const encode = (docs) => {
    const rows = []
    for (const text of docs) {
      const ids = codec.encode(' ' + text).map((id) => id + 4)
      for (let start = 0; start < ids.length; start += config.context - 1) {
        const slice = ids.slice(start, start + config.context - 1)
        // Reserved zero marks a plain causal sequence, not a dialogue.
        rows.push([0, ...slice, 3])
      }
    }
    return rows
  }
  const training = encode(train),
    validation = encode(valid)
  const chunks = new Set(training.map((row) => row.join(',')))
  if (validation.some((row) => chunks.has(row.join(','))))
    throw new BuddyError('E_DATA', 'Validation contains a duplicate training text chunk')
  if (training.length > 200000 || validation.length > 20000)
    throw new BuddyError('E_LIMIT', 'Too many encoded text windows')
  return { config, vocab, train: training, valid: validation }
}

// Optional top-k sampling for experiments. Temperature zero is deterministic.
function sampleTop(logits, best, temperature, random) {
  const choices = []
  for (let i = 3; i < logits.length; i++) {
    if (logits[i] < logits[best] - 8 * temperature) continue
    let rank = choices.length
    while (rank > 0 && logits[i] > logits[choices[rank - 1]]) rank--
    if (rank < 12) {
      choices.splice(rank, 0, i)
      choices.length = Math.min(choices.length, 12)
    }
  }
  const weights = choices.map((id) => Math.exp((logits[id] - logits[best]) / temperature))
  let pick = random() * weights.reduce((a, b) => a + b, 0)
  for (const [j, id] of choices.entries()) if ((pick -= weights[j]) <= 0) return id
  return best
}

function buildDecoder(config, model, engine, bad) {
  const { context, vocabulary } = config
  if (engine !== 'js' && typeof WebAssembly === 'object') {
    try {
      const bytes = config.width === 512 && context === 2048 ? nanoXLWasm : context > 256 ? nanoLongWasm : nanoWasm
      const { api, params } = instantiate(bytes, config, vocabulary, 4)
      if (params.length !== config.parameters) bad()
      unpack(model, config.parameters, bad, params)
      const run = generateTokens(vocabulary, context, 4, () => (p, id, predict) => {
        const at = api.step(p, id, +predict)
        if (!at) throw new BuddyError('E_MODEL', 'Invalid token position')
        return predict ? new Float32Array(api.memory.buffer, at, vocabulary) : null
      })
      return { run, backend: 'wasm' }
    } catch (error) {
      if (engine === 'wasm') throw error
    }
  }
  if (engine === 'wasm') throw new BuddyError('E_WASM', 'WebAssembly unavailable')
  return { run: decoder(unpack(model, config.parameters, bad), config, vocabulary, context, 4, true), backend: 'js' }
}

export function compileNano(model, { engine = 'auto' } = {}) {
  if (!['auto', 'js', 'wasm'].includes(engine))
    throw new BuddyError('E_ARGUMENT', 'Choose auto, js or wasm')
  const bad = () => {
    throw new BuddyError('E_MODEL', 'Invalid token network checkpoint')
  }
  if (
    model?.format !== 'buddy.nano.q1' ||
    typeof model.source !== 'string' ||
    model.source.length > 65536
  )
    bad()
  const config = tokenNetwork(model.source)
  const { context, parameters, vocabulary } = config
  if (parameters !== model.parameters || model.vocab?.length !== vocabulary - 4) bad()
  const codec = bytePairCodec(model.vocab, true)
  const { run, backend } = buildDecoder(config, model, engine, bad)
  const encode = (text, user) => codec.encode(cleanTurn(text, user)).map((id) => id + 4)
  let active = false
  function generate(
    message,
    {
      history = [],
      temperature = 0,
      maxTokens = context > 256 ? 64 : context,
      random = Math.random,
      onText,
    } = {},
  ) {
    if (
      !Array.isArray(history) ||
      !Number.isFinite(temperature) ||
      temperature < 0 ||
      temperature > 2 ||
      !Number.isInteger(maxTokens) ||
      maxTokens < 1 ||
      maxTokens > context
    )
      throw new BuddyError(
        'E_INPUT',
        'Use a list of prior turns, temperature 0–2 and a valid reply length',
      )
    const prompt = encode(message, true)
    if (prompt.length > context - 3)
      throw new BuddyError('E_INPUT', 'This message exceeds the token context')
    const reserve = Math.min(maxTokens, Math.floor(context / 3))
    let retained = 0
    for (let i = history.length - 1; i >= 0; i--) {
      const pair = history[i]
      if (!Array.isArray(pair) || pair.length !== 2)
        throw new BuddyError('E_INPUT', 'Use [question, answer] history pairs')
      const previous = [...encode(pair[0], true), 2, ...encode(pair[1], false), 3, 1]
      if (previous.length + prompt.length + 2 + reserve > context) break
      prompt.unshift(...previous)
      retained++
    }
    if (active) throw new BuddyError('E_INPUT', 'Finish the current reply before generating another')
    active = true
    let result
    try {
      result = run(prompt, {
        maxTokens,
        sample: temperature ? (logits, best) => sampleTop(logits, best, temperature, random) : undefined,
        onToken: onText
          ? (tokens) => {
              let text
              try {
                text = codec.decode(tokens)
              } catch (error) {
                if (error.diagnostic?.code === 'E_UTF8') return
                throw error
              }
              onText(text.trimStart())
            }
          : undefined,
      })
    } finally {
      active = false
    }
    let text = ''
    // An incomplete byte sequence is possible at a token cutoff.
    let n = result.reply.length
    while (n) {
      try {
        text = codec.decode(result.reply.slice(0, n)).trim()
        break
      } catch (error) {
        if (error.diagnostic?.code !== 'E_UTF8') throw error
        n--
      }
    }
    return {
      text,
      complete: result.complete && n === result.reply.length,
      retained,
      promptTokens: prompt.length + 2,
      replyTokens: result.reply.length,
    }
  }
  return Object.assign(generate, { engine: backend })
}
