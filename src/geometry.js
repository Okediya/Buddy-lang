import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import opentype from 'opentype.js'
import fredoka from './fonts/Fredoka.ttf?url'
import inter from './fonts/Inter.ttf?url'

const fonts = {}
export const ready = Promise.all(
  [fredoka, inter].map(async (url, i) => {
    fonts[i ? 'sans' : 'round'] = opentype.parse(await (await fetch(url)).arrayBuffer())
  }),
)
export function group(parent, x = 0, y = 0, z = 0) {
  const g = new T.Group()
  parent.add(g)
  g.position.set(x, y, z)
  return g
}
export function mesh(parent, geo, color, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(
    geo,
    color.isMaterial || Array.isArray(color)
      ? color
      : new T.MeshStandardMaterial({ color, roughness: 0.68 }),
  )
  m.castShadow = m.receiveShadow = true
  parent.add(m)
  m.position.set(x, y, z)
  return m
}
export function block(parent, c, x, y, z, w, h, d, r = 0.1) {
  return mesh(
    parent,
    new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w * 0.49, h * 0.49, d * 0.49)),
    c,
    x,
    y,
    z,
  )
}
export function oval(parent, c, x, y, z, w, h = w, d = w) {
  const m = mesh(parent, new T.SphereGeometry(1, 24, 16), c, x, y, z)
  m.scale.set(w / 2, h / 2, d / 2)
  return m
}
export function lathe(parent, c, x, y, z, pts) {
  return mesh(
    parent,
    new T.LatheGeometry(
      pts.map((p) => new T.Vector2(...p)),
      40,
    ),
    c,
    x,
    y,
    z,
  )
}
export function extrude(shape, depth, bevel) {
  const geo = new T.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 4,
    curveSegments: 8,
  })
  return geo.center()
}
// A rounded footprint independent of slab thickness.
export function slab(parent, c, x, y, z, w, h, d, r = 0.5, b = 0.08) {
  const shape = new T.Shape()
  const a = w / 2 - b,
    f = d / 2 - b
  shape.moveTo(-a + r, -f)
  shape.lineTo(a - r, -f).quadraticCurveTo(a, -f, a, -f + r)
  shape.lineTo(a, f - r).quadraticCurveTo(a, f, a - r, f)
  shape.lineTo(-a + r, f).quadraticCurveTo(-a, f, -a, f - r)
  shape.lineTo(-a, -f + r).quadraticCurveTo(-a, -f, -a + r, -f)
  const m = mesh(parent, extrude(shape, h - b * 2, b), c, x, y, z)
  m.rotation.x = -Math.PI / 2
  return m
}
export function shade(parent, x, y, z, w, d, alpha = 0.35) {
  const m = mesh(
    parent,
    new T.PlaneGeometry(w, d),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { opacity: { value: alpha } },
      vertexShader:
        'varying vec2 p; void main(){p=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:
        'varying vec2 p; uniform float opacity; void main(){gl_FragColor=vec4(.06,.07,.14,opacity*pow(max(0.,1.-dot(p,p)),2.8));}',
    }),
    x,
    y,
    z,
  )
  m.rotation.x = -Math.PI / 2
  m.receiveShadow = m.castShadow = false
  m.userData.shade = true
  m.raycast = () => {}
  return m
}
export function letters(
  parent,
  value,
  c,
  x,
  y,
  z,
  height,
  depth = 0.025,
  font = 'sans',
  max = Infinity,
  round = false,
) {
  const f = fonts[font],
    shapes = []
  const amount = (height / (f.tables.os2.sCapHeight || f.unitsPerEm * 0.7)) * f.unitsPerEm
  const tracking = round ? 0.052 : 0
  f.forEachGlyph(
    value,
    0,
    0,
    amount,
    { letterSpacing: tracking, kerning: true },
    (glyph, gx, gy, size) => {
      const path = new T.ShapePath()
      for (const { type, x, y, x1, y1, x2, y2 } of glyph.getPath(gx, gy, size).commands) {
        if (type === 'M') path.moveTo(x, -y)
        if (type === 'L') path.lineTo(x, -y)
        if (type === 'Q') path.quadraticCurveTo(x1, -y1, x, -y)
        if (type === 'C') path.bezierCurveTo(x1, -y1, x2, -y2, x, -y)
        if (type === 'Z') path.currentPath.closePath()
      }
      shapes.push(...path.toShapes(false))
    },
  )
  if (!shapes.length) return group(parent, x, y, z)
  const b = round ? Math.min(depth * 0.32, height * 0.025) : 0
  const geo = extrude(shapes, depth, b)
  geo.computeBoundingBox()
  const width = geo.boundingBox.max.x - geo.boundingBox.min.x
  const front = new T.MeshStandardMaterial({ color: c, roughness: 0.44 })
  const side = front.clone()
  if (round) {
    const colors = [],
      p = geo.attributes.position
    for (let i = 0; i < p.count; i++) {
      const t = T.MathUtils.clamp((p.getZ(i) / depth + 0.5) ** 2, 0, 1)
      const base = new T.Color(c)
      const hsl = base.getHSL({})
      const warm = hsl.h > 0.07 && hsl.h < 0.19 && hsl.s > 0.6
      const col = base
        .clone()
        .offsetHSL(warm ? -0.092 : -0.018, 0, -0.15)
        .lerp(base, t)
      col.lerp(new T.Color(0xfffdea), Math.max(0, p.getY(i) / height + 0.08) * (warm ? 0.52 : 0.08))
      colors.push(col.r, col.g, col.b)
    }
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    for (const mat of [front, side]) {
      mat.vertexColors = true
      mat.color.set(0xffffff)
    }
  }
  const m = mesh(parent, geo, [front, side], x, y, z)
  m.scale.setScalar(Math.min(1, max / width))
  m.castShadow = false
  return m
}
