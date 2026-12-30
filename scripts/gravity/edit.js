// Gravity, a 64 second motion study. All timing below is in seconds at the media clock.
const screenCanvas = document.querySelector('canvas')
const c = screenCanvas.getContext('2d', { alpha: false, willReadFrequently: true })
const W = 1920,
  H = 1080,
  pi = Math.PI,
  cream = '#fff3df',
  fire = '#ff9162',
  ink = '#201a15',
  images = {}
const { sin, cos, min, max, hypot, floor, pow, sqrt, abs } = Math
const clamp = (x) => max(0, min(x, 1)),
  mix = (a, b, k) => a + (b - a) * k
const linear = (a, b, t) => clamp((t - a) / (b - a))
const ease = (x) => x * x * (3 - 2 * x)
const e = (a, b, t) => ease(linear(a, b, t))
const out = (a, b, t) => 1 - (1 - linear(a, b, t)) ** 3
const random = (i) => (((sin(i * 437.625 + 33) * 8574.14) % 1) + 1) % 1
const noise = (x) => random(x) - 0.5
let M, t, grain, shade, grid
function buffer(w, h) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return canvas.getContext('2d', { willReadFrequently: true })
}
async function start(meta) {
  M = meta
  for (const [name, key] of [
    ['Book', 'font'],
    ['Tilt', 'italic'],
    ['Sans', 'sans'],
  ]) {
    const font = new FontFace(name, 'url(data:font/otf;base64,' + M[key] + ')')
    document.fonts.add(await font.load())
  }
}
async function pictures(batch) {
  await Promise.all(
    batch.map(async ([name, png]) => {
      const img = new Image()
      img.src = 'data:image/png;base64,' + png
      await img.decode()
      images[name] = img
    }),
  )
}
function movieFrame(i, w, h, source) {
  const g = buffer(w, h),
    b = atob(source),
    im = g.createImageData(w, h)
  for (let n = 0, d = 0; n < b.length;) {
    for (let k = 0; k < 3; k++) im.data[d++] = b.charCodeAt(n++)
    im.data[d++] = 255
  }
  g.putImageData(im, 0, 0)
  const crop = buffer(w, 405)
  crop.drawImage(g.canvas, 0, -85)
  images['real' + i] = crop.canvas
}
function prepare() {
  // Apply a display palette to the actual Buddy label images. The PNGs remain untouched.
  const palette = [
    [5, 5, 8],
    [255, 136, 65],
    [64, 39, 67],
    [27, 23, 47],
    [112, 73, 76],
    [171, 92, 62],
    [196, 123, 52],
    [90, 61, 52],
  ]
  for (const k of ['ids', 'depth']) {
    const b = buffer(576, 324)
    b.drawImage(images[k], 0, 0)
    const img = b.getImageData(0, 0, 576, 324),
      d = img.data
    for (let i = 0; i < d.length; i += 4) {
      const u = clamp((248 - d[i]) / 100)
      const rgb =
        k === 'ids'
          ? palette[d[i]] || [108, 77, 68]
          : [12 + 231 * u ** 1.9, 22 + 224 * u, 39 + 213 * sqrt(u)]
      d.set(rgb, i)
    }
    b.putImageData(img, 0, 0)
    images[k] = b.canvas
  }
  grain = buffer(540, 340)
  const raw = grain.createImageData(540, 340)
  for (let i = 0; i < raw.data.length; i += 4) {
    const v = 255 * random(i)
    raw.data.set([v, v, v, 255], i)
  }
  grain.putImageData(raw, 0, 0)
  shade = c.createRadialGradient(960, 500, 350, 960, 500, 1150)
  shade.addColorStop(0, '#00000000')
  shade.addColorStop(1, '#07030367')
  grid = buffer(1920, 1080)
  grid.fillStyle = '#151415'
  grid.fillRect(0, 0, W, H)
  for (let y = -1; y < 70; y++)
    for (let x = -1; x < 124; x++) {
      grid.fillStyle = '#090808'
      grid.beginPath()
      grid.arc(x * 16, y * 16, 7, 0, pi * 2)
      grid.fill()
      grid.fillStyle = '#242222'
      grid.beginPath()
      grid.arc(x * 16, y * 16 + 1, 5.9, 0, pi * 2)
      grid.fill()
    }
}
function box(x, y, w, h, col) {
  c.fillStyle = col
  c.fillRect(x, y, w, h)
}
function path(points, col, w = 1, fill = false) {
  c.beginPath()
  for (const [x, y] of points) c.lineTo(x, y)
  if (fill) {
    c.fillStyle = col
    c.fill()
  } else {
    c.strokeStyle = col
    c.lineWidth = w
    c.stroke()
  }
}
function dot(x, y, r, col, stroke = 0) {
  c.beginPath()
  c.arc(x, y, max(0, r), 0, 2 * pi)
  if (stroke) {
    c.lineWidth = stroke
    c.strokeStyle = col
    c.stroke()
  } else {
    c.fillStyle = col
    c.fill()
  }
}
function glow(x, y, r, col, k = 1) {
  const g = c.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, col)
  g.addColorStop(1, col.slice(0, 7) + '00')
  c.save()
  c.translate(x, y)
  c.scale(1, k)
  c.translate(-x, -y)
  box(x - r, y - r, 2 * r, 2 * r, g)
  c.restore()
}
function halo(x, y, h) {
  glow(x, y, h * 1.6, '#ff642b28')
  glow(x, y, h * 0.2, '#ffab74e0', 3)
  box(x - h * 0.019, y - h / 2, h * 0.038, h, '#ffae82')
}
function layer(alpha, fn) {
  if (alpha <= 0) return
  c.save()
  c.globalAlpha *= clamp(alpha)
  fn()
  c.restore()
}
function view(x, y, scale, angle, fn) {
  c.save()
  c.translate(x, y)
  c.rotate(angle)
  c.scale(scale, scale)
  fn()
  c.restore()
}
function text(s, x, y, size, font = 'Book', color = cream, align = 'center', tracking = 0, lit = false) {
  c.save()
  c.textAlign = align
  c.textBaseline = 'alphabetic'
  c.font = size + 'px ' + font
  c.letterSpacing = tracking + 'px'
  if (lit) {
    c.shadowBlur = min(size * 0.43, 46)
    c.shadowColor = '#ffce976c'
  }
  c.fillStyle = color
  c.fillText(s, x, y)
  c.restore()
}
function small(s, x, y, align = 'center', color = cream, size = 24) {
  text(s, x, y, size, 'Sans', color, align, 3)
}
function measure(s, z, font, spacing = 0) {
  c.save()
  c.font = z + 'px ' + font
  c.letterSpacing = spacing + 'px'
  const w = c.measureText(s).width
  c.restore()
  return w
}
function type(
  s,
  x,
  y,
  z,
  a,
  b,
  font = 'Book',
  align = 'center',
  color = cream,
  stop = b + 0.7,
  spacing = -2,
) {
  if (t < a) return
  const n = floor(linear(a, b, t) * s.length + 0.001),
    word = s.slice(0, n),
    width = measure(s, z, font, spacing),
    left = x - (align === 'center' ? width / 2 : 0)
  text(word, left, y, z, font, color, 'left', spacing, true)
  if (t < stop && (t < b + 0.23 || cos((t - b) * 8) > 0))
    halo(left + measure(word, z, font, spacing) + z * 0.078, y - z * 0.32, z * 0.92)
}
function atmosphere(strength = 1) {
  box(0, 0, W, H, '#080708')
  glow(940 + 155 * sin(t * 0.65), 520, 940, '#33241e79', 0.8)
  layer(strength, () => {
    for (let i = 0; i < 225; i++) {
      let x = ((random(3 * i) * 2200 + t * (6 + 12 * noise(i + 2))) % 2200) - 120
      let y = ((random(3 * i + 1) * 1200 + t * 6) % 1200) - 60
      dot(x, y, random(i + 400) * 1.6 + 0.3, '#fce1bc36')
    }
  })
}
function endGrade() {
  box(0, 0, W, H, shade)
  layer(0.022, () => {
    c.imageSmoothingEnabled = false
    c.drawImage(
      grain.canvas,
      -random(floor(t * 30)) * 170,
      -random(floor(t * 30) + 100) * 155,
      2160,
      1360,
    )
  })
}
function orb(img, x, y, r) {
  c.save()
  c.beginPath()
  c.arc(x, y, r, 0, pi * 2)
  c.clip()
  const half = r / (img === 'orb' ? 0.908 : 0.879)
  c.drawImage(images[img], x - half, y - half, half * 2, half * 2)
  c.restore()
}
// Draw the photograph on a plane in perspective, divided into vertical strips.
// The mirrored plane under the horizon is dimmed with distance.
function pane(img, x, y, w, yaw = 0, mirror = true, ratio = 16 / 9) {
  const h = w / ratio,
    sc = (sin(yaw) * w) / 3800
  function point(u, v) {
    const q = 1 / (1 + sc * u)
    return [x + u * w * 0.5 * cos(yaw) * q, y + v * h * 0.5 * q]
  }
  const poly = [point(-1, -1), point(1, -1), point(1, 1), point(-1, 1), point(-1, -1)]
  function paint() {
    if (abs(yaw) < 0.025) c.drawImage(img, x - w / 2, y - h / 2, w, h)
    else {
      const count = 36
      for (let i = 0; i < count; i++) {
        const p = point((2 * i) / count - 1, -1),
          p1 = point((2 * (i + 1)) / count - 1, -1)
        c.drawImage(
          img,
          (img.width * i) / count,
          0,
          img.width / count,
          img.height,
          p[0],
          p[1],
          p1[0] - p[0] + 0.65,
          (y - p[1]) * 2,
        )
      }
    }
    path(poly, '#ffefd396', 1.8)
  }
  if (mirror)
    layer(0.22, () => {
      c.translate(0, 2 * y + h + 8)
      c.scale(1, -1)
      paint()
    })
  paint()
}
function ground(y) {
  let grad = c.createLinearGradient(0, y, 0, H)
  grad.addColorStop(0, '#08080908')
  grad.addColorStop(1, '#080809ed')
  box(0, y, W, H - y, grad)
}
function opening() {
  atmosphere(0.4)
  if (t < 4) {
    const d = e(3.33, 4.02, t),
      a = 1 + 0.024 * t + 5 * d ** 4
    view(960, 540 - 133 * d, a, 0, () => {
      type('Can AI learn gravity', 0, -20, 141, 0.2, 1.64, 'Book', 'center', cream, 1.72, -5)
      type('from code?', 0, 129, 153, 1.72, 2.65, 'Tilt', 'center', cream, 3.66, -6)
    })
    const r = 34 + 1340 * d ** 5
    if (t > 2.7) {
      const y = mix(-75, 538, e(2.79, 3.58, t))
      glow(960, y, r * 1.65, '#f2592c6b')
      orb('orb', 960, y, r)
    }
  } else {
    const a = out(4, 4.94, t),
      z = e(7.43, 8, t),
      x = mix(960, 1390, a) - 430 * z,
      y = 492 + 24 * sin((t - 4) * 1.4)
    glow(x, y, 800, '#9b381e59')
    const r = 338 + 930 * (1 - a) + 1150 * z ** 3
    layer(0.27, () => {
      c.translate(0, 2 * y + 2 * r + 6)
      c.scale(1, -1)
      orb('orb', x, y, r)
    })
    glow(x, y + r, 410, '#f9622981', 0.061)
    orb('orb', x, y, r)
    layer(a * (1 - z), () => {
      small('BUDDY LANG     /     DROP.BUDDY', 144, 330, 'left', fire, 22)
      type('Write a world.', 136, 505, 115, 4.55, 5.25, 'Book', 'left', cream, 5.27, -4)
      type(
        'world "First bounce" gravity 9.81',
        145,
        624,
        36,
        5.27,
        6.1,
        'monospace',
        'left',
        cream,
        6.12,
        0,
      )
      type(
        'sphere "Ball" at 0 3.55 0 size 1.18 drop on',
        145,
        688,
        34,
        6.12,
        7.02,
        'monospace',
        'left',
        '#ffc19d',
        7.57,
        -0.7,
      )
    })
  }
}
function studio() {
  atmosphere()
  const time = t - 8,
    split = e(10.92, 11.97, t),
    end = e(15.15, 16, t)
  const w = 1440 + 95 * e(8, 10.92, t) - 950 * split
  const y = 497 - 33 * split
  const ix = time < 2.8 ? floor(time * 24) : Math.round(mix(67, 12, e(10.8, 11.36, t)))
  glow(960, y, 1050, '#bbd6d840', 0.6)
  if (split > 0)
    layer(split, () => {
      pane(images.depth, 960 + 605 * split, y, w, -0.38 * split)
      pane(images.ids, 960, y, w, 0)
    })
  pane(images['hero' + ix], 960 - 605 * split, y, w, 0.38 * split)
  ground(y + w * 0.28125)
  layer(1 - split, () => {
    type('Drop a ball.', 960, 996, 73, 8.16, 8.89, 'Book', 'center', cream, 10.95, -2)
  })
  if (split > 0)
    layer(split, () => {
      small('COLOR', 355, 705)
      small('OBJECT ID', 960, 705)
      small('DEPTH', 1565, 705)
      type('Buddy labels every frame.', 960, 892, 89, 11.95, 13.43, 'Book', 'center', cream, 15.62, -3)
      small('0.50 s     /     MAPS IN FALSE COLOR', 960, 190, 'center', '#ffb486', 20)
    })
  if (end > 0)
    layer(end, () => {
      box(0, 0, W, H, '#0b0908')
      glow(960, 540, 900, '#f4642370')
    })
}

