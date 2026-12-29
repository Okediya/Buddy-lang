// Offline authoring tool for the example. Its only output is Buddy source.
// Input: 859 x 1280, interleaved 8-bit sRGB samples with no header.
import { readFileSync, writeFileSync } from 'node:fs'
import { paintDab, paintLine } from '../../src/painting.js'

const W = 859,
  H = 1280,
  N = W * H
const scan = readFileSync(process.argv[2])
if (scan.length !== 3 * N) throw Error('Expected 859 × 1280 RGB samples')
const target = new Float32Array(3 * N)
const residual = new Float32Array(3 * N)
let seed = 1503
const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
const root = {
  kind: 'painting',
  label: 'Mona Lisa',
  width: W,
  height: H,
  ground: '#634c38',
  grain: 6.6,
  seed: 1503,
}
const nodes = [root],
  marks = []
const ground = [99, 76, 56]

// Light from the sky is cooler than the ochre of the figure. Balance the
// public scan towards the supplied rendition before fitting the paint.
for (let p = 0; p < scan.length; p += 3) {
  const r = scan[p],
    g = scan[p + 1],
    b = scan[p + 2]
  const gold = Math.min(1, Math.max(0, (r - g + 2) / 42))
  const sky = Math.max(0, 1 - Math.floor(p / (3 * W)) / 320)
  const mid = Math.min(g / 80, 1)
  const warm = gold * mid
  target[p] = r * (0.965 + 0.041 * gold) + sky * 3 - 2
  target[p + 1] = g * 1.018 + warm * 3 - 0.7
  target[p + 2] = b * 1.03 + 1.5 + warm * 4 - sky * 9
}
// Suppress sampling noise in the reference. The rendering engine makes its
// own deterministic texture, independent of scan resolution or JPEG blocks.
const tmp = new Float32Array(3 * N)
for (let pass = 0; pass < 2; pass++) {
  for (let i = 0; i < 3 * N; i++) {
    const x = Math.floor(i / 3) % W
    tmp[i] = (target[i] * 2 + target[x ? i - 3 : i] + target[x === W - 1 ? i : i + 3]) / 4
  }
  for (let i = 0; i < 3 * N; i++)
    target[i] = (tmp[i] * 2 + tmp[i >= 3 * W ? i - 3 * W : i] + tmp[i < 3 * (N - W) ? i + 3 * W : i]) / 4
}
// Reinforce edge contrast on the lids, lips and the fingers.
const detail = target.slice()
for (let pass = 0; pass < 2; pass++) {
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      for (let c = 0; c < 3; c++) {
        let v = 0
        for (let k = -4; k <= 4; k++) v += detail[3 * (y * W + Math.max(0, Math.min(W - 1, x + k))) + c]
        tmp[(y * W + x) * 3 + c] = v / 9
      }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      for (let c = 0; c < 3; c++) {
        let v = 0
        for (let k = -4; k <= 4; k++) v += tmp[3 * (Math.max(0, Math.min(H - 1, y + k)) * W + x) + c]
        detail[(y * W + x) * 3 + c] = v / 9
      }
}
for (let p = 0; p < 3 * N; p += 3) {
  const x = (p / 3) % W,
    y = Math.floor(p / 3 / W)
  const emphasis = Math.exp(-(((x - 390) / 110) ** 2 + ((y - 334) / 104) ** 2))
  const amount = 0.17 + 0.28 * emphasis
  for (let k = p; k < p + 3; k++) target[k] += (target[k] - detail[k]) * amount
}
for (let i = 0; i < 3 * N; i++) residual[i] = target[i] - ground[i % 3]
const round = (x) => Math.round(x * 10) / 10
const clamp = (x) => Math.max(-255, Math.min(255, x))
const tilt = (a) => Math.round((a + 180) % 180)
function score(n, skip = 1) {
  // Solve for the least-squares RGB tint over the footprint of one brush.
  const x = n.at[0],
    y = n.at[1],
    rx = n.radii[0],
    ry = n.radii[1]
  const a = (n.turn * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a)
  const dx = Math.hypot(rx * c, ry * s),
    dy = Math.hypot(rx * s, ry * c)
  const x0 = Math.max(0, Math.ceil(x - dx)),
    y0 = Math.max(0, Math.ceil(y - dy))
  const x1 = Math.min(W - 1, Math.floor(x + dx)),
    y1 = Math.min(H - 1, Math.floor(y + dy))
  let r = 0,
    g = 0,
    b = 0,
    z = 0
  for (let j = y0; j <= y1; j += skip) {
    let p = 3 * (j * W + x0)
    for (let i = x0; i <= x1; i += skip, p += skip * 3) {
      const u = ((i - x) * c + (j - y) * s) / rx,
        v = ((j - y) * c - (i - x) * s) / ry
      const t = 1 - u * u - v * v
      if (t <= 0) continue
      const k = t * t * t
      r += k * residual[p]
      g += k * residual[p + 1]
      b += k * residual[p + 2]
      z += k * k
    }
  }
  if (z < 0.08) return 0
  const R = round(clamp(r / z)),
    G = round(clamp(g / z)),
    B = round(clamp(b / z))
  n.tint = [R, G, B]
  return (R * (2 * r - R * z) + G * (2 * g - G * z) + B * (2 * b - B * z)) * skip * skip
}
function candidate(x, y, rx, ry, turn) {
  return {
    kind: 'dab',
    at: [round(x), round(y)],
    radii: [Math.max(1.2, round(rx)), Math.max(1.2, round(ry))],
    turn: tilt(turn),
  }
}
function seek(start, steps, skip) {
  let n = start,
    best = score(n, skip)
  for (let step = 0; step < steps; step++) {
    const [x, y] = n.at,
      [rx, ry] = n.radii,
      a = (n.turn * Math.PI) / 180
    const t = 1 - (step / steps) * 0.7
    const u = (random() - 0.5) * rx * 0.64 * t,
      v = (random() - 0.5) * ry * 0.64 * t
    const m = candidate(
      x + u * Math.cos(a) - v * Math.sin(a),
      y + u * Math.sin(a) + v * Math.cos(a),
      rx * Math.exp((random() - 0.5) * t * 0.83),
      ry * Math.exp((random() - 0.5) * t * 0.82),
      n.turn + (random() - 0.5) * 42 * t,
    )
    if (m.radii[0] > 900 || m.radii[1] > 900) continue
    const gain = score(m, skip)
    if (gain > best) {
      n = m
      best = gain
    }
  }
  if (skip !== 1) score(n)
  return n
}
function region(x, y) {
  if (x > 303 && x < 493 && y > 256 && y < 327) return 'Eyes'
  if (x > 329 && x < 447 && y >= 327 && y < 429) return 'Smile'
  if (x > 295 && x < 515 && y > 160 && y < 465) return 'Face'
  if (x > 180 && x < 505 && y > 933 && y < 1192) return 'Hands'
  if ((x > 252 && x < 605 && y >= 110 && y < 563) || (x > 310 && x < 535 && y >= 550 && y < 692))
    return 'Veil and neckline'
  if (y > 800 || (y > 625 && x > 164 && x < 743)) return 'Sleeves and drapery'
  return 'Landscape'
}
function weight(x, y) {
  const zone = region(x, y)
  if (zone === 'Eyes' || zone === 'Smile') return 2.5
  if (zone === 'Hands' || zone === 'Face') return 1.5
  return 1
}
function rmse() {
  let err = 0
  for (let i = 0; i < 3 * N; i++) err += residual[i] ** 2
  return Math.sqrt(err / (3 * N)).toFixed(3)
}

