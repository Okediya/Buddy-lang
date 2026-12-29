import {
  createElement,
  ArrowDownToLine,
  ArrowUpRight,
  Box,
  CircleHelp,
  Download,
  FolderOpen,
  Hand,
  ImagePlus,
  Layers,
  Link,
  LockKeyhole,
  Grid3X3,
  Maximize,
  Minimize,
  Move,
  Orbit,
  RotateCcw,
  Share,
  Smartphone,
  X,
} from 'lucide'
import { assetGLB } from '../src/asset-glb.js'
import { subject, reconstruct } from '../src/reconstruct.js'
import { readPicture, packPicture, packPhoto, imageType, pictureLimit } from '../src/picture.js'
import { parsePhoto, photoLine } from '../src/photo.js'
import { PhotoStage } from '../src/photo-stage.js'
import { NativeStage } from '../src/native.js'

const icons = {
  ArrowDownToLine,
  ArrowUpRight,
  Box,
  CircleHelp,
  Download,
  FolderOpen,
  Hand,
  ImagePlus,
  Layers,
  Link,
  LockKeyhole,
  Grid3X3,
  Maximize,
  Move,
  Orbit,
  RotateCcw,
  Share,
  Smartphone,
  X,
}
const el = (id) => document.getElementById(id)
const pressed = (id, yes) => el(id).setAttribute('aria-pressed', String(yes))
const clamp = (v, lo = -1, hi = 1) => Math.min(hi, Math.max(lo, v))
const cleanName = (name) =>
  name
    .replace(/\.[^.]+$/, '')
    .replace(/[\x00-\x1f\\/:*?"<>|]/g, ' ')
    .trim()
    .slice(0, 80) || 'Picture'
for (const i of document.querySelectorAll('[data-icon]')) {
  const svg = createElement(icons[i.dataset.icon])
  svg.setAttribute('aria-hidden', 'true')
  i.replaceWith(svg)
}
const container = el('stage'),
  samples = [...document.querySelectorAll('[data-id]')]
let current, renderer, original, name
let x = 0,
  y = 0,
  mode = 'drag',
  compare = false,
  start = 0,
  frame,
  visible = true
let controller, worker, workerTimer, tiltTimer, origin, anchor
const isPhoto = () => current?.kind === 'photo'
const notify = (text = '') => {
  el('message').textContent = text
  el('message').hidden = !text
}
function compareOriginal(on) {
  compare = on
  pressed('original', on)
  pressed('view3d', !on)
  el('hint').style.opacity = on ? 0 : 1
}
function draw() {
  if (!renderer) return
  if (isPhoto()) {
    const still = compare || (x === 0 && y === 0) || current.photo.depth === 0
    original.hidden = !still
    renderer.canvas.hidden = still
    if (!still) renderer.render(x, y, current.photo.depth)
  } else {
    renderer.angle = current.view.angle + x
    renderer.pitch = clamp(current.view.pitch + y, -89, 89)
    renderer.zoom = Number(el('depth').value) / 100
    renderer.render()
  }
}
function animate(time) {
  if (mode !== 'auto' || !visible || document.hidden) return
  const seconds = (time - start) / 1000
  if (isPhoto()) {
    x = 0.81 * Math.sin(seconds * 0.96)
    y = 0.44 * Math.sin(seconds * 1.92)
  } else x = seconds * (renderer.items[0]?.n.kind === 'sculpt' ? 45 : 22)
  draw()
  frame = requestAnimationFrame(animate)
}
function resume() {
  cancelAnimationFrame(frame)
  if (mode === 'auto' && visible && !document.hidden) frame = requestAnimationFrame(animate)
}
new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting
  resume()
}).observe(container)
document.addEventListener('visibilitychange', resume)
new ResizeObserver(() => {
  if (mode !== 'auto') draw()
}).observe(container)
function setMode(value) {
  clearTimeout(tiltTimer)
  window.removeEventListener('deviceorientation', orient)
  mode = value
  for (const key of ['drag', 'auto', 'tilt']) pressed(key, key === value)
  if (value === 'tilt') {
    origin = null
    window.addEventListener('deviceorientation', orient)
    tiltTimer = setTimeout(() => {
      setMode('drag')
      notify('No motion detected. Check your phone’s motion permissions, or use Drag or Auto.')
    }, 4500)
  }
  if (value === 'auto') {
    start = performance.now()
    x = 0
    y = 0
  }
  resume()
}
function center() {
  setMode('drag')
  compareOriginal(false)
  x = y = 0
  if (current && !isPhoto()) {
    el('depth').value = current.view.zoom * 100
    showRange()
  }
  draw()
}
function orient(event) {
  if (!Number.isFinite(event.gamma) || !Number.isFinite(event.beta)) return
  clearTimeout(tiltTimer)
  origin ??= { x: event.gamma, y: event.beta }
  const rad = ((screen.orientation?.angle ?? window.orientation ?? 0) * Math.PI) / 180
  const a = (event.gamma - origin.x) / 18,
    b = (event.beta - origin.y) / 18
  const dx = clamp(a * Math.cos(rad) + b * Math.sin(rad)),
    dy = clamp(b * Math.cos(rad) - a * Math.sin(rad))
  x += 0.32 * (dx * (isPhoto() ? 1 : 75) - x)
  y += 0.32 * (dy * (isPhoto() ? -1 : 32) - y)
  draw()
}
el('tilt').onclick = async () => {
  if (!current) return
  notify()
  try {
    const sensor = window.DeviceOrientationEvent
    if (!sensor || (sensor.requestPermission && (await sensor.requestPermission()) !== 'granted'))
      throw Error()
    center()
    setMode('tilt')
    el('hint').style.opacity = 0
  } catch {
    setMode('drag')
    notify('Tilt needs a phone with motion access. You can still drag or choose Auto.')
  }
}
el('reset').onclick = el('view3d').onclick = () => {
  notify()
  center()
}
el('original').onclick = () => {
  center()
  compareOriginal(true)
  draw()
}
el('drag').onclick = () => {
  notify()
  center()
}
el('auto').onclick = () => {
  if (current) {
    notify()
    compareOriginal(false)
    setMode('auto')
  }
}
function move(dx, dy) {
  if (!current) return
  if (isPhoto()) {
    x = clamp(x + dx * 4)
    y = clamp(y - dy * 4)
  } else {
    x += dx * 225
    y = clamp(y + dy * 150, -89 - current.view.pitch, 89 - current.view.pitch)
  }
  draw()
}
function manual() {
  if (mode !== 'drag') setMode('drag')
  compareOriginal(false)
  el('hint').style.opacity = 0
}
container.onpointerdown = (e) => {
  if (!e.isPrimary || e.button !== 0 || !current) return
  manual()
  container.setPointerCapture(e.pointerId)
  anchor = e
  draw()
}
container.onpointermove = (e) => {
  if (!anchor || anchor.pointerId !== e.pointerId || !container.hasPointerCapture(e.pointerId)) return
  move(
    (e.clientX - anchor.clientX) / container.clientWidth,
    (e.clientY - anchor.clientY) / container.clientHeight,
  )
  anchor = e
}
container.onlostpointercapture = () => {
  anchor = null
}
container.onkeydown = (e) => {
  const delta = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
  if (e.key === 'Home') {
    e.preventDefault()
    center()
  }
  if (!delta) return
  e.preventDefault()
  manual()
  move(delta[0] * 0.05, delta[1] * 0.05)
}
function expand(on) {
  el('viewer').classList.toggle('large', on)
  pressed('expand', on)
  const btn = el('expand')
  btn.replaceChildren(createElement(on ? Minimize : Maximize))
  btn.title = on ? 'Close expanded view' : 'Expand preview'
  btn.setAttribute('aria-label', btn.title)
  for (const area of document.querySelectorAll('header,.intro,aside,.under,footer')) area.inert = on
  container.focus({ preventScroll: true })
}
el('expand').onclick = () => expand(!el('viewer').classList.contains('large'))
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && el('viewer').classList.contains('large')) expand(false)
})
function showRange() {
  const range = el('depth')
  el('percent').textContent = range.value + '%'
  range.style.setProperty('--v', ((range.value - range.min) / (range.max - range.min)) * 100 + '%')
}
el('depth').oninput = () => {
  if (!current) return
  showRange()
  if (isPhoto()) {
    current.photo.depth = Number(el('depth').value) / 100
    current.source = photoLine(current.photo)
    compareOriginal(false)
    if (mode === 'drag' && x === 0 && y === 0) x = 0.65
  }
  draw()
}

