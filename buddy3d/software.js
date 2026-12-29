// Canvas 2D fallback for browsers that cannot create or keep a WebGL 2
// context. Render the actual scene. Keep the full geometry for GLB export.
import { WorldStage } from '../src/native.js'
import { product } from '../src/spatial.js'

function surface(canvas) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw Error('This browser could not start the viewer. Open the page in Chrome or Safari.')
  return ctx
}
function dimensions(w, h) {
  const scale = Math.min(devicePixelRatio || 1, 1.7, 850 / Math.max(1, w, h))
  return [Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale))]
}
const rgb = (color) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))
const gamma = Uint8ClampedArray.from({ length: 4097 }, (_, i) => {
  const x = i / 4096
  return 255 * (x < 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055)
})

// Project a mesh and shade its vertices. The view transform has uniform scale.
function project(item, view, projection, width, height, light) {
  const { positions, normals, colors } = item.rig.geometry
  const result = (item.projected ??= new Float32Array(positions.length * 2))
  const m = product(view, item.matrix)
  const norm = 1 / Math.hypot(m[0], m[1], m[2])
  const solid = item.n.kind === 'sculpt'
  const base = solid ? null : rgb(item.n.color)
  const perspective = projection[11] !== 0
  const sx = width * 0.5 * projection[0],
    sy = height * 0.5 * projection[5]
  for (let i = 0, j = 0; i < positions.length; i += 3, j += 6) {
    const x = positions[i],
      y = positions[i + 1],
      z = positions[i + 2]
    const d = -(m[2] * x + m[6] * y + m[10] * z + m[14])
    const scale = perspective ? 1 / d : 1
    result[j] = width * 0.5 + sx * scale * (m[0] * x + m[4] * y + m[8] * z + m[12]) - 0.5
    result[j + 1] = height * 0.5 - sy * scale * (m[1] * x + m[5] * y + m[9] * z + m[13]) - 0.5
    result[j + 2] = d < 0.01 ? -Infinity : perspective ? scale : -d
    const a = normals[i] * norm,
      b = normals[i + 1] * norm,
      c = normals[i + 2] * norm
    const nx = m[0] * a + m[4] * b + m[8] * c,
      ny = m[1] * a + m[5] * b + m[9] * c,
      nz = m[2] * a + m[6] * b + m[10] * c
    const diffuse = Math.max(0, -0.41 * nx + 0.46 * ny + 0.78 * nz)
    if (solid) {
      const gain = (0.72 + 0.29 * diffuse) * light
      for (let k = 0; k < 3; k++)
        result[j + 3 + k] = gamma[Math.min(4096, Math.round(4096 * colors[i + k] * gain))]
    } else {
      const gain = (0.58 + 0.43 * diffuse + 0.15 * ny) * Math.sqrt(light)
      const highlight = Math.max(0, -0.24 * nx + 0.37 * ny + 0.897 * nz) ** 32 * 105
      for (let k = 0; k < 3; k++) result[j + 3 + k] = base[k] * gain + highlight
    }
  }
  return result
}

// A depth buffer resolves overlapping faces independently of triangle order.
// Edge functions increment across a scanline without per-pixel allocations.
function triangles(points, idx, image, depth, wire) {
  const { width: w, height: h, data } = image
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 6,
      b = idx[t + 1] * 6,
      c = idx[t + 2] * 6
    if (points[a + 2] === -Infinity || points[b + 2] === -Infinity || points[c + 2] === -Infinity)
      continue
    const ax = points[a],
      ay = points[a + 1],
      bx = points[b],
      by = points[b + 1],
      cx = points[c],
      cy = points[c + 1]
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))),
      x1 = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx)))
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))),
      y1 = Math.min(h - 1, Math.floor(Math.max(ay, by, cy)))
    if (x1 < x0 || y1 < y0) continue
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
    if (Math.abs(area) < 1e-8) continue
    const du = (cy - ay) / area,
      dv = (ay - by) / area
    for (let y = y0; y <= y1; y++) {
      let u = (x0 - ax) * du + ((y - ay) * (ax - cx)) / area
      let v = (x0 - ax) * dv + ((y - ay) * (bx - ax)) / area
      for (let x = x0, p = y * w + x0; x <= x1; x++, p++, u += du, v += dv) {
        const f = 1 - u - v
        if (f < -0.00001 || u < -0.00001 || v < -0.00001) continue
        const z = f * points[a + 2] + u * points[b + 2] + v * points[c + 2]
        if (z <= depth[p]) continue
        depth[p] = z
        const j = p * 4
        if (wire) {
          const edge = Math.min(f, u, v) < 0.09
          data[j] = edge ? 55 : 4
          data[j + 1] = edge ? 202 : 9
          data[j + 2] = edge ? 255 : 21
        } else {
          for (let k = 0; k < 3; k++)
            data[j + k] = f * points[a + 3 + k] + u * points[b + 3 + k] + v * points[c + 3 + k]
        }
      }
    }
  }
}

