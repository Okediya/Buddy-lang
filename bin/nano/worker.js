import { compileNano } from '../../src/nano.js'
let run
self.onmessage = ({ data }) => {
  try {
    if (data.model) {
      run = compileNano(data.model)
      self.postMessage({ ready: run.engine })
      return
    }
    const result = run(data.message, {
      history: data.history,
      temperature: data.temperature,
      onText: (partial) => self.postMessage({ partial }),
    })
    self.postMessage({ result })
  } catch (error) {
    self.postMessage({
      error: error.diagnostic?.message ?? 'Unable to generate an answer. Try a shorter message.',
    })
  }
}
