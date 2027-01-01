import { chatPlan, words } from 'buddy-lang/chat'
import { examplesFor } from './context.js'
import { englishControls } from './english-controls.js'
import { topicFeatures } from './meaning.js'
import { sourceControls } from './source.js'
import { conversation } from './session.js'
import source from '../examples/chat/assistant.buddy'
import { updates } from './updates.js'
import { articleURL, publicTopic, wikipedia } from './web.js'
import { silk } from './silk.js'
import { voiceControls } from './voice.js'

const $ = (id) => document.getElementById(id)
const ui = (id) => $(id).querySelector('use')
const input = $('message'),
  thread = $('thread'),
  log = $('log'),
  dialog = $('options')
silk($('silk'))
const say = (message = '') => {
  $('notice').hidden = !message
  $('notice').textContent = message
}
const voice = voiceControls(input, $('dictate'), say)
function node(tag, text = '', cls = '') {
  const el = document.createElement(tag)
  if (text) el.textContent = text
  if (cls) el.className = cls
  return el
}
function button(label, icon, click, show = false) {
  const btn = node('button')
  btn.title = label
  btn.setAttribute('aria-label', label)
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const use = document.createElementNS(svg.namespaceURI, 'use')
  use.setAttribute('href', '#' + icon)
  svg.append(use)
  btn.append(svg)
  if (show) btn.append(label)
  btn.onclick = click
  return btn
}
function scroll() {
  thread.scrollTop = thread.scrollHeight
}
function fit() {
  input.style.height = '0'
  input.style.height = input.scrollHeight + 1 + 'px'
}
input.oninput = fit
function assistant() {
  const row = node('div', '', 'message assistant'),
    avatar = node('img'),
    col = node('div')
  avatar.src = './buddy.svg'
  avatar.alt = 'Model A'
  const answer = node('div', '', 'answer')
  col.append(answer)
  row.append(avatar, col)
  log.append(row)
  return { row, col, answer, text: '' }
}
function actions(item, by) {
  const tools = node('div', '', 'actions')
  const copy = button('Copy reply', 'copy', async () => {
    try {
      await navigator.clipboard.writeText(item.text)
      const mark = copy.querySelector('use')
      mark.setAttribute('href', '#check')
      setTimeout(() => mark.setAttribute('href', '#copy'), 1600)
    } catch {
      say('Select the reply text to copy it manually.')
    }
  })
  tools.append(copy)
  if ('speechSynthesis' in window)
    tools.append(button('Read aloud', 'audio', () => voice.speak(item.text)))
  tools.append(node('small', by))
  item.col.append(tools)
}

$('settings').onclick = $('mode').onclick = () => dialog.showModal()
$('close').onclick = () => dialog.close()
function status(saved) {
  $('mode').classList.toggle('live', saved)
  $('mode').querySelector('span').textContent = saved ? 'Ready offline' : 'On device'
  ui('mode').setAttribute('href', saved ? '#check' : '#lock')
  $('availability').textContent = saved
    ? 'Saved in this browser. Bookmark this page to use it offline. Clearing site data removes the local copy.'
    : 'Offline storage is unavailable. Stay online to reopen this page.'
}
let app,
  englishReady,
  busy = false,
  current = ''
