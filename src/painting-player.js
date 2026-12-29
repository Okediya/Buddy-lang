import { paintSurface, parsePainting } from './painting.js'

const $ = (id) => document.getElementById(id)
const source = JSON.parse($('source').textContent)
const lines = source.split(/\r?\n/)
const canvas = $('canvas')
const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true })
const icons = {
  pause: 'M6 5h4v14H6ZM14 5h4v14h-4Z',
  play: 'M7 4 20 12 7 20Z',
  replay: 'M4 11a8 8 0 1 1 2 7M4 4v7h7',
  close: 'M5 5l14 14M5 19 19 5',
}
function icon(button, name, title) {
  button.innerHTML = '<svg viewBox="0 0 24 24"><path d="' + icons[name] + '"/></svg>'
  button.title = title
  button.setAttribute('aria-label', title)
}
function download(blob, name) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}

// Paginate the original lines, including comments, without inserting program
// text as markup or creating hundreds of thousands of DOM nodes.
function inspector(name) {
  const step = 120
  let start = 0
  const options = $('layers')
  options.add(new Option('Painting source', 0))
  lines.forEach((line, i) => {
    const m = line.match(/^\s*layer\s+("(?:[^"\\]|\\.)*")/)
    if (m) options.add(new Option(options.length + ' · ' + JSON.parse(m[1]), i))
  })
  function page(at) {
    start = Math.min(lines.length - 1, Math.max(0, at))
    const end = Math.min(start + step, lines.length)
    const pre = $('text')
    pre.replaceChildren()
    const token = (tag, text) => {
      const el = document.createElement(tag)
      el.textContent = text
      pre.append(el)
    }
    for (let i = start; i < end; i++) {
      token('i', String(i + 1).padStart(5) + '   ')
      for (const part of lines[i].match(/\/\/.*|"(?:[^"\\]|\\.)*"|\s+|\S+/g) || []) {
        if (!part.trim()) pre.append(part)
        else
          token(
            part.startsWith('//')
              ? 'i'
              : part.startsWith('"')
                ? 'em'
                : /^(painting|layer|dab)$/.test(part)
                  ? 'b'
                  : /^[-#0-9.]/.test(part)
                    ? 'span'
                    : 'u',
            part,
          )
      }
      pre.append('\n')
    }
    pre.scrollTop = pre.scrollLeft = 0
    $('pages').textContent = start + 1 + '–' + end
    $('prev').disabled = start === 0
    $('next').disabled = end === lines.length
    for (const option of options.options) if (+option.value <= start) option.selected = true
  }
  options.onchange = () => page(+options.value)
  $('prev').onclick = () => page(start - step)
  $('next').onclick = () => page(start + step)
  $('close').onclick = () => $('code').close()
  $('save').onclick = () =>
    download(new Blob([source], { type: 'text/plain;charset=utf-8' }), name + '.buddy')
  return () => {
    page(start)
    $('code').showModal()
  }
}

