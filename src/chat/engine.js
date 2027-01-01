import { BuddyError } from '../syntax.js'

// The only executable bytes come from the package. Each model has its own
// memory, including a fresh key/value cache for every generated sequence.
export function instantiate(bytes, config, vocab, offset) {
  const binary = Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0))
  const { exports: api } = new WebAssembly.Instance(new WebAssembly.Module(binary), { math: Math })
  const { width, heads, layers } = config
  const size = api.configure(width, heads, layers, vocab, offset, config.context ?? 0)
  if (!size) throw new BuddyError('E_SHAPE', 'Unsupported native chat dimensions')
  const params = new Float32Array(api.memory.buffer, api.weights(), size)
  return { api, params }
}

export function decodeWith(api, offset, context) {
  const ids = new Int32Array(api.memory.buffer, api.tokens(), context + 1)
  return (prompt) => {
    ids[0] = 1
    ids.set(prompt, 1)
    const n = prompt.length + 2
    ids[n - 1] = 2
    const length = api.generate(n)
    if (length < 1) throw new BuddyError('E_MODEL', 'Unstable native chat output')
    const complete = ids[n + length - 1] === 3
    const reply = Array.from(ids.subarray(n, n + length - Number(complete)), (id) => id - offset)
    return { reply, complete, confidence: api.score() }
  }
}
