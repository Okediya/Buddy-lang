import test from 'node:test'
import assert from 'node:assert/strict'
import {separated,selectRegion,subjectComponent,maskRegion} from '../src/video-track.js'

test('a point picks one foreground component, excluding empty space and holes',()=>{
  const map=new Uint8Array(320*320)
  for(let y=60;y<160;y++){
    map.fill(255,y*320+20,y*320+120)
    map.fill(255,y*320+200,y*320+280)
    if(y>90&&y<130)map.fill(0,y*320+55,y*320+85)
  }
  const full={x:0,y:0,width:1,height:1}
  assert.equal(subjectComponent(map,{x:.5,y:.4},full),null)
  const shape=subjectComponent(map,{x:.1,y:.25},full)
  assert.equal(shape.mw,100)
  const moved=maskRegion({width:100,height:100},full,shape)
  assert.equal(moved[5050],0)
  assert.equal(moved[2010],255)
  const crop=subjectComponent(map,{x:0,y:0},{...full,width:.5,x:.5},true)
  assert.equal(crop.x,.5+10/320)
})

test('only enclosed, contrasting subjects qualify for the fast path',()=>{
  const data=new Uint8Array(40000).fill(255),frame={data,width:100,height:100}
  for(let y=35;y<65;y++)for(let x=35;x<65;x++)data.fill(0,(100*y+x)*4,(100*y+x)*4+3)
  const box=selectRegion(frame,.5,.5)
  assert.equal(separated(frame,box),true)
  assert.equal(separated(frame,selectRegion(frame,.1,.1)),false)
  data.fill(0,0,33*400)
  assert.equal(separated(frame,box),false)
})
