import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { compile } from '../src/ml.js'
import { videoIntentFeatures, videoIntentInputCount, videoIntentLabels, predictVideoIntent } from '../src/video-intent.js'
import { videoIntentMetrics, videoIntentWeights } from '../src/video-intent-weights.js'

const challenge=JSON.parse(fs.readFileSync(new URL('../examples/videoedit/intent-challenge.json',import.meta.url),'utf8'))

test('trained editor model is a real native Buddy Lang dense artifact',()=>{
  assert.equal(videoIntentWeights.format,'buddy.dense.v1')
  assert.equal(videoIntentWeights.inputs,videoIntentInputCount)
  assert.equal(videoIntentWeights.layers.at(-1).units,videoIntentLabels.length)
  assert.equal(videoIntentWeights.layers.at(-1).activation,'softmax')
  assert.equal(typeof videoIntentMetrics.seed,'number')
  const native=compile(videoIntentWeights)
  const scores=native(videoIntentFeatures('Turn the ball purple.')).probabilities
  assert.ok(Math.abs(scores.reduce((a,b)=>a+b,0)-1)<1e-9)
  assert.equal(videoIntentLabels[scores.indexOf(Math.max(...scores))],'recolor')
})

test('held-out training accuracy is reproducible with embedded weights',()=>{
  const native=compile(videoIntentWeights)
  const correct=videoIntentMetrics.holdout.filter(row=>videoIntentLabels[native(videoIntentFeatures(row.prompt)).class]===row.expected).length
  assert.equal(correct/videoIntentMetrics.holdout.length,videoIntentMetrics.holdoutAccuracy)
  assert.ok(correct/videoIntentMetrics.holdout.length>=.95)
  assert.ok(videoIntentMetrics.trainExamples>=200)
})

test('independent paraphrases use the same runtime with safe abstention',()=>{
  const results=challenge.map(([expected,prompt])=>({expected,prompt,...predictVideoIntent(prompt)}))
  const correct=results.filter(row=>row.intent===row.expected)
  assert.ok(correct.length/results.length>=.95,JSON.stringify(results.filter(row=>row.intent!==row.expected)))
  assert.equal(results.filter(row=>row.expected==='unsupported'&&row.intent!=='unsupported').length,0)
  assert.equal(results.filter(row=>row.expected!=='unsupported'&&row.intent!=='unsupported'&&row.intent!==row.expected).length,0)
})

test('commands cover timeline edits, transforms and history without guessing',()=>{
  for(const [prompt,intent] of [
    ['make it blue from here onwards','recolor'],
    ['blur this 50%','blur'],
    ['pixelate the object','pixelate'],
    ['make it brighter','brighten'],
    ['darken the object','darken'],
    ['solo this object','isolate'],
    ['outline it red','outline'],
    ['bring the object closer to the camera','depth'],
    ['move it right by 10%','move'],
    ['make it smaller','scale'],
    ['rotate it 20 degrees','rotate'],
    ['undo','undo'],
    ['reset all changes','reset']
  ]) {
    const result=predictVideoIntent(prompt)
    assert.equal(result.intent,intent,prompt)
    assert.ok(result.confidence>=.57)
  }
})
test('unsupported, contradictory, negated and ambiguous edits do not execute',()=>{
  for(const prompt of ['', '🛰️', 'hello', 'Make it a better picture', 'Create a red box', 'Can you draw a red circle next to it?', 'Remove the object from the video', 'Remove its blue colour', 'Don’t move it', 'Make it blue then blur it', 'Make it red or blue','Make the subject invisible','a'.repeat(1001)]) {
    assert.equal(predictVideoIntent(prompt).intent,'unsupported',prompt)
  }
})
