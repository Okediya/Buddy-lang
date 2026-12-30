import {
  createIcons,
  AudioLines,
  Plug,
  ChevronRight,
  SquareTerminal,
  CirclePlay,
  CarFront,
  Copy,
  Menu,
  Link2,
  Maximize2,
  Box,
  Palette,
  PanelsTopLeft,
  BrainCircuit,
  Network,
  Sparkles,
  Play,
  FileCode2,
  ChevronDown,
  Undo2,
  RotateCcw,
  Download,
  FolderOpen,
  ArrowUpRight,
  Bot,
  X,
} from 'lucide'
import { Stage, ready } from '../src/runtime.js'
import { CanvasRenderer } from './canvas-renderer.js'
import { check, parseProgram } from '../src/agent.js'
import { compile } from '../src/ml.js'
import { mountApp, escapeHTML } from '../src/web.js'
import { connect } from './connect.js'
import { mountRove } from './rove.js'
import { renderPainting } from '../src/painting.js'
import { voicePlayer } from './voice-player.js'
import storm from '../examples/voice/storm.buddy'
import dialogue from '../examples/voice/hello.buddy'
import narrator from '../examples/voice/narrator.buddy'
import cast from '../examples/voice/cast.buddy'
import shore from '../examples/voice/shore.buddy'
import sunset from '../examples/paintings/sunset.buddy'
import light from '../examples/paintings/light.buddy'
import ripple from '../examples/ripple.buddy'
import slosh from '../examples/slosh.buddy'
import ignition from '../examples/ignition.buddy'
import gt from '../examples/rove-gt.buddy'
import rove from '../examples/rove-01.buddy'
import medusa from '../examples/medusa.buddy'
import grove from '../examples/grove.buddy'
import coral from '../examples/coral.buddy'
import lilac from '../examples/lilac.buddy'
import game from '../examples/game.buddy'
import motion from '../examples/timeline.buddy'
import dashboard from '../examples/dashboard.buddy'
import counter from '../examples/apps/counter.buddy'
import gallery from '../examples/apps/gallery.buddy'
import xor from '../examples/ml/xor.buddy'
import line from '../examples/ml/line.buddy'
import iris from '../examples/ml/iris.buddy'
import tokens from '../examples/ml/tokens.buddy'
import digits from '../examples/ml/digits.buddy'
createIcons({
  icons: {
    AudioLines,
    Plug,
    ChevronRight,
    SquareTerminal,
    CirclePlay,
    CarFront,
    Copy,
    Menu,
    Link2,
    Maximize2,
    Box,
    Palette,
    PanelsTopLeft,
    BrainCircuit,
    Network,
    Sparkles,
    Play,
    FileCode2,
    ChevronDown,
    Undo2,
    RotateCcw,
    Download,
    FolderOpen,
    ArrowUpRight,
    Bot,
    X,
  },
})
const $ = (id) => document.getElementById(id)
const code = $('code'),
  output = $('output'),
  studio = $('playground'),
  example = $('example')
const hello = `world "Hello, Buddy" background #e3dfff
text "Hello, Buddy!" at 0 3.8 0
island "Meadow"
fox "Pip" at 0 0 1 size 1.15
tree at -2.6 0 -1.2
tree at 2.5 0 -1.5 size 0.8
bush at -2.3 0 1
mushroom at 2.3 0 1
coin at 1.65 1.25 1 motion spin action collect`
const starters = {
  world: {
    hello,
    'rove-01': rove,
    ripple,
    slosh,
    'rove-gt': gt,
    medusa,
    ignition,
    grove,
    game,
    coral,
    lilac,
    motion,
    dashboard,
  },
  painting: { sunset, light },
  voice: { storm, dialogue, narrator, cast, shore },
  app: { counter, gallery },
  model: { xor, line, iris },
  network: { digits, tokens },
}
const builtIns = new Set(Object.values(starters).flatMap(Object.keys))
const pending = new Set(),
  drafts = {},
  last = {
    world: 'hello',
    voice: 'storm',
    painting: 'sunset',
    app: 'counter',
    model: 'xor',
    network: 'digits',
  }
let kind = 'world',
  name = 'hello',
  disposer,
  worker,
  revision = 0,
  undo,
  noticeTimer,
  errors = [],
  syntaxTimer
