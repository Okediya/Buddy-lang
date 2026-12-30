import './style.css'
import { openLab } from './lab.js'
import { isModel } from './model-language.js'
import { renderClip } from './video.js'
import * as T from 'three'
import { Stage, ready } from './runtime.js'
import { parse, format, props, kinds } from './language.js'
import { sculptLimit } from './sculpt.js'
import { $, icon, btn, sep, esc, cap, properties, layers, axes, docs } from './ui.js'
import game from '../examples/game.buddy?raw'
import app from '../examples/dashboard.buddy?raw'
import motion from '../examples/motion.buddy?raw'
import medusa from '../examples/medusa.buddy?raw'
import blank from '../examples/blank.buddy?raw'

const starters = { game, app, motion, blank, medusa }
const get = (k) => {
  try {
    return localStorage.getItem('buddy-lang01-' + k) ?? localStorage.getItem('strata01-' + k)
  } catch {
    return null
  }
}
const set = (k, s) => {
  try {
    localStorage.setItem('buddy-lang01-' + k, s)
  } catch {
    toast('Storage unavailable. Export your source to save.')
  }
}
const canvas = $('#world'),
  source = $('#source'),
  panel = $('#inspector'),
  menu = $('#menu')
let stage,
  current,
  nodes,
  selected = 0,
  tool = 'select',
  tab = 'properties',
  code = false,
  expanded = false
let undo = [],
  redo = [],
  lastValid = '',
  lastInput = 0,
  timer,
  recording = false,
  drag
