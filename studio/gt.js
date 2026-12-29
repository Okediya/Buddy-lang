import { NativeStage } from '../src/native.js'
import original from '../examples/rove-gt.buddy'
import {
  createIcons,
  createElement,
  Camera,
  CodeXml,
  Orbit,
  Play,
  Pause,
  Lightbulb,
  Box,
  Scan,
  X,
  Download,
} from 'lucide'
createIcons({ icons: { Camera, CodeXml, Orbit, Play, Lightbulb, Box, Scan, X, Download } })
const el = (id) => document.getElementById(id)
const canvas = document.querySelector('canvas'),
  panel = document.querySelector('aside'),
  editor = el('code')
const paint = [
  ['#fe4509', 'Solar orange'],
  ['#c8d0de', 'Liquid silver'],
  ['#8e071b', 'Garnet red'],
  ['#135778', 'Pacific blue'],
  ['#34383d', 'Graphite'],
]
const buttons = document.querySelectorAll('[data-view]')
const pressed = (button, active) => button.setAttribute('aria-pressed', String(active))
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
let timeout
function notice(message, sticky = false) {
  clearTimeout(timeout)
  el('notice').textContent = message
  el('notice').hidden = false
  if (!sticky)
    timeout = setTimeout(() => {
      el('notice').hidden = true
    }, 2600)
}
function download(blob, file) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = file
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
function open() {
  const stage = new NativeStage(canvas)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  let playing = false,
    orbit = false,
    time = 0,
    dirty = true,
    view = 'hero',
    last = 0,
    moving = false,
    applied
  const update = () => {
    for (const b of buttons) pressed(b, view === b.dataset.view)
    pressed(el('lamps'), stage.lamps)
    pressed(el('mesh'), stage.wire)
    pressed(el('play'), playing)
    pressed(el('orbit'), orbit)
    el('play').replaceChildren(createElement(playing ? Pause : Play))
    el('play').setAttribute('aria-label', (el('play').title = playing ? 'Pause wheels' : 'Spin wheels'))
    const color = stage.items.find((o) => o.n.finish === 'lacquer')?.n.color.toLowerCase()
    for (const b of el('paint').querySelectorAll('button')) pressed(b, color === b.dataset.hex)
    el('paintName').textContent = paint.find((p) => p[0] === color)?.[1] ?? 'Custom'
    dirty = true
  }
  const custom = () => {
    if (view || orbit || moving) {
      view = ''
      orbit = false
      moving = false
      update()
    }
    dirty = true
  }
  function preset(id) {
    const w = stage.world
    const [angle, pitch, zoom] = {
      hero: [w.angle, w.pitch, 1],
      side: [90, 6, 0.99],
      front: [0, 7, 1.22],
      back: [180, 7, 1.22],
    }[id]
    const from = [stage.angle, stage.pitch, stage.zoom]
    const delta = ((((angle - from[0]) % 360) + 540) % 360) - 180
    const start = performance.now()
    orbit = false
    view = id
    moving = (now) => {
      const t = reduced ? 1 : clamp((now - start) / 610, 0, 1),
        f = t * t * (3 - 2 * t)
      stage.angle = from[0] + delta * f
      stage.pitch = from[1] + (pitch - from[1]) * f
      stage.zoom = from[2] + (zoom - from[2]) * f
      if (t === 1) moving = false
    }
    update()
  }
  function load(keep = false) {
    try {
      const camera = [stage.angle, stage.pitch, stage.zoom]
      stage.load(editor.value)
      applied = editor.value
      if (keep) {
        ;[stage.angle, stage.pitch, stage.zoom] = camera
        stage.tick(time)
        ;[stage.angle, stage.pitch, stage.zoom] = camera
      } else {
        time = 0
        view = 'hero'
        orbit = false
        moving = false
        stage.wire = false
        stage.lamps = true
        playing = Boolean(stage.world.orbit) && !reduced
      }
      el('status').className = ''
      el('status').textContent = stage.items.length + ' objects · WebGL 2 · Ctrl + Enter to run'
      update()
      return true
    } catch (e) {
      el('status').className = 'error'
      el('status').textContent = e.message
      if (!applied) throw e
      return false
    }
  }
  for (const [hex, name] of paint) {
    const b = document.createElement('button')
    b.title = name
    b.setAttribute('aria-label', name)
    b.dataset.hex = hex
    b.style.setProperty('--color', hex)
    b.onclick = () => {
      const draft = editor.value
      const next = draft
        .split('\n')
        .map((line) => {
          if (!/^\s*(loft|tube|lathe)\b/.test(line)) return line
          const masked = line.replace(/"(?:[^"\\]|\\.)*"|\/\/.*$/g, (m) => ' '.repeat(m.length))
          const match = /\bcolor\s+(#[a-f\d]{6})/i.exec(masked)
          if (!match || !/\bfinish\s+lacquer\b/.test(masked)) return line
          const position = match.index + match[0].length - 7
          return line.slice(0, position) + hex + line.slice(position + 7)
        })
        .join('\n')
      if (next === draft) return
      editor.value = next
      editor.setSelectionRange(0, 0)
      editor.scrollTop = 0
      if (!load(true)) {
        editor.value = draft
        notice('Fix the source error before changing the paint.')
      }
    }
    el('paint').insertBefore(b, el('paintName'))
  }
  editor.value = original
  editor.setSelectionRange(0, 0)
  load()
  function render(now) {
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0
    last = now
    if (!document.hidden && (dirty || moving || playing || orbit)) {
      if (playing) {
        time += dt
        stage.tick(time)
      }
      if (moving) moving(now)
      if (orbit) stage.angle += dt * 19
      const quality = playing || orbit || moving || pointers.size ? 1 : 1.55
      stage.pixelRatio = Math.min(
        Math.max(quality, devicePixelRatio),
        quality * 1.35,
        3000 / canvas.clientWidth,
        2400 / canvas.clientHeight,
      )
      stage.render()
      dirty = false
    }
    requestAnimationFrame(render)
  }
  const pointers = new Map()
  const pinch = () => {
    const [a, b] = pointers.values()
    return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))
  }
  const zoom = (f) => {
    custom()
    stage.zoom = clamp(stage.zoom * f, 0.56, 2.65)
  }
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  }
  canvas.onpointermove = (e) => {
    const p = pointers.get(e.pointerId)
    if (!p) return
    const dx = e.clientX - p.x,
      dy = e.clientY - p.y
    const before = pointers.size === 2 ? pinch() : 0
    p.x = e.clientX
    p.y = e.clientY
    if (before) return zoom(pinch() / before)
    custom()
    stage.angle -= (dx * 300) / canvas.clientWidth
    stage.pitch = clamp(stage.pitch + (dy * 140) / canvas.clientHeight, 2, 86)
  }
  canvas.onlostpointercapture = (e) => {
    pointers.delete(e.pointerId)
    dirty = true
  }
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      zoom(Math.exp(-e.deltaY * 0.001))
    },
    { passive: false },
  )
  canvas.onkeydown = (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return
    e.preventDefault()
    custom()
    stage.angle += (e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0) * 8
    stage.pitch = clamp(
      stage.pitch + (e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0) * 5,
      2,
      86,
    )
  }
  for (const b of buttons) b.onclick = () => preset(b.dataset.view)
  el('play').onclick = () => {
    playing = !playing
    update()
  }
  el('orbit').onclick = () => {
    view = ''
    moving = false
    orbit = !orbit
    update()
  }
  el('lamps').onclick = () => {
    stage.lamps = !stage.lamps
    update()
  }
  el('mesh').onclick = () => {
    stage.wire = !stage.wire
    update()
  }
  el('reset').onclick = () => preset('hero')
  el('source').onclick = () => {
    panel.hidden = false
    editor.focus()
    if (!editor.selectionStart) editor.scrollTop = 0
  }
  el('close').onclick = () => {
    panel.hidden = true
    el('source').focus()
  }
  el('restore').onclick = () => {
    editor.value = original
    editor.setSelectionRange(0, 0)
    editor.scrollTop = 0
    load()
  }
  el('run').onclick = () => load()
  el('save').onclick = () => download(new Blob([editor.value], { type: 'text/plain' }), 'rove-gt.buddy')
  el('photo').onclick = () => {
    stage.render()
    canvas.toBlob((b) => {
      if (b) download(b, 'ROVE-GT.png')
      else notice('Could not save this view.')
    }, 'image/png')
  }
  editor.oninput = () => {
    el('status').className = ''
    el('status').textContent = 'Draft · Run to preview the changes.'
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panel.hidden) el('close').click()
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !panel.hidden) load()
  })
  new ResizeObserver(() => {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    stage.offset = w < 566 && h > 540 ? 0.11 : w < 781 && h > 540 ? 0.058 : 0.018
    dirty = true
  }).observe(canvas)
  requestAnimationFrame(render)
}
try {
  open()
} catch (e) {
  notice('Cannot start the 3D viewer. ' + e.message, true)
}
