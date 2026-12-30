// Assisted measurement for a red ball in a stationary, side-on camera.
// One start point and the ruler scale are supplied by the operator.
export function trackStrip(images, times, { x, y, pixelsPerMeter: scale }) {
  const { width, height } = images[0]
  if (
    !Number.isInteger(x) ||
    !Number.isInteger(y) ||
    x < 0 ||
    x >= width ||
    y < 0 ||
    y >= height ||
    !Number.isFinite(scale) ||
    scale < 20 ||
    scale > 4 * height
  )
    throw new Error('Give the first ball center in pixels and the measured ruler scale')
  const band = Math.ceil(0.1 * scale)
  const left = Math.max(0, x - band),
    right = Math.min(width - 1, x + band)
  const signal = images.map(() => new Float64Array(height))
  for (let v = 0; v < height; v++)
    for (let u = left; u <= right; u++) {
      const p = 3 * (v * width + u)
      const red = images.map(({ data }) => data[p] - (data[p + 1] + data[p + 2]) / 2)
      const background = [...red].sort((a, b) => a - b)[Math.floor(images.length / 2)]
      red.forEach((z, i) => {
        signal[i][v] += Math.max(0, z - background - 5)
      })
    }
  const centers = [y]
  const half = Math.ceil(0.08 * scale),
    radius = Math.ceil(0.14 * scale)
  for (let i = 1; i < images.length; i++) {
    const rows = signal[i]
    const lo = Math.max(0, Math.floor(centers[i - 1] - 0.065 * scale))
    const hi = Math.min(height - 1, Math.ceil(centers[i - 1] + 15 * scale * (times[i] - times[i - 1])))
    let peak = lo,
      highest = 0
    for (let v = lo; v <= hi; v++) {
      let sum = 0
      for (let k = -half; k <= half; k++) sum += (rows[v + k] ?? 0) * (1 - Math.abs(k) / (half + 1))
      if (sum > highest) {
        peak = v
        highest = sum
      }
    }
    if (highest < 80) throw new Error('Insufficient red motion at frame ' + i)
    let sum = 0,
      weight = 0
    for (let k = peak - radius; k <= peak + radius; k++) {
      const w = rows[k] ?? 0
      sum += w * k
      weight += w
    }
    centers.push(sum / weight)
  }
  return centers
}
