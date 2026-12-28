import Trainer from './trainer.js?worker&inline'
import { compile, parseModel } from './ml.js'
import { plan, isModel } from './model-language.js'
import xor from '../examples/ml/xor.buddy?raw'
import line from '../examples/ml/line.buddy?raw'
import iris from '../examples/ml/iris.buddy?raw'
import { icon } from './ui.js'

const starters = { xor, line, iris }
const files = { ...starters }
const lab = document.createElement('dialog')
lab.id = 'lab'
lab.setAttribute('aria-labelledby', 'lab-title')
lab.innerHTML = `
  <div class="lab-top">
    <h2 id="lab-title">${icon('lab')} Model lab</h2>
    <button id="lab-close" aria-label="Close model lab">${icon('close')}</button>
  </div>
  <div class="lab-grid">
    <div>
      <div class="lab-row">
        <select id="dataset" aria-label="Choose a model"><option value="xor">Two switches · XOR</option><option value="line">Linear regression</option><option value="iris">Iris classifier</option><option value="own" disabled>Imported model</option></select>
        <button id="lab-open">Open</button><input type="file" id="lab-file" accept=".buddy,.txt" hidden>
        <button id="lab-source" title="Download .buddy source" aria-label="Download .buddy source">${icon('source')}</button>
      </div>
      <textarea id="model-code" aria-label="Model source" spellcheck="false" autocapitalize="off" wrap="off"></textarea>
      <div role="status" id="model-check"></div>
      <div class="lab-row"><button id="lab-run" class="primary">${icon('play')} Train locally</button><button id="lab-reset">Reset example</button></div>
    </div>
    <div class="lab-output">
      <div id="lab-stats"></div>
      <div class="lab-curve">
        <div class="lab-row"><strong>Training loss</strong><span id="loss"></span></div>
        <svg viewBox="0 0 340 130" role="img" aria-label="Training loss by epoch">
          <path d="M1 8H339M1 45H339M1 82H339M1 119H339" stroke="#d7d7eb" stroke-dasharray="4 4" fill="none"/>
          <path id="curve-fill" fill="#7047f518"/>
          <path id="curve" fill="none" stroke="#7047f5" stroke-width="3" stroke-linejoin="round"/>
        </svg>
        <div class="lab-row"><small>Epoch 0</small><small id="epochs"></small></div>
      </div>
      <p id="evaluation">Train to measure loss and try new inputs. Your examples stay on this device.</p>
      <form id="probe">
        <label for="features">Features</label>
        <div class="lab-row"><input id="features" placeholder="0, 1" required><button class="outline" disabled>Predict</button></div>
        <output id="prediction" role="status"></output>
      </form>
      <button id="save-model" class="outline" disabled>${icon('export')} Download model JSON</button>
    </div>
  </div>`
document.body.append(lab)
const $ = (selector) => lab.querySelector(selector)
const editor = $('#model-code'),
  dataset = $('#dataset'),
  status = $('#model-check'),
  run = $('#lab-run')
