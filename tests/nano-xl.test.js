import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tokenNetwork, compileNano } from '../src/nano.js'
import { quantize } from '../src/chat/quantize.js'
import { instantiate } from '../src/chat/engine.js'
import { trainingInput, trainNetwork } from '../bin/train-network.js'
import xlWasm from '../src/chat/nano-xl-wasm.js'

const source = fs.readFileSync('examples/nano/model-a-nano-xl.buddy','utf8')
const config = tokenNetwork(source)

test('Nano XL supports the dedicated 30M-parameter shape with bounded GPU input', async () => {
  assert.equal(config.parameters, 30072448)
  assert.equal(config.context,2048)
  assert.equal(config.layers,8)
  assert.throws(()=>tokenNetwork(source.replace('transformer 8 8','transformer 8 9')))
  const small = source.replaceAll('3712','260')
  const data = {objective:'causal-text',train:['A brief text.'],valid:['Independent words.'],training:{batch:64,epochs:1}}
  assert(trainingInput(small,data).meta.parameters>16000000)
  await assert.rejects(()=>trainNetwork(small,data),/GPU trainer/)
})

test('XL WASM configures real dimensions and agrees with the established K/V layout', () => {
  const {api,params}=instantiate(xlWasm,config,config.vocabulary,4)
  assert.equal(params.length,30072448)
  assert(api.memory.buffer.byteLength>=params.byteLength)
  params[params.length-config.vocabulary+101]=4
  const ptr=api.step(0,1,1)
  assert(ptr>0)
  const logits=new Float32Array(api.memory.buffer,ptr,config.vocabulary)
  assert.equal(logits[101],4)
  assert.equal(api.step(config.context,1,1),0)
  const tiny=instantiate(xlWasm,{width:24,heads:3,layers:1,context:2048},260,4)
  for(let i=0;i<tiny.params.length;i++)tiny.params[i]=Math.sin(i*19)*.01
  tiny.params[tiny.params.length-260+101]=4
  for(let i=0;i<2047;i++)tiny.api.step(i,1,0)
  assert(tiny.api.step(2047,1,1)>0)
})

test('XL full transformer compiles 4-bit quantized weights without a second full float copy', () => {
  const small = source.replaceAll('3712','260')
  const cfg=tokenNetwork(small)
  const vocab=Array.from({length:256},(_,i)=>i.toString(16).padStart(2,'0'))
  const weights=new Float32Array(cfg.parameters)
  weights[weights.length-260+4+97]=4
  const model={format:'buddy.nano.q1',source:small,vocab,parameters:cfg.parameters,bits:4,weights:quantize(weights,4)}
  const result=compileNano(model,{engine:'wasm'})('Hi',{maxTokens:2})
  assert.equal(result.text,'aa')
  assert.equal(result.replyTokens,2)
})
