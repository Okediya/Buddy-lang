import {compileVideoEdit,videoEditLine,interpretVideoEdit,sampleRelativeDepth,finalizeWebm} from '../src/video-edit.js'
import {separated,subjectComponent,selectRegion,makeTemplate,trackRegion,maskRegion,paintPixels} from '../src/video-track.js'
import {predictVideoIntent} from '../src/video-intent.js'

const $=id=>document.getElementById(id),video=$('video'),tracker=$('trackerVideo'),canvas=$('surface'),ctx=canvas.getContext('2d',{willReadFrequently:true}),stage=$('stage')
const work=document.createElement('canvas'),wc=work.getContext('2d',{willReadFrequently:true}),capture=document.createElement('canvas'),cc=capture.getContext('2d',{willReadFrequently:true})
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),round=v=>Math.round(v*1000000)/1000000
const palette=['#7565e5','#36a4b9','#e79a54','#d4678a','#6aa77c']
let url='',title='Untitled video',duration=0,objects=[],active=null,nextId=1,program=null,raf=0,tracking=false,exporting=false,canceled=false,drag=null,loaded=false,anchorTime=0,toastTimer=0,depthWorker=null,depthReject=null,audioContext=null,audioSource=null,audioOutput=null,audioDestination=null
const current=()=>objects.find(o=>o.id===active)
const fmt=t=>{t=Math.max(0,t||0);return String(Math.floor(t/60)).padStart(2,'0')+':'+(t%60).toFixed(1).padStart(4,'0')}
const status=text=>{$('toast').textContent=text;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,3400)}
const msg=(text,who='buddy',error=false)=>{const div=document.createElement('div');div.className='message '+who+(error?' error':'');div.textContent=text;$('messages').append(div);$('messages').scrollTop=$('messages').scrollHeight}
const clearMessages=()=>{$('messages').querySelectorAll('.message').forEach(n=>n.remove())}
function download(blob,name){const href=URL.createObjectURL(blob),a=document.createElement('a');a.href=href;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(href),60000)}
function makeNodes(){return [{kind:'videoedit',label:title,duration:round(duration)},...objects.flatMap(o=>[{kind:'object',label:o.id,name:o.name},...o.keys.map(k=>({kind:'key',label:o.id,...k})),...o.effects])]}
function sourceText(){return loaded?makeNodes().map(videoEditLine).join(''):''}
function rebuild(){program=loaded?compileVideoEdit(sourceText()):null;refreshUI();render()}
function stateAt(o,t){return program?.sample(o.id,t)}
function keyFrom(b,time){const x=round(clamp(b.x,0,.995)),y=round(clamp(b.y,0,.995));return{time:round(time),x,y,width:round(clamp(b.width,.005,1-x)),height:round(clamp(b.height,.005,1-y)),depth:round(b.depth??.5),confidence:round(b.confidence??1)}}
function fitCanvas(){if(!loaded)return;const w=stage.clientWidth,h=stage.clientHeight,ratio=Math.min(w/canvas.width,h/canvas.height);canvas.style.width=Math.floor(canvas.width*ratio)+'px';canvas.style.height=Math.floor(canvas.height*ratio)+'px'}
new ResizeObserver(fitCanvas).observe(stage)
function resize(){const f=Math.min(1,960/Math.max(video.videoWidth,video.videoHeight));canvas.width=Math.max(2,Math.round(video.videoWidth*f));canvas.height=Math.max(2,Math.round(video.videoHeight*f));work.width=canvas.width;work.height=canvas.height;fitCanvas()}
function rawFrame(v=video,max=320){const f=Math.min(1,max/Math.max(v.videoWidth,v.videoHeight));capture.width=Math.max(2,Math.round(v.videoWidth*f));capture.height=Math.max(2,Math.round(v.videoHeight*f));cc.drawImage(v,0,0,capture.width,capture.height);return cc.getImageData(0,0,capture.width,capture.height)}
function selectedMask(o,b,frame){frame??=rawFrame(video);return{frame,mask:maskRegion(frame,b,o.appearance)}}
function makeMaskCanvas(frame,mask,invert=false){
  const c=document.createElement('canvas');c.width=frame.width;c.height=frame.height;const x=c.getContext('2d'),d=x.createImageData(c.width,c.height)
  for(let i=0;i<mask.length;i++){d.data[i*4]=255;d.data[i*4+1]=255;d.data[i*4+2]=255;d.data[i*4+3]=invert?255-mask[i]:mask[i]}
  x.putImageData(d,0,0);return c
}
function transformed(b){let dx=0,dy=0,scale=1,rotation=0;for(const e of b.effects.filter(e=>e.kind==='transform')){if(e.effect==='move'){dx=e.dx;dy=e.dy}else if(e.effect==='scale')scale=e.scale;else if(e.effect==='rotate')rotation=e.rotation}const depth=b.effects.find(e=>e.effect==='depth');if(depth){const delta=depth.amount-b.depth;scale*=Math.pow(1.65,delta);dy-=delta*.035}return{dx,dy,scale,rotation,active:dx!==0||dy!==0||scale!==1||rotation!==0}}
function makeSnapshot(frame,b,appearance,time){
  const mask=maskRegion(frame,b,appearance),x=Math.max(0,Math.floor(b.x*frame.width)),y=Math.max(0,Math.floor(b.y*frame.height)),w=Math.max(1,Math.min(frame.width-x,Math.ceil(b.width*frame.width))),h=Math.max(1,Math.min(frame.height-y,Math.ceil(b.height*frame.height))),data=new Uint8ClampedArray(w*h*4)
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){const a=(x+i+(y+j)*frame.width)*4,z=(i+j*w)*4;data[z]=frame.data[a];data[z+1]=frame.data[a+1];data[z+2]=frame.data[a+2];data[z+3]=mask[a/4]}
  return{time:round(time),width:w,height:h,data,boxWidth:b.width,boxHeight:b.height,confidence:b.confidence??1}
}
function medianPlate(frames){
  if(!frames.length)return null
  const {width:w,height:h}=frames[0].frame,d=new Uint8ClampedArray(w*h*4)
  for(let i=0;i<w*h;i++){
    const eligible=frames.filter(f=>f.mask[i]<25)
    if(!eligible.length)continue
    for(let c=0;c<3;c++){const v=eligible.map(f=>f.frame.data[i*4+c]).sort((a,b)=>a-b);d[i*4+c]=v[Math.floor(v.length/2)]}
    d[i*4+3]=255
  }
  return{width:w,height:h,data:d}
}
function makeThumb(o,s,b,maxW,maxH){
  const c=document.createElement('canvas');c.width=208;c.height=170;const x=c.getContext('2d')
  if(!b||b.confidence<.4||s.confidence<.4||s.width<2||s.height<2)return c
  const f={width:s.width,height:s.height,data:new Uint8ClampedArray(s.data)},mask=Uint8Array.from({length:s.width*s.height},(_,i)=>s.data[i*4+3])
  for(const e of b.effects)if(e.kind==='effect'&&e.effect!=='depth'&&e.effect!=='isolate')paintPixels(f,mask,e)
  // Project the visible surface as depth-tested point splats.
  const cut=document.createElement('canvas');cut.width=f.width;cut.height=f.height
  const cx=cut.getContext('2d'),pixels=cx.createImageData(f.width,f.height),z=new Float32Array(mask.length).fill(-Infinity)
  for(let i=0;i<mask.length;i++){
    if(!mask[i])continue
    const d=s.relief?.[i]||0,u=i%s.width,v=Math.floor(i/s.width)
    const px=Math.round((u-s.width/2)*.92+s.width*(.5+d*.13)),py=Math.round(v-u*.04*s.height/s.width+.02*s.height)
    for(let x=px;x<=px+1;x++){
      const j=py*s.width+x
      if(x<0||x>=s.width||!(z[j]<d))continue
      z[j]=d
      for(let k=0;k<4;k++)pixels.data[4*j+k]=f.data[4*i+k]
    }
  }
  cx.putImageData(pixels,0,0)
  const tr=transformed(b),depth=b.effects.filter(e=>e.effect==='depth').at(-1)?.amount??b.depth,ratio=Math.min(104/Math.max(1,s.width)*s.boxWidth/maxW,85/Math.max(1,s.height)*s.boxHeight/maxH),w=s.width*ratio,h=s.height*ratio
  x.save();x.translate(104+tr.dx*27,85+tr.dy*21);x.rotate(tr.rotation*Math.PI/180);x.scale(tr.scale*(.85+.15*depth),tr.scale*(.85+.15*depth));x.shadowColor='#0002';x.shadowBlur=6;x.drawImage(cut,-w/2,-h/2,w,h);x.restore();return c
}
function anchor(t,seekVideo=true){anchorTime=round(clamp(t,0,duration));if(seekVideo&&loaded){video.pause();video.currentTime=clamp(anchorTime,0,Math.max(0,duration-.005))}refreshSelection();refreshActiveCards();render()}
function refreshSelection(){
  const o=current(),box=$('selected');box.replaceChildren()
  const marker=document.createElement('div');marker.className='selection-marker';marker.style.background=o?o.color:'#ececef';box.append(marker)
  const text=document.createElement('div'),b=document.createElement('b'),small=document.createElement('small');b.textContent=o?o.name+' · '+fmt(anchorTime):'No object selected';small.textContent=o?'Edits apply from this moment forward.':'Click an object inside your video.';text.append(b,small);box.append(text);$('prompt').placeholder=o?'Edit from '+fmt(anchorTime)+'…':'Tell Buddy what should change…'
}
function refreshActiveCards(){
  const cards=[...document.querySelectorAll('.time-slice')];let closest=null,d=Infinity
  for(const c of cards){const t=Number(c.dataset.time),delta=Math.abs(t-anchorTime);if(delta<d){d=delta;closest=c}c.classList.toggle('future',t>=anchorTime-.001);c.classList.remove('active')}
  closest?.classList.add('active')
}
function refreshLifetime(){
  const o=current(),grid=$('lifetimeGrid');$('lifetime').hidden=!o||!o.snapshots?.length;const offset=grid.scrollLeft;grid.replaceChildren()
  if(!o||!o.snapshots?.length)return
  const sorted=o.snapshots.slice().sort((a,b)=>a.time-b.time),maxW=Math.max(...sorted.map(s=>s.boxWidth)),maxH=Math.max(...sorted.map(s=>s.boxHeight))
  $('lifeTitle').textContent=o.name+' through time';$('lifeCount').textContent=sorted.length+' sampled moments';$('lifeDescription').textContent=(o.depthEstimated?'Neural relative depth · ':'Relative depth · ')+'Swipe sideways or tap a moment to edit from there.'
  const fragment=document.createDocumentFragment()
  for(const s of sorted){
    const b=stateAt(o,s.time),card=document.createElement('button');card.className='time-slice';card.dataset.time=s.time;card.setAttribute('aria-label','Select '+o.name+' at '+s.time.toFixed(2)+' seconds');card.onclick=()=>{if(!slid&&!exporting&&anchorTime!==s.time){anchor(s.time);card.scrollIntoView({inline:'center',block:'nearest',behavior:'smooth'})}}
    const content=document.createElement('div');content.className='slice-content';content.append(makeThumb(o,s,b,maxW,maxH))
    if(!b||b.confidence<.4){card.classList.add('uncertain');const span=document.createElement('span');span.className='uncertain-text';span.textContent='Uncertain';content.append(span)}
    if(b?.effects?.length)card.classList.add('edited')
    const meta=document.createElement('div');meta.className='slice-meta';const time=document.createElement('strong');time.textContent=s.time.toFixed(2)+'s';const depth=document.createElement('span');depth.textContent='z '+(b?.effects?.find(e=>e.effect==='depth')?.amount??b?.depth??.5).toFixed(2);meta.append(time,depth);card.append(content,meta);fragment.append(card)
  }
  grid.append(fragment);grid.scrollLeft=offset;refreshActiveCards();positionRibbon()
}
function refreshUI(){
  $('title').textContent=loaded?title:'Edit anything in time.'
  $('summary').textContent=loaded?'Click an object to see its lifetime.':'Import a video, then click the object you want to change.'
  for(const id of ['play','scrub','mute','export','upload'])$(id).disabled=(id!=='upload'&&!loaded)||(tracking&&['upload','export'].includes(id))||exporting
  $('duration').textContent=fmt(duration);$('scrub').max=duration||1
  $('selectionHint').hidden=!loaded||tracking||exporting;$('selectionHint').textContent=current()?'Click another object, or drag to select a region':'Click or drag around an object'
  refreshSelection();refreshLifetime()
  $('effects').replaceChildren()
  const o=current();if(o)for(let i=0;i<o.effects.length;i++){const e=o.effects[i],chip=document.createElement('button');chip.className='effect';chip.textContent=e.effect+' '+e.start.toFixed(1)+'–'+e.end.toFixed(1)+'s ×';chip.title='Undo this edit';chip.onclick=()=>{o.effects.splice(i,1);rebuild()};$('effects').append(chip)}
}
function composite(b,o,e,frame,mask){
  const low=makeMaskCanvas(frame,mask,e.effect==='isolate'),lc=low.getContext('2d')
  wc.clearRect(0,0,work.width,work.height);wc.save();wc.globalCompositeOperation='source-over';wc.filter='none';const W=work.width,H=work.height
  if(e.effect==='recolor'){wc.drawImage(canvas,0,0,W,H);wc.globalCompositeOperation='color';wc.fillStyle=e.color;wc.fillRect(0,0,W,H);wc.globalCompositeOperation='source-over'}
  else if(e.effect==='blur'){wc.filter='blur('+Math.round(3+e.amount*16)+'px)';wc.drawImage(canvas,-12,-12,W+24,H+24);wc.filter='none'}
  else if(e.effect==='pixelate'){const tiny=document.createElement('canvas');tiny.width=Math.max(10,Math.round(W/(5+e.amount*24)));tiny.height=Math.max(10,Math.round(H/(5+e.amount*24)));tiny.getContext('2d').drawImage(canvas,0,0,tiny.width,tiny.height);wc.imageSmoothingEnabled=false;wc.drawImage(tiny,0,0,W,H);wc.imageSmoothingEnabled=true}
  else if(e.effect==='brighten'||e.effect==='darken'){wc.filter='brightness('+(e.effect==='brighten'?1+e.amount*.8:Math.max(.2,1-e.amount*.7))+')';wc.drawImage(canvas,0,0,W,H);wc.filter='none'}
  else if(e.effect==='isolate'){wc.fillStyle='#101016';wc.fillRect(0,0,W,H)}
  else if(e.effect==='outline'){wc.fillStyle=e.color;wc.fillRect(0,0,W,H);const narrow=lc.getImageData(0,0,low.width,low.height);for(let y=1;y<low.height-1;y++)for(let x=1;x<low.width-1;x++){const i=y*low.width+x;const n=Math.min(mask[i-1],mask[i+1],mask[i-low.width],mask[i+low.width]);narrow.data[i*4+3]=Math.max(0,mask[i]-n)}lc.putImageData(narrow,0,0)}
  else{wc.restore();return}
  wc.globalCompositeOperation='destination-in';wc.drawImage(low,0,0,W,H);wc.restore();ctx.save();ctx.globalAlpha=e.effect==='brighten'||e.effect==='darken'?1:e.amount;ctx.drawImage(work,0,0);ctx.restore()
}
function applyTransform(o,b,frame,mask){
  const tr=transformed(b);if(!tr.active)return
  const W=canvas.width,H=canvas.height,low=makeMaskCanvas(frame,mask)
  const layer=document.createElement('canvas');layer.width=W;layer.height=H;const l=layer.getContext('2d');l.drawImage(canvas,0,0);l.globalCompositeOperation='destination-in';l.drawImage(low,0,0,W,H)
  const plate=document.createElement('canvas');plate.width=frame.width;plate.height=frame.height;const pc=plate.getContext('2d'),pd=pc.createImageData(plate.width,plate.height)
  let sum=[0,0,0],n=0
  const x0=Math.floor(b.x*plate.width),y0=Math.floor(b.y*plate.height),x1=Math.ceil((b.x+b.width)*plate.width),y1=Math.ceil((b.y+b.height)*plate.height)
  for(let y=Math.max(0,y0-8);y<Math.min(plate.height,y1+8);y++)for(let x=Math.max(0,x0-8);x<Math.min(plate.width,x1+8);x++){const i=y*plate.width+x;if(mask[i]<20){for(let c=0;c<3;c++)sum[c]+=frame.data[4*i+c];n++}}
  const fallback=sum.map(v=>n?v/n:128)
  for(let i=0;i<mask.length;i++){if(!mask[i])continue;const usable=o.plate?.width===frame.width&&o.plate?.height===frame.height&&o.plate.data[i*4+3];for(let c=0;c<3;c++)pd.data[i*4+c]=usable?o.plate.data[i*4+c]:fallback[c];pd.data[i*4+3]=mask[i]}
  pc.putImageData(pd,0,0);ctx.drawImage(plate,0,0,W,H)
  ctx.save();ctx.translate((b.x+b.width/2+tr.dx)*W,(b.y+b.height/2+tr.dy)*H);ctx.rotate(tr.rotation*Math.PI/180);ctx.scale(tr.scale,tr.scale);ctx.drawImage(layer,b.x*W,b.y*H,b.width*W,b.height*H,-b.width*W/2,-b.height*H/2,b.width*W,b.height*H);ctx.restore()
}
function render(){
  if(!loaded||video.readyState<2)return
  const W=canvas.width,H=canvas.height,t=video.currentTime
  ctx.clearRect(0,0,W,H);ctx.drawImage(video,0,0,W,H)
  const f=objects.length?rawFrame(video):null
  for(const o of objects){const b=stateAt(o,t);if(!b||b.confidence<.4)continue;const mask=maskRegion(f,b,o.appearance);for(const e of b.effects)if(e.kind==='effect')composite(b,o,e,f,mask);applyTransform(o,b,f,mask)}
  if(!exporting){
    const o=current(),b=o&&stateAt(o,t)
    if(b){
      const tr=transformed(b),x=b.x+tr.dx-(tr.scale-1)*b.width/2,y=b.y+tr.dy-(tr.scale-1)*b.height/2,bw=b.width*tr.scale,bh=b.height*tr.scale
      ctx.save();ctx.lineWidth=2;ctx.strokeStyle=b.confidence<.4?'#e79a54':o.color;ctx.setLineDash(b.confidence<.4?[5,6]:[]);ctx.strokeRect(x*W,y*H,bw*W,bh*H);ctx.setLineDash([]);ctx.font='12px sans-serif';const tag=o.name+(b.confidence<.4?' · uncertain':'');const tw=ctx.measureText(tag).width+14;ctx.fillStyle=b.confidence<.4?'#d47139':o.color;ctx.fillRect(x*W,Math.max(0,y*H-22),tw,20);ctx.fillStyle='#fff';ctx.fillText(tag,x*W+7,Math.max(14,y*H-8));ctx.restore()
    }
    if(drag?.end){const a=drag.start,b=drag.end;ctx.save();ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.setLineDash([5,4]);ctx.strokeRect(Math.min(a.x,b.x)*W,Math.min(a.y,b.y)*H,Math.abs(a.x-b.x)*W,Math.abs(a.y-b.y)*H);ctx.restore()}
  }
  if(!video.paused&&!exporting&&current()&&Math.abs(anchorTime-t)>.08){anchorTime=t;refreshSelection();refreshActiveCards();const el=document.querySelector('.time-slice.active');if(el)ribbon.scrollLeft=el.offsetLeft+(el.offsetWidth-ribbon.clientWidth)/2}
  $('time').textContent=fmt(t);$('scrub').value=t
}
function loop(){render();if(!video.paused||exporting)raf=requestAnimationFrame(loop)}
function seek(v,t){return new Promise((resolve,reject)=>{t=clamp(t,0,Math.max(0,v.duration-.005));if(Math.abs(v.currentTime-t)<.002&&v.readyState>=2){resolve();return}const timer=setTimeout(()=>{v.removeEventListener('seeked',ready);reject(Error('Video frame decoding timed out'))},6500);function ready(){clearTimeout(timer);resolve()}v.addEventListener('seeked',ready,{once:true});v.currentTime=t})}
async function metadata(v,src){await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{clean();reject(Error('Video metadata timed out'))},12000);const clean=()=>{clearTimeout(timer);v.removeEventListener('loadedmetadata',okay);v.removeEventListener('error',bad)};const okay=()=>{clean();resolve()};const bad=()=>{clean();reject(Error('This video format is not supported by your browser'))};v.addEventListener('loadedmetadata',okay);v.addEventListener('error',bad);v.src=src;v.load()})}
async function load(file){
  if(!file||tracking||exporting)return
  if(file.size>250*1024*1024){status('Choose a video below 250 MB.');return}
  video.pause();cancelAnimationFrame(raf);const old=url,next=URL.createObjectURL(file)
  try{
    await metadata(video,next);if(!Number.isFinite(video.duration)||video.duration<.05||video.duration>60||!video.videoWidth)throw Error('Choose a video between 0.05 and 60 seconds.')
    await metadata(tracker,next);url=next;if(old)URL.revokeObjectURL(old)
    duration=round(video.duration);title=(file.name||'Video').replace(/\.[^.]+$/,'').replace(/[\x00-\x1f]/g,'').slice(0,96)||'Video';objects=[];active=null;nextId=1;loaded=true;anchorTime=0;resize();clearMessages();$('empty').hidden=true;canvas.hidden=false;await seek(video,0);warm=foreground(full);rebuild();msg('Video imported. Click an object to reveal its lifetime.')
  }catch(e){URL.revokeObjectURL(next);if(old){await metadata(video,old).catch(()=>{});await metadata(tracker,old).catch(()=>{})}else{loaded=false;video.removeAttribute('src');tracker.removeAttribute('src')};refreshUI();status(e.message)}
}
let warm=null
function foreground(crop){
  const c=document.createElement('canvas');c.width=c.height=320
  const x=c.getContext('2d'),w=video.videoWidth,h=video.videoHeight
  x.drawImage(video,crop.x*w,crop.y*h,crop.width*w,crop.height*h,0,0,320,320)
  const pixels=x.getImageData(0,0,320,320).data,worker=new Worker('/buddy3d/depth.js')
  return new Promise(resolve=>{
    function finish(map){clearTimeout(timer);worker.terminate();resolve(map)}
    const timer=setTimeout(()=>finish(null),30000)
    worker.onerror=()=>finish(null)
    worker.onmessage=({data})=>{if(!data.status)finish(data.map)}
    worker.postMessage({pixels,mask:true},[pixels.buffer])
  })
}
const full={x:0,y:0,width:1,height:1}
function estimate(frame,box){
  const w=Math.max(8,Math.round(frame.videoWidth*16/Math.max(frame.videoWidth,frame.videoHeight)))*14,h=Math.max(8,Math.round(frame.videoHeight*16/Math.max(frame.videoWidth,frame.videoHeight)))*14
  const c=document.createElement('canvas');c.width=w;c.height=h;const cx=c.getContext('2d');cx.drawImage(frame,0,0,w,h);const pixels=cx.getImageData(0,0,w,h).data
  depthWorker??=new Worker('/buddy3d/depth.js')
  return new Promise((resolve,reject)=>{const timer=setTimeout(()=>finish(null,Error('Depth model timed out.')),90000);function finish(data,error){clearTimeout(timer);depthReject=null;if(depthWorker){depthWorker.onmessage=null;depthWorker.onerror=null}if(error)reject(error);else resolve({...data,depth:sampleRelativeDepth(data.map,data.width,data.height,box)})}depthReject=err=>finish(null,err);depthWorker.onerror=()=>finish(null,Error('Depth model could not start on this device.'));depthWorker.onmessage=({data})=>{if(data.status){$('processingText').textContent=data.status;return}if(data.error||!data.map){finish(null,Error(data.error||'Depth map unavailable'));return}finish(data)};depthWorker.postMessage({width:w,height:h,pixels},[pixels.buffer])})
}
async function estimateLifetime(o){
  const keys=o.keys.filter(k=>k.confidence>=.4),anchors=[]
  if(!keys.length)return false
  try{
    const n=Math.min(3,keys.length)
    for(let i=0;i<n;i++){if(canceled)throw Error('Depth estimation canceled');const k=keys[Math.round(i*(keys.length-1)/Math.max(1,n-1))];await seek(tracker,k.time);const surface=await estimate(tracker,k);anchors.push({time:k.time,...surface});$('progress').value=(i+1)/n}
    // Align each map to the tracked crop before transferring relief.
    for(const s of o.snapshots){
      const a=anchors.reduce((p,q)=>Math.abs(p.time-s.time)<Math.abs(q.time-s.time)?p:q)
      const k=keys.find(k=>k.time===a.time)
      s.relief=new Float32Array(s.width*s.height)
      for(let i=0;i<s.relief.length;i++){
        const x=Math.floor((k.x+k.width*(i%s.width)/s.width)*a.width)
        const y=Math.floor((k.y+k.height*Math.floor(i/s.width)/s.height)*a.height)
        s.relief[i]=(a.map[y*a.width+x]/255-a.depth)||0
      }
    }
    o.keys=o.keys.map(k=>{const i=anchors.findIndex(a=>a.time>=k.time);const z=i===0?anchors[0].depth:i<0?anchors.at(-1).depth:anchors[i-1].depth+(anchors[i].depth-anchors[i-1].depth)*(k.time-anchors[i-1].time)/(anchors[i].time-anchors[i-1].time);return{...k,depth:round(z)}});o.depthEstimated=true;return true
  }catch(e){msg('Relative depth could not be estimated. The real object snapshots are still available.','buddy',true);return false}
  finally{depthWorker?.terminate();depthWorker=null;depthReject=null}
}
async function trackObject(o,b,t){
  if(tracking||exporting)return
  tracking=true;canceled=false;video.pause();$('processing').hidden=false;$('progress').value=0;refreshUI()
  const size=Math.max(1,Math.min(88,Math.ceil(duration*6-.01))),interval=duration/size
  const times=[...Array(size+1)].map((_,i)=>round(i*interval)).filter(x=>Math.abs(x-t)>.004);times.push(round(t));times.sort((a,b)=>a-b)
  const earlier=times.filter(x=>x<t-.002).reverse(),later=times.filter(x=>x>t+.002),shots=[],plates=new Map();let count=0,lost=0
  function record(frame,box,time){shots.push(makeSnapshot(frame,box,o.appearance,time));const part=Math.round(time/duration*8);if(!plates.has(part)&&box.confidence>=.4)plates.set(part,{frame,mask:maskRegion(frame,box,o.appearance)})}
  try{
    await seek(tracker,t);const initial=rawFrame(tracker),tpl=makeTemplate(initial,b),all=[keyFrom(b,t)];record(initial,{...b,confidence:1},t)
    for(const direction of [earlier,later]){let prev={...b},last=null;for(const time of direction){if(canceled)throw Error('Tracking canceled');await seek(tracker,time);const f=rawFrame(tracker),velocity=last?[prev.x-last.x,prev.y-last.y]:[0,0];const k=trackRegion(f,tpl,prev,{search:.16,velocity});if(k.confidence>=.4){last=prev;prev=k}else lost++;all.push(keyFrom({...k,depth:b.depth??.5},time));record(f,k,time);count++;if(count===3||count%12===0){o.keys=all.slice().sort((a,b)=>a.time-b.time);o.snapshots=shots.slice();rebuild()}$('progress').value=count/(earlier.length+later.length||1);$('processingText').textContent='Isolating lifetime · '+count+' / '+(earlier.length+later.length)}}
    o.keys=all.sort((x,y)=>x.time-y.time);o.snapshots=shots.sort((x,y)=>x.time-y.time);o.plate=medianPlate([...plates.values()]);active=o.id;rebuild()
    msg('Isolated '+o.name+' across '+o.keys.length+' sampled moments.'+(lost?' '+lost+' moments are uncertain and won’t be edited.':''))
    $('processingText').textContent='Building relative depth across time…';$('progress').value=0
    refreshUI()
    if(!canceled&&await estimateLifetime(o))msg('Built the relative-depth timeline. Pick a moment and ask me to change what comes next.')
    else msg('Pick a moment and ask me what should change from then on.')
    status('Lifetime ready')
  }catch(e){objects=objects.filter(x=>x!==o);active=objects.at(-1)?.id??null;msg(e.message,'buddy',true)}
  finally{tracking=false;$('processing').hidden=true;rebuild()}
}
function localPoint(e){const r=canvas.getBoundingClientRect();return{x:clamp((e.clientX-r.left)/r.width),y:clamp((e.clientY-r.top)/r.height)}}
async function choose(a,b){
  if(!loaded||tracking||exporting)return;video.pause()
  const t=round(clamp(video.currentTime,0,duration)),f=rawFrame(),dx=Math.abs(a.x-b.x),dy=Math.abs(a.y-b.y),draw=dx>.012&&dy>.012
  if(!draw){const hit=objects.find(o=>{const k=stateAt(o,t);if(!k)return false;const tr=transformed(k);return maskRegion(f,k,o.appearance)[Math.floor((a.y-tr.dy)*f.height)*f.width+Math.floor((a.x-tr.dx)*f.width)]>100&&a.x>=k.x+tr.dx&&a.x<=k.x+k.width+tr.dx&&a.y>=k.y+tr.dy&&a.y<=k.y+k.height+tr.dy});if(hit){active=hit.id;anchorTime=t;refreshUI();render();return}}
  if(objects.length>=5){status('Up to five objects per clip in this preview.');return}
  const crop=draw?{x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),width:dx,height:dy}:full
  tracking=true;canceled=false;$('processing').hidden=false;$('processingText').textContent='Finding the subject…'
  const tentative=!draw&&selectRegion(f,a.x,a.y)
  const fast=separated(f,tentative)
  if(!fast&&tentative&&!tentative.uncertain&&tentative.width*tentative.height<.15&&Math.min(tentative.width,tentative.height)>.04){
    const shot=makeSnapshot(f,tentative,tentative,t)
    $('lifetime').hidden=false;$('lifeTitle').textContent='Checking selection…'
    $('lifeCount').textContent='Preview';$('lifeDescription').textContent='Finding the full outline on this device.'
    $('lifetimeGrid').replaceChildren(makeThumb(null,shot,{effects:[],confidence:1,depth:.5},shot.boxWidth,shot.boxHeight))
  }
  const map=fast?null:await (!draw&&t===0&&warm?warm:foreground(crop))
  tracking=false;$('processing').hidden=true
  if(canceled){refreshUI();return}
  let box=fast?tentative:map&&subjectComponent(map,a,crop,draw)
  if(!fast&&!map&&!draw){
    const fallback=selectRegion(f,a.x,a.y)
    if(!fallback.uncertain&&fallback.width*fallback.height<.12){
      box=fallback;msg('Offline selection uses color. Check the outline before editing.')
    }
  }
  if(!box){refreshUI();msg('No clear subject there. Tap inside a visible object or drag closely around it.','buddy',true);return}
  const id='object-'+nextId++,o={id,name:'Object '+(nextId-1),appearance:box,color:palette[(nextId-2)%palette.length],keys:[keyFrom(box,t)],effects:[],snapshots:[makeSnapshot(f,box,box,t)]};objects.push(o);active=id;anchorTime=t

  rebuild();await trackObject(o,box,t)
}
canvas.addEventListener('pointerdown',e=>{if(!loaded||tracking||exporting)return;video.pause();canvas.setPointerCapture(e.pointerId);drag={start:localPoint(e),end:null}})
canvas.addEventListener('pointermove',e=>{if(!drag)return;drag.end=localPoint(e);render()})
canvas.addEventListener('pointerup',e=>{if(!drag)return;const a=drag.start,b=localPoint(e);drag=null;render();choose(a,b)})
canvas.addEventListener('pointercancel',()=>{drag=null;render()})
$('file').onchange=e=>{load(e.target.files[0]);e.target.value=''}
$('upload').onclick=$('emptyUpload').onclick=()=>$('file').click()
stage.addEventListener('dragover',e=>{e.preventDefault();stage.classList.add('drag')});stage.addEventListener('dragleave',()=>stage.classList.remove('drag'));stage.addEventListener('drop',e=>{e.preventDefault();stage.classList.remove('drag');load(e.dataTransfer.files[0])})
$('cancelTrack').onclick=()=>{canceled=true;depthReject?.(Error('Depth estimation canceled'))}
$('play').onclick=()=>{if(video.paused){if(video.currentTime>=duration-.02)video.currentTime=0;video.play().catch(e=>status(e.message))}else video.pause()}
video.addEventListener('play',()=>{$('play').textContent='Ⅱ';$('play').setAttribute('aria-label','Pause');cancelAnimationFrame(raf);loop()})
video.addEventListener('pause',()=>{$('play').textContent='▶';$('play').setAttribute('aria-label','Play');cancelAnimationFrame(raf);render()})
video.addEventListener('seeked',render);video.addEventListener('loadeddata',render);video.addEventListener('ended',render)
$('scrub').oninput=e=>anchor(Number(e.target.value))
$('mute').onclick=()=>{video.muted=!video.muted;if(audioOutput)audioOutput.gain.value=video.muted?0:1;$('mute').textContent=video.muted?'×♪':'♪';$('mute').setAttribute('aria-label',video.muted?'Unmute video':'Mute video')}
$('compose').onsubmit=e=>{
  e.preventDefault();const p=$('prompt').value.trim();if(!p)return;if(exporting||tracking&&!current()?.snapshots.length){status('Select a subject first.');return}const o=current();msg(p,'user');$('prompt').value='';if(!o){msg('Select an object in the video first.','buddy',true);return}
  try{
    const result=predictVideoIntent(p)
    if(!result||result.intent==='unsupported')throw Error('The editing model is unsure. Tell me one specific change: color, blur, move, resize, rotate, lighting or depth.')
    const effect=interpretVideoEdit(p,{label:o.id,duration,start:Math.min(anchorTime,Math.max(0,duration-1/30)),intent:result.intent})
    if(effect.action==='undo'){if(o.effects.length)o.effects.pop();msg('Undid the last edit on '+o.name+'.')}
    else if(effect.action==='reset'){o.effects=[];msg('Restored '+o.name+' to its original form.')}
    else{if(o.effects.length>=20)throw Error('Undo an edit before adding another.');o.effects.push(effect);msg('Applied '+effect.effect+' from '+effect.start.toFixed(2)+'s to '+effect.end.toFixed(2)+'s.'+(effect.kind==='transform'?' The revealed background is an approximation.':effect.effect==='depth'?' Updated the relative-depth lifetime and approximate perspective.':' The earlier moments stay unchanged.'))}
    rebuild();status(effect.action==='undo'?'Last change undone':effect.action==='reset'?'Object restored':'Change applied from '+effect.start.toFixed(2)+'s')
  }catch(e){msg(e.diagnostic?.message||e.message,'buddy',true);status(e.diagnostic?.message||e.message)}
}
$('prompt').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();$('compose').requestSubmit()}})
for(const b of document.querySelectorAll('[data-prompt]'))b.onclick=()=>{$('prompt').value=b.dataset.prompt;$('prompt').focus()}
$('export').onclick=async()=>{
  if(!loaded||tracking||exporting)return
  if(!canvas.captureStream||!window.MediaRecorder){status('This browser cannot export canvas video. Try desktop Chrome.');return}
  const priorTime=video.currentTime,priorMuted=video.muted
  exporting=true;video.pause();refreshUI();$('processing').hidden=false;$('cancelTrack').hidden=true;$('processingText').textContent='Exporting video in real time…';$('progress').value=0
  let recorder,stream,sourceStream,audioCaptured=false
  try{
    const AudioCtx=window.AudioContext||window.webkitAudioContext
    if(AudioCtx){
      try{
        if(!audioContext){audioContext=new AudioCtx();audioSource=audioContext.createMediaElementSource(video);audioOutput=audioContext.createGain();audioSource.connect(audioOutput);audioOutput.connect(audioContext.destination)}
        await audioContext.resume();audioDestination=audioContext.createMediaStreamDestination();audioSource.connect(audioDestination);audioOutput.gain.value=0
      }catch{audioDestination=null}
    }
    await seek(video,0);render();const mime=['video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'].find(x=>MediaRecorder.isTypeSupported(x))
    stream=canvas.captureStream(30);video.muted=false
    if(audioDestination){for(const track of audioDestination.stream.getAudioTracks()){stream.addTrack(track);audioCaptured=true}}
    else if(video.captureStream){sourceStream=video.captureStream();for(const track of sourceStream.getAudioTracks()){stream.addTrack(track);audioCaptured=true}}
    recorder=new MediaRecorder(stream,mime?{mimeType:mime,videoBitsPerSecond:5000000}:{videoBitsPerSecond:5000000})
    let parts=[]
    const done=new Promise((resolve,reject)=>{recorder.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};recorder.onerror=()=>reject(Error('Video export failed'));recorder.onstop=()=>resolve(new Blob(parts,{type:'video/webm'}))})
    let ended=new Promise(resolve=>video.addEventListener('ended',resolve,{once:true}))
    recorder.start(500);await video.play()
    const timer=setInterval(()=>{$('progress').value=video.currentTime/duration},250)
    try{await ended}finally{clearInterval(timer)}
    recorder.stop();const recorded=await done,blob=await finalizeWebm(recorded,duration);if(!blob.size)throw Error('Export produced no video')
    download(blob,title.replace(/[^a-z0-9_-]/gi,'-')+'-4dedit.webm');msg('Exported edited WebM.'+(audioCaptured?' Audio is included when present in the source.':' No source audio track was captured.'))
  }catch(e){msg(e.message,'buddy',true);if(recorder?.state==='recording')recorder.stop()}
  finally{stream?.getTracks().filter(t=>t.kind==='video').forEach(t=>t.stop());sourceStream?.getTracks().forEach(t=>t.stop());if(audioDestination){audioSource?.disconnect(audioDestination);audioDestination.stream.getTracks().forEach(t=>t.stop());audioDestination=null}if(audioOutput)audioOutput.gain.value=priorMuted?0:1;exporting=false;video.muted=priorMuted;video.pause();await seek(video,priorTime).catch(()=>{});$('processing').hidden=true;$('cancelTrack').hidden=false;refreshUI();render()}
}
$('demo').onclick=async()=>{
  if(loaded||tracking)return
  $('demo').disabled=true;$('demo').textContent='Preparing sample…'
  try{const {sample}=await import('./sample.js');const bytes=Uint8Array.from(atob(sample.split(',')[1]), c=>c.charCodeAt(0));await load(new File([bytes],'Orb study.webm',{type:'video/webm'}))}
  catch(e){status(e.message)}
  finally{$('demo').disabled=false;$('demo').textContent='Try a sample instead'}
}
refreshUI()

