import { sculpt } from './sculpt.js'
import { patch, patches, finishes } from './patch.js'
import { gallery, galleryShader } from './gallery.js'
// Buddy's direct WebGL 2 path. The host supplies a canvas, source and a clock.
import { parse, props } from './language.js'
import { frames } from './timeline.js'
import { pose } from './pose.js'
import { liquid } from './liquid.js'
import { shell, strands } from './living.js'
import { transform, product, rad, Point } from './spatial.js'
import { noise, finishShader, backdrop, dustVertex, dustFragment, seeds } from './optics.js'

const rgb = (hex) =>
  hex
    .slice(1)
    .match(/../g)
    .map((s) => {
      const v = parseInt(s, 16) / 255
      return v < 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
    })
const vertex = `
 uniform mat4 model,modelViewMatrix,projectionMatrix;
 in vec3 position,orientation;
 in vec2 uv;
 out vec2 buddyUV;
 out vec3 vViewPosition,eyeNormal,worldNormal,vWorld;
 uniform float mode,area;
 void main(){
   vWorld=(model*vec4(position,1.)).xyz;
   vec4 eye=modelViewMatrix*vec4(vWorld,1.);
   vViewPosition=-eye.xyz;
   worldNormal=mat3(model)*orientation;
   eyeNormal=mat3(modelViewMatrix)*worldNormal;
   buddyUV=uv;
   gl_Position=mode==2.?vec4(vWorld.xz/area,vWorld.y/area,1.):projectionMatrix*eye;
 }`
const srgb = `
 vec3 displayRGB(vec3 c) {
   c=max(c,vec3(0.));
   return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));
 }`
const refracting = (n) => n.kind === 'liquid' && n.finish === 'glass'
// Interactive approximation. Reproject a transmitted eye ray through a short
// layer of liquid, sampling the opaque pass. Offline rendering traces the
// actual exit surface and further intersections instead.
const waterShader = `
 uniform sampler2D sceneColor;
 uniform mat4 projectionMatrix;
 uniform float ior, pathLength;
 vec4 water(vec3 n,vec3 view,vec3 incident){
    vec3 transmitted=refract(incident,n,1./ior);
    vec3 eye=mat3(modelViewMatrix)*transmitted;
    vec4 clip=projectionMatrix*vec4(-vViewPosition+pathLength*eye,1.);
    vec2 tc=clamp(.5+.5*clip.xy/max(.001,clip.w),vec2(.001),vec2(.999));
    vec3 scene=pow(texture(sceneColor,tc).rgb,vec3(2.2));
    vec3 reflected=lightroom(reflect(incident,n),vWorld,roughness)*light;
    float f=(ior-1.)/(ior+1.);
    float fresnel=f*f+(1.-f*f)*pow(1.-clamp(dot(n,view),0.,1.),5.);
    vec3 tint=pow(max(diffuse,vec3(.001)),vec3(pathLength));
    vec3 color=scene*tint+diffuse*vec3(.013,.035,.042);
    vec3 lightColor=mix(color,reflected,fresnel)+diffuse*glow;
    return vec4(displayRGB(lightColor),opacity);
 }`
