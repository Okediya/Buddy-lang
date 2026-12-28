import { BuddyError } from './syntax.js'
import { parseModel, plan, caps, activations } from './model-language.js'
export { parseModel, formatModel, caps } from './model-language.js'

const format = 'buddy.dense.v1'
const finite = (n) => Number.isFinite(n) && Math.abs(n) <= caps.magnitude
function numeric() {
  throw new BuddyError(
    'E_NUMERIC',
    'Training or inference left the supported numeric range',
    {},
    'Scale inputs and targets or lower the learning rate.',
  )
}
function validateVector(x, width, what) {
  if (!Array.isArray(x) || x.length !== width)
    throw new BuddyError('E_SHAPE', what + ' must contain ' + width + ' numbers')
  for (let i = 0; i < width; i++)
    if (!finite(x[i]))
      throw new BuddyError('E_NUMBER', what + ' must contain finite numbers within ±' + caps.magnitude)
}
function randomSource(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}
// Each neuron stores a contiguous weight row followed by its bias.
function layer(inputs, units, activation, values) {
  return {
    inputs,
    units,
    activation,
    weights: new Float64Array(values ?? (inputs + 1) * units),
    out: new Float64Array(units),
  }
}
function forward(layers, x, target) {
  for (const l of layers) {
    const { weights, out, inputs, units, activation } = l
    let offset = 0
    for (let i = 0; i < units; i++) {
      let sum = 0
      for (let j = 0; j < inputs; j++) sum += x[j] * weights[offset++]
      sum += weights[offset++]
      out[i] =
        activation === 'relu'
          ? Math.max(0, sum)
          : activation === 'tanh'
            ? Math.tanh(sum)
            : activation === 'sigmoid'
              ? 1 / (1 + Math.exp(-sum))
              : sum
    }
    if (activation === 'softmax') {
      // Compute the shifted log loss before normalization, even when a probability underflows.
      let max = out[0],
        denom = 0
      for (let i = 1; i < units; i++) max = Math.max(max, out[i])
      const shift = target === undefined ? 0 : max - out[target]
      for (let i = 0; i < units; i++) {
        out[i] = Math.exp(out[i] - max)
        denom += out[i]
      }
      if (target !== undefined) l.loss = shift + Math.log(denom)
      for (let i = 0; i < units; i++) out[i] /= denom
    }
    x = out
  }
  for (let i = 0; i < x.length; i++) if (!Number.isFinite(x[i])) numeric()
  return x
}
function argmax(y) {
  let best = 0
  for (let i = 1; i < y.length; i++) if (y[i] > y[best]) best = i
  return best
}
function prediction(layers, x) {
  const values = forward(layers, x)
  return layers.at(-1).activation === 'softmax'
    ? { class: argmax(values), probabilities: Array.from(values) }
    : { values: Array.from(values) }
}
function evaluate(layers, rows, classification) {
  let loss = 0,
    correct = 0
  for (const { x, y } of rows) {
    const out = forward(layers, x, classification ? y[0] : undefined)
    if (classification) {
      if (argmax(out) === y[0]) correct++
      loss += layers.at(-1).loss
    } else {
      for (let i = 0; i < out.length; i++) loss += (out[i] - y[i]) ** 2 / out.length
    }
  }
  if (!Number.isFinite(loss)) numeric()
  return {
    rows: rows.length,
    loss: loss / rows.length,
    ...(classification ? { accuracy: correct / rows.length } : {}),
  }
}
function backward(layers, x, y, classification) {
  const last = layers.at(-1)
  for (let i = 0; i < last.units; i++) {
    last.delta[i] = classification
      ? last.out[i] - Number(i === y[0])
      : (2 * (last.out[i] - y[i])) / last.units
  }
  for (let k = layers.length - 1; k >= 0; k--) {
    const { weights, gradient, delta, units, inputs } = layers[k]
    const prev = layers[k - 1]
    const input = prev ? prev.out : x
    if (prev) prev.delta.fill(0)
    let offset = 0
    for (let i = 0; i < units; i++) {
      const d = delta[i]
      for (let j = 0; j < inputs; j++) {
        gradient[offset] += d * input[j]
        if (prev) prev.delta[j] += d * weights[offset]
        offset++
      }
      gradient[offset++] += d
    }
    if (prev)
      for (let j = 0; j < inputs; j++) {
        const a = input[j]
        prev.delta[j] *=
          prev.activation === 'tanh'
            ? 1 - a * a
            : prev.activation === 'relu'
              ? Number(a > 0)
              : a * (1 - a)
      }
  }
}
function step(layers, rate, count, t) {
  const c1 = 1 - 0.9 ** t,
    c2 = 1 - 0.999 ** t
  for (const { weights, gradient, m, v } of layers) {
    for (let j = 0; j < weights.length; j++) {
      const g = gradient[j] / count
      m[j] = 0.9 * m[j] + 0.1 * g
      v[j] = 0.999 * v[j] + 0.001 * g * g
      weights[j] -= (rate * (m[j] / c1)) / (Math.sqrt(v[j] / c2) + 1e-8)
      if (!finite(weights[j]) || !Number.isFinite(v[j])) numeric()
    }
    gradient.fill(0)
  }
}

