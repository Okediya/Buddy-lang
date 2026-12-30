// A band is one horizontal section of the solid. Each occupied cell stores
// two signed coordinates (thousandths of depth) and two independent pigments.
export const sculptLimit = 12 * 1024 * 1024
export const sculptSide = 384
export const pigmentSide = 1440
export const pigmentBudget = 2 * 1024 * 1024

// Each sample is three sRGB bytes, exactly four base64 characters. The
// parser bounds the rows before the renderer allocates a color field.
function pigment(rows) {
  if (!rows) return null
  const lines = rows.split('|')
  const width = lines[0].length / 4,
    height = lines.length
  const pixels = new Uint8Array(width * height * 3)
  let offset = 0
  for (const line of lines) {
    const bytes = atob(line)
    for (let i = 0; i < bytes.length; i++) pixels[offset++] = bytes.charCodeAt(i)
  }
  return { width, height, pixels }
}
const cell = /^(-?\d{1,4}),(-?\d{1,4}),#([0-9a-f]{6}),#([0-9a-f]{6})$/i
export function readBand(row, visit) {
  const samples = row.split(' ')
  if (samples.length > sculptSide) return 0
  for (let i = 0; i < samples.length; i++) {
    if (samples[i] === '-') continue
    const m = cell.exec(samples[i])
    if (!m || +m[1] <= +m[2] || +m[1] > 1000 || +m[2] < -1000) return 0
    visit?.(i, +m[1], +m[2], parseInt(m[3], 16), parseInt(m[4], 16))
  }
  return samples.length
}
const linear = Float32Array.from({ length: 256 }, (_, i) =>
  i <= 10 ? i / 3294.6 : ((i / 255 + 0.055) / 1.055) ** 2.4,
)

// Join the front and rear grids around every outside edge, including holes.
// A diagonal contact has two distinct pairs of vertices so both shells close.
export function sculpt(n) {
  const rows = n.bands.split('|'),
    h = rows.length,
    w = rows[0].split(' ').length
  const stride = w + 2,
    size = stride * (h + 2)
  const z = new Int16Array(size * 2),
    colors = new Uint32Array(size * 2),
    mask = new Uint8Array(size)
  let active = 0
  rows.forEach((row, y) =>
    readBand(row, (x, f, b, c, d) => {
      const i = (y + 1) * stride + x + 1
      mask[i] = 1
      z[2 * i] = f
      z[2 * i + 1] = b
      colors[2 * i] = c
      colors[2 * i + 1] = d
      active++
    }),
  )
  let walls = 0
  for (let i = stride; i < size - stride; i++)
    if (mask[i]) walls += 4 - mask[i - 1] - mask[i + 1] - mask[i - stride] - mask[i + stride]
  const indices = new Uint32Array(12 * active + 6 * walls)
  // Store contiguous face ranges. A wall never interpolates between two
  // unrelated color fields. It keeps the colors supplied by its band.
  const front = pigment(n.frontRGB),
    rear = pigment(n.rearRGB)
  const layers =
    front || rear
      ? [
          { start: 0, count: 6 * active, ink: front },
          { start: 6 * active, count: 6 * active, ink: rear },
          { start: 12 * active, count: 6 * walls, ink: null },
        ]
      : null
  const cap = Math.min(4 * active, 2 * (w + 1) * (h + 1)) * 6
  const uv = layers ? new Float32Array((cap / 3) * 2) : null
  const xyz = new Float32Array(cap),
    tint = new Float32Array(cap)
  const shared = new Int32Array(size * 2).fill(-1)
  let count = 0,
    face = 0,
    wall = 12 * active
  function corner(x, y, owner) {
    const r = (y + 1) * stride + x + 1,
      l = r - 1,
      t = r - stride,
      q = t - 1
    const split =
      (mask[r] && mask[q] && !mask[l] && !mask[t]) || (mask[t] && mask[l] && !mask[q] && !mask[r])
    const key = 2 * r + (split && owner < l ? 1 : 0)
    if (shared[key] >= 0) return shared[key]
    const id = (shared[key] = count)
    const group = split ? [owner] : [l, r, q, t]
    const k = split ? 1 : mask[l] + mask[r] + mask[q] + mask[t]
    // Round single-cell stair steps on scanned silhouettes. Keep shared
    // corners, diagonal contacts, and the four frame corners intact.
    const bend = uv && active !== w * h && !split && (k === 1 || k === 3) ? (k === 1 ? 0.24 : -0.24) : 0
    const u = (x + bend * (mask[r] + mask[t] - mask[l] - mask[q])) / w
    const v = (y + bend * (mask[r] + mask[l] - mask[t] - mask[q])) / h
    for (let side = 0; side < 2; side++) {
      let sum = 0,
        red = 0,
        green = 0,
        blue = 0
      for (const i of group)
        if (mask[i]) {
          sum += z[2 * i + side]
          const c = colors[2 * i + side]
          red += linear[c >>> 16]
          green += linear[(c >> 8) & 255]
          blue += linear[c & 255]
        }
      if (uv) {
        uv[2 * count] = u
        uv[2 * count + 1] = v
      }
      const p = count++ * 3
      xyz[p] = (u - 0.5) * n.width
      xyz[p + 1] = (0.5 - v) * n.height
      xyz[p + 2] = (sum * n.depth) / (1000 * k)
      tint[p] = red / k
      tint[p + 1] = green / k
      tint[p + 2] = blue / k
    }
    return id
  }
  function quad(a, b, c, d, offset) {
    if (offset === undefined) {
      offset = wall
      wall += 6
    }
    indices[offset++] = a
    indices[offset++] = b
    indices[offset++] = c
    indices[offset++] = a
    indices[offset++] = c
    indices[offset++] = d
  }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y + 1) * stride + x + 1
      if (!mask[i]) continue
      const a = corner(x, y, i),
        b = corner(x, y + 1, i),
        c = corner(x + 1, y + 1, i),
        d = corner(x + 1, y, i)
      quad(a, b, c, d, face)
      quad(a + 1, d + 1, c + 1, b + 1, face + 6 * active)
      face += 6
      if (!mask[i - 1]) quad(a, a + 1, b + 1, b)
      if (!mask[i + stride]) quad(b, b + 1, c + 1, c)
      if (!mask[i + 1]) quad(c, c + 1, d + 1, d)
      if (!mask[i - stride]) quad(d, d + 1, a + 1, a)
    }
  const normals = new Float32Array(count * 3)
  for (let i = 0; i < indices.length; i += 3) {
    const a = 3 * indices[i],
      b = 3 * indices[i + 1],
      c = 3 * indices[i + 2]
    const u = xyz[b] - xyz[a],
      v = xyz[b + 1] - xyz[a + 1],
      w = xyz[b + 2] - xyz[a + 2]
    const x = xyz[c] - xyz[a],
      y = xyz[c + 1] - xyz[a + 1],
      z = xyz[c + 2] - xyz[a + 2]
    for (let j = i; j < i + 3; j++) {
      const p = indices[j] * 3
      normals[p] += v * z - w * y
      normals[p + 1] += w * x - u * z
      normals[p + 2] += u * y - v * x
    }
  }
  for (let p = 0; p < normals.length; p += 3) {
    const length = Math.hypot(normals[p], normals[p + 1], normals[p + 2]) || 1
    normals[p] /= length
    normals[p + 1] /= length
    normals[p + 2] /= length
  }
  return {
    geometry: {
      positions: xyz.slice(0, count * 3),
      colors: tint.slice(0, count * 3),
      normals,
      indices,
      ...(uv ? { uv: uv.slice(0, count * 2), layers } : {}),
    },
  }
}
