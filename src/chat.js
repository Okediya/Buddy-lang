import wasm from './chat/decode-wasm.js'
import { instantiate, decodeWith } from './chat/engine.js'
export { trainChat } from './chat/train.js'
import { decoder } from './chat-inference.js'
import {BuddyError} from './syntax.js'
import {chatLimits, chatRanges, words} from './chat/plan.js'
export {chatLimits,chatRanges,chatLine,words,chatPlan,parseChat} from './chat/plan.js'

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

export function chatWithDecoder(model, makeDecoder) {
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
  const run = makeDecoder(data, config, vocab, context, offset)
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
