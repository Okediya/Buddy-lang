// Column-major transforms. Buddy only allows uniform scales.
export const rad = Math.PI / 180
export function transform([x, y, z], [rx, ry, rz], s = 1) {
  const a = Math.cos(rx * rad),
    b = Math.sin(rx * rad),
    c = Math.cos(ry * rad),
    d = Math.sin(ry * rad)
  const e = Math.cos(rz * rad),
    f = Math.sin(rz * rad)
  return new Float64Array([
    s * (c * e + d * b * f),
    s * a * f,
    s * (c * b * f - d * e),
    0,
    s * (d * b * e - c * f),
    s * a * e,
    s * (d * f + c * b * e),
    0,
    s * d * a,
    -s * b,
    s * c * a,
    0,
    x,
    y,
    z,
    1,
  ])
}
export function product(a, b) {
  const out = new Float64Array(16)
  for (let j = 0; j < 16; j += 4)
    for (let i = 0; i < 4; i++)
      out[i + j] = a[i] * b[j] + a[i + 4] * b[j + 1] + a[i + 8] * b[j + 2] + a[i + 12] * b[j + 3]
  return out
}
export const identity = transform([0, 0, 0], [0, 0, 0])
export function scaleOf(m) {
  return Math.hypot(m[0], m[1], m[2])
}
export class Point {
  constructor(x = 0, y = 0, z = 0) {
    this.set(x, y, z)
  }
  set(x, y, z) {
    this.x = x
    this.y = y
    this.z = z
    return this
  }
  copy(p) {
    return this.set(p.x, p.y, p.z)
  }
  subVectors(p, q) {
    return this.set(p.x - q.x, p.y - q.y, p.z - q.z)
  }
  addScaledVector(p, k) {
    this.x += p.x * k
    this.y += p.y * k
    this.z += p.z * k
    return this
  }
  add(p) {
    return this.addScaledVector(p, 1)
  }
  sub(p) {
    return this.addScaledVector(p, -1)
  }
  multiplyScalar(k) {
    return this.set(this.x * k, this.y * k, this.z * k)
  }
  dot(p) {
    return this.x * p.x + this.y * p.y + this.z * p.z
  }
  lengthSq() {
    return this.dot(this)
  }
  length() {
    return Math.sqrt(this.lengthSq())
  }
  normalize() {
    return this.multiplyScalar(1 / (this.length() || 1))
  }
  crossVectors(p, q) {
    return this.set(p.y * q.z - p.z * q.y, p.z * q.x - p.x * q.z, p.x * q.y - p.y * q.x)
  }
  applyMatrix4(m) {
    const { x, y, z } = this
    return this.set(
      m[0] * x + m[4] * y + m[8] * z + m[12],
      m[1] * x + m[5] * y + m[9] * z + m[13],
      m[2] * x + m[6] * y + m[10] * z + m[14],
    )
  }
  toLocal(m, invScaleSquared) {
    const x = this.x - m[12],
      y = this.y - m[13],
      z = this.z - m[14]
    return this.set(
      m[0] * x + m[1] * y + m[2] * z,
      m[4] * x + m[5] * y + m[6] * z,
      m[8] * x + m[9] * y + m[10] * z,
    ).multiplyScalar(invScaleSquared)
  }
}

// Centripetal Catmull-Rom with extrapolated endpoints and nonuniform knot intervals.
export function profilePoint(points, u) {
  const index = u * (points.length - 1),
    i = Math.min(points.length - 2, Math.floor(index))
  const t = index - i,
    p = points[i],
    q = points[i + 1]
  const a = points[i - 1] ?? p.map((v, j) => 2 * v - q[j])
  const b = points[i + 2] ?? q.map((v, j) => 2 * v - p[j])
  const span = (v, w) => Math.sqrt(Math.hypot(v[0] - w[0], v[1] - w[1])) || 1
  const h = span(p, q),
    l = span(a, p),
    r = span(q, b)
  return p.map((x, j) => {
    const y = q[j]
    const m = h * ((x - a[j]) / l - (y - a[j]) / (l + h)) + (y - x)
    const n = h * ((b[j] - y) / r - (b[j] - x) / (h + r)) + (y - x)
    return x + (y - x) * t * t * (3 - 2 * t) + m * t * (1 - t) ** 2 - n * t * t * (1 - t)
  })
}
