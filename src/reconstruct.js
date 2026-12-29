import { format } from './language.js'
import { sculptSide } from './sculpt.js'

const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x))
const hex = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'))
function sample({ map, width, height }, u, v) {
  const x = clamp(u) * (width - 1),
    y = clamp(v) * (height - 1),
    i = Math.floor(x),
    j = Math.floor(y)
  const a = j * width + i,
    b = j * width + Math.min(width - 1, i + 1),
    dy = j < height - 1 ? width : 0
  const tx = x - i,
    ty = y - j
  return (
    ((map[a] * (1 - tx) + map[b] * tx) * (1 - ty) + (map[a + dy] * (1 - tx) + map[b + dy] * tx) * ty) /
    255
  )
}

// Work in the upright input's own aspect ratio. The two neural grids can
// have independent resolutions. Explicit alpha always wins over saliency.
export function subject({ pixels, width: w, height: h, depth, mask }, whole = false) {
  if (
    !Number.isInteger(w) ||
    !Number.isInteger(h) ||
    w < 1 ||
    h < 1 ||
    w > sculptSide ||
    h > sculptSide ||
    pixels.length !== w * h * 4
  )
    throw Error('Invalid subject dimensions')
  const n = w * h,
    inside = new Uint8Array(n),
    field = new Float32Array(n)
  let count = 0,
    clear = 0
  for (let i = 0; i < n; i++) if (pixels[i * 4 + 3] < 32) clear++
  const alpha = clear > n * 0.01
  let minX = w,
    maxX = -1,
    minY = h,
    maxY = -1
  function include(i) {
    const x = i % w,
      y = Math.floor(i / w)
    minX = Math.min(x, minX)
    maxX = Math.max(x, maxX)
    minY = Math.min(y, minY)
    maxY = Math.max(y, maxY)
    inside[i] = 1
    count++
  }
  for (let i = 0; i < n; i++) {
    const u = ((i % w) + 0.5) / w,
      v = (Math.floor(i / w) + 0.5) / h
    field[i] = sample(depth, u, v)
    if (pixels[4 * i + 3] >= 120 && (alpha || whole || !mask || sample(mask, u, v) > 0.46)) include(i)
  }
  if (!count && alpha) throw Error('The image has no visible subject. Try another photo.')
  if (!alpha && count < Math.max(n * 0.012, 4))
    return subject({ pixels, width: w, height: h, depth, mask }, true)
  const full = !alpha && (whole || count > n * 0.94)
  const width = maxX - minX + 1,
    height = maxY - minY + 1
  const rgb = new Uint8Array(width * height * 3),
    z = new Float32Array(width * height),
    active = new Uint8Array(width * height)
  const left = new Int32Array(height).fill(width),
    right = new Int32Array(height).fill(-1)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const from = (y + minY) * w + x + minX,
        i = y * width + x
      if (!inside[from]) continue
      active[i] = 1
      z[i] = field[from]
      left[y] = Math.min(left[y], x)
      right[y] = Math.max(right[y], x)
      for (let c = 0; c < 3; c++) rgb[3 * i + c] = pixels[4 * from + c]
    }
  return { width, height, active, z, rgb, left, right, full, alpha }
}