function notify(msg) {
  clearTimeout(noticeTimer)
  $('note').textContent = msg
  $('note').hidden = false
  noticeTimer = setTimeout(() => ($('note').hidden = true), 3400)
}
async function copy(text, msg = 'Copied') {
  try {
    await navigator.clipboard.writeText(text)
    if ($('assistant').open) $('ai-status').textContent = msg
    else notify(msg)
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    ;(document.querySelector('dialog[open]') || document.body).append(area)
    area.select()
    const ok = document.execCommand('copy')
    area.remove()
    if (ok) notify(msg)
    else prompt('Copy this text', text)
  }
}
function download(text, filename) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/octet-stream' }))
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 15000)
}
function expanded(on) {
  studio.classList.toggle('expanded', on)
  $('expand').title = on ? 'Exit full screen' : 'Expand playground'
  $('expand').setAttribute('aria-label', $('expand').title)
  document.querySelector('#expand svg').style.transform = on ? 'rotate(90deg)' : ''
}
$('expand').onclick = () => expanded(!studio.classList.contains('expanded'))
$('mobile').onclick = () =>
  $('mobile').setAttribute('aria-expanded', String($('navlinks').classList.toggle('open')))
$('navlinks').onclick = () => {
  $('navlinks').classList.remove('open')
  $('mobile').setAttribute('aria-expanded', 'false')
}
$('watch').onclick = () => {
  $('movie').showModal()
  document
    .querySelector('video')
    .play()
    .catch(() => {})
}
$('movie').onclose = () => document.querySelector('video').pause()
for (const d of document.querySelectorAll('dialog')) {
  d.querySelector('.close').onclick = () => d.close()
  d.onclick = (e) => {
    const r = d.getBoundingClientRect()
    if (
      e.target === d &&
      (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
    )
      d.close()
  }
}
for (const b of document.querySelectorAll('[data-copy]'))
  b.onclick = () => copy(b.dataset.copy, 'Install command copied')
function repaint() {
  const lines = code.value.split('\n')
  $('nums').textContent = lines.map((_, i) => i + 1).join('\n') + '\n'
  $('paint').innerHTML =
    lines
      .map((line) => {
        let cursor = 0,
          text = ''
        for (const m of line.matchAll(
          /\/\/.*|"(?:[^"\\]|\\.)*"|#[a-fA-F0-9]{6}|-?\d+(?:\.\d+)?|[\w]+/g,
        )) {
          const word = m[0],
            tag = word.startsWith('//')
              ? 'i'
              : word[0] === '"'
                ? 'em'
                : /^[-#\d]/.test(word)
                  ? 'span'
                  : m.index === line.search(/\S/)
                    ? 'b'
                    : 'u'
          text +=
            escapeHTML(line.slice(cursor, m.index)) +
            '<' +
            tag +
            '>' +
            escapeHTML(word) +
            '</' +
            tag +
            '>'
          cursor = m.index + word.length
        }
        return text + escapeHTML(line.slice(cursor))
      })
      .join('\n') + '\n'
  sync()
}
function sync() {
  $('nums').scrollTop = $('paint').scrollTop = code.scrollTop
  $('paint').scrollLeft = code.scrollLeft
}
function report() {
  clearTimeout(syntaxTimer)
  const result = check(code.value)
  errors = result.diagnostics
  const err = errors[0]
  $('check').classList.toggle('bad', !result.ok)
  $('check').textContent = err
    ? 'Line ' +
      err.line +
      ', col ' +
      err.column +
      ' · ' +
      err.message +
      (err.hint ? ' · ' + err.hint : '')
    : '✓ Valid ' + result.kind + ' · ' + code.value.split('\n').length + ' lines'
  $('check').title = err ? 'Go to error' : 'Check program'
  return result
}
$('check').onclick = () => {
  report()
  if (!errors.length) return
  const { line, column } = errors[0]
  const start =
    code.value
      .split('\n')
      .slice(0, line - 1)
      .reduce((n, s) => n + s.length + 1, 0) +
    column -
    1
  code.focus()
  code.setSelectionRange(start, start + 1)
  code.scrollTop = Math.max(0, (line - 3) * parseFloat(getComputedStyle(code).lineHeight))
}
code.oninput = () => {
  drafts[name] = code.value
  const preview = output.querySelector('.voice-status')
  if (preview && !output.querySelector('.voice-save').hidden)
    preview.textContent = 'Code changed. Press Run to update the audio.'
  repaint()
  clearTimeout(syntaxTimer)
  syntaxTimer = setTimeout(report, 200)
}
code.onscroll = sync
function clearView() {
  revision++
  disposer?.()
  disposer = null
  worker?.terminate()
  worker = null
  $('run').querySelector('span').textContent = 'Run'
  output.replaceChildren()
  $('hud').textContent = ''
}
function hint(text) {
  $('hud').textContent = text
}
async function scene(canvas, src, rev, main = false) {
  await ready
  if (rev !== revision || !canvas.isConnected) return { destroy() {} }
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, preserveDrawingBuffer: true })
  const stage = new Stage(canvas, gl ? undefined : new CanvasRenderer(canvas))
  try {
    stage.load(src)
    stage.controls.enablePan = false
    stage.controls.enableZoom = false
    if (!gl) canvas.style.background = stage.world.background
    const animated = stage.nodes.some(
      (n) =>
        n.action ||
        n.motion ||
        n.track ||
        n.orbit ||
        n.particles ||
        n.pulse ||
        n.medium === 'water' ||
        n.kind === 'liquid' ||
        n.kind === 'strands',
    )
    if (main) {
      stage.onEvent = ({ message, score, total, player }) => {
        if (message) hint(message)
        else if (total)
          hint(
            score === total
              ? 'All coins collected!'
              : (player ? 'Move with WASD or tap · ' : 'Tap a coin · ') + score + ' / ' + total,
          )
        else hint('Drag to rotate')
      }
      hint(
        stage.nodes.some((n) => n.kind === 'liquid')
          ? 'Tap the water · Drag to rotate'
          : 'Drag to rotate',
      )
    }
    const manual =
      !animated ||
      (matchMedia('(prefers-reduced-motion: reduce)').matches &&
        !stage.nodes.some((n) => n.action === 'player'))
    if (manual) {
      const onEvent = stage.onEvent
      stage.onEvent = (data) => {
        onEvent?.(data)
        stage.draw()
      }
    }
    if (main && !manual) {
      const original = stage.render.bind(stage)
      let visible = true
      const observer = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting
      })
      observer.observe(canvas)
      stage.render = () => {
        if (visible && !document.querySelector('dialog[open]')) original()
      }
      const dispose = stage.destroy.bind(stage)
      stage.destroy = () => {
        observer.disconnect()
        dispose()
      }
    }
    stage.play(manual)
    const destroy = stage.destroy.bind(stage)
    stage.destroy = () => {
      destroy()
      gl?.getExtension('WEBGL_lose_context')?.loseContext()
    }
    return stage
  } catch (e) {
    stage.destroy()
    throw e
  }
}
function predictions({ model, metrics: m, history, predictions }) {
  const result = document.createElement('div')
  result.className = 'results'
  const best = m.test ?? m.train
  const fmt = (v) => Number(v.toPrecision(4))
  const max = Math.max(Number.EPSILON, ...history.map((h) => h.loss))
  const path = history
    .map((h) => [4 + (332 * h.epoch) / m.epochs, 93 - (85 * h.loss) / max].join(','))
    .join(' ')
  result.innerHTML = `<strong>${m.parameters} parameters · ${m.epochs} epochs</strong><h3>Training complete</h3>
    <p>Loss changed from ${fmt(m.initialLoss)} to ${fmt(m.train.loss)}</p>
    <svg role="img" aria-label="Training loss curve" viewBox="0 0 340 100"><polyline points="${path}" fill="none" stroke="#7047f5" stroke-width="3"/></svg>
    <p>${m.test ? 'Held-out test' : 'Training set'} · ${best.rows} rows · ${best.accuracy === undefined ? 'MSE ' + fmt(best.loss) : fmt(best.accuracy * 100) + '% accuracy'}</p>
    <form><input aria-label="Comma-separated inputs" required><button>Predict</button></form>
    <div role="status"></div><button type="button">Save model JSON</button>`
  const form = result.querySelector('form'),
    input = form.querySelector('input'),
    answer = result.querySelector('[role=status]')
  const predict = compile(model)
  input.value = (predictions[0]?.x ?? Array(model.inputs).fill(0)).join(', ')
  form.onsubmit = (e) => {
    e?.preventDefault()
    try {
      const p = predict(input.value.split(',').map((n) => (n.trim() ? Number(n) : NaN)))
      answer.textContent = p.values
        ? 'Output ' + p.values.map(fmt).join(', ')
        : 'Class ' + p.class + ' · ' + fmt(p.probabilities[p.class] * 100) + '% probability'
    } catch (e) {
      answer.textContent = e.diagnostic?.message ?? e.message
    }
  }
  form.onsubmit()
  result.lastElementChild.onclick = () => download(JSON.stringify(model), name + '.json')
  output.append(result)
}
async function run(preview = false) {
  const result = report()
  if (!result.ok) {
    $('check').click()
    return
  }
  pending.delete(name)
  clearView()
  const rev = revision,
    src = code.value
  try {
    if (result.kind === 'world') {
      const canvas = document.createElement('canvas')
      canvas.setAttribute('aria-label', 'Interactive Buddy scene')
      canvas.tabIndex = 0
      output.append(canvas)
      const s = await scene(canvas, src, rev, true)
      if (rev !== revision) s.destroy()
      else {
        disposer = () => s.destroy()
        if (name === 'rove-01') {
          mountRove(s, src, code, notify, () => code.oninput())
        }
      }
    } else if (result.kind === 'voice') {
      disposer = voicePlayer(output, src, name, preview && src === storm)
      if (!preview && matchMedia('(max-width:720px)').matches)
        output.scrollIntoView({ block: 'nearest' })
    } else if (result.kind === 'painting') {
      const { width, height, data } = renderPainting(src)
      const canvas = document.createElement('canvas')
      canvas.setAttribute('aria-label', result.summary.title)
      canvas.width = width
      canvas.height = height
      canvas.className = 'painted'
      canvas.style.objectFit = 'contain'
      canvas.getContext('2d').putImageData(new ImageData(data, width, height), 0, 0)
      output.append(canvas)
      const save = document.createElement('button')
      save.className = 'save-art'
      save.textContent = 'Save PNG'
      const filename = name
      save.onclick = () =>
        canvas.toBlob((blob) => {
          if (blob) download(blob, filename + '.png')
        })
      output.append(save)
    } else if (result.kind === 'app') {
      const root = document.createElement('div')
      root.className = 'app-view'
      output.append(root)
      const app = mountApp(root, src, { mountScene: (c, s) => scene(c, s, rev) })
      disposer = () => app.destroy()
    } else if (result.kind === 'network') {
      const { shape, parameters } = result.summary
      const nodes = parseProgram(src)
      output.innerHTML =
        '<div class="results"><strong>Validated · ' +
        parameters.toLocaleString() +
        ' parameters</strong><h3>' +
        escapeHTML(nodes[0].label) +
        '</h3><ol>' +
        nodes
          .slice(1)
          .map((l) => '<li>' + escapeHTML(Object.values(l).join(' ')) + '</li>')
          .join('') +
        '</ol><p>Output shape · ' +
        shape.join(' × ') +
        '</p><p>Download this program to train in Python.</p><a class="quiet more" href="https://github.com/Okediya/Buddy-lang/blob/main/AI.md#pytorch" target="_blank" rel="noopener">PyTorch guide ↗</a></div>'
    } else {
      worker = new Worker('./trainer.js', { type: 'module' })
      hint('Training locally…')
      $('run').querySelector('span').textContent = 'Cancel'
      worker.onmessage = ({ data }) => {
        if (rev !== revision) return
        clearView()
        if (data.error) hint(data.error.message)
        else predictions(data)
      }
      worker.onerror = () => {
        clearView()
        hint('Worker unavailable. Try the CLI training example.')
      }
      worker.postMessage(src)
    }
  } catch (e) {
    if (rev === revision) {
      clearView()
      hint(e.message)
    }
  }
}
function setSource(value, execute = true) {
  code.value = value
  code.scrollTop = code.scrollLeft = 0
  repaint()
  if (execute) run(true)
  else {
    clearView()
    report()
    hint('Review the code, then select Run.')
  }
}
function choose(next, file = last[next], execute = true) {
  if (
    (location.hash === '#rove-01' && file !== 'rove-01') ||
    (location.hash === '#painting' && next !== 'painting') ||
    (location.hash === '#voice' && next !== 'voice')
  )
    history.replaceState(null, '', '#playground')
  kind = next
  name = file
  studio.classList.toggle('show-rove', name === 'rove-01')
  $('open-rove').setAttribute('aria-current', name === 'rove-01' ? 'true' : 'false')
  $('open-rove').querySelector('span').textContent = name === 'rove-01' ? 'ROVE 01' : 'Try ROVE 01'
  last[kind] = name
  for (const b of document.querySelectorAll('[data-mode]'))
    b.setAttribute('aria-pressed', String(b.dataset.mode === kind))
  example.replaceChildren(...Object.keys(starters[kind]).map((k) => new Option(k + '.buddy', k)))
  example.value = name
  setSource(drafts[name] ?? starters[kind][name], execute && !pending.has(file))
}
function incoming(value, reason) {
  if (typeof value !== 'string' || value.length > 65536) {
    notify('Source must fit in 65,536 characters.')
    return
  }
  const type = check(value).kind
  const target = Object.hasOwn(starters, type) ? type : 'world'
  const key = reason + '-' + target
  starters[target][key] = value
  drafts[key] = value
  pending.add(key)
  choose(target, key, false)
  studio.scrollIntoView()
}
function apply(value) {
  undo = { kind, name, source: code.value }
  $('undo-draft').hidden = false
  incoming(value, 'draft')
}
$('undo-draft').onclick = () => {
  if (!undo) return
  drafts[undo.name] = undo.source
  choose(undo.kind, undo.name, false)
  undo = null
  $('undo-draft').hidden = true
}
$('run').onclick = () => {
  if (worker) {
    clearView()
    hint('Training stopped.')
  } else run()
}
$('reset').onclick = () => {
  if (code.value !== starters[kind][name] && !confirm('Replace your changes with the original example?'))
    return
  delete drafts[name]
  choose(kind, name, builtIns.has(name))
}
$('copy-code').onclick = () => copy(code.value, 'Source copied')
$('download').onclick = () => download(code.value, name + '.buddy')
$('upload').onclick = () => $('file').click()
$('file').onchange = async (e) => {
  const file = e.target.files[0]
  e.target.value = ''
  if (!file) return
  if (file.size > 262144) return notify('Choose a smaller source file.')
  incoming(await file.text(), 'import')
}
$('share').onclick = () => {
  if (name === 'rove-01' && code.value === rove)
    return copy(location.origin + location.pathname + '#rove-01', 'ROVE 01 link copied')
  const value = encodeURIComponent(code.value)
  if (value.length > 24000) return notify('Too large for a reliable link. Use Download source.')
  copy(
    location.origin + location.pathname + '#code=' + value,
    'Link copied. Anyone with it can read your source.',
  )
}
for (const b of document.querySelectorAll('[data-mode]'))
  b.onclick = () => {
    choose(b.dataset.mode)
    if (b.dataset.mode === 'painting') history.replaceState(null, '', '#painting')
    if (b.dataset.mode === 'voice') history.replaceState(null, '', '#voice')
  }
