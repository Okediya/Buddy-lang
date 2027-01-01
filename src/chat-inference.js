// Incremental, batch-one version of python/buddy_torch.py's Tokens + Block.
// Weights are row major. Each invocation gets an empty attention cache.
function linear(x, { weight, bias }) {
  const out = new Float32Array(bias.length)
  let k = 0
  for (let i = 0; i < out.length; i++) {
    let value = bias[i]
    for (let j = 0; j < x.length; j++) value += weight[k++] * x[j]
    out[i] = value
  }
  return out
}
function norm(x, { weight, bias }) {
  let mean = 0,
    variance = 0
  for (const v of x) mean += v / x.length
  for (const v of x) variance += (v - mean) ** 2 / x.length
  const scale = 1 / Math.sqrt(variance + 1e-5)
  return x.map((v, i) => (v - mean) * scale * weight[i] + bias[i])
}
function gelu(x) {
  // Approximate erf(x / sqrt(2)) to match the training backend.
  const t = 1 / (1 + 0.3275911 * Math.abs(x) * Math.SQRT1_2)
  const tail =
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
    t *
    Math.exp((-x * x) / 2)
  return 0.5 * x * (x < 0 ? tail : 2 - tail)
}
function add(x, y) {
  for (let i = 0; i < x.length; i++) x[i] += y[i]
}
function attend(x, block, cache, headWidth) {
  const d = x.length
  const qkv = linear(norm(x, block.norm), block.qkv)
  cache.push(qkv)
  const out = new Float32Array(d)
  for (let h = 0; h < d; h += headWidth) {
    const scores = cache.map((kv) => {
      let score = 0
      for (let i = h; i < h + headWidth; i++) score += kv[d + i] * qkv[i]
      return score / Math.sqrt(headWidth)
    })
    const max = Math.max(...scores)
    const exp = scores.map((s) => Math.exp(s - max))
    const sum = exp.reduce((a, b) => a + b, 0)
    for (let p = 0; p < cache.length; p++) {
      const alpha = exp[p] / sum
      for (let i = h; i < h + headWidth; i++) out[i] += alpha * cache[p][2 * d + i]
    }
  }
  add(x, linear(out, block.proj))
  const y = linear(norm(x, block.ffNorm), block.expand).map(gelu)
  add(x, linear(y, block.reduce))
}
export function decoder(
  data,
  { width: d, heads, layers },
  vocab,
  context,
  offset,
  normalizeOutput = false,
) {
  let index = 0
  const take = (n) => data.subarray(index, (index += n))
  const affine = (rows, cols = 1) => ({ weight: take(rows * cols), bias: take(rows) })
  const embedding = take(vocab * d),
    position = take(context * d)
  const blocks = Array.from({ length: layers }, () => ({
    norm: affine(d),
    qkv: affine(3 * d, d),
    proj: affine(d, d),
    ffNorm: affine(d),
    expand: affine(4 * d, d),
    reduce: affine(d, 4 * d),
  }))
  const head = affine(vocab, d)
  if (index !== data.length) throw new Error('Mismatched tensor layout')

  const final = normalizeOutput
    ? { weight: new Float32Array(d).fill(1), bias: new Float32Array(d) }
    : null
  return generateTokens(vocab, context, offset, () => {
    const cache = blocks.map(() => [])
    return (p, token, predict) => {
      const x = embedding.slice(token * d, (token + 1) * d)
      add(x, position.subarray(p * d, (p + 1) * d))
      for (let i = 0; i < blocks.length; i++) attend(x, blocks[i], cache[i], d / heads)
      return predict ? linear(final ? norm(x, final) : x, head) : null
    }
  })
}

export function generateTokens(vocab, context, offset, sequence) {
  return (prompt, options = {}) => {
    const next = sequence()
    const tokens = [1, ...prompt, 2]
    const reply = []
    let confidence = 1
    for (let p = 0; p < context; p++) {
      const logits = next(p, tokens[p], p + 1 === tokens.length)
      if (!logits) continue
      let best = 3 // EOS, followed by reply tokens only
      for (let i = offset; i < vocab; i++) if (logits[i] > logits[best]) best = i
      let sum = Math.exp(logits[3] - logits[best])
      for (let i = offset; i < vocab; i++) sum += Math.exp(logits[i] - logits[best])
      if (!Number.isFinite(sum)) throw new Error('Unstable model weights')
      if (options.sample) best = options.sample(logits, best)
      confidence = Math.min(confidence, 1 / sum)
      if (best === 3) return { reply, confidence, complete: true }
      tokens.push(best)
      reply.push(best - offset)
      options.onToken?.(reply)
      if (reply.length === options.maxTokens) break
    }
    return { reply, confidence, complete: false }
  }
}
