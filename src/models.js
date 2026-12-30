import { sculpt } from './sculpt.js'
import { patch, patches } from './patch.js'
import { liquid } from './liquid.js'
import { shell, strands } from './living.js'
import { surface } from './surface.js'
import * as T from 'three'
import { block, extrude, group, lathe, letters, mesh, oval, shade, slab } from './geometry.js'
const white = '#fff8e9',
  black = '#342329',
  tau = Math.PI * 2
const tint = (c, l, h = 0) => new T.Color(c).offsetHSL(h, 0, l)
function island(g, c) {
  slab(g, '#995442', 0, -0.96, 0, 7.74, 0.58, 6.04, 0.63, 0.16)
  slab(g, '#bf7046', 0, -0.66, 0, 7.9, 0.78, 6.2, 0.66, 0.15)
  slab(g, '#783f36', 0, -0.4, 0, 7.95, 0.34, 6.22, 0.62, 0.09)
  slab(g, '#6cb739', 0, -0.275, 0, 8.04, 0.34, 6.34, 0.63, 0.12)
  slab(g, c, 0, -0.17, 0, 8.12, 0.34, 6.42, 0.63, 0.15)
  shade(g, 0, -1.98, 0, 14, 10, 0.44)
  shade(g, 0, -1.97, 0, 11, 8, 0.24)
  let seed = 218
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let side = 0; side < 4; side++) {
    const edge = group(g)
    edge.rotation.y = (side * Math.PI) / 2
    const len = side % 2 ? 4.96 : 6.6
    for (let i = 0; i < 15; i++) {
      const x = (r() - 0.5) * len,
        y = -0.54 - r() * 0.35
      block(
        edge,
        r() > 0.5 ? '#965337' : '#dd9051',
        x,
        y,
        side % 2 ? 3.944 : 3.094,
        0.08 + r() * 0.23,
        0.08 + r() * 0.09,
        0.026,
        0.01,
      ).rotation.z = (r() - 0.5) * 0.5
    }
    for (let i = 0; i < 6; i++) {
      const x = (i / 6 - 0.43) * len
      block(
        edge,
        '#6cb739',
        x,
        -0.4,
        side % 2 ? 3.938 : 3.085,
        0.2 + r() * 0.42,
        0.22 + r() * 0.28,
        0.17,
        0.084,
      )
    }
  }
  // Slightly irregular stepping stones.
  for (const [x, z, s] of [
    [0.05, 2.88, 0.88],
    [-0.24, 2.31, 0.71],
    [-0.43, 1.84, 0.52],
    [-0.32, 1.42, 0.43],
    [0.13, 1.08, 0.3],
  ]) {
    const p = oval(g, r() > 0.5 ? '#ffda92' : '#ffe1a5', x, 0.018, z, s, 0.13, s * 0.59)
    p.rotation.y = r() - 0.5
    shade(g, x, 0.006, z, s * 1.55, s * 1.12, 0.29)
  }
  for (let i = 0; i < 47; i++) {
    const x = (r() - 0.5) * 7.4,
      z = (r() - 0.5) * 5.64
    if (Math.abs(x) < 0.84 && z > -0.1) continue
    if (i < 22) {
      const grass = group(g, x, 0, z)
      grass.rotation.y = r() * tau
      for (let j = -1; j <= 1; j++) {
        const stem = oval(
          grass,
          j ? '#66bc38' : '#7dcc38',
          j * 0.073,
          0.075,
          0,
          0.072,
          r() * 0.1 + 0.15,
          0.058,
        )
        stem.rotation.z = -j * 0.43
      }
    } else
      oval(
        g,
        r() > 0.55 ? '#d2eb70' : '#90d152',
        x,
        0.004,
        z,
        0.09 + r() * 0.31,
        0.018,
        0.07 + r() * 0.19,
      )
  }
}
function tree(g, c) {
  shade(g, 0, 0.013, 0, 2.55, 2.2, 0.46)
  lathe(g, '#895035', 0, 0, 0, [
    [0, 0],
    [0.22, 0],
    [0.15, 1.26],
    [0, 1.26],
  ])
  for (let i = 0; i < 3; i++) {
    const layer = lathe(g, tint(c, 0.048 * (i - 1), -0.016 * i), 0, 0.5 + i * 0.61, 0, [
      [0, 0],
      [0.52, 0],
      [0.68, 0.044],
      [0.775, 0.09],
      [0.812, 0.145],
      [0.812, 0.197],
      [0.79, 0.27],
      [0.68, 0.46],
      [0.33, 1.07],
      [0.143, 1.38],
      [0.096, 1.43],
      [0.048, 1.456],
      [0, 1.462],
    ])
    layer.scale.set(1 - i * 0.145, 1 - i * 0.073, 1 - i * 0.145)
  }
}
function fox(g, c) {
  shade(g, 0, 0.011, 0, 2, 1.55, 0.56)
  for (const i of [-1, 1]) {
    for (const j of [-1, 1]) block(g, black, i * 0.238, 0.17, 0.21 * j, 0.215, 0.32, 0.23, 0.08)
  }
  block(g, c, 0, 0.51, 0, 0.764, 0.73, 0.75, 0.24)
  oval(g, white, 0, 0.536, 0.33, 0.51, 0.61, 0.17)
  const tail = group(g, 0.22, 0.4, -0.27)
  tail.rotation.z = -1.03
  tail.rotation.y = -0.1
  oval(tail, c, 0, 0.54, -0.1, 0.6, 1.22, 0.58)
  oval(tail, white, 0.005, 1.01, -0.1, 0.46, 0.56, 0.46)
  const head = group(g, 0, 1.21, 0.11)
  head.rotation.x = -0.31
  block(head, c, 0, 0, 0, 1.44, 1.06, 1.06, 0.282)
  for (const i of [-1, 1]) {
    const ear = group(head, i * 0.475, 0.392, 0.025)
    ear.rotation.z = -i * 0.24
    const shape = new T.Shape()
    shape
      .moveTo(-0.227, 0)
      .lineTo(-0.066, 0.436)
      .quadraticCurveTo(0, 0.56, 0.066, 0.436)
      .lineTo(0.227, 0)
      .closePath()
    mesh(ear, extrude(shape, 0.157, 0.064), c, 0, 0.18, 0)
    mesh(ear, extrude(shape, 0.027, 0.025), '#783628', 0, 0.22, 0.149).scale.set(0.64, 0.66, 1)
    oval(head, white, i * 0.366, -0.248, 0.392, 0.74, 0.495, 0.313).rotation.z = i * 0.14
    oval(head, black, i * 0.337, 0.008, 0.521, 0.139, 0.196, 0.083)
    oval(head, '#ffffff', i * 0.337 - 0.018, 0.043, 0.559, 0.041)
    oval(head, '#ff9970', i * 0.487, -0.106, 0.538, 0.156, 0.061, 0.031)
  }
  oval(head, white, 0, -0.281, 0.511, 0.593, 0.435, 0.287)
  oval(head, black, 0, -0.157, 0.648, 0.196, 0.133, 0.105)
  const smile = new T.TorusGeometry(0.082, 0.012, 6, 18, Math.PI)
  mesh(head, smile, black, 0, -0.243, 0.655).rotation.z = Math.PI
}
function flower(g, c) {
  shade(g, 0, 0.007, 0, 0.66, 0.55, 0.29)
  oval(g, '#429337', 0, 0.16, 0, 0.049, 0.33, 0.049)
  oval(g, '#56ae30', -0.068, 0.124, 0, 0.22, 0.069, 0.08).rotation.z = -0.52
  const top = group(g, 0, 0.33, 0)
  top.rotation.x = -0.7
  for (let i = 0; i < 5; i++) {
    const a = (i * tau) / 5
    oval(top, c, Math.sin(a) * 0.116, Math.cos(a) * 0.116, 0, 0.154, 0.19, 0.106).rotation.z = -a
  }
  oval(top, '#ffaf0d', 0, 0, 0.07, 0.148, 0.148, 0.109)
}
function mushroom(g, c) {
  shade(g, 0, 0.009, 0, 0.96, 0.88, 0.35)
  oval(g, '#fff3cd', 0, 0.24, 0, 0.39, 0.58, 0.39)
  lathe(g, c, 0, 0.26, 0, [
    [0, 0],
    [0.306, 0],
    [0.382, 0.035],
    [0.423, 0.09],
    [0.423, 0.164],
    [0.372, 0.286],
    [0.307, 0.38],
    [0.211, 0.454],
    [0.11, 0.5],
    [0, 0.515],
  ])
  for (let i = 0; i < 6; i++) {
    const a = (i * tau) / 6
    const p = oval(g, white, 0.32 * Math.sin(a), 0.61, 0.32 * Math.cos(a), 0.143, 0.059, 0.143)
    p.rotation.order = 'YXZ'
    p.rotation.y = a
    p.rotation.x = 0.89
  }
  oval(g, white, 0, 0.772, 0, 0.214, 0.039, 0.21)
}
function coin(g, c) {
  const gold = new T.MeshStandardMaterial({ color: c, roughness: 0.3, metalness: 0.14 })
  const disk = lathe(g, gold, 0, 0, 0, [
    [0, -0.084],
    [0.292, -0.084],
    [0.332, -0.074],
    [0.345, -0.047],
    [0.345, 0.047],
    [0.332, 0.074],
    [0.292, 0.084],
    [0, 0.084],
  ])
  disk.rotation.x = Math.PI / 2
  for (const i of [-1, 1]) {
    mesh(g, new T.TorusGeometry(0.286, 0.034, 10, 36), tint(c, 0.14), 0, 0, i * 0.085)
    block(g, tint(c, 0.2), 0, 0, i * 0.09, 0.128, 0.347, 0.05, 0.022)
  }
}
function spark(g, c) {
  const sh = new T.Shape()
  sh.moveTo(0, 0.5)
    .quadraticCurveTo(0.06, 0.08, 0.36, 0)
    .quadraticCurveTo(0.06, -0.08, 0, -0.5)
    .quadraticCurveTo(-0.06, -0.08, -0.36, 0)
    .quadraticCurveTo(-0.06, 0.08, 0, 0.5)
  mesh(g, extrude(sh, 0.048, 0.024), c).castShadow = false
}
function card(g, n) {
  const { kind, label, color: c, width: w } = n
  const ink = '#282544'
  if (kind === 'button') {
    block(g, c, 0, 0, 0, 2.72, 0.8, 0.27, 0.133)
    letters(g, label, white, 0, 0.005, 0.15, 0.255, 0.032, 'sans', 2.35)
  }
  if (kind === 'table') {
    const rows = n.rows.split('|').map((row) => row.split(','))
    const h = 0.6 * rows.length + (label ? 1.01 : 0.25)
    block(g, c, 0, 0, 0, w, h, 0.24, 0.11)
    if (label) letters(g, label, ink, 0, h / 2 - 0.46, 0.142, 0.31, 0.025, 'sans', w * 0.86)
    rows.forEach((row, i) => {
      const y = -h / 2 + 0.45 + (rows.length - 1 - i) * 0.6
      if (i % 2 === 0) block(g, tint(c, -0.045), 0, y, 0.119, w * 0.95, 0.55, 0.04, 0.02)
      row.forEach((v, j) => {
        const cell = (w * 0.94) / row.length
        letters(
          g,
          v,
          i ? ink : '#7666ec',
          cell * (j - (row.length - 1) / 2),
          y,
          0.155,
          0.171,
          0.025,
          'sans',
          cell * 0.86,
        )
      })
    })
  }
  if (kind === 'chart') {
    const data = n.values.split(',').map(Number)
    block(g, '#fcfcff', 0, 0, 0, w, 3.4, 0.25, 0.124)
    if (label) letters(g, label, ink, 0, 1.15, 0.145, 0.313, 0.027, 'sans', w * 0.9)
    data.forEach((v, i) => {
      const h = (1.75 * v) / Math.max(1, ...data) + 0.05,
        step = (w * 0.864) / data.length
      block(
        g,
        tint(c, 0.13 * (1 - i / data.length)),
        (i - (data.length - 1) / 2) * step,
        h / 2 - 1.32,
        0.275,
        step * 0.67,
        h,
        0.34,
        0.085,
      )
    })
  }
}
export function build(g, n) {
  const { kind, width: w, height: h, depth: d } = n
  const c = n.finish ? surface(n) : n.color
  switch (kind) {
    case 'text':
      return letters(g, n.label, c, 0, 0, 0, 1, d, n.font, Infinity, true)
    case 'panel':
    case 'box':
      return block(g, c, 0, 0, 0, w, h, d, 0.126)
    case 'joint':
      return
    case 'sculpt': {
      const data = sculpt(n).geometry
      const geo = new T.BufferGeometry()
      geo.setIndex(new T.BufferAttribute(data.indices, 1))
      geo.setAttribute('position', new T.BufferAttribute(data.positions, 3))
      geo.setAttribute('normal', new T.BufferAttribute(data.normals, 3))
      geo.setAttribute('color', new T.BufferAttribute(data.colors, 3))
      if (data.layers) {
        geo.setAttribute('uv', new T.BufferAttribute(data.uv, 2))
        const materials = data.layers.map(({ start, count, ink }, i) => {
          geo.addGroup(start, count, i)
          if (!ink) return new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.73 })
          const rgba = new Uint8Array(ink.width * ink.height * 4)
          for (let p = 0, q = 0; p < rgba.length; p += 4) {
            rgba[p] = ink.pixels[q++]
            rgba[p + 1] = ink.pixels[q++]
            rgba[p + 2] = ink.pixels[q++]
            rgba[p + 3] = 255
          }
          const map = new T.DataTexture(rgba, ink.width, ink.height)
          map.colorSpace = T.SRGBColorSpace
          map.generateMipmaps = true
          map.minFilter = T.LinearMipmapLinearFilter
          map.magFilter = T.LinearFilter
          map.needsUpdate = true
          const material = new T.MeshBasicMaterial({ map, toneMapped: false })
          material.addEventListener('dispose', () => map.dispose())
          return material
        })
        return mesh(g, geo, materials)
      }
      return mesh(g, geo, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.73 }))
    }
    case 'liquid':
    case 'shell':
    case 'loft':
    case 'tube':
    case 'lathe':
    case 'strands': {
      const rig = patches.includes(kind) ? patch(n) : { shell, strands, liquid }[kind](n)
      const data = rig.geometry
      const geo = new T.BufferGeometry()
      geo.setIndex(new T.BufferAttribute(data.indices, 1))
      geo.setAttribute('uv', new T.BufferAttribute(data.uv, 2))
      geo.setAttribute('position', new T.BufferAttribute(data.positions, 3).setUsage(T.DynamicDrawUsage))
      geo.setAttribute('normal', new T.BufferAttribute(data.normals, 3).setUsage(T.DynamicDrawUsage))
      const m = mesh(g, geo, c)
      if (n.opacity < 1) m.castShadow = false
      if (patches.includes(kind)) return m
      g.deform = (t, world, matrix, reset) => {
        const version = data.version
        rig.update(t, world, matrix.elements, reset)
        if (version === data.version) return
        geo.attributes.position.needsUpdate = true
        geo.attributes.normal.needsUpdate = true
        geo.computeBoundingSphere()
        if (geo.boundingBox) geo.computeBoundingBox()
      }
      g.impulse = rig.impulse
      return m
    }
    case 'cylinder':
      return lathe(g, c, 0, 0, 0, [
        [0, -0.5],
        [0.445, -0.5],
        [0.5, -0.45],
        [0.5, 0.45],
        [0.445, 0.5],
        [0, 0.5],
      ])
    case 'ring':
      return mesh(g, new T.TorusGeometry(0.53, 0.149, 20, 64), c)
    case 'sphere':
      return oval(g, c, 0, 0, 0, 1)
    case 'island':
      return island(g, c)
    case 'flower':
      return flower(g, c)
    case 'tree':
      return tree(g, c)
    case 'fox':
      return fox(g, c)
    case 'mushroom':
      return mushroom(g, c)
    case 'coin':
      return coin(g, c)
    case 'spark':
      return spark(g, c)
    case 'cloud':
      for (const [x, y, z, w] of [
        [-0.74, 0, 0, 0.76],
        [-0.18, 0.2, 0, 1.23],
        [0.44, 0.095, 0.016, 0.924],
        [0.885, -0.023, 0, 0.635],
      ]) {
        const puff = oval(g, c, x, y, z, w, w * 0.935, w * 0.9)
        puff.castShadow = puff.receiveShadow = false
      }
      return
    case 'rock':
      shade(g, 0, 0.007, 0, 1.44, 1.13, 0.31)
      mesh(g, new T.DodecahedronGeometry(0.45), c, 0, 0.192, 0).scale.set(1, 0.76, 0.83)
      return
    case 'bush':
      shade(g, 0, 0.012, 0, 2.45, 1.71, 0.37)
      oval(g, c, 0, 0.369, 0, 1.22, 1.26, 1.14)
      oval(g, tint(c, 0.048), 0.511, 0.251, 0.095, 0.91, 0.883, 0.86)
      oval(g, tint(c, -0.028), -0.47, 0.17, 0.231, 0.87, 0.74, 0.91)
      return
    default:
      card(g, n)
  }
}