const ribbon=$('lifetimeGrid')
let slid=false,swipe
function positionRibbon(){
  const center=ribbon.scrollLeft+ribbon.clientWidth/2
  for(const el of ribbon.children){
    const delta=clamp((el.offsetLeft+el.offsetWidth/2-center)/ribbon.clientWidth,-.7,.7)
    el.style.transform='perspective(640px) translateY('+(-delta*34)+'px) rotateY(-22deg) scale('+(1-delta*.34)+')'
  }
}
ribbon.onscroll=positionRibbon
ribbon.onpointerdown=e=>{slid=false;swipe={x:e.clientX,left:ribbon.scrollLeft,card:e.target.closest('button')}}
ribbon.onpointermove=e=>{
  if(!swipe)return
  const dx=swipe.x-e.clientX
  if(Math.abs(dx)>5){slid=true;ribbon.setPointerCapture(e.pointerId)}
  if(slid)ribbon.scrollLeft=swipe.left+dx
}
ribbon.onpointercancel=()=>swipe=null
ribbon.onpointerup=()=>{
  if(!slid&&swipe?.card&&!exporting){
    anchor(+swipe.card.dataset.time)
    swipe.card.scrollIntoView({inline:'center',block:'nearest'})
  }
  if(slid&&swipe&&!exporting&&ribbon.querySelector('button')){
    const center=ribbon.scrollLeft+ribbon.clientWidth/2
    const dist=c=>Math.abs(c.offsetLeft+c.offsetWidth/2-center)
    const el=[...ribbon.children].sort((a,b)=>dist(a)-dist(b))[0]
    if(el)anchor(+el.dataset.time)
  }
  swipe=null;setTimeout(()=>slid=false,0)
}
