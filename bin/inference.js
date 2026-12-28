import { createServer } from 'node:http'
import { once } from 'node:events'
import { compile } from '../src/ml.js'
import { BuddyError } from '../src/agent.js'

export async function listen(model, port = 0) {
  if (!Number.isInteger(port) || port < 0 || port > 65535)
    throw new BuddyError('E_ARGUMENT', 'Choose a port from 0 to 65535')
  const infer = compile(model)
  const server = createServer({ requestTimeout: 10000, headersTimeout: 5000 }, async (req, res) => {
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Cache-Control', 'no-store')
    const reject = (code, message) => {
      res.statusCode = code
      res.end(JSON.stringify({ error: message }))
    }
    if (req.headers.origin || req.headers.host !== '127.0.0.1:' + server.address().port)
      return reject(403, 'Local clients only')
    if (req.method !== 'POST' || !['/predict', '/stream'].includes(req.url))
      return reject(404, 'Use POST /predict or /stream')
    if (req.headers['content-type']?.split(';')[0] !== 'application/json')
      return reject(415, 'Send application/json')
    try {
      let text = ''
      req.setEncoding('utf8')
      for await (const data of req) {
        text += data
        if (text.length > 262144) return reject(413, 'Payload too large')
      }
      const body = JSON.parse(text)
      if (req.url === '/predict') return res.end(JSON.stringify(infer(body)))
      if (!Array.isArray(body) || !body.length || body.length > 128)
        return reject(400, 'Send 1–128 vectors')
      res.setHeader('Content-Type', 'application/x-ndjson')
      for (const [i, x] of body.entries()) {
        if (res.destroyed) break
        let row
        try {
          row = { i, ...infer(x) }
        } catch (e) {
          row = { i, error: e.diagnostic?.code ?? 'E_INPUT' }
        }
        if (!res.write(JSON.stringify(row) + '\n'))
          await once(res, 'drain', { signal: AbortSignal.timeout(5000) })
      }
      res.end()
    } catch (e) {
      if (!res.headersSent) reject(400, e.diagnostic?.message ?? 'Invalid JSON')
      else res.destroy()
    }
  })
  server.maxConnections = 16
  server.listen(port, '127.0.0.1')
  await once(server, 'listening')
  return server
}
