// A photograph is a grid of points reconstructed along the original camera
// rays. Move the eye sideways with an off-axis projection. Points at the
// focus plane stay in place, and the outermost samples hold the image border.
const vertex = `#version 300 es
layout(location=0) in vec3 point;
uniform vec2 eye;
uniform float depth, focus, aspect;
out vec2 uv;
void main(){
  uv=point.xy;
  vec2 p=(uv*2.-1.)*vec2(1.,-1.);
  float z=depth*(point.z-focus);
  float w=3.-z;
  vec2 edge=1.-smoothstep(vec2(.74),vec2(1.),abs(p));
  vec2 offset=eye*min(vec2(1./aspect,aspect),vec2(1.))*edge;
  gl_Position=vec4(p*w+offset*z,-z,w);
}`
const fragment = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D photo;
out vec4 color;
void main(){color=texture(photo,uv);}`

export class PhotoStage {
  constructor(canvas, image, { width, height, map, photo }) {
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: false })
    if (!gl)
      throw Error('3D photos require WebGL 2. Try a recent browser with graphics acceleration enabled.')
    this.gl = gl
    this.canvas = canvas
    const program = gl.createProgram()
    for (const [kind, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ]) {
      const s = gl.createShader(kind)
      gl.shaderSource(s, source)
      gl.compileShader(s)
      gl.attachShader(program, s)
      gl.deleteShader(s)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw Error('Your browser could not start the photo renderer.')
    gl.useProgram(program)
    this.program = program
    const points = new Float32Array(width * height * 3)
    const faces = new Uint32Array((width - 1) * (height - 1) * 6)
    let next = 0
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const i = y * width + x
        points[i * 3] = x / (width - 1)
        points[i * 3 + 1] = y / (height - 1)
        points[i * 3 + 2] = map[i] / 255
        if (x === width - 1 || y === height - 1) continue
        // Split each quad along the flatter diagonal at depth discontinuities.
        if (Math.abs(map[i] - map[i + width + 1]) < Math.abs(map[i + 1] - map[i + width])) {
          faces.set([i, i + 1, i + width + 1, i, i + width + 1, i + width], next)
        } else faces.set([i, i + 1, i + width, i + 1, i + width + 1, i + width], next)
        next += 6
      }
    this.points = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, this.points)
    gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0)
    this.elements = gl.createBuffer()
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.elements)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, faces, gl.STATIC_DRAW)
    this.count = next
    gl.enable(gl.DEPTH_TEST)
    this.texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, this.texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    this.aspect = image.naturalWidth / image.naturalHeight
    const scale =
      Math.min(3072, gl.getParameter(gl.MAX_TEXTURE_SIZE)) /
      Math.max(image.naturalWidth, image.naturalHeight)
    let texture = image
    if (scale < 1) {
      texture = document.createElement('canvas')
      texture.width = Math.max(1, Math.round(image.naturalWidth * scale))
      texture.height = Math.max(1, Math.round(image.naturalHeight * scale))
      texture.getContext('2d').drawImage(image, 0, 0, texture.width, texture.height)
    }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, texture)
    gl.generateMipmap(gl.TEXTURE_2D)
    if (gl.getError() !== gl.NO_ERROR) throw Error('Could not create a 3D texture. Try a smaller photo.')
    gl.uniform1f(gl.getUniformLocation(program, 'aspect'), this.aspect)
    gl.uniform1f(gl.getUniformLocation(program, 'focus'), photo.focus)
    this.eye = gl.getUniformLocation(program, 'eye')
    this.depth = gl.getUniformLocation(program, 'depth')
  }
  render(x, y, strength) {
    const { gl, canvas, aspect } = this
    const { clientWidth: w, clientHeight: h } = canvas.parentElement
    const ratio = Math.min(2, window.devicePixelRatio || 1)
    const width = Math.min(w, h * aspect),
      height = width / aspect
    const px = Math.max(1, Math.round(width * ratio)),
      py = Math.max(1, Math.round(height * ratio))
    if (canvas.width !== px || canvas.height !== py) {
      canvas.style.width = width + 'px'
      canvas.style.height = height + 'px'
      canvas.width = px
      canvas.height = py
      gl.viewport(0, 0, px, py)
    }
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.uniform2f(this.eye, x * 0.57, y * 0.57)
    gl.uniform1f(this.depth, strength)
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_INT, 0)
  }
  destroy() {
    const gl = this.gl
    gl.deleteBuffer(this.points)
    gl.deleteBuffer(this.elements)
    gl.deleteTexture(this.texture)
    gl.deleteProgram(this.program)
  }
}
