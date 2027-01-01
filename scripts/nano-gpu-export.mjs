import { readFileSync, writeFileSync } from 'node:fs'
import { quantize } from '../src/chat/quantize.js'
const [metadata, raw, metrics, output, mode] = process.argv.slice(2)
if (!metadata || !raw || !metrics || !output)
  throw Error('Usage: node scripts/nano-gpu-export.mjs meta.json weights.f32 metrics.json output.json [fresh]')
const meta = JSON.parse(readFileSync(metadata, 'utf8'))
const bytes = readFileSync(raw)
if (bytes.length !== meta.parameters * 4) throw Error('Wrong weight count')
const weights = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))
if (!weights.every(Number.isFinite)) throw Error('Nonfinite weights')
const result = JSON.parse(readFileSync(metrics, 'utf8'))
if (mode === 'fresh') {
  delete meta.initialCheckpoint
  delete meta.initialFloat32
}
const epoch = result.history.find(e => e.validation === result.best)?.epoch ?? 0
writeFileSync(output, JSON.stringify({ ...meta, metrics: result.history, epoch, weights: quantize(weights, meta.bits) }))
