import { chatPage } from '../bin/chat-page.js'
import { chromium } from 'playwright-core'
import { createServer } from 'node:http'
import { readFile, writeFile, mkdir, mkdtemp, rm } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import assert from 'node:assert/strict'
let revision = '',
  atlasTransfers = 0,
  englishTransfers = 0
const server = createServer(async (req, res) => {
  const path = req.url.split('?')[0].slice('/model-a/'.length)
  const file = path === 'latest/' ? 'latest/index.html' : path || 'index.html'
  if (
    !req.url.startsWith('/model-a/') ||
    !(/^[\w.-]+$/.test(file) || ['latest/index.html', 'latest/update.js'].includes(file))
  )
    return res.writeHead(404).end()
  try {
    const data = await readFile('site-dist/model-a/' + file)
    res.writeHead(200, {
      'Content-Type':
        {
          '.woff2': 'font/woff2',
          '.svg': 'image/svg+xml',
          '.html': 'text/html',
          '.css': 'text/css',
          '.js': 'text/javascript',
          '.json': 'application/json',
        }[extname(file)] || 'text/plain',
      'Content-Security-Policy':
        "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; connect-src 'self' https://en.wikipedia.org https://api.duckduckgo.com https://openlibrary.org https://api.crossref.org https://api.dictionaryapi.dev; base-uri 'none'",
    })
    if (file === 'english-v1.bin') englishTransfers++
    if (file === 'atlas-v1.bin') atlasTransfers++
    if (file === 'sw.js' && revision)
      return res.end(
        data.toString().replace("version = prefix + '", "version = prefix + '" + revision + '-'),
      )
    if (file === 'lessons.buddy' && revision === 'broken') return res.end('incomplete')
    res.end(data)
  } catch {
    res.writeHead(404).end()
  }
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const url = process.env.MODEL_A_URL || 'http://127.0.0.1:' + server.address().port + '/model-a/'
const path = await mkdtemp(join(tmpdir(), 'buddy-chat-'))
await mkdir('test-output', { recursive: true })
const errors = []
try {
  for (const offline of [false, true]) {
    const context = await chromium.launchPersistentContext(path, {
      executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
      viewport: offline ? { width: 390, height: 844 } : { width: 1280, height: 800 },
      offline,
    })
    try {
      const page = await context.newPage()
      page.setDefaultTimeout(12000)
      page.on('pageerror', (err) => errors.push(err.message))
      page.on('console', (msg) => {
        if (msg.type() === 'error') console.error(msg.text().slice(0, 160))
      })
      const external = []
      let allowLookup = false,
        expectSearch = false,
        lookups = 0
      const topicUrl = 'https://en.wikipedia.org/api/rest_v1/page/summary/Perplexity_AI'
      page.on('request', (req) => {
        if (allowLookup && !req.url().startsWith(url)) {
          const dest = new URL(req.url())
          assert(
            [
              'https://en.wikipedia.org',
              'https://api.duckduckgo.com',
              'https://openlibrary.org',
              'https://api.crossref.org',
              'https://api.dictionaryapi.dev',
            ].includes(dest.origin),
          )
          assert.equal(req.method(), 'GET')
          assert(!req.headers().referer && !req.headers().cookie)
          external.push(dest)
          if (!req.url().startsWith('https://en.wikipedia.org/')) return
          if (!expectSearch && req.url() !== topicUrl) return
        }
        if (expectSearch && req.url().startsWith('https://en.wikipedia.org/w/api.php?')) {
          assert.equal(new URL(req.url()).searchParams.get('srsearch'), 'Perplexity AI')
          assert(!req.headers().referer)
          expectSearch = false
          return
        }
        if (allowLookup && req.url() === topicUrl && req.method() === 'GET') {
          lookups++
          assert(!req.headers().referer)
          return
        }
        if (!req.url().startsWith(url) || req.url().endsWith('/weights.json') || req.method() !== 'GET')
          errors.push(req.url())
      })
      await page.goto(url)
      await page.getByText('Ready offline', { exact: true }).waitFor()
      await page.evaluate(() => document.fonts.ready)
      const screen = offline ? 'mobile' : 'desktop'
      await page.screenshot({ path: 'test-output/model-a-' + screen + '.png' })
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      await page.locator('#settings').click()
      assert.match(await page.locator('#state').innerText(), /573,541/)
      assert.match(await page.locator('#stats').innerText(), /WebAssembly/)
      assert.match(await page.locator('#stats').innerText(), /6-bit/)
      await page.locator('#close').click()
      const local = await page.evaluate(async () => {
        const keys = (await caches.keys()).filter((k) => k.startsWith('buddy-model-a-'))
        const cache = await caches.open(keys[0])
        const items = await cache.keys()
        const sizes = {}
        for (const req of items)
          sizes[new URL(req.url).pathname] = (await (await cache.match(req)).arrayBuffer()).byteLength
        return { count: keys.length, sizes }
      })
      assert.equal(local.count, 1)
      assert(!local.sizes['/model-a/weights.json'])
      assert(local.sizes['/model-a/compact.json'] < 530000)
      assert(local.sizes['/model-a/context.json'] < 125000)
      assert(local.sizes['/model-a/answers.json'] < 70000)
      let unpacked = 0
      for (const path of [
        'dialogue.json',
        'dialogue.buddy',
        'answers.buddy',
        'answers.json',
        'atlas.buddy',
        'atlas.json',
        'atlas-sources.txt',
        'knowledge.buddy',
        'lessons.buddy',
        'code.buddy',
        'code.json',
        'context.json',
        'compact.json',
        'context.buddy',
        'model-a.buddy',
        'relations.buddy',
        'assistant.buddy',
        'app.js',
        'style.css',
        'licenses.txt',
      ]) {
        const data = await page.evaluate(async (name) => (await fetch('./' + name)).text(), path)
        if (path.endsWith('.buddy'))
          unpacked += Buffer.byteLength(data) - local.sizes['/model-a/' + path]
        assert(
          data === (await readFile('site-dist/model-a/' + path, 'utf8')),
          path + ' should match the original',
        )
      }
      const total = Object.values(local.sizes).reduce((a, b) => a + b, 0)
      console.log('Without source compression', total + unpacked, 'bytes')
      const englishSize = local.sizes['/model-a/english-v1.bin']
      assert.equal(englishSize, (await readFile('model-a/english-v1.bin')).length)
      const nouns = local.sizes['/model-a/nouns-v1.bin']
      assert.equal(nouns, (await readFile('model-a/nouns-v1.bin')).length)
      const atlas = local.sizes['/model-a/atlas-v1.bin']
      assert.equal(atlas, (await readFile('model-a/atlas-v1.bin')).length)
      assert(atlas < 3100000)
      assert(total + unpacked - englishSize - nouns - atlas < 1480000)
      console.log('Cache payload', total, 'bytes')
      assert(total - englishSize - nouns - atlas < 1280000)
      assert(total < 10600000)
      assert(local.sizes['/model-a/relations.buddy'] > 0)

      if (!offline) {
        assert.equal(await page.locator('#web').getAttribute('aria-pressed'), 'true')
        await page.locator('#web').click()
      }
      await page.getByText('Draw a blue ball', { exact: true }).click()
      const reply = () => page.locator('.answer').last().innerText()
      const send = async (text) => {
        const n = await page.locator('.answer').count()
        await page.locator('#message').fill(text)
        await page.keyboard.press('Enter')
        await page.locator('.answer').nth(n).waitFor()
        await page.locator('#send:enabled').waitFor()
        return reply()
      }
      assert.match(await reply(), /sphere at 0 1 0 color #326bff/)
      assert.match(await send('Make it red'), /sphere at 0 1 0 color #ff4141/)
      await page.screenshot({ path: 'test-output/model-a-' + screen + '-chat.png' })
      assert.match(await send('Explain model weights'), /number|adjust/)
      assert.match(await send('What is 17 times 12?'), /204/)
      assert.equal(await page.locator('.actions small').last().innerText(), 'Calculator')
      assert.match(await send('My name is Lesley'), /Lesley/)
      assert.match(await send('What is my name?'), /Lesley/)
      assert.match(await send('What is bitcoin?'), /digital currency/)
      assert.match(await send('Can gravity affect a submarine?'), /buoyancy/)
      assert.match(await send('Who is Elon musk'), /SpaceX/)
      assert.match(await send('really'), /Tesla.*2003/)
      assert.match(await send('when was he born'), /1971/)
      assert.match(await send('Is a whale a mammal?'), /Yes.*whale.*mammal/is)
      assert.match(await send('Who was Marie Curie?'), /Nobel/)
      assert.match(await send('When was she born?'), /November 7, 1867/)
      assert.match(await send('Who is Usain Bolt?'), /athlete.*Jamaica/)
      assert.match(await send('Where was he born?'), /Sherwood Content/)
      assert.match(await send('Which countries border Nigeria?'), /Cameroon/)
      assert.match(await send('What is its currency?'), /NGN/)
      assert.match(await send('Where is Lagos?'), /Nigeria.*Portugal/s)
      assert.match(await send('1'), /Lagos is in Nigeria/)
      assert.match(await send('What is the chemical symbol for gold?'), /Au/)
      assert.match(await send('How many protons does it have?'), /79 protons/)
      assert.match(await send('Which country is bigger Nigeria or Ghana?'), /^Nigeria.*923,768/)
      assert.match(
        await send('Who was born first Albert Einstein or Isaac Newton?'),
        /^Isaac Newton.*1879.*1643/,
      )
      assert.equal(lookups, 0)
      await page.locator('#new').click()
      assert.equal(await page.locator('.answer').count(), 0)
      await page.getByRole('button', { name: 'Word meanings', exact: true }).click()
      await page.locator('.contexts').last().waitFor()
      assert.match(await reply(), /several meanings/)
      await page.screenshot({ path: 'test-output/model-a-' + screen + '-meaning.png' })
      await page.locator('.contexts button').first().click()
      await page
        .locator('.answer')
        .filter({ hasText: /financial institution/ })
        .last()
        .waitFor()
      assert.equal(await page.locator('.actions small').last().innerText(), 'Context model')
      assert.match(await send('I sat on the river bank.'), /river/)
      await page.locator('#new').click()
      await page.getByRole('button', { name: 'Teach a word', exact: true }).click()
      await page
        .locator('.answer')
        .filter({ hasText: /remember/ })
        .last()
        .waitFor()
      await page.getByRole('button', { name: 'What does Zavi mean?', exact: true }).click()
      await page
        .locator('.answer')
        .filter({ hasText: /tiny blue robot/ })
        .last()
        .waitFor()
      await page.locator('#new').click()
      assert(!/tiny blue robot/.test(await send('What did I tell you about Zavi?')))
      await page.locator('#new').click()
      await page.getByRole('button', { name: 'Connect facts', exact: true }).click()
      await page
        .locator('.answer')
        .filter({ hasText: /Kira is the fastest/ })
        .waitFor()
      assert.equal(await page.locator('.actions small').last().innerText(), 'Relation model')
      assert.match(await send('Who is the slowest?'), /Drew is the slowest/)
      await page.screenshot({ path: 'test-output/model-a-' + screen + '-facts.png' })
      assert.match(await send('Mars is a glider.'), /remember/)
      assert.match(await send('Every glider is a vehicle.'), /remember/)
      assert.match(await send('Is Mars a vehicle?'), /^Yes/)
      await page.locator('#new').click()
      assert(!/^Yes/.test(await send('Is Mars a vehicle?')))
      assert.match(await send('What is my name?'), /don’t know/)
      assert.match(await send('who are you'), /Model A/)
      assert.match(await send('Explain gravity'), /Earth/)
      assert.match(await send('Tell me more'), /ball/)
      assert.match(await send('Compare a CPU and a GPU'), /CPU.*GPU/is)
      assert.match(await send('Remember that my bicycle is violet.'), /remember/)
      assert.match(await send('What color is my bicycle?'), /violet/)
      if (!offline) await page.locator('#web').click()
      await page.locator('#attach').click()
      await page
        .locator('#source-text')
        .fill(
          'Comet club meets on Friday at 9 am.\nComet club costs 32 dollars.\nThe badge is in the bag.\nThe bag is in the locker.',
        )
      await page.locator('#source-save').click()
      assert.match(await send('Is the badge inside the locker?'), /^Yes.*Line 3.*Line 4/s)
      assert.match(await send('When does Comet club meet?'), /Line 1.*Friday/)
      assert.match(await send('How much does it cost?'), /Line 2.*32 dollars/)
      assert.match(await send('Who designed the telescope?'), /couldn’t find/)
      assert(await page.locator('#web').isDisabled())
      assert.match(await send('What is Perplexity AI?'), /couldn’t find/)
      assert.match(await send('Who is Usain Bolt?'), /couldn’t find/)
      assert.equal(lookups, 0)
      await page.locator('#message').fill('draft')
      await page.locator('#summarize').click()
      await page
        .locator('.answer')
        .filter({ hasText: /Friday.*32 dollars/s })
        .waitFor()
      assert.equal(await page.locator('#message').inputValue(), 'draft')
      await page.screenshot({ path: 'test-output/model-a-' + screen + '-source.png' })
      await page.locator('#detach').click()
      if (!offline) await page.locator('#web').click()
      assert.match(await send('Hello'), /Model A/)
      await page.locator('#attach').click()
      await page.locator('#source-file').setInputFiles({
        name: 'book.md',
        mimeType: 'text/markdown',
        buffer: Buffer.from('Lime Street was written by Ana. <img src=x>'),
      })
      await page.locator('#source-save').click()
      assert.match(await send('Who wrote Lime Street?'), /Ana/)
      assert.match(await send('summary'), /<img src=x>/)
      assert.equal(await page.locator('.answer img').count(), 0)
      await page.locator('#new').click()
      assert(await page.locator('#attached').isHidden())
      assert(!/violet/.test(await send('What color is my bicycle?')))
      await page.locator('#new').click()
      assert.equal(await page.locator('#english-open,#english-toggle').count(), 0)
      await page.locator('#settings').click()
      assert.match(await page.locator('#english-status').innerText(), /76,883/)
      assert.match(await page.locator('#atlas-status').innerText(), /122,949/)
      await page.screenshot({ path: 'test-output/model-a-' + screen + '-english-options.png' })
      await page.locator('#close').click()
      assert.match(await send('What is a loop?'), /repeat/i)
      assert.match(await send('Show me the code for that'), /for i in range/)
      assert.match(await page.locator('.actions small').last().innerText(), /Verified/)
      assert.match(await send('no i meant training'), /practice/i)
      assert.match(await send('how is that different from inference?'), /training.*inference/is)
      await page.locator('#new').click()
      assert.match(await send('Define glacier'), /mass of ice/)
      assert.match(await page.locator('.actions small').last().innerText(), /WordNet/)
      assert.match(
        await send('What does trunk mean in a car?'),
        /1\. noun — compartment in an automobile/,
      )
      await page.screenshot({ path: 'test-output/model-a-' + screen + '-english.png' })
      assert.match(await send('The trunk of a tree.'), /1\. noun — the main stem of a tree/)
      assert.match(await send('Explain a loop'), /repeat/i)
      assert.match(await send('Glacier means a blue cat.'), /remember/)
      assert.match(await send('Define glacier'), /blue cat/)
      if (!offline && !process.env.MODEL_A_URL) {
        assert.equal(englishTransfers, 1)
        assert.equal(atlasTransfers, 1)
        await page.locator('#settings').click()
        revision = 'broken'
        await page.locator('#update-check').click()
        await page
          .locator('#update-status')
          .filter({ hasText: /unavailable/ })
          .waitFor()
        assert(await page.locator('#update-ready').isHidden())
        await page.locator('#close').click()
        assert.match(await send('Define glacier'), /blue cat/)
        await page.locator('#message').fill('draft to keep')
        revision = 'next'
        await page.evaluate(() => window.dispatchEvent(new Event('online')))
        await page.locator('#update-ready').waitFor()
        assert.equal(await page.locator('#message').inputValue(), 'draft to keep')
        assert.match(await send('Define glacier'), /blue cat/)
        await Promise.all([page.waitForEvent('load'), page.locator('#new').click()])
        await page.getByText('Ready offline', { exact: true }).waitFor()
        assert.match(await send('Define glacier'), /mass of ice/)
        assert.equal(englishTransfers, 1)
        assert.equal(
          await page.evaluate(
            async () => (await caches.keys()).filter((k) => k.startsWith('buddy-model-a-')).length,
          ),
          1,
        )
        console.log('Rejected corrupt update and safely applied reconnect update')
        assert.equal(atlasTransfers, 1)
      }
      await page.locator('#new').click()
      if (!offline) await page.locator('#web').click()
      assert.equal(await page.locator('#web').getAttribute('aria-pressed'), String(!offline))
      assert.equal(await page.locator('#web-dialog,.lookup').count(), 0)
      assert.match(await send('How many years between 1903 and 1969?'), /66 years apart/)
      assert.match(await send('Nora was born in 1992. When was she born?'), /Nora was born in 1992/)
      await send('What is my bank balance?')
      assert.equal(lookups, 0)
      if (offline) {
        assert.match(await send('What is Perplexity AI?'), /Perplexity/i)
        assert.equal(lookups, 0)
        assert.match(await page.locator('.wiki-link').last().innerText(), /Saved/)
        await page.locator('#settings').click()
        await page.locator('#forget-web').click()
        assert.match(await page.locator('#saved-count').innerText(), /\(0\)/)
        await page.locator('#close').click()
        await page.locator('#new').click()
        await send('What is Perplexity AI?')
        assert.equal(await page.locator('.wiki-link').count(), 0)
      }
      if (!offline) {
        if (!process.env.MODEL_A_URL && !process.env.LIVE_WIKI) {
          const response = (json) => ({
            status: 200,
            headers: { 'access-control-allow-origin': '*' },
            json,
          })
          await page.route('https://api.duckduckgo.com/**', (route) => route.fulfill(response({})))
          await page.route('https://openlibrary.org/**', (route) =>
            route.fulfill(
              response({
                docs: [
                  {
                    title: 'Pride and Prejudice',
                    author_name: ['Jane Austen'],
                    key: '/works/OL66554W',
                    first_publish_year: 1813,
                  },
                ],
              }),
            ),
          )
          await page.route('https://api.crossref.org/**', (route) =>
            route.fulfill(
              response({
                message: {
                  items: [
                    { title: ['Mathematical Theory of Communication'] },
                    {
                      title: ['A Mathematical Theory of Communication'],
                      author: [{ given: 'C. E.', family: 'Shannon' }],
                      DOI: '10.1000/example',
                      published: { 'date-parts': [[1948]] },
                    },
                  ],
                },
              }),
            ),
          )
          await page.route('https://api.dictionaryapi.dev/**', (route) =>
            route.fulfill(
              response([
                {
                  word: 'glacier',
                  meanings: [{ definitions: [{ definition: 'A large body of ice.' }] }],
                },
              ]),
            ),
          )
          for (const title of [
            'Elon Musk',
            'Pride and Prejudice',
            'A Mathematical Theory of Communication',
            'Glacier',
          ]) {
            await page.route(topicUrl.replace('Perplexity_AI', title.replaceAll(' ', '_')), (route) =>
              route.fulfill(response({ type: 'standard', title, extract: title + ' is a test topic.' })),
            )
          }
          await page.route(topicUrl, (route) =>
            route.fulfill({
              status: 200,
              headers: { 'access-control-allow-origin': '*' },
              contentType: 'application/json',
              body: JSON.stringify({
                type: 'standard',
                title: 'Perplexity AI',
                extract: 'Perplexity AI is a search company. It was founded in 2022. <img src=x>',
              }),
            }),
          )
        }
        allowLookup = true
        assert.match(await send('Who is Elon Musk?'), /SpaceX/)
        await page.locator('.wiki-link a').first().waitFor()
        assert(
          external.some(
            (u) => u.hostname === 'api.duckduckgo.com' && u.searchParams.get('q') === 'Elon Musk',
          ),
        )
        await page.locator('#new').click()
        assert.match(await send('Who wrote Pride and Prejudice?'), /Jane Austen/)
        assert(
          external.some(
            (u) =>
              u.hostname === 'openlibrary.org' && u.searchParams.get('title') === 'Pride and Prejudice',
          ),
        )
        assert.match(await page.locator('.wiki-link').first().innerText(), /Open Library/)
        await page.getByRole('button', { name: 'Helpful', exact: true }).first().click()
        assert.match(await page.locator('.feedback').first().innerText(), /saved/)
        await page.locator('#new').click()
        assert.match(
          await send('Who wrote the paper A Mathematical Theory of Communication?'),
          /1948.*Shannon/,
        )
        assert.match(await page.locator('.wiki-link').first().innerText(), /Crossref/)
        assert.match(await send('When was it published?'), /1948/)
        await page.locator('#new').click()
        assert.match(await send('Define glacier'), /mass of ice/)
        await page.locator('.wiki-link').filter({ hasText: 'Free Dictionary' }).first().waitFor()
        await page.locator('#new').click()
        await send('What is Perplexity AI?')
        await page.locator('.wiki-link a').first().waitFor()
        assert.match(await reply(), /Perplexity/i)
        assert.equal(await page.locator('.answer img').count(), 0)
        assert.match(
          await page.locator('.wiki-link a').first().getAttribute('href'),
          /^https:\/\/en.wikipedia.org\/wiki\/Perplexity_AI/,
        )
        assert.equal(lookups, 1)
        allowLookup = false
        assert.match(await send('Really?'), /Wikipedia.*Perplexity/)
        if (!process.env.MODEL_A_URL && !process.env.LIVE_WIKI) {
          assert.match(await send('When was it founded?'), /Perplexity AI was founded in 2022/)
          assert.equal(await page.locator('.answer img, .wiki-link img').count(), 0)
          assert.match(await page.locator('.wiki-link details').last().textContent(), /<img src=x>/)
          await page.locator('#new').click()
          await page.route(topicUrl, (route) =>
            route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' } }),
          )
          await page.route('https://en.wikipedia.org/w/api.php*', (route) =>
            route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' } }),
          )
          allowLookup = true
          expectSearch = true
          await send('What is Perplexity AI?')
          assert.match(await page.locator('.wiki-link').last().innerText(), /Saved/)
          await page.locator('#settings').click()
          await page.locator('#learn-web').uncheck()
          await page.locator('#close').click()
          await page.locator('#new').click()
          expectSearch = true
          await send('What is Perplexity AI?')
          assert.equal(await page.locator('.wiki-link').count(), 0)
          assert.match(await page.locator('.reference').last().innerText(), /couldn’t find/)
          await page.locator('#settings').click()
          await page.locator('#learn-web').check()
          await page.locator('#close').click()
          allowLookup = false
          assert(!expectSearch)
          assert.match(await send('What is 2 plus 5?'), /7/)
        }
        const expectedLookups = process.env.MODEL_A_URL || process.env.LIVE_WIKI ? 1 : 3
        assert.equal(lookups, expectedLookups)
        await page.locator('#web').click()
        await page.reload()
        await page.getByText('Ready offline', { exact: true }).waitFor()
        assert.equal(await page.locator('#web').getAttribute('aria-pressed'), 'false')
        await send('What is Perplexity AI?')
        assert.match(await page.locator('.wiki-link').last().innerText(), /Saved/)
        assert.equal(lookups, expectedLookups)
        await page.locator('#web').click()
        console.log(
          'Automatic web checks, source feedback, saved fallback and remembered opt-out passed',
        )
        if (!process.env.MODEL_A_URL) revision = 'fresh'
        await page.goto(url + 'latest/')
        await page.waitForURL(url)
        await page.getByText('Ready offline', { exact: true }).waitFor()
        if (!process.env.MODEL_A_URL) {
          assert(
            await page.evaluate(async () =>
              (await caches.keys()).some((k) => k.startsWith('buddy-model-a-fresh-')),
            ),
          )
          assert.equal(englishTransfers, 1)
        }
        console.log('Latest link opened the updated app')
      }
      if (offline) {
        await page.reload()
        await page.getByText('Ready offline', { exact: true }).waitFor()
        assert.match(await send('Define glacier'), /mass of ice/)
        assert.equal(await page.evaluate(() => caches.has('buddy-english-v1')), false)
        assert.match(await send('Hello'), /Model A/)
        const standalone = await context.newPage()
        const exported = join(path, 'exported.html')
        await writeFile(
          exported,
          await chatPage(JSON.parse(await readFile('site-dist/model-a/compact.json', 'utf8'))),
        )
        standalone.on('request', (req) => errors.push(req.url()))
        await standalone.setContent(await readFile(exported, 'utf8'))
        await standalone.locator('input').fill('Who are you?')
        await standalone.keyboard.press('Enter')
        assert.match(await standalone.locator('.reply').innerText(), /Model A/)
        await standalone.goto('about:blank')
        await standalone.setContent(
          await chatPage(JSON.parse(await readFile('site-dist/model-a/context.json', 'utf8'))),
        )
        await standalone.locator('input').fill('bank: river')
        await standalone.keyboard.press('Enter')
        assert.match(await standalone.locator('.reply').innerText(), /river/)
        console.log('Standalone HTML file passed')
      }
      console.log(screen, offline ? 'offline after browser restart and reload' : 'online', 'passed')
    } finally {
      await context.close()
    }
    // Stop the origin completely before restarting the browser.
    if (!offline) await new Promise((resolve) => server.close(resolve))
  }
  assert.deepEqual(errors, [])
} finally {
  server.close()
  await rm(path, { recursive: true, force: true })
}