// Distance to the outline gives a scale for the rounded volume. The two
// sweeps include internal openings and disconnected pieces of a silhouette.
function distances({ width: w, height: h, active }) {
  const d = new Float32Array(w * h)
  let max = 1
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      if (active[i])
        d[i] =
          x && y && x < w - 1
            ? Math.min(1 + d[i - 1], 1 + d[i - w], Math.SQRT2 + d[i - w - 1], Math.SQRT2 + d[i - w + 1])
            : 1
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x
      if (d[i])
        d[i] =
          y < h - 1 && x && x < w - 1
            ? Math.min(
                d[i],
                1 + d[i + 1],
                1 + d[i + w],
                Math.SQRT2 + d[i + w + 1],
                Math.SQRT2 + d[i + w - 1],
              )
            : 1
      max = Math.max(max, d[i])
    }
  return { d, max }
}
function smooth(field, part, passes) {
  const { width: w, active } = part
  let a = field.slice(),
    b = field.slice()
  for (let pass = 0; pass < passes; pass++) {
    for (let i = 0; i < a.length; i++)
      if (active[i]) {
        let sum = a[i] * 2,
          n = 2
        if (i % w && active[i - 1]) {
          sum += a[i - 1]
          n++
        }
        if (i % w !== w - 1 && active[i + 1]) {
          sum += a[i + 1]
          n++
        }
        if (active[i - w]) {
          sum += a[i - w]
          n++
        }
        if (active[i + w]) {
          sum += a[i + w]
          n++
        }
        b[i] = sum / n
      }
    ;[a, b] = [b, a]
  }
  return a
}
function form(part) {
  const { active, width: w, height: h, z, full } = part
  const { d, max } = distances(part)
  let low = 1,
    high = 0
  const depth = smooth(z, part, 5)
  for (let i = 0; i < z.length; i++)
    if (active[i]) {
      low = Math.min(low, depth[i])
      high = Math.max(high, depth[i])
    }
  const shape = new Float32Array(z.length),
    reverse = shape.slice()
  const range = Math.max(0.16, high - low)
  for (let i = 0; i < shape.length; i++)
    if (active[i]) {
      const t = (d[i] - 0.45) / max
      const dome = Math.sqrt(t * (2 - t))
      const local = (depth[i] - low) / range
      reverse[i] = full ? 0.25 : dome
      shape[i] = full ? 0.18 + 0.74 * local : dome * 0.65 + local * 0.35 * Math.min(1, t * 5)
    }
  return {
    field: smooth(shape, part, 4),
    reverse: smooth(reverse, part, 8),
    d,
    radius: max,
    scale: 4 / Math.max(w, h),
  }
}

// Saliency estimates can include a fringe of background. Move boundary
// samples a few pixels towards the interior, preserving narrow features.
function cleanEdge(part, d, max) {
  const { width: w, height: h, active, rgb } = part
  const pixels = rgb.slice()
  const inset = Math.min(13, Math.floor(max * 0.11))
  if (part.full || part.alpha || inset < 1) return pixels
  for (let i = 0; i < d.length; i++)
    if (active[i] && d[i] < inset * 1.8) {
      const target = inset + d[i] * 0.44
      let best = i
      for (let k = 0; k < inset; k++) {
        const p = best,
          x = p % w,
          y = Math.floor(p / w)
        for (const j of [
          x > 0 ? p - 1 : p,
          x + 1 < w ? p + 1 : p,
          y > 0 ? p - w : p,
          y + 1 < h ? p + w : p,
        ]) {
          if (d[j] > d[best]) best = j
        }
        if (best === p || d[best] >= target) break
      }
      for (let c = 0; c < 3; c++) pixels[i * 3 + c] = rgb[best * 3 + c]
    }
  return pixels
}

