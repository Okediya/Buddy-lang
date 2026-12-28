import test from 'node:test'
import assert from 'node:assert/strict'
import { playground } from '../bin/playground.js'

test('local pairing requires the official origin, a live session and an explicit share', async (t) => {
  const bridge = await playground()
  t.after(() => bridge.close())
  const pair = () => bridge.invoke('buddy_connect').url.split('#pair=')[1].split('.')
  const [port, secret] = pair()
  const req = (
    method = 'GET',
    key = secret,
    origin = 'https://getbuddyai.app',
    source = 'world "Test"',
  ) =>
    fetch('http://127.0.0.1:' + port + '/buddy', {
      method,
      headers: { Origin: origin, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: method === 'POST' ? JSON.stringify({ source }) : undefined,
    })
  assert.equal((await req('OPTIONS')).status, 204)
  assert.equal((await req('GET', secret, 'https://example.com')).status, 403)
  assert.equal((await req('GET', 'incorrect')).status, 401)
  assert.equal((await req('POST', secret, undefined, 'x'.repeat(65537))).status, 400)
  assert.equal(bridge.invoke('buddy_read').shared, false)
  assert.equal((await req('POST')).status, 200)
  assert.equal(bridge.invoke('buddy_read').source, 'world "Test"')
  assert.equal(bridge.invoke('buddy_propose', { source: 'malformed' }).ok, false)
  assert.equal((await (await req()).json()).revision, 0)
  bridge.invoke('buddy_propose', { source: 'world "New"' })
  const update = await (await req()).json()
  assert.equal(update.proposal, 'world "New"')
  assert.equal(update.revision, 1)
  const [, newKey] = pair()
  assert.equal((await req()).status, 401)
  assert.equal(bridge.invoke('buddy_read').shared, false)
  assert.equal((await req('DELETE', newKey)).status, 200)
  assert.equal((await req('GET', newKey)).status, 401)
})
