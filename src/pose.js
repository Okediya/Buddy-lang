import { sampleTrack } from './timeline.js'
import { rad, transform } from './spatial.js'
import { dropState } from './drop.js'

// Direct WebGL and offline renders share the same local motion at any given second.
export function pose(n, keys, time, i, gravity = 9.81) {
  const at = [...n.at],
    turn = [...n.turn]
  let size = n.size
  if (n.drop) {
    at[1] = dropState(n, gravity, time).height
  } else if (keys) {
    const v = sampleTrack(keys, time, n.ease, n.repeat)
    for (let j = 0; j < 3; j++) {
      at[j] += v[j]
      turn[j] += v[3 + j]
    }
    size *= v[6]
  } else {
    const wave = Math.sin(time * 2 + (i + 1) * 1.65)
    if (n.motion === 'spin') turn[1] += (time * 2.3) / rad
    if (n.motion === 'sway') turn[2] += (wave * 0.22) / rad
    if (n.motion === 'float') at[1] += wave * 0.127
    if (n.motion === 'bounce') at[1] += Math.abs(Math.sin(time * 3)) * 0.75
    if (n.motion === 'pulse') size *= 1 + 0.13 * wave
  }
  return transform(at, turn, size)
}
