// A photo program is bound to one embedded original and one relative-depth map.
// There are no external URLs or executable statements in this program type.
import { BuddyError, lines } from './syntax.js'

export function parsePhoto(source) {
  let photo
  lines(source, ({ peek, take, fail, quoted, number }) => {
    if (photo || peek() !== 'photo') fail('E_PHOTO', 'Use a single photo declaration')
    take()
    photo = { kind: 'photo', label: quoted(96) }
    while (peek()) {
      const key = peek()
      if (key !== 'depth' && key !== 'focus') fail('E_FIELD', 'Expected depth or focus')
      if (Object.prototype.hasOwnProperty.call(photo, key)) fail('E_DUPLICATE', 'Repeated ' + key)
      take()
      photo[key] = number(key, 0, 1)
    }
  })
  if (!photo) throw new BuddyError('E_PHOTO', 'Expected a photo declaration')
  return { depth: 0.65, focus: 0.5, ...photo }
}

export function photoLine({ label, depth = 0.65, focus = 0.5 }) {
  return 'photo ' + JSON.stringify(label) + ' depth ' + depth + ' focus ' + focus + '\n'
}
