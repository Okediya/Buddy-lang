import { BuddyError, lines } from './syntax.js'

export const speakers = ['bella', 'jasper', 'luna', 'bruno', 'rosie', 'hugo', 'kiki', 'leo']
export const sounds = [
  'rain',
  'thunder',
  'wind',
  'ocean',
  'heartbeat',
  'footsteps',
  'engine',
  'bird',
  'cat',
]
export const instruments = ['guitar', 'bass', 'kick', 'snare', 'hat']
export const voiceLimits = { events: 48, notes: 256, characters: 720, seconds: 60, line: 160 }
const mix = { volume: [0, 1], pan: [-1, 1], at: [0, 59], pitch: [-12, 12] }
export const voiceOptions = {
  voice: { speaker: speakers, room: [0, 1], phone: [0, 1] },
  say: {
    speaker: speakers,
    rate: [0.65, 1.5],
    duration: [0.12, 12],
    fromHz: [85, 350],
    toHz: [85, 350],
    ...mix,
  },
  sound: { duration: [0.05, 60], cutoff: [40, 10000], ...mix },
  note: { duration: [0.02, 12], tone: [0, 1], at: mix.at, pan: mix.pan, volume: mix.volume },
  pause: {},
}
export function parseVoice(source) {
  const nodes = []
  let characters = 0,
    notes = 0,
    cursor = 0,
    work = 0,
    audible = false
  lines(source, ({ take, peek, quoted, number, choice, fail, here }) => {
    const start = here()
    const kind = choice('command', nodes.length ? ['say', 'sound', 'note', 'pause'] : ['voice'])
    const node = { kind }
    if (kind === 'voice' || kind === 'say') {
      node.label = quoted(kind === 'say' ? voiceLimits.line : 80)
      if (!node.label.trim()) fail('E_VOICE', 'Expected nonempty text', undefined, start)
      if (kind === 'say') {
        if (!/[a-z0-9]/i.test(node.label))
          fail('E_VOICE', 'Use English words or digits for speech', undefined, start)
        characters += node.label.length
        if (characters > voiceLimits.characters)
          fail('E_LIMIT', 'Keep speech within 720 characters', undefined, start)
      }
    } else if (kind === 'note') {
      node.instrument = choice('instrument', instruments)
      node.hz = number('frequency', 25, 4000)
      notes++
    } else if (kind === 'pause') node.seconds = number('pause', 0.01, 60)
    else node.sound = choice('sound', sounds)
    const options = voiceOptions[kind]
    while (peek() !== undefined) {
      const at = here(),
        key = take()
      if (!Object.prototype.hasOwnProperty.call(options, key))
        fail('E_FIELD', 'Unexpected ' + kind + ' option ' + key.slice(0, 40), undefined, at)
      if (Object.prototype.hasOwnProperty.call(node, key))
        fail('E_DUPLICATE', 'Repeated ' + key, undefined, at)
      node[key] = key === 'speaker' ? choice('speaker', speakers) : number(key, ...options[key])
    }
    if (kind === 'say') {
      const contour = node.fromHz !== undefined || node.toHz !== undefined
      if (
        contour &&
        (node.fromHz === undefined || node.toHz === undefined || node.duration === undefined)
      )
        fail('E_FIELD', 'For a speech contour, set duration, fromHz and toHz together', undefined, start)
      if (node.duration !== undefined && node.pitch !== undefined)
        fail('E_FIELD', 'Use fromHz and toHz instead of pitch on timed speech', undefined, start)
    }
    const length =
      kind === 'pause' ? node.seconds : (node.duration ?? (kind === 'note' || kind === 'sound' ? 1 : 0))
    if ((node.at ?? cursor) + length > voiceLimits.seconds + 1e-9)
      fail('E_LIMIT', 'Keep the mix within 60 seconds', undefined, start)
    if (node.at === undefined) cursor += length
    if ((work += length) > 180 || notes > voiceLimits.notes || nodes.length - notes > voiceLimits.events)
      fail('E_LIMIT', 'Use up to 256 notes, 48 other events and 180 combined seconds', undefined, start)
    if (kind === 'sound' || kind === 'say' || kind === 'note') audible = true
    nodes.push(node)
  })
  if (!audible)
    throw new BuddyError('E_VOICE', 'Add a voice header and at least one say, note or sound line')
  return nodes
}
export function voiceLine({ kind, label, seconds, sound, instrument, hz, ...options }) {
  const value =
    kind === 'note'
      ? instrument + ' ' + hz
      : kind === 'pause'
        ? seconds
        : kind === 'sound'
          ? sound
          : JSON.stringify(label)
  return [kind, value, ...Object.entries(options).flat()].join(' ') + '\n'
}