function mount() {
  const nodes = parsePainting(source)
  const { label, width, height, grain } = nodes[0]
  const file = label.replace(/[^a-z0-9_-]+/gi, '-')
  const showSource = inspector(file)
  const layers = []
  nodes.forEach((n, i) => {
    if (n.kind === 'layer') layers.push(i)
  })
  const total = nodes.length - 1
  const number = (x) => x.toLocaleString('en-US')
  canvas.width = width
  canvas.height = height
  canvas.style.width = 'min(100%, ' + (90 * width) / height + 'svh)'
  canvas.style.setProperty('--mobile', (61 * width) / height + 'svh')
  canvas.style.setProperty('--detail', Math.max(width, Math.round((width * 2200) / height)) + 'px')
  $('meta').textContent = width + ' × ' + height + ' px   ·   ' + layers.length + ' layers'
  $('grain').checked = grain > 0
  $('grain').disabled = !grain
  let surface,
    cursor = 0,
    frame = 0,
    seek = 0,
    pos = 1
  const scrub = $('scrub')
  const button = $('play')
  function state() {
    if (frame) icon(button, 'pause', 'Pause painting')
    else if (pos >= 1) icon(button, 'replay', 'Replay painting')
    else icon(button, 'play', 'Continue painting')
  }
  function draw(t) {
    pos = t
    const end =
      t === 1 ? nodes.length : 1 + Math.min(total, Math.floor(Math.expm1(t * Math.log1p(total))))
    if (!surface || cursor > end) surface = paintSurface(nodes)
    surface.advance(end)
    cursor = end
    const data = surface.pixels($('grain').checked && (!frame || t === 1) ? grain : 0)
    ctx.putImageData(new ImageData(data, width, height), 0, 0)
    const completed = layers.filter((i) => i < end)
    $('phase').textContent =
      t === 1 ? 'Complete' : completed.length ? nodes[completed.at(-1)].label : 'Ground'
    $('index').textContent = 'Layer ' + completed.length + ' / ' + layers.length
    $('count').textContent = number(end - 1 - completed.length) + ' brush marks'
    scrub.value = Math.round(1000 * t)
    scrub.style.setProperty('--done', 100 * t + '%')
    $('progress').textContent = Math.floor(100 * t) + '%'
    return data
  }
  function stop() {
    cancelAnimationFrame(frame)
    cancelAnimationFrame(seek)
    frame = seek = 0
    state()
  }
  button.onclick = () => {
    if (frame) {
      stop()
      draw(pos)
      return
    }
    stop()
    const start = performance.now() - (pos >= 1 ? 0 : pos * 14000)
    function step(now) {
      const value = Math.min(1, Math.max(0, (now - start) / 14000))
      draw(value)
      if (value === 1) stop()
      else frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    state()
  }
  scrub.oninput = () => {
    stop()
    seek = requestAnimationFrame(() => {
      draw(+scrub.value / 1000)
      state()
    })
  }
  $('grain').onchange = () => {
    stop()
    draw(pos)
  }
  $('inspect').onclick = () => {
    stop()
    showSource()
  }
  $('png').onclick = () => {
    stop()
    draw(pos)
    canvas.toBlob((blob) => download(blob, file + '.png'))
  }
  const expand = $('expand'),
    normal = expand.innerHTML
  function focus(on) {
    document.body.classList.toggle('focus', on)
    document.body.classList.remove('detail')
    canvas.style.width = on ? 'auto' : ''
    if (on) icon(expand, 'close', 'Exit artwork')
    else {
      canvas.style.width = 'min(100%, ' + (90 * width) / height + 'svh)'
      expand.innerHTML = normal
      expand.title = 'View artwork'
      expand.setAttribute('aria-label', expand.title)
    }
    expand.focus({ preventScroll: true })
  }
  expand.onclick = () => focus(!document.body.classList.contains('focus'))
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.body.classList.contains('focus')) focus(false)
  })
  canvas.onclick = (e) => {
    if (document.body.classList.contains('detail')) {
      focus(true)
      return
    }
    const rect = canvas.getBoundingClientRect(),
      x = (e.clientX - rect.left) / rect.width,
      y = (e.clientY - rect.top) / rect.height
    focus(true)
    document.body.classList.add('detail')
    canvas.style.removeProperty('width')
    const box = $('mat').parentElement
    box.scrollLeft = x * box.scrollWidth - box.clientWidth / 2
    box.scrollTop = y * box.scrollHeight - box.clientHeight / 2
  }
  const pixels = draw(1)
  state()
  // Color index derived from the finished painting, ordered by brightness.
  const swatches = []
  for (let i = 0; i < pixels.length; i += 4 * (1 + Math.floor(pixels.length / 12000)))
    swatches.push([...pixels.slice(i, i + 3)])
  const light = ([r, g, b]) => r + 2 * g + b
  swatches.sort((a, b) => light(a) - light(b))
  for (const q of [0.03, 0.22, 0.38, 0.5, 0.65, 0.8, 0.92, 0.98]) {
    const swatch = document.createElement('i')
    swatch.style.background = 'rgb(' + swatches[Math.floor(q * swatches.length)].join(',') + ')'
    $('palette').append(swatch)
  }
}
try {
  mount()
} catch (e) {
  $('error').textContent = e.message
}
