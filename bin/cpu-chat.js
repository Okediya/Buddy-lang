import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { chatPlan, chatWithDecoder } from '../src/chat.js'
import { artifact, trainingRows } from '../src/chat/train.js'
import { BuddyError } from '../src/syntax.js'

function cpu(config, vocab, start, n, ...arrays) {
  const dir = mkdtempSync(join(tmpdir(), 'buddy-cpu-'))
  try {
    const source = fileURLToPath(new URL('../src/chat/host.c', import.meta.url))
    const binary = join(dir, 'chat')
    const build = spawnSync(
      'cc',
      ['-O3', '-std=c11', '-ffp-contract=off', source, '-o', binary, '-lm'],
      { cwd: dir, timeout: 60000 },
    )
    if (build.status !== 0)
      throw new BuddyError(
        'E_COMPILER',
        '--cpu requires a C11 compiler named cc. Omit --cpu for the bundled engine.',
      )
    const header = new Int32Array([config.width, config.heads, config.layers, vocab, start, n])
    const input = Buffer.concat(
      [header, ...arrays].map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength)),
    )
    const run = spawnSync(binary, [], {
      cwd: dir,
      input,
      stdio: ['pipe', 'pipe', 'inherit'],
      maxBuffer: 10 * 1024 * 1024,
    })
    if (run.status !== 0)
      throw new BuddyError(
        'E_ENGINE',
        'Native CPU computation failed. Check the data and learning rate.',
      )
    return run.stdout.buffer.slice(run.stdout.byteOffset, run.stdout.byteOffset + run.stdout.length)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
export function trainCPU(source) {
  const plan = chatPlan(source)
  const { config, inputs, outputs, rows } = plan
  const offset = 4 + inputs.length
  const result = cpu(
    config,
    offset + outputs.length,
    offset,
    rows.length,
    new Int32Array([config.seed, config.epochs]),
    new Float32Array([config.rate]),
    trainingRows(plan),
  )
  const loss = Array.from(new Float32Array(result, 0, config.epochs), (x) => Number(x.toFixed(6)))
  return artifact(plan, new Float32Array(result, config.epochs * 4), loss, 'buddy-c-cpu')
}
export function askCPU(model, message) {
  return chatWithDecoder(model, (data, config, vocab, context, offset) => (prompt) => {
    const tokens = new Int32Array([1, ...prompt, 2])
    const result = cpu(config, vocab, offset, -tokens.length, data, tokens)
    const confidence = new Float32Array(result, 0, 1)[0]
    const ids = Array.from(new Int32Array(result, 4))
    const complete = ids.at(-1) === 3
    if (complete) ids.pop()
    return { confidence, complete, reply: ids.map((i) => i - offset) }
  })(message)
}
