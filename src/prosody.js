// Pitch-synchronous overlap-add for speech at 24 kHz. Time and pitch are
// independent. Unvoiced sounds retain their original spectrum.
const rate = 24000
const stride = 120
const clamp = (v, high) => Math.max(0, Math.min(high, v))

// Trim lead-in breaths and padding using short-term energy, then keep margins
// so initial consonants and the final release survive the edit.
function crop(pcm) {
  let peak = 0
  const energy = new Float32Array(Math.ceil(pcm.length / stride))
  for (let i = 0; i < pcm.length; i++) {
    const f = Math.floor(i / stride)
    energy[f] += pcm[i] * pcm[i]
    peak = Math.max(peak, energy[f])
  }
  let first = 0,
    last = energy.length - 1
  while (first < last && energy[first] < 0.023 * peak) first++
  while (last > first && energy[last] < 0.009 * peak) last--
  return pcm.subarray(Math.max(0, first * stride - 1200), (last + 1) * stride + 1680)
}

function pulseMap(x) {
  const low = new Float32Array(x.length)
  let a = 0,
    b = 0
  for (let i = 0; i < x.length; i++) {
    a += 0.27 * (x[i] - a)
    b += 0.27 * (a - b)
    low[i] = b
  }
  const lags = new Float32Array(304)
  const frames = []
  for (let center = 0; center < x.length; center += stride) {
    const from = Math.max(0, center - 336),
      to = Math.min(center + 336, x.length)
    let best = 0
    for (let lag = 60; lag <= 300; lag += 2) {
      let aa = 0,
        ab = 0,
        bb = 0
      for (let j = from; j < to - lag; j += 3) {
        const v = low[j],
          w = low[j + lag]
        aa += v * v
        ab += v * w
        bb += w * w
      }
      const corr = (2 * ab) / (aa + bb + 1e-7)
      lags[lag] = corr
      if (corr > best) best = corr
    }
    let period = 0
    for (let lag = 62; lag < 300; lag += 2) {
      if (lags[lag] > best * 0.86 && lags[lag] >= lags[lag - 2] && lags[lag] > lags[lag + 2]) {
        period = lag
        break
      }
    }
    frames.push({ period, weight: period ? clamp((best - 0.38) / 0.28, 1) : 0 })
  }
  return { frames, low }
}

export function fitSpeech(pcm, { duration, fromHz, toHz }) {
  const x = crop(pcm)
  const count = Math.round(duration * rate)
  const out = new Float32Array(count),
    weights = new Float32Array(count)
  const { frames, low } = pulseMap(x)
  const ratio = x.length / count
  let last = 0,
    lastIn = -1
  for (let t = 0; t < count;) {
    const at = Math.floor(t * ratio)
    const frame = frames[Math.floor(at / stride)]
    const { period, weight } = frame
    let center = at
    if (weight > 0) {
      // Find a nearby pulse peak. Align neighboring grains to the same
      // feature of their cycle instead of aligning the sample indices.
      const half = Math.round(period * 0.55)
      let best = -Infinity
      for (let j = Math.max(1, at - half); j < Math.min(at + half, x.length - 1); j++) {
        if (low[j] >= low[j - 1] && low[j] > low[j + 1] && low[j] > best) {
          best = low[j]
          center = j
        }
      }
    }
    const p = clamp((t / count - 0.5) / 0.3, 1)
    const curve = p * p * (3 - 2 * p)
    let hop = period || stride
    if (weight > 0 && fromHz !== undefined) {
      const target = fromHz + (toHz - fromHz) * curve
      const natural = rate / period
      const hz = target * (natural / target) ** 0.085
      hop = rate / hz
    }
    if (weight === 0 && lastIn >= 0 && Math.abs(lastIn + last - at) < stride * 0.5)
      center = lastIn + last
    const d = Math.round(t)
    const span = Math.max(stride, Math.round(hop * 1.17))
    for (let i = Math.max(-span, -center, -d); i < Math.min(span, x.length - center, count - d); i++) {
      const w = 0.5 + 0.5 * Math.cos((Math.PI * i) / span)
      out[d + i] += w * x[center + i]
      weights[d + i] += w
    }
    lastIn = center
    last = Math.round(hop)
    t += hop
  }
  for (let i = 0; i < count; i++) out[i] /= Math.max(0.2, weights[i])
  return out
}

// Narrow the speech band and lift consonants for a small phone microphone.
// Biquad state is local to each utterance. Mix with the unfiltered signal.
export function section(input, hz, highpass, q = Math.SQRT1_2) {
  const omega = (2 * Math.PI * hz) / rate
  const c = Math.cos(omega)
  const alpha = Math.sin(omega) / (2 * q)
  const norm = 1 / (1 + alpha)
  const gain = (1 + (highpass ? c : -c)) * 0.5 * norm
  const mid = highpass ? -2 : 2
  const output = new Float32Array(input.length)
  let x1 = 0,
    x2 = 0,
    y1 = 0,
    y2 = 0
  for (let i = 0; i < input.length; i++) {
    const y = gain * (input[i] + mid * x1 + x2) + norm * (2 * c * y1 - (1 - alpha) * y2)
    x2 = x1
    x1 = input[i]
    y2 = y1
    y1 = y
    output[i] = y
  }
  return output
}
export function phoneMic(input, amount) {
  const base = section(section(input, 286, true), 143, true)
  const focused = section(input, 1420, true, 0.87)
  for (let i = 0; i < base.length; i++) base[i] += focused[i] * 1.3
  const filtered = section(section(base, 4210, false), 4320, false)
  for (let i = 0; i < base.length; i++) base[i] = input[i] * (1 - amount) + filtered[i] * amount * 0.7
  return base
}
