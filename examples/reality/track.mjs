import { train, compile } from 'buddy-lang/ml'
import { redCenter } from './pixels.mjs'

// Sorted channels describe brightness and color spread without fixing the
// detector to a red object. Fit a classifier against the training ID masks.
function feature(rgb, i) {
  const p = i * 3
  const a = rgb[p],
    b = rgb[p + 1],
    c = rgb[p + 2]
  const low = Math.min(a, b, c),
    high = Math.max(a, b, c)
  return [low, a + b + c - low - high, high].map((v) => Math.round((1000 * v) / 255) / 1000)
}

export function fitDetector(frames) {
  const lines = [
    'model "Ball pixels" inputs 3 classes 2 seed 7',
    'dense 6 tanh',
    'train epochs 200 rate 0.04',
  ]
  for (const { rgb, ids } of frames) {
    if (ids.length !== rgb.width * rgb.height)
      throw new Error('Mask and RGB must have the same dimensions')
    const classes = [[], []]
    ids.forEach((id, i) => classes[Number(id === 1)].push(i))
    for (const [label, indices] of classes.entries()) {
      if (!indices.length) throw new Error('Training frames must show the ball and background')
      for (let n = 0; n < 32; n++) {
        const i = indices[Math.floor(((n + 0.5) * indices.length) / 32)]
        lines.push('sample ' + feature(rgb.data, i).join(' ') + ' -> ' + label)
      }
    }
  }
  const source = lines.join('\n') + '\n'
  const { model } = train(source)
  return { source, model }
}

// A partially visible object gives a biased diameter. Ignore connected
// regions touching the image boundary, including the studio's dark flags.
export function locate({ width, height, data }, classify) {
  const mask = new Uint8Array(width * height)
  for (let i = 0; i < mask.length; i++) mask[i] = classify(feature(data, i)).class
  let largest = []
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue
    const queue = [i]
    let clipped = false
    mask[i] = 0
    const visit = (j) => {
      if (mask[j]) {
        mask[j] = 0
        queue.push(j)
      }
    }
    for (let k = 0; k < queue.length; k++) {
      const p = queue[k]
      if (p < width || p >= mask.length - width || p % width === 0 || p % width === width - 1)
        clipped = true
      if (p % width) visit(p - 1)
      if (p % width !== width - 1) visit(p + 1)
      visit(p - width)
      visit(p + width)
    }
    if (!clipped && queue.length > largest.length) largest = queue
  }
  if (largest.length < 12) return null
  let sum = 0
  for (const p of largest) sum += Math.floor(p / width) + 0.5
  return {
    center: sum / largest.length,
    diameter: 2 * Math.sqrt(largest.length / Math.PI),
    region: largest,
  }
}

export function measurements(images, classify) {
  if (
    images.length !== 2 ||
    images[0].width !== images[1].width ||
    images[0].height !== images[1].height
  )
    throw new Error('Expected two RGB frames of equal dimensions')
  const [a, b] = images.map(redCenter)
  const locations = images.map((im) => locate(im, classify))
  const [first, last] = locations
  return {
    original: a === null || b === null ? null : b - a,
    scaled: first && last ? (2 * (last.center - first.center)) / (first.diameter + last.diameter) : null,
    locations,
  }
}

export function fitGravity(rows, key) {
  const lines = [
    'model "Gravity from two frames" inputs 1 outputs 1 seed 7',
    'train epochs 1800 rate 0.25',
  ]
  for (const row of rows) {
    if (row[key] === null) throw new Error('Missing training detection')
    lines.push('sample ' + row[key] + ' -> ' + row.gravity)
  }
  const source = lines.join('\n') + '\n'
  const { model } = train(source)
  const infer = compile(model)
  return { source, model, estimate: (value) => (value === null ? null : infer([value]).values[0]) }
}

export function summarize(rows, key) {
  const errors = rows.filter((r) => r[key] !== null).map((r) => Math.abs(r[key] - r.gravity))
  return {
    detected: errors.length,
    total: rows.length,
    mae: errors.length ? errors.reduce((a, b) => a + b, 0) / errors.length : null,
  }
}
