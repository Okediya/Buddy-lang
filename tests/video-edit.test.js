import test from 'node:test'
import assert from 'node:assert/strict'
import {check,emit,parseProgram,schema} from '../src/agent.js'
import {compileVideoEdit,interpretVideoEdit,videoEditLine} from '../src/video-edit.js'
import {selectRegion,makeTemplate,trackRegion,maskRegion,paintPixels} from '../src/video-track.js'

const source='videoedit "Demo" duration 6\nobject "object-1" name "Ball"\nkey "object-1" at 0 box 0.1 0.1 0.2 0.2 depth 0.5 confidence 1\nkey "object-1" at 6 box 0.6 0.5 0.2 0.2 depth 0.7 confidence 0.9\neffect "object-1" from 1 to 4 recolor amount 0.9 color "#2866dd"\n'
test('videoedit round trips through Buddy Lang agent API',()=>{
  assert.equal(check(source).ok,true)
  assert.equal(emit(parseProgram(source)),source)
  assert.equal(schema('videoedit').maxItems,600)
  const run=compileVideoEdit(source)
  assert.equal(run.sample('object-1',0).effects.length,0)
  assert.equal(run.sample('object-1',3).x,.35)
  assert.equal(run.sample('object-1',3).depth,.6)
  assert.equal(run.sample('object-1',3).effects.length,1)
  assert.equal(run.sample('object-1',5).effects.length,0)
  assert.equal(run.sample('object-1',7),null)
})
test('reject malformed, unsafe and unsupported operations',()=>{
  for(const s of [source.replace('depth 0.5','depth 9'),source.replace('from 1 to 4','from 4 to 1'),source.replace('0.6 0.5 0.2 0.2','0.9 0.9 0.2 0.2'),source.replace('key "object-1" at 6','key "missing" at 6'),source+'eval "alert(1)"'])assert.equal(check(s).ok,false,s)
  assert.throws(()=>interpretVideoEdit('remove the object',{label:'object-1',duration:6}))
  assert.throws(()=>interpretVideoEdit('blur from 0 to 20',{label:'object-1',duration:6}))
  const e=interpretVideoEdit('make it blue from 1 to 4 seconds',{label:'object-1',duration:6})
  assert.equal(e.effect,'recolor')
  assert.equal(e.start,1)
  assert.equal(e.end,4)
  assert.equal(check(source+videoEditLine(e)).ok,true)
})
function frame(cx,cy,w=180,h=120) {
  const data=new Uint8ClampedArray(w*h*4)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=(x+y*w)*4,inside=(x-cx)**2+(y-cy)**2<=15**2
    data.set(inside?[231,93,36,255]:[50+(x%7),70+(y%9),100,255],i)
  }
  return {width:w,height:h,data}
}
test('click-to-mask tracking follows a moving object and confines edits',()=>{
  const a=frame(40,55),b=frame(52,59),sel=selectRegion(a,40/a.width,55/a.height)
  assert.equal(sel.mode,'color')
  assert.ok(!sel.uncertain)
  const t=trackRegion(b,makeTemplate(a,sel),sel,{search:.25})
  assert.ok(Math.abs((t.x+t.width/2)*b.width-52)<3,JSON.stringify(t))
  assert.ok(Math.abs((t.y+t.height/2)*b.height-59)<3,JSON.stringify(t))
  assert.ok(t.confidence>.7)
  const before=b.data.slice(),mask=maskRegion(b,t,sel)
  paintPixels(b,mask,{effect:'recolor',amount:1,color:'#1655ee'})
  assert.ok(b.data[(52+59*b.width)*4+2]>b.data[(52+59*b.width)*4])
  assert.deepEqual(b.data.slice(0,4),before.slice(0,4))
})

test('relative depth is sampled inside the object instead of the surrounding image',async()=>{
  const {sampleRelativeDepth}=await import('../src/video-edit.js')
  const a=new Uint8Array(100).fill(10)
  for(let y=3;y<7;y++)for(let x=3;x<7;x++)a[y*10+x]=200
  assert.ok(sampleRelativeDepth(a,10,10,{x:.3,y:.3,width:.4,height:.4})>.7)
  assert.throws(()=>sampleRelativeDepth(a,9,10,{x:0,y:0,width:1,height:1}))
})
test('recorded WebM receives a finite duration without re-encoding',async()=>{
  const {finalizeWebm}=await import('../src/video-edit.js')
  const bytes=Uint8Array.from([0x1a,0x45,0xdf,0xa3,0x80,0x18,0x53,0x80,0x67,0x01,255,255,255,255,255,255,255,0x15,0x49,0xa9,0x66,0x87,0x2a,0xd7,0xb1,0x83,0x0f,0x42,0x40,0x1f,0x43,0xb6,0x75,0xff,0x00,0x00,0x00,0x00,0x00,0x00,0x00])
  const input=new Blob([bytes],{type:'video/webm'})
  const fixed=await finalizeWebm(input,6)
  assert.equal(fixed.size,input.size+11)
  const arr=new Uint8Array(await fixed.arrayBuffer())
  const i=arr.findIndex((x,j)=>x===0x44&&arr[j+1]===0x89)
  assert.equal(new DataView(arr.buffer).getFloat64(i+3,false),6000)
  assert.equal((await finalizeWebm(fixed,6)).size,fixed.size)
})

test('a selected time controls the present and future, leaving the past untouched',()=>{
  const base='videoedit "Lifetime" duration 6\nobject "object-1" name "Ball"\nkey "object-1" at 0 box 0.1 0.1 0.2 0.2 depth 0.5 confidence 1\nkey "object-1" at 6 box 0.6 0.5 0.2 0.2 depth 0.7 confidence 1\n'
  const e=interpretVideoEdit('Make it blue',{label:'object-1',duration:6,start:2.5,intent:'recolor'})
  assert.equal(e.start,2.5);assert.equal(e.end,6)
  const moved=interpretVideoEdit('Move it right 15%',{label:'object-1',duration:6,start:3,intent:'move'})
  assert.equal(moved.dx,.15)
  const red=interpretVideoEdit('turn it red',{label:'object-1',duration:6,start:4,intent:'recolor'})
  const text=base+[e,moved,red].map(videoEditLine).join('')
  assert.equal(check(text).ok,true);assert.equal(emit(parseProgram(text)),text)
  const model=compileVideoEdit(text)
  assert.equal(model.sample('object-1',2.4).effects.length,0)
  assert.equal(model.sample('object-1',2.5).effects[0].color,'#2766d7')
  assert.equal(model.sample('object-1',3.5).effects.find(e=>e.kind==='transform').dx,.15)
  assert.equal(model.sample('object-1',4.5).effects.find(e=>e.effect==='recolor').color,'#c82f3d')
  assert.equal(model.sample('object-1',4.5).effects.filter(e=>e.effect==='recolor').length,1)
  assert.equal(interpretVideoEdit('undo',{label:'object-1',duration:6,start:6,intent:'undo'}).action,'undo')
  assert.throws(()=>interpretVideoEdit('move it',{label:'object-1',duration:6,intent:'move'}))
})
