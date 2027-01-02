import { BuddyError, lines } from './syntax.js'

export const editEffects = ['recolor', 'blur', 'pixelate', 'brighten', 'darken', 'isolate', 'outline', 'depth']
export const transformEffects = ['move','scale','rotate']
const maxTime = 600
const idPattern = /^[a-zA-Z][a-zA-Z0-9_-]{0,31}$/
const colorPattern = /^#[0-9a-fA-F]{6}$/
const round = x => Math.round(x * 1000000) / 1000000
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x))

export function parseVideoEdit(source) {
  const result = [], objects = new Set(), times = new Map()
  let duration
  lines(source, ({take, peek, number, quoted, choice, fail}) => {
    const kind = take()
    const expect = word => {
      if (take() !== word) fail('E_FIELD', 'Expected ' + word)
    }
    const id = () => {
      const v = quoted(32)
      if (!idPattern.test(v)) fail('E_ID', 'Use a stable object ID such as object-1')
      return v
    }
    if (result.length >= 600) fail('E_LIMIT', 'Use at most 600 video edit nodes')
    if (!result.length) {
      if (kind !== 'videoedit') fail('E_KIND', 'Begin with videoedit')
      const label = quoted(96)
      expect('duration')
      duration = number('duration', 0.01, maxTime)
      result.push({kind, label, duration})
    } else if (kind === 'object') {
      const label = id()
      if (objects.has(label) || objects.size >= 12) fail('E_ID', 'Use unique IDs for up to 12 objects')
      objects.add(label)
      times.set(label, -1)
      expect('name')
      result.push({kind, label, name: quoted(96)})
    } else if (kind === 'key') {
      const label = id()
      if (!objects.has(label)) fail('E_ID', 'Declare the object before adding keys')
      expect('at')
      const time = number('time', 0, duration)
      if (time <= times.get(label)) fail('E_TIME', 'Object keys must have increasing times')
      times.set(label,time)
      expect('box')
      const x = number('x',0,1), y = number('y',0,1), width = number('width',0.005,1), height = number('height',0.005,1)
      if (x + width > 1.000001 || y + height > 1.000001) fail('E_BOUNDS', 'Object box must fit within the frame')
      expect('depth')
      const depth = number('depth',0,1)
      expect('confidence')
      const confidence = number('confidence',0,1)
      result.push({kind,label,time,x,y,width,height,depth,confidence})
    } else if (kind === 'effect') {
      const label = id()
      if (!objects.has(label)) fail('E_ID', 'Declare the object before editing')
      expect('from')
      const start = number('start',0,duration)
      expect('to')
      const end = number('end',0,duration)
      if (end <= start) fail('E_TIME','Effect must end after it starts')
      const effect = choice('effect',editEffects)
      expect('amount')
      const amount = number('amount',0,1)
      expect('color')
      const color = quoted(7)
      if (!colorPattern.test(color)) fail('E_COLOR','Use a six-digit hex color')
      result.push({kind,label,start,end,effect,amount,color})
    } else if(kind==='transform') {
      const label=id()
      if(!objects.has(label))fail('E_ID','Declare the object before editing')
      expect('from');const start=number('start',0,duration);expect('to');const end=number('end',0,duration)
      if(end<=start)fail('E_TIME','Transform must end after it starts')
      const effect=choice('transform',transformEffects)
      expect('offset');const dx=number('dx',-1,1),dy=number('dy',-1,1)
      expect('scale');const scale=number('scale',.25,3)
      expect('rotation');const rotation=number('rotation',-180,180)
      result.push({kind,label,start,end,effect,dx,dy,scale,rotation})
    } else fail('E_KIND','Expected object, key, effect or transform')
    if (peek()) fail('E_TRAILING','Unexpected text at end of line')
  })
  if (!result.length) throw new BuddyError('E_KIND','Expected videoedit declaration')
  if ([...times.values()].some(t => t < 0)) throw new BuddyError('E_TIME','Each object needs at least one key')
  return result
}