const cleanName = () => nodes[0].label.replace(/[^a-z0-9_-]+/gi, '-').toLowerCase()
function toast(t) {
  clearTimeout(timer)
  $('#status').textContent = t
  timer = setTimeout(() => ($('#status').textContent = ''), 3000)
}
const choice = (key, label, active, glyph = key) => btn(key, label, label, active ? 'active' : '', glyph)
function header() {
  $('#mode').innerHTML = choice('design', 'Design', !code) + choice('code', 'Code', code)
  $('#actions').innerHTML =
    btn('docs', 'Documentation', 'Docs', 'docs') +
    (stage.playing
      ? btn('stop', 'Stop', 'Stop', 'outline playbtn')
      : btn('play', 'Preview', 'Preview', 'outline playbtn')) +
    btn('export', 'Export', 'Export', 'primary').replace('</button>', icon('chevron') + '</button>')
  $('#project').innerHTML =
    btn('project', 'Scene menu', nodes[0].label, 'title', 'box').replace(
      '</button>',
      icon('chevron') + '</button>',
    ) +
    sep +
    btn('undo', 'Undo') +
    btn('redo', 'Redo')
  $('[data-do=undo]').disabled = !undo.length
  $('[data-do=redo]').disabled = !redo.length
  $('#examples').innerHTML =
    choice('game', 'Game', current === 'game') +
    choice('app', 'Dashboard', current === 'app') +
    choice('motion', 'Motion', current === 'motion') +
    btn('lab', 'Model lab', 'Models') +
    sep +
    btn('blank', 'Blank world', '', current === 'blank' ? 'active' : '', 'plus')
  $('#corner').innerHTML =
    btn('adjust', 'Properties', '', 'adjust float', 'properties') +
    btn('expand', expanded ? 'Exit full view' : 'Full view', '', 'float', expanded ? 'shrink' : 'expand')
  $('#file').innerHTML =
    icon('source') +
    '<span class="clip">' +
    esc(cleanName()) +
    '.buddy</span>' +
    btn('clipboard', 'Copy source', '', '', 'copy')
}
function tools() {
  $('#tools').innerHTML =
    btn('select', 'Select  V', '', tool === 'select' ? 'active' : '') +
    btn('hand', 'Pan  H', '', tool === 'hand' ? 'active' : '') +
    sep +
    btn('add-text', 'Add text  T', '', '', 'text') +
    btn('shapes', '3D shapes', '', '', 'box') +
    btn('components', 'UI elements', '', '', 'panel') +
    btn('add-table', 'Add table', '', '', 'table') +
    btn('add-chart', 'Add chart', '', '', 'chart') +
    sep +
    btn('library', 'More objects', '', '', 'plus')
  canvas.classList.toggle('hand', tool === 'hand')
  stage.controls.mouseButtons.LEFT = tool === 'select' ? T.MOUSE.ROTATE : T.MOUSE.PAN
  stage.controls.touches.ONE = tool === 'select' ? T.TOUCH.ROTATE : T.TOUCH.PAN
}
function inspector() {
  const fields = $('#fields'),
    prev = fields.scrollTop
  $('#tabs').innerHTML =
    choice('properties', 'Properties', tab === 'properties') +
    choice('layers', 'Layers', tab === 'layers') +
    btn('hide', 'Close panel', '', 'close', 'close')
  fields.innerHTML = tab === 'properties' ? properties(nodes[selected]) : layers(nodes, selected)
  fields.scrollTop = prev
}
function select(i, show = true) {
  selected = i
  stage.select(i)
  tab = 'properties'
  panel.classList.toggle('show', show && i !== 0)
  inspector()
  $('#fields').scrollTop = 0
}
function highlight() {
  $('pre').innerHTML =
    source.value
      .split('\n')
      .map((line) =>
        esc(line).replace(/(&quot;.*?&quot;|^\s*\w+|#[a-f0-9]{6}|-?\d+\.?\d*)/gi, (s, _, i) => {
          const tag = s.startsWith('&quot;') ? 'i' : i === 0 ? 'b' : 'em'
          return '<' + tag + '>' + s + '</' + tag + '>'
        }),
      )
      .join('\n') + '\n'
  syncScroll()
}
function syncScroll() {
  $('pre').scrollLeft = source.scrollLeft
  $('pre').scrollTop = source.scrollTop
}
function apply(
  text,
  { reset = false, history = true, renderFields = true, typing = false, id = selected } = {},
) {
  let next
  try {
    next = parse(text)
  } catch (err) {
    if (typing) {
      $('#check').textContent = err.message
      $('#check').className = 'error'
    } else toast(err.message)
    return false
  }
  if (history && text !== lastValid) {
    if ((!typing && renderFields) || Date.now() - lastInput > 650) {
      undo.push(lastValid)
      if (undo.length > 80) undo.shift()
    }
    redo = []
  }
  lastInput = typing || !renderFields ? Date.now() : 0
  nodes = next
  lastValid = text
  selected = next[id] ? id : 0
  if (!typing) source.value = text
  set(current, text)
  stage.load(nodes, reset)
  if (selected) stage.select(selected)
  $('#check').className = ''
  $('#check').innerHTML = icon('ok') + 'Valid scene · ' + (nodes.length - 1) + ' objects'
  if (!typing) highlight()
  header()
  tools()
  if (renderFields) inspector()
  return true
}
function switchScene(key, custom) {
  current = key
  set('current', key)
  panel.classList.remove('show')
  undo = []
  redo = []
  tool = 'select'
  tab = 'properties'
  const initial = custom ?? get(key) ?? starters[key]
  if (!apply(initial, { reset: true, history: false, id: 0 }))
    apply(starters[key], { reset: true, history: false, id: 0 })
  if (key === 'blank' && nodes.length === 1) toast('Use T for text or + to add an object')
}
function historyStep(from, to) {
  if (!from.length) return
  to.push(lastValid)
  apply(from.pop(), { id: 0, history: false })
}
function update(i, node, renderFields = true) {
  // Retain unrelated lines, inline comments and whitespace on visual edits.
  const lines = lastValid.split('\n')
  const original = nodes[i]
  const rename = original.kind === 'joint' && node && node.label !== original.label
  let count = -1
  for (const [line, text] of lines.entries()) {
    if (!text.trim() || text.trim().startsWith('//') || /^\s*(band|pigment)\s/.test(text)) continue
    const current = nodes[++count]
    if (count !== i && (!rename || current.parent !== original.label)) continue
    const replacement = count === i ? node : { ...current, parent: node.label }
    if (!replacement) {
      if (current.kind === 'sculpt') {
        let end = line + 1
        while (end < lines.length && /^\s*((band|pigment)\s|\/\/|$)/.test(lines[end])) {
          if (/^\s*(band|pigment)\s/.test(lines[end])) lines[end] = ''
          end++
        }
      }
      lines.splice(line, 1)
      break
    }
    const comment = text.match(/"(?:[^"\\]|\\.)*"|\/\/.*$/g)?.find((x) => x.startsWith('//'))
    lines[line] = format([replacement]).split('\n')[0].trim() + (comment ? ' ' + comment : '')
  }
  return apply(lines.join('\n'), { id: node ? selected : 0, renderFields })
}
function add(kind, dup = false) {
  const pos = stage.controls.target
    .clone()
    .add(stage.camera.getWorldDirection(new T.Vector3()).multiplyScalar(-1.85))
  const at = pos.toArray().map((v) => +v.toFixed(2))
  const turn = [0, Math.round((stage.controls.getAzimuthalAngle() * 180) / Math.PI), 0]
  const n = dup ? structuredClone(nodes[selected]) : { kind, at, turn }
  if (dup) {
    n.at = [...props(n).at]
    n.at[0] = +(n.at[0] + 0.65).toFixed(2)
    if (n.action === 'player') delete n.action
  } else {
    if (['button', 'text', 'table', 'chart'].includes(kind)) n.label = cap(kind)
    if (['tree', 'flower', 'mushroom', 'fox', 'island', 'rock', 'bush'].includes(kind)) n.at[1] = 0
    if (kind === 'sculpt')
      n.bands =
        '350,-350,#ff8743,#4291fa 350,-350,#ff8743,#4291fa|350,-350,#ffc244,#6b44ff 350,-350,#ffc244,#6b44ff'
    if (kind === 'text') n.size = 0.87
  }
  if (n.kind === 'joint') {
    let id = nodes.length
    do {
      n.label = 'Joint ' + id++
    } while (nodes.some((o) => o.kind === 'joint' && o.label === n.label))
  }
  tool = 'select'
  const i = nodes.length
  if (apply(lastValid.trimEnd() + '\n' + format([n]), { id: i })) {
    select(i)
    if (!dup && kind === 'text') $('[data-prop=label]')?.select()
  }
}
function propChange(input, final) {
  const p = input.dataset.prop
  if (!p) return
  const node = { ...nodes[selected] },
    axis = input.dataset.axis
  let v = input.type === 'checkbox' ? input.checked : input.value
  if (['range', 'number'].includes(input.type)) {
    if (v === '') {
      if (final) inspector()
      return
    }
    v = +v
    if (input.type === 'range') {
      input.style.setProperty('--pos', (100 * (v - input.min)) / (input.max - input.min) + '%')
      input.previousElementSibling.textContent = v + input.dataset.suffix
    }
  }
  if (input.type === 'color') {
    input.parentElement.children[0].style.background = v
    input.parentElement.children[1].textContent = v.toUpperCase()
  }
  if (axis !== undefined) {
    node[p] = [...props(node)[p]]
    node[p][+axis] = v
  } else if (
    v === '' &&
    (['group', 'target', 'parent'].includes(p) ||
      (p === 'label' && !['text', 'button', 'world', 'joint'].includes(node.kind)))
  )
    delete node[p]
  else node[p] = v
  if (final && JSON.stringify(nodes[selected]) === JSON.stringify(node)) {
    lastInput = 0
    return
  }
  const valid = update(selected, node, false)
  if (final) lastInput = 0
  if (final && (!valid || input.tagName === 'SELECT')) inspector()
}
$('#fields').addEventListener('input', (e) => {
  if (['text', 'color', 'range'].includes(e.target.type)) propChange(e.target, false)
})
$('#fields').addEventListener('change', (e) => propChange(e.target, true))
source.oninput = () => {
  highlight()
  apply(source.value, { typing: true, id: 0 })
}
source.onscroll = syncScroll
function mode(next) {
  if (!next && code && source.value !== lastValid) {
    if (!confirm('The code has an error. Return to the last valid scene and discard this draft?')) return
    apply(lastValid, { history: false, id: 0 })
  }
  code = next
  document.body.classList.toggle('code', code)
  $('#editor').hidden = !code
  panel.hidden = code
  select(0)
  header()
}
function popup(anchor, html, side = false) {
  menu.innerHTML = html
  menu.hidden = false
  const r = anchor.getBoundingClientRect()
  const left = side ? r.right + 14 : r.left
  const top = side ? r.top : r.bottom + 7
  menu.style.top = Math.max(6, Math.min(top, innerHeight - menu.offsetHeight - 8)) + 'px'
  menu.style.left = Math.min(innerWidth - menu.offsetWidth - 10, left) + 'px'
}
function openTools(anchor, options) {
  popup(
    anchor,
    options.map((k) => btn('add-' + k, 'Add ' + k, cap(k), '', k)).join(''),
    innerWidth > 550 && innerHeight > 600,
  )
}
function remove() {
  if (selected && update(selected, null)) select(0)
}
function view(full) {
  expanded = full
  document.body.classList.toggle('expanded', full)
  header()
}
function play(manual = false) {
  panel.classList.remove('show')
  select(0)
  document.body.classList.add('playing')
  stage.resize()
  stage.play(manual)
  canvas.focus()
  header()
}
function stop() {
  if (recording) {
    recording.abort()
    return
  }
  $('#hud').replaceChildren()
  document.body.classList.remove('playing')
  stage.stop()
  tools()
  header()
}
function download(blob, ext) {
  if (!blob) throw Error('Your browser could not create this file')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = cleanName() + '.' + ext
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
async function exportFile(ext) {
  if (ext === 'buddy')
    return download(new Blob([code ? source.value : lastValid], { type: 'text/plain' }), ext)
  if (ext === 'html') {
    const { page } = await import('./page.js')
    return download(new Blob([page(lastValid)], { type: 'text/html' }), ext)
  }
  if (ext === 'glb') {
    const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js')
    const scene = new T.Scene()
    for (const item of stage.items) {
      if (!item.visible || item.parent !== stage.scene) continue
      const copy = item.clone(),
        shades = []
      copy.name = item.userData.n.label || item.userData.n.kind
      copy.traverse((o) => {
        if (o.userData.shade) shades.push(o)
      })
      shades.forEach((o) => o.removeFromParent())
      scene.add(copy)
    }
    const bytes = await new GLTFExporter().parseAsync(scene, { binary: true })
    return download(new Blob([bytes], { type: 'model/gltf-binary' }), ext)
  }
  if (ext === 'png') {
    stage.select(0)
    stage.render()
    const image = await new Promise((resolve) => canvas.toBlob(resolve))
    stage.select(selected)
    return download(image, ext)
  }
  if (ext === 'webm') {
    recording = new AbortController()
    try {
      play(true)
      const clip = await renderClip(stage, recording.signal, (n, total) => {
        $('#hud').textContent = 'Rendering video · ' + n + ' / ' + total
      })
      if (clip) download(clip, ext)
    } finally {
      recording = false
      stop()
    }
  }
}
async function act(cmd, el) {
  if (
    code &&
    source.value !== lastValid &&
    (cmd === 'play' || (cmd.startsWith('save-') && cmd !== 'save-buddy'))
  ) {
    toast('Fix the highlighted error before rendering this draft.')
    return
  }
  if (cmd.startsWith('add-')) return add(cmd.slice(4))
  if (cmd.startsWith('layer-')) return select(+cmd.slice(6))
  if (cmd.startsWith('eye-')) {
    const id = +cmd.slice(4)
    return update(id, { ...nodes[id], hidden: !nodes[id].hidden })
  }
  if (cmd.startsWith('save-')) return exportFile(cmd.slice(5))
  if (Object.hasOwn(starters, cmd)) return cmd === current ? undefined : switchScene(cmd)
  switch (cmd) {
    case 'lab':
      openLab()
      break
    case 'design':
    case 'code':
      view(false)
      mode(cmd === 'code')
      break
    case 'play':
      play()
      break
    case 'stop':
      stop()
      break
    case 'restart':
      stage.stop()
      stage.play()
      break
    case 'project':
      popup(
        el,
        btn('rename', 'Rename scene', 'Rename scene') +
          btn('import', 'Open source', 'Open .buddy file') +
          btn('save-buddy', 'Save source', 'Save source', '', 'source') +
          '<hr>' +
          btn('medusa', 'Open Medusa', 'Medusa · living 3D', '', 'shell') +
          btn('restore', 'Reset example', 'Reset example'),
      )
      break
    case 'rename': {
      const name = prompt('Scene name', nodes[0].label)?.trim()
      if (name) update(0, { ...nodes[0], label: name })
      break
    }
    case 'import':
      $('#open').click()
      break
    case 'restore':
      apply(starters[current], { reset: true, id: 0 })
      break
    case 'export':
      popup(
        el,
        [
          ['buddy', 'Buddy Lang source', 'source'],
          ['html', 'Playable HTML', 'code'],
          ['glb', '3D model', 'box'],
          ['png', 'Image', 'png'],
          ['webm', 'Video · 6s', 'webm'],
        ]
          .map(([ext, label, glyph]) =>
            btn('save-' + ext, label, label, '', glyph).replace(
              '</button>',
              '<small>.' + ext + '</small></button>',
            ),
          )
          .join(''),
      )
      break
    case 'undo':
      historyStep(undo, redo)
      break
    case 'redo':
      historyStep(redo, undo)
      break
    case 'select':
    case 'hand':
      tool = cmd
      tools()
      break
    case 'shapes':
      openTools(el, [...kinds.slice(1, 5), ...kinds.slice(kinds.indexOf('joint'))])
      break
    case 'components':
      openTools(el, ['panel', 'button', 'chart', 'table'])
      break
    case 'library':
      openTools(el, kinds.slice(9, kinds.indexOf('joint')))
      break
    case 'reset':
      stage.reset()
      tools()
      break
    case 'plus':
      stage.zoom *= 1.2
      break
    case 'minus':
      stage.zoom /= 1.2
      break
    case 'normal':
      stage.zoom = 1
      break
    case 'expand':
      view(!expanded)
      break
    case 'adjust':
      panel.classList.toggle('show')
      break
    case 'hide':
      panel.classList.remove('show')
      break
    case 'properties':
    case 'layers':
      tab = cmd
      inspector()
      break
    case 'deselect':
      select(0)
      break
    case 'copy':
      add(nodes[selected].kind, true)
      break
    case 'delete':
      remove()
      break
    case 'clipboard':
      await navigator.clipboard.writeText(source.value)
      toast('Source copied')
      break
    case 'docs':
      $('#docs').innerHTML = docs()
      $('#docs').showModal()
      break
    case 'dismiss':
      $('#docs').close()
      break
  }
}
$('#open').onchange = async (e) => {
  const file = e.target.files[0]
  e.target.value = ''
  if (!file) return
  try {
    if (file.size > sculptLimit + 3 * 65536) throw Error('File too large')
    const text = await file.text()
    if (isModel(text)) return openLab(text)
    parse(text)
    if (get('blank') && get('blank') !== blank && !confirm('Replace the custom scene in the + slot?'))
      return
    switchScene('blank', text)
  } catch (err) {
    toast(err.message)
  }
}
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-do]')
  menu.hidden = true
  if (el) act(el.dataset.do, el).catch((err) => toast(err.message))
  if (e.target === $('#docs')) $('#docs').close()
})
document.addEventListener('keydown', (e) => {
  if (!stage || $('#docs').open || $('#lab').open) return
  if (e.key === 'Escape') {
    if (stage.playing) return stop()
    if (!menu.hidden) {
      menu.hidden = true
      return
    }
    if (expanded) return view(false)
    if (code) return mode(false)
    select(0)
    return
  }
  if (stage.playing) return
  const mod = e.metaKey || e.ctrlKey,
    k = e.key.toLowerCase()
  if (mod && k === 's') {
    e.preventDefault()
    exportFile('buddy')
    return
  }
  if (code || e.target.matches('textarea,input,select')) return
  if (mod) {
    if (k === 'z' || k === 'y') {
      e.preventDefault()
      act(e.shiftKey || k === 'y' ? 'redo' : 'undo')
    }
    if (k === 'd' && selected) {
      e.preventDefault()
      act('copy')
    }
  } else if (!e.altKey) {
    const cmd = {
      v: 'select',
      h: 'hand',
      f: 'reset',
      t: 'add-text',
      delete: 'delete',
      backspace: 'delete',
    }[k]
    if (cmd) {
      e.preventDefault()
      act(cmd)
    }
  }
})
canvas.addEventListener(
  'pointerdown',
  (e) => {
    menu.hidden = true
    if (stage.playing || code || expanded || tool !== 'select' || e.button !== 0 || !e.isPrimary) return
    const i = stage.pick(e)
    if (!i) {
      select(0)
      return
    }
    stage.controls.enabled = false
    canvas.setPointerCapture(e.pointerId)
    const obj = stage.items[i - 1]
    const plane = new T.Plane().setFromNormalAndCoplanarPoint(
      stage.camera.getWorldDirection(new T.Vector3()),
      obj.getWorldPosition(new T.Vector3()),
    )
    drag = {
      i,
      plane,
      from: obj.parent.worldToLocal(stage.ray(e).ray.intersectPlane(plane, new T.Vector3())),
      start: obj.position.clone(),
      x: e.clientX,
      y: e.clientY,
    }
    select(i, false)
  },
  { capture: true },
)
canvas.addEventListener('pointermove', (e) => {
  if (!drag || !e.isPrimary || Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return
  const point = stage.ray(e).ray.intersectPlane(drag.plane, new T.Vector3())
  if (!point) return
  const item = stage.items[drag.i - 1]
  item.position.copy(item.parent.worldToLocal(point).sub(drag.from).add(drag.start))
  drag.at = item.position.toArray().map((v) => +v.toFixed(2))
  stage.deform(0, true)
  stage.select(drag.i)
})
function release() {
  if (!drag) return
  stage.controls.enabled = true
  if (drag.at) {
    if (!update(drag.i, { ...nodes[drag.i], at: drag.at })) stage.load(nodes, false)
  }
  select(drag.i, !drag.at)
  drag = null
}
canvas.addEventListener('pointerup', release)
canvas.addEventListener('pointercancel', release)
$('#axes').dataset.do = 'reset'
$('#zoom').innerHTML =
  btn('minus', 'Zoom out') +
  '<button data-do="normal" id="pct" title="100% zoom"></button>' +
  btn('plus', 'Zoom in') +
  sep +
  btn('reset', 'Fit view')
async function start() {
  await ready
  stage = new Stage(canvas)
  let orientation = ''
  stage.onView = () => {
    const view = stage.camera.quaternion.toArray().join(',') + stage.zoom
    if (view === orientation) return
    orientation = view
    $('#pct').textContent = Math.round(stage.zoom * 100) + '%'
    const q = stage.camera.quaternion.clone().invert()
    $('#axes').innerHTML = axes((a) => new T.Vector3(...a).applyQuaternion(q))
  }
  stage.onEvent = ({ message, score, total, player }) => {
    $('#hud').innerHTML = message
      ? esc(message)
      : total
        ? icon('coin') +
          score +
          ' / ' +
          total +
          (score === total
            ? ' · All collected!' + btn('restart', 'Play again', 'Play again', '', 'restore')
            : player
              ? ' · WASD, arrows or tap to move'
              : ' · Click to collect')
        : nodes.some((n) => ['toggle', 'count'].includes(n.action))
          ? 'Click a button to interact'
          : 'Drag to orbit · Scroll to zoom'
  }
  switchScene(Object.hasOwn(starters, get('current')) ? get('current') : 'game')
}
start().catch((err) => {
  console.error(err)
  $('#examples').innerHTML = btn('lab', 'Model lab', 'Models')
  $('#status').textContent = 'Could not start the 3D view. Check WebGL 2 and reload. ' + err.message
})
