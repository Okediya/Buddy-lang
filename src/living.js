import { Point as V, identity, profilePoint, scaleOf } from './spatial.js'

const tau = 2 * Math.PI
const radians = Math.PI / 180

// Normalized periodic muscle contraction. Shell rims and strand sockets use the same clock.
export function contraction(n, t) {
  const wave = (1 - Math.cos(tau * n.rate * t + n.phase * radians)) / 2
  return n.pulse * wave * wave
}

// All dynamic geometry is CPU-visible to picking, static glTF export and offline recording.
function grid(columns, rows, copies) {
  const stride = columns + 1
  const count = (rows + 1) * stride * copies
  const uv = new Float32Array(count * 2)
  const triangles = []
  for (let k = 0; k < copies; k++) {
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= columns; i++) {
        const a = (k * (rows + 1) + j) * stride + i
        uv[2 * a] = i / columns
        uv[2 * a + 1] = j / rows
        if (i < columns && j < rows)
          triangles.push(a, a + 1, a + stride, a + stride, a + 1, a + stride + 1)
      }
    }
  }
  return {
    indices: new Uint16Array(triangles),
    uv,
    positions: new Float32Array(count * 3),
    normals: new Float32Array(count * 3),
    version: 0,
  }
}

// Accumulate area-weighted face normals. Weld the shading across the UV seam.
function finishMesh(geometry, sides) {
  const { positions: p, normals: n, indices } = geometry
  n.fill(0)
  for (let k = 0; k < indices.length; k += 3) {
    const i = 3 * indices[k],
      j = 3 * indices[k + 1],
      l = 3 * indices[k + 2]
    const ax = p[j] - p[i],
      ay = p[j + 1] - p[i + 1],
      az = p[j + 2] - p[i + 2]
    const bx = p[l] - p[i],
      by = p[l + 1] - p[i + 1],
      bz = p[l + 2] - p[i + 2]
    const x = ay * bz - az * by,
      y = az * bx - ax * bz,
      z = ax * by - ay * bx
    for (let f = k; f < k + 3; f++) {
      const a = 3 * indices[f]
      n[a] += x
      n[a + 1] += y
      n[a + 2] += z
    }
  }
  for (let i = 0; i < n.length; i += 3 * (sides + 1)) {
    for (let q = i; q < i + 3; q++) n[q + 3 * sides] = n[q] += n[q + 3 * sides]
  }
  for (let i = 0; i < n.length; i += 3) {
    const s = 1 / (Math.sqrt(n[i] ** 2 + n[i + 1] ** 2 + n[i + 2] ** 2) || 1)
    n[i] *= s
    n[i + 1] *= s
    n[i + 2] *= s
  }
  geometry.version++
}

export function shell(n) {
  const control = n.profile.split('|').map((s) => s.split(',').map(Number))

  const rows = Math.max(36, control.length * 5)
  const sides = Math.max(96, n.lobes * 6)
  const geo = grid(sides, rows, 1)
  const positions = geo.positions
  // Cache rest vertices. Only the radial and axial strain change during playback.
  const rest = []
  for (let j = 0; j <= rows; j++) {
    const f = j / rows
    const [y, x] = profilePoint(control, f)
    for (let i = 0; i <= sides; i++) {
      const theta = (tau * i) / sides
      const w = n.lobes * (theta + n.twist * radians * f)
      const height = y + n.flute * 0.31 * x * Math.cos(w) * Math.pow(1 - f, 4)
      const r =
        Math.max(0, x) * (1 + n.flute * (0.75 * Math.cos(w) + 0.25 * Math.cos(2 * w)) * (1 - 0.67 * f))
      rest.push([Math.sin(theta) * r, height, Math.cos(theta) * r, 1 - f])
    }
  }
  let last
  function update(t) {
    const pulse = contraction(n, t)
    if (pulse === last) return
    last = pulse
    for (let i = 0; i < rest.length; i++) {
      const [x, y, z, weight] = rest[i]
      const s = 1 - pulse * weight
      positions[3 * i] = x * s
      positions[3 * i + 1] = y * (1 + pulse * 0.61)
      positions[3 * i + 2] = z * s
    }
    finishMesh(geo, sides)
  }
  update(0)
  return { geometry: geo, update }
}

// Verlet integration in world space. The root is kinematic, so translating or rotating a
// joint pulls the ropes through the medium. Distances are projected after every step.
const links = 30
const h = 1 / 60