const sourceUI = sourceControls(
  () => app,
  () => {
    renderWeb()
    fit()
    input.focus()
  },
  submit,
)
function setBusy(value) {
  input.readOnly = value
  for (const id of ['attach', 'detach', 'summarize', 'source-name']) $(id).disabled = value || !app
  busy = value
  renderWeb()
  $('send').disabled = value || !app
  $('new').disabled = value
}
const webKey = 'buddy.model-a.web'
let web = true
try {
  web = localStorage.getItem(webKey) !== 'off'
} catch {
  // When storage is unavailable, the preference lasts for this tab.
}
function renderWeb() {
  const paused = !navigator.onLine || app?.state().reading
  const active = web && !paused
  $('web').disabled = busy || paused
  $('web').setAttribute('aria-pressed', String(active))
  $('web').title = paused
    ? 'Available online without an attachment'
    : active
      ? 'Turn off automatic Wikipedia searches'
      : 'Turn on automatic Wikipedia searches'
  $('privacy-label').textContent = active ? 'Auto-search Wikipedia' : 'On this device'
  $('privacy-label')
    .previousElementSibling.querySelector('use')
    .setAttribute('href', active ? '#globe' : '#lock')
}
for (const event of ['online', 'offline']) window.addEventListener(event, renderWeb)
window.addEventListener('storage', (event) => {
  if (event.key !== webKey) return
  web = event.newValue !== 'off'
  renderWeb()
})
renderWeb()
$('web').onclick = () => {
  web = !web
  renderWeb()
  try {
    localStorage.setItem(webKey, web ? 'on' : 'off')
  } catch {
    say('This choice will last until you reload.')
  }
  input.focus()
}
function external(label, href) {
  const a = node('a', label)
  a.href = href
  a.target = '_blank'
  a.rel = 'noopener noreferrer'
  return a
}
function cite(item, title, excerpt) {
  const citation = node('div', '', 'wiki-link')
  citation.append(
    external('Wikipedia · ' + title + ' ↗', articleURL(title)),
    ' · ',
    external('CC BY-SA 4.0', 'https://creativecommons.org/licenses/by-sa/4.0/'),
  )
  if (item.text !== excerpt) {
    const details = node('details', '', 'reference')
    details.append(node('summary', 'Source excerpt'), node('p', excerpt))
    citation.append(details)
  }
  item.col.append(citation)
}
async function lookup(item, query) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 14000)
  const cancel = node('button', 'Stop', 'related')
  cancel.onclick = () => controller.abort()
  item.answer.textContent = 'Looking up “' + query + '” on Wikipedia…'
  item.col.append(cancel)
  scroll()
  try {
    const result = await wikipedia(query, controller.signal, (text) => {
      item.answer.textContent = text
      scroll()
    })
    controller.signal.throwIfAborted()
    await app.acceptWebResult(result.title, result.answer, current)
    item.answer.textContent = item.text = app.state().response
    cite(item, result.title, result.answer)
    actions(item, item.text === result.answer ? 'Wikipedia excerpt' : 'Model A · Based on Wikipedia')
    scroll()
    return true
  } catch {
    item.answer.textContent = item.text
    item.col.append(
      node(
        'div',
        controller.signal.aborted
          ? 'Search stopped.'
          : 'I couldn’t find a matching article. Try a specific name or title.',
        'reference',
      ),
    )
    return false
  } finally {
    clearTimeout(timer)
    cancel.remove()
  }
}
async function submit(text) {
  if (!app || busy || !text.trim()) return
  voice.stop()
  say()
  setBusy(true)
  current = text.trim()
  try {
    // Wait for local facts before deciding whether a web request is necessary.
    if (!app.state().reading && !/^(?:hi|hey|hello)[!.]?$/i.test(current)) await englishReady
    await app.dispatch('send')
    const {
      response,
      sceneReady,
      generated,
      calculation,
      relatedPrompt,
      reading,
      remembered,
      inferred,
      meaning,
      focus,
      entry,
      dialogue,
      unresolved,
      origin,
      subject,
      evidence,
    } = app.state()
    input.value = ''
    document.body.classList.add('chat')
    thread.hidden = false
    log.append(node('div', current, 'message user'))
    const item = assistant()
    item.text = response
    const query = !reading && unresolved && web && navigator.onLine ? publicTopic(current) : ''
    if (query && (await lookup(item, query))) {
      fit()
      return
    }
    if (sceneReady) {
      item.answer.append(node('pre', response))
      const link = node('a', 'Open in Buddy Lang ↗')
      link.href = '/buddy-lang/#code=' + encodeURIComponent(response)
      link.target = '_blank'
      link.rel = 'noopener'
      link.onclick = (event) => {
        if (!navigator.onLine) {
          event.preventDefault()
          say('The playground needs a connection. You can still copy the Buddy code here.')
        }
      }
      item.answer.append(link)
    } else if (dialogue && /^(?:app|world|chat|model|painting|voice) "/.test(dialogue)) {
      item.answer.append(node('pre', dialogue))
    } else if (entry) {
      const [title, ...definitions] = entry.split('\n\n')
      item.answer.append(node('strong', title))
      for (const line of definitions) item.answer.append(node('div', line, 'support'))
    } else if (inferred && response.includes('\n\n')) {
      const [summary, proof] = response.split('\n\n')
      item.answer.append(node('strong', summary), node('div', proof, 'support'))
    } else item.answer.textContent = response
    if (origin === 'Wikipedia' && evidence) cite(item, subject.slice(5), evidence)
    if (relatedPrompt) {
      const label = relatedPrompt[0].toUpperCase() + relatedPrompt.slice(1)
      const retry = button(label, 'up', () => submit(label), true)
      retry.className = 'related'
      item.col.append(retry)
    }
    if (focus && meaning.endsWith('?')) {
      const list = node('div', '', 'contexts')
      for (const example of examplesFor(focus)) {
        const choice = button(example, 'up', () => submit(example), true)
        choice.className = 'related'
        list.append(choice)
      }
      item.col.append(list)
    }
    actions(
      item,
      origin ||
        (entry
          ? 'WordNet 3.0'
          : dialogue
            ? /^(?:app|world|chat|model|painting|voice) "/.test(dialogue)
              ? 'Buddy code model · Verified'
              : 'Buddy conversation'
            : meaning
              ? meaning.endsWith('?')
                ? 'Clarification'
                : 'Context model'
              : inferred
                ? reading
                  ? 'Relation model · ' + sourceUI.label()
                  : 'Relation model'
                : reading
                  ? 'Local text · ' + sourceUI.label()
                  : remembered
                    ? 'Your message'
                    : generated
                      ? 'Model A'
                      : calculation
                        ? 'Calculator'
                        : 'Buddy app'),
    )
    fit()
    scroll()
  } catch {
    say('I couldn’t finish that reply. Try a shorter message.')
  } finally {
    current = ''
    setBusy(false)
    input.focus()
  }
}
$('composer').onsubmit = (e) => {
  e.preventDefault()
  submit(input.value)
}
input.onkeydown = (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault()
    submit(input.value)
  }
}
$('new').onclick = async () => {
  if (busy) return
  voice.stop()
  say()
  if (!$('update-ready').hidden) return location.reload()
  if (app) await app.dispatch('clear')
  sourceUI.reset()
  renderWeb()
  input.value = ''
  log.replaceChildren()
  document.body.classList.remove('chat')
  thread.hidden = true
  fit()
  input.focus()
}
async function load() {
  try {
    const saved = updates(
      async () => {
        if (app) status(await englishControls(app))
      },
      () => {
        $('update-ready').hidden = false
      },
    )
    const [
      model,
      training,
      wordModel,
      turnModel,
      lessons,
      code,
      codeModel,
      knowledge,
      answers,
      atlas,
      atlasTraining,
    ] = await Promise.all(
      [
        'compact.json',
        'model-a.buddy',
        'context.json',
        'dialogue.json',
        'lessons.buddy',
        'code.buddy',
        'code.json',
        'knowledge.buddy',
        'answers.json',
        'atlas.json',
        'atlas.buddy',
      ].map(async (name) => {
        const integrity = MODEL_INTEGRITY[name]
        const response = await fetch('./' + name + '?v=' + encodeURIComponent(integrity), {
          integrity,
        })
        if (!response.ok) throw new Error('Unavailable model files')
        return name.endsWith('.json') ? response.json() : response.text()
      }),
    )
    const plan = chatPlan(training)
    if (plan.network !== model.network || plan.rows.length !== model.examples)
      throw new Error('Incompatible training file')
    const questions = plan.nodes.slice(1).map((n) => words(n.label).join(' '))
    app = conversation(source, model, () => current, questions, topicFeatures(plan.nodes), wordModel, {
      model: turnModel,
      lessons,
      code,
      codeModel,
      knowledge,
      answers,
      atlas,
      atlasTraining,
    })
    $('state').textContent = model.parameters.toLocaleString('en-US') + ' parameters'
    $('stats').textContent =
      model.examples +
      ' training examples · ' +
      model.config.layers +
      ' layers · ' +
      model.config.heads +
      ' attention heads · ' +
      model.bits +
      '-bit download · ' +
      (app.engine === 'wasm' ? 'Buddy CPU (WebAssembly)' : 'JavaScript fallback') +
      ' · Context model with ' +
      wordModel.parameters.toLocaleString('en-US') +
      ' parameters · Conversation model with ' +
      turnModel.parameters.toLocaleString('en-US') +
      ' parameters · Code model with ' +
      codeModel.parameters.toLocaleString('en-US') +
      ' parameters · Answer model with ' +
      answers.parameters.toLocaleString('en-US') +
      ' parameters · World questions model with ' +
      atlas.parameters.toLocaleString('en-US') +
      ' parameters'
    const [title, ...choices] = app.view()
    document.querySelector('h1').textContent = title.text
    const icons = {
      learn: 'code',
      draw: 'box',
      joke: 'smile',
      reason: 'links',
      context: 'book',
      teach: 'plus',
    }
    $('examples').replaceChildren(
      ...choices.map(({ text, id }) =>
        button(
          text,
          icons[id],
          async () => {
            if (busy) return
            await app.dispatch(id)
            submit(app.state().suggestion)
          },
          true,
        ),
      ),
    )
    englishReady = saved.then(async (available) => {
      const english = await englishControls(app)
      status(available && english)
    })
    setBusy(false)
  } catch {
    say('Model A could not load. Reconnect and reload to try again.')
    status(false)
  }
}
load()
