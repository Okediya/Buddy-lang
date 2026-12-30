import { patches, layout, finishes } from './patch.js'
import { frames } from './timeline.js'
import { readBand, sculptLimit, sculptSide, pigmentSide, pigmentBudget } from './sculpt.js'
import { BuddyError, lines, suggest, sourceLimit } from './syntax.js'
// A scene is data. Parsing never evaluates user input as JS.
export const kinds = [
  'text',
  'box',
  'sphere',
  'cylinder',
  'ring',
  'panel',
  'table',
  'chart',
  'button',
  'island',
  'tree',
  'fox',
  'coin',
  'cloud',
  'spark',
  'rock',
  'flower',
  'mushroom',
  'bush',
  'joint',
  'shell',
  'strands',
  'liquid',
  'sculpt',
  ...patches,
]
const surface = { finish: 'standard', opacity: 1, roughness: 0.48, glow: 0, ior: 1.52, grain: 0 }
const skin = {
  ...surface,
  color: '#a1b3c8',
  points: '0,0,0 0,1,0',
  steps: 4,
  mirror: false,
  smooth: true,
  copies: 1,
  step: [0, 0, 0],
  radial: false,
}
const solid = { ...surface, roughness: 0.68 }
const rhythm = { pulse: 0, rate: 0.5, phase: 0 }
export const integers = new Set(['count', 'lobes', 'steps', 'sides', 'copies'])
export const defaults = {
  world: {
    background: '#e6ebf6',
    grid: true,
    medium: 'air',
    current: [0, 0, 0],
    gravity: 9.81,
    particles: 0,
    impulse: 0,
    orbit: 0,
    shadows: true,
    light: 1.2,
    sun: 'studio',
    aperture: 0,
    sunDirection: [-1, 1.5, 0.5],
    sunRadius: 0.27,
    caustics: true,
    denoise: true,
    view: 'perspective',
    fov: 32,
    angle: 26,
    pitch: 26,
    focus: 1.35,
    frame: 10.8,
    aspect: 1.2,
  },
  text: { color: '#8665ff', depth: 0.26, font: 'round' },
  box: { ...solid, color: '#9174ff', width: 1, height: 1, depth: 1 },
  sphere: { ...solid, color: '#ff875e', drop: false, restitution: 0.72 },
  ring: { ...solid, color: '#ffb144' },
  cylinder: { ...solid, color: '#53c4a4' },
  panel: { color: '#ffffff', width: 4, height: 2.5, depth: 0.2 },
  table: { color: '#ffffff', rows: 'Name,Score|Alex,42|Mia,38|Sam,25', width: 5 },
  chart: { color: '#775aff', values: '30,70,40,55,80,60', width: 5 },
  button: { color: '#7054ed', action: 'count' },
  island: { color: '#a3de5c' },
  tree: { color: '#269862' },
  coin: { color: '#ffbb16' },
  fox: { color: '#ff7421' },
  cloud: { color: '#ffffff' },
  spark: { color: '#ffbc18' },
  rock: { color: '#97a4ba' },
  flower: { color: '#fffef7' },
  mushroom: { color: '#f84834' },
  bush: { color: '#51b942' },
  joint: {},
  sculpt: {
    width: 2,
    height: 2,
    depth: 1,
    bands: '500,-500,#ff8348,#5648ff',
    frontRGB: '',
    rearRGB: '',
  },
  loft: { ...skin, points: '0,0,0 1,0,0|0,1,0 1,1,0' },
  tube: { ...skin, radius: 0.02, sides: 10 },
  lathe: { ...skin, sides: 80, points: '-0.5,0 -0.5,0.4 0.5,0.4 0.5,0', smooth: false, steps: 1 },
  liquid: {
    ...surface,
    finish: 'glass',
    color: '#dbfaff',
    ior: 1.333,
    roughness: 0,
    opacity: 0.58,
    radius: 1,
    height: 1,
    sides: 96,
    slosh: 0.2,
    ripple: 0.04,
    heading: 0,
    damping: 0.6,
    meniscus: 0.025,
  },
  shell: {
    ...surface,
    ...rhythm,
    color: '#62cfff',
    profile: '0,0.85|0.45,0.69|0.68,0.43|0.8,0',
    lobes: 8,
    flute: 0,
    twist: 0,
  },
  strands: {
    ...surface,
    ...rhythm,
    color: '#95d7ff',
    count: 8,
    radius: 0.75,
    length: 2,
    thickness: 0.026,
    drag: 2,
    variation: 0,
    frill: 0,
    flutter: 0,
    taper: 0.76,
  },
}
export const motions = ['none', 'float', 'spin', 'bounce', 'pulse', 'sway']
export const actions = ['none', 'count', 'collect', 'toggle', 'player']
export const shared = {
  at: [0, 0, 0],
  turn: [0, 0, 0],
  size: 1,
  motion: 'none',
  track: '',
  ease: 'linear',
  repeat: 'once',
  action: 'none',
  hidden: false,
  group: '',
  target: '',
  parent: '',
}
export const enums = {
  medium: ['air', 'water', 'space', 'gallery'],
  finish: ['standard', 'metal', 'pearl', 'membrane', 'light', ...finishes],
  motion: motions,
  ease: ['linear', 'smooth', 'step'],
  repeat: ['once', 'loop', 'pingpong'],
  action: actions,
  font: ['round', 'sans'],
  view: ['perspective', 'ortho'],
  sun: ['studio', 'sunset', 'cool'],
}
export const ranges = {
  current: [-20, 20],
  slosh: [0, 0.4],
  ripple: [0, 0.2],
  heading: [-360, 360],
  damping: [0, 8],
  meniscus: [0, 0.1],
  aperture: [0, 1],
  sunDirection: [-10, 10],
  sunRadius: [0, 15],
  ior: [1, 3],
  grain: [0, 1],
  steps: [1, 16],
  sides: [3, 192],
  copies: [1, 144],
  step: [-10, 10],
  orbit: [-360, 360],
  impulse: [0, 15],
  gravity: [-40, 40],
  restitution: [0, 0.95],
  particles: [0, 1],
  opacity: [0, 1],
  roughness: [0, 1],
  glow: [0, 4],
  pulse: [0, 0.8],
  rate: [0, 8],
  phase: [-360, 360],
  lobes: [1, 40],
  flute: [0, 0.7],
  twist: [-720, 720],
  count: [1, 64],
  radius: [0, 15],
  length: [0.1, 24],
  thickness: [0.002, 2],
  drag: [0, 20],
  variation: [0, 0.8],
  frill: [0, 1],
  flutter: [0, 20],
  taper: [0, 1],
  at: [-100, 100],
  turn: [-360, 360],
  size: [0.05, 20],
  width: [0.1, 30],
  height: [0.1, 30],
  depth: [0.01, 10],
  light: [0, 3],
  angle: [-180, 180],
  pitch: [-80, 89],
  focus: [-40, 40],
  frame: [2, 60],
  aspect: [0.5, 3],
  fov: [10, 90],
}
export function boundsFor(kind, key) {
  if (kind === 'liquid' && key === 'radius') return [0.01, 15]
  if (kind === 'liquid' && key === 'sides') return [12, 192]
  return ranges[key]
}
export function props(node) {
  return { ...(node.kind === 'world' ? {} : shared), ...defaults[node.kind], ...node }
}
export const labels = ['text', 'world', 'button', 'joint']
export const limits = {
  objects: 180,
  bands: sculptLimit,
  frontRGB: sculptLimit,
  rearRGB: sculptLimit,
  track: 1200,
  letters: 1800,
  label: 80,
  group: 36,
  target: 36,
  points: 12288,
  profile: 320,
  parent: 80,
  rows: 320,
  values: 320,
}
const schemas = Object.fromEntries(
  ['world', ...kinds].map((kind) => {
    const { kind: _, ...properties } = props({ kind })
    return [kind, properties]
  }),
)
export function sceneLimit(source) {
  return typeof source === 'string' && source.length <= sculptLimit && /^[ \t]*band[ \t]+"/m.test(source)
    ? sculptLimit
    : sourceLimit
}
export function parse(source, diagnostics) {
  let cells = 0,
    samples = 0,
    pigmentRows,
    columns = 0,
    rowCount = 0,
    nonempty = false,
    section,
    simple = 0
  function finish() {
    if (section && !rowCount) scene[scene.length - 1].bands = defaults.sculpt.bands
    else if (section && !nonempty)
      throw new BuddyError('E_SCULPT', 'A sculpt needs at least one occupied band', section)
    section = null
  }
  const scene = []
  const joints = new Map()
  let vertices = 0,
    shells = 0,
    liquids = 0,
    chains = 0
  let letters = 0,
    player = false
  lines(
    source,
    ({ take, peek, here, fail, quoted, number, choice }) => {
      const start = here()
      const kind = take()
      if (kind === 'pigment' && section && rowCount) {
        const key = choice('pigment', ['front', 'rear']) + 'RGB'
        const row = quoted(pigmentSide * 4)
        const node = scene[scene.length - 1]
        const field = (pigmentRows[key] ??= { width: row.length, height: 0 })
        if (
          peek() !== undefined ||
          row.length !== field.width ||
          row.length % 4 ||
          !/^[A-Za-z0-9+/]+$/.test(row)
        )
          fail(
            'E_SCULPT',
            'Use equal pigment rows of four base64 characters per RGB sample',
            undefined,
            start,
          )
        if (++field.height > pigmentSide || (samples += row.length / 4) > pigmentBudget)
          fail('E_LIMIT', 'Too many pigment samples', undefined, start)
        node[key] = node[key] ? node[key] + '|' + row : row
        return
      }
      if (kind === 'band' && section) {
        if (pigmentRows.frontRGB || pigmentRows.rearRGB)
          fail('E_SCULPT', 'Place bands before pigment rows', undefined, start)
        const row = quoted(12288)
        if (peek() !== undefined) fail('E_SCULPT', 'Expected a single quoted band')
        const width = readBand(row)
        if (!width || (columns && width !== columns))
          fail(
            'E_SCULPT',
            'Use equal rows of up to 384 front,back,#rrggbb,#rrggbb cells or -',
            undefined,
            start,
          )
        if (++rowCount > sculptSide || (cells += width) > sculptSide ** 2)
          fail('E_LIMIT', 'Too many sculpt samples', undefined, start)
        columns = width
        const node = scene[scene.length - 1]
        node.bands += (rowCount === 1 ? '' : '|') + row
        nonempty ||= row.includes('#')
        return
      }
      finish()
      if (!scene.length && kind !== 'world')
        fail('E_WORLD', 'Start with world "Your title"', undefined, start)
      if (scene.length && !kinds.includes(kind))
        fail('E_KIND', 'Unknown object ' + kind.slice(0, 48), suggest(kind, kinds), start)
      if (scene.length > limits.objects) fail('E_LIMIT', 'Limit of 180 objects', undefined, start)
      const node = { kind }
      let length = 0
      function string(key) {
        const value = quoted(limits[key])
        if (key !== 'points') length += value.length
        return value
      }
      if (peek()?.startsWith('"')) node.label = string('label')
      if (labels.includes(kind) && !node.label?.trim()) fail('E_LABEL', 'Add a name in double quotes')
      const schema = schemas[kind]
      while (peek() !== undefined) {
        const at = here()
        const key = take()
        if (
          ['bands', 'frontRGB', 'rearRGB'].includes(key) ||
          !Object.prototype.hasOwnProperty.call(schema, key)
        )
          fail(
            'E_PROPERTY',
            'Unexpected property ' + key.slice(0, 48),
            suggest(key, Object.keys(schema)),
            at,
          )
        if (Object.prototype.hasOwnProperty.call(node, key))
          fail('E_DUPLICATE', 'Duplicate property ' + key, 'Keep one value per property.', at)
        const valueAt = here()
        if (Array.isArray(schema[key]))
          node[key] = Array.from({ length: 3 }, () => number(key, ...ranges[key]))
        else if (typeof schema[key] === 'number')
          node[key] = number(key, ...boundsFor(kind, key), integers.has(key))
        else if (typeof schema[key] === 'boolean') node[key] = choice(key, ['on', 'off']) === 'on'
        else if (key === 'color' || key === 'background') {
          if (!/^#[a-fA-F0-9]{6}$/.test(peek()))
            fail('E_COLOR', 'Use a six-digit hex color', 'Example: #ff9900')
          node[key] = take()
        } else if (Object.prototype.hasOwnProperty.call(limits, key)) {
          node[key] = string(key)
          if (key === 'track' && !frames(node.track))
            fail(
              'E_TRACK',
              'Use 2–32 increasing time,x,y,z,rx,ry,rz,scale rows starting at time 0',
              undefined,
              valueAt,
            )
          if (key === 'profile') {
            const pairs = node.profile.split('|').map((p) => p.split(','))
            if (
              pairs.length < 2 ||
              pairs.length > 20 ||
              pairs.some(
                (row, i) =>
                  row.length !== 2 ||
                  row.some((v) => !v.trim() || !Number.isFinite(+v) || Math.abs(+v) > 20) ||
                  +row[1] < 0 ||
                  (i > 0 && +row[0] <= +pairs[i - 1][0]),
              ) ||
              !pairs.some((row) => +row[1] > 0)
            )
              fail(
                'E_PROFILE',
                'Use 2–20 increasing height,radius pairs within ±20 with nonnegative radii and some width',
                undefined,
                valueAt,
              )
          }
          if (key === 'values') {
            const values = node[key].split(',')
            if (values.length > 20 || values.some((v) => !v.trim() || !Number.isFinite(+v) || +v < 0))
              fail(
                'E_CHART',
                'Use 1–20 nonnegative chart values, separated by commas',
                undefined,
                valueAt,
              )
          } else if (key === 'rows') {
            const rows = node[key].split('|').map((r) => r.split(','))
            if (rows.length > 10 || rows[0].length > 6 || rows.some((r) => r.length !== rows[0].length))
              fail('E_TABLE', 'Use equal columns, at most 10 rows and 6 columns', undefined, valueAt)
          }
        } else node[key] = choice(key, enums[key])
        if (key === 'action' && node.action === 'player' && player)
          fail('E_PLAYER', 'One player per world', undefined, valueAt)
      }
      if (node.sunDirection && Math.hypot(...node.sunDirection) < 1e-6)
        fail('E_SUN', 'Give the sun a nonzero direction', undefined, start)
      if (node.track && (node.action === 'player' || (node.motion && node.motion !== 'none')))
        fail('E_TRACK', 'Choose one of track, motion or player control', undefined, start)
      if (node.drop) {
        const n = props(node)
        if (n.track || n.parent || n.motion !== 'none' || n.action === 'player')
          fail(
            'E_DROP',
            'Use drop on a root sphere without a track, motion or player control',
            undefined,
            start,
          )
        if (props(scene[0]).gravity <= 0 || n.at[1] < n.size / 2)
          fail(
            'E_DROP',
            'Use positive gravity and start the sphere at least one radius above y=0',
            undefined,
            start,
          )
      }
      if (node.parent && !joints.has(node.parent))
        fail('E_PARENT', 'Declare the parent joint before its children', undefined, start)
      if (kind === 'joint' && joints.has(node.label))
        fail('E_JOINT', 'Joint names must be unique', undefined, start)
      if (kind === 'joint' && (joints.get(node.parent) ?? 0) >= 8)
        fail('E_LIMIT', 'Use at most eight nested joints', undefined, start)
      if ((node.parent || kind === 'joint') && ['player', 'collect'].includes(node.action))
        fail(
          'E_ACTION',
          'Keep players and collectibles at the world root, outside joint hierarchies',
          undefined,
          start,
        )
      if (kind === 'liquid' && liquids >= 12)
        fail('E_LIMIT', 'Use up to 12 liquids per world', undefined, start)
      if (kind === 'shell' && shells >= 24)
        fail('E_LIMIT', 'Use up to 24 shells per world', undefined, start)
      if (kind === 'strands' && chains + (node.count ?? defaults.strands.count) > 192)
        fail('E_LIMIT', 'Use up to 192 individual strands per world', undefined, start)
      let cost = 0
      if (patches.includes(kind)) {
        const shape = layout(props(node))
        if (!shape)
          fail(
            'E_POINTS',
            kind === 'loft'
              ? 'Use 2–36 equal rows of 2–64 x,y,z points separated by spaces. Separate rows with |'
              : kind === 'lathe'
                ? 'Use 2–64 space-separated x,radius pairs with nonnegative radii'
                : 'Use 2–64 space-separated x,y,z points',
            undefined,
            start,
          )
        cost = shape.count
        if (cost > 65535 || vertices + cost > 800000)
          fail(
            'E_LIMIT',
            'Use up to 65535 vertices per patch and 800000 total. Reduce steps, sides or copies.',
            undefined,
            start,
          )
      }
      if (letters + length > limits.letters)
        fail('E_LIMIT', 'Scene text exceeds 1800 characters', undefined, start)
      vertices += cost
      letters += length
      if (node.action === 'player') player = true
      if (kind === 'joint') joints.set(node.label, 1 + (joints.get(node.parent) ?? 0))
      if (kind === 'shell') shells++
      if (kind === 'liquid') liquids++
      if (kind === 'strands') chains += node.count ?? defaults.strands.count
      if (kind === 'sculpt') {
        section = start
        pigmentRows = {}
        columns = 0
        rowCount = 0
        nonempty = false
        node.bands = ''
      }
      scene.push(node)
    },
    diagnostics,
    sceneLimit(source),
  )
  finish()
  if (source.length > sourceLimit) {
    for (const line of source.split('\n'))
      if (!/^[ \t]*(?:band|pigment[ \t]+(?:front|rear))[ \t]+"/.test(line)) simple += line.length + 1
    if (!cells || simple > sourceLimit)
      throw new BuddyError('E_SOURCE', 'Use up to 65536 characters outside sculpt bands and pigments')
  }
  if (!scene.length && !diagnostics?.length)
    throw new BuddyError('E_WORLD', 'Start with world "Your title"')
  return scene
}
export function format(nodes) {
  const rows = (name, data) =>
    data
      ? data
          .split('|')
          .map((row) => '\n' + name + ' ' + JSON.stringify(row))
          .join('')
      : ''
  return (
    nodes
      .map(
        ({ kind, label, bands, frontRGB, rearRGB, ...values }) =>
          [
            kind,
            label && JSON.stringify(label),
            ...Object.entries(values)
              .filter(([, v]) => v !== '')
              .map(([k, v]) => {
                const out = Array.isArray(v)
                  ? v.join(' ')
                  : typeof v === 'boolean'
                    ? v
                      ? 'on'
                      : 'off'
                    : [
                          'rows',
                          'values',
                          'target',
                          'group',
                          'track',
                          'profile',
                          'parent',
                          'points',
                        ].includes(k)
                      ? JSON.stringify(v)
                      : v
                return k + ' ' + out
              }),
          ]
            .filter(Boolean)
            .join(' ') +
          rows('band', bands) +
          rows('pigment front', frontRGB) +
          rows('pigment rear', rearRGB),
      )
      .join('\n') + '\n'
  )
}
