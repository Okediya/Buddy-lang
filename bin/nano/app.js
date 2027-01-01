const $ = (id) => document.getElementById(id)
const model = JSON.parse($('model').textContent)
if (location.protocol === 'https:' || location.protocol === 'http:') {
  $('offline').href = location.href
  $('offline').hidden = false
}
const history = []
if (Number.isInteger(model.train))
  $('trained').textContent = model.train.toLocaleString('en-US') + ' training chats'
let busy = false,
  ready = false,
  pending
const dialog = document.querySelector('dialog')
const input = $('message'),
  thread = $('thread')
const workerURL = URL.createObjectURL(new Blob([$('engine').textContent], { type: 'text/javascript' }))
const worker = new Worker(workerURL)
worker.postMessage({ model })
function element(tag, text = '', name = '') {
  const el = document.createElement(tag)
  el.className = name
  el.textContent = text
  return el
}
function update() {
  $('send').disabled = busy || !ready || !input.value.trim()
  $('new').disabled = busy
  for (const button of $('starters').children) button.disabled = busy || !ready
  input.readOnly = busy
}
function note(text) {
  $('notice').textContent = text
  $('notice').hidden = !text
}
function scroll() {
  thread.scrollTop = thread.scrollHeight
}
function resize() {
  $('follow').disabled = !!input.value.trim()
  input.style.height = 'auto'
  input.style.height = input.scrollHeight + 'px'
  update()
}
function status(text) {
  $('status').textContent = text
  $('status').classList.toggle('ready', ready && !busy)
}
function suggest(questions = []) {
  const [next, ...rest] = questions
  $('suggestion').hidden = !next
  $('follow').textContent = next || ''
  $('follow').onclick = next ? () => message(next, rest) : null
}
function message(text, suggestions = []) {
  text = text.trim()
  if (!ready || !text || busy) return
  busy = true
  suggest()
  note('')
  document.body.classList.add('chat')
  thread.hidden = false
  thread.append(element('div', text, 'message user'))
  const item = element('div', '', 'message')
  const avatar = document.querySelector('.brand img').cloneNode()
  avatar.alt = 'Nano'
  const box = element('div')
  const answer = element('span', '…')
  box.append(answer)
  item.append(avatar, box)
  thread.append(item)
  pending = { answer, text, box, suggestions }
  input.value = ''
  resize()
  scroll()
  status('Generating on device…')
  worker.postMessage({
    message: text,
    history: history.slice(-32),
    temperature: Number($('temp').value),
    useTools: $('local-tools').checked,
  })
}
const local =
  'Offline · ' +
  (model.parameters / 1000000).toLocaleString('en-US', { maximumFractionDigits: 3 }) +
  'M parameters'
worker.onmessage = ({ data }) => {
  if (data.ready) {
    URL.revokeObjectURL(workerURL)
    ready = true
    $('info').textContent =
      'A small experimental language model trained from scratch with Buddy Lang. It runs locally using ' +
      (data.ready === 'wasm' ? 'WebAssembly' : 'JavaScript') +
      '. It works best on short, familiar topics. It can mix up names, repeat phrases or invent facts.'
  } else if (data.error) {
    if (!pending) {
      status('Model unavailable')
      note(data.error)
      return
    }
    pending.answer.parentElement.parentElement.previousElementSibling.remove()
    pending.box.parentElement.remove()
    input.value = pending.text
    note(data.error)
  } else if (data.result) {
    const { text, complete, retained, replyTokens, promptTokens, source } = data.result
    pending.answer.textContent = text || 'No reply generated.'
    const info = [source || replyTokens + ' output tokens']
    if (!source && model.source.match(/\btokens\s+(\d+)/)?.[1] > 256)
      info.push(promptTokens + ' context tokens used')
    if (history.length) info.push(retained + ' prior turn' + (retained === 1 ? '' : 's') + ' used')
    if (!complete) info.push('Stopped at token limit')
    pending.box.append(element('div', info.join(' · '), 'meta'))
    if (text) {
      history.push([pending.text, text])
      if (complete) suggest(pending.suggestions)
    }
  } else {
    pending.answer.textContent = data.partial
    scroll()
    return
  }
  busy = false
  pending = null
  status(local)
  resize()
  scroll()
  if (!dialog.open) input.focus({ preventScroll: true })
}
worker.onerror = () => {
  busy = false
  ready = false
  status('Model unavailable')
  note('Reopen the file in a modern browser with workers enabled.')
  update()
}
input.oninput = resize
input.onkeydown = (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault()
    message(input.value)
  }
}
$('compose').onsubmit = (e) => {
  e.preventDefault()
  message(input.value)
}
for (const button of $('starters').children) {
  const { query, next, last } = button.dataset
  button.onclick = () => message(query, [next, last].filter(Boolean))
}
$('new').onclick = () => {
  if (busy) return
  history.length = 0
  suggest()
  thread.replaceChildren()
  thread.hidden = true
  note('')
  document.body.classList.remove('chat')
  input.value = ''
  resize()
  input.focus({ preventScroll: true })
}
$('details').onclick = () => dialog.showModal()
$('close').onclick = () => dialog.close()
$('source').textContent = model.source.trim()
const positions = model.source.match(/\btokens\s+(\d+)/)?.[1]
for (const [value, label] of [
  [model.parameters, 'Parameters'],
  [model.train, 'Training conversations'],
  [positions, 'Context tokens'],
  [model.bits + '-bit', 'Stored weights'],
]) {
  const p = element('p', label)
  p.prepend(element('b', Number.isInteger(value) ? value.toLocaleString('en-US') : value))
  $('stats').append(p)
}
function download(filename, content, type) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([content], { type }))
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
$('network').onclick = () => download('model-a-nano.buddy', model.source, 'text/plain')
$('weights').onclick = () => download('model-a-nano.json', JSON.stringify(model), 'application/json')
update()
