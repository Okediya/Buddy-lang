import { NativeStage } from '../src/native.js'
import { parse, format } from '../src/language.js'
import medusa from '../examples/medusa.buddy'
import ignition from '../examples/ignition.buddy'
const examples = { medusa, ignition }
import { createElement, createIcons, Pause, Play, CodeXml, Orbit, Box, Download, X } from 'lucide'
const el = (id) => document.getElementById(id)
const panel = document.querySelector('aside')
const canvas = document.querySelector('canvas')
createIcons({ icons: { Play, CodeXml, Orbit, Box, Download, X } })
async function open() {
  const stage = new NativeStage(canvas)
  const editor = el('code')
  let active = 'medusa'
  const drafts = { ...examples }
  const valid = { ...examples }
  let time = 0,
    last = 0,
    playing = !matchMedia('(prefers-reduced-motion: reduce)').matches
  let wire = false,
    orbit = true,
    slow = 0,
    orbitRate
  const button = el('play')
  function controls() {
    button.setAttribute('aria-label', (button.title = playing ? 'Pause' : 'Play'))
    button.replaceChildren(createElement(playing ? Pause : Play))
    el('orbit').setAttribute('aria-pressed', String(orbit))
    el('mesh').setAttribute('aria-pressed', String(wire))
  }
  function run() {
    try {
      stage.load(editor.value)
      valid[active] = editor.value
      stage.zoom = 0.9
      time = 0
      last = performance.now()
      orbitRate = stage.world.orbit || 20
      orbit = !!stage.world.orbit
      el('flow').value = stage.world.current[0]
      el('amount').textContent = stage.world.current[0].toFixed(1)
      stage.wire = wire
      controls()
      el('message').className = ''
      el('message').textContent = 'Running ' + stage.items.length + ' objects'
      document.querySelector('h1').textContent = stage.world.label
      document.title = stage.world.label + ' · Buddy Lang'
      el('guide').textContent =
        'Drag to orbit   ·   Pinch or scroll to zoom   ·   ' +
        (stage.world.medium === 'water' ? 'Tap the water' : 'Tap the exhaust')
      stage.render()
    } catch (e) {
      if (!stage.world) throw e
      el('message').className = 'error'
      el('message').textContent = e.message
    }
  }
  editor.value = examples[active]
  run()
  el('switch').onclick = () => {
    drafts[active] = editor.value
    active = active === 'medusa' ? 'ignition' : 'medusa'
    el('file').textContent = active + '.buddy'
    el('switch').textContent = active === 'medusa' ? 'Try the rocket →' : 'Try the jellyfish →'
    editor.value = drafts[active]
    wire = false
    run()
    if (el('message').className === 'error') {
      const error = el('message').textContent
      editor.value = valid[active]
      run()
      editor.value = drafts[active]
      el('message').className = 'error'
      el('message').textContent = error
    }
  }
  function animate(now) {
    if (playing) {
      const dt = Math.max(0, Math.min(0.1, (now - last) / 1000))
      if (dt > 0.08 && ++slow === 4 && stage.pixelRatio > 0.85) stage.pixelRatio = 0.85
      time += dt
      stage.tick(time)
      stage.render()
    }
    last = now
    requestAnimationFrame(animate)
  }
  requestAnimationFrame(animate)
  button.onclick = () => {
    playing = !playing
    controls()
  }
  function setOrbit(value) {
    orbit = value
    stage.world.orbit = orbit ? orbitRate : 0
    controls()
  }
  el('orbit').onclick = () => setOrbit(!orbit)
  const touches = new Map()
  let drag = false
  const clamp = (x, min, max) => Math.min(max, Math.max(min, x))
  function pinch() {
    const [a, b] = touches.values()
    return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))
  }
  function zoom(ratio) {
    stage.zoom = clamp(stage.zoom * ratio, 0.17, 11)
    stage.render()
  }
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId)
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
    drag = touches.size > 1
  })
  canvas.addEventListener('pointermove', (e) => {
    const p = touches.get(e.pointerId)
    if (!p) return
    const dx = e.clientX - p.x,
      dy = e.clientY - p.y
    if (!drag && Math.hypot(dx, dy) < 6) return
    drag = true
    const before = touches.size > 1 ? pinch() : 0
    p.x = e.clientX
    p.y = e.clientY
    if (before) return zoom(pinch() / before)
    if (orbit) setOrbit(false)
    stage.angle -= (dx * 230) / canvas.clientHeight
    stage.pitch = clamp(stage.pitch + (dy * 230) / canvas.clientHeight, -89, 89)
    stage.render()
  })
  canvas.addEventListener('pointerup', (e) => {
    if (!drag && touches.has(e.pointerId)) {
      const rect = canvas.getBoundingClientRect()
      stage.tap(
        (2 * (e.clientX - rect.left)) / rect.width - 1,
        1 - (2 * (e.clientY - rect.top)) / rect.height,
      )
    }
    touches.delete(e.pointerId)
  })
  canvas.addEventListener('lostpointercapture', (e) => touches.delete(e.pointerId))
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      zoom(Math.exp(-e.deltaY * 0.001))
    },
    { passive: false },
  )
  new ResizeObserver(() => {
    stage.offset = canvas.clientHeight > 470 ? Math.min(0.14, 78 / canvas.clientHeight) : 0
    stage.render()
  }).observe(canvas)
  el('mesh').onclick = () => {
    wire = !wire
    stage.wire = wire
    stage.render()
    controls()
  }
  el('flow').oninput = () => {
    const value = Number(el('flow').value)
    stage.world.current = [value, ...stage.world.current.slice(1)]
    el('amount').textContent = value.toFixed(1)
    // Keep edits and comments outside the world line, even while a draft is in progress.
    const lines = editor.value.split('\n')
    const index = lines.findIndex((line) => line.trim() && !line.trim().startsWith('//'))
    if (index < 0) return
    try {
      const [header] = parse(lines[index])
      header.current = [value, ...(header.current ?? [0, 0, 0]).slice(1)]
      const comment = lines[index].match(/"(?:[^"\\]|\\.)*"|\/\/.*$/g)?.find((x) => x.startsWith('//'))
      lines[index] = format([header]).trimEnd() + (comment ? ' ' + comment : '')
      editor.value = lines.join('\n')
    } catch {
      el('message').className = 'error'
      el('message').textContent = 'Current changed in preview only. Fix the world line to save it.'
    }
  }
  el('sourceButton').onclick = () => {
    panel.hidden = false
    editor.focus()
  }
  el('close').onclick = () => {
    panel.hidden = true
    el('sourceButton').focus()
  }
  el('reset').onclick = () => {
    editor.value = examples[active]
    wire = false
    run()
  }
  el('run').onclick = run
  el('save').onclick = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([editor.value], { type: 'text/plain' }))
    a.download = active + '.buddy'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 30000)
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panel.hidden) el('close').click()
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) run()
  })
}
open().catch((err) => {
  el('failure').hidden = false
  el('failure').textContent = 'This scene needs WebGL 2. ' + err.message
})
