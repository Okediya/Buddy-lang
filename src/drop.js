// A sphere released at rest over y=0. Solve each arc analytically so seeking
// directly to a frame gives the same result as playing through it.
export function dropState(n, gravity, time, contact) {
  const radius = n.size / 2
  const first = Math.sqrt((2 * (n.at[1] - radius)) / gravity)
  if (time < first) return { height: n.at[1] - (gravity * time * time) / 2, velocityY: -gravity * time }
  let at = first
  let speed = gravity * first
  // The language caps restitution at 0.95. Settle sub-millimetre bounces.
  while (speed > 0) {
    contact?.({ at, speed })
    speed *= n.restitution
    if (speed * speed < 0.002 * gravity) break
    const next = at + (2 * speed) / gravity
    if (time < next) {
      const t = time - at
      return { height: radius + t * (speed - (gravity * t) / 2), velocityY: speed - gravity * t }
    }
    at = next
  }
  return { height: radius, velocityY: 0 }
}
