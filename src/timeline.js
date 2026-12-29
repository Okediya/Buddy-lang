// A track row is seconds, position offset, rotation offset (degrees), relative scale.
export function frames(text) {
  const rows = text.split('|')
  if (rows.length < 2 || rows.length > 32) return null
  let last = -1
  const result = []
  for (const row of rows) {
    const fields = row.split(',')
    if (fields.length !== 8 || fields.some((f) => !f.trim() || !Number.isFinite(Number(f)))) return null
    const keys = fields.map(Number)
    if (
      keys[0] <= last ||
      keys[0] > 600 ||
      (!result.length && keys[0] !== 0) ||
      keys[7] < 0.05 ||
      keys[7] > 20 ||
      keys.slice(1, 4).some((x) => Math.abs(x) > 100) ||
      keys.slice(4, 7).some((x) => Math.abs(x) > 3600)
    )
      return null
    last = keys[0]
    result.push(keys)
  }
  return result
}

export function sampleTrack(keys, time, ease = 'linear', repeat = 'once', out = new Float64Array(7)) {
  const duration = keys[keys.length - 1][0]
  let t = Math.max(0, time)
  if (repeat === 'loop') t %= duration
  else if (repeat === 'pingpong') t = duration - Math.abs(duration - (t % (duration * 2)))
  else t = Math.min(t, duration)
  let j = 1
  while (t > keys[j][0]) j++
  const a = keys[j - 1],
    b = keys[j]
  let f = (t - a[0]) / (b[0] - a[0])
  if (ease === 'smooth') f = f * f * (3 - 2 * f)
  if (ease === 'step' && f < 1) f = 0
  for (let i = 0; i < 7; i++) out[i] = a[i + 1] + (b[i + 1] - a[i + 1]) * f
  return out
}