// The worker only sees the small input tensor, never the original or metadata.
function stopWorker() {
  clearTimeout(workerTimer)
  worker?.terminate()
  worker = null
}
function estimate(image, signal, mask = false) {
  signal.throwIfAborted()
  const c = document.createElement('canvas')
  const k = 23 / Math.max(image.naturalWidth, image.naturalHeight)
  const width = (c.width = mask ? 320 : Math.max(8, Math.round(image.naturalWidth * k)) * 14)
  const height = (c.height = mask ? 320 : Math.max(8, Math.round(image.naturalHeight * k)) * 14)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(image, 0, 0, width, height)
  const pixels = ctx.getImageData(0, 0, width, height).data
  clearTimeout(workerTimer)
  el('detail').textContent = 'The first 360° conversion downloads about 43 MB.'
  worker ??= new Worker('./depth.js')
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => finish(null, 'Conversion timed out. Try again on a faster connection or device.'),
      120000,
    )
    const abort = () => finish(null, 'Cancelled')
    const finish = (data, error) => {
      clearTimeout(timer)
      signal.removeEventListener('abort', abort)
      if (error) {
        stopWorker()
        reject(Error(error))
        return
      }
      worker.onerror = worker.onmessage = null
      workerTimer = setTimeout(stopWorker, 30000)
      resolve(data)
    }
    signal.addEventListener('abort', abort, { once: true })
    worker.onerror = () =>
      finish(
        null,
        'This browser could not start the depth model. Try a recent version of Chrome or Safari.',
      )
    worker.onmessage = ({ data }) => {
      if (data.status) {
        el('progress').textContent = data.status
        return
      }
      finish(data, data.error)
    }
    worker.postMessage({ width, height, pixels, mask }, [pixels.buffer])
  })
}
function release(stage) {
  if (!stage) return
  stage.destroy()
  stage.gl.getExtension('WEBGL_lose_context')?.loseContext()
}
async function decode(bytes, type) {
  const image = new Image()
  const url = URL.createObjectURL(new Blob([bytes], { type }))
  try {
    image.src = url
    await image.decode()
    return image
  } catch {
    throw Error('This image could not be opened. Choose another JPG, PNG or WebP.')
  } finally {
    URL.revokeObjectURL(url)
  }
}
function loading(active) {
  el('busy').hidden = !active
  for (const id of ['solid', 'flat', 'rear', 'whole', 'glb', 'wire']) el(id).disabled = active
  el('download').disabled = active || !current
  el('share').disabled = active
  el('extract').disabled = active
  el('detail').textContent = ''
  el('progress').textContent = 'Opening picture…'
}
let reference
function readPixels(image) {
  const canvas = document.createElement('canvas')
  const k = 352 / Math.max(image.naturalWidth, image.naturalHeight)
  const width = (canvas.width = Math.max(1, Math.round(image.naturalWidth * k))),
    height = (canvas.height = Math.max(1, Math.round(image.naturalHeight * k)))
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, 0, 0, width, height)
  const pixels = ctx.getImageData(0, 0, width, height).data
  let transparent = 0
  for (let i = 3; i < pixels.length; i += 4) if (pixels[i] < 32) transparent++
  return { pixels, width, height, alpha: transparent > width * height * 0.01 }
}
async function inputFor(image, depth, signal) {
  const part = readPixels(image)
  const mask = part.alpha ? null : await estimate(image, signal, true)
  signal.throwIfAborted()
  return { ...part, mask, depth }
}
async function makeAsset(ref, signal) {
  const input = ref.input ?? (await inputFor(ref.image, ref.pic, signal))
  signal.throwIfAborted()
  el('progress').textContent = 'Writing geometry and colors in Buddy Lang…'
  el('detail').textContent = 'Building the front, sides and back.'
  await new Promise((resolve) => setTimeout(resolve, 50))
  signal.throwIfAborted()
  const front = subject(input, ref.whole)
  const source = reconstruct(front, { label: ref.pic.photo.label, rear: ref.rear, credit: ref.credit })
  return {
    ...ref,
    input,
    whole: front.full,
    asset: { kind: 'world', source, view: { angle: 0, pitch: 0, zoom: 1 } },
  }
}
function show(pic, ref, filename, id) {
  const image = pic.kind === 'photo' ? ref.image : null
  const canvas = document.createElement('canvas')
  let stage
  try {
    if (image) {
      image.alt = pic.photo.label
      stage = new PhotoStage(canvas, image, pic)
    } else {
      stage = new NativeStage(canvas)
      stage.pixelRatio = Math.min(devicePixelRatio, 1.5)
      stage.load(pic.source)
    }
  } catch (error) {
    release(stage)
    throw error
  }
  release(renderer)
  reference = ref
  renderer = stage
  current = pic
  original = image
  name = filename
  const mesh = !image && stage.items.length === 1 && stage.items[0].n.kind === 'sculpt'
  const estimated = mesh && pic.source.includes('// Hidden surfaces estimated from one view.')
  el('viewer').classList.toggle('portrait', !!image && image.naturalHeight > image.naturalWidth)
  container.replaceChildren(...(image ? [image, canvas] : [canvas]))
  el('worldTag').hidden = !!image
  el('worldTag').lastChild.textContent = mesh ? '360° asset' : '360° scene'
  el('compare').hidden = !image
  el('strength').querySelector('span').textContent = image ? 'Depth strength' : 'Zoom'
  el('extract').querySelector('span').textContent = image ? 'Save original' : 'Save .buddy code'
  el('extract').hidden = false
  el('assetTools').hidden = !mesh
  el('solidMode').hidden = !ref
  el('glb').hidden = !mesh
  el('rearTools').hidden = !ref || !mesh
  el('whole').hidden = !!ref?.input?.alpha
  el('whole').textContent = ref?.whole ? 'Isolate subject' : 'Use full frame'
  el('rear').textContent = ref?.rear ? 'Remove rear photo' : 'Add rear photo'
  el('wire').hidden = !mesh
  pressed('wire', false)
  pressed('solid', !!mesh)
  pressed('flat', !!image)
  if (mesh) {
    const triangles = stage.items[0].rig.geometry.indices.length / 3
    el('stats').textContent = triangles.toLocaleString() + ' triangles'
    el('method').textContent = estimated
      ? 'Hidden surfaces estimated'
      : pic.source.includes('// Rear reference fitted')
        ? 'Rear photo fitted to outline'
        : 'Buddy Lang geometry'
    el('wire').title = 'Show wireframe'
  }
  Object.assign(
    el('depth'),
    image
      ? { min: 0, max: 100, step: 1, value: pic.photo.depth * 100 }
      : {
          min: Math.min(40, pic.view.zoom * 100),
          max: Math.max(260, pic.view.zoom * 100),
          step: 0.5,
          value: pic.view.zoom * 100,
        },
  )
  showRange()
  if (id !== undefined)
    for (const sample of samples) sample.setAttribute('aria-pressed', String(sample.dataset.id === id))
  const probe = new File([''], 'sample.buddy3d', { type: 'application/octet-stream' })
  el('share').hidden = !navigator.canShare?.({ files: [probe] })
  center()
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) setMode('auto')
  if (container.getBoundingClientRect().top < 0) el('viewer').scrollIntoView({ block: 'start' })
}
async function task(run) {
  controller?.abort()
  controller = new AbortController()
  const { signal } = controller
  notify()
  setMode('drag')
  loading(true)
  try {
    await run(signal)
  } catch (error) {
    if (!signal.aborted) notify(error.diagnostic?.message ?? error.message)
  } finally {
    if (!signal.aborted) loading(false)
  }
}
function open(file, id) {
  return task(async (signal) => {
    if (file && file.size > pictureLimit) throw Error('Choose a photo up to 16 MB.')
    let data
    if (id) {
      const response = await fetch('./' + id + '.buddy3d', { signal })
      if (!response.ok) throw Error('Could not open this example. Try again or choose your own photo.')
      data = await response.arrayBuffer()
    } else data = await file.arrayBuffer()
    signal.throwIfAborted()
    const bytes = new Uint8Array(data)
    const filename = file ? cleanName(file.name) : null
    let pic, ref
    if (id || /\.buddy3d$/i.test(file.name) || (bytes[0] === 66 && bytes[1] === 85)) {
      pic = readPicture(bytes)
      if (pic.kind === 'photo') {
        const image = await decode(pic.image, pic.type)
        ref = { pic, image }
      } else pic.bytes = bytes
    } else if (/\.buddy$/i.test(file.name)) {
      if (bytes.length > 6500000) throw Error('This Buddy scene is too large.')
      const source = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
      pic = readPicture(packPicture(source))
    } else {
      const type = imageType(bytes),
        image = await decode(bytes, type)
      signal.throwIfAborted()
      const grid = await estimate(image, signal)
      const source = photoLine({ label: filename })
      pic = { kind: 'photo', image: bytes, type, source, photo: parsePhoto(source), ...grid }
      ref = { image, pic }
      try {
        ref = await makeAsset(ref, signal)
        pic = ref.asset
      } catch (e) {
        signal.throwIfAborted()
        notify('Showing a depth photo. ' + e.message)
      }
    }
    signal.throwIfAborted()
    show(
      pic,
      ref,
      filename ?? pic.photo?.label ?? (id === 'apple' ? 'Red Apple' : 'ROVE-GT'),
      id ?? null,
    )
    if (file && location.hash) history.replaceState(null, '', location.pathname)
  })
}
function rebuild(change) {
  if (!reference) return
  task(async (signal) => {
    const ref = { ...reference }
    await change(ref, signal)
    signal.throwIfAborted()
    const result = await makeAsset(ref, signal)
    show(result.asset, result, name)
  })
}
el('solid').onclick = () => {
  if (!reference || !isPhoto()) return
  if (reference.asset) show(reference.asset, reference, name)
  else rebuild(() => {})
}
el('flat').onclick = () => {
  if (reference && !isPhoto()) show(reference.pic, reference, name)
}
el('whole').onclick = () =>
  rebuild((ref) => {
    ref.whole = !ref.whole
  })