const fragment = (n, studio) => `
 in vec2 buddyUV;
 in vec3 vViewPosition,eyeNormal,worldNormal;
 uniform vec3 diffuse,sun,sky;
 uniform float opacity,roughness,light,glow,wire;
 uniform mat4 modelViewMatrix;
 ${srgb}
 ${noise}
 ${studio ? galleryShader : ''}
 ${refracting(n) ? waterShader : ''}
 void main(){
   ${studio ? `if(mode==2.){pixel=vec4(exp(-max(0.,vWorld.y)*2.2),0.,0.,1.);return;}` : ''}
   if(wire>1.5){pixel=vec4(.006,.025,.06,1.);return;}
   if(wire>0.5){pixel=vec4(.35,.9,1.,.52);return;}
   vec3 normal=normalize(eyeNormal)*(gl_FrontFacing?1.:-1.);
   vec3 N=normalize(worldNormal)*(gl_FrontFacing?1.:-1.);
   ${
     studio
       ? `
   vec3 view=normalize(transpose(mat3(modelViewMatrix))*vViewPosition);
   N=normalize(worldNormal);
   if(dot(view,N)<0.)N=-N;
   ${refracting(n) ? 'if(mode==0.){pixel=water(N,view,-view);return;}' : ''}
   vec3 value=shadeStudio(N,view,vWorld,buddyUV,diffuse,roughness,style.x);
   pixel=vec4(displayRGB(value),opacity);
   return;
   `
       : ''
   }
   vec3 L=normalize(vec3(-5.,10.,6.));
   vec3 K=normalize(vec3(4.,6.,-5.));
   vec3 H=normalize(mat3(modelViewMatrix)*L+normalize(vViewPosition));
   vec3 hemi=mix(vec3(.815,.791,1.),sky,.5+.5*N.y);
   vec3 irradiance=hemi*(1.02+light*.72)+sun*1.56*light*max(dot(N,L),0.)+
     vec3(.85,.91,1.)*1.22*light*max(dot(N,K),0.);
   float spec=pow(max(0.,dot(normal,H)),mix(160.,5.,roughness));
   vec3 outgoingLight=diffuse*(irradiance*${n.finish === 'metal' ? '.019' : '.31831'}+glow)+
     sun*spec*(1.-roughness)*light*.25;
   vec4 diffuseColor=vec4(diffuse,opacity);
   ${studio ? '' : finishShader(n)}
   pixel=vec4(displayRGB(outgoingLight),opacity>=1.?1.:diffuseColor.a);
 }`