// Synthesize the missing material from overlapping local pigment samples
// near the silhouette. No frontal projection appears on the reverse.
function reverseColors(part, rgb, d, radius) {
  const { width: w, height: h, active } = part
  const rear = rgb.slice()
  if (radius < 4) return rear
  const grid = Math.max(4, Math.floor(radius * 0.34))
  const candidates = []
  for (let i = 0; i < d.length; i += 2)
    if (d[i] >= radius * 0.4 && d[i] <= radius * 0.64) candidates.push(i)
  if (!candidates.length) return rear
  let seed = 45217
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const accum = new Float32Array(w * h * 3),
    weights = new Float32Array(w * h)
  for (let cy = 0; cy < h + grid; cy += grid)
    for (let cx = 0; cx < w + grid; cx += grid) {
      let chosen,
        score = Infinity
      for (let j = 0; j < 16; j++) {
        const i = candidates[Math.floor(random() * candidates.length)]
        const side = Math.max(1, Math.floor(grid * 0.44))
        let variation = 0
        for (const shift of [side, -side, side * w, -side * w])
          for (let c = 0; c < 3; c++) variation += Math.abs(rgb[3 * i + c] - rgb[3 * (i + shift) + c])
        const diff =
          Math.hypot((i % w) - cx, Math.floor(i / w) - cy) +
          radius * (0.68 * random() + variation * 0.00145)
        if (diff < score) {
          chosen = i
          score = diff
        }
      }
      const theta = random() * Math.PI * 2,
        cos = Math.cos(theta),
        sin = Math.sin(theta)
      for (let y = Math.max(0, cy - grid); y < Math.min(h, cy + grid); y++)
        for (let x = Math.max(0, cx - grid); x < Math.min(w, cx + grid); x++) {
          const i = y * w + x
          if (!active[i]) continue
          const u = x - cx,
            v = y - cy
          const dx = u + 0.11 * grid * Math.sin((5 * y) / grid + x / grid),
            dy = v + 0.13 * grid * Math.cos((4 * x) / grid - y / grid)
          const from =
            chosen +
            Math.round(0.8 * (dx * cos - dy * sin)) +
            w * Math.round(0.8 * (dx * sin + dy * cos))
          if (!active[from]) continue
          const weight = ((1 - (u / grid) ** 2) * (1 - (v / grid) ** 2)) ** 3
          weights[i] += weight
          for (let c = 0; c < 3; c++) accum[i * 3 + c] += weight * rgb[from * 3 + c]
        }
    }
  for (let i = 0; i < d.length; i++)
    if (weights[i]) {
      const t = clamp((d[i] - 1) / Math.max(1, radius * 0.13))
      for (let c = 0; c < 3; c++) {
        const p = i * 3 + c
        rear[p] = Math.round(rgb[p] * (1 - t) + (accum[p] * t) / weights[i])
      }
    }
  return rear
}
// Register a rear view by height and occupied row extents. Opposite
// viewpoints reverse the horizontal direction. Gaps use inferred color.
function match(front, rear, x, y) {
  const j = Math.round((y / Math.max(1, front.height - 1)) * (rear.height - 1))
  if (rear.right[j] < rear.left[j]) return -1
  const u = (x - front.left[y]) / Math.max(1, front.right[y] - front.left[y])
  const k = j * rear.width + Math.round(rear.right[j] - u * (rear.right[j] - rear.left[j]))
  return rear.active[k] ? k : -1
}
const color = (rgb, i) => '#' + hex[rgb[3 * i]] + hex[rgb[3 * i + 1]] + hex[rgb[3 * i + 2]]
export function reconstruct(front, { rear, label = 'Subject', thickness = 1, credit = '' } = {}) {
  const { width: w, height: h, active } = front
  const { field, reverse, radius, scale, d } = form(front)
  const rgb = cleanEdge(front, d, radius)
  const back = rear && form(rear).field
  const palette = reverseColors(front, rgb, d, radius)
  if (!front.full && !front.alpha && radius > 12) {
    // Preserve detail through the rim where one front-facing pixel spans
    // many side-facing vertices. Blend toward the reconstructed material.
    for (let i = 0; i < d.length; i++)
      if (active[i] && d[i] < radius * 0.11) {
        const t = clamp(1 - d[i] / (radius * 0.11))
        for (let c = 0; c < 3; c++) {
          const p = i * 3 + c
          const v = palette[p]
          rgb[p] = Math.round(rgb[p] * (1 - t) + v * t)
        }
      }
  }
  const bands = []
  for (let y = 0; y < h; y++) {
    const row = []
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      if (!active[i]) {
        row.push('-')
        continue
      }
      const j = rear ? match(front, rear, x, y) : -1
      const rearColor = j < 0 ? color(palette, i) : color(rear.rgb, j)
      const fade = front.full || radius < 5 ? 1 : Math.min(1, (d[i] - 0.65) / 2.35)
      const a = Math.max(1, Math.round(field[i] * 500 * fade))
      const b = Math.max(
        1,
        Math.round(500 * fade * (j >= 0 ? back[j] : reverse[i] * 0.9 + field[i] * 0.1)),
      )
      row.push([a, -b, color(rgb, i), rearColor].join(','))
    }
    bands.push(row.join(' '))
  }
  const depth = clamp((front.full ? 1.35 : 2 * radius * scale) * thickness, 0.08, 8)
  const node = {
    kind: 'sculpt',
    label: 'Subject',
    width: Math.max(0.1, +(w * scale).toFixed(5)),
    height: Math.max(0.1, +(h * scale).toFixed(5)),
    depth: +depth.toFixed(5),
    bands: bands.join('|'),
  }
  const title =
    label
      .replace(/[\x00-\x1f]/g, ' ')
      .trim()
      .slice(0, 80) || 'Subject'
  const world = {
    kind: 'world',
    label: title,
    grid: false,
    shadows: false,
    view: 'ortho',
    background: '#a8b6ce',
    angle: 0,
    pitch: 0,
    focus: 0,
    frame: 5.15,
    aspect: 1.06,
    light: 1,
    orbit: 45,
  }
  return (
    (credit ? '// ' + credit.replace(/[\r\n]/g, ' ') + '\n' : '') +
    '// ' +
    (rear ? 'Rear reference fitted by silhouette.' : 'Hidden surfaces estimated from one view.') +
    '\n' +
    format([world, node])
  )
}