// A raster of tiny amber lamps shaped by the current value from the experiment.
function matrix() {
  const d = e(19.35, 20, t),
    idx = min(11, floor(11.99 * linear(16.3, 19.78, t)))
  const number = M.study.observations[idx].gravity.toFixed(2)
  const g = buffer(120, 25)
  g.font = 'bold 15px monospace'
  g.textAlign = 'center'
  g.fillStyle = '#fff'
  g.fillText('g = ' + number, 60, 17)
  const dots = g.getImageData(0, 0, 120, 25).data
  const z = 1.13 - 0.03 * (t - 16) + 3 * d ** 3
  view(960, 540, z, -0.023 * (1 - d), () => {
    c.drawImage(grid.canvas, -960, -540)
    for (let k = 0; k < 3; k++) {
      const r = 355 + k * 20 + 24 * sin(t * 1.8)
      for (let j = 0; j < 170; j++) {
        const a = (j * 2 * pi) / 170 + t * 0.08
        dot(r * cos(a), r * sin(a), 4.7, '#ffb35f61')
      }
    }
    glow(0, 0, 776, '#e38b2f26', 0.56)
    for (let i = 0; i < dots.length; i += 4)
      if (dots[i + 3] > 76) {
        const x = (((i / 4) % 120) - 60) * 16,
          y = (floor(i / 480) - 12) * 16
        dot(x, y, 6.5, '#ffcf70')
        glow(x, y, 22, '#ffae3559')
      }
    halo(number.length === 4 ? 590 : 682, -13, 196)
    small('METRES PER SECOND SQUARED', 0, 218, 'center', '#efc58b', 20)
  })
  layer(1 - d, () =>
    type('Change one number.', 960, 956, 82, 16.04, 17.28, 'Book', 'center', cream, 19.35, -2),
  )
}
function contactSheet() {
  atmosphere()
  const a = out(20, 20.78, t),
    b = e(23.3, 24, t),
    q = 1 + (1 - a) * 3 + 0.03 * (t - 20) + b * 1.44
  view(960, 450, q, -0.017 + sin(t * 1.65) * 0.014, () => {
    for (let j = 0; j < 12; j++) {
      const x = 406 * ((j % 4) - 1.5),
        y = 245 * (floor(j / 4) - 1)
      const f = min(20, floor((t - 20) * 6))
      const row = M.study.observations[j]
      const w = 389,
        h = (w * 9) / 16
      const yo = y + 150 * (1 - a) * noise(j * 4)
      c.drawImage(images['v' + j + '_' + f], x - w / 2, yo - h / 2, w, h)
      box(x - w / 2, yo + h / 2 - 44, 105, 44, '#0d1017cf')
      text(row.gravity.toFixed(2), x - w / 2 + 52, yo + h / 2 - 13, 22, 'Sans')
    }
  })
  layer(1 - b, () =>
    type('12 worlds. 252 frames.', 960, 989, 83, 20.38, 21.9, 'Book', 'center', cream, 23.4, -2),
  )
}
function globe() {
  atmosphere(0.9)
  const a = out(24, 25.14, t),
    leave = e(27.21, 28, t)
  const r = 353 + 1400 * (1 - a) + 1160 * leave ** 2,
    cy = 453 + 740 * leave
  const spin = (t - 24) * 0.48 + 0.6 * a
  glow(960, cy, r * 1.44, '#a6cddb53')
  const tiles = []
  for (let j = -15; j <= 15; j++) {
    const lat = (j * pi) / 32,
      n = Math.round(40 * cos(lat))
    for (let i = 0; i < n; i++) {
      const id = 100 * j + i + 1500,
        u = (2 * pi * i) / n + spin
      const spread = id % 7 === 2 ? 1.32 + 0.52 * random(id) + 0.055 * (t - 24) : 1
      let x = sin(u) * cos(lat) * spread,
        y = sin(lat) * spread,
        z = cos(u) * cos(lat) * spread
      const tilt = 0.29 + 0.24 * leave
      ;[z, y] = [z * cos(tilt) + y * sin(tilt), y * cos(tilt) - z * sin(tilt)]
      ;[x, y] = [x * 0.97 + y * 0.243, -x * 0.243 + y * 0.97]
      if (z < 0 && spread === 1) continue
      const p = 1 / (1 - z * 0.22)
      const w = r * 0.144 * p * (spread > 1 ? 0.52 : 1)
      tiles.push({ x: 960 + x * r * p, y: cy + y * r * p, z, w, turn: u, id, lat, spread })
    }
  }
  tiles.sort((a, b) => a.z - b.z)
  for (const tile of tiles) {
    const { x, y, z, w, turn, id, lat, spread } = tile
    if (x < -w || y < -w || x > W + w || y > H + w) continue
    layer((0.32 + 0.68 * max(0, z)) * (spread > 1 ? 0.72 : 1), () => {
      c.translate(x, y)
      c.rotate(-0.24 + sin(turn) * lat * 0.59 + (spread > 1 ? 0.65 * sin(t * 0.92 + id) : 0))
      c.scale(0.16 + 0.84 * abs(cos(turn)), 0.15 + 0.85 * cos(lat))
      const im =
        id % 11 === 0
          ? images.ids
          : id % 8 === 0
            ? images.depth
            : images['v' + (id % 12) + '_' + ((id + floor(t * 8)) % 21)]
      c.drawImage(im, -w / 2, -w * 0.28125, w, w * 0.5625)
    })
  }
  const v = c.createLinearGradient(0, 620, 0, H)
  v.addColorStop(0, '#07050600')
  v.addColorStop(1, '#070506f9')
  box(0, 620, W, 460, v)
  type('Eight drops to learn.', 960, 890, 87, 24.49, 25.51, 'Book', 'center', cream, 25.6, -3)
  type('Four to test.', 960, 985, 87, 25.66, 26.43, 'Tilt', 'center', '#ffae82', 27.91, -3)
}
function paper() {
  box(0, 0, W, H, '#eddfc7')
  glow(1080, 474, 1340, '#fff9eacb')
  const a = out(28, 28.88, t),
    b = e(31.98, 32.85, t)
  const size = 1.02 + (1 - a) * 1.13 + 0.05 * (t - 28)
  view(960, 540, size, 0.034 - 0.009 * (t - 28), () => {
    path(
      [
        [-730, -351],
        [730, -351],
      ],
      ink,
      2,
    )
    small('BUDDY LANG     /     FIELD NOTES', -720, -306, 'left', ink, 19)
    small('THE EARTH TEST     /     01', 717, -306, 'right', ink, 19)
    text('How far did it fall?', -730, -150, 126, 'Book', ink, 'left', -5)
    const row = M.study.observations.find((x) => x.id === 'earth')
    for (let i = 0; i < 2; i++) {
      const left = -725 + 497 * i,
        top = -81
      c.drawImage(images['hero' + 12 * i], left, top, 473, 266)
      const line = top + 266 * (i ? row.end : row.start)
      text(i ? '0.50 s' : '0.00 s', left, 231, 32, 'Tilt', ink, 'left')
      layer(e(28.7 + i * 0.42, 29.3 + i * 0.42, t), () => {
        path(
          [
            [left + 190, line],
            [left + 283, line],
          ],
          '#fffadd',
          1.7,
        )
        path(
          [
            [left + 236, line - 45],
            [left + 236, line + 45],
          ],
          '#fffadd',
          1.7,
        )
        dot(left + 236, line, 35, '#fffadd', 2)
        c.setLineDash([6, 6])
        path(
          [
            [left + 270, line],
            [266, line],
          ],
          ink,
          1.4,
        )
      })
    }
    const y0 = -81 + 266 * row.start,
      y1 = -81 + 266 * row.end
    layer(out(29.52, 30.1, t), () => {
      path(
        [
          [264, y0],
          [264, y1],
        ],
        '#b33e1a',
        3,
      )
      dot(264, y0, 4, '#ae3f19')
      dot(264, y1, 4, '#ae3f19')
      text((100 * row.displacement).toFixed(2) + '%', 314, 70, 104, 'Tilt', '#ae3f19', 'left', -4)
      text('of the image height', 323, 122, 32, 'Book', ink, 'left')
    })
    path(
      [
        [-730, 268],
        [730, 268],
      ],
      ink,
      1.6,
    )
    text('The model gets one number, measured from two frames.', -724, 336, 46, 'Book', ink, 'left', -1)
  })
  // Moving window shadows and a soft edge to the lens.
  view(930 + 145 * sin(t * 0.79), 490, 1, -0.33, () => {
    for (const x of [-1050, 630, 1170]) {
      const g = c.createLinearGradient(x - 190, 0, x + 190, 0)
      g.addColorStop(0, '#35261500')
      g.addColorStop(0.5, '#35261549')
      g.addColorStop(1, '#35261500')
      box(x - 190, -1500, 380, 3000, g)
    }
  })
  layer(b, () => box(0, 0, W, H, '#090807'))
}
function field() {
  atmosphere(0.46)
  const x = 951 + 115 * sin(t * 1.25),
    y = 634
  // Project a grid of ripples radiating from the impact point.
  glow(x, y, 540, '#ff884646', 0.39)
  for (let i = 0; i < 108; i++) {
    const a = 2 / (0.87 + i * 0.039),
      pts = []
    for (let j = -70; j <= 70; j++) {
      const u = j * 16,
        v = (i - 35) * 14,
        r = hypot(u, v)
      const h = sin(0.051 * r - (t - 32.8) * 7) * 65 * Math.exp(-r * 0.0035)
      pts.push([x + u * a, y - (v * 0.247 + h) * a])
    }
    path(pts, i % 4 ? '#ffc49d39' : '#ffe3be95', 0.5 + a * 0.61)
  }
  glow(x, y, 255, '#ff965c75', 0.22)

  for (let i = 0; i < 4; i++) glow(x, y, 42 + i * 16, '#ff9c6a22', 12)
  box(x - 2, 0, 4, y, '#ffc095')
  dot(x, y, 7, '#fffaff')
  glow(x, y, 55, '#fff3c2')
  const number = M.study.observations.find((d) => d.id === 'earth').predicted
  const alpha = out(32.83, 33.58, t)
  layer(alpha, () => {
    small('PREDICTED GRAVITY     /     SIMULATION', 960, 220, 'center', '#ffc8a3', 24)
    text((number * e(32.81, 34.4, t)).toFixed(3), 874, 467, 204, 'Book', cream, 'center', -9, true)
    text('m/s²', 1178, 459, 64, 'Tilt', cream, 'left', -2)
  })
  layer(e(34.03, 34.63, t), () =>
    text('We set it to 9.81.', 960, 938, 77, 'Book', cream, 'center', -3, true),
  )
}
function question() {
  atmosphere()
  view(960, 540, 1 + 0.025 * (t - 36.75), 0, () => {
    type('What about', 0, -13, 128, 36.82, 37.53, 'Book', 'center', cream, 37.6, -4)
    type('a real camera?', 0, 135, 137, 37.57, 38.57, 'Tilt', 'center', cream, 39.6, -5)
  })
  const a = e(39.3, 40, t)
  if (a > 0) view(960, 540, a, 0, () => pane(images.real0, 0, 0, 2040, 0.6 * (1 - a), false))
}