// Programs and vertex buffers have the same lifetime as the loaded scene.
function pipeline(gl, vs, fs, resources) {
  resources.programs ??= new Map()
  const key = vs + fs
  let program = resources.programs.get(key)
  if (!program) {
    program = gl.createProgram()
    resources.push(() => gl.deleteProgram(program))
    for (const [kind, code] of [
      [gl.VERTEX_SHADER, vs],
      [gl.FRAGMENT_SHADER, fs],
    ]) {
      const shader = gl.createShader(kind)
      const prefix = kind === gl.FRAGMENT_SHADER ? 'out vec4 pixel;\n' : ''
      gl.shaderSource(shader, '#version 300 es\nprecision highp float;\n' + prefix + code)
      gl.compileShader(shader)
      const error = !gl.getShaderParameter(shader, gl.COMPILE_STATUS) && gl.getShaderInfoLog(shader)
      if (!error) gl.attachShader(program, shader)
      gl.deleteShader(shader)
      if (error) throw Error(error)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
    resources.programs.set(key, program)
  }
  const vao = gl.createVertexArray()
  resources.push(() => gl.deleteVertexArray(vao))
  gl.bindVertexArray(vao)
  const uniforms = new Map()
  function bind() {
    gl.useProgram(program)
    gl.bindVertexArray(vao)
  }
  function set(values) {
    for (const [key, v] of Object.entries(values)) {
      if (!uniforms.has(key)) uniforms.set(key, gl.getUniformLocation(program, key))
      const slot = uniforms.get(key)
      if (slot === null) continue
      if (typeof v === 'number') gl.uniform1f(slot, v)
      else if (v.length === 16) gl.uniformMatrix4fv(slot, false, v)
      else gl.uniform3fv(slot, v)
    }
  }
  function buffer(data, name, dim = 3, dynamic = false) {
    const target = name ? gl.ARRAY_BUFFER : gl.ELEMENT_ARRAY_BUFFER
    const buf = gl.createBuffer()
    resources.push(() => gl.deleteBuffer(buf))
    gl.bindBuffer(target, buf)
    gl.bufferData(target, data, dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW)
    if (name) {
      const loc = gl.getAttribLocation(program, name)
      if (loc >= 0) {
        gl.enableVertexAttribArray(loc)
        gl.vertexAttribPointer(loc, dim, gl.FLOAT, false, 0, 0)
      }
    }
    return () => {
      gl.bindBuffer(target, buf)
      if (dynamic) gl.bufferSubData(target, 0, data)
    }
  }
  const sampler = (key, slot) => gl.uniform1i(gl.getUniformLocation(program, key), slot)
  return { bind, set, buffer, sampler }
}

// Sample pigment rows in object space. The original lighting is already
// present on a captured surface. Unmeasured surfaces use vertex lighting.
function solidShape(gl, geo, resources) {
  const { bind, set, buffer, sampler } = pipeline(
    gl,
    `
  uniform mat4 model,modelViewMatrix,projectionMatrix;
  in vec3 position,orientation,pigment;
  in vec2 uv;
  out vec2 inkUV;
  out vec3 tint,N;
  void main(){
    inkUV=uv;
    tint=pigment;
    N=mat3(modelViewMatrix*model)*orientation;
    gl_Position=projectionMatrix*modelViewMatrix*model*vec4(position,1.);
  }`,
    srgb +
      `
  in vec3 tint,N;
  in vec2 inkUV;
  uniform sampler2D ink;
  uniform float wire,light,mode,measured;
  void main(){
    if(mode==2.){pixel=vec4(0.,0.,0.,1.);return;}
    if(wire>1.5){pixel=vec4(.01,.02,.05,1.);return;}
    if(wire>.5){pixel=vec4(.22,.83,1.,1.);return;}
    if(measured>.5){
      pixel=vec4(texture(ink,inkUV).rgb*sqrt(light),1.);
      return;
    }
    vec3 normal=normalize(N);
    float key=max(0.,dot(normal,normalize(vec3(-.45,.5,.85))));
    float sheen=pow(max(0.,dot(normal,normalize(vec3(-.26,.3,1.)))),30.);
    float rim=pow(1.-abs(normal.z),3.);
    vec3 color=tint*(.72+.29*key)*light+vec3(.012*sheen+.021*rim)*light;
    pixel=vec4(displayRGB(color),1.);
  }`,
    resources,
  )
  buffer(geo.positions, 'position')
  buffer(geo.colors, 'pigment')
  buffer(geo.normals, 'orientation')
  if (geo.uv) buffer(geo.uv, 'uv', 2)
  const layers = geo.layers?.map(({ start, count, ink }) => {
    if (!ink) return { start, count }
    const texture = gl.createTexture()
    resources.push(() => gl.deleteTexture(texture))
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGB,
      ink.width,
      ink.height,
      0,
      gl.RGB,
      gl.UNSIGNED_BYTE,
      ink.pixels,
    )
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.generateMipmap(gl.TEXTURE_2D)
    return { start, count, texture }
  })
  const faces = buffer(geo.indices)
  let lines
  return (camera, matrix, wire) => {
    bind()
    set({ ...camera, model: new Float32Array(matrix), wire: +wire, measured: 0 })
    if (wire === true) {
      if (!lines) {
        const edges = new Uint32Array(geo.indices.length * 2)
        for (let i = 0; i < geo.indices.length; i += 3) {
          const a = geo.indices[i],
            b = geo.indices[i + 1],
            c = geo.indices[i + 2]
          edges.set([a, b, b, c, c, a], i * 2)
        }
        lines = buffer(edges)
      }
      lines()
      gl.drawElements(gl.LINES, geo.indices.length * 2, gl.UNSIGNED_INT, 0)
    } else {
      faces()
      if (!layers || wire || camera.mode === 2)
        gl.drawElements(gl.TRIANGLES, geo.indices.length, gl.UNSIGNED_INT, 0)
      else {
        sampler('ink', 0)
        gl.activeTexture(gl.TEXTURE0)
        for (const layer of layers) {
          set({ measured: layer.texture ? 1 : 0 })
          if (layer.texture) gl.bindTexture(gl.TEXTURE_2D, layer.texture)
          gl.drawElements(gl.TRIANGLES, layer.count, gl.UNSIGNED_INT, layer.start * 4)
        }
      }
    }
  }
}

