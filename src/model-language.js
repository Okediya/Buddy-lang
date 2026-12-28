import { BuddyError, lines, suggest, sourceLimit } from './syntax.js'

export const caps = {
  width: 256,
  hidden: 8,
  parameters: 100000,
  samples: 4096,
  tests: 4096,
  predictions: 256,
  epochs: 10000,
  work: 25000000,
  magnitude: 1000000,
}
export const settings = { seed: 42, epochs: 200, rate: 0.01 }
export const activations = ['relu', 'tanh', 'sigmoid']
export const modelRanges = {
  inputs: [1, caps.width],
  outputs: [1, caps.width],
  classes: [2, caps.width],
  seed: [0, 4294967295],
  units: [1, caps.width],
  epochs: [1, caps.epochs],
  rate: [0.000001, 1],
}
const commands = ['dense', 'train', 'sample', 'test', 'predict']
export function isModel(source) {
  if (typeof source !== 'string' || source.length > sourceLimit) return false
  for (const line of source.split('\n')) {
    const s = line.trimStart()
    if (s && !s.startsWith('//')) return /^model(?:\s|$)/.test(s)
  }
  return false
}
export function parseModel(source, diagnostics) {
  const nodes = []
  let header,
    training,
    hidden = 0,
    rows = 0,
    tests = 0,
    queries = 0,
    data = false
  lines(
    source,
    ({ peek, take, here, fail, number, choice, quoted }) => {
      const start = here()
      const kind = take()
      const n = { kind }
      const integer = (key) => number(key, ...modelRanges[key], key !== 'rate')
      function fields(allowed) {
        while (peek() !== undefined) {
          const key = choice('Property', allowed)
          if (Object.hasOwn(n, key)) fail('E_DUPLICATE', 'Duplicate property ' + key, undefined, start)
          n[key] = integer(key)
        }
      }
      if (!header) {
        if (kind !== 'model')
          fail('E_MODEL', 'Start with model "Name" inputs 2 classes 2', undefined, start)
        n.label = quoted(80)
        if (!n.label.trim()) fail('E_LABEL', 'Add a model name', undefined, start)
        fields(['inputs', 'classes', 'outputs', 'seed'])
        if (!n.inputs || !!n.classes === !!n.outputs)
          fail('E_SHAPE', 'Specify inputs and exactly one of classes or outputs', undefined, start)
        header = n
      } else if (kind === 'dense') {
        if (training || data)
          fail('E_ORDER', 'Place dense layers before training and data', undefined, start)
        if (hidden >= caps.hidden) fail('E_LIMIT', 'Use at most 8 hidden layers', undefined, start)
        n.units = integer('units')
        n.activation = choice('Activation', activations)
        hidden++
      } else if (kind === 'train') {
        if (data || training) fail('E_ORDER', 'Use at most one train line before data', undefined, start)
        fields(['epochs', 'rate'])
        training = n
      } else if (['sample', 'test', 'predict'].includes(kind)) {
        data = true
        function vector(width, label) {
          const out = []
          for (let j = 0; j < width; j++) {
            if (!peek() || peek() === '->')
              fail('E_SHAPE', 'Expected ' + width + ' ' + label + ' values')
            out.push(number(label, -caps.magnitude, caps.magnitude))
          }
          return out
        }
        n.x = vector(header.inputs, 'input')
        if (kind !== 'predict') {
          if (peek() !== '->') fail('E_SHAPE', 'Expected -> after ' + header.inputs + ' inputs')
          take()
          n.y = header.classes
            ? [number('Class', 0, header.classes - 1, true)]
            : vector(header.outputs, 'target')
        }
        if (kind === 'sample' && ++rows > caps.samples)
          fail('E_LIMIT', 'Too many samples', undefined, start)
        if (kind === 'test' && ++tests > caps.tests)
          fail('E_LIMIT', 'Too many test rows', undefined, start)
        if (kind === 'predict' && ++queries > caps.predictions)
          fail('E_LIMIT', 'Too many predictions', undefined, start)
      } else
        fail('E_COMMAND', 'Unknown model command ' + kind.slice(0, 48), suggest(kind, commands), start)
      if (peek() !== undefined)
        fail('E_EXTRA', 'Unexpected value ' + peek().slice(0, 48), 'Check the declared dimensions.')
      nodes.push(n)
    },
    diagnostics,
  )
  if (!nodes.length && !diagnostics?.length) throw new BuddyError('E_MODEL', 'Add a model declaration')
  if (!diagnostics?.length) plan(nodes)
  return nodes
}

// Reused by validation, training and deserialization. No tensor allocation before checks.
export function plan(nodes) {
  const head = nodes[0]
  const { seed, epochs, rate } = { ...settings, ...head, ...nodes.find((n) => n.kind === 'train') }
  const layers = nodes
    .filter((n) => n.kind === 'dense')
    .map(({ units, activation }) => ({ units, activation }))
  layers.push({ units: head.classes ?? head.outputs, activation: head.classes ? 'softmax' : 'linear' })
  let width = head.inputs,
    parameters = 0
  for (const layer of layers) {
    parameters += (width + 1) * layer.units
    width = layer.units
  }
  const samples = nodes.filter((n) => n.kind === 'sample')
  const tests = nodes.filter((n) => n.kind === 'test')
  const predictions = nodes.filter((n) => n.kind === 'predict')
  const work =
    parameters * (epochs * (samples.length + 1) + samples.length + tests.length + predictions.length)
  if (parameters > caps.parameters)
    throw new BuddyError(
      'E_PARAMETERS',
      'Model exceeds ' + caps.parameters + ' parameters',
      {},
      'Reduce layer widths or depth.',
    )
  if (work > caps.work)
    throw new BuddyError(
      'E_BUDGET',
      'Work estimate ' + work + ' exceeds ' + caps.work,
      {},
      'Reduce epochs, layer widths or row count.',
    )
  return { head, layers, parameters, work, seed, epochs, rate, samples, tests, predictions }
}

export function formatModel(nodes) {
  return (
    nodes
      .map((n) => {
        switch (n.kind) {
          case 'model':
            return (
              'model ' +
              JSON.stringify(n.label) +
              ' inputs ' +
              n.inputs +
              (n.classes !== undefined ? ' classes ' + n.classes : ' outputs ' + n.outputs) +
              (n.seed === undefined ? '' : ' seed ' + n.seed)
            )
          case 'dense':
            return 'dense ' + n.units + ' ' + n.activation
          case 'train':
            return (
              'train' +
              (n.epochs === undefined ? '' : ' epochs ' + n.epochs) +
              (n.rate === undefined ? '' : ' rate ' + n.rate)
            )
          default:
            return n.kind + ' ' + n.x.join(' ') + (n.y ? ' -> ' + n.y.join(' ') : '')
        }
      })
      .join('\n') + '\n'
  )
}
