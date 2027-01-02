import fs from 'node:fs'
import { train, compile } from '../src/ml.js'
import { videoIntentFeatures, videoIntentLabels, videoIntentInputCount } from '../src/video-intent.js'

const corpus=JSON.parse(fs.readFileSync(new URL('../examples/videoedit/intent-corpus.json',import.meta.url),'utf8'))
const seed=104729
function rng(seed) { return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296} }
const random=rng(seed)
const rows=[],holdout=[]
const seen=new Set()
for(const [classId,label] of videoIntentLabels.entries()){
  const samples=[...corpus[label]]
  for(let i=samples.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[samples[i],samples[j]]=[samples[j],samples[i]]}
  for(const [i,prompt] of samples.entries()){
    const key=prompt.toLowerCase()
    if(seen.has(key))throw Error('Duplicate example: '+prompt)
    seen.add(key)
    const row={prompt,label,x:videoIntentFeatures(prompt),y:[classId]}
    ;(i<Math.ceil(samples.length*.8)?rows:holdout).push(row)
  }
}
const parameters=(videoIntentInputCount+1)*videoIntentLabels.length
const epochs=Math.min(130,Math.floor(24000000/(parameters*(rows.length+1))))
const program='model "Buddy Video Intent v1" inputs '+videoIntentInputCount+' classes '+videoIntentLabels.length+' seed '+seed+'\ntrain epochs '+epochs+' rate 0.045\n'
const fitted=train(program,{samples:rows,tests:holdout})
const compact={...fitted.model,layers:fitted.model.layers.map(layer=>({...layer,weights:layer.weights.map(v=>Number(v.toFixed(5))) }))}
const infer=compile(compact)
const metrics={...fitted.metrics,seed,trainExamples:rows.length,holdoutExamples:holdout.length,modelProgram:program,holdoutAccuracy:holdout.filter(row=>infer(row.x).class===row.y[0]).length/holdout.length,holdout:holdout.map(row=>{const out=infer(row.x);return {prompt:row.prompt,expected:row.label,predicted:videoIntentLabels[out.class],confidence:Number(Math.max(...out.probabilities).toFixed(5))}})}
fs.writeFileSync(new URL('../src/video-intent-weights.js',import.meta.url),'export const videoIntentWeights = '+JSON.stringify(compact)+'\nexport const videoIntentMetrics = '+JSON.stringify(metrics)+'\n')
console.log(JSON.stringify({parameters,epochs, trainExamples:rows.length,holdoutExamples:holdout.length,trainAccuracy:fitted.metrics.train.accuracy,holdoutAccuracy:metrics.holdoutAccuracy,errors:metrics.holdout.filter(row=>row.expected!==row.predicted)},null,2))
