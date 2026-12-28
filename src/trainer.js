import { train } from './ml.js'
self.onmessage = ({ data }) => {
  try {
    self.postMessage(train(data))
  } catch (e) {
    self.postMessage({ error: e.diagnostic ?? { message: 'Could not train this source.' } })
  }
}
