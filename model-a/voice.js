// Never fall back to a server recognizer or a network speech voice.
export function voiceControls(input, button, notice) {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
  let capture,
    playing = ''
  function stop() {
    if (capture) {
      capture.onresult = null
      capture.abort()
      capture = null
    }
    button.setAttribute('aria-pressed', 'false')
    button.title = 'Voice input'
    if (playing) window.speechSynthesis.cancel()
    playing = ''
  }
  button.onclick = async () => {
    if (capture) {
      capture.stop()
      return
    }
    stop()
    notice()
    if (!Recognition || !('processLocally' in Recognition.prototype) || !Recognition.available) {
      notice(
        'On-device voice input isn’t available here. Type instead, or use your keyboard’s offline dictation.',
      )
      input.focus()
      return
    }
    const options = { langs: ['en-US'], processLocally: true }
    try {
      const status = await Recognition.available(options)
      if (status === 'downloadable' && Recognition.install) {
        if (!confirm('Install the English speech pack from your browser for offline voice input?'))
          return
        notice('Installing the English voice pack…')
        if (!(await Recognition.install(options))) throw Error()
      } else if (status !== 'available') throw Error()
      const mic = (capture = new Recognition())
      mic.lang = options.langs[0]
      mic.processLocally = true
      mic.onresult = (e) => {
        input.value = (input.value.trimEnd() + ' ' + e.results[0][0].transcript)
          .trim()
          .slice(0, input.maxLength)
        input.dispatchEvent(new Event('input'))
        input.focus()
        notice()
      }
      mic.onerror = (e) =>
        notice(
          e.error === 'not-allowed'
            ? 'Allow microphone access to dictate a message.'
            : 'Voice input stopped. You can try again or type.',
        )
      mic.onend = () => {
        if (capture === mic) {
          stop()
          if (!input.value) notice('Tap the mic to try again or type a message.')
        }
      }
      button.setAttribute('aria-pressed', 'true')
      button.title = 'Stop listening'
      notice('Listening in English… Review your message before sending.')
      mic.start()
    } catch {
      stop()
      notice('Local English dictation is unavailable in this browser. You can still type.')
    }
  }
  function speak(text) {
    const same = playing === text
    stop()
    notice()
    if (same) return
    const voice = speechSynthesis.getVoices().find((v) => v.localService && v.lang.startsWith('en'))
    if (!voice) return notice('Install a local English voice on your device for offline read-aloud.')
    const speech = new SpeechSynthesisUtterance(text)
    speech.voice = voice
    speech.onend = () => {
      if (playing === text) playing = ''
    }
    speech.onerror = (e) => {
      if (!['canceled', 'interrupted'].includes(e.error)) notice('Could not play the local voice.')
    }
    playing = text
    speechSynthesis.speak(speech)
  }
  window.speechSynthesis?.getVoices()
  return { speak, stop }
}
