import assert from 'node:assert/strict'
import { test } from 'node:test'
import { learning } from '../model-a/learning.js'
import { checkSources, publicRequest, referenceURL, valid } from '../model-a/sources.js'

function fakeStorage() {
  let data
  return {
    getItem: () => data,
    setItem: (_, value) => {
      data = value
    },
  }
}
const controller = () => new AbortController()
const ask = (text, preference) =>
  checkSources(publicRequest(text), controller().signal, () => {}, preference)
const wiki = (title = 'Gravity') => ({ title, source: 'Wikipedia', answer: 'Published summary.' })
function mock(t, lookup) {
  const original = globalThis.fetch
  const calls = []
  t.after(() => {
    globalThis.fetch = original
  })
  globalThis.fetch = async (url, options) => {
    const dest = new URL(url)
    calls.push({ dest, options })
    const data = lookup(dest)
    if (!data) throw Error('unavailable')
    return Response.json(data)
  }
  return calls
}

test('factual topics are checked even when known, but personal context stays local', () => {
  assert.equal(
    publicRequest('Who is Elon Musk?', { unresolved: false, person: 'Lou', memory: 'notes' }).topic,
    'Elon Musk',
  )
  assert.equal(publicRequest('What is the capital of Kenya?').topic, 'Kenya')
  assert.equal(publicRequest('What is AI?').topic, 'AI')
  assert.equal(publicRequest('Where is New York?').topic, 'New York')
  assert.equal(publicRequest('Is a whale a mammal?').topic, 'whale')
  assert.equal(publicRequest('What does resilient mean?').kind, 'word')
  for (const state of [
    { reading: true },
    { remembered: 'note' },
    { inferred: 'yes' },
    { sceneReady: true },
    { calculation: '7' },
    { origin: 'Model A · From your question' },
  ]) {
    assert.equal(publicRequest('What is Mercury?', state), undefined)
  }
  for (const q of [
    'How old is he?',
    'Really?',
    'Thanks so much',
    'Who is my doctor?',
    'What is their diagnosis?',
    'What is the login for Alex?',
    'Tell me about the previous document',
    'Explain it again',
    'What about a loop instead?',
    'What is the phone number for Alice?',
    'Where is 92 Test Street?',
    'Tell me about this patient',
    'What is my name?',
    'Can you tell me about Jamie’s bank account?',
  ])
    assert.equal(publicRequest(q), undefined, q)
})

test('each question uses two independent, bounded services with no credentials or referrer', async (t) => {
  const calls = mock(t, (url) => {
    switch (url.hostname) {
      case 'openlibrary.org':
        return {
          docs: [
            { key: '/works/OL2W', title: 'Unrelated', author_name: ['Alex'] },
            {
              key: '/works/OL1W',
              title: 'Pride and Prejudice',
              author_name: ['Jane Austen'],
              first_publish_year: 1813,
            },
          ],
        }
      case 'api.crossref.org':
        assert(Number(url.searchParams.get('rows')) >= 4)
        return {
          message: {
            items: [
              { title: ['Mathematical Theory of Communication'] },
              { title: ['Another paper'], author: [{ family: 'Someone' }] },
              {
                title: ['The Mathematical Theory of Communication'],
                DOI: '10.1000/review',
                author: [{ family: 'Reviewer' }],
              },
              {
                title: ['A Mathematical Theory of Communication'],
                DOI: '10.1000/sample',
                author: [{ given: 'Claude', family: 'Shannon' }],
                published: { 'date-parts': [[1948]] },
              },
            ],
          },
        }
      case 'api.dictionaryapi.dev':
        return [
          { word: 'glacier', meanings: [{ definitions: [{ definition: 'A large mass of ice.' }] }] },
        ]
      case 'api.duckduckgo.com':
        return { Heading: 'Mercury', AbstractText: 'A planet.', AbstractURL: 'javascript:alert(1)' }
    }
  })
  for (const [q, name, expected, href] of [
    [
      'Who wrote Pride and Prejudice?',
      'Open Library',
      /Jane Austen.*1813/,
      'https://openlibrary.org/works/OL1W',
    ],
    [
      'Who wrote the paper A Mathematical Theory of Communication?',
      'Crossref',
      /1948.*Claude Shannon/,
      'https://doi.org/10.1000/sample',
    ],
    ['Define glacier', 'Free Dictionary', /ice/, 'https://en.wiktionary.org/wiki/glacier#English'],
    ['What is Mercury?', 'DuckDuckGo Instant Answers', /planet/, 'https://duckduckgo.com/?q=Mercury'],
  ]) {
    const [result] = await ask(q)
    assert.equal(result.source, name)
    assert.match(result.answer, expected)
    assert.equal(referenceURL(result), href)
  }
  assert.equal(new Set(calls.map((c) => c.dest.hostname)).size, 5)
  for (const { dest, options } of calls) {
    assert.equal(dest.protocol, 'https:')
    assert.equal(options.referrerPolicy, 'no-referrer')
    assert.equal(options.credentials, 'omit')
    assert.equal(options.redirect, 'error')
    assert.equal(options.cache, 'no-store')
  }
})