function shape(gl, n, geo, resources, studio) {
  if (n.kind === 'sculpt') return solidShape(gl, geo, resources)
  const { buffer, bind, set, sampler } = pipeline(gl, vertex, fragment(n, studio), resources)
  const dynamic = ['liquid', 'shell', 'strands'].includes(n.kind)
  const points = buffer(geo.positions, 'position', 3, dynamic)
  const normals = buffer(geo.normals, 'orientation', 3, dynamic)
  buffer(geo.uv, 'uv', 2)
  const idx = geo.indices
  // Each quad contributes its top, left and diagonal. Neighboring quads supply
  // the other edges. Close the last row of each independent tube or shell.
  const lineIndices = []
  if (n.kind === 'liquid') {
    // A liquid has triangle fans at the axis, not a rectangular grid.
    for (let i = 0; i < idx.length; i += 3)
      lineIndices.push(idx[i], idx[i + 1], idx[i + 1], idx[i + 2], idx[i + 2], idx[i])
  } else
    for (let i = 0; i < idx.length; i += 6) {
      const a = idx[i],
        b = idx[i + 1],
        c = idx[i + 2]
      lineIndices.push(a, b, a, c, b, c)
      if (geo.uv[2 * c + 1] === 1) lineIndices.push(c, idx[i + 5])
    }
  const edges = new Uint16Array(lineIndices)
  const lines = buffer(edges),
    faces = buffer(idx)
  bind()
  if (refracting(n)) sampler('sceneColor', 2)
  const material = {
    style: [['standard', ...finishes, 'light'].indexOf(n.finish === 'metal' ? 'alloy' : n.finish), 0, 0],
    diffuse: rgb(n.color),
    opacity: n.opacity,
    roughness: n.roughness,
    glow: n.glow + (n.finish === 'light' ? 1 : 0),
  }
  const model = new Float32Array(16)
  let version = geo.version
  return (camera, matrix, wire, cull) => {
    bind()
    if (geo.version !== version) {
      points()
      normals()
      version = geo.version
    }
    model.set(matrix)
    set({ ...material, ...camera, model, wire: +wire })
    if (refracting(n))
      set({
        ior: n.ior,
        pathLength: Math.min(n.height, n.radius) * Math.hypot(model[0], model[1], model[2]) * 0.62,
      })
    if (wire === true) {
      lines()
      gl.drawElements(gl.LINES, edges.length, gl.UNSIGNED_SHORT, 0)
    } else {
      faces()
      if (cull) {
        gl.enable(gl.CULL_FACE)
        gl.cullFace(cull)
      }
      gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0)
      gl.disable(gl.CULL_FACE)
    }
  }
}
function environment(gl, w, resources) {
  if (w.medium === 'gallery') return gallery(gl, w, resources, pipeline, rgb)
  const sky = pipeline(
    gl,
    'out vec2 v;void main(){v=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));gl_Position=vec4(v*2.-1.,1.,1.);}',
    srgb +
      backdrop
        .replace('varying', 'in')
        .replace('gl_FragColor', 'pixel')
        .replace('#include <colorspace_fragment>', 'pixel.rgb=displayRGB(pixel.rgb);'),
    resources,
  )
  sky.bind()
  sky.set({ tint: rgb(w.background), mode: ['air', 'water', 'space'].indexOf(w.medium) })
  let dust, particles
  if (w.particles) {
    const xyz = seeds(w)
    particles = xyz.length / 3
    dust = pipeline(
      gl,
      'in vec3 position;uniform mat4 modelViewMatrix,projectionMatrix;' +
        dustVertex.replace('varying', 'out'),
      dustFragment.replace('varying', 'in').replace('gl_FragColor', 'pixel'),
      resources,
    )
    dust.buffer(xyz, 'position')
  }
  return {
    background(clock) {
      sky.bind()
      sky.set({ clock })
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    volume(camera, clock) {
      if (!dust) return
      dust.bind()
      dust.set({ ...camera, span: w.frame, focus: w.focus, clock, flow: w.current })
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ZERO, gl.ONE)
      gl.drawArrays(gl.POINTS, 0, particles)
    },
  }
}
function captureOpaque(gl, resources) {
  const tex = gl.createTexture()
  resources.push(() => gl.deleteTexture(tex))
  gl.activeTexture(gl.TEXTURE2)
  gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, null)
  gl.activeTexture(gl.TEXTURE0)
  let lastWidth = 1,
    lastHeight = 1
  return (width, height) => {
    gl.activeTexture(gl.TEXTURE2)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    if (width !== lastWidth || height !== lastHeight) {
      gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGB, 0, 0, width, height, 0)
      lastWidth = width
      lastHeight = height
    } else gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, width, height)
    gl.activeTexture(gl.TEXTURE0)
  }
}

