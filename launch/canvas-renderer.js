// A small CPU rasterizer for browsers without WebGL 2. The Buddy stage still
// owns object creation, transforms, animation, interactions and camera controls.
import { Matrix4, Matrix3, Vector3 } from 'three'

export class CanvasRenderer {
  shadowMap = {}
  ratio = 1
  cache = new WeakMap()
  combined = new Matrix4()
  normalMatrix = new Matrix3()
  normal = new Vector3()
  constructor(canvas) {
    this.ctx = canvas.getContext('2d')
    if (!this.ctx) throw Error('No canvas drawing context')
  }
  setClearAlpha() {}
  dispose() {}
  getPixelRatio() {
    return this.ratio
  }
  setPixelRatio(r) {
    this.ratio = Math.min(1.5, r)
  }
  setSize(w, h) {
    const scale = Math.min(this.ratio, 850 / w)
    w = Math.max(1, Math.round(w * scale))
    h = Math.max(1, Math.round(h * scale))
    if (this.w === w && this.h === h) return
    this.w = this.ctx.canvas.width = w
    this.h = this.ctx.canvas.height = h
    this.frame = this.ctx.createImageData(w, h)
    this.depth = new Float32Array(w * h)
  }
  render(scene, camera) {
    if (!this.frame) return
    scene.updateMatrixWorld()
    camera.updateMatrixWorld()
    this.frame.data.fill(0)
    this.depth.fill(Infinity)
    this.combined.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    this.sunPower = scene.children.find((c) => c.isDirectionalLight)?.intensity || 0
    scene.traverseVisible((obj) => {
      if (obj.isMesh && obj.material.color && obj.geometry.attributes.normal) this.drawMesh(obj)
    })
    this.ctx.putImageData(this.frame, 0, 0)
  }
  drawMesh(obj) {
    const geo = obj.geometry
    const { position, normal } = geo.attributes
    let cached = this.cache.get(obj)
    if (!cached) {
      cached = {
        matrix: new Matrix4(),
        coords: new Float32Array(position.count * 3),
        projected: new Float32Array(position.count * 4),
        power: -1,
      }
      this.cache.set(obj, cached)
    }
    const { coords, projected: v } = cached
    if (
      position.version !== cached.version ||
      !cached.matrix.equals(obj.matrixWorld) ||
      this.sunPower !== cached.power
    ) {
      cached.version = position.version
      cached.power = this.sunPower
      cached.matrix.copy(obj.matrixWorld)
      this.normalMatrix.getNormalMatrix(obj.matrixWorld)
      const m = obj.matrixWorld.elements
      for (let i = 0; i < position.count; i++) {
        const x = position.getX(i),
          y = position.getY(i),
          z = position.getZ(i)
        coords[i * 3 + 0] = m[0] * x + m[4] * y + m[8] * z + m[12]
        coords[i * 3 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]
        coords[i * 3 + 2] = m[2] * x + m[6] * y + m[10] * z + m[14]
        const n = this.normal.fromBufferAttribute(normal, i).applyNormalMatrix(this.normalMatrix)
        const key = Math.max(0, -0.389 * n.x + 0.78 * n.y + 0.47 * n.z)
        const rim = Math.max(0, 0.49 * n.x + 0.69 * n.y - 0.53 * n.z)
        v[i * 4 + 3] = Math.sqrt(0.42 + 0.12 * n.y + this.sunPower * (0.07 + 0.33 * key + 0.14 * rim))
      }
    }
    const m = this.combined.elements
    for (let a = 0, i = 0; a < coords.length; a += 3, i += 4) {
      const x = coords[a],
        y = coords[a + 1],
        z = coords[a + 2]
      const iw = 1 / (m[3] * x + m[7] * y + m[11] * z + m[15])
      v[i] = (1 + (m[0] * x + m[4] * y + m[8] * z + m[12]) * iw) * this.w * 0.5
      v[i + 1] = (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) * iw) * this.h * 0.5
      v[i + 2] = (m[2] * x + m[6] * y + m[10] * z + m[14]) * iw
    }
    const color = obj.material.color.getHex()
    const red = color >> 16,
      green = (color >> 8) & 255,
      blue = color & 255
    const idx = geo.index?.array
    const count = idx?.length ?? position.count
    for (let i = 0; i < count; i += 3) {
      const a = (idx ? idx[i] : i) * 4,
        b = (idx ? idx[i + 1] : i + 1) * 4,
        c = (idx ? idx[i + 2] : i + 2) * 4
      const ax = v[a],
        ay = v[a + 1],
        bx = v[b],
        by = v[b + 1],
        cx = v[c],
        cy = v[c + 1]
      const dx = bx - ax,
        dy = by - ay,
        ex = cx - ax,
        ey = cy - ay
      const area = dy * ex - dx * ey
      if (area <= 0.001) continue
      const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5))
      const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5))
      const x1 = Math.min(this.w - 1, Math.floor(Math.max(ax, bx, cx) - 0.5))
      const y1 = Math.min(this.h - 1, Math.floor(Math.max(ay, by, cy) - 0.5))
      if (x1 < x0 || y1 < y0) continue
      const pixels = this.frame.data,
        depth = this.depth
      const dz1 = v[b + 2] - v[a + 2],
        dz2 = v[c + 2] - v[a + 2]
      const dl1 = v[b + 3] - v[a + 3],
        dl2 = v[c + 3] - v[a + 3]
      for (let y = y0; y <= y1; y++) {
        const q = y + 0.5 - ay
        for (let x = x0; x <= x1; x++) {
          const p = x + 0.5 - ax
          const u = (ex * q - ey * p) / area
          if (u < 0 || u > 1) continue
          const t = (dy * p - dx * q) / area
          if (t < 0 || t + u > 1) continue
          const j = y * this.w + x,
            z = v[a + 2] + dz1 * u + dz2 * t
          if (z >= depth[j] || z < -1 || z > 1) continue
          depth[j] = z
          const f = v[a + 3] + dl1 * u + dl2 * t
          pixels[j * 4] = red * f
          pixels[j * 4 + 1] = green * f
          pixels[j * 4 + 2] = blue * f
          pixels[j * 4 + 3] = 255
        }
      }
    }
  }
}
