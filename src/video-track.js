const clamp = (v,lo,hi)=>Math.max(lo,Math.min(hi,v))
const dist = (d,i,c)=>Math.sqrt((d[i]-c[0])**2+(d[i+1]-c[1])**2+(d[i+2]-c[2])**2)
const rgba = (frame,x,y)=>4*(clamp(Math.round(y),0,frame.height-1)*frame.width+clamp(Math.round(x),0,frame.width-1))
const boxPixels=(f,b)=>({x:Math.round(b.x*f.width),y:Math.round(b.y*f.height),w:Math.max(1,Math.round(b.width*f.width)),h:Math.max(1,Math.round(b.height*f.height))})
const normalized=(f,x,y,w,h)=>({x:x/f.width,y:y/f.height,width:w/f.width,height:h/f.height})
const validFrame=f=>f&&Number.isInteger(f.width)&&Number.isInteger(f.height)&&f.width>1&&f.height>1&&f.data?.length===f.width*f.height*4

export function selectRegion(frame,nx,ny,tolerance=75) {
  if(!validFrame(frame)||!Number.isFinite(nx)||!Number.isFinite(ny))throw Error('Invalid frame or selection')
  const {data,width:w,height:h}=frame,x=clamp(Math.round(nx*w),0,w-1),y=clamp(Math.round(ny*h),0,h-1)
  const seed=y*w+x,rgb=[data[seed*4],data[seed*4+1],data[seed*4+2]]
  const mask=new Uint8Array(w*h),queue=new Int32Array(w*h)
  mask[seed]=1;queue[0]=seed
  let left=0,right=1,minX=x,maxX=x,minY=y,maxY=y
  while(left<right&&right<Math.round(w*h*.52)) {
    const i=queue[left++], px=i%w,py=Math.floor(i/w)
    minX=Math.min(minX,px);maxX=Math.max(maxX,px);minY=Math.min(minY,py);maxY=Math.max(maxY,py)
    for(const j of [px?i-1:-1,px<w-1?i+1:-1,py?i-w:-1,py<h-1?i+w:-1]) {
      if(j<0||mask[j])continue
      mask[j]=2
      if(dist(data,j*4,rgb)<=tolerance){mask[j]=1;queue[right++]=j}
    }
  }
  if(right<10||right>=w*h*.5||(maxX-minX+1)*(maxY-minY+1)>w*h*.65) {
    const bw=Math.max(12,Math.round(w*.18)),bh=Math.max(12,Math.round(h*.22)),sx=clamp(x-Math.round(bw/2),0,w-bw),sy=clamp(y-Math.round(bh/2),0,h-bh)
    return {...normalized(frame,sx,sy,bw,bh),rgb,tolerance,mode:'box',uncertain:true}
  }
  minX=Math.max(0,minX-2);maxX=Math.min(w-1,maxX+2);minY=Math.max(0,minY-2);maxY=Math.min(h-1,maxY+2)
  return {...normalized(frame,minX,minY,maxX-minX+1,maxY-minY+1),rgb,tolerance,mode:'color',uncertain:false}
}

export function makeTemplate(frame,box) {
  if(!validFrame(frame))throw Error('Invalid tracking frame')
  const b=boxPixels(frame,box),samples=[]
  for(let iy=-1;iy<=9;iy++)for(let ix=-1;ix<=9;ix++) {
    const u=(ix+.5)/9,v=(iy+.5)/9,at=rgba(frame,b.x+b.w*u,b.y+b.h*v)
    samples.push([u,v,frame.data[at],frame.data[at+1],frame.data[at+2]])
  }
  return {samples,width:b.w,height:b.h,frameWidth:frame.width,frameHeight:frame.height}
}

export function trackRegion(frame,template,previous,{search=.13,velocity=[0,0]}={}) {
  if(!validFrame(frame))throw Error('Invalid tracking frame')
  const b=boxPixels(frame,previous),d=frame.data,w=frame.width,h=frame.height
  const cx=b.x+b.w/2+velocity[0]*w,cy=b.y+b.h/2+velocity[1]*h
  const radius=Math.max(8,Math.round(Math.min(w,h)*search)),step=Math.max(2,Math.round(Math.min(w,h)/46))
  let best=null
  function measure(x,y,bw,bh,scalePenalty=0) {
    if(x<0||y<0||x+bw>w||y+bh>h)return
    let score=0
    for(const [u,v,r,g,bl] of template.samples) {
      const i=rgba(frame,x+bw*u,y+bh*v)
      score+=Math.abs(d[i]-r)+Math.abs(d[i+1]-g)+Math.abs(d[i+2]-bl)
    }
    score/=template.samples.length*3*255
    score+=.018*Math.hypot(x+bw/2-cx,y+bh/2-cy)/radius+scalePenalty
    if(!best||score<best.score)best={x,y,bw,bh,score}
  }
  for(const scale of [1,.9,1.1]) {
    const bw=Math.round(b.w*scale),bh=Math.round(b.h*scale)
    if(bw<4||bh<4)continue
    for(let dy=-step*Math.floor(radius/step);dy<=radius;dy+=step)for(let dx=-step*Math.floor(radius/step);dx<=radius;dx+=step)
      measure(Math.round(cx+dx-bw/2),Math.round(cy+dy-bh/2),bw,bh,Math.abs(scale-1)*.016)
  }
  if(!best)return {...previous,confidence:0}
  const a={...best}
  for(let dy=-step;dy<=step;dy++)for(let dx=-step;dx<=step;dx++)measure(a.x+dx,a.y+dy,a.bw,a.bh)
  const confidence=clamp(1-best.score*4,0,1)
  return {...normalized(frame,best.x,best.y,best.bw,best.bh),confidence}
}