export function videoEditLine(n) {
  const q = JSON.stringify
  switch(n.kind) {
    case 'videoedit': return 'videoedit ' + q(n.label) + ' duration ' + round(n.duration) + '\n'
    case 'object': return 'object ' + q(n.label) + ' name ' + q(n.name) + '\n'
    case 'key': return 'key ' + q(n.label) + ' at ' + round(n.time) + ' box ' + [n.x,n.y,n.width,n.height].map(round).join(' ') + ' depth ' + round(n.depth) + ' confidence ' + round(n.confidence) + '\n'
    case 'effect': return 'effect ' + q(n.label) + ' from ' + round(n.start) + ' to ' + round(n.end) + ' ' + n.effect + ' amount ' + round(n.amount) + ' color ' + q(n.color) + '\n'
    case 'transform': return 'transform '+q(n.label)+' from '+round(n.start)+' to '+round(n.end)+' '+n.effect+' offset '+round(n.dx)+' '+round(n.dy)+' scale '+round(n.scale)+' rotation '+round(n.rotation)+'\n'
    default: throw new BuddyError('E_KIND','Unknown video edit node')
  }
}

export function compileVideoEdit(source) {
  const nodes = parseVideoEdit(source), objects = new Map()
  for(const n of nodes.slice(1)) {
    if(n.kind==='object') objects.set(n.label,{...n,keys:[],effects:[]})
    else if(n.kind==='key') objects.get(n.label).keys.push(n)
    else objects.get(n.label).effects.push(n)
  }
  const activeEffects=(o,t)=>[...new Map(o.effects.filter(e=>t>=e.start&&t<=e.end).map(e=>[e.effect,e])).values()]
  const sample=(id,t)=>{
    const o=objects.get(id)
    if(!o || !Number.isFinite(t) || t < o.keys[0].time-0.001 || t > o.keys.at(-1).time+0.001) return null
    const a=o.keys
    let i=a.findIndex(k=>k.time>=t)
    if(i<=0) return {...(i===0?a[0]:a.at(-1)), effects:activeEffects(o,t)}
    const p=a[i-1],q=a[i],f=clamp((t-p.time)/(q.time-p.time))
    const state={...p}
    for(const k of ['x','y','width','height','depth'])state[k]=p[k]+(q[k]-p[k])*f
    state.confidence=Math.min(p.confidence,q.confidence)
    return {...state,effects:activeEffects(o,t)}
  }
  return {title:nodes[0].label,duration:nodes[0].duration,objects,sample,nodes}
}

