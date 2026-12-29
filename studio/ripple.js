import original from '../examples/ripple.buddy'
import { NativeStage } from '../src/native.js'
import { parse, props, format } from '../src/language.js'
import {
  createIcons,
  createElement,
  Download,
  CodeXml,
  RotateCcw,
  Waves,
  Grid3x3,
  Play,
  Pause,
  X,
} from 'lucide'

createIcons({ icons: { Download, CodeXml, RotateCcw, Waves, Grid3x3, Play, Pause, X } })
const el = (id) => document.getElementById(id)
const canvas = document.querySelector('canvas')
const dialog = document.querySelector('dialog')
const controls = [...document.querySelectorAll('input')]
const clamp = (n, lo, hi) => Math.max(lo, Math.min(n, hi))

function start() {
  const stage = new NativeStage(canvas)
  let source,
    nodes,
    water,
    playing = true,
    time = 0,
    last = performance.now(),
    dirty = true,
    drag,
    change
  const showValue = (input) => {
    document.querySelector('output[for="' + input.id + '"]').textContent = (+input.value).toFixed(2)
  }
  const setPlaying = (on) => {
    playing = on
    el('play').replaceChildren(createElement(on ? Pause : Play))
    el('play').setAttribute('aria-label', on ? 'Pause' : 'Play')
    last = performance.now()
    dirty = true
  }
  function load(text) {
    clearTimeout(change)
    const next = parse(text)
    const first = next.find((n) => n.kind === 'liquid' && !n.hidden)
    if (!first) throw Error('Include a liquid for the water controls.')
    stage.load(text)
    source = text
    nodes = next
    water = first
    time = 0
    for (const input of controls) {
      const n = input.id === 'gravity' ? nodes[0] : water
      input.value = props(n)[input.id]
      showValue(input)
    }
    setPlaying(true)
  }

  function tick(now) {
    const dt = clamp((now - last) / 1000, 0, 0.1)
    last = now
    if (playing && !dialog.open) {
      time += dt
      stage.tick(time)
      dirty = true
    }
    if (dirty) {
      stage.render()
      dirty = false
    }
    requestAnimationFrame(tick)
  }
  function stir(x = 0.39, y = 0.05) {
    stage.tap(x, y)
    setPlaying(true)
  }
  function orbit(dx, dy) {
    stage.angle += dx
    stage.pitch = clamp(stage.pitch + dy, 6, 86)
    dirty = true
  }
  el('play').onclick = () => setPlaying(!playing)
  el('stir').onclick = () => stir()
  el('wire').onclick = () => {
    stage.wire = !stage.wire
    el('wire').setAttribute('aria-pressed', String(stage.wire))
    dirty = true
  }
  el('reset').onclick = () => {
    if (stage.wire) el('wire').click()
    load(original)
  }
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId)
    drag = { x: e.clientX, y: e.clientY, moved: false }
  }
  canvas.onpointermove = (e) => {
    if (!drag) return
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y
    if (!drag.moved && Math.hypot(dx, dy) < 4) return
    drag = { x: e.clientX, y: e.clientY, moved: true }
    orbit(-dx * 0.36, dy * 0.32)
  }
  canvas.onpointerup = (e) => {
    if (drag && !drag.moved) {
      const r = canvas.getBoundingClientRect()
      stir(((e.clientX - r.left) * 2) / r.width - 1, 1 - ((e.clientY - r.top) * 2) / r.height)
    }
    drag = null
  }
  canvas.onpointercancel = () => {
    drag = null
  }
  canvas.onkeydown = (e) => {
    if (e.key === 'Enter') stir()
    else if (e.key.startsWith('Arrow')) {
      e.preventDefault()
      orbit(
        e.key === 'ArrowRight' ? 6 : e.key === 'ArrowLeft' ? -6 : 0,
        e.key === 'ArrowUp' ? 4 : e.key === 'ArrowDown' ? -4 : 0,
      )
    }
  }
  for (const input of controls)
    input.oninput = () => {
      const n = input.id === 'gravity' ? nodes[0] : water
      n[input.id] = +input.value
      showValue(input)
      source = format(nodes)
      // Changing a wave parameter starts a fresh release. Coalesce pointer moves.
      clearTimeout(change)
      change = setTimeout(() => {
        const angle = stage.angle,
          pitch = stage.pitch
        load(source)
        stage.angle = angle
        stage.pitch = pitch
      }, 75)
    }
  el('source').onclick = () => {
    el('code').value = source
    el('error').textContent = ''
    dialog.showModal()
  }
  el('original').onclick = () => {
    el('code').value = original
  }
  el('run').onclick = () => {
    try {
      load(el('code').value)
      dialog.close()
    } catch (e) {
      el('error').textContent = e.message
    }
  }
  el('close').onclick = () => dialog.close()
  el('save').onclick = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([source], { type: 'text/plain' }))
    a.download = 'ripple.buddy'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 30000)
  }
  new ResizeObserver(() => {
    dirty = true
  }).observe(canvas)
  load(original)
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) setPlaying(false)
  requestAnimationFrame(tick)
}
try {
  start()
} catch (e) {
  el('message').textContent = e.message
  el('message').hidden = false
}
