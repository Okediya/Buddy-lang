import { frames } from './timeline.js'
import { BuddyError, lines, suggest } from './syntax.js'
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
]
export const defaults = {
  world: {
    background: '#e6ebf6',
    grid: true,
    shadows: true,
    light: 1.2,
    sun: 'studio',
    view: 'perspective',
    fov: 32,
    angle: 26,
    pitch: 26,
    focus: 1.35,
    frame: 10.8,
    aspect: 1.2,
  },
  text: { color: '#8665ff', depth: 0.26, font: 'round' },
  box: { color: '#9174ff', width: 1, height: 1, depth: 1 },
  sphere: { color: '#ff875e' },
  ring: { color: '#ffb144' },
  cylinder: { color: '#53c4a4' },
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
}
export const enums = {
  motion: motions,
  ease: ['linear', 'smooth', 'step'],
  repeat: ['once', 'loop', 'pingpong'],
  action: actions,
  font: ['round', 'sans'],
  view: ['perspective', 'ortho'],
  sun: ['studio', 'sunset', 'cool'],
}
export const ranges = {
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
export function props(node) {
  return { ...(node.kind === 'world' ? {} : shared), ...defaults[node.kind], ...node }
}
export const labels = ['text', 'world', 'button']
export const limits = {
  objects: 180,
  track: 1200,
  letters: 1800,
  label: 80,
  group: 36,
  target: 36,
  rows: 320,
  values: 320,
}
const schemas = Object.fromEntries(
  ['world', ...kinds].map((kind) => {
    const { kind: _, ...properties } = props({ kind })
    return [kind, properties]
  }),
)
export function parse(source, diagnostics) {
  const scene = []
  let letters = 0,
    player = false
  lines(
    source,
    ({ take, peek, here, fail, quoted, number, choice }) => {
      const start = here()
      const kind = take()
      if (!scene.length && kind !== 'world')
        fail('E_WORLD', 'Start with world "Your title"', undefined, start)
      if (scene.length && !kinds.includes(kind))
        fail('E_KIND', 'Unknown object ' + kind.slice(0, 48), suggest(kind, kinds), start)
      if (scene.length > limits.objects) fail('E_LIMIT', 'Limit of 180 objects', undefined, start)
      const node = { kind }
      let length = 0
      function string(key) {
        const value = quoted(limits[key])
        length += value.length
        return value
      }
      if (peek()?.startsWith('"')) node.label = string('label')
      if (labels.includes(kind) && !node.label?.trim()) fail('E_LABEL', 'Add a name in double quotes')
      const schema = schemas[kind]
      while (peek() !== undefined) {
        const at = here()
        const key = take()
        if (!Object.hasOwn(schema, key))
          fail(
            'E_PROPERTY',
            'Unexpected property ' + key.slice(0, 48),
            suggest(key, Object.keys(schema)),
            at,
          )
        if (Object.hasOwn(node, key))
          fail('E_DUPLICATE', 'Duplicate property ' + key, 'Keep one value per property.', at)
        const valueAt = here()
        if (Array.isArray(schema[key]))
          node[key] = Array.from({ length: 3 }, () => number(key, ...ranges[key]))
        else if (typeof schema[key] === 'number') node[key] = number(key, ...ranges[key])
        else if (typeof schema[key] === 'boolean') node[key] = choice(key, ['on', 'off']) === 'on'
        else if (key === 'color' || key === 'background') {
          if (!/^#[a-fA-F0-9]{6}$/.test(peek()))
            fail('E_COLOR', 'Use a six-digit hex color', 'Example: #ff9900')
          node[key] = take()
        } else if (Object.hasOwn(limits, key)) {
          node[key] = string(key)
          if (key === 'track' && !frames(node.track))
            fail(
              'E_TRACK',
              'Use 2–32 increasing time,x,y,z,rx,ry,rz,scale rows starting at time 0',
              undefined,
              valueAt,
            )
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
      if (node.track && (node.action === 'player' || (node.motion && node.motion !== 'none')))
        fail('E_TRACK', 'Choose one of track, motion or player control', undefined, start)
      if (letters + length > limits.letters)
        fail('E_LIMIT', 'Scene text exceeds 1800 characters', undefined, start)
      letters += length
      if (node.action === 'player') player = true
      scene.push(node)
    },
    diagnostics,
  )
  if (!scene.length && !diagnostics?.length)
    throw new BuddyError('E_WORLD', 'Start with world "Your title"')
  return scene
}
export function format(nodes) {
  return (
    nodes
      .map(({ kind, label, ...values }) =>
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
                  : ['rows', 'values', 'target', 'group', 'track'].includes(k)
                    ? JSON.stringify(v)
                    : v
              return k + ' ' + out
            }),
        ]
          .filter(Boolean)
          .join(' '),
      )
      .join('\n') + '\n'
  )
}
