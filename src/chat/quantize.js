import { BuddyError } from '../syntax.js'

// Each block has one little-endian f32 scale and 32 signed codes, low bits
// first. A final partial block is padded. No code is loaded from the model.
const block = 32
const bytesPerBlock = (bits) => 4 + 4 * bits
const valid = (bits) => [4, 6, 8].includes(bits)
export function quantize(data, bits) {
  if (!valid(bits)) throw new BuddyError('E_ARGUMENT', 'Use 4, 6 or 8 bits')
  const bytes = new Uint8Array(Math.ceil(data.length / block) * bytesPerBlock(bits))
  const view = new DataView(bytes.buffer)
  const limit = (1 << (bits - 1)) - 1
  let pos = 0
  for (let i = 0; i < data.length; i += block) {
    const chunk = data.subarray(i, i + block)
    let peak = 0
    for (const x of chunk) peak = Math.max(peak, Math.abs(x))
    let scale = peak / limit
    // Fit scale to the actual distribution while keeping zero exact.
    for (let step = 0; scale && step < 3; step++) {
      let dot = 0,
        norm = 0
      for (const x of chunk) {
        const q = Math.min(limit, Math.round(Math.abs(x) / scale))
        dot += q * Math.abs(x)
        norm += q * q
      }
      if (norm) scale = dot / norm
    }
    view.setFloat32(pos, scale, true)
    pos += 4
    let word = 0,
      used = 0
    for (let j = 0; j < block; j++) {
      const x = chunk[j] ?? 0
      const q = scale ? Math.sign(x) * Math.min(limit, Math.round(Math.abs(x) / scale)) : 0
      word |= (q + limit) << used
      used += bits
      if (used >= 8) {
        bytes[pos++] = word & 255
        word >>>= 8
        used -= 8
      }
    }
  }
  let binary = ''
  for (let i = 0; i < bytes.length; i += 16384)
    binary += String.fromCharCode(...bytes.subarray(i, i + 16384))
  return btoa(binary)
}

export function unpack(model, size, bad, destination) {
  const { weights, format, bits } = model
  const compact =
    format === 'buddy.chat.q1' ||
    format === 'buddy.chat.bpe.q1' ||
    format === 'buddy.language.v1' ||
    format === 'buddy.nano.q1'
  if (compact && !valid(bits)) bad()
  const length = compact ? Math.ceil(size / block) * bytesPerBlock(bits) : size * 4
  if (typeof weights !== 'string' || weights.length !== 4 * Math.ceil(length / 3)) bad()
  let binary
  try {
    binary = atob(weights)
  } catch {
    bad()
  }
  if (binary.length !== length) bad()
  const bytes = new Uint8Array(length)
  for (let i = 0; i < length; i++) bytes[i] = binary.charCodeAt(i)
  const view = new DataView(bytes.buffer)
  if (destination !== undefined && (!(destination instanceof Float32Array) || destination.length !== size)) bad()
  const data = destination ?? new Float32Array(size)
  if (!compact) {
    for (let i = 0; i < size; i++) data[i] = view.getFloat32(4 * i, true)
  } else {
    const mask = (1 << bits) - 1,
      limit = mask >> 1
    let pos = 0
    for (let i = 0; i < size; i += block) {
      const scale = view.getFloat32(pos, true)
      if (!(scale >= 0) || !Number.isFinite(scale)) bad()
      pos += 4
      let word = 0,
        used = 0
      for (let j = 0; j < block; j++) {
        if (used < bits) {
          word |= bytes[pos++] << used
          used += 8
        }
        const code = word & mask
        if (code === mask || (i + j >= size && code !== limit)) bad()
        if (i + j < size) data[i + j] = (code - limit) * scale
        word >>>= bits
        used -= bits
      }
    }
  }
  if (!data.every(Number.isFinite)) bad()
  return data
}
