// 24 kHz throughout. Input programs contain no executable expressions,
// filenames, network references, pretrained weights or audio samples.
import { BuddyError } from './syntax.js'
import { parseVoice, voiceLimits } from './voice.js'
import { fitSpeech, phoneMic, section } from './prosody.js'
import { instrumentPCM } from './instruments.js'
export const sampleRate = 24000
const TAU = 2 * Math.PI
const sin = (x) => Math.sin(x * TAU)
const clamp = (x) => Math.min(1, Math.max(0, x))
const frequency = (semitones) => 2 ** (semitones / 12)

// Resonators keep their phase between impulses. A new scene uses the same
// noise sequence on every render so timing edits are reproducible.
function resonator(hz, decay) {
  const r = Math.exp(-1 / (sampleRate * decay)),
    a = 2 * r * Math.cos((TAU * hz) / sampleRate)
  let y = 0,
    z = 0
  return (x) => {
    const o = x + a * y - r * r * z
    z = y
    y = o
    return o
  }
}
function effect({ sound, duration = 1, pitch = 0 }, seed) {
  const pcm = new Float32Array(Math.round(duration * sampleRate))
  const noise = () => 2 * ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296) - 1
  const scale = frequency(pitch)
  const drop = resonator(1640 * scale, 0.008),
    splash = resonator(3700 * scale, 0.004)
  let bass = 0,
    mid = 0,
    body = 0,
    phase = 0,
    impulse = 0
  for (let i = 0; i < pcm.length; i++) {
    const t = i / sampleRate,
      u = t / duration
    const n = noise()
    bass += 0.017 * scale * (n - bass)
    body += 0.053 * scale * (n - body)
    mid += 0.24 * scale * (n - mid)
    const gust = 0.65 + 0.19 * sin(0.33 * t) + 0.14 * sin(0.73 * t + 0.12)
    let x = 0
    switch (sound) {
      case 'rain':
        x =
          0.28 * body +
          0.09 * n +
          0.045 * mid +
          0.032 * drop(noise() > 0.9988 ? noise() : 0) +
          0.055 * splash(noise() > 0.996 ? noise() : 0)
        break
      case 'wind':
        x = (1.5 * bass + 0.24 * body + 0.025 * n) * gust ** 2
        break
      case 'ocean': {
        const wash = (0.5 + 0.5 * sin(0.19 * t - 0.16)) ** 2
        x = 1.05 * bass + (0.08 + 0.35 * wash) * body + (0.05 + 0.23 * wash) * mid + 0.07 * wash * n
        break
      }
      case 'thunder': {
        const boom = Math.exp(-u * 3.8) * (0.75 + 0.25 * sin(t * 3.4))
        x =
          boom * (4 * bass + 0.09 * mid + 0.14 * sin(scale * (43 * t + 2 * sin(0.7 * t)))) +
          Math.exp(-55 * t) * n * 0.5
        break
      }
      case 'heartbeat': {
        const beat = t % 0.84
        const pulse = (d, hz) => (d < 0 ? 0 : Math.exp(-24 * d) * (sin(d * hz * scale) + body * 0.48))
        x = 0.75 * pulse(beat, 59) + 0.48 * pulse(beat - 0.22, 75)
        break
      }
      case 'footsteps': {
        const step = t % 0.51
        impulse = step < 1 / sampleRate ? 0.82 + 0.17 * noise() : impulse
        x =
          impulse *
          (Math.exp(-34 * step) * (sin(82 * scale * step) + body) +
            Math.exp(-26 * Math.abs(step - 0.092)) * (mid * 0.45 + n * 0.08))
        break
      }
      case 'engine': {
        const throttle = Math.sin(Math.PI * u) ** 1.5
        phase += (scale * (31 + 140 * throttle + 1.1 * sin(6 * t) + 0.8 * n)) / sampleRate
        x =
          (0.37 + 0.5 * throttle) *
          (sin(phase) * 0.43 +
            sin(2 * phase) * 0.27 +
            sin(3 * phase) * 0.12 +
            0.09 * sin(5 * phase) +
            body * 0.42 +
            bass * 0.5)
        break
      }
      case 'bird': {
        const f = t % 1.45
        const v = f % 0.27
        phase +=
          (scale * (2040 + 410 * sin(3.7 * v - 0.21) + 210 * sin(1.4 * t) + 65 * sin(37 * t))) /
          sampleRate
        if (f < 0.81 && v < 0.2)
          x =
            Math.sin((Math.PI * v) / 0.2) ** 2 * (0.46 * sin(phase) + 0.045 * sin(2 * phase) + n * 0.013)
        break
      }
      case 'cat': {
        const meow = t % 1.35
        const glide = Math.sin(Math.PI * Math.min(meow / 0.95, 1))
        phase += (scale * (385 + 246 * glide + 18 * sin(t * 12))) / sampleRate
        if (meow < 0.95)
          x =
            glide ** 0.52 *
            (sin(phase) * 0.33 +
              sin(2 * phase) * 0.23 +
              sin(3 * phase) * 0.19 * (1 - glide) +
              0.051 * sin(5 * phase) +
              mid * 0.073)
        break
      }
    }
    pcm[i] = x
  }
  return pcm
}