export function train(source, { samples = [], tests = [] } = {}) {
  const nodes = parseModel(source)
  const { inputs, classes, outputs } = nodes[0]
  for (const [kind, rows, max] of [
    ['sample', samples, caps.samples],
    ['test', tests, caps.tests],
  ]) {
    if (!Array.isArray(rows) || rows.length + nodes.filter((n) => n.kind === kind).length > max)
      throw new BuddyError('E_LIMIT', 'Expected up to ' + max + ' ' + kind + ' rows')
    for (const row of rows) {
      validateVector(row?.x, inputs, kind + ' input')
      validateVector(row.y, outputs ?? 1, kind + ' target')
      if (classes && (!Number.isInteger(row.y[0]) || row.y[0] < 0 || row.y[0] >= classes))
        throw new BuddyError('E_NUMBER', 'Class must be an integer from 0 to ' + (classes - 1))
      nodes.push({ kind, x: row.x, y: row.y })
    }
  }
  const p = plan(nodes)
  if (!p.samples.length) throw new BuddyError('E_DATA', 'Training requires at least one sample')
  const random = randomSource(p.seed)
  let width = inputs
  const layers = p.layers.map(({ units, activation }) => {
    const l = layer(width, units, activation)
    const limit = Math.sqrt(6 / (width + units))
    const n = l.weights.length
    for (let i = 0; i < n; i++) if ((i + 1) % (width + 1)) l.weights[i] = (2 * random() - 1) * limit
    l.gradient = new Float64Array(n)
    l.m = new Float64Array(n)
    l.v = new Float64Array(n)
    l.delta = new Float64Array(units)
    width = units
    return l
  })
  const initial = evaluate(layers, p.samples, classes)
  const history = [{ epoch: 0, loss: initial.loss }]
  const stride = Math.ceil(p.epochs / 50)
  for (let epoch = 1; epoch <= p.epochs; epoch++) {
    for (const { x, y } of p.samples) {
      forward(layers, x)
      backward(layers, x, y, classes)
    }
    step(layers, p.rate, p.samples.length, epoch)
    if (epoch % stride === 0 || epoch === p.epochs)
      history.push({ epoch, loss: evaluate(layers, p.samples, classes).loss })
  }
  const metrics = {
    parameters: p.parameters,
    epochs: p.epochs,
    seed: p.seed,
    initialLoss: initial.loss,
    train: evaluate(layers, p.samples, classes),
    ...(p.tests.length ? { test: evaluate(layers, p.tests, classes) } : {}),
  }
  const model = {
    format,
    inputs,
    layers: layers.map(({ units, activation, weights }) => ({
      units,
      activation,
      weights: Array.from(weights),
    })),
  }
  return {
    model,
    metrics,
    history,
    predictions: p.predictions.map(({ x }) => ({ x, ...prediction(layers, x) })),
  }
}

// Validate the complete artifact and copy its weights once. The returned function
// owns its buffers and returns fresh results, with no parsing on the hot path.
export function compile(model) {
  const fail = () => {
    throw new BuddyError('E_ARTIFACT', 'Invalid ' + format + ' model')
  }
  const size = (n) => Number.isInteger(n) && n >= 1 && n <= caps.width
  if (
    model?.format !== format ||
    !size(model.inputs) ||
    !Array.isArray(model.layers) ||
    !model.layers.length ||
    model.layers.length > caps.hidden + 1
  )
    fail()
  const inputs = model.inputs
  let width = inputs,
    count = 0
  const layers = []
  for (let i = 0; i < model.layers.length; i++) {
    const { units, activation, weights } = model.layers[i] ?? {}
    const allowed = i === model.layers.length - 1 ? ['linear', 'softmax'] : activations
    if (!size(units) || !allowed.includes(activation) || (activation === 'softmax' && units < 2)) fail()
    const n = (width + 1) * units
    count += n
    if (count > caps.parameters) fail()
    validateVector(weights, n, 'Layer ' + (i + 1) + ' weights')
    layers.push(layer(width, units, activation, weights))
    width = units
  }
  return (x) => {
    validateVector(x, inputs, 'Input')
    return prediction(layers, x)
  }
}
export function predict(model, x) {
  return compile(model)(x)
}