function openRove() {
  choose('world', 'rove-01')
  studio.scrollIntoView()
}
$('open-rove').onclick = (e) => {
  if (location.hash === '#rove-01' && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
    e.preventDefault()
    studio.scrollIntoView()
  }
}
example.onchange = () => {
  if (example.value === 'rove-01') {
    history.replaceState(null, '', '#rove-01')
    openRove()
  } else choose(kind, example.value)
}
$('open-grove').onclick = () => {
  choose('world', 'grove')
  studio.scrollIntoView()
}
for (const b of document.querySelectorAll('[data-find]'))
  b.onclick = () => {
    $('open-grove').click()
    const i = code.value.indexOf('\n' + b.dataset.find + ' ') + 1
    code.focus({ preventScroll: true })
    code.setSelectionRange(i, code.value.indexOf('\n', i))
  }
document.addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]')) return
  if (e.key === 'Escape') expanded(false)
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault()
    $('run').click()
  }
})
const guides = [
  [
    'world',
    'hello',
    'Make a 3D scene',
    'Change a fox, move the camera, and collect a coin.',
    'LANGUAGE.md',
    [
      'Press Try in playground. Drag the preview to orbit the scene.',
      'Find <code>fox "Pip"</code>. Add <code>color #9955ff</code> at the end of that line and press Run.',
      'Change the first coordinate after <code>at</code> from 0 to 1 to move Pip to the right. Run again, then tap the coin.',
    ],
  ],
  [
    'voice',
    'storm',
    'Direct a conversation',
    'Write two voices, add rain, and download a stereo clip.',
    'VOICE.md',
    [
      'Press play to hear Lights out. The sample was rendered from <code>storm.buddy</code>.',
      'Change the first speaker to <code>luna</code> or <code>jasper</code>. Replace the words inside a <code>say</code> line. Choose Run to synthesize on your device. The first run downloads about 38 MB.',
      'Put <code>sound bird at 0 volume 0.2</code> on its own line. Run again and choose Save WAV.',
    ],
  ],
  [
    'painting',
    'sunset',
    'Paint a sunset',
    'Mix light, shadows and reflections with soft brush marks.',
    'PAINTING.md',
    [
      'Open Afterglow. Each <code>dab</code> changes the color around a point on the panel.',
      'Change <code>layer "Sun" strength 1</code> to <code>layer "Sun" strength 0.25</code>. Press Run to soften the sunlight.',
      'Change <code>grain 5</code> to <code>grain 0</code> for a smooth finish. Run again and select Save PNG.',
    ],
  ],
  [
    'app',
    'counter',
    'Build a web app',
    'Use state, a loop, and a reusable card to make a counter.',
    'APPS.md',
    [
      'Open the starter and press Next step in the preview. The count changes without a server.',
      'Find <code>set count = count + 1</code>. Change 1 to 2, then press Run and Next step.',
      'Replace <code>range(3)</code> with <code>range(4)</code> and run it again. The grid lays out an extra card.',
    ],
  ],
  [
    'model',
    'xor',
    'Train your first model',
    'Teach a small neural network when two switches differ.',
    'AI.md',
    [
      'Open the starter. Four <code>sample</code> lines give the expected answers for two switches. Only different inputs have label 1.',
      'When training finishes, enter <code>1, 0</code> and press Predict. Try <code>1, 1</code>. The predicted class should switch from 1 to 0.',
      'Select <code>iris.buddy</code> to test on held-out data. Download model JSON to use the weights with the CLI.',
    ],
  ],
]
for (const [i, [type, file, title, desc, path, steps]] of guides.entries()) {
  const b = document.createElement('button')
  b.innerHTML =
    document.querySelector('[data-mode="' + type + '"] svg').outerHTML +
    '<h3>' +
    title +
    '</h3><p>' +
    desc +
    '</p><span>Start tutorial ↗</span>'
  b.onclick = () => {
    $('lesson-title').textContent = title
    $('instructions').innerHTML =
      '<ol>' +
      steps.map((s) => '<li>' + s + '</li>').join('') +
      '</ol><a target="_blank" rel="noopener" href="https://github.com/Okediya/Buddy-lang/blob/main/' +
      path +
      '">Read the reference ↗</a>'
    $('try').onclick = () => {
      $('learn').close()
      choose(type, file)
      studio.scrollIntoView()
    }
    $('learn').showModal()
  }
  $('lessons').append(b)
}
function handleURL() {
  if (location.hash === '#voice') {
    choose('voice')
    studio.scrollIntoView()
    return
  }
  if (location.hash === '#painting') {
    choose('painting')
    studio.scrollIntoView()
    return
  }
  if (location.hash === '#rove-01') return openRove()
  if (location.hash.startsWith('#code=')) {
    try {
      incoming(decodeURIComponent(location.hash.slice(6)), 'shared')
    } catch {
      notify('Invalid shared link.')
    }
  }
}
if (
  location.hash === '#voice' ||
  location.hash === '#painting' ||
  location.hash === '#rove-01' ||
  location.hash.startsWith('#code=')
)
  handleURL()
else choose('world')
window.addEventListener('hashchange', handleURL)
connect({ check, mode: () => kind, apply, copy, notify })