function scene(gl, source, resources) {
  const [header, ...nodes] = parse(source)
  const world = props(header)
  const joints = new Map()
  if (world.grid || world.shadows)
    throw Error(
      'Use grid off and shadows off in the direct renderer. Open the full editor for grids or shadows.',
    )
  const items = nodes.map((node, i) => {
    const n = props(node)
    if (
      !['joint', 'shell', 'strands', 'liquid', 'sculpt', ...patches].includes(n.kind) ||
      n.action !== 'none'
    )
      throw Error(
        'Object ' +
          (i + 1) +
          ' needs the full Buddy editor. This renderer supports joints, shells, strands, liquids, sculpts, lofts, tubes and lathes without game actions.',
      )
    const rig = patches.includes(n.kind)
      ? patch(n)
      : n.kind === 'joint'
        ? null
        : { shell, strands, liquid, sculpt }[n.kind](n)
    const parent = joints.get(n.parent)
    const radius =
      n.kind === 'liquid'
        ? n.radius
        : n.kind === 'shell'
          ? Math.max(...n.profile.split('|').map((p) => Number(p.split(',')[1])))
          : 0
    const item = {
      n,
      parent,
      rig,
      radius,
      visible: !n.hidden && (!parent || parent.visible),
      keys: n.track ? frames(n.track) : null,
      draw:
        rig && gl
          ? shape(
              gl,
              n,
              rig.geometry,
              resources,
              world.medium === 'gallery' || finishes.includes(n.finish),
            )
          : null,
    }
    if (n.kind === 'joint') joints.set(n.label, item)
    return item
  })
  if (!gl) return { world, items, resources }
  const env = environment(gl, world, resources)
  const capture = items.some((item) => refracting(item.n)) ? captureOpaque(gl, resources) : null
  return { world, items, env, resources, capture }
}

// Both GPU and software previews use the same validated geometry, poses and camera.
export class WorldStage {
  constructor(canvas) {
    this.canvas = canvas
    this.pixelRatio = Math.min(globalThis.devicePixelRatio || 1, 2)
    this.wire = false
    this.offset = 0
    this.resources = []
  }
  load(source) {
    const pool = []
    let next
    try {
      next = scene(this.gl, source, pool)
    } catch (e) {
      pool.forEach((release) => release())
      throw e
    }
    this.destroy()
    Object.assign(this, next)
    this.angle = this.world.angle
    this.pitch = this.world.pitch
    this.zoom = 1
    this.time = 0
    this.tick(0)
  }
  tick(time) {
    const w = this.world
    this.angle += (time - this.time) * w.orbit
    this.time = time
    for (const [i, item] of this.items.entries()) {
      const { n, parent, keys, rig } = item
      const local = pose(n, keys, time, i, w.gravity)
      item.matrix = parent ? product(parent.matrix, local) : local
      rig?.update?.(time, w, item.matrix)
    }
  }
  camera() {
    const w = this.world
    const width = this.canvas.clientWidth || this.canvas.width,
      height = this.canvas.clientHeight || this.canvas.height
    const aspect = width / height
    const rotation = transform([0, 0, 0], [-this.pitch, this.angle, 0])
    const compact = width < 560 && w.medium !== 'gallery' && !this.items[0]?.rig?.geometry.layers
    const half = w.frame * 0.5 * Math.max(1, (w.aspect * (compact ? 0.85 : 1)) / aspect)
    const distance = (w.frame * 0.5) / Math.tan((w.fov * rad) / 2)
    const perspective = w.view === 'perspective'
    const scale = (perspective ? distance : this.zoom) / half
    const r = rotation
    const view = new Float32Array([
      r[0],
      r[4],
      r[8],
      0,
      r[1],
      r[5],
      r[9],
      0,
      r[2],
      r[6],
      r[10],
      0,
      -r[1] * w.focus,
      -r[5] * w.focus,
      -r[9] * w.focus - distance / (perspective ? this.zoom : 1),
      1,
    ])
    const a = 0.01,
      b = 500,
      d = b - a
    const proj = new Float32Array([
      scale / aspect,
      0,
      0,
      0,
      0,
      scale,
      0,
      0,
      0,
      0,
      -(perspective ? b + a : 2) / d,
      perspective ? -1 : 0,
      0,
      0,
      -(perspective ? 2 * b * a : b + a) / d,
      perspective ? 0 : 1,
    ])
    if (perspective) proj[9] = -this.offset
    else proj[13] = this.offset
    return { rotation, aspect, half: half / this.zoom, modelViewMatrix: view, projectionMatrix: proj }
  }
  tap(x, y) {
    const { rotation, aspect, half } = this.camera()
    const p = new Point(x * aspect * half, (y - this.offset) * half, 0).applyMatrix4(rotation)
    p.y += this.world.focus
    for (const item of this.items) if (item.visible) item.rig?.impulse?.(p, this.world.impulse)
  }
  destroy() {
    this.resources.forEach((release) => release())
    this.resources = []
  }
}

