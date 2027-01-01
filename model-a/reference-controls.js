import { learning } from './learning.js'
import { checkSources, publicRequest, referenceURL } from './sources.js'

export function referenceControls({ $, node, external, actions, scroll, app, online }) {
  let storage
  try {
    storage = window.localStorage
  } catch {}
  const memory = learning(storage)
  const pending = new Set()
  let last
  function display() {
    $('learn-web').checked = memory.enabled
    const rows = memory.list()
    $('saved-count').textContent = 'Saved topics (' + rows.length + ')'
    $('saved-topics').replaceChildren(
      ...rows.map((row) => {
        const li = node('li')
        const remove = node('button', 'Remove')
        remove.setAttribute('aria-label', 'Remove ' + row.title + ' from ' + row.source)
        remove.onclick = () => {
          memory.forget(row)
          display()
        }
        li.append(row.title + ' · ' + row.source + (row.hidden ? ' · Dismissed' : '') + ' ', remove)
        return li
      }),
    )
    $('learning-status').textContent = memory.temporary
      ? 'Storage unavailable. Changes last for this tab.'
      : ''
    for (const control of document.querySelectorAll('.feedback')) control.hidden = !memory.enabled
  }
  function stop() {
    for (const controller of pending) controller.abort()
  }
  $('learn-web').onchange = () => {
    stop()
    memory.setEnabled($('learn-web').checked)
    display()
  }
  $('forget-web').onclick = () => {
    stop()
    memory.clear()
    display()
    $('learning-status').textContent =
      'Saved results and ratings cleared. Start a new chat to remove the current conversation.'
  }
  window.addEventListener('storage', (event) => {
    if (event.key === null || event.key === 'buddy.model-a.references.v1') {
      stop()
      memory.reload()
      display()
    }
  })
  display()
  function cite(item, result, query) {
    const { title, source, answer, at } = result
    const citation = node('div', '', 'wiki-link')
    if (at) citation.append(node('small', 'Saved ' + new Date(at).toLocaleDateString() + ' · '))
    citation.append(external(source + ' · ' + title + ' ↗', referenceURL(result)))
    const version = source === 'Wikipedia' ? '4.0' : source === 'Free Dictionary' ? '3.0' : ''
    if (version)
      citation.append(
        ' · ',
        external('CC BY-SA ' + version, 'https://creativecommons.org/licenses/by-sa/' + version + '/'),
      )
    if (item.text !== answer) {
      const details = node('details', '', 'reference')
      details.append(node('summary', 'Source excerpt'), node('p', answer))
      citation.append(details)
    }
    if (query && memory.enabled) {
      const feedback = node('div', '', 'feedback')
      feedback.append('Was this source useful?')
      for (const label of ['Helpful', 'Not relevant']) {
        const btn = node('button', label)
        btn.onclick = () => {
          if (!memory.enabled) return
          memory.vote(query, result, label === 'Helpful')
          feedback.textContent = 'Feedback saved on this device.'
          display()
        }
        feedback.append(btn)
      }
      citation.append(feedback)
    }
    item.col.append(citation)
  }
  // Known answers stay usable while their references load. Only a lookup
  // for an unresolved turn can change the Buddy app's conversation state.
  async function lookup(item, query, question, unresolved) {
    const controller = new AbortController()
    const status = node('div', '', 'reference')
    pending.add(controller)
    try {
      let matches = []
      if (online()) {
        const cancel = node('button', 'Stop', 'related')
        cancel.onclick = () => controller.abort()
        status.append('Checking online sources… ', cancel)
        item.col.append(status)
        scroll()
        matches = await checkSources(
          query,
          controller.signal,
          (text) => {
            if (unresolved && query.kind === 'general' && !controller.signal.aborted) {
              item.answer.textContent = text
              scroll()
            }
          },
          (source) => memory.preference(query, source),
        )
        controller.signal.throwIfAborted()
        if (matches.length) {
          memory.remember(query, matches[0])
          display()
        }
      }
      if (!matches.length) {
        const saved = memory.find(query)
        if (saved) matches = [saved]
      }
      if (!matches.length) {
        if (unresolved) item.answer.textContent = item.text
        if (online())
          item.col.append(node('div', 'I couldn’t find a matching online source.', 'reference'))
        return false
      }
      const first = matches[0]
      if (unresolved) {
        await app().acceptWebResult(first.title, first.answer, question, first.source)
        last = first
        item.answer.textContent = item.text = app().state().response
      }
      matches.forEach((result) => cite(item, result, query))
      if (unresolved) actions(item, (first.at ? 'Saved · ' : '') + first.source)
      return true
    } catch {
      if (unresolved) item.answer.textContent = item.text
      item.col.append(
        node(
          'div',
          controller.signal.aborted ? 'Search stopped.' : 'Online sources unavailable.',
          'reference',
        ),
      )
      return false
    } finally {
      status.remove()
      pending.delete(controller)
      if (unresolved) scroll()
    }
  }
  return {
    stop,
    reset() {
      stop()
      last = undefined
    },
    async answer(item, question) {
      const state = app().state()
      const query = publicRequest(question, state)
      if (!query || !state.unresolved) return false
      return lookup(item, query, question, true)
    },
    supplement(item, question) {
      const state = app().state()
      if (last && state.origin === last.source && state.evidence === last.answer) {
        cite(item, last)
        return
      }
      if (state.unresolved) return
      const query = publicRequest(question, state)
      if (query) void lookup(item, query, question, false)
    },
  }
}