export function maskRegion(frame,box,appearance) {
  const {width:w,height:h,data}=frame, mask=new Uint8Array(w*h)
  const b=boxPixels(frame,box), x0=clamp(b.x,0,w),y0=clamp(b.y,0,h),x1=clamp(b.x+b.w,0,w),y1=clamp(b.y+b.h,0,h)
  if(appearance?.alpha){
    const {alpha,mw,mh}=appearance
    for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)mask[y*w+x]=alpha[Math.floor((y-b.y)*mh/b.h)*mw+Math.floor((x-b.x)*mw/b.w)]
    return mask
  }
  const feather=Math.max(1,Math.min(b.w,b.h)*.055)
  for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++) {
    const i=y*w+x
    const edge=clamp(Math.min(x-x0,y-y0,x1-1-x,y1-1-y)/feather,0,1)
    const similarity=appearance?.mode==='color'?clamp((appearance.tolerance+18-dist(data,i*4,appearance.rgb))/30,0,1):1
    mask[i]=Math.round(255*edge*similarity)
  }
  return mask
}

export function paintPixels(frame,mask,effect) {
  if(!validFrame(frame)||mask.length!==frame.width*frame.height)throw Error('Invalid edit mask')
  const {data,width:w,height:h}=frame,src=new Uint8ClampedArray(data)
  const amount=effect.amount, type=effect.effect
  const rgb=effect.color.match(/\w\w/g).map(x=>parseInt(x,16))
  const radius=Math.max(2,Math.round(Math.min(w,h)*(.012+.045*amount)))
  for(let y=0;y<h;y++)for(let x=0;x<w;x++) {
    const i=y*w+x,m=mask[i]/255,p=i*4
    let a=m*amount
    if(type==='isolate')a=(1-m)*amount*.85
    if(a<.001||type==='depth')continue
    if(type==='outline'){
      const inner=x>0&&y>0&&x<w-1&&y<h-1?Math.min(mask[i-1],mask[i+1],mask[i-w],mask[i+w])/255:0
      a=(m-inner)*amount
    }
    for(let c=0;c<3;c++) {
      let target=src[p+c]
      if(type==='recolor') {
        const l=(src[p]*.299+src[p+1]*.587+src[p+2]*.114)/255
        target=clamp(rgb[c]*(.4+l*.95),0,255)
      } else if(type==='brighten')target=src[p+c]+(255-src[p+c])*.65
      else if(type==='darken'||type==='isolate')target=src[p+c]*.25
      else if(type==='outline')target=rgb[c]
      else if(type==='pixelate'){
        const k=radius*2,at=rgba(frame,Math.floor(x/k)*k+k/2,Math.floor(y/k)*k+k/2)
        target=src[at+c]
      }else if(type==='blur'){
        let sum=0,n=0
        for(const dy of [-radius,0,radius])for(const dx of [-radius,0,radius]){sum+=src[rgba(frame,x+dx,y+dy)+c];n++}
        target=sum/n
      }
      data[p+c]=src[p+c]*(1-a)+target*a
    }
  }
  return frame
}

// Keep only the connected foreground under the pointer. A drag narrows
// the inference crop and takes its largest component, including hollow cups.
export function subjectComponent(map,point,crop,manual=false){
  const n=320, seen=new Uint8Array(n*n), queue=new Int32Array(n*n)
  let best=null
  for(let i=0;i<map.length;i++){
    if(seen[i]||map[i]<128)continue
    let count=1,left=n,right=0,top=n,bottom=0,hit=false
    queue[0]=i;seen[i]=1
    for(let k=0;k<count;k++){
      const p=queue[k],x=p%n,y=p/n|0
      if(Math.abs(x-point.x*n)<3&&Math.abs(y-point.y*n)<3)hit=true
      left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y)
      for(const j of [x?p-1:-1,x<n-1?p+1:-1,p-n,p+n]){
        if(!seen[j]&&map[j]>=128){seen[j]=1;queue[count++]=j}
      }
    }
    if((!manual&&!hit)||count<100||count>n*n*.9||count<=(best?.count||0))continue
    const mw=right-left+1,mh=bottom-top+1,alpha=new Uint8Array(mw*mh)
    for(let k=0;k<count;k++){
      const p=queue[k];alpha[(Math.floor(p/n)-top)*mw+p%n-left]=map[p]
    }
    best={count,mw,mh,alpha,mode:'subject',x:crop.x+left/n*crop.width,y:crop.y+top/n*crop.height,width:mw/n*crop.width,height:mh/n*crop.height}
  }
  return best
}

// Accept a fast connected-color proposal only when it is enclosed by a
// consistent, contrasting background. Multicolored scenes use the model.
export function separated(frame,b){
  if(!b||b.uncertain||b.width*b.height>.15||Math.min(b.width,b.height)<.04)return false
  const {x,y,w,h}=boxPixels(frame,b),d=frame.data
  if(x<3||y<3||x+w+3>=frame.width||y+h+3>=frame.height)return false
  const start=rgba(frame,x-2,y-2),bg=d.slice(start,start+3)
  let total=0,good=0,inside=0
  for(let j=-2;j<h+2;j++)for(let i=-2;i<w+2;i++){
    const at=rgba(frame,x+i,y+j)
    if(i>=0&&j>=0&&i<w&&j<h){if(dist(d,at,b.rgb)<b.tolerance)inside++}
    else{
      total++
      if(dist(d,at,bg)<70&&dist(d,at,b.rgb)>110)good++
    }
  }
  return good>total*.92&&inside>w*h*.52
}