// A short, decorrelated room tail. Feedback stays below unity for all settings.
function roomResponse(track, amount, side) {
  if (!amount) return
  const wet = new Float32Array(track.length)
  for (const delay of [709, 977, 1151, 1439]) {
    const d = delay + side * 47
    const ring = new Float32Array(d)
    let low = 0
    for (let i = 0; i < track.length; i++) {
      const j = i % d
      low += 0.61 * (ring[j] - low)
      ring[j] = track[i] + 0.54 * low
      wet[i] += low
    }
  }
  for (let i = 0; i < track.length; i++) track[i] += wet[i] * amount * 0.18
}

export function encodeWave(left, right) {
  const frames = left.length
  const wav = new Uint8Array(44 + 4 * frames),
    data = new DataView(wav.buffer)
  const u32 = (at, v) => data.setUint32(at, v, true),
    u16 = (at, v) => data.setUint16(at, v, true)
  const text = (at, s) => wav.set(new TextEncoder().encode(s), at)
  text(0, 'RIFF')
  u32(4, wav.length - 8)
  text(8, 'WAVEfmt ')
  u32(16, 16)
  u16(20, 1)
  u16(22, 2)
  u32(24, sampleRate)
  u32(28, 4 * sampleRate)
  u16(32, 4)
  u16(34, 16)
  text(36, 'data')
  u32(40, 4 * frames)
  let peak = 1
  for (let i = 0; i < frames; i++) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]))
  const gain = 32100 / peak
  for (let i = 0; i < frames; i++) {
    data.setInt16(44 + i * 4, Math.round(gain * left[i]), true)
    data.setInt16(46 + i * 4, Math.round(gain * right[i]), true)
  }
  return wav
}

export async function renderVoice(source, { speak, progress = () => {} } = {}) {
  const [header, ...events] = parseVoice(source)
  const max = sampleRate * voiceLimits.seconds
  const left = new Float32Array(max),
    right = new Float32Array(max)
  let cursor = 0,
    end = 0
  for (const [index, e] of events.entries()) {
    const start = e.at === undefined ? cursor : Math.round(e.at * sampleRate)
    let length
    if (e.kind === 'pause') length = Math.round(e.seconds * sampleRate)
    else {
      const speech = e.kind === 'say'
      const note = e.kind === 'note'
      const speaker = e.speaker ?? header.speaker ?? 'bella'
      progress({ index, total: events.length, name: speech ? speaker : note ? e.instrument : e.sound })
      if (speech && !speak) throw new BuddyError('E_SPEECH', 'This program needs a speech engine')
      const factor = speech ? frequency(e.pitch ?? 0) : 1
      // Compensate for resampling with the model's duration predictor.
      let pcm = speech
        ? await speak(e.label, speaker, Math.min(2, Math.max(0.5, (e.rate ?? 1) / factor)))
        : note
          ? instrumentPCM(e, sampleRate, start)
          : effect(e, index + 134)
      if (!(pcm instanceof Float32Array) || !pcm.length || !pcm.every(Number.isFinite))
        throw new BuddyError('E_SPEECH', 'Invalid speech samples')
      if (speech && e.duration !== undefined) {
        if (pcm.length > max) throw new BuddyError('E_LIMIT', 'Speech input exceeds 60 seconds')
        pcm = fitSpeech(pcm, e)
      }
      if (speech && header.phone) pcm = phoneMic(pcm, header.phone)
      if (e.kind === 'sound' && e.cutoff) pcm = section(pcm, e.cutoff, false)
      length = Math.ceil(pcm.length / factor)
      if (start + length > max)
        throw new BuddyError('E_LIMIT', 'Rendered sound exceeds 60 seconds. Shorten the script.')
      const angle = (((e.pan ?? 0) + 1) * Math.PI) / 4
      const gain = e.volume ?? (speech ? 1 : 0.65),
        l = gain * Math.cos(angle),
        r = gain * Math.sin(angle)
      const fadeIn = note ? 18 : speech ? 100 : Math.min(500, length / 5)
      const fadeOut = note ? Math.min(2400, length / 3) : fadeIn
      for (let i = 0; i < length; i++) {
        const p = i * factor,
          j = Math.floor(p)
        const envelope = clamp(Math.min(i / fadeIn, (length - 1 - i) / fadeOut))
        const value = (pcm[j] + ((pcm[j + 1] ?? 0) - pcm[j]) * (p - j)) * envelope
        // An opposite-polarity early reflection widens centered instruments
        // while leaving the mono sum unchanged. Keep hard pans isolated.
        const side = note && i >= 76 ? pcm[i - 76] * envelope * 0.52 * Math.min(l, r) : 0
        left[start + i] += l * value - side
        right[start + i] += r * value + side
      }
    }
    if (e.at === undefined) cursor += length
    end = Math.max(end, start + length)
    if (end > max)
      throw new BuddyError('E_LIMIT', 'Rendered sound exceeds 60 seconds. Shorten the script.')
  }
  if (header.room) end = Math.min(max, end + Math.round(sampleRate * 0.45))
  const a = left.subarray(0, end),
    b = right.subarray(0, end)
  roomResponse(a, header.room, 0)
  roomResponse(b, header.room, 1)
  return encodeWave(a, b)
}
