import { BuddyError, lines, suggest } from './syntax.js'

// Declarative PyTorch layers. Validate dimensions and resource costs before a backend loads.
export const operators = {
  conv2d: ['channels', 'kernel'],
  pool2d: ['kernel'],
  flatten: [],
  linear: ['units'],
  relu: [],
  tanh: [],
  sigmoid: [],
  embedding: ['vocabulary', 'width'],
  transformer: ['heads', 'depth'],
}
export const bounds = {
  channels: 256,
  kernel: 11,
  units: 4096,
  vocabulary: 65536,
  width: 1024,
  heads: 32,
  depth: 12,
}
export function parseNetwork(source) {
  const nodes = []
  let shape,
    parameters = 0,
    ops = 0,
    tokens = false
  lines(source, ({ take, peek, here, fail, number, choice, quoted }) => {
    const start = here()
    const kind = take()
    const n = { kind }
    const shapeError = (message) => fail('E_SHAPE', message, undefined, start)
    if (!shape) {
      if (kind !== 'network') shapeError('Start with network "Name" shape 1 8 8')
      n.label = quoted(80)
      if (!n.label.trim()) fail('E_LABEL', 'Add a network name', undefined, start)
      n.input = choice('Input', ['shape', 'tokens'])
      tokens = n.input === 'tokens'
      shape = []
      while (peek() !== undefined) {
        if (shape.length >= (tokens ? 1 : 4)) shapeError('Too many input dimensions')
        shape.push(number('Dimension', 1, tokens ? 2048 : 4096, true))
      }
      if (!shape.length) shapeError('Declare input dimensions')
      n.shape = [...shape]
    } else {
      if (nodes.length > 32) fail('E_LIMIT', 'Use up to 32 layers', undefined, start)
      if (!Object.hasOwn(operators, kind))
        fail(
          'E_KIND',
          'Unknown layer ' + kind.slice(0, 40),
          suggest(kind, Object.keys(operators)),
          start,
        )
      for (const field of operators[kind]) n[field] = number(field, 1, bounds[field], true)
      if (peek() !== undefined) fail('E_EXTRA', 'Unexpected layer argument')
      if (tokens && kind !== 'embedding') shapeError('Token inputs require embedding first')
      const width = shape.at(-1)
      const elements = shape.reduce((a, b) => a * b, 1)
      switch (kind) {
        case 'conv2d':
        case 'pool2d': {
          if (shape.length !== 3) shapeError('Expected channels, height and width')
          const [c, h, w] = shape,
            k = n.kernel
          if (h < k || w < k) shapeError('Kernel exceeds spatial dimensions')
          if (kind === 'pool2d') shape = [c, Math.floor(h / k), Math.floor(w / k)]
          else {
            shape = [n.channels, h - k + 1, w - k + 1]
            parameters += n.channels * (1 + c * k * k)
            ops += n.channels * c * k * k * shape[1] * shape[2]
          }
          break
        }
        case 'flatten':
          shape = [elements]
          break
        case 'linear':
          parameters += (1 + width) * n.units
          ops += elements * n.units
          shape[shape.length - 1] = n.units
          break
        case 'embedding':
          if (!tokens) shapeError('Embedding needs a tokens input')
          parameters += n.vocabulary * n.width + shape[0] * n.width
          shape.push(n.width)
          tokens = false
          break
        case 'transformer':
          if (shape.length !== 2 || width % n.heads)
            shapeError('Use sequence × width with width divisible by heads')
          parameters += n.depth * (12 * width * width + 13 * width)
          ops += n.depth * elements * (12 * width + 2 * shape[0])
          break
      }
    }
    const longTokens =
      (nodes[0]?.input ?? n.input) === 'tokens' && (nodes[0]?.shape?.[0] ?? n.shape?.[0]) > 256
    if (
      shape.reduce((a, b) => a * b, 1) > (longTokens ? 8388608 : 1048576) ||
      parameters > (longTokens ? 34000000 : 16000000) ||
      ops > (longTokens ? 110000000000 : 2000000000)
    )
      fail(
        'E_BUDGET',
        'Network exceeds activation, parameter or per-example work limits',
        undefined,
        start,
      )
    nodes.push(n)
  })
  if (nodes.length < 2) throw new BuddyError('E_LAYER', 'Declare at least one layer')
  return { nodes, shape, parameters, ops }
}
export function formatNetwork(nodes) {
  return (
    nodes
      .map((n, i) =>
        i === 0
          ? 'network ' + JSON.stringify(n.label) + ' ' + n.input + ' ' + n.shape.join(' ')
          : [n.kind, ...operators[n.kind].map((k) => n[k])].join(' '),
      )
      .join('\n') + '\n'
  )
}
