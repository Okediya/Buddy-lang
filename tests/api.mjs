import { listen } from '../bin/inference.js'
import { train } from '../src/ml.js'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const { model } = train(readFileSync('examples/ml/xor.buddy', 'utf8'))
const server = await listen(model)
const url = 'http://127.0.0.1:' + server.address().port
const post = (path, data, headers = {}) =>
  fetch(url + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(data),
  })
try {
  assert.equal((await (await post('/predict', [1, 0])).json()).class, 1)
  assert.equal((await post('/predict', [1])).status, 400)
  assert.equal((await post('/predict', [1, 1], { origin: 'https://example.com' })).status, 403)
  const response = await post('/stream', [[0, 1], [1], [0, 0]])
  const rows = (await response.text())
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
  assert.deepEqual(
    rows.map((r) => r.class ?? r.error),
    [1, 'E_SHAPE', 0],
  )
  console.log('Verified loopback, input rejection, inference and streamed per-row errors')
} finally {
  server.close()
}
