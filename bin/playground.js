import { createServer } from 'node:http'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { check } from '../src/agent.js'

// Opt-in only. No file access, public listener or persistent editor session.
const origin = 'https://getbuddyai.app'
const lifetime = 30 * 60 * 1000
const tools = [
  [
    'buddy_connect',
    'Create a private, 30-minute link for the user to pair this local MCP session with the official playground. Share the link only with the user. Creating a new link closes the previous session.',
    {},
  ],
  ['buddy_read', 'Read the last program explicitly shared by the user from the paired tab.', {}],
  [
    'buddy_propose',
    'Send validated Buddy source for review. Only the user can apply or run it.',
    { source: { type: 'string', maxLength: 65536 } },
  ],
].map(([name, description, properties]) => ({
  name,
  description,
  inputSchema: {
    type: 'object',
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  },
  annotations: { readOnlyHint: name === 'buddy_read', destructiveHint: false, openWorldHint: false },
}))
export async function playground() {
  let session
  const server = createServer({ requestTimeout: 5000, headersTimeout: 5000 }, async (req, res) => {
    const reply = (status, data = {}) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(data))
    }
    if (
      req.headers.host !== '127.0.0.1:' + server.address().port ||
      req.headers.origin !== origin ||
      req.url !== '/buddy'
    )
      return reply(403)
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type')
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS')
    res.setHeader('Access-Control-Allow-Private-Network', 'true')
    if (req.method === 'OPTIONS') return reply(204)
    const s = session
    if (!s || Date.now() >= s.until || req.headers.authorization !== 'Bearer ' + s.secret)
      return reply(401)
    if (req.method === 'DELETE') {
      session = null
      return reply(200)
    }
    if (req.method === 'GET') return reply(200, { revision: s.revision, proposal: s.proposal })
    if (req.method !== 'POST') return reply(405)
    try {
      let raw = ''
      req.setEncoding('utf8')
      for await (const part of req) {
        raw += part
        if (raw.length > 450000) return reply(413)
      }
      const { source } = JSON.parse(raw)
      if (typeof source !== 'string' || source.length > 65536) return reply(400)
      s.source = source
      return reply(200, { shared: true })
    } catch {
      return reply(400)
    }
  })
  server.maxConnections = 8
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const clear = setInterval(() => {
    if (session && Date.now() >= session.until) session = null
  }, 10000)
  clear.unref()
  return {
    tools,
    close() {
      clearInterval(clear)
      session = null
      server.close()
      server.closeAllConnections()
    },
    invoke(name, args) {
      if (name === 'buddy_connect') {
        session = { secret: randomBytes(32).toString('hex'), until: Date.now() + lifetime, revision: 0 }
        return {
          url: origin + '/buddy-lang/#pair=' + server.address().port + '.' + session.secret,
          expiresInMinutes: 30,
        }
      }
      if (!session || Date.now() >= session.until)
        return { error: 'Run buddy_connect to begin a session.' }
      if (name === 'buddy_read')
        return session.source === undefined
          ? { shared: false }
          : { shared: true, source: session.source }
      if (args?.source?.length > 65536)
        return { error: 'Use the local CLI for programs over 65536 characters' }
      const report = check(args?.source)
      if (!report.ok) return report
      session.proposal = args.source
      return { revision: ++session.revision, status: 'awaiting user review' }
    },
  }
}
