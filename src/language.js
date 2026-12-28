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
const shared = {
  at: [0, 0, 0],
  turn: [0, 0, 0],
  size: 1,
  motion: 'none',
  action: 'none',
  hidden: false,
  group: '',
  target: '',
}
const enums = {
  motion: motions,
  action: actions,
  font: ['round', 'sans'],
  view: ['perspective', 'ortho'],
  sun: ['studio', 'sunset', 'cool'],
}
const ranges = {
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
export function parse(source) {
  if (typeof source !== 'string' || source.length > 65536)
    throw Error('Use a source file under 64K characters')
  const scene = []
  let letters = 0
  source.split(/\r?\n/).forEach((line, i) => {
    const fail = (reason) => {
      throw Error('Line ' + (i + 1) + ' · ' + reason)
    }
    const tokens = line.match(/"(?:[^"\\]|\\.)*"|\S+/g) || []
    const comment = tokens.findIndex((s) => s.startsWith('//'))
    if (comment >= 0) tokens.splice(comment)
    if (!tokens.length) return
    const kind = tokens.shift()
    if (!scene.length ? kind !== 'world' : !kinds.includes(kind))
      fail(scene.length ? 'Unknown object ' + kind : 'Start with world "Your title"')
    if (scene.length > 180) fail('Limit of 180 objects')
    const node = { kind }
    function quoted(max) {
      let v
      try {
        v = JSON.parse(tokens.shift())
      } catch {
        fail('Expected quoted text')
      }
      if (typeof v !== 'string' || !v.length || v.length > max || /[\x00-\x1f]/.test(v))
        fail('Use 1–' + max + ' printable characters')
      letters += v.length
      if (letters > 1800) fail('Scene text exceeds 1800 characters')
      return v
    }
    if (tokens[0]?.startsWith('"')) node.label = quoted(80)
    if (['text', 'world', 'button'].includes(kind) && !node.label?.trim())
      fail('Add a name in double quotes')
    const schema = props({ kind })
    while (tokens.length) {
      const key = tokens.shift()
      if (Object.hasOwn(node, key) || !Object.hasOwn(schema, key)) fail('Unexpected property ' + key)
      const raw = () => tokens.shift()
      const number = () => {
        const v = Number(raw()),
          [lo, hi] = ranges[key]
        if (!Number.isFinite(v) || v < lo || v > hi)
          fail(key + ' expects a number from ' + lo + ' to ' + hi)
        return v
      }
      if (Array.isArray(schema[key])) node[key] = [number(), number(), number()]
      else if (typeof schema[key] === 'number') node[key] = number()
      else if (typeof schema[key] === 'boolean') {
        const v = raw()
        if (!['on', 'off'].includes(v)) fail('Use on or off for ' + key)
        node[key] = v === 'on'
      } else if (key === 'color' || key === 'background') {
        const v = raw()
        if (!/^#[a-fA-F0-9]{6}$/.test(v)) fail('Use a six-digit hex color')
        node[key] = v
      } else if (key === 'group' || key === 'target') {
        node[key] = quoted(36)
      } else if (key === 'rows' || key === 'values') {
        node[key] = quoted(320)
        if (key === 'values') {
          const values = node[key].split(',')
          if (values.length > 20 || values.some((v) => !v.trim() || !Number.isFinite(+v) || +v < 0))
            fail('Use 1–20 positive chart values, separated by commas')
        } else {
          const rows = node[key].split('|').map((r) => r.split(','))
          if (rows.length > 10 || rows[0].length > 6 || rows.some((r) => r.length !== rows[0].length))
            fail('Use equal columns, at most 10 rows and 6 columns')
        }
      } else {
        const v = raw()
        if (!enums[key].includes(v)) fail(key + ' expects ' + enums[key].join(', '))
        node[key] = v
      }
    }
    if (node.action === 'player' && scene.some((n) => n.action === 'player'))
      fail('One player per world')
    scene.push(node)
  })
  if (!scene.length) throw Error('Start with world "Your title"')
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
                  : ['rows', 'values', 'target', 'group'].includes(k)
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