export class SoftwareStage extends WorldStage {
  constructor(canvas) {
    super(canvas)
    this.ctx = surface(canvas)
  }
  render() {
    const { canvas, ctx, world } = this
    const [w, h] = dimensions(canvas.clientWidth, canvas.clientHeight)
    if (!this.image || canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
      this.image = ctx.createImageData(w, h)
      this.depth = new Float32Array(w * h)
      const [r, g, b] = rgb(world.background)
      const gradient = ctx.createRadialGradient(
        w * 0.5,
        h * 0.5,
        0,
        w * 0.5,
        h * 0.5,
        Math.max(w, h) * 0.68,
      )
      gradient.addColorStop(
        0,
        'rgb(' + [r, g, b].map((c) => Math.round(c * 0.62 + 255 * 0.38)).join(',') + ')',
      )
      gradient.addColorStop(1, world.background)
      ctx.fillStyle = gradient
      ctx.fillRect(0, 0, w, h)
      this.background = ctx.getImageData(0, 0, w, h).data
    }
    this.image.data.set(this.background)
    this.depth.fill(-Infinity)
    const { modelViewMatrix, projectionMatrix } = this.camera()
    for (const item of this.items)
      if (item.visible && item.rig) {
        const projected = project(item, modelViewMatrix, projectionMatrix, w, h, world.light)
        triangles(projected, item.rig.geometry.indices, this.image, this.depth, this.wire)
      }
    ctx.putImageData(this.image, 0, 0)
  }
}

// Invert the depth-photo projection per pixel, with a second lookup at the
// estimated source point to handle foreground/background boundaries.
export class SoftwarePhoto {
  constructor(canvas, image, picture) {
    this.canvas = canvas
    this.ctx = surface(canvas)
    this.original = image
    const { map, width, height, photo } = picture
    this.focus = photo.focus
    this.grid = document.createElement('canvas')
    this.grid.width = width
    this.grid.height = height
    const ctx = surface(this.grid),
      depth = ctx.createImageData(width, height)
    for (let i = 0; i < map.length; i++) {
      depth.data[4 * i] = map[i]
      depth.data[4 * i + 3] = 255
    }
    ctx.putImageData(depth, 0, 0)
  }
  destroy() {}
  render(x, y, strength) {
    const { canvas, ctx, original } = this
    const aspect = original.naturalWidth / original.naturalHeight
    const parent = canvas.parentElement
    const width = Math.min(parent.clientWidth, parent.clientHeight * aspect)
    const [w, h] = dimensions(width, width / aspect)
    if (!this.image || w !== canvas.width || h !== canvas.height) {
      canvas.width = w
      canvas.height = h
      ctx.drawImage(this.grid, 0, 0, w, h)
      this.depth = ctx.getImageData(0, 0, w, h).data
      ctx.clearRect(0, 0, w, h)
      ctx.drawImage(original, 0, 0, w, h)
      this.source = ctx.getImageData(0, 0, w, h).data
      this.image = ctx.createImageData(w, h)
      const edge = (i, n) => Math.min(1, Math.min(i, n - 1 - i) / (0.13 * n))
      this.fadeX = Float32Array.from({ length: w }, (_, i) => edge(i, w))
      this.fadeY = Float32Array.from({ length: h }, (_, i) => edge(i, h))
    }
    const move = 0.285 * Math.min(w, h),
      out = this.image.data
    for (let v = 0, p = 0; v < h; v++) {
      const dy = y * move * this.fadeY[v]
      for (let u = 0; u < w; u++, p += 4) {
        const dx = x * move * this.fadeX[u]
        let src = p
        for (let i = 0; i < 2; i++) {
          const z = strength * (this.depth[src] / 255 - this.focus)
          const k = z / (3 - z)
          const sx = Math.min(w - 1, Math.max(0, Math.round(u - dx * k)))
          const sy = Math.min(h - 1, Math.max(0, Math.round(v + dy * k)))
          src = 4 * (sy * w + sx)
        }
        for (let j = 0; j < 4; j++) out[p + j] = this.source[src + j]
      }
    }
    ctx.putImageData(this.image, 0, 0)
  }
}
