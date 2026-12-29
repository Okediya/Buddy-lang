// Analytic studio lighting. Light cards live in world space and move across the
// highlight as the camera rotates. No baked environment map or image textures.
export const galleryShader = `
 in vec3 vWorld;
 uniform float mode;
 uniform vec3 style;
 uniform float lamps;
 float band(float v,float h,float w,float blur){
    return 1.-smoothstep(w,w+blur,abs(v-h));
 }
 vec3 lightroom(vec3 r, vec3 p, float rough){
    vec3 v=normalize(r+p*.115);
    float h=v.y, soft=.019+rough*rough*.52;
    vec3 base=vec3(.006,.008,.012)+vec3(.041,.063,.104)*smoothstep(.01,.85,h);
    base+=vec3(.31,.35,.43)*exp(-abs(h-.07)*7.)*(.18+.82*smoothstep(-.75,.2,v.x));
    base+=vec3(.095,.11,.129)*smoothstep(.03,.47,-h);
    vec3 l=normalize(vec3(v.x*.85+v.z*.526,v.y,v.z*.85-v.x*.526));
    // The long ceiling strips have a bright rim and a feathered falloff.
    float a=band(l.x,-.38,.174,soft)*smoothstep(.05,.46,h)*smoothstep(-.91,-.59,l.z);
    float b=band(l.x,.46,.108,soft)*smoothstep(.04,.31,h)*smoothstep(-.65,-.44,l.z);
    float c=band(l.z,-.66,.115,soft)*smoothstep(.045,.44,h);
    float d=band(l.z,-.857,.006,soft*.7)*smoothstep(.07,.29,h);
    float panel=band(h,.293,.113,soft)*smoothstep(.43,.72,-l.x);
    float rail=band(h,.228,.011,soft)*smoothstep(.62,.83,l.x);
    float strip=band(h,.109,.014,soft)*smoothstep(.52,.69,l.z);
    float wash=smoothstep(-.4,.45,l.x)*exp(-abs(h-.34)*6.);
    a*=.055+.945*exp(-abs(l.x+.208)*13.);
    b*=.074+.926*exp(-abs(l.x-.354)*10.);
    c*=.072+.928*exp(-abs(l.z+.555)*11.);
    return base+vec3(.87,.93,1.)*(a*4.4+b*3.8+c*5.6+d*2.1+panel*1.48+rail*2.5+strip*2.35+wash*.4)
      +vec3(1.,.86,.67)*band(l.x,.22,.19,soft+.13)*smoothstep(.36,.77,l.z)*smoothstep(.04,.45,h)*1.06;
 }
 vec3 tone(vec3 c){return clamp(c*(2.51*c+.03)/(c*(2.43*c+.59)+.14),0.,1.);}
 vec3 shadeStudio(vec3 N,vec3 V,vec3 p,vec2 uv,vec3 tint,float r,float kind){
   vec3 R=reflect(-V,N);
   float fres=pow(1.-clamp(dot(V,N),0.,1.),4.);
   vec3 env=lightroom(R,p,r)*light;
   float nl=max(0.,dot(N,normalize(vec3(.32,.88,.55))));
   float nk=max(0.,dot(N,normalize(vec3(-.6,.54,-.6))));
   float ao=.25+.75*smoothstep(.02,.68,p.y);
   float sky=.095+.71*smoothstep(-.48,1.,N.y)+.45*nl+.25*nk;
   vec3 base=sky*tint*light;
   vec3 color=base+env*(.036+fres*.22)*(1.-r);
   if(kind==1.){
     float grain=cellNoise(gl_FragCoord.xy)-.5;
     float vertical=smoothstep(-.34,.72,N.y);
     vec3 flake=tint*(.05+.57*vertical*vertical+.34*nl+.28*nk);
     color=(flake*light+env*tint*.48)*(1.+grain*.066)+env*(.038+.58*fres);
     color*=.78+.22*smoothstep(.06,.48,p.y);
   }
   if(kind==2.)color=tint*(.32+.17*sky)+env*(.05+.218*fres);
   if(kind==3.){
     float weave=sin(840.*uv.x+390.*uv.y)*sin(270.*uv.y-630.*uv.x);
     color=base*(.42+.15*weave)+env*(.018+.11*fres);
   }
   if(kind==4.)color=base*1.12+env*(.02+fres*.068)*.72;
   if(kind==5.)color=tint*(.12*sky+env*.68)+env*(.045+.25*fres);
   if(kind==6.)return lamps>.5?tone(tint*(2.+glow*4.)):vec3(.018,.024,.028)+env*.04;
   return tone(color*ao+tint*glow);
 }`