let worker, infer, model
const rounded = (value) => Number(value.toPrecision(4)).toString()
function stop() {
  worker?.terminate()
  worker = null
  run.innerHTML = icon('play') + ' Train locally'
}
function inspect() {
  stop()
  files[dataset.value] = editor.value
  infer = model = null
  $('#save-model').disabled = $('#probe button').disabled = true
  $('#curve').removeAttribute('d')
  $('#curve-fill').removeAttribute('d')
  $('#loss').textContent = $('#epochs').textContent = $('#prediction').textContent = ''
  $('#evaluation').textContent =
    'Train to measure loss and try new inputs. Your examples stay on this device.'
  $('#lab-stats').textContent = 'Check model source'
  try {
    const p = plan(parseModel(editor.value))
    $('#lab-stats').textContent =
      p.parameters +
      ' parameters · ' +
      p.samples.length +
      ' training rows · ' +
      p.tests.length +
      ' test rows'
    $('#features').value = (p.predictions[0]?.x ?? p.samples[0]?.x ?? []).join(', ')
    status.className = ''
    status.textContent = p.samples.length
      ? 'Valid model · ' + p.epochs + ' epochs · Adam'
      : 'Add sample rows before training.'
    run.disabled = !p.samples.length
  } catch (err) {
    status.textContent = err.message
    status.className = 'error'
    run.disabled = true
  }
}
function predict() {
  if (!infer) return
  const fields = $('#features').value.split(',')
  try {
    const p = infer(fields.map((s) => (s.trim() ? Number(s) : NaN)))
    $('#prediction').textContent = p.values
      ? 'Output ' + p.values.map(rounded).join(', ')
      : 'Class ' + p.class + ' · ' + rounded(p.probabilities[p.class] * 100) + '% probability'
  } catch (e) {
    $('#prediction').textContent = e.diagnostic?.message ?? e.message
  }
}
$('#probe').onsubmit = (e) => {
  e.preventDefault()
  predict()
}
run.onclick = () => {
  if (worker) {
    stop()
    status.textContent = 'Training cancelled'
    return
  }
  inspect()
  if (run.disabled) return
  status.textContent = 'Training on this device…'
  run.textContent = 'Cancel'
  try {
    worker = new Trainer()
  } catch {
    stop()
    status.textContent = 'Worker unavailable. Use buddy run.'
    return
  }
  worker.onerror = () => {
    stop()
    status.textContent = 'Worker unavailable. Use the buddy run command.'
  }
  worker.onmessage = ({ data }) => {
    stop()
    if (data.error) {
      status.textContent = data.error.message
      return
    }
    model = data.model
    infer = compile(model)
    const { metrics: m, history } = data
    const max = Math.max(...history.map((h) => h.loss), Number.EPSILON)
    const path = history
      .map((h) => [2 + (336 * h.epoch) / m.epochs, 119 - (110 * h.loss) / max].join(','))
      .join(' L')
    $('#curve').setAttribute('d', 'M' + path)
    $('#curve-fill').setAttribute('d', 'M' + path + ' L338,119 H2Z')
    $('#epochs').textContent = 'Epoch ' + m.epochs
    $('#loss').textContent = rounded(m.initialLoss) + ' to ' + rounded(m.train.loss)
    const result = m.test ?? m.train
    $('#evaluation').textContent =
      (m.test ? 'Held-out test' : 'Training only') +
      ' · ' +
      (result.accuracy !== undefined
        ? rounded(result.accuracy * 100) + '% accuracy'
        : 'Mean squared error ' + rounded(result.loss))
    $('#probe button').disabled = $('#save-model').disabled = false
    status.textContent = 'Training complete'
    predict()
  }
  worker.postMessage(editor.value)
}
function save(name, data) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([data], { type: 'application/octet-stream' }))
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10000)
}
$('#save-model').onclick = () => save(dataset.value + '.json', JSON.stringify(model))
$('#lab-source').onclick = () => save(dataset.value + '.buddy', editor.value)
$('#lab-reset').onclick = () => {
  editor.value = starters[dataset.value]
  inspect()
}
$('#lab-close').onclick = () => lab.close()
$('#lab-open').onclick = () => $('#lab-file').click()
$('#lab-file').onchange = async (e) => {
  const file = e.target.files[0]
  e.target.value = ''
  if (!file) return
  if (file.size > 262144) {
    status.textContent = 'File too large'
    return
  }
  try {
    openLab(await file.text())
  } catch (err) {
    status.textContent = err.message
  }
}
editor.oninput = inspect
dataset.onchange = () => {
  editor.value = files[dataset.value]
  editor.scrollTop = 0
  inspect()
}
lab.onclose = () => {
  if (worker) {
    stop()
    status.textContent = 'Training cancelled'
  }
}
dataset.onchange()
export function openLab(source) {
  if (source !== undefined) {
    if (!isModel(source)) throw Error('Choose a .buddy model file')
    starters.own = files.own = source
    dataset.querySelector('[value=own]').disabled = false
    dataset.value = 'own'
    dataset.onchange()
  }
  if (!lab.open) lab.showModal()
}
