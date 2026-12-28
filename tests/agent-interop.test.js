import { createApp } from 'buddy-lang/app'
import { train, compile } from 'buddy-lang/ml'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const model = compile(train(readFileSync('examples/ml/xor.buddy', 'utf8')).model)
const app = createApp(
  `app "Test" description "Predict with a named, host-granted model."
state result: number = 0
button "Predict", run
on run
  call classify([0, 1]) -> result
end`,
  { capabilities: { classify: (features) => model(features).class } },
)
await app.dispatch('run')
assert.equal(app.state().result, 1)