export class NativeStage extends WorldStage {
  constructor(canvas) {
    super(canvas)
    this.gl = canvas.getContext('webgl2', { antialias: true, alpha: false, preserveDrawingBuffer: true })
    if (!this.gl) throw Error('Enable WebGL 2 in this browser.')
  }
  render() {
    const { gl, canvas, world: w, wire } = this
    const width = Math.max(1, Math.round(canvas.clientWidth * this.pixelRatio)),
      height = Math.max(1, Math.round(canvas.clientHeight * this.pixelRatio))
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
    gl.viewport(0, 0, width, height)
    const { modelViewMatrix, projectionMatrix } = this.camera()
    const camera = {
      modelViewMatrix,
      projectionMatrix,
      light: w.light,
      mode: 0,
      lamps: this.lamps === false ? 0 : 1,
      sun: rgb({ studio: '#fff6e6', sunset: '#ffb073', cool: '#bbdcff' }[w.sun]),
      sky: rgb({ studio: '#fffefe', sunset: '#ffd2c2', cool: '#c1d9ff' }[w.sun]),
    }
    gl.depthMask(true)
    gl.disable(gl.BLEND)
    gl.disable(gl.DEPTH_TEST)
    gl.clear(gl.DEPTH_BUFFER_BIT)
    this.env.background(this.time, camera, this.items, width, height)
    gl.enable(gl.DEPTH_TEST)
    // A solid depth pass keeps back-facing and internal wires from washing out the silhouette.
    if (wire) {
      gl.enable(gl.POLYGON_OFFSET_FILL)
      gl.polygonOffset(1, 1)
      for (const item of this.items) if (item.visible && item.draw) item.draw(camera, item.matrix, 2)
      gl.disable(gl.POLYGON_OFFSET_FILL)
    }
    const translucent = []
    for (const item of this.items) {
      if (!item.visible || !item.draw) continue
      if (!wire && (item.n.opacity ?? 1) === 1 && !refracting(item.n))
        item.draw(camera, item.matrix, false)
      else {
        const m = item.matrix,
          v = modelViewMatrix
        const depth = v[2] * m[12] + v[6] * m[13] + v[10] * m[14]
        // Approximate the distance of each wall separately so a translucent outer
        // shell can wrap smaller shells and strands which share its pivot.
        const r = item.radius * Math.hypot(m[0], m[1], m[2])
        if (!wire) translucent.push({ item, depth: depth - r, cull: gl.FRONT })
        translucent.push({ item, depth: depth + r, cull: gl.BACK })
      }
    }
    if (!wire) this.capture?.(width, height)
    gl.depthMask(false)
    gl.enable(gl.BLEND)
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE)
    for (const { item, cull } of translucent.sort((a, b) => a.depth - b.depth))
      item.draw(camera, item.matrix, wire, cull)
    this.env.volume(camera, this.time)
  }
}
