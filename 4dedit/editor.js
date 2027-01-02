import {compileVideoEdit,parseVideoEdit,videoEditLine,interpretVideoEdit,sampleRelativeDepth,finalizeWebm} from '../src/video-edit.js'
import {selectRegion,makeTemplate,trackRegion,maskRegion,paintPixels} from '../src/video-track.js'

const $=id=>document.getElementById(id),video=$('video'),tracker=$('trackerVideo'),canvas=$('surface'),ctx=canvas.getContext('2d',{willReadFrequently:true}),space=$('space'),sc=space.getContext('2d'),stage=$('stage')
const work=document.createElement('canvas'),wc=work.getContext('2d',{willReadFrequently:true}),capture=document.createElement('canvas'),cc=capture.getContext('2d',{willReadFrequently:true})
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),round=v=>Math.round(v*1000000)/1000000
const palette=['#7565e5','#36a4b9','#e79a54','#d4678a','#6aa77c','#7c89bf']
let url='',title='Untitled video',duration=0,objects=[],active=null,nextId=1,program=null,raf=0,tracking=false, exporting=false,canceled=false,mode='video',selection='new',drag=null,loaded=false,pair=null,poll=0,revision=0,proposal=null,toastTimer=0,depthWorker=null,depthReject=null,orbit=.5,orbitDrag=null,audioContext=null,audioSource=null,audioOutput=null,audioDestination=null
const current=()=>objects.find(o=>o.id===active)
const fmt=t=>{t=Math.max(0,t||0); return String(Math.floor(t/60)).padStart(2,'0')+':'+(t%60).toFixed(1).padStart(4,'0')}
const status=(text)=>{$('toast').textContent=text;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,3400)}
const msg=(text,who='buddy',error=false)=>{const div=document.createElement('div');div.className='message '+who+(error?' error':'');div.textContent=text;$('messages').append(div);$('messages').scrollTop=$('messages').scrollHeight}
const clearMessages=()=>{$('messages').querySelectorAll('.message').forEach(n=>n.remove())}
function download(blob,name){const href=URL.createObjectURL(blob),a=document.createElement('a');a.href=href;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(href),60000)}
function makeNodes(){return [{kind:'videoedit',label:title,duration:round(duration)},...objects.flatMap(o=>[{kind:'object',label:o.id,name:o.name},...o.keys.map(k=>({kind:'key',label:o.id,...k})),...o.effects])]}
function sourceText(){return loaded?makeNodes().map(videoEditLine).join(''):''}
function rebuild(){program=loaded?compileVideoEdit(sourceText()):null;refreshUI();render()}
function stateAt(o,t){return program?.sample(o.id,t)}
function validBox(b){return {...b,x:round(clamp(b.x)),y:round(clamp(b.y)),width:round(clamp(b.width,.005,1-b.x)),height:round(clamp(b.height,.005,1-b.y))}}
function keyFrom(b,time){const q=validBox(b);return {time:round(time),x:q.x,y:q.y,width:q.width,height:q.height,depth:round(b.depth??.5),confidence:round(b.confidence??1)}}
function refreshUI(){
  $('title').textContent=loaded?title:'Your video, in space and time.'
  $('summary').textContent=loaded?'Click an object, then describe how it should change.':'Select an object. Tell Buddy what to change.'
  for(const id of ['play','scrub','mute','export','add'])$(id).disabled=!loaded||tracking||exporting
  $('correct').disabled=!loaded||!current()||tracking||exporting
  $('depth').disabled=!loaded||!current()||tracking||exporting
  $('duration').textContent=fmt(duration)
  $('scrub').max=duration||1
  $('selectionHint').hidden=!loaded||tracking||mode==='space'||exporting
  $('selectionHint').textContent=selection==='correct'?'Draw a corrected box on this frame':selection==='new'?'Click or drag around an object':'Click an object or select another'
  const object=current(),box=$('selected')
  box.replaceChildren()
  const marker=document.createElement('div');marker.className='selection-marker';marker.style.background=object?object.color:'#ececef';box.append(marker)
  const text=document.createElement('div'),b=document.createElement('b'),small=document.createElement('small');b.textContent=object?object.name:'No object selected';small.textContent=object?(object.appearance.mode==='color'?'Color-guided mask':'Manual region')+' · '+object.keys.length+' time keys':'Click an object inside your video.';text.append(b,small);box.append(text)
  const ruler=$('ruler');ruler.replaceChildren()
  for(let i=0;i<=4;i++){const s=document.createElement('span');s.textContent=loaded?(duration*i/4).toFixed(duration<10?1:0)+'s':i===0?'0s':'—';ruler.append(s)}
  const tracks=$('tracks');tracks.replaceChildren()
  if(!objects.length){const p=document.createElement('p');p.className='subtle';p.textContent='Your tracked objects will appear here.';tracks.append(p)}
  for(const o of objects){
    const row=document.createElement('div');row.className='track'+(o.id===active?' active':'');const name=document.createElement('button');name.textContent=o.name;name.title='Select '+o.name;name.onclick=()=>{active=o.id;selection='existing';refreshUI();render()}
    const line=document.createElement('div');line.className='trackline';const r=document.createElement('span');r.className='range';const keys=o.keys;r.style.left=(keys[0].time/duration*100)+'%';r.style.width=Math.max(.4,(keys.at(-1).time-keys[0].time)/duration*100)+'%';r.style.background=o.color+'77';line.append(r)
    for(const e of o.effects){const cut=document.createElement('span');cut.className='cut';cut.style.left=e.start/duration*100+'%';cut.style.width=(e.end-e.start)/duration*100+'%';line.append(cut)}
    const cursor=document.createElement('span');cursor.className='cursor';cursor.style.left=video.currentTime/duration*100+'%';line.append(cursor);line.onclick=ev=>{const b=line.getBoundingClientRect();video.currentTime=clamp((ev.clientX-b.left)/b.width)*duration};row.append(name,line);tracks.append(row)
  }
  $('effects').replaceChildren()
  if(object)for(let i=0;i<object.effects.length;i++){const e=object.effects[i],chip=document.createElement('button');chip.className='effect';chip.textContent=e.effect+' '+e.start.toFixed(1)+'–'+e.end.toFixed(1)+'s ×';chip.title='Remove this effect';chip.onclick=()=>{object.effects.splice(i,1);rebuild()};$('effects').append(chip)}
}
function resize(){
  const factor=Math.min(1,960/Math.max(video.videoWidth,video.videoHeight))
  canvas.width=Math.max(2,Math.round(video.videoWidth*factor));canvas.height=Math.max(2,Math.round(video.videoHeight*factor))
  work.width=canvas.width;work.height=canvas.height;space.width=canvas.width;space.height=canvas.height;fitCanvas()
}
function fitCanvas(){if(!loaded)return;const w=stage.clientWidth,h=stage.clientHeight,ratio=Math.min(w/canvas.width,h/canvas.height);for(const c of [canvas,space]){c.style.width=Math.floor(canvas.width*ratio)+'px';c.style.height=Math.floor(canvas.height*ratio)+'px'}}
new ResizeObserver(fitCanvas).observe(stage)
function rawFrame(v=video,max=320){const f=Math.min(1,max/Math.max(v.videoWidth,v.videoHeight));capture.width=Math.max(2,Math.round(v.videoWidth*f));capture.height=Math.max(2,Math.round(v.videoHeight*f));cc.drawImage(v,0,0,capture.width,capture.height);return cc.getImageData(0,0,capture.width,capture.height)}
function selectedMask(o,b){let f=rawFrame(video,320);return {frame:f,mask:maskRegion(f,b,o.appearance)}}
function composite(b,o,e){
  const {frame,mask}=selectedMask(o,b)
  const low=document.createElement('canvas');low.width=frame.width;low.height=frame.height;const lc=low.getContext('2d')
  const md=lc.createImageData(frame.width,frame.height)
  for(let i=0;i<mask.length;i++){md.data[i*4]=255;md.data[i*4+1]=255;md.data[i*4+2]=255;md.data[i*4+3]=e.effect==='isolate'?255-mask[i]:mask[i]}
  lc.putImageData(md,0,0)
  wc.clearRect(0,0,work.width,work.height);wc.save();wc.globalCompositeOperation='source-over';wc.filter='none'
  const W=work.width,H=work.height
  if(e.effect==='recolor'){
    wc.drawImage(video,0,0,W,H);wc.globalCompositeOperation='color';wc.fillStyle=e.color;wc.fillRect(0,0,W,H);wc.globalCompositeOperation='source-over'
  }else if(e.effect==='blur'){wc.filter='blur('+Math.round(3+e.amount*16)+'px)';wc.drawImage(video,-12,-12,W+24,H+24);wc.filter='none'}
  else if(e.effect==='pixelate'){const tiny=document.createElement('canvas');tiny.width=Math.max(10,Math.round(W/(5+e.amount*24)));tiny.height=Math.max(10,Math.round(H/(5+e.amount*24)));tiny.getContext('2d').drawImage(video,0,0,tiny.width,tiny.height);wc.imageSmoothingEnabled=false;wc.drawImage(tiny,0,0,W,H);wc.imageSmoothingEnabled=true}
  else if(e.effect==='brighten'||e.effect==='darken'){wc.filter='brightness('+(e.effect==='brighten'?1+e.amount*.8:Math.max(.2,1-e.amount*.7))+')';wc.drawImage(video,0,0,W,H);wc.filter='none'}
  else if(e.effect==='isolate'){wc.fillStyle='#101016';wc.fillRect(0,0,W,H)}
  else if(e.effect==='outline'){wc.fillStyle=e.color;wc.fillRect(0,0,W,H);const narrow=lc.getImageData(0,0,low.width,low.height);for(let y=1;y<low.height-1;y++)for(let x=1;x<low.width-1;x++){const i=y*low.width+x;const n=Math.min(mask[i-1],mask[i+1],mask[i-low.width],mask[i+low.width]);narrow.data[i*4+3]=Math.max(0,mask[i]-n)}lc.putImageData(narrow,0,0)}
  else{wc.restore();return}
  wc.globalCompositeOperation='destination-in';wc.drawImage(low,0,0,W,H);wc.restore()
  ctx.save();ctx.globalAlpha=e.effect==='brighten'||e.effect==='darken'?1:e.amount;ctx.drawImage(work,0,0);ctx.restore()
}
function renderSpace(){
  const W=space.width,H=space.height,t=video.currentTime;sc.fillStyle='#17171d';sc.fillRect(0,0,W,H)
  const project=(x,y,z)=>[W*(.11+x*.77+(z-.5)*(.38*orbit+.08)),H*(.12+y*.74-(z-.5)*.23)]
  const line=(a,b,color='#ffffff25',width=1)=>{sc.strokeStyle=color;sc.lineWidth=width;sc.beginPath();sc.moveTo(...a);sc.lineTo(...b);sc.stroke()}
  for(let i=0;i<=10;i++){const n=i/10;line(project(n,0,.1),project(n,1,.1));line(project(0,n,.1),project(1,n,.1))}
  const [px,py]=project(0,0,.1)
  sc.save();sc.globalAlpha=.55;sc.translate(px,py);sc.transform(.77,0,0,.74,0,0);sc.drawImage(canvas,0,0,W,H);sc.restore()
  for(const o of objects){
    const k=stateAt(o,t)
    const path=o.keys.filter(x=>x.confidence>=.4).map(x=>project(x.x+x.width/2,x.y+x.height/2,x.depth))
    if(path.length>1){sc.strokeStyle=o.color;sc.lineWidth=2;sc.setLineDash([3,5]);sc.beginPath();path.forEach((v,i)=>i?sc.lineTo(...v):sc.moveTo(...v));sc.stroke();sc.setLineDash([])}
    if(!k||k.confidence<.4)continue
    const z=k.effects.filter(e=>e.effect==='depth').at(-1)?.amount??k.depth
    const p=project(k.x,k.y,z),q=project(k.x+k.width,k.y+k.height,z)
    const ground=project(k.x+k.width/2,k.y+k.height/2,.1),top=project(k.x+k.width/2,k.y+k.height/2,z)
    line(ground,top,o.color,2);sc.fillStyle=o.color;sc.beginPath();sc.arc(...top,4,0,2*Math.PI);sc.fill()
    const layer=document.createElement('canvas');layer.width=W;layer.height=H;const lc=layer.getContext('2d');lc.drawImage(canvas,0,0);const {frame,mask}=selectedMask(o,k);const low=document.createElement('canvas');low.width=frame.width;low.height=frame.height;const mc=low.getContext('2d'),alpha=mc.createImageData(low.width,low.height);for(let i=0;i<mask.length;i++)alpha.data[i*4+3]=mask[i];mc.putImageData(alpha,0,0);lc.globalCompositeOperation='destination-in';lc.drawImage(low,0,0,W,H);sc.save();sc.shadowColor='#0009';sc.shadowBlur=14;sc.drawImage(layer,k.x*W,k.y*H,k.width*W,k.height*H,p[0],p[1],q[0]-p[0],q[1]-p[1]);sc.restore();sc.strokeStyle=o.color;sc.lineWidth=2;sc.strokeRect(p[0],p[1],q[0]-p[0],q[1]-p[1]);sc.font='12px sans-serif';sc.fillStyle='white';sc.fillText(o.name+'  z '+z.toFixed(2),p[0],p[1]-7)
  }
  sc.fillStyle='#c9c7dc';sc.font='12px sans-serif';sc.fillText('RELATIVE DEPTH  ·  X / Y / Z / TIME',16,23);sc.fillText('Relative-depth layers · drag to orbit',16,H-13)
}
function render(){
  if(!loaded||video.readyState<2)return
  const W=canvas.width,H=canvas.height,t=video.currentTime
  ctx.clearRect(0,0,W,H);ctx.drawImage(video,0,0,W,H)
  for(const o of objects){const b=stateAt(o,t);if(!b||b.confidence<.4)continue;for(const e of b.effects)composite(b,o,e)}
  if(!exporting&&mode==='video'){
    for(const o of objects){const b=stateAt(o,t);if(!b)continue;ctx.save();ctx.lineWidth=o.id===active?2:1;ctx.strokeStyle=b.confidence<.4?'#f39f69':o.color;ctx.setLineDash(b.confidence<.4?[5,6]:[]);ctx.strokeRect(b.x*W,b.y*H,b.width*W,b.height*H);ctx.setLineDash([]);ctx.font='12px sans-serif';const tag=o.name+(b.confidence<.4?' · uncertain':'');const tw=ctx.measureText(tag).width+14;ctx.fillStyle=b.confidence<.4?'#d47139':o.color;ctx.fillRect(b.x*W,Math.max(0,b.y*H-22),tw,20);ctx.fillStyle='#fff';ctx.fillText(tag,b.x*W+7,Math.max(14,b.y*H-8));ctx.restore()}
    if(drag?.end){const a=drag.start,b=drag.end;ctx.save();ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.setLineDash([5,4]);ctx.strokeRect(Math.min(a.x,b.x)*W,Math.min(a.y,b.y)*H,Math.abs(a.x-b.x)*W,Math.abs(a.y-b.y)*H);ctx.restore()}
  }
  if(mode==='space'&&!exporting)renderSpace()
  $('time').textContent=fmt(t);$('scrub').value=t
  for(const e of document.querySelectorAll('.trackline .cursor'))e.style.left=t/duration*100+'%'
}
function loop(){render();if(!video.paused||exporting)raf=requestAnimationFrame(loop)}
function seek(v,t){return new Promise((resolve,reject)=>{t=clamp(t,0,Math.max(0,v.duration-.005));if(Math.abs(v.currentTime-t)<.002&&v.readyState>=2){resolve();return}const timer=setTimeout(()=>{v.removeEventListener('seeked',ready);reject(Error('Video frame decoding timed out'))},6500);function ready(){clearTimeout(timer);resolve()}v.addEventListener('seeked',ready,{once:true});v.currentTime=t})}
async function metadata(v,src){await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{clean();reject(Error('Video metadata timed out'))},12000);const clean=()=>{clearTimeout(timer);v.removeEventListener('loadedmetadata',okay);v.removeEventListener('error',bad)};const okay=()=>{clean();resolve()};const bad=()=>{clean();reject(Error('This video format is not supported by your browser'))};v.addEventListener('loadedmetadata',okay);v.addEventListener('error',bad);v.src=src;v.load()})}
async function load(file){
  if(!file||tracking||exporting)return
  if(file.size>250*1024*1024){status('Choose a video below 250 MB.');return}
  video.pause();cancelAnimationFrame(raf);const old=url;const next=URL.createObjectURL(file)
  try{
    await metadata(video,next)
    if(!Number.isFinite(video.duration)||video.duration<.05||video.duration>60||!video.videoWidth)throw Error('Choose a video between 0.05 and 60 seconds.')
    await metadata(tracker,next);url=next;if(old)URL.revokeObjectURL(old)
    duration=round(video.duration);title=(file.name||'Video').replace(/\.[^.]+$/,'').replace(/[\x00-\x1f]/g,'').slice(0,96)||'Video';objects=[];active=null;nextId=1;loaded=true;selection='new';mode='video';resize();clearMessages();$('empty').hidden=true;canvas.hidden=false;space.hidden=true;$('viewFlat').setAttribute('aria-pressed','true');$('viewSpace').setAttribute('aria-pressed','false')
    await seek(video,0);rebuild();msg('Video opened locally. Pause on an object and click it, or drag a box around it.')
  }catch(e){URL.revokeObjectURL(next);if(old){await metadata(video,old).catch(()=>{});await metadata(tracker,old).catch(()=>{})}else{loaded=false;video.removeAttribute('src');tracker.removeAttribute('src')};refreshUI();status(e.message)}
}
function localPoint(e){const r=canvas.getBoundingClientRect();return{x:clamp((e.clientX-r.left)/r.width),y:clamp((e.clientY-r.top)/r.height)}}
async function trackObject(o,b,t,oldKeys=null){
  if(tracking||exporting)return
  tracking=true;canceled=false;video.pause();$('processing').hidden=false;$('progress').value=0;refreshUI()
  const size=Math.max(1,Math.min(88,Math.ceil(duration*6))),interval=duration/size
  const times=[...Array(size+1)].map((_,i)=>round(i*interval)).filter(x=>Math.abs(x-t)>.004);times.push(round(t));times.sort((a,b)=>a-b)
  const earlier=times.filter(x=>x<t-.002).reverse(),later=times.filter(x=>x>t+.002)
  let count=0,lost=0
  try{
    await seek(tracker,t);const initial=rawFrame(tracker),tpl=makeTemplate(initial,b),all=[keyFrom(b,t)]
    for(const direction of [earlier,later]){
      let prev={...b},last=null
      for(const time of direction){
        if(canceled)throw Error('Tracking canceled')
        await seek(tracker,time);const f=rawFrame(tracker)
        const velocity=last?[prev.x-last.x,prev.y-last.y]:[0,0]
        const k=trackRegion(f,tpl,prev,{search:.16,velocity})
        if(k.confidence>=.4){last=prev;prev=k}else lost++
        all.push(keyFrom({...k,depth:b.depth??.5},time))
        count++;$('progress').value=count/(earlier.length+later.length||1);$('processingText').textContent='Tracking '+o.name+' · '+count+' / '+(earlier.length+later.length)
      }
    }
    o.keys=all.sort((x,y)=>x.time-y.time)
    active=o.id;selection='existing';program=compileVideoEdit(sourceText())
    msg('Tracked '+o.name+' through '+o.keys.length+' time positions.'+(lost?' '+lost+' uncertain positions are flagged; effects skip them. Refine the track on a clearer frame.':' Now tell me what to change.'))
    status('Tracking complete')
  }catch(e){if(oldKeys)o.keys=oldKeys;else objects=objects.filter(x=>x!==o);active=objects.at(-1)?.id??null;msg(e.message,'buddy',true)}
  finally{tracking=false;$('processing').hidden=true;selection='existing';rebuild()}
}
async function choose(a,b){
  if(!loaded||tracking||exporting||mode!=='video')return
  video.pause()
  const t=round(video.currentTime),f=rawFrame()
  const dx=Math.abs(a.x-b.x),dy=Math.abs(a.y-b.y),draw=dx>.012&&dy>.012
  if(!draw&&selection==='existing'){
    const hit=objects.find(o=>{const k=stateAt(o,t);return k&&a.x>=k.x&&a.x<=k.x+k.width&&a.y>=k.y&&a.y<=k.y+k.height})
    if(hit){active=hit.id;refreshUI();render();return}
  }
  if(selection==='correct'&&current()){
    const o=current(),old=o.keys.slice()
    const box=draw?{x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),width:dx,height:dy,mode:'box'}:selectRegion(f,a.x,a.y)
    o.appearance=box;await trackObject(o,box,t,old);return
  }
  if(objects.length>=5){status('This preview supports up to five tracked objects.');return}
  const box=draw?{x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),width:dx,height:dy,mode:'box'}:selectRegion(f,a.x,a.y)
  const id='object-'+nextId++,o={id,name:'Object '+(nextId-1),appearance:box,color:palette[(nextId-2)%palette.length],keys:[keyFrom(box,t)],effects:[]};objects.push(o);active=id
  if(box.uncertain)msg('The click was ambiguous. I selected a region instead; refine by drawing a tight box if needed.')
  rebuild();await trackObject(o,box,t)
}
canvas.addEventListener('pointerdown',e=>{if(!loaded||tracking||exporting)return;video.pause();canvas.setPointerCapture(e.pointerId);drag={start:localPoint(e),end:null}})
canvas.addEventListener('pointermove',e=>{if(!drag)return;drag.end=localPoint(e);render()})
canvas.addEventListener('pointerup',e=>{if(!drag)return;const a=drag.start,b=localPoint(e);drag=null;render();choose(a,b)})
canvas.addEventListener('pointercancel',()=>{drag=null;render()})
$('file').onchange=e=>{load(e.target.files[0]);e.target.value=''}
$('upload').onclick=$('emptyUpload').onclick=()=>$('file').click()
stage.addEventListener('dragover',e=>{e.preventDefault();stage.classList.add('drag')});stage.addEventListener('dragleave',()=>stage.classList.remove('drag'));stage.addEventListener('drop',e=>{e.preventDefault();stage.classList.remove('drag');load(e.dataTransfer.files[0])})
$('add').onclick=()=>{selection='new';video.pause();refreshUI();status('Click a new object or draw a region.')}
$('correct').onclick=()=>{selection='correct';video.pause();refreshUI();status('Select the same object on a clearer frame.')}
$('cancelTrack').onclick=()=>{canceled=true;depthReject?.(Error('Depth estimation canceled'))}
function estimate(frame,box){
  const w=Math.max(8,Math.round(frame.videoWidth*23/Math.max(frame.videoWidth,frame.videoHeight)))*14,h=Math.max(8,Math.round(frame.videoHeight*23/Math.max(frame.videoWidth,frame.videoHeight)))*14
  const c=document.createElement('canvas');c.width=w;c.height=h;const cx=c.getContext('2d');cx.drawImage(frame,0,0,w,h);const pixels=cx.getImageData(0,0,w,h).data
  depthWorker??=new Worker(location.pathname.startsWith('/4dedit')?'/buddy3d/depth.js':'../buddy3d/depth.js')
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>finish(null,Error('Depth model timed out.')),120000)
    function finish(data,error){clearTimeout(timer);depthReject=null;if(depthWorker){depthWorker.onmessage=null;depthWorker.onerror=null}if(error)reject(error);else resolve(sampleRelativeDepth(data.map,data.width,data.height,box))}
    depthReject=err=>finish(null,err)
    depthWorker.onerror=()=>finish(null,Error('Depth model could not start on this device.'))
    depthWorker.onmessage=({data})=>{if(data.status){$('processingText').textContent=data.status;return}if(data.error||!data.map){finish(null,Error(data.error||'Depth map unavailable'));return}finish(data)}
    depthWorker.postMessage({width:w,height:h,pixels},[pixels.buffer])
  })
}
$('depth').onclick=async()=>{
  const o=current();if(!o||tracking||exporting)return
  tracking=true;canceled=false;video.pause();$('processing').hidden=false;$('progress').value=0;$('processingText').textContent='Loading local depth model (first use downloads models)…';refreshUI()
  const keys=o.keys.filter(k=>k.confidence>=.4),anchors=[]
  try{
    if(!keys.length)throw Error('Refine the object track first.')
    const n=Math.min(5,keys.length)
    for(let i=0;i<n;i++){if(canceled)throw Error('Depth estimation canceled');const k=keys[Math.round(i*(keys.length-1)/Math.max(1,n-1))];await seek(tracker,k.time);const depth=await estimate(tracker,k);anchors.push({time:k.time,depth});$('progress').value=(i+1)/n}
    o.keys=o.keys.map(k=>{const i=anchors.findIndex(a=>a.time>=k.time);let depth=i===0?anchors[0].depth:i<0?anchors.at(-1).depth:anchors[i-1].depth+(anchors[i].depth-anchors[i-1].depth)*(k.time-anchors[i-1].time)/(anchors[i].time-anchors[i-1].time);return {...k,depth:round(depth)}})
    msg('Estimated relative depth at '+anchors.length+' video times with the on-device Buddy3D neural depth model. Open Space + time to explore the depth track.')
    status('Relative depth track created');switchMode('space')
  }catch(e){msg(e.message+' Relative depth was left unchanged.','buddy',true)}
  finally{depthWorker?.terminate();depthWorker=null;depthReject=null;tracking=false;$('processing').hidden=true;rebuild()}
}
$('play').onclick=()=>{if(video.paused){if(video.currentTime>=duration-.02)video.currentTime=0;video.play().catch(e=>status(e.message))}else video.pause()}
video.addEventListener('play',()=>{$('play').textContent='Ⅱ';$('play').setAttribute('aria-label','Pause');cancelAnimationFrame(raf);loop()})
video.addEventListener('pause',()=>{$('play').textContent='▶';$('play').setAttribute('aria-label','Play');cancelAnimationFrame(raf);render()})
video.addEventListener('seeked',render);video.addEventListener('loadeddata',render);video.addEventListener('ended',render)
$('scrub').oninput=e=>{video.currentTime=Number(e.target.value);render()}
$('mute').onclick=()=>{video.muted=!video.muted;if(audioOutput)audioOutput.gain.value=video.muted?0:1;$('mute').textContent=video.muted?'×♪':'♪';$('mute').setAttribute('aria-label',video.muted?'Unmute video':'Mute video')}
$('viewFlat').onclick=()=>switchMode('video');$('viewSpace').onclick=()=>switchMode('space')
space.addEventListener('pointerdown',e=>{space.setPointerCapture(e.pointerId);orbitDrag={x:e.clientX,start:orbit}});space.addEventListener('pointermove',e=>{if(!orbitDrag)return;orbit=clamp(orbitDrag.start+(e.clientX-orbitDrag.x)/space.clientWidth*3,-1,1);render()});space.addEventListener('pointerup',()=>{orbitDrag=null});space.addEventListener('pointercancel',()=>{orbitDrag=null})
function switchMode(m){mode=m;canvas.hidden=!loaded||m==='space';space.hidden=!loaded||m==='video';$('viewFlat').setAttribute('aria-pressed',String(m==='video'));$('viewSpace').setAttribute('aria-pressed',String(m==='space'));refreshUI();render()}
$('compose').onsubmit=e=>{e.preventDefault();const p=$('prompt').value.trim();if(!p)return;if(tracking||exporting){status('Wait until tracking or export finishes.');return}const o=current();msg(p,'user');$('prompt').value='';if(!o){msg('Select an object in the video first.','buddy',true);return}
  try{const effect=interpretVideoEdit(p,{label:o.id,duration});if(effect.action==='undo'){o.effects.pop();msg('Removed the last edit on '+o.name+'.')}else{if(o.effects.length>=20)throw Error('Remove an existing effect first.');o.effects.push(effect);msg('Applied '+effect.effect+' to '+o.name+' from '+effect.start.toFixed(1)+' to '+effect.end.toFixed(1)+' seconds.'+(effect.effect==='depth'?' Open Space + time to see the relative layer change.':''))}rebuild()}catch(e){msg(e.diagnostic?.message||e.message,'buddy',true)}
}
$('prompt').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();$('compose').requestSubmit()}})
for(const b of document.querySelectorAll('[data-prompt]'))b.onclick=()=>{$('prompt').value=b.dataset.prompt;$('prompt').focus()}
function applyProgram(s){
  if(!loaded||tracking||exporting)throw Error('Open a video and wait for tracking to finish.')
  const model=compileVideoEdit(s)
  if(Math.abs(model.duration-duration)>.001)throw Error('The proposal must use this video duration.')
  if(model.objects.size!==objects.length||[...model.objects.keys()].some(id=>!objects.some(o=>o.id===id)))throw Error('Select objects in the video before adding them to a program.')
  const replacement=objects.map(o=>{const n=model.objects.get(o.id);return {...o,name:n.name,keys:n.keys.map(({kind,label,...rest})=>rest),effects:n.effects}})
  if(replacement.some(o=>o.effects.length>20||o.keys.length>90))throw Error('Use at most 90 keys and 20 effects per object.')
  objects=replacement;title=model.title;rebuild();msg('Applied the reviewed Buddy Lang program.')
}
$('codeToggle').onclick=()=>{$('source').value=sourceText();$('codeStatus').textContent=loaded?'':'Open a video first.';$('codeDialog').showModal()}
$('applyCode').onclick=()=>{try{applyProgram($('source').value);$('codeStatus').textContent='Valid program applied.'}catch(e){$('codeStatus').textContent=e.message}}
$('copyCode').onclick=async()=>{try{await navigator.clipboard.writeText($('source').value);$('codeStatus').textContent='Copied.'}catch{$('source').select();$('codeStatus').textContent='Copy the selected source.'}}
$('downloadCode').onclick=()=>download(new Blob([$('source').value],{type:'text/plain'}),'scene.buddy')
$('agentToggle').onclick=()=>$('agentDialog').showModal()
async function requestPair(method='GET',body){const r=await fetch(pair.url,{method,headers:{Authorization:'Bearer '+pair.secret,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(4500)});if(!r.ok)throw Error('Pairing expired or the local agent is unavailable.');return method==='DELETE'?{}:r.json()}
function disconnect(){clearInterval(poll);pair=null;proposal=null;revision=0;$('proposal').hidden=true;$('shareSource').disabled=true;$('disconnect').disabled=true;$('pairStatus').textContent='Disconnected. Your video remains on this device.'}
$('pair').onclick=async()=>{try{const link=new URL($('pairLink').value.trim()),m=link.hash.match(/^#pair=(\d{1,5})\.([0-9a-f]{64})$/);if(link.origin!=='https://getbuddyai.app'||!['/buddy-lang/','/4dedit/','/4dedit'].includes(link.pathname)||!m||+m[1]<1024||+m[1]>65535)throw Error('Use the private link returned by buddy_connect.');pair={url:'http://127.0.0.1:'+m[1]+'/buddy',secret:m[2]};const r=await requestPair();revision=r.revision??0;$('pairLink').value='';$('pairStatus').textContent='Paired. Share the scene source when ready.';$('shareSource').disabled=false;$('disconnect').disabled=false;clearInterval(poll);poll=setInterval(async()=>{if(!pair)return;try{const data=await requestPair();if(data.revision>revision&&typeof data.proposal==='string'){revision=data.revision;proposal=data.proposal;$('proposalSource').value=proposal;$('proposal').hidden=false;$('pairStatus').textContent='An agent proposal is ready for review.';status('Agent proposal ready. Open Connect AI to review.')}}catch{disconnect()}},1600)}catch(e){disconnect();$('pairStatus').textContent=e.message}}
$('shareSource').onclick=async()=>{try{if(!loaded)throw Error('Open a video first.');await requestPair('POST',{source:'// Selected object: '+(active||'none')+'\n'+sourceText()});$('pairStatus').textContent='Scene source shared. Video frames stayed on your device.'}catch(e){$('pairStatus').textContent=e.message}}
$('disconnect').onclick=async()=>{try{if(pair)await requestPair('DELETE')}catch{}disconnect()}
$('rejectProposal').onclick=()=>{proposal=null;$('proposal').hidden=true;$('pairStatus').textContent='Proposal discarded.'}
$('applyProposal').onclick=()=>{try{applyProgram(proposal);proposal=null;$('proposal').hidden=true;$('pairStatus').textContent='Validated proposal applied.'}catch(e){$('pairStatus').textContent=e.message}}
$('export').onclick=async()=>{
  if(!loaded||tracking||exporting)return
  if(!canvas.captureStream||!window.MediaRecorder){status('This browser cannot export canvas video. Try desktop Chrome.');return}
  const priorTime=video.currentTime,priorMode=mode,priorMuted=video.muted
  exporting=true;video.pause();switchMode('video');refreshUI();$('processing').hidden=false;$('cancelTrack').hidden=true;$('processingText').textContent='Exporting video in real time…';$('progress').value=0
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
  finally{stream?.getTracks().filter(t=>t.kind==='video').forEach(t=>t.stop());sourceStream?.getTracks().forEach(t=>t.stop());if(audioDestination){audioSource?.disconnect(audioDestination);audioDestination.stream.getTracks().forEach(t=>t.stop());audioDestination=null}if(audioOutput)audioOutput.gain.value=priorMuted?0:1;exporting=false;video.muted=priorMuted;video.pause();await seek(video,priorTime).catch(()=>{});$('processing').hidden=true;$('cancelTrack').hidden=false;switchMode(priorMode);refreshUI();render()}
}
$('demo').onclick=async()=>{
  if(loaded||tracking)return
  $('demo').disabled=true;$('demo').textContent='Preparing sample…'
  try{const {sample}=await import('./sample.js');const bytes=Uint8Array.from(atob(sample.split(',')[1]), c=>c.charCodeAt(0));await load(new File([bytes],'Orb study.webm',{type:'video/webm'}))}
  catch(e){status(e.message)}
  finally{$('demo').disabled=false;$('demo').textContent='Try a sample instead'}
}
refreshUI()
