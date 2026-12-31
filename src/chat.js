export { indexText, textLimit } from './chat/reading.js'
import { quantize, unpack } from './chat/quantize.js'
import wasm from './chat/decode-wasm.js'
import { instantiate, decodeWith } from './chat/engine.js'
export { trainChat } from './chat/train.js'
import { decoder } from './chat-inference.js'
import { BuddyError } from './syntax.js'
import { chatLimits, chatRanges, words } from './chat/plan.js'
import { bytePairCodec, maxMerges } from './chat/bytepair.js'
export { bytePairCodec, trainBytePair } from './chat/bytepair.js'
export { chatLimits, chatRanges, chatLine, words, chatPlan, parseChat } from './chat/plan.js'

export function compileChat(model, { engine = 'auto' } = {}) {
  if (!['auto', 'wasm', 'js'].includes(engine))
    throw new BuddyError('E_ARGUMENT', 'Use auto, wasm or js for chat inference')
  let selected = 'js'
  const ask = chatWithDecoder(model, (data, config, vocab, context, offset) => {
    if (engine !== 'js') {
      try {
        const { api, params } = instantiate(wasm, config, vocab, offset)
        if (params.length !== data.length)
          throw new BuddyError('E_MODEL', 'Unexpected native tensor layout')
        params.set(data)
        selected = 'wasm'
        return decodeWith(api, offset, context)
      } catch (error) {
        if (error instanceof BuddyError) throw error
        if (engine === 'wasm')
          throw new BuddyError('E_WASM', 'WebAssembly SIMD unavailable. Try automatic inference.')
      }
    }
    return decoder(data, config, vocab, context, offset)
  })
  return Object.assign(ask, { engine: selected })
}

export function compactChat(model, bits = 6) {
  if (model?.format !== 'buddy.chat.v1' && model?.format !== 'buddy.chat.bpe.v1')
    throw new BuddyError('E_MODEL', 'Start with original buddy.chat.v1 or buddy.chat.bpe.v1 weights')
  const data = readModel(model).data
  return { ...model, format: model.format.replace(/v1$/, 'q1'), bits, weights: quantize(data, bits) }
}

function readModel(model) {
  const bad = () => {
    throw new BuddyError('E_MODEL', 'Invalid buddy.chat artifact')
  }
  const bpe = model?.format === 'buddy.chat.bpe.v1' || model?.format === 'buddy.chat.bpe.q1'
  if (!bpe && model?.format !== 'buddy.chat.v1' && model?.format !== 'buddy.chat.q1') bad()
  const { config, inputs, outputs } = model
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
  if (bpe !== (config.bytepair !== undefined)) bad()
  if (
    bpe &&
    (!Number.isInteger(config.bytepair) ||
      config.bytepair < 0 ||
      config.bytepair > maxMerges ||
      inputs.length > 256 + config.bytepair ||
      inputs.length !== outputs.length ||
      inputs.some((v, i) => outputs[i] !== v))
  )
    bad()
  const codec = bpe ? bytePairCodec(inputs) : null
  const size = (vocab + context) * d + layers * (12 * d * d + 13 * d) + vocab * (d + 1)
  if (model.parameters !== size) bad()
  return { data: unpack(model, size, bad), config, inputs, outputs, vocab, context, offset, codec }
}

export function chatWithDecoder(model, makeDecoder) {
  const { data, config, inputs, outputs, vocab, context, offset, codec } = readModel(model)
  const run = makeDecoder(data, config, vocab, context, offset)
  const ids = new Map(inputs.map((word, i) => [word, i + 4]))
  return (message) => {
    if (typeof message !== 'string' || message.length > 1024)
      throw new BuddyError('E_INPUT', 'Use up to 1024 characters')
    if (codec) {
      const prompt = codec.encode(message)
      if (!prompt.length) return { text: '', confidence: 0, coverage: 0, complete: false }
      if (prompt.length > context - 2) throw new BuddyError('E_INPUT', 'Use at most 94 byte-pair tokens')
      const { reply, ...info } = run(prompt.map((id) => id + 4))
      try {
        return { text: codec.decode(reply), coverage: 1, ...info }
      } catch (error) {
        if (error.diagnostic?.code !== 'E_UTF8') throw error
        return { text: '', confidence: 0, coverage: 1, complete: false }
      }
    }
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
