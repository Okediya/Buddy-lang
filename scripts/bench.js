import { readFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { performance } from 'node:perf_hooks'
import { check } from '../src/agent.js'
import { train, compile } from '../src/ml.js'

const source = readFileSync('examples/ml/iris.buddy', 'utf8')
const { model, metrics } = train(source)
const predict = compile(model)
const results = {}
function measure(name, count, call) {
  const times = []
  let last
  for (let round = 0; round < 8; round++) {
    const start = performance.now()
    for (let n = 0; n < count; n++) last = call()
    const elapsed = performance.now() - start
    if (round) times.push(elapsed / count)
  }
  if (last === undefined) throw Error('Benchmark returned no result')
  const medianMs = times.sort((a, b) => a - b)[3]
  results[name] = { medianMs, perSecond: Math.round(1000 / medianMs) }
}
measure('check', 200, () => check(source))
measure('train', 1, () => train(source))
measure('inference', 25000, () => predict([5.2, 3.4, 1.6, 0.3]))
console.log(
  JSON.stringify(
    { node: process.version, cpu: cpus()[0].model, dataset: 'iris', metrics, results },
    null,
    2,
  ),
)
