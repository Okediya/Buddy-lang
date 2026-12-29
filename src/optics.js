// Shared shader source for both renderers. All inputs come from validated nodes.
export const noise = `   float cellNoise(vec2 p){
    vec3 a=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
    a+=dot(a,a.yzx+33.33);
    return fract((a.x+a.y)*a.z);
   }
`
export function finishShader(n) {
  const membrane = n.finish === 'membrane'
  const ribs = n.lobes ?? 5
  if (n.finish === 'standard' || n.finish === 'light') return ''
  return `   vec3 viewRay=normalize(vViewPosition);
   float edge=1.-abs(dot(viewRay,normal));
   float rim=pow(max(0.,edge),2.2);
   vec3 ref=reflect(-viewRay,normal);
   float band=dot(ref,normalize(vec3(.22,.92,.35)));
   vec3 studio=vec3(.34,.69,1.)*(.08+.92*smoothstep(.08,.92,band))
      +vec3(.9,.99,1.)*exp(-abs(band-.52)*mix(44.,4.,roughness))
      +vec3(1.,.53,.23)*exp(-abs(ref.x+.76)*25.)*.63;
   ${
     membrane
       ? `
    float a=buddyUV.x*6.283185*float(${ribs});
    float v=buddyUV.y;
    float phase=a+.28*sin(21.*v+sin(a*2.));
    float vein=pow(.5+.5*cos(phase),15.);
    float lace=pow(.5+.5*cos(3.*phase+3.*sin(8.*v)),22.);
    float edgeLine=exp(-abs(v-.023)*120.)+exp(-abs(v-.09)*47.)*.51;
    vec2 grain=buddyUV*vec2(242.,99.);
    float speck=cellNoise(floor(grain));
    float bead=(1.-smoothstep(.06,.42,length(fract(grain)-.5)))*step(.82,speck);
    float fret=sin(87.*v+2.*sin(27.*v+cos(a))+1.9*cos(a*.5));
    float net=(.45+.51*vein+.22*lace+.48*bead)*(.83+.13*fret);
    float energy=.29*vein+.13*lace+bead*.85+edgeLine*1.7;
    vec3 lightTone=mix(diffuse,vec3(1.),.39);
    outgoingLight=outgoingLight*net+lightTone*(rim*1.19+energy)+studio*.13;
    diffuseColor.a=min(1.,diffuseColor.a*(.53+edge*.65+.37*net+energy*.7));
   `
       : n.finish === 'metal'
         ? `
    outgoingLight+=studio*diffuse*(.64+.53*rim);
   `
         : `
    vec3 film=.55+.45*cos(11.*edge+vec3(.54,2.3,4.1));
    outgoingLight+=studio*.22+rim*(film+.26);
   `
   }
`
}

// Analytic sky and moving shafts of light. No environment texture is loaded.
export const backdrop = `
 uniform vec3 tint;
 uniform float mode,clock;
 varying vec2 v;
 void main(){
  vec2 p=v-.5;
  vec3 c;
  if(mode<.5){
   float fade=1.-smoothstep(.02,.75,length((v-vec2(.49,.53))*vec2(.86,1.)));
   c=mix(tint,vec3(1.),fade*.34)*(.975+.03*v.y);
  }else if(mode<1.5){
   float a=atan(p.x+.27,1.25-p.y);
   float ripples=sin(38.*a+clock*.43+sin(12.*a-clock*.13))+.56*sin(77.*a-clock*.56)+.32*cos(164.*a+clock*.16);
   float shafts=.37+.09*ripples+.035*sin(313.*a-clock*.1);
   float depth=pow(v.y,2.6);
   c=tint*(.49+2.*depth)+vec3(.003,.091,.164)*depth*(.4+shafts)*exp(-3.*abs(a));
   c+=vec3(.001,.016,.039)*exp(-5.*dot(p,p));
  }else c=tint*(1.25-dot(p,p));
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
 }`

// Seeded world-space particulate volume.
export function seeds(w) {
  let state = 1321
  const r = () => (state = (state * 16807) % 2147483647) / 2147483647
  const xyz = new Float32Array(Math.round(w.particles * 2400) * 3)
  for (let i = 0; i < xyz.length; i++) xyz[i] = r() - 0.5
  return xyz
}
export const dustVertex = `
    uniform float clock,span,focus;
    uniform vec3 flow;
    varying float strength;
    void main(){
      vec3 p=position;
      float id=fract(dot(p,vec3(13.07,21.56,83.74)));
      p+=clock*(flow*.002+vec3(.001,.004+.002*id,.0));
      p=fract(p+.5)-.5;
      vec3 world=p*span*vec3(3.,1.65,2.8)+vec3(0.,focus,0.);
      vec4 eye=modelViewMatrix*vec4(world,1.);
      gl_Position=projectionMatrix*eye;
      float size=1.+13.*pow(id,9.);
      gl_PointSize=clamp(size*span*1.65/max(.01,-eye.z),1.,22.);
      strength=(.05+.42*id)*(.72+.28*sin(clock+id*24.))*(1.-smoothstep(.32,.5,length(p)));
    }`
export const dustFragment = `varying float strength;
    void main(){ vec2 d=gl_PointCoord*2.-1.; float fade=max(0.,1.-dot(d,d));
      gl_FragColor=vec4(.47,.83,1.,fade*fade*strength);}
   `
