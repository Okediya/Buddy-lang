import { Point, scaleOf, identity, rad } from './spatial.js'

// Linear surface-gravity waves in a vertical circular tank. These are the first
// zeros of J1' (sideways slosh) and J0' (circular waves). A zero radial
// derivative keeps the fluid from flowing through the wall.
const roots = [1.84118378134, 3.83170597021, 7.01558666982, 10.1734681351]
const rings = 36

// Series for J0 and J1, evaluated only while building the radial basis.
function bessel(order, x) {
  let term = order === 1 ? x / 2 : 1,
    sum = term
  for (let i = 1; i < 32; i++) {
    term *= (-x * x) / (4 * i * (i + order))
    sum += term
    if (Math.abs(term) < 1e-15) break
  }
  return sum
}

const peak = bessel(1, roots[0])
const basis = Array.from({ length: rings + 1 }, (_, i) => {
  // More vertices near the narrow meniscus.
  const r = 1 - (1 - i / rings) ** 1.45
  const x = r * roots[0]
  const slosh = bessel(1, x) / peak
  const tangent = r === 0 ? roots[0] / (2 * peak) : slosh / r
  const slope = (roots[0] * bessel(0, x)) / peak - tangent
  const waves = roots.slice(1).map((k) => [bessel(0, k * r), -k * bessel(1, k * r)])
  return { r, slosh, tangent, slope, waves, edge: Math.exp(28 * (r - 1)) }
})

// Frequency in radians per second. Radius and depth are scaled world lengths.
export function frequencies(n, gravity, scale = 1) {
  return roots.map((root) => {
    const k = root / (n.radius * scale)
    return Math.sqrt(Math.max(0, gravity) * k * Math.tanh((root * n.height) / n.radius))
  })
}

