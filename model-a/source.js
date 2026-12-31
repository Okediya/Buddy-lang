import { textLimit } from 'buddy-lang/chat'

// Keep the source in memory. A file input grants access to one chosen file.
export function sourceControls(getApp, focusMessage, submit) {
  const el = (id) => document.getElementById(id)
  const dialog = el('source-dialog'),
    editor = el('source-text'),
    file = el('source-file')
  let current = '',
    name = '',
    draftName = '',
    revision = 0
  function render() {
    el('attached').hidden = !current
    el('source-name').textContent = name
    el('message').placeholder = current ? 'Ask about your text…' : 'Message Model A…'
    el('examples').hidden = Boolean(current)
    document.querySelector('h1').textContent = current ? 'Ask about your text' : 'What’s on your mind?'
  }
  function open() {
    editor.value = current
    draftName = name
    el('source-error').textContent = ''
    dialog.showModal()
  }
  function reset() {
    revision++
    current = name = draftName = editor.value = file.value = ''
    render()
  }
  el('attach').onclick = el('source-name').onclick = open
  el('source-cancel').onclick = () => dialog.close()
  editor.oninput = () => {
    draftName = 'Pasted text'
    revision++
    el('source-error').textContent = ''
  }
  dialog.onclose = () => {
    revision++
    editor.value = ''
    file.value = ''
    el('source-save').disabled = false
  }
  el('choose-file').onclick = () => file.click()
  file.onchange = async () => {
    const chosen = file.files[0]
    if (!chosen) return
    const ticket = ++revision
    el('source-save').disabled = true
    try {
      if (chosen.size > textLimit * 4) throw new Error()
      const body = new TextDecoder('utf-8', { fatal: true }).decode(await chosen.arrayBuffer())
      if (ticket !== revision) return
      if (body.includes('\0') || body.length > textLimit || !body.trim()) throw new Error()
      draftName = chosen.name
      editor.value = body
      el('source-error').textContent = ''
    } catch {
      if (ticket === revision)
        el('source-error').textContent = 'Choose a plain UTF-8 text file with up to 100,000 characters.'
    } finally {
      file.value = ''
      el('source-save').disabled = false
    }
  }
  el('source-save').onclick = async () => {
    const text = editor.value
    if (!text.trim()) {
      el('source-error').textContent = 'Paste some text or choose a file first.'
      return
    }
    try {
      getApp().setText(text)
      await getApp().dispatch('changeText')
      current = text
      name = draftName || 'Pasted text'
      render()
      dialog.close()
      focusMessage()
    } catch (e) {
      el('source-error').textContent = e.message
    }
  }
  el('detach').onclick = async () => {
    getApp().setText('')
    await getApp().dispatch('changeText')
    reset()
    focusMessage()
  }
  el('summarize').onclick = async () => {
    const draft = el('message').value
    await submit('Summarize')
    el('message').value = draft
    focusMessage()
  }
  return { reset, label: () => name }
}
