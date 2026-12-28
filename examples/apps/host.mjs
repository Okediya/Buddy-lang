// Trusted Node 22.13+ host. This demonstration only uses a loopback API and in-memory SQLite.
import { DatabaseSync } from 'node:sqlite'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { createApp } from '../../src/app.js'

const db = new DatabaseSync(':memory:')
db.exec('CREATE TABLE inventory (count INTEGER NOT NULL)')
const insert = db.prepare('INSERT INTO inventory VALUES (?)')
const server = createServer((req, res) => res.end(JSON.stringify({ count: 7 })))
server.listen(0, '127.0.0.1')
await once(server, 'listening')
try {
  const app = createApp(readFileSync(new URL('./workflow.buddy', import.meta.url), 'utf8'), {
    capabilities: {
      async stock() {
        const url = 'http://127.0.0.1:' + server.address().port + '/stock'
        const response = await fetch(url, { signal: AbortSignal.timeout(2000), redirect: 'error' })
        if (!response.ok) throw Error('Stock unavailable')
        return (await response.json()).count
      },
      save(n) {
        if (!Number.isSafeInteger(n) || n < 0) throw Error('Expected a stock count')
        insert.run(n)
        return n
      },
    },
  })
  await app.dispatch('sync')
  console.log(db.prepare('SELECT count FROM inventory').get())
} finally {
  server.close()
  db.close()
}
