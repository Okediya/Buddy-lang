import { BuddyError } from '../syntax.js'
import { instantiate } from './engine.js'
import fit from './fit-wasm.js'
import { chatLimits, chatPlan } from './plan.js'

export function trainingRows(plan) {
  const offset = 4 + plan.inputs.length
  const stride = chatLimits.context + 2
  const rows = new Int32Array(stride * plan.rows.length)
  for (const [i, { q, a }] of plan.rows.entries()) {
    const prefix = q.length + 2
    rows.set(
      [prefix, prefix + a.length, 1, ...q.map((t) => 4 + t), 2, ...a.map((t) => offset + t)],
      i * stride,
    )
  }
  return rows
}
export function artifact(plan, params, loss, engine) {
  const { parameters, inputs, outputs, network, config } = plan
  if (parameters !== params.length || !params.every(Number.isFinite))
    throw new BuddyError('E_TRAIN', 'Invalid weights. Try a lower learning rate.')
  const view = new DataView(new ArrayBuffer(4 * parameters))
  for (let i = 0; i < parameters; i++) view.setFloat32(4 * i, params[i], true)
  const bytes = new Uint8Array(view.buffer)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return {
    format: config.bytepair === undefined ? 'buddy.chat.v1' : 'buddy.chat.bpe.v1',
    engine,
    config,
    network,
    parameters,
    inputs,
    outputs,
    examples: plan.rows.length,
    loss,
    weights: btoa(binary),
  }
}

// Synchronous CPU training. Run in a Worker if the page must stay interactive.
export function trainChat(source, { onEpoch } = {}) {
  const plan = chatPlan(source)
  const { config, rows, parameters } = plan
  const offset = 4 + plan.inputs.length
  let engine
  try {
    engine = instantiate(fit, config, offset + plan.outputs.length, offset)
  } catch (error) {
    if (error instanceof BuddyError) throw error
    throw new BuddyError(
      'E_WASM',
      'Enable WebAssembly SIMD for training, or use the native CPU command.',
    )
  }
  const { api, params } = engine
  if (params.length !== parameters)
    throw new BuddyError('E_SHAPE', 'Network and trainer disagree on parameter count')
  const data = trainingRows(plan)
  new Int32Array(api.memory.buffer, api.rows(), data.length).set(data)
  api.initialize(config.seed)
  const loss = []
  for (let i = 0; i < config.epochs; i++) {
    const rate = config.rate * Math.max(0.12, Math.min(1, 2 * (1 - i / config.epochs)))
    const value = api.epoch(rows.length, rate)
    if (!Number.isFinite(value) || value < 0)
      throw new BuddyError('E_TRAIN', 'Training failed. Try a lower learning rate.')
    loss.push(Number(value.toFixed(6)))
    onEpoch?.({ epoch: i + 1, epochs: config.epochs, loss: loss[i] })
  }
  return artifact(plan, params, loss, 'buddy-c-wasm')
}