const colors={red:'#c82f3d',blue:'#2766d7',green:'#22935c',yellow:'#e5c93b',purple:'#8055d4',pink:'#e987ae',orange:'#e98e43',white:'#f4f4f4',black:'#202026',cyan:'#39ccd8',teal:'#269a98',silver:'#b1b7bf',gold:'#dca44b',navy:'#142a60',lime:'#8fc63c',magenta:'#d93ea8',crimson:'#ad1743',turquoise:'#35b9b6',violet:'#7552bf',gray:'#82838b',grey:'#82838b'}
export function interpretVideoEdit(prompt, {label,duration,start=0,end=duration,intent}) {
  if(typeof prompt!=='string'||prompt.length>1000||!idPattern.test(label)||!Number.isFinite(duration)||duration<=0||duration>600)throw new BuddyError('E_INPUT','Select an object and enter a short editing command')
  const p=prompt.toLowerCase().trim()
  const window = p.match(/(?:from|between)\s+(\d+(?:\.\d+)?)\s*(?:s|sec(?:onds?)?)?\s+(?:to|and|until)\s+(\d+(?:\.\d+)?)\s*(?:s|sec(?:onds?)?)?/)
  if(window){start=Number(window[1]);end=Number(window[2])}
  else if(/\b(entire (?:clip|video|lifetime)|whole (?:clip|video|lifetime)|throughout|from the beginning|all frames)\b/.test(p)){start=0;end=duration}
  else {const anchor=p.match(/(?:from|at|after)\s+(\d+(?:\.\d+)?)\s*(?:s|sec(?:onds?)?)\b/);if(anchor)start=Number(anchor[1])}
  if(intent==='undo'||intent===undefined&&/\b(undo|remove (?:the )?last edit)\b/.test(p))return {action:'undo'}
  if(intent==='reset'||intent===undefined&&/\b(reset|clear effects?)\b/.test(p))return {action:'reset'}
  if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end>duration+0.000001||end<=start)throw new BuddyError('E_TIME','Choose a time range within the clip')
  if(/\b(remove|erase|delete|replace|change shape|generate)\b/.test(p)&&!(intent==='isolate'&&/\b(background|surroundings|everything else|other objects)\b/.test(p)))throw new BuddyError('E_UNSUPPORTED','Generative object removal and replacement are not available in this local editor')
  const hex=p.match(/#[0-9a-f]{6}\b/)?.[0]
  const named=Object.keys(colors).find(c=>new RegExp('\\b'+c+'\\b').test(p))
  const color=hex||colors[named]||'#64c6ff'
  let effect=intent
  if(effect==='unsupported')throw new BuddyError('E_UNSUPPORTED','The editing model is unsure. Try a specific change such as recolor, blur, move, resize or rotate.')
  if(effect==='move'||effect==='scale'||effect==='rotate'){
    const pct=p.match(/(\d+(?:\.\d+)?)\s*%/),degrees=p.match(/(-?\d+(?:\.\d+)?)\s*(?:deg(?:rees?)?|°)/),factor=p.match(/(\d+(?:\.\d+)?)\s*(?:x|times)\b/)
    let dx=0,dy=0,scale=1,rotation=0
    if(effect==='move'){
      const amount=pct?clamp(+pct[1]/100,0,1):.15
      if(/\b(left|west)\b/.test(p))dx=-amount
      if(/\b(right|east)\b/.test(p))dx=amount
      if(/\b(up|upward|higher|north)\b/.test(p))dy=-amount
      if(/\b(down|downward|lower|south)\b/.test(p))dy=amount
      if(dx===0&&dy===0)throw new BuddyError('E_INPUT','Which direction? Try move it left 15%.')
    }else if(effect==='scale'){
      const smaller=/\b(smaller|shrink|reduce|decrease|scale down)\b/.test(p)
      scale=clamp(/\b(twice|double)\b/.test(p)?2:/\b(half|halve)\b/.test(p)?.5:factor?+factor[1]:pct?(smaller?1-+pct[1]/100:1+ +pct[1]/100):smaller?.7:1.3,.25,3)
    }else{
      rotation=clamp(degrees?+degrees[1]:15,-180,180)
      if(/counterclockwise|anticlockwise|rotate left|turn left/.test(p))rotation=-Math.abs(rotation)
    }
    return {kind:'transform',label,start:round(start),end:round(end),effect,dx:round(dx),dy:round(dy),scale:round(scale),rotation:round(rotation)}
  }
  if(effect!==undefined&&!editEffects.includes(effect))throw new BuddyError('E_UNSUPPORTED','The editing model could not identify a supported change.')
  if(effect===undefined){
  if(/\b(pixelate|mosaic|censor)\b/.test(p))effect='pixelate'
  else if(/\b(blur|soften)\b/.test(p))effect='blur'
  else if(/\b(brighten|lighter|bright)\b/.test(p))effect='brighten'
  else if(/\b(darken|darker|dim)\b/.test(p))effect='darken'
  else if(/\b(isolate|solo|focus)\b/.test(p))effect='isolate'
  else if(/\b(outline|highlight)\b/.test(p))effect='outline'
  else if(/\b(depth|closer|farther|forward|backward|lift)\b/.test(p))effect='depth'
  else if((hex||named)&&/\b(make|colour|color|recolor|recolour|turn|change|tint|paint)\b/.test(p))effect='recolor'
  else throw new BuddyError('E_UNSUPPORTED','Try recolor blue, blur, pixelate, brighten, darken, isolate, outline or depth')
  }
  if(effect==='recolor'&&!hex&&!named)throw new BuddyError('E_INPUT','Which color should I use? Try make it blue or #2766d7.')
  const pct=p.match(/(\d+(?:\.\d+)?)\s*%/)
  const amount=pct?clamp(+pct[1]/100):effect==='depth'?(/farther|backward/.test(p)?.1:1):effect==='recolor'?.8:effect==='isolate'?1:.7
  return {kind:'effect',label,start:round(start),end:round(end),effect,amount,color}
}