export function liquid(n) {
  const sides = n.sides
  const ring = (j) => 1 + (j - 1) * sides
  const wall = ring(rings + 1),
    foot = wall + sides,
    base = foot + sides,
    end = base + sides
  const positions = new Float32Array((end + 1) * 3)
  const normals = new Float32Array(positions.length)
  const uv = new Float32Array((end + 1) * 2)
  const indices = []
  const weights = new Float64Array(wall)
  const theta = Array.from({ length: sides }, (_, i) => {
    const a = (2 * Math.PI * i) / sides
    return [Math.cos(a), -Math.sin(a)]
  })
  function vertex(k, x, z) {
    positions[3 * k] = x * n.radius
    positions[3 * k + 2] = z * n.radius
    uv[2 * k] = 0.5 + 0.5 * x
    uv[2 * k + 1] = 0.5 + 0.5 * z
  }
  vertex(0, 0, 0)
  vertex(end, 0, 0)
  normals[end * 3 + 1] = -1
  for (let i = 0; i < sides; i++) {
    const [x, z] = theta[i],
      next = (i + 1) % sides
    for (let j = 1; j <= rings; j++) {
      const k = ring(j) + i,
        b = ring(j) + next
      vertex(k, x * basis[j].r, z * basis[j].r)
      if (j === 1) indices.push(0, k, b)
      else indices.push(k - sides, k, b, k - sides, b, b - sides)
    }
    // Separate normals at the two sharp creases, identical positions.
    for (const k of [wall + i, foot + i, base + i]) vertex(k, x, z)
    for (const k of [wall + i, foot + i]) normals.set([x, 0, z], 3 * k)
    normals[(base + i) * 3 + 1] = -1
    indices.push(
      wall + i,
      foot + i,
      foot + next,
      wall + i,
      foot + next,
      wall + next,
      end,
      base + next,
      base + i,
    )
  }
  // The exact integral of a linear triangle height is area times mean height.
  // Remove the mean on this actual mesh, including the static meniscus.
  let area = 0
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i],
      b = indices[i + 1],
      c = indices[i + 2]
    if (a >= wall) continue
    const ax = positions[3 * a],
      az = positions[3 * a + 2]
    const w = Math.abs(
      (positions[3 * b] - ax) * (positions[3 * c + 2] - az) -
        (positions[3 * c] - ax) * (positions[3 * b + 2] - az),
    )
    weights[a] += w
    weights[b] += w
    weights[c] += w
    area += 3 * w
  }
  const geometry = { positions, normals, uv, indices: new Uint16Array(indices), version: 0 }
  const kicks = []
  let clock = 0,
    matrix = identity
  function impulse(point, strength) {
    const p = new Point().copy(point).toLocal(matrix, 1 / scaleOf(matrix) ** 2)
    const distance = Math.hypot(p.x, p.z) / n.radius
    if (distance >= 1.6 || strength <= 0) return
    const amplitude = Math.min(1, strength / 8) * Math.min(1, (1.6 - distance) * 2)
    kicks.push({
      time: clock,
      x: (amplitude * p.x) / n.radius,
      z: (amplitude * p.z) / n.radius,
      ring: amplitude,
    })
    if (kicks.length > 8) kicks.shift()
  }
  function update(t, w, m = identity, reset = false) {
    if (reset || t < clock) kicks.length = 0
    matrix = m
    clock = t
    const omega = frequencies(n, w.gravity, scaleOf(m))
    const heading = n.heading * rad
    const swing = n.slosh * Math.exp(-n.damping * t) * Math.cos(omega[0] * t)
    let x = swing * Math.cos(heading),
      z = swing * Math.sin(heading)
    const modes = [0, 0, 0]
    function ripple(age, amp, oscillate) {
      for (let j = 0; j < 3; j++)
        modes[j] +=
          amp *
          [0.24, 0.43, 0.33][j] *
          Math.exp(-n.damping * (1.25 + j * 0.5) * age) *
          oscillate(omega[j + 1] * age)
    }
    ripple(t, n.ripple, Math.cos)
    for (const kick of kicks) {
      const age = t - kick.time
      const wave = 0.23 * Math.exp(-n.damping * age) * Math.sin(omega[0] * age)
      x += wave * kick.x
      z += wave * kick.z
      ripple(age, kick.ring * 0.15, Math.sin)
    }
    const bound = Math.max(1, Math.hypot(x, z) / 0.4, modes.reduce((a, b) => a + Math.abs(b), 0) / 0.2)
    const scale = Math.min(n.radius, n.height)
    let sum = 0
    for (let j = 0; j <= rings; j++) {
      const b = basis[j]
      let radial = 0,
        derivative = 0
      for (let l = 0; l < 3; l++) {
        radial += b.waves[l][0] * modes[l]
        derivative += b.waves[l][1] * modes[l]
      }
      const rim = b.edge * n.meniscus
      for (let i = 0; i < (j ? sides : 1); i++) {
        const k = j ? ring(j) + i : 0
        const u = j ? theta[i][0] : 0,
          v = j ? theta[i][1] : 0
        const projection = u * x + v * z
        const y = scale * (rim + (radial + b.slosh * projection) / bound)
        sum += weights[k] * y
        positions[k * 3 + 1] = y
        const slope = 28 * rim + (derivative + (b.slope - b.tangent) * projection) / bound
        const dx = ((slope * u + (b.tangent * x) / bound) * scale) / n.radius
        const dz = ((slope * v + (b.tangent * z) / bound) * scale) / n.radius
        const inv = 1 / Math.sqrt(1 + dx * dx + dz * dz)
        normals[k * 3] = -dx * inv
        normals[k * 3 + 1] = inv
        normals[k * 3 + 2] = -dz * inv
      }
    }
    const level = n.height - sum / area
    for (let k = 0; k < wall; k++) positions[k * 3 + 1] += level
    for (let i = 0; i < sides; i++) positions[(wall + i) * 3 + 1] = positions[(ring(rings) + i) * 3 + 1]
    geometry.version++
  }
  update(0, { gravity: 9.81 })
  return { geometry, update, impulse }
}