export function strands(n) {
  const sides = n.frill ? 12 : 6
  const geometry = grid(sides, links, n.count)
  const position = geometry.positions
  const keep = Math.exp(-h * n.drag)
  const chains = Array.from({ length: n.count }, (_, k) => {
    const angle = (tau * k) / n.count + n.phase * radians
    const span = n.length * (1 - n.variation * (0.5 + 0.5 * Math.cos(k * 27.13 + 2.15)))
    return {
      angle,
      span,
      rest: new V(Math.sin(angle) * n.radius, 0, Math.cos(angle) * n.radius),
      points: Array.from({ length: links + 1 }, () => new V()),
      prev: Array.from({ length: links + 1 }, () => new V()),
    }
  })
  const delta = new V(),
    old = new V(),
    axis = new V(),
    side = new V(),
    binormal = new V(),
    center = new V()

  const anchor = new Float64Array(16)
  const stepAnchor = new Float64Array(16)
  let frame = -1
  function step(matrix, world, t, init) {
    const scale = scaleOf(matrix)
    const [cx, cy, cz] = world.current
    const squeeze = 1 - contraction(n, t)
    for (const chain of chains) {
      const { rest, points, prev, angle, span } = chain
      const length = (scale * span) / links
      points[0].copy(rest).multiplyScalar(squeeze).applyMatrix4(matrix)
      for (let j = 1; j <= links; j++) {
        const u = j / links
        const p = points[j]
        if (init) {
          const bend = 0.13 * Math.sin(6 * u + angle)
          delta.set(bend + 0.12 * rest.x, -1, 0.08 * Math.cos(8 * u - angle) + 0.12 * rest.z).normalize()
          p.copy(points[j - 1]).addScaledVector(delta, length)
          prev[j].copy(p)
        } else {
          old.copy(p)
          p.addScaledVector(delta.subVectors(p, prev[j]), keep)
          prev[j].copy(old)
          const a = t * 2.4 - 6 * u + angle * 0.7
          const b = t * 1.16 - 11 * u + angle
          delta.set(
            cx + n.flutter * (0.67 * Math.sin(a) + 0.33 * Math.cos(b)),
            cy - world.gravity,
            cz + n.flutter * Math.sin(b) * 0.67,
          )
          p.addScaledVector(delta, h * h)
        }
      }
      // The last forward pass enforces exact link lengths including at fast-moving pins.
      for (let pass = 0; pass < 5; pass++) {
        for (let j = 1; j <= links; j++) {
          const p = points[j],
            q = points[j - 1]
          delta.subVectors(p, q)
          const d = delta.length()
          if (d === 0) {
            p.copy(q)
            p.y -= length
            continue
          }
          delta.multiplyScalar((d - length) / d)
          // Feed the follower correction back to its predecessor to damp artificial energy.
          if (j === 1 || pass === 4) {
            p.sub(delta)
            if (pass === 4 && j > 1) prev[j - 1].addScaledVector(delta, -0.97)
          } else {
            p.addScaledVector(delta, -0.5)
            q.addScaledVector(delta, 0.5)
          }
        }
      }
    }
  }
  function rebuild(matrix) {
    const scale = scaleOf(matrix),
      invScaleSquared = 1 / (scale * scale)
    let k = 0
    for (const { angle, points } of chains) {
      side.set(Math.cos(angle), 0, -Math.sin(angle))
      for (let j = 0; j <= links; j++) {
        const u = j / links
        axis.subVectors(points[Math.min(links, j + 1)], points[Math.max(0, j - 1)]).normalize()
        if (!axis.lengthSq()) axis.set(0, -1, 0)
        if (Math.abs(side.dot(axis)) > 0.999)
          side.set(Math.abs(axis.x) < 0.9 ? 1 : 0, Math.abs(axis.x) < 0.9 ? 0 : 1, 0)
        binormal.crossVectors(side, axis).normalize()
        side.crossVectors(axis, binormal).normalize()
        center.copy(points[j]).toLocal(matrix, invScaleSquared)
        const radius = n.thickness * (1 - n.taper * u)
        for (let i = 0; i <= sides; i++) {
          const a = (tau * i) / sides
          const ripple =
            1 + n.frill * (0.34 * Math.sin(4 * a + u * 39) + 0.22 * Math.cos(u * 72 + angle))
          const along = radius * ripple * Math.cos(a)
          const across = radius * ripple * Math.sin(a) * (1 - n.frill * 0.56)
          const twist = u * n.frill * 13
          delta
            .copy(side)
            .multiplyScalar(along * Math.cos(twist) - across * Math.sin(twist))
            .addScaledVector(binormal, along * Math.sin(twist) + across * Math.cos(twist))
          const { x, y, z } = delta
          delta
            .set(
              matrix[0] * x + matrix[1] * y + matrix[2] * z,
              matrix[4] * x + matrix[5] * y + matrix[6] * z,
              matrix[8] * x + matrix[9] * y + matrix[10] * z,
            )
            .multiplyScalar(1 / scale)
            .add(center)
          position[k++] = delta.x
          position[k++] = delta.y
          position[k++] = delta.z
        }
      }
    }
    finishMesh(geometry, sides)
  }
  function update(t, world, matrix = identity, reset = false) {
    const target = Math.floor(t / h + 1e-7)
    if (reset || frame < 0 || target < frame || target - frame > 60) {
      frame = target
      anchor.set(matrix)
      step(matrix, world, t, true)
    } else if (target > frame) {
      const start = frame
      while (frame < target) {
        frame++
        // Interpolate socket transforms to keep moving anchors smooth on slower displays.
        const f = (frame - start) / (target - start)
        for (let i = 0; i < 16; i++) stepAnchor[i] = (1 - f) * anchor[i] + f * matrix[i]
        step(stepAnchor, world, frame * h, false)
      }
      anchor.set(matrix)
    }
    rebuild(matrix)
  }
  // Inject a velocity change into the previous position, without detaching any pin.
  function impulse(point, strength) {
    for (const { points, prev } of chains) {
      for (let j = 1; j <= links; j++) {
        delta.subVectors(points[j], point)
        prev[j].addScaledVector(delta, (-strength * h * 2) / (1 + 2 * delta.lengthSq()))
      }
    }
  }
  return { geometry, update, chains, impulse }
}
