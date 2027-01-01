import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir, endianness } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BuddyError } from '../src/syntax.js'
import { networkDataset, networkTextDataset } from '../src/nano.js'
import { dialogueRanges, dialogueBits } from '../src/dialogues.js'
import { quantize, unpack } from '../src/chat/quantize.js'

export function trainingInput(source, data, { initialModel, initialWeights } = {}) {
  if (endianness() !== 'LE')
    throw new BuddyError('E_ENGINE', 'Token training requires a little-endian CPU')
  if (
    initialModel &&
    (initialModel.format !== 'buddy.nano.q1' ||
      initialModel.source !== source ||
      !Array.isArray(initialModel.vocab))
  )
    throw new BuddyError('E_MODEL', 'Initial checkpoint must match the network source')
  const causal = data.objective === 'causal-text'
  const prepare = causal ? networkTextDataset : networkDataset
  const { config, vocab, train, valid } = prepare(source, data, { fixedVocabulary: initialModel?.vocab })
  const { width, heads, layers, vocabulary, context, parameters } = config
  const { batch = 384, epochs = 12, rate = 0.00065, seed = 119, bits = 6 } = data.training ?? {}
  const options = { batch, epochs, rate, seed }
  for (const [key, [low, high]] of Object.entries(dialogueRanges)) {
    const value = options[key]
    if (
      !(key === 'rate' ? Number.isFinite(value) : Number.isInteger(value)) ||
      value < low ||
      value > high
    )
      throw new BuddyError('E_ARGUMENT', 'Invalid training setting ' + key)
  }
  if ([...train, ...valid].some((row) => row.length - 1 > batch))
    throw new BuddyError('E_ARGUMENT', 'Use a batch at least as large as the longest encoded row')
  if (!dialogueBits.includes(bits)) throw new BuddyError('E_ARGUMENT', 'Use 4, 6 or 8 quantization bits')
  const h = new Int32Array([
    width,
    heads,
    layers,
    vocabulary,
    context,
    parameters,
    batch,
    train.length,
    valid.length,
    epochs,
    0,
    seed,
  ])
  new Float32Array(h.buffer)[10] = rate
  const header = Buffer.from(h.buffer)
  if (
    initialWeights &&
    (!initialModel ||
      !(initialWeights instanceof Float32Array) ||
      initialWeights.length !== parameters ||
      !initialWeights.every(Number.isFinite))
  )
    throw new BuddyError('E_MODEL', 'Initial float32 weights must match the checkpoint')
  const initial = initialModel
    ? (initialWeights ??
      unpack(initialModel, parameters, () => {
        throw new BuddyError('E_MODEL', 'Invalid initial checkpoint')
      }))
    : null
  if (initialModel && initialModel.parameters !== parameters)
    throw new BuddyError('E_MODEL', 'Initial checkpoint must match the parameter count')
  const bytes = Buffer.concat([
    header,
    ...[train, valid].map((rows) => {
      const body = new Int32Array(rows.reduce((n, row) => n + row.length + 1, 0))
      let i = 0
      for (const row of rows) {
        body[i++] = row.length - 1
        body.set(row, i)
        i += row.length
      }
      return Buffer.from(body.buffer)
    }),
    ...(initial ? [Buffer.from(initial.buffer, initial.byteOffset, initial.byteLength)] : []),
  ])
  const meta = {
    format: 'buddy.nano.q1',
    source,
    vocab,
    parameters,
    batch,
    epochs,
    rate,
    seed,
    bits,
    train: train.length,
    valid: valid.length,
    tokens: train.reduce((n, row) => n + row.length - 1, 0),
    hash: createHash('sha256').update(bytes).digest('hex'),
    ...(causal ? { objective: 'causal-text' } : {}),
    ...(initialModel
      ? {
          initialCheckpoint: createHash('sha256').update(initialModel.weights).digest('hex'),
          ...(initialWeights ? { initialFloat32: true } : {}),
        }
      : {}),
  }
  return { meta, bytes }
}

