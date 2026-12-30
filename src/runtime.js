import { dropState } from './drop.js'
import { frames, sampleTrack } from './timeline.js'
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { backdrop, particles } from './surface.js'
import { build } from './models.js'
import { ready, group } from './geometry.js'
import { parse, props } from './language.js'
export { ready, parse }
const rad = Math.PI / 180
const up = new T.Vector3(0, 1, 0)
function dispose(root) {
  root.removeFromParent()
  root.traverse((o) => {
    o.geometry?.dispose()
    if (o.material) [o.material].flat().forEach((m) => m.dispose())
  })
}
function floor(scene) {
  const plane = new T.Mesh(
    new T.PlaneGeometry(300, 300),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      vertexShader:
        'varying vec2 v; void main(){v=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 v;
    void main(){
      vec2 st=v*1.2;
      vec2 delta=abs(fract(st-.5)-.5)/max(fwidth(st),vec2(.0001));
      float a=(1.-smoothstep(0.,1.,min(delta.x,delta.y)))*(1.-smoothstep(5.,23.,length(v)));
      gl_FragColor=vec4(.31,.39,.59,.128*a);
    }`,
    }),
  )
  plane.rotation.x = -Math.PI / 2
  plane.position.y = -2
  plane.renderOrder = -5
  scene.add(plane)
  return plane
}

export class Stage {
  constructor(canvas, renderer) {
    this.canvas = canvas
    this.renderer =
      renderer ??
      new T.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true })
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = T.PCFShadowMap
    this.scene = new T.Scene()
    this.grid = floor(this.scene)
    this.sky = new T.Mesh(
      new T.PlaneGeometry(2, 2),
      new T.ShaderMaterial({
        uniforms: { tint: { value: new T.Color() }, mode: { value: 0 }, clock: { value: 0 } },
        depthTest: false,
        depthWrite: false,
        vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,1.,1.);}',
        fragmentShader: backdrop,
      }),
    )
    this.sky.frustumCulled = false
    this.sky.renderOrder = -999
    this.scene.add(this.sky)
    this.fill = new T.HemisphereLight('#fffdff', '#e9e6ff', 1.95)
    this.sun = new T.DirectionalLight('#fff4dc', 2.35)
    this.sun.position.set(-5, 10, 6)
    this.sun.castShadow = true
    Object.assign(this.sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 0.5, far: 36 })
    this.sun.shadow.mapSize.set(1536, 1536)
    this.sun.shadow.radius = 3.5
    this.sun.shadow.normalBias = 0.025
    this.sun.shadow.bias = -0.00022
    this.rim = new T.DirectionalLight('#eef5ff', 1.42)
    this.rim.position.set(4, 6, -5)
    this.scene.add(this.sun, this.fill, this.rim)
    this.items = []
    this.events = new AbortController()
    const listen = (el, event, cb) => el.addEventListener(event, cb, { signal: this.events.signal })
    this.keys = new Set()
    listen(window, 'keydown', (e) => {
      if (!this.playing || !this.player || e.target.matches('input,textarea,select')) return
      if (
        ['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'KeyA', 'KeyS', 'KeyD', 'KeyW'].includes(
          e.code,
        )
      ) {
        e.preventDefault()
        this.keys.add(e.code)
        this.goal = null
      }
    })
    listen(window, 'keyup', (e) => this.keys.delete(e.code))
    listen(window, 'blur', () => this.keys.clear())
    listen(canvas, 'pointerdown', (e) => (this.clickStart = [e.clientX, e.clientY]))
    listen(canvas, 'pointerup', (e) => {
      if (
        this.playing &&
        this.clickStart &&
        Math.hypot(e.clientX - this.clickStart[0], e.clientY - this.clickStart[1]) < 6
      )
        this.activate(e)
    })
    this.observer = new ResizeObserver(() => this.resize())
    this.observer.observe(canvas)
  }
  resize() {
    const w = this.canvas.clientWidth,
      h = this.canvas.clientHeight
    if (!w || !h || !this.camera) return
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2))
    this.renderer.setSize(w, h, false)
    const a = w / h
    const { frame, fov } = this.world
    const margin = this.world.aspect * (w < 560 ? 0.85 : 1)
    const span = frame * Math.max(1, margin / a)
    const camera = this.camera
    if (camera.isPerspectiveCamera) {
      camera.aspect = a
      camera.fov = (2 * Math.atan(span / 2 / this.distance)) / rad
    } else {
      Object.assign(camera, {
        left: (-span * a) / 2,
        right: (span * a) / 2,
        bottom: -span / 2,
        top: span / 2,
      })
    }
    camera.updateProjectionMatrix()
    this.draw()
  }
  reset() {
    const w = this.world
    this.controls?.dispose()
    const cam = (this.camera =
      w.view === 'ortho'
        ? new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 500)
        : new T.PerspectiveCamera(w.fov, 1, 0.01, 500))
    this.distance = w.frame / (2 * Math.tan((w.fov * rad) / 2))
    this.controls = new OrbitControls(cam, this.canvas)
    this.controls.minZoom = 0.15
    this.controls.maxZoom = 12
    this.controls.minDistance = this.distance * 0.09
    this.controls.maxDistance = this.distance * 6
    this.controls.target.set(0, w.focus, 0)
    cam.position
      .setFromSphericalCoords(this.distance, (90 - w.pitch) * rad, w.angle * rad)
      .add(this.controls.target)
    this.controls.update()
    this.controls.addEventListener('change', () => this.draw())
    this.resize()
  }
  get zoom() {
    return this.camera.isPerspectiveCamera
      ? this.distance / this.controls.getDistance()
      : this.camera.zoom
  }
  set zoom(value) {
    const cam = this.camera
    const z = T.MathUtils.clamp(value, 0.17, 11)
    if (cam.isPerspectiveCamera)
      cam.position
        .sub(this.controls.target)
        .setLength(this.distance / z)
        .add(this.controls.target)
    else cam.zoom = z
    cam.updateProjectionMatrix()
    this.controls.update()
    this.draw()
  }
  load(source, reset = true) {
    const nodes = typeof source === 'string' ? parse(source) : source
    const old = this.world
    const w = (this.world = props(nodes[0]))
    this.sky.material.uniforms.tint.value.set(w.background)
    this.sky.material.uniforms.mode.value = { air: 0, water: 1, space: 2, gallery: 2 }[w.medium]
    this.sky.material.uniforms.clock.value = 0
    if (this.dust) dispose(this.dust)
    this.dust = w.particles ? particles(w) : null
    if (this.dust) this.scene.add(this.dust)
    this.grid.visible = w.grid
    this.grid.position.y = Math.min(-2, w.focus - w.frame * 0.4)
    this.sun.color.set({ studio: '#fff6e6', sunset: '#ffb073', cool: '#bbdcff' }[w.sun])
    this.fill.color.set({ studio: '#fffefe', sunset: '#ffd2c2', cool: '#c1d9ff' }[w.sun])
    this.sun.intensity = w.light * 1.56
    this.fill.intensity = 1.02 + w.light * 0.72
    this.rim.intensity = w.light * 1.22
    this.sun.castShadow = w.shadows
    const previous = this.items
    // Detach first so a parent rebuild cannot dispose a surviving child's mesh.
    for (const item of previous) if (item.parent !== this.scene) item.removeFromParent()
    const joints = new Map()
    this.items = nodes.slice(1).map((node, i) => {
      const n = props(node)
      const { at, turn, size, action, motion, hidden, track, ease, repeat, ...shape } = n
      const signature = JSON.stringify(shape)
      let g = previous[i]
      if (g?.userData.signature !== signature) {
        if (g) dispose(g)
        g = group(this.scene)
        build(g, n)
      }
      const parent = n.parent ? joints.get(n.parent) : this.scene
      if (g.parent !== parent) parent.add(g)
      if (n.kind === 'joint') joints.set(n.label, g)
      g.userData = { n, signature, id: i + 1 }
      if (track) {
        g.userData.keys = frames(track)
        g.userData.frame = new Float64Array(7)
      }
      g.traverse((o) => {
        if (o.userData.shade) o.visible = w.shadows
      })
      g.position.fromArray(at)
      g.rotation.set(...turn.map((x) => x * rad), 'YXZ')
      g.scale.setScalar(size)
      g.visible = !hidden
      return g
    })
    previous.slice(this.items.length).forEach(dispose)
    this.nodes = nodes
    this.deform(0, true)
    if (
      reset ||
      !old ||
      ['frame', 'aspect', 'focus', 'view', 'angle', 'pitch', 'fov'].some((k) => old[k] !== w[k])
    )
      this.reset()
    this.select(0)
    this.draw()
  }
  draw() {
    if (!this.paint) this.paint = requestAnimationFrame(() => this.render())
  }
  render() {
    cancelAnimationFrame(this.paint)
    this.paint = 0
    if (!this.camera) return
    this.renderer.render(this.scene, this.camera)
    this.onView?.(this)
  }
  select(id) {
    if (this.selection) {
      dispose(this.selection)
      this.selection = null
    }
    const item = this.items[id - 1]
    if (item?.visible) {
      const bounds = new T.Box3()
      item.updateWorldMatrix(true, true)
      item.traverse((o) => {
        if (o.isMesh && !o.userData.shade) bounds.expandByObject(o)
      })
      if (bounds.isEmpty()) return this.draw()
      this.selection = new T.Box3Helper(bounds.expandByScalar(0.045), 0x7451ff)
      this.selection.material.depthTest = false
      this.selection.renderOrder = 10
      this.scene.add(this.selection)
    }
    this.draw()
  }
  ray(e) {
    const b = this.canvas.getBoundingClientRect()
    const ray = new T.Raycaster()
    ray.setFromCamera(
      { x: ((e.clientX - b.left) * 2) / b.width - 1, y: 1 - ((e.clientY - b.top) * 2) / b.height },
      this.camera,
    )
    return ray
  }
  pick(e) {
    const objects = this.items.filter((o) => o.parent === this.scene && o.visible)
    for (const hit of this.ray(e).intersectObjects(objects, true)) {
      let item,
        visible = true
      for (let m = hit.object; m !== this.scene; m = m.parent) {
        if (!m.visible) visible = false
        if (!item && m.userData.n) item = m
      }
      if (visible && item) return item.userData.id
    }
    return 0
  }
  deform(t, reset = false) {
    this.sky.material.uniforms.clock.value = t
    if (this.dust) {
      this.dust.material.uniforms.clock.value = t
      this.dust.material.uniforms.flow.value.fromArray(this.world.current)
    }
    for (const o of this.items) {
      if (!o.deform) continue
      o.updateWorldMatrix(true, false)
      o.deform(t, this.world, o.matrixWorld, reset)
    }
  }
  play(manual = false) {
    if (this.playing) return
    this.select(0)
    this.orbitTime = 0
    this.playing = true
    this.player = this.items.find((o) => o.visible && o.userData.n.action === 'player')
    this.island = this.items.find((o) => o.visible && o.userData.n.kind === 'island')
    this.goal = null
    this.points = 0
    this.total = this.items.filter((o) => o.visible && o.userData.n.action === 'collect').length
    this.report()
    const start = performance.now()
    let last = start,
      slowFrames = 0
    const animate = (now) => {
      // Keep interactive controls responsive on software-rendered displays.
      // Offline export uses the manual clock and always keeps full resolution.
      if (now - last > 95) slowFrames++
      if (slowFrames === 3 && this.renderer.getPixelRatio() > 0.75) {
        this.renderer.setPixelRatio(0.75)
      }
      this.tick((now - start) / 1000, Math.min(0.23, (now - last) / 1000))
      last = now
      this.render()
      this.raf = requestAnimationFrame(animate)
    }
    if (!manual) animate(start)
  }
  report(message) {
    this.onEvent?.({ message, score: this.points, total: this.total, player: !!this.player })
  }
  collect(o) {
    o.visible = false
    this.points++
    this.report()
  }
  disturb(point, strength = this.world.impulse) {
    for (const item of this.items) if (item.visible) item.impulse?.(point, strength)
  }
  setWireframe(value) {
    for (const item of this.items) {
      if (item.parent !== this.scene) continue
      item.traverse((o) => {
        if (o.isMesh && !o.userData.shade) for (const m of [o.material].flat()) m.wireframe = !!value
      })
    }
    this.draw()
  }
  activate(e) {
    const o = this.items[this.pick(e) - 1]
    const n = o?.userData.n
    if (this.world.impulse && !this.player && (!n || n.action === 'none')) {
      const plane = new T.Plane().setFromNormalAndCoplanarPoint(
        this.camera.getWorldDirection(new T.Vector3()),
        this.controls.target,
      )
      const point = this.ray(e).ray.intersectPlane(plane, new T.Vector3())
      if (point) this.disturb(point)
    }
    if (n?.action === 'collect' && !this.player) return this.collect(o)
    if (['count', 'toggle'].includes(n?.action)) {
      const state = o.userData
      state.count = n.action === 'toggle' ? 1 - (state.count || 0) : (state.count || 0) + 1
      if (n.action === 'toggle' && n.target) {
        for (const item of this.items) {
          if (item.userData.n.group === n.target) item.visible = !item.visible
        }
      }
      state.pressed = performance.now()
      this.report(
        (n.label || n.kind) +
          ' · ' +
          (n.action === 'toggle' ? (state.count ? 'On' : 'Off') : state.count),
      )
    } else if (this.player) {
      this.goal =
        n?.action === 'collect'
          ? o.position.clone()
          : this.ray(e).ray.intersectPlane(new T.Plane(up, -this.player.position.y), new T.Vector3())
    }
  }
  tick(t, dt) {
    if (this.world.orbit) {
      const delta = (t - (this.orbitTime ?? 0)) * this.world.orbit * rad
      this.camera.position.sub(this.controls.target).applyAxisAngle(up, delta).add(this.controls.target)
      this.controls.update()
      this.orbitTime = t
    }
    const player = this.player
    if (player) {
      const p = player.position
      const key = (a, b) => Number(this.keys.has('Key' + a) || this.keys.has('Arrow' + b))
      let step = new T.Vector3(
        key('D', 'Right') - key('A', 'Left'),
        0,
        key('S', 'Down') - key('W', 'Up'),
      )
      step.applyAxisAngle(up, this.controls.getAzimuthalAngle())
      if (this.goal) {
        step.subVectors(this.goal, p)
        step.y = 0
        if (step.length() < 0.06) this.goal = null
      }
      if (step.length() > 0.01) {
        player.rotation.y = Math.atan2(step.x, step.z)
        p.add(step.clampLength(0, dt * 3.85))
        if (this.island) {
          const local = this.island.worldToLocal(p.clone())
          local.x = T.MathUtils.clamp(local.x, -3.6, 3.6)
          local.z = T.MathUtils.clamp(local.z, -2.86, 2.86)
          p.copy(this.island.localToWorld(local))
        }
        p.y = player.userData.n.at[1] + Math.abs(Math.sin(t * 14)) * 0.13
      } else p.y = player.userData.n.at[1]
    }
    for (const o of this.items) {
      if (!o.visible || o === player) continue
      const { n, id, count, pressed } = o.userData
      const wave = Math.sin(t * 2 + id * 1.65)
      if (n.motion === 'spin') o.rotation.y = n.turn[1] * rad + t * 2.3
      if (n.motion === 'sway') o.rotation.z = n.turn[2] * rad + wave * 0.22
      if (n.motion === 'float') o.position.y = n.at[1] + wave * 0.127
      if (n.motion === 'bounce') o.position.y = n.at[1] + Math.abs(Math.sin(t * 3)) * 0.75
      if (n.drop) o.position.y = dropState(n, this.world.gravity, t).height
      let scale = n.motion === 'pulse' ? 1 + 0.13 * wave : 1
      if (n.track) {
        const v = sampleTrack(o.userData.keys, t, n.ease, n.repeat, o.userData.frame)
        o.position.set(n.at[0] + v[0], n.at[1] + v[1], n.at[2] + v[2])
        o.rotation.set(
          (n.turn[0] + v[3]) * rad,
          (n.turn[1] + v[4]) * rad,
          (n.turn[2] + v[5]) * rad,
          'YXZ',
        )
        scale = v[6]
      }
      if (pressed && performance.now() - pressed < 160) scale *= 0.88
      else if (n.action === 'toggle' && count) scale *= 1.12
      o.scale.setScalar(n.size * scale)
      if (
        player &&
        n.action === 'collect' &&
        Math.hypot(player.position.x - o.position.x, player.position.z - o.position.z) <
          0.68 * player.userData.n.size
      )
        this.collect(o)
    }
    this.deform(t)
  }
  stop() {
    cancelAnimationFrame(this.raf)
    this.playing = false
    this.keys.clear()
    this.load(this.nodes, !!this.world.orbit)
    this.resize()
  }
  destroy() {
    cancelAnimationFrame(this.paint)
    cancelAnimationFrame(this.raf)
    this.events.abort()
    this.observer.disconnect()
    this.controls?.dispose()
    this.sun.shadow.dispose()
    dispose(this.scene)
    this.renderer.dispose()
  }
}
export async function mount(canvas, source) {
  await ready
  const stage = new Stage(canvas)
  stage.load(source)
  stage.play()
  return stage
}
