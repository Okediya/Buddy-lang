import { renderVoice } from '../src/voice-audio.js'
import { speechEngine } from '../src/voice-neural.js'

self.onmessage = async ({ data: source }) => {
  try {
    const speak = speechEngine(new URL('./voice/', self.location.href), async (url) => {
      const response = await fetch(url)
      if (!response.ok) throw Error('Voice download failed')
      return response.arrayBuffer()
    })
    const bytes = await renderVoice(source, {
      speak,
      progress: (progress) => self.postMessage({ progress }),
    })
    self.postMessage({ bytes }, [bytes.buffer])
  } catch (error) {
    console.error(error)
    self.postMessage({
      error:
        error.diagnostic?.message ||
        'Could not start speech. Check the connection and use a browser with WebAssembly SIMD.',
    })
  }
}
