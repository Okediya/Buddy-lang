// Static surfaces from a rectangular control net, a swept path or an axial section.
// The same tessellation feeds the direct player and the full editor.
import { Point } from './spatial.js'

export const patches = ['loft', 'tube', 'lathe']
export const finishes = ['lacquer', 'glass', 'carbon', 'rubber', 'alloy']
const tau = 2 * Math.PI
const lerp = (a, b, f) => a + (b - a) * f
// Nonuniform Hermite interpolation. Short segments retain the shape of a tight bevel.
function curve(row, u, smooth) {
  const f = u * (row.length - 1),
    i = Math.min(row.length - 2, Math.floor(f)),
    t = f - i
  const a = row[i - 1],
    b = row[i],
    c = row[i + 1],
    d = row[i + 2]
  if (!smooth || t === 0 || t === 1) return b.map((x, k) => lerp(x, c[k], t))
  const span = (x, y) => Math.sqrt(Math.hypot(...x.map((v, k) => v - y[k]))) || 1
  const h = span(b, c),
    p = a ? span(a, b) : 1,
    q = d ? span(c, d) : 1
  return b.map((x, k) => {
    const y = c[k]
    const m = y - x + (a ? h * ((x - a[k]) / p - (y - a[k]) / (p + h)) : 0)
    const n = y - x + (d ? h * ((d[k] - y) / q - (d[k] - x) / (q + h)) : 0)
    return x + (y - x) * t * t * (3 - 2 * t) + m * t * (1 - t) ** 2 - n * t * t * (1 - t)
  })
}
export function layout(n) {
  const lathe = n.kind === 'lathe',
    loft = n.kind === 'loft'
  const net = n.points
    .trim()
    .split('|')
    .map((r) =>
      r
        .trim()
        .split(/\s+/)
        .map((s) => s.split(',').map((v) => (v === '' ? NaN : Number(v)))),
    )
  if (
    net.length > (loft ? 36 : 1) ||
    net.length < (loft ? 2 : 1) ||
    net[0].length < 2 ||
    net[0].length > 64 ||
    net.some(
      (r) =>
        r.length !== net[0].length ||
        r.some(
          (p) =>
            p.length !== (lathe ? 2 : 3) ||
            p.some((v) => !Number.isFinite(v) || Math.abs(v) > 100) ||
            (lathe && p[1] < 0),
        ),
    )
  )
    return null
  const cols = loft ? (net[0].length - 1) * n.steps : n.sides
  const rows = ((loft ? net.length : net[0].length) - 1) * n.steps
  const count = (cols + 1) * (rows + 1) * n.copies * (n.mirror ? 2 : 1)
  return { net, rows, cols, count }
}
export function patch(n) {
  const { net, rows, cols, count } = layout(n)
  const positions = new Float32Array(3 * count),
    normals = new Float32Array(3 * count),
    uv = new Float32Array(2 * count)
  const indices = new Uint16Array(6 * cols * rows * n.copies * (n.mirror ? 2 : 1))
  const width = cols + 1,
    grid = []
  const lathe = n.kind === 'lathe',
    loft = n.kind === 'loft'
  if (loft) {
    const tracks = Array.from({ length: cols + 1 }, (_, i) =>
      net.map((row) => curve(row, i / cols, n.smooth)),
    )
    for (let j = 0; j <= rows; j++) for (const path of tracks) grid.push(curve(path, j / rows, n.smooth))
  } else {
    const path = Array.from({ length: rows + 1 }, (_, j) => curve(net[0], j / rows, n.smooth))
    const tangent = new Point(),
      a = new Point(1, 0, 0),
      b = new Point()
    for (let j = 0; j <= rows; j++) {
      const [x, y, z] = path[j]
      if (!lathe) {
        tangent
          .subVectors(new Point(...path[Math.min(rows, j + 1)]), new Point(...path[Math.max(j - 1, 0)]))
          .normalize()
        if (!tangent.lengthSq()) tangent.z = 1
        if (Math.abs(tangent.dot(a)) > 0.999) a.set(0, 1, 0)
        if (Math.abs(tangent.dot(a)) > 0.999) a.set(0, 0, 1)
        b.crossVectors(tangent, a).normalize()
        a.crossVectors(b, tangent).normalize()
      }
      for (let i = 0; i <= cols; i++) {
        const angle = (tau * i) / cols,
          c = Math.cos(angle),
          s = Math.sin(angle)
        if (lathe) grid.push([x, y * c, y * s])
        else
          grid.push([
            x + n.radius * (a.x * c + b.x * s),
            y + n.radius * (a.y * c + b.y * s),
            z + n.radius * (a.z * c + b.z * s),
          ])
      }
    }
  }
  const normal = [],
    du = new Point(),
    dv = new Point()
  const sub = (v, p, q) => v.set(p[0] - q[0], p[1] - q[1], p[2] - q[2])
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= cols; i++) {
      const k = j * width + i,
        p = grid[k]
      sub(
        du,
        grid[i === cols ? (loft ? k : k - cols + 1) : k + 1],
        grid[i === 0 ? (loft ? k : k + cols - 1) : k - 1],
      )
      sub(dv, grid[j === rows ? k : k + width], grid[j === 0 ? k : k - width])
      if (n.mirror && loft && p[0] === 0 && (i === 0 || i === cols) && Math.abs(du.x) > 1e-7)
        du.set(du.x, 0, 0)
      const v = new Point().crossVectors(du, dv).normalize()
      if (!v.lengthSq()) v.x = 1
      normal.push(v)
    }
  let offset = 0,
    id = 0
  for (let copy = 0; copy < n.copies; copy++) {
    const theta = n.radial ? (tau * copy) / n.copies : 0,
      c = Math.cos(theta),
      s = Math.sin(theta)
    for (const side of n.mirror ? [1, -1] : [1]) {
      for (let k = 0; k < grid.length; k++) {
        const i = k % width,
          j = Math.floor(k / width),
          v = offset + k
        const [x, y, z] = grid[k],
          p = normal[k]
        positions[v * 3] = side * (x + n.step[0] * copy)
        positions[v * 3 + 1] = y * c - z * s + n.step[1] * copy
        positions[v * 3 + 2] = z * c + y * s + n.step[2] * copy
        normals[v * 3] = side * p.x
        normals[v * 3 + 1] = p.y * c - p.z * s
        normals[v * 3 + 2] = p.z * c + p.y * s
        uv[2 * v] = i / cols
        uv[2 * v + 1] = j / rows
        if (i < cols && j < rows) {
          const r = v + (side === 1 ? 1 : width),
            b = v + (side === 1 ? width : 1)
          indices[id++] = v
          indices[id++] = r
          indices[id++] = b
          indices[id++] = b
          indices[id++] = r
          indices[id++] = v + width + 1
        }
      }
      offset += grid.length
    }
  }
  return { geometry: { positions, normals, indices, uv, version: 0 }, update() {} }
}
