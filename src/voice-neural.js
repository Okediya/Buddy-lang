// KittenTTS Nano 0.8 int8. The adapter works with local files in Node and
// with same-origin files in a dedicated browser worker.
import { BuddyError } from './syntax.js'
import { speakers } from './voice.js'
const alphabet =
  '$;:,.!?¡¿—…"«»"" ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyzɑɐɒæɓʙβɔɕçɗɖðʤəɘɚɛɜɝɞɟʄɡɠɢʛɦɧħɥʜɨɪʝɭɬɫɮʟɱɯɰŋɳɲɴøɵɸθœɶʘɹɺɾɻʀʁɽʂʃʈʧʉʊʋⱱʌɣɤʍχʎʏʑʐʒʔʡʕʢǀǁǂǃˈˌːˑʼʴʰʱʲʷˠˤ˞↓↑→↗↘\'̩\'ᵻ'
const problem = (message) => new BuddyError('E_SPEECH', message)
async function tokensFor(text, phonemize) {
  // Keep punctuation for the duration model. Only pass plain words to
  // the pronunciation engine, excluding markup and control sequences.
  const words = text.replace(/[’‘]/g, "'").replace(/[^a-zA-Z0-9 '\-,.:!?;]/g, ' ')
  const pieces = []
  for (const part of words.match(/[^,.:!?;]+|[,.:!?;]+/g) ?? []) {
    if (/^[,.:!?;]/.test(part)) pieces.push(part[0])
    else if (part.trim()) pieces.push(...(await phonemize(part.trim(), 'en-us')))
  }
  if (!/[.!?]$/.test(pieces[pieces.length - 1] ?? '')) pieces.push('.')
  const phonemes = pieces
    .join(' ')
    .match(/[\p{L}\p{N}]+|[^\s]/gu)
    .join(' ')
  const ids = Array.from(phonemes, (c) => alphabet.lastIndexOf(c)).filter((id) => id >= 0)
  if (ids.length > 260 || ids.length < 2)
    throw problem('Use shorter English phrases and spell out long numbers.')
  return [0, ...ids, 0]
}
function trim(data) {
  let first = 0,
    last = data.length,
    peak = 0
  for (const v of data) peak = Math.max(peak, Math.abs(v))
  if (!(peak > 0.001) || !Number.isFinite(peak)) throw problem('No voice detected. Try different words.')
  const threshold = peak * 0.009
  while (first < last && Math.abs(data[first]) < threshold) first++
  while (last > first && Math.abs(data[last - 1]) < threshold) last--
  const pcm = data.slice(Math.max(0, first - 1536), Math.min(data.length, last + 2880))
  const level = Math.min(5, 0.89 / peak)
  for (let i = 0; i < pcm.length; i++) pcm[i] *= level
  return pcm
}
export function speechEngine(base, read) {
  const url = (name) => new URL(name, base).href
  let loading,
    budget = 0
  const profiles = new Map()
  async function load() {
    const [{ default: ort }, { phonemize }, weights] = await Promise.all([
      import(url('ort.mjs')),
      import(url('phonemizer.mjs')),
      read(url('nano-08.onnx')),
    ])
    ort.env.wasm.numThreads = 1
    ort.env.wasm.proxy = false
    ort.env.wasm.wasmPaths = base.href
    if (weights.byteLength !== 24369971) throw problem('Incomplete voice model. Reload and try again.')
    const session = await ort.InferenceSession.create(new Uint8Array(weights), {
      executionProviders: ['wasm'],
      enableCpuMemArena: false,
    })
    return { session, ort, phonemize }
  }
  return async (text, speaker, rate) => {
    if (!speakers.includes(speaker)) throw problem('Unknown speaker')
    loading ??= load()
    const { ort, session, phonemize } = await loading
    if (!profiles.has(speaker)) {
      const profile = await read(url(speaker + '.bin'))
      if (profile.byteLength !== 161 * 1024) throw problem('Incomplete voice profile')
      profiles.set(speaker, new Float32Array(profile))
    }
    const ids = await tokensFor(text, phonemize)
    if ((budget += ids.length) > 1800) throw problem('Shorten the spoken lines.')
    const p = Math.min(160, text.length) * 256
    const style = profiles.get(speaker).slice(p, p + 256)
    const prior = speaker === 'hugo' ? 0.9 : 0.8
    const feeds = {
      input_ids: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]),
      style: new ort.Tensor('float32', style, [1, 256]),
      speed: new ort.Tensor('float32', Float32Array.of(prior * rate), [1]),
    }
    let output
    try {
      output = await session.run(feeds)
      return trim(output.waveform.data)
    } finally {
      for (const tensor of [...Object.values(feeds), ...Object.values(output ?? {})]) tensor.dispose()
    }
  }
}