function draw(time) {
  t = time
  c.save()
  c.imageSmoothingEnabled = true
  c.imageSmoothingQuality = 'medium'
  if (t < 8) opening()
  else if (t < 16) studio()
  else if (t < 20) matrix()
  else if (t < 24) contactSheet()
  else if (t < 28) globe()
  else if (t < 32.83) paper()
  else if (t < 36.75) field()
  else if (t < 40) question()
  else if (t < 44) original()
  else if (t < 48) trajectory()
  else if (t < 52) assisted()
  else if (t < 56.1) result()
  else closing()
  endGrade()
  c.restore()
  return screenCanvas.toDataURL('image/jpeg', 0.93).split(',')[1]
}

// The camera trial is the separate, calibrated experiment from REAL-VIDEO.md.
function credit() {
  small(
    'Loo Kang Wee     /     Tracker Video Analysis, Bouncing Ball     /     2012     /     CC BY 3.0',
    960,
    1018,
    'center',
    '#dccbbc',
    20,
  )
}
function original() {
  atmosphere()
  const a = out(40, 40.84, t),
    x = 960 - 345 * a,
    y = 540 - 25 * a,
    w = 2040 - 1040 * a
  const ix = min(16, floor((t - 40) * 5.5))
  glow(x, y, 850, '#efcaba42', 0.8)
  pane(images['real' + ix], x, y, w, 0.18 * a)
  ground(y + 0.28 * w)
  layer(a, () => {
    small('CLASSROOM     /     FIRST ATTEMPT', 1180, 314, 'left', fire, 21)
    type('The tracker', 1174, 454, 92, 40.6, 41.2, 'Book', 'left', cream, 41.23, -3)
    type('missed the ball.', 1174, 558, 87, 41.2, 41.93, 'Tilt', 'left', cream, 42.26, -3)
    layer(e(41.9, 42.38, t), () => {
      text(
        'It estimated ' + M.real.frozen[0].estimate.toFixed(2) + ' m/s².',
        1181,
        667,
        41,
        'Sans',
        cream,
        'left',
        -1,
      )
      path(
        [
          [1181, 714],
          [1740, 714],
        ],
        '#fcac6a95',
        1.2,
      )
    })
    credit()
  })
}
function trajectory() {
  atmosphere()
  // Actual row coordinates, with a little separation along the depth axis per training row.
  const a = out(44, 45, t),
    sweep = 0.25 + 0.24 * sin(t * 1.67),
    k = linear(44.03, 47.04, t)
  const cols = ['#ffac72', '#ffc17a', '#fe7f4f', '#ff986c', '#eedbc1', '#ffb567', '#ffe5b0', '#f06d48']
  glow(974, 591, 952, '#ae411d46', 0.55)
  for (let j = 319; j >= 0; j--) {
    const pathData = M.paths[j],
      z = j / 320 - 0.5,
      factor = (1.28 - 0.66 * z) * (0.62 + 0.38 * a)
    const p = (i, value) => [
      960 + (i / 16 - 0.5) * W * 0.67 * factor + 650 * sweep * z,
      415 + (value - 1.13) * 145 * factor - z * 510,
    ]
    const progress = 16 * clamp(k * 1.64 - 0.52 * random(j))
    const i = floor(progress),
      v = mix(pathData[i], pathData[min(i + 1, 16)], progress - i)
    const last = p(progress, v),
      col = cols[floor(j / 40)]
    const line = pathData.slice(0, i + 1).map((value, n) => p(n, value))
    if (i < 16) line.push(last)
    path(line, col + (j % 8 === 0 ? '9a' : '3c'), 1.23)
    dot(...last, 1.92 * factor, col)
    if (j % 12 === 0) glow(...last, 38, col + '88')
  }
  const g = c.createLinearGradient(0, 565, 0, H)
  g.addColorStop(0, '#07050600')
  g.addColorStop(1, '#070506f9')
  box(0, 565, W, H - 565, g)
  type('We trained a new model', 960, 826, 93, 44.13, 45.27, 'Book', 'center', cream, 45.32, -3)
  type(
    'on ' + M.paths.length + ' simulated falls.',
    960,
    936,
    105,
    45.38,
    46.74,
    'Tilt',
    'center',
    '#ffc294',
    47.92,
    -3,
  )
}
function assisted() {
  atmosphere()
  const k = e(48, 48.57, t),
    v = linear(48.33, 51.42, t) * 16,
    i = floor(v)
  const w = 1224 + 100 * (1 - k) + 30 * (t - 48),
    x = 683,
    y = 496
  const ratio = w / 720,
    base = y - 202.5 * ratio
  const cal = M.real.calibration
  const bx = x + (cal.x - 360) * ratio,
    by = (q) => base + (q - 85) * ratio
  glow(x, y, 860, '#efcaba30', 0.8)
  pane(images['real' + i], x, y, w, 0)
  ground(y + (w * 9) / 32)
  for (let n = 0; n < i; n++) dot(bx, by(M.real.centers[n]), 3.8, '#ffd7a8')
  const ball = by(M.real.centers[i])
  glow(bx, ball, 70, '#ff863a5d')
  dot(bx, ball, 35, '#fff4e5', 2.7)
  dot(bx, ball, 43, '#ff9e64', 1.9)
  const ruler = cal.pixelsPerMeter * ratio
  const top = by(cal.y)
  path(
    [
      [bx - 95, top],
      [bx - 95, top + ruler],
    ],
    cream,
    1.6,
  )
  for (let j = 0; j <= 10; j++)
    path(
      [
        [bx - 95, top + j * ruler * 0.1],
        [bx - 95 - (j % 5 === 0 ? 30 : 14), top + j * ruler * 0.1],
      ],
      cream,
      2,
    )
  text('1 m', bx - 152, top + ruler * 0.52, 27, 'Sans', cream, 'right')
  small('ASSISTED TRACKING', 1386, 280, 'left', fire, 21)
  type('We marked', 1381, 410, 80, 48.04, 48.62, 'Book', 'left', cream, 48.64, -3)
  type('the start and', 1381, 503, 80, 48.63, 49.22, 'Book', 'left', cream, 49.24, -3)
  type('set the scale.', 1381, 596, 80, 49.24, 49.94, 'Tilt', 'left', cream, 50.86, -3)
  text('Frame  ' + String(i + 1).padStart(2, '0') + ' / 17', 1386, 714, 31, 'Sans', cream, 'left', 0)
  text(M.real.times[i].toFixed(2) + ' s', 1386, 770, 34, 'Sans', fire, 'left', 0)
  credit()
}
function result() {
  atmosphere()
  const k = out(52, 53.33, t),
    fan = e(52.3, 54.82, t),
    fly = e(55.3, 56.1, t)
  const sx = 683 - 130 * k - 154 * fan - 2600 * fly * fly
  const w = 1344 - 681 * k - 139 * fan
  const y = 496 + 27 * k
  glow(651, y, 700, '#faa7734f', 0.8)
  // Seventeen recorded planes move away from the lens, then separate.
  for (let i = 16; i >= 0; i--) {
    const d = 1 / (1 + 0.059 * i * k)
    const px = sx + ((31 + 10 * fan) * k + 280 * fly) * i
    const py = y - i * 5 * k
    const a = 1 - 0.023 * i
    layer(a, () => pane(images['real' + (16 - i)], px, py, w * d, k * (0.6 + fan * 0.31)))
  }
  ground(y + w * 0.27)
  layer(k * (1 - fly), () => {
    small('ASSISTED ESTIMATE', 1294, 290, 'left', fire, 22)
    text(M.real.gravity.toFixed(2), 1278, 498, 160, 'Book', cream, 'left', -6, true)
    text('m/s²', 1652, 494, 50, 'Tilt', cream, 'left')
    text('8.8% above Earth gravity.', 1292, 576, 45, 'Book', cream, 'left', -1)
    path(
      [
        [1294, 633],
        [1798, 633],
      ],
      '#f5daca96',
      1,
    )
    text('Earth reference', 1294, 700, 32, 'Sans', cream, 'left')
    text('9.81', 1796, 700, 32, 'Sans', cream, 'right')
    text('Quadratic fit', 1294, 766, 32, 'Sans', cream, 'left')
    text(M.real.quadratic.toFixed(2), 1796, 766, 32, 'Sans', cream, 'right')
  })
  layer(1 - fly, credit)
}
function closing() {
  if (t < 59.95) {
    box(0, 0, W, H, '#040303')
    glow(960, 534, 790, '#34251e79', 0.5)
    type('One program.', 960, 503, 121, 56.28, 57.29, 'Book', 'center', cream, 57.5, -4)
    type('A dataset you can edit.', 960, 639, 114, 57.52, 58.99, 'Tilt', 'center', cream, 59.87, -4)
  } else {
    const a = out(59.95, 60.72, t)
    box(0, 0, W, H, '#d25c3c')
    glow(805, 359, 1600, '#fa9365cf')
    const x = 504,
      y = 492 + 8 * sin(3 * t),
      r = 128
    glow(x, 650, 165, '#77221091', 0.102)
    const entry = pow(1 - a, 2)
    orb('mark', x + 456 * entry, y - 61 * entry, r + 1190 * entry)
    layer(a, () => {
      text('Buddy Lang', 688, 561, 184, 'Book', cream, 'left', -8)
      small('OPEN SOURCE     /     GETBUDDYAI.APP/BUDDY-LANG', 960, 769, 'center', cream, 25)
      text(
        'Classroom video by Loo Kang Wee, CC BY 3.0. Cropped, slowed and annotated.',
        960,
        965,
        24,
        'Sans',
        '#2d160e',
      )
      text(
        'compadre.org/Portal/items/detail.cfm?ID=11705     ·     creativecommons.org/licenses/by/3.0/',
        960,
        1005,
        22,
        'Sans',
        '#2d160e',
      )
    })
  }
}