const floorShader = `
 in vec2 screen;
 uniform mat4 modelViewMatrix;
 uniform vec3 eye, lens, tint;
 uniform sampler2D reflection, occlusion;
 uniform float area,ortho;
 float shadow(vec2 p,float mip){return textureLod(occlusion,p,mip).r;}
 void main(){
   vec2 q=(screen-.5)*2.;
   q.y-=lens.z;
   vec3 view=vec3(q.x*lens.x,q.y*lens.y,-1.);
   mat3 inv=transpose(mat3(modelViewMatrix));
   vec3 ray=inv*mix(view,vec3(0.,0.,-1.),ortho);
   vec3 pos=eye+ortho*(inv*vec3(view.xy,0.));
   float t=-pos.y/min(-.0001,ray.y);
   vec3 hit=pos+ray*t;
   float dist=length(hit.xz);
   float edge=smoothstep(.0,.99,screen.y);
   vec3 bg=tint*mix(1.35,.028,edge)+vec3(.017,.021,.03);
   vec3 ground=tint*(.45+.53*exp(-.10*dist*dist))+.027;
   ground+=vec3(.26,.28,.33)*exp(-.105*dot(hit.xz+vec2(2.,1.),hit.xz+vec2(2.,1.)));
   vec2 uv=hit.xz/(2.*area)+.5;
   float ao=clamp(shadow(uv,2.4)*.2+shadow(uv,3.2)*.41+shadow(uv,4.8)*.61+shadow(uv,5.7)*.41,0.,1.);
   float contact=shadow(uv,2.1);
   ground*=mix(1.,.076,ao)*mix(1.,.24,contact);
   vec4 bounce=textureLod(reflection,screen,2.4);
   ground=mix(ground,bounce.rgb,.21*bounce.a*(1.-ao));
   vec3 color=mix(ground,bg,smoothstep(2.2,8.,dist));
   if(ray.y>=0.||t<0.)color=bg;
   float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))))-.5;
   pixel=vec4(color+.013*grain,1.);
 }`
export function gallery(gl, w, resources, pipeline, tint) {
  const sky = pipeline(
    gl,
    'out vec2 screen;void main(){screen=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));gl_Position=vec4(screen*2.-1.,1.,1.);}',
    floorShader,
    resources,
  )
  const area = w.frame * 1.36
  const target = (size) => {
    const fb = gl.createFramebuffer(),
      depth = gl.createRenderbuffer(),
      tex = gl.createTexture()
    resources.push(() => {
      gl.deleteFramebuffer(fb)
      gl.deleteRenderbuffer(depth)
      gl.deleteTexture(tex)
    })
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texStorage2D(gl.TEXTURE_2D, Math.log2(size) + 1, gl.RGBA8, size, size)
    for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, axis, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth)
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, size, size)
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    return (fn) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
      gl.viewport(0, 0, size, size)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      fn()
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.bindTexture(gl.TEXTURE_2D, tex)
      gl.generateMipmap(gl.TEXTURE_2D)
    }
  }
  const reflected = target(512),
    projected = target(512)
  sky.bind()
  sky.sampler('occlusion', 1)
  sky.sampler('reflection', 0)
  const color = tint(w.background).map((c) => c ** (1 / 2.2))
  let cached = false
  return {
    background(time, camera, items, width, height) {
      const { modelViewMatrix: v, projectionMatrix: proj } = camera
      const mirror = v.slice()
      for (let i = 4; i <= 6; i++) mirror[i] *= -1
      gl.enable(gl.DEPTH_TEST)
      const draw = (uniforms) => {
        for (const o of items)
          if (o.visible && o.draw && o.n.opacity > 0.5) o.draw(uniforms, o.matrix, false)
      }
      gl.activeTexture(gl.TEXTURE1)
      if (!cached) {
        projected(() => draw({ ...camera, mode: 2, area }))
        cached = !items.some(
          (i) =>
            i.keys ||
            i.n.motion !== 'none' ||
            i.n.pulse ||
            i.n.kind === 'strands' ||
            i.n.kind === 'liquid',
        )
      }
      gl.activeTexture(gl.TEXTURE0)
      reflected(() => draw({ ...camera, modelViewMatrix: mirror, mode: 1, area }))
      gl.viewport(0, 0, width, height)
      gl.disable(gl.DEPTH_TEST)
      const eye = [0, 4, 8].map((i) => -v[i] * v[12] - v[i + 1] * v[13] - v[i + 2] * v[14])
      sky.bind()
      sky.set({
        modelViewMatrix: v,
        lens: [1 / proj[0], 1 / proj[5], proj[13] - proj[9]],
        eye,
        tint: color,
        area,
        ortho: +(w.view === 'ortho'),
      })
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    volume() {},
  }
}