export function sampleRelativeDepth(map,width,height,box) {
  if(!(map instanceof Uint8Array)||width*height!==map.length||width<1||height<1)throw new BuddyError('E_DEPTH','Invalid relative depth map')
  const x0=Math.max(0,Math.floor((box.x+box.width*.2)*width)),x1=Math.min(width-1,Math.ceil((box.x+box.width*.8)*width))
  const y0=Math.max(0,Math.floor((box.y+box.height*.2)*height)),y1=Math.min(height-1,Math.ceil((box.y+box.height*.8)*height))
  const values=[]
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)values.push(map[y*width+x])
  if(!values.length)throw new BuddyError('E_DEPTH','Object is outside the depth map')
  values.sort((a,b)=>a-b)
  return round(values[Math.floor(values.length/2)]/255)
}

export async function finalizeWebm(blob,seconds) {
  if(!Number.isFinite(seconds)||seconds<=0||blob.size<40||blob.type&&!blob.type.includes('webm'))return blob
  const bytes=new Uint8Array(await blob.slice(0,Math.min(blob.size,262144)).arrayBuffer())
  function vint(at,identifier=false) {
    if(at>=bytes.length||!bytes[at])return null
    let width=1,mask=128
    while(!(bytes[at]&mask)&&width<8){width++;mask>>=1}
    if(at+width>bytes.length||identifier&&width>4)return null
    let value=identifier?bytes[at]:bytes[at]&(mask-1),unknown=!identifier&&(bytes[at]&(mask-1))===mask-1
    for(let i=1;i<width;i++){value=value*256+bytes[at+i];unknown=unknown&&bytes[at+i]===255}
    return {value,width,unknown}
  }
  function element(at){
    const id=vint(at,true),size=id&&vint(at+id.width)
    return size?{at,id:id.value,idWidth:id.width,size:size.value,sizeWidth:size.width,unknown:size.unknown,start:at+id.width+size.width,end:at+id.width+size.width+size.value}:null
  }
  const header=element(0),segment=header&&!header.unknown&&element(header.end)
  if(!segment||segment.id!==0x18538067||!segment.unknown)return blob
  for(let at=segment.start;at<bytes.length;){
    const e=element(at)
    if(!e||e.unknown||e.end>bytes.length||e.id===0x114d9b74||e.id===0x1f43b675)return blob
    if(e.id!==0x1549a966){at=e.end;continue}
    let scale=1000000
    for(let p=e.start;p<e.end;){
      const n=element(p)
      if(!n||n.unknown||n.end>e.end)return blob
      if(n.id===0x4489)return blob
      if(n.id===0x2ad7b1){scale=0;for(let i=n.start;i<n.end;i++)scale=scale*256+bytes[i]}
      p=n.end
    }
    if(!Number.isFinite(scale)||scale<=0)return blob
    const field=new Uint8Array(11);field.set([0x44,0x89,0x88]);new DataView(field.buffer).setFloat64(3,seconds*1e9/scale,false)
    const size=e.size+field.length
    let width=e.sizeWidth
    while(size>=2**(7*width)-1)width++
    if(width>6)return blob
    const encoded=new Uint8Array(width)
    let v=size+2**(7*width)
    for(let i=width-1;i>=0;i--){encoded[i]=v%256;v=Math.floor(v/256)}
    return new Blob([blob.slice(0,e.at+e.idWidth),encoded,blob.slice(e.start,e.end),field,blob.slice(e.end)],{type:blob.type||'video/webm'})
  }
  return blob
}