el('rear').onclick = () => {
  if (reference?.rear)
    return rebuild((ref) => {
      ref.rear = null
    })
  el('rearFile').value = ''
  el('rearFile').click()
}
el('rearFile').onchange = (e) => {
  const file = e.target.files[0]
  if (!file) return
  rebuild(async (ref, signal) => {
    if (file.size > 16 * 1024 * 1024) throw Error('Choose a rear photo up to 16 MB.')
    const bytes = new Uint8Array(await file.arrayBuffer())
    const image = await decode(bytes, imageType(bytes))
    signal.throwIfAborted()
    const depth = await estimate(image, signal)
    const part = await inputFor(image, depth, signal)
    ref.rear = subject(part, ref.whole)
  })
}
el('glb').onclick = () => {
  const item = renderer.items[0]
  const credit = current.source.startsWith('// Credit: ')
    ? current.source.split('\n', 1)[0].slice(11, 1000)
    : ''
  download(assetGLB(item.rig.geometry, name, credit), 'model/gltf-binary', name + '.glb')
}
el('wire').onclick = () => {
  renderer.wire = !renderer.wire
  pressed('wire', renderer.wire)
  el('wire').title = renderer.wire ? 'Show colors' : 'Show wireframe'
  draw()
}
el('cancel').onclick = () => {
  controller?.abort()
  loading(false)
}
for (const id of ['choose', 'open'])
  el(id).onclick = () => {
    const input = el('file')
    // iOS hides unregistered extensions when a MIME filter is active.
    input.accept = id === 'choose' ? 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp' : ''
    input.value = ''
    input.click()
  }