test('duplicate Wikipedia excerpts, unrelated matches, oversized data and cancellation', async (t) => {
  let mode = 'repeat'
  mock(t, (url) =>
    url.hostname === 'en.wikipedia.org'
      ? { type: 'standard', title: 'Gravity', extract: 'An attraction.' }
      : {
          Heading: mode === 'other' ? 'Chocolate' : 'Gravity',
          AbstractText: mode === 'large' ? 'x'.repeat(300000) : 'Test',
          AbstractSource: mode === 'repeat' ? 'Wikipedia' : 'Other',
        },
  )
  for (mode of ['repeat', 'large', 'other']) assert.equal((await ask('Explain gravity')).length, 1)
  const stop = controller()
  stop.abort()
  await assert.rejects(checkSources(publicRequest('Explain gravity'), stop.signal), {
    name: 'AbortError',
  })
  for (const r of [
    { ...wiki(), source: 'untrusted' },
    { ...wiki(), source: 'Open Library', id: '//example.org' },
    { ...wiki(), source: 'Crossref', id: 'javascript:noop' },
    { ...wiki(), answer: '' },
  ])
    assert(!valid(r))
})

test('feedback changes future ranking by question type and dismissals expire', async (t) => {
  const storage = fakeStorage()
  let time = 0
  const memory = learning(storage, () => time)
  mock(t, (url) => {
    const title = url.searchParams.get('q') || decodeURIComponent(url.pathname.split('/').pop())
    return url.hostname === 'en.wikipedia.org'
      ? { type: 'standard', title, extract: 'Reference.' }
      : { Heading: title, AbstractText: 'Another source.' }
  })
  const query = publicRequest('Explain gravity')
  const [first, second] = await ask('Explain gravity')
  assert.equal(first.source, 'Wikipedia')
  memory.remember(query, first)
  memory.vote(query, second, true)
  const earth = publicRequest('What is Earth?')
  assert.equal(
    (await ask('What is Earth?', (source) => memory.preference(earth, source)))[0].source,
    second.source,
  )
  assert.equal(memory.preference(publicRequest('Define earth'), second.source), 0)
  memory.vote(query, first, false)
  assert.equal(memory.find(query), undefined)
  memory.remember(query, first)
  assert.equal(memory.find(query), undefined)
  const reopened = learning(storage, () => time)
  assert.equal(reopened.preference(query, first.source), -Infinity)
  time += 31 * 86400000
  assert(Number.isFinite(reopened.preference(query, first.source)))
  reopened.clear()
  assert.equal(reopened.preference(earth, second.source), 0)
})

test('learning survives restart, caps and expires results, supports pausing, clearing and storage failure', () => {
  const storage = fakeStorage()
  let time = 100
  const memory = learning(storage, () => time)
  const query = publicRequest('Tell me about gravity')
  memory.remember(query, wiki())
  assert(!storage.getItem().includes('Tell me'))
  assert.equal(learning(storage, () => time).find(query).answer, wiki().answer)
  memory.setEnabled(false)
  assert.equal(learning(storage, () => time).find(query), undefined)
  memory.setEnabled(true)
  for (let i = 0; i < 70; i++) {
    const topic = 'Test ' + i
    memory.remember(publicRequest('What is ' + topic + '?'), wiki(topic))
  }
  assert.equal(memory.list().length, 64)
  assert.equal(memory.find(query), undefined)
  memory.forget(memory.list()[0])
  assert.equal(memory.list().length, 63)
  time += 31 * 86400000
  assert.equal(learning(storage, () => time).list().length, 0)
  storage.setItem(
    '',
    JSON.stringify({ rows: [{ ...wiki(), source: 'Untrusted', kind: 'general', at: time }] }),
  )
  assert.equal(learning(storage, () => time).list().length, 0)
  assert(learning(undefined).temporary)
})
