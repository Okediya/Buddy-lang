// The native worker consumes numbers only, in host byte order. No source, labels,
// filenames or executable expressions cross this boundary.
import { parse, props } from '../language.js'
import { liquid } from '../liquid.js'
import { patch, patches } from '../patch.js'
import { product, transform, rad, scaleOf, Point } from '../spatial.js'
import { frames } from '../timeline.js'
import { pose } from '../pose.js'
import { dropState } from '../drop.js'
import { BuddyError } from '../syntax.js'

function rgb(hex) {
  return hex
    .slice(1)
    .match(/../g)
    .map((s) => {
      const v = parseInt(s, 16) / 255
      return v < 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
    })
}

function mesh(n, time, w, m) {
  if (n.kind === 'liquid') {
    const rig = liquid(n)
    rig.update(time, w, m)
    return rig.geometry
  }
  if (patches.includes(n.kind)) return patch(n).geometry
  // Sharp boxes. Zero vertex normals request flat face normals from the worker.
  const positions = []
  for (let i = 0; i < 8; i++)
    positions.push(
      (i & 1 ? 0.5 : -0.5) * n.width,
      (i & 2 ? 0.5 : -0.5) * n.height,
      (i & 4 ? 0.5 : -0.5) * n.depth,
    )
  return {
    positions,
    normals: new Float32Array(24),
    indices: new Uint16Array([
      0, 2, 3, 0, 3, 1, 4, 5, 7, 4, 7, 6, 0, 1, 5, 0, 5, 4, 2, 6, 7, 2, 7, 3, 0, 4, 6, 0, 6, 2, 1, 3, 7,
      1, 7, 5,
    ]),
  }
}

function packMesh(n, m, scale, time, w) {
  const { positions, normals, indices } = mesh(n, time, w, m)
  const data = new Float32Array(positions.length * 2)
  const p = new Point()
  for (let i = 0; i < positions.length; i += 3) {
    p.set(positions[i], positions[i + 1], positions[i + 2]).applyMatrix4(m)
    if (Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) > 100000)
      throw new BuddyError('E_RENDER_LIMIT', 'Keep mesh vertices within 100000 world units')
    data[2 * i] = p.x
    data[2 * i + 1] = p.y
    data[2 * i + 2] = p.z
    for (let j = 0; j < 3; j++)
      data[2 * i + 3 + j] =
        (m[j] * normals[i] + m[j + 4] * normals[i + 1] + m[j + 8] * normals[i + 2]) / scale
  }
  return { data, indices }
}

export function scene(source, { width = 720, samples = 12, time = 0 } = {}, annotate = false) {
  const [header, ...nodes] = parse(source)
  const w = props(header)
  const height = Number.isInteger(width) ? Math.round(width / w.aspect) : 0
  if (
    !Number.isInteger(width) ||
    width < 16 ||
    width > 4096 ||
    height > 4096 ||
    !Number.isInteger(samples) ||
    samples < 1 ||
    samples > 512 ||
    width * height * samples > 536870912 ||
    !Number.isFinite(time) ||
    time < 0 ||
    time > 600
  )
    throw new BuddyError(
      'E_RENDER_LIMIT',
      'Use a width of 16–4096, height up to 4096, 1–512 samples, up to 536870912 total samples and time 0–600',
    )
  const lines = source.split(/\r?\n/).flatMap((line, i) => {
    const start = line.trimStart()
    return start && !start.startsWith('//')
      ? [{ line: i + 1, column: line.length - start.length + 1 }]
      : []
  })
  const chunks = []
  const floats = (...v) => Buffer.from(new Float32Array(v).buffer)
  const joints = new Map()
  const objects = []
  let count = 0
  for (const [i, node] of nodes.entries()) {
    const n = props(node),
      parent = joints.get(n.parent)
    const local = pose(n, n.track ? frames(n.track) : null, time, i, w.gravity)
    const m = parent ? product(parent.m, local) : local
    const hidden = n.hidden || parent?.hidden
    if (n.kind === 'joint') {
      joints.set(n.label, { m, hidden })
      continue
    }
    if (hidden || n.opacity === 0) continue
    if (!patches.includes(n.kind) && !['box', 'sphere', 'liquid'].includes(n.kind))
      throw new BuddyError(
        'E_RENDER_KIND',
        'Offline rendering does not support ' + n.kind,
        lines[i + 1],
        'Use box, sphere, liquid, loft, tube, lathe and joint.',
      )
    const scale = scaleOf(m)
    if (scale < 1e-5 || scale > 10000 || m.some((x) => !Number.isFinite(x) || Math.abs(x) > 100000))
      throw new BuddyError('E_RENDER_LIMIT', 'Reduce the range of nested transforms')
    const kind =
      n.finish === 'glass'
        ? 1
        : ['metal', 'alloy'].includes(n.finish)
          ? 2
          : n.finish === 'lacquer'
            ? 3
            : 0
    chunks.push(
      floats(
        kind,
        ...rgb(n.color),
        n.ior,
        n.roughness,
        n.grain,
        n.glow + (n.finish === 'light' ? 1 : 0),
        n.opacity,
      ),
    )
    if (n.kind === 'sphere') {
      chunks.push(floats(0, m[12], m[13], m[14], scale / 2))
    } else {
      const { data, indices } = packMesh(n, m, scale, time, w)
      chunks.push(
        floats(data.length / 6, indices.length / 3),
        Buffer.from(data.buffer),
        Buffer.from(indices.buffer),
      )
    }
    count++
    if (annotate)
      objects.push({
        id: i + 1,
        kind: n.kind,
        label: n.label,
        matrix: Array.from(m),
        ...(n.drop && dropState(n, w.gravity, time)),
      })
  }
  const camera = transform([0, 0, 0], [-w.pitch, w.angle + w.orbit * time, 0])
  const sun = rgb({ studio: '#fff3dc', cool: '#d4e7ff', sunset: '#ffac6b' }[w.sun])
  const settings = floats(
    width,
    height,
    samples,
    w.frame,
    w.focus,
    w.frame / 2 / Math.tan((w.fov * rad) / 2),
    w.view === 'ortho' ? 0 : 1,
    w.aperture,
    ...camera.slice(0, 3),
    ...camera.slice(4, 7),
    ...camera.slice(8, 11),
    ...rgb(w.background),
    ...sun,
    w.light,
    ...w.sunDirection,
    Math.tan(w.sunRadius * rad),
    +w.caustics,
    +w.denoise,
    count,
  )
  const result = { width, height, input: Buffer.concat([settings, ...chunks]) }
  if (annotate) Object.assign(result, { objects, camera: Array.from(camera) })
  return result
}
