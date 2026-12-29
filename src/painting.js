// A painting consists of a ground and signed, soft elliptical brush marks.
// Radii describe the edge of the brush. Keep the paint in floating point until
// display so one layer can bring back detail in the shadows of an earlier one.
import { BuddyError, lines } from './syntax.js'

export const paintLimit = 6 * 1024 * 1024
export const paintNodes = 100000
const maxArea = 12_000_000
const maxWork = 220_000_000

export function isPainting(source) {
  return (
    typeof source === 'string' &&
    source.length <= paintLimit &&
    /^(?:\s*\/\/[^\n]*\n)*\s*painting(?:\s|$)/.test(source)
  )
}

export function parsePainting(source) {
  const nodes = []
  let work = 0,
    layers = 0
  lines(
    source,
    ({ here, choice, take, peek, number, quoted, fail }) => {
      if (nodes.length >= paintNodes) fail('E_LIMIT', 'Use up to 100000 painting statements')
      const kind = choice('statement', nodes.length ? ['layer', 'dab'] : ['painting'])
      const field = (name) => choice('field', [name])
      if (kind === 'painting') {
        const label = quoted(96)
        field('size')
        const width = number('width', 1, 4096, true),
          height = number('height', 1, 4096, true)
        if (width * height > maxArea) fail('E_LIMIT', 'Use at most 12 million pixels')
        field('ground')
        if (!/^#[0-9a-fA-F]{6}$/.test(peek())) fail('E_COLOR', 'Use a six-digit hex color')
        const ground = take()
        field('grain')
        const grain = number('grain', 0, 32)
        field('seed')
        const seed = number('seed', 0, 2147483647, true)
        nodes.push({ kind, label, width, height, ground, grain, seed })
      } else if (kind === 'layer') {
        if (++layers > 256) fail('E_LIMIT', 'Use at most 256 layers')
        const label = quoted(96)
        field('strength')
        nodes.push({ kind, label, strength: number('strength', 0, 2) })
      } else {
        if (!layers) fail('E_LAYER', 'Start a layer before the first dab')
        const pair = (name, lo, hi) => [number(name, lo, hi), number(name, lo, hi)]
        const at = pair('position', -4096, 8192)
        field('radii')
        const radii = pair('radius', 0.5, 4096)
        field('turn')
        const turn = number('turn', -360, 360)
        field('tint')
        const tint = [...pair('tint', -255, 255), number('tint', -255, 255)]
        const n = { kind, at, radii, turn, tint }
        work += footprint(n, 1).work
        if (work > maxWork) fail('E_LIMIT', 'Reduce the number or area of the brush marks')
        nodes.push(n)
      }
      if (peek() !== undefined) fail('E_FIELD', 'Unexpected painting field', undefined, here())
    },
    undefined,
    paintLimit,
  )
  if (!nodes.length) throw new BuddyError('E_PAINT', 'Missing painting header')
  return nodes
}

export function paintLine(n) {
  if (n.kind === 'painting')
    return (
      'painting ' +
      JSON.stringify(n.label) +
      ' size ' +
      n.width +
      ' ' +
      n.height +
      ' ground ' +
      n.ground +
      ' grain ' +
      n.grain +
      ' seed ' +
      n.seed
    )
  if (n.kind === 'layer') return 'layer ' + JSON.stringify(n.label) + ' strength ' + n.strength
  return (
    'dab ' +
    n.at.join(' ') +
    ' radii ' +
    n.radii.join(' ') +
    ' turn ' +
    n.turn +
    ' tint ' +
    n.tint.join(' ')
  )
}

function footprint(n, scale) {
  const theta = (n.turn * Math.PI) / 180
  const c = Math.cos(theta),
    s = Math.sin(theta)
  const rx = n.radii[0] * scale,
    ry = n.radii[1] * scale
  const dx = Math.ceil(Math.hypot(rx * c, ry * s)),
    dy = Math.ceil(Math.hypot(rx * s, ry * c))
  return { c, s, rx, ry, dx, dy, work: (2 * dx + 1) * (2 * dy + 1) }
}

// Pixel centres have integer coordinates. Scaling preserves the panel edges.
export function paintDab(buffer, width, height, n, strength, scale = 1) {
  const { c, s, rx, ry, dx, dy } = footprint(n, scale)
  const x = (n.at[0] + 0.5) * scale - 0.5,
    y = (n.at[1] + 0.5) * scale - 0.5
  const x0 = Math.max(0, Math.ceil(x - dx)),
    x1 = Math.min(width - 1, Math.floor(x + dx))
  const y0 = Math.max(0, Math.ceil(y - dy)),
    y1 = Math.min(height - 1, Math.floor(y + dy))
  const r = strength * n.tint[0],
    g = strength * n.tint[1],
    b = strength * n.tint[2]
  for (let j = y0; j <= y1; j++) {
    let p = 3 * (j * width + x0)
    for (let i = x0; i <= x1; i++, p += 3) {
      const u = ((i - x) * c + (j - y) * s) / rx,
        v = ((j - y) * c - (i - x) * s) / ry
      const t = 1 - u * u - v * v
      if (t <= 0) continue
      const w = t * t * t
      buffer[p] += w * r
      buffer[p + 1] += w * g
      buffer[p + 2] += w * b
    }
  }
}

// Smoothly interpolate a seeded grain field in panel coordinates at any scale.
function noise(x, y, seed) {
  let z = Math.imul(x, 374761393) + Math.imul(y, 668265263) + seed
  z = Math.imul(z ^ (z >>> 13), 1274126177)
  return ((z ^ (z >>> 16)) >>> 0) / 2147483648 - 1
}
function field(x, y, seed) {
  const i = Math.floor(x),
    j = Math.floor(y),
    u = x - i,
    v = y - j
  return (
    (1 - v) * ((1 - u) * noise(i, j, seed) + u * noise(i + 1, j, seed)) +
    v * ((1 - u) * noise(i, j + 1, seed) + u * noise(i + 1, j + 1, seed))
  )
}

export function paintSurface(nodes, width = nodes[0].width) {
  const { width: w, height: h, ground, seed, grain } = nodes[0]
  const scale = width / w,
    height = Math.max(1, Math.round(h * scale))
  if (!Number.isInteger(width) || width < 1 || width > 4096 || height > 4096 || width * height > maxArea)
    throw new BuddyError(
      'E_RENDER_LIMIT',
      'Keep each edge within 4096 and area within 12 million pixels',
    )
  let work = 0
  for (const n of nodes) if (n.kind === 'dab') work += footprint(n, scale).work
  if (work > maxWork) throw new BuddyError('E_RENDER_LIMIT', 'Choose a smaller render width')
  const rgb = new Float32Array(width * height * 3)
  const color = parseInt(ground.slice(1), 16)
  for (let p = 0; p < rgb.length; p += 3) {
    rgb[p] = color >> 16
    rgb[p + 1] = (color >> 8) & 255
    rgb[p + 2] = color & 255
  }
  let next = 1,
    strength = 1
  // A player can advance through the source without re-evaluating older dabs.
  function advance(end = nodes.length) {
    while (next < Math.min(end, nodes.length)) {
      const n = nodes[next++]
      if (n.kind === 'layer') strength = n.strength
      else if (strength) paintDab(rgb, width, height, n, strength, scale)
    }
  }
  function pixels(amount = grain) {
    const data = new Uint8ClampedArray(width * height * 4)
    for (let i = 0, p = 0; i < data.length; i += 4, p += 3) {
      let texture = 0
      if (amount) {
        const x = (((i / 4) % width) + 0.5) / scale - 0.5,
          y = (Math.floor(i / 4 / width) + 0.5) / scale - 0.5
        texture =
          amount *
          (field(x, y, seed) +
            0.72 * field(x / 2, y / 4, seed + 1) +
            0.42 * field(x / 5, y / 8, seed + 2))
      }
      data[i] = rgb[p] + texture
      data[i + 1] = rgb[p + 1] + texture
      data[i + 2] = rgb[p + 2] + texture
      data[i + 3] = 255
    }
    return data
  }
  return { width, height, advance, pixels }
}

export function renderPainting(source, width) {
  const surface = paintSurface(parsePainting(source), width)
  surface.advance()
  return { width: surface.width, height: surface.height, data: surface.pixels() }
}