// A frame contains five metrics followed by all the float32 weights.
// Keep just the lowest-validation checkpoint, independent of generation tests.
export function checkpointReader(meta, { onBest } = {}) {
  const length = (5 + meta.parameters) * 4
  const frame = Buffer.alloc(length)
  const metrics = []
  let filled = 0,
    best,
    epoch
  function push(chunk) {
    let start = 0
    while (start < chunk.length) {
      const n = Math.min(chunk.length - start, length - filled)
      chunk.copy(frame, filled, start, start + n)
      start += n
      filled += n
      if (filled !== length) continue
      const f = new Float32Array(frame.buffer, frame.byteOffset, 5 + meta.parameters)
      if (!f.every(Number.isFinite) || metrics.length >= meta.epochs)
        throw new BuddyError('E_TRAIN', 'Invalid checkpoint')
      const [initial, training, validation, step, supervised] = f
      metrics.push({ initial, training, validation, step, supervised })
      if (!best || validation < metrics[epoch - 1].validation) {
        best = f.slice(5)
        epoch = metrics.length
      }
      filled = 0
    }
  }
  function finish() {
    if (filled || metrics.length !== meta.epochs)
      throw new BuddyError('E_TRAIN', 'Missing training checkpoint')
    onBest?.(best, epoch)
    return { ...meta, metrics, epoch, weights: quantize(best, meta.bits) }
  }
  return { push, finish }
}

// The math backend is selected locally, never by the model or corpus.
// The optional SciPy wheel supplies LP64 OpenBLAS on Linux.
export function blasFlags() {
  if (process.env.BUDDY_BLAS === 'scipy') {
    const cmd =
      'import importlib.util,pathlib; print(next((pathlib.Path(importlib.util.find_spec("scipy").origin).parent.parent/"scipy.libs").glob("*openblas*.so")))'
    const lib = spawnSync(process.env.BUDDY_PYTHON || 'python3', ['-I', '-c', cmd], {
      encoding: 'utf8',
      timeout: 15000,
    })
    if (lib.status !== 0) throw new BuddyError('E_ENGINE', 'Could not locate the SciPy OpenBLAS library')
    const path = lib.stdout.trim()
    return ['-DSCIPY_BLAS', path, '-Wl,-rpath,' + dirname(path)]
  }
  return process.platform === 'darwin' ? ['-framework', 'Accelerate'] : ['-lblas']
}

export async function trainNetwork(source, data, { initialModel, initialWeights, onBest } = {}) {
  const { meta, bytes } = trainingInput(source, data, { initialModel, initialWeights })
  if (meta.parameters > 16000000) throw new BuddyError('E_ENGINE', 'Nano XL training requires the PyTorch GPU trainer')
  const dir = mkdtempSync(join(tmpdir(), 'buddy-network-'))
  try {
    const c = fileURLToPath(new URL('../src/chat/batch.c', import.meta.url))
    const binary = join(dir, 'fit')
    const build = spawnSync(
      'cc',
      ['-std=c11', '-O3', '-march=native', '-ffast-math', c, '-o', binary, ...blasFlags(), '-lm'],
      { timeout: 60000 },
    )
    if (build.status !== 0)
      throw new BuddyError('E_COMPILER', 'Use a C11 compiler and a BLAS library providing cblas_sgemm')
    const reader = checkpointReader(meta, { onBest })
    const child = spawn(binary, initialModel ? ['--initialize'] : [], {
      stdio: ['pipe', 'pipe', 'inherit'],
    })
    const done = once(child, 'close')
    child.stdin.on('error', () => {})
    child.stdin.end(bytes)
    try {
      for await (const chunk of child.stdout) reader.push(chunk)
      const [code] = await done
      if (code !== 0) throw new BuddyError('E_TRAIN', 'Network training did not finish')
      return reader.finish()
    } finally {
      if (child.exitCode === null) child.kill()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