el('file').onchange = (e) => {
  if (e.target.files.length) open(e.target.files[0])
}
window.ondragover = (e) => {
  e.preventDefault()
  document.body.classList.add('dropping')
}
window.ondragleave = (e) => {
  if (!e.relatedTarget) document.body.classList.remove('dropping')
}
window.ondrop = (e) => {
  e.preventDefault()
  document.body.classList.remove('dropping')
  if (e.dataTransfer.files.length) open(e.dataTransfer.files[0])
}
function download(bytes, type, filename) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([bytes], { type }))
  a.download = filename
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}
const bundle = () =>
  isPhoto()
    ? packPhoto(current.source, current.image, current)
    : (current.bytes ?? packPicture(current.source))
el('extract').onclick = () => {
  if (isPhoto())
    download(
      current.image,
      current.type,
      name + '.' + (current.type === 'image/jpeg' ? 'jpg' : current.type.slice(6)),
    )
  else download(current.source, 'text/plain', name + '.buddy')
}
el('download').onclick = () => {
  download(bundle(), 'application/octet-stream', name + '.buddy3d')
  el('filename').textContent = name + '.buddy3d'
  el('privacy').hidden = !isPhoto()
  el('copy').lastChild.textContent = 'Copy viewer link'
  el('saved').showModal()
}
el('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(location.origin + location.pathname)
    el('copy').lastChild.textContent = 'Viewer link copied'
  } catch {
    el('copy').lastChild.textContent = 'getbuddyai.app/buddy3d/'
  }
}
el('share').onclick = async () => {
  if (
    isPhoto() &&
    !confirm('The file includes your original photo and any location metadata. Continue to share?')
  )
    return
  try {
    await navigator.share({
      files: [new File([bundle()], name + '.buddy3d', { type: 'application/octet-stream' })],
    })
  } catch (e) {
    if (e.name !== 'AbortError')
      notify('This device cannot share this file directly. Download it and send it from Files.')
  }
}
el('help').onclick = () => el('guide').showModal()
function example() {
  const selected = samples.find((b) => b.dataset.id === location.hash.slice(1))
  open(null, selected?.dataset.id ?? 'apple')
}
for (const btn of samples)
  btn.onclick = () => {
    history.replaceState(null, '', '#' + btn.dataset.id)
    example()
  }
window.onhashchange = example
example()