function pass(label, radius, limit, density) {
  const first = marks.length
  const stride = radius / density,
    skip = Math.max(1, Math.floor(radius / 17))
  const pool = []
  for (let v = 0; v < H; v += stride)
    for (let u = 0; u < W; u += stride) {
      const x = Math.min(W - 1, u + stride * random()),
        y = Math.min(H - 1, v + stride * random())
      let best = 0,
        n
      const start = random() * 36
      for (let i = 0; i < 6; i++) {
        const d =
          i === 0
            ? candidate(x, y, radius * 0.84, radius * 0.84, 0)
            : candidate(x, y, radius * 1.38, radius * 0.44, start + (i - 1) * 36)
        const gain = score(d, skip)
        if (gain > best) {
          best = gain
          n = d
        }
      }
      if (best > 0) pool.push({ n, best, rank: best * weight(x, y) })
    }
  pool.sort((a, b) => b.rank - a.rank)
  const cutoff = pool[Math.min(pool.length - 1, Math.floor(limit * 1.5))]?.rank || 0
  for (const { n, best, rank } of pool) {
    if (marks.length - first >= limit) break
    const gain = score(n, skip)
    if (gain < best * 0.2 || (gain * rank) / best < cutoff * 0.52 || gain < 0.2) continue
    const d = seek(n, 17, skip)
    if (!d.tint) continue
    paintDab(residual, W, H, d, -1)
    marks.push(d)
  }
  // Coordinate descent updates the tint and geometry against all existing paint.
  for (let rep = 0; rep < 2; rep++)
    for (let i = marks.length - 1; i >= first; i--) {
      const n = marks[i]
      paintDab(residual, W, H, n, 1)
      const d = seek(n, 10, skip)
      if (d.tint) marks[i] = d
      paintDab(residual, W, H, marks[i], -1)
    }
  if (label) nodes.push({ kind: 'layer', label, strength: 1 })
  if (radius >= 15) nodes.push(...marks.slice(first))
  else {
    const groups = Map.groupBy(marks.slice(first), (n) => region(...n.at))
    for (const [area, group] of groups)
      nodes.push({ kind: 'layer', label: area + ' / ' + radius, strength: 1 }, ...group)
  }
  console.error(radius, marks.length - first, marks.length, rmse())
}
for (const args of [
  ['Ground and light', 288, 65, 2.5],
  ['Masses', 150, 190, 2.5],
  ['Silhouette', 84, 430, 2.6],
  ['Modelling', 46, 1100, 2.5],
  ['Sfumato', 26, 2900, 2.5],
  ['Glazes', 15, 6000, 2.3],
  [null, 9, 12500, 2.2],
  [null, 5.8, 19800, 1.8],
  [null, 3.7, 26500, 1.45],
])
  pass(...args)
const source =
  [
    '// After Leonardo da Vinci. Brush marks fitted to the C2RMF scan, Wikimedia Commons.',
    '// Centres and radii use panel units. Tint adds signed red, green and blue light.',
    ...nodes.map((n) => (n.kind === 'layer' ? '\n' : '') + paintLine(n)),
  ].join('\n') + '\n'
writeFileSync(process.argv[3], source)
console.error('Characters', source.length)
