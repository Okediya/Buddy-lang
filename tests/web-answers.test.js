import { test } from 'node:test'
import assert from 'node:assert/strict'
import { publicTopic, wikipedia } from '../model-a/web.js'

test('web queries use a bounded public topic and only the approved origin', async (t) => {
  assert.equal(publicTopic('Who is Elon Musk?'), 'Elon Musk')
  assert.equal(publicTopic('Tell me about Ada Lovelace.'), 'Ada Lovelace')
  assert.equal(publicTopic('a random personal statement'), '')
  for (const q of [
    'What is my bank balance?',
    'hello@person.com',
    'password x',
    'here is a secret',
    'phone number 09033399433',
    'really',
    'who is he?',
    'What is in the attached file?',
    'x'.repeat(141),
  ])
    assert.equal(publicTopic(q), '', q)
  const source = JSON.stringify({
    type: 'standard',
    title: 'Sample',
    extract: 'A short "quote" ☀ and a test. <b>hello</b>',
  })
  const original = globalThis.fetch
  t.after(() => {
    globalThis.fetch = original
  })
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'https://en.wikipedia.org/api/rest_v1/page/summary/Sample')
    assert.equal(options.referrerPolicy, 'no-referrer')
    assert.equal(options.credentials, 'omit')
    return new Response(
      new ReadableStream({
        start(controller) {
          for (const byte of new TextEncoder().encode(source)) controller.enqueue(Uint8Array.of(byte))
          controller.close()
        },
      }),
    )
  }
  const progress = []
  const article = await wikipedia('Sample', new AbortController().signal, (text) => progress.push(text))
  assert.equal(article.answer, JSON.parse(source).extract)
  assert(progress.includes('A short'))
  assert(progress.includes('A short "quote" ☀'))
  assert.equal(article.href, 'https://en.wikipedia.org/wiki/Sample')
})

test('a missing exact page tries title search and rejects unrelated or ambiguous pages', async (t) => {
  const original = globalThis.fetch
  t.after(() => {
    globalThis.fetch = original
  })
  const calls = []
  globalThis.fetch = async (url) => {
    calls.push(url)
    if (url.includes('/w/api.php'))
      return Response.json({
        query: {
          search: [
            { ns: 0, title: 'Unrelated' },
            { ns: 0, title: 'Moon landing' },
          ],
        },
      })
    if (url.endsWith('Moon_landing'))
      return Response.json({ type: 'standard', title: 'Moon landing', extract: 'A lunar landing.' })
    return Response.json({ type: 'disambiguation', title: 'Moon', extract: 'Choose a title' })
  }
  const signal = new AbortController().signal
  assert.equal((await wikipedia('lunar moon landing', signal, () => {})).answer, 'A lunar landing.')
  await assert.rejects(
    wikipedia('Strange fiction', signal, () => {}),
    /No matching/,
  )
  assert.equal(calls.filter((url) => url.includes('Unrelated')).length, 0)
  assert(calls.every((url) => url.startsWith('https://en.wikipedia.org/')))
})
