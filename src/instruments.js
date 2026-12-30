// Oscillators and resonant noise. All frequencies are in Hz.
const tau = 2 * Math.PI
const wave = (cycles) => Math.sin(tau * cycles)

export function instrumentPCM({ instrument, hz, tone = 0.5, duration = 1 }, rate, start) {
  const samples = new Float32Array(Math.round(duration * rate))
  // The same hit always sounds the same, even after a spoken line is inserted.
  let seed = (Math.imul(start + 1, 2654435761) ^ Math.round(hz * 100)) >>> 0
  const noise = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2147483648 - 1
  const offset = noise()
  const string = instrument === 'guitar' || instrument === 'bass'
  const bass = instrument === 'bass'
  const color = 1 - Math.exp((-tau * (instrument === 'hat' ? hz : 850 + 3200 * tone)) / rate)
  const overtones = Math.min(9, Math.floor((0.46 * rate) / hz))
  let low = 0,
    mid = 0,
    body = 0,
    phase = 0,
    roll = 0
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate
    const n = noise()
    low += color * (n - low)
    mid += color * (low - mid)
    body += 0.105 * (mid - body)
    let value
    if (string) {
      // A plucked string starts slightly sharp. Upper partials die away first.
      const wobble = 0.00135 * wave(4.1 * t + offset) + 0.0008 * wave(0.8 * t)
      phase += (hz / rate) * (1 + 0.014 * Math.exp(-32 * t) + wobble)
      const attack = 1 - Math.exp(-t * (bass ? 90 : 152))
      const sustain = Math.exp(-(bass ? 0.49 : 0.72) * t)
      const second = (bass ? 0.08 + 0.46 * tone : 0.08 + tone) * Math.exp(-0.19 * t)
      const p = phase + offset
      let a = wave(p) + second * wave(2.0004 * p + 0.13)
      for (let k = 3; k <= overtones; k++) {
        const detuned = k * (1 + 0.000048 * (k * k - 1))
        const strength = ((bass ? 0.35 : 0.75) * (0.61 + tone) * Math.sin(k * 0.64)) / k
        a += wave(detuned * p + 0.07 * k) * strength * Math.exp(-t * (k - 2) * 0.49)
      }
      const pick = (mid - body) * (0.51 + 0.7 * tone) * Math.exp(-34 * t)
      value = 0.39 * Math.tanh(1.24 * a) * sustain * attack + 0.38 * pick
    } else if (instrument === 'kick') {
      // Short beater attack followed by a downward membrane sweep.
      const p = hz * (t + ((1.2 + 1.9 * tone) * (1 - Math.exp(-52 * t))) / 52)
      value = 0.75 * Math.tanh(1.44 * wave(p)) * Math.exp(-9 * t) + 0.28 * mid * Math.exp(-140 * t)
    } else if (instrument === 'snare') {
      const p = hz * (t + 0.007 * (1 - Math.exp(-21 * t)))
      const drum = wave(p) + 0.39 * wave(1.84 * p) + 0.26 * wave(2.87 * p)
      const wires = (mid - body) * (0.25 + tone) + 0.52 * body
      value = 0.51 * Math.tanh(drum * 1.52 * Math.exp(-19 * t) + wires * 1.67 * Math.exp(-27 * t))
    } else {
      const tick = 0.23 * wave(hz * t) * wave(1.37 * hz * t)
      value = 0.42 * (low - mid + tick) * Math.exp(-t * (62 - tone * 50))
    }
    roll += 0.69 * (value - roll)
    samples[i] = roll
  }
  return samples
}
