// Generate directed paths with real gaps in the input slots. The oracle
// follows arrows in a tiny world. It is never shipped to the web client.
import { writeFileSync as write } from 'node:fs'
import { train } from '../src/ml.js'

const trainRows = [],
  testRows = []
for (let n = 1; n < 3 ** 6; n++) {
  const x = [],
    edges = new Map()
  let length = 0
  for (let i = 0; i < 6; i++) {
    const step = Math.floor(n / 3 ** i) % 3
    x.push(Number(step === 1), Number(step === 2))
    if (step === 0) continue
    const [a, b] = step === 1 ? [length, length + 1] : [length + 1, length]
    if (!edges.has(a)) edges.set(a, [])
    edges.get(a).push(b)
    length++
  }
  function reaches(a, b) {
    return a === b || edges.get(a)?.some((c) => reaches(c, b))
  }
  const label = reaches(0, length) ? 1 : reaches(length, 0) ? 2 : 0
  const rows = length <= 3 ? trainRows : testRows
  rows.push(x.join(' ') + ' -> ' + label)
}
const source = [
  '// Six slots, two inputs each. 1 0 follows an arrow, 0 1 crosses it backwards, 0 0 is empty.',
  '// 0 means no conclusion, 1 means the first endpoint leads to the last, 2 means the reverse.',
  '// Train on one to three links. Test on all four to six link patterns.',
  'model "Model A relations" inputs 12 classes 3 seed 17',
  'dense 6 relu',
  'train epochs 500 rate 0.025',
  ...trainRows.map((row) => 'sample ' + row),
  ...testRows.map((row) => 'test ' + row),
  '',
].join('\n')
const { model, metrics } = train(source)
console.log(metrics)
if (metrics.train.accuracy !== 1 || metrics.test.accuracy !== 1)
  throw Error('Check the path classifier before publishing')
write('examples/ml/relations.buddy', source)
write('model-a/relations.json', JSON.stringify(model) + '\n')
