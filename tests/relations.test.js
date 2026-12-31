import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { compile, parseModel, train } from 'buddy-lang/ml'
import { compactChat } from 'buddy-lang/chat'
import { conversation } from '../model-a/session.js'
import { relationReader, isFact, pathClass } from '../model-a/relations.js'

const source = read('examples/ml/relations.buddy', 'utf8')
const model = JSON.parse(read('model-a/relations.json', 'utf8'))
const appSource = read('examples/chat/assistant.buddy', 'utf8')
const chat = compactChat(JSON.parse(read('model-a/weights.json', 'utf8')))

test('train the 99-parameter model using only short paths, then evaluate every longer mask', () => {
  const { model: result, metrics } = train(source)
  assert.equal(metrics.parameters, 99)
  assert.equal(metrics.train.rows, 232)
  assert.equal(metrics.test.rows, 496)
  assert.equal(metrics.test.accuracy, 1)
  assert.deepEqual(result, model)
  const samplesOnly = source.replace(/^test .*$/gm, '')
  assert.deepEqual(train(samplesOnly).model, model)
  const ask = compile(model),
    seen = new Set(),
    counts = [0, 0, 0]
  for (const { kind, x, y } of parseModel(source).filter((n) => n.x)) {
    const id = x.join('')
    assert(!seen.has(id))
    seen.add(id)
    const count = x.reduce((a, b) => a + b, 0)
    assert(count > 0 && count <= 6)
    assert.equal(kind, count <= 3 ? 'sample' : 'test')
    const directions = new Set()
    for (let i = 0; i < x.length; i += 2) {
      assert(x[i] + x[i + 1] <= 1)
      if (x[i]) directions.add(1)
      if (x[i + 1]) directions.add(2)
    }
    const expected = directions.size === 1 ? [...directions][0] : 0
    assert.equal(y[0], expected)
    const prediction = ask(x)
    assert.equal(prediction.class, expected)
    assert(prediction.probabilities[expected] >= 0.9)
    if (kind === 'test') counts[expected]++
  }
  assert.equal(seen.size, 728)
  assert.deepEqual(counts, [452, 22, 22])
})

test('unseen names, paraphrases, reverse edges and shuffled statements generalize across axes', (t) => {
  const ask = relationReader()
  let count = 0
  for (const [positive, negative] of [
    ['taller than', 'shorter than'],
    ['heavier than', 'lighter than'],
    ['faster than', 'slower than'],
    ['more expensive than', 'cheaper than'],
    ['north of', 'south of'],
    ['left of', 'right of'],
    ['before', 'after'],
    ['above', 'below'],
  ]) {
    for (const size of [4, 5, 6]) {
      // Construct a known ordering. Reverse alternate descriptions and
      // permute the input so word order alone cannot determine an answer.
      const ids = ['Omi', 'Ruan', 'Tova', 'Bex', 'Paz', 'Eko', 'Zin'].slice(0, size + 1)
      const facts = ids
        .slice(1)
        .map((id, i) =>
          i % 2 ? ids[i] + ' is ' + positive + ' ' + id : id + ' is ' + negative + ' ' + ids[i],
        )
      const text =
        [...facts.filter((_, i) => i % 2), ...facts.filter((_, i) => !(i % 2))].join('. ') + '. '
      const yes = ask(text + 'Is ' + ids[0] + ' ' + positive + ' ' + ids.at(-1) + '?')
      assert.match(yes, /^Yes\./, text)
      for (const fact of facts) assert(yes.includes(fact))
      assert.match(ask(text + 'Is ' + ids.at(-1) + ' ' + positive + ' ' + ids[0] + '?'), /^No\./)
      const partial = text.replace(positive, negative)
      assert.match(ask(partial + 'Is ' + ids[0] + ' ' + positive + ' ' + ids.at(-1) + '?'), /can’t tell/)
      count += 3
    }
  }
  t.diagnostic(count + ' generated English questions on paths with four to six edges')
})

test('the learned direction controls answers and cannot be bypassed by parsing alone', () => {
  const q = 'Hana is taller than Qin. Bea is shorter than Qin. Is Hana taller than Bea?'
  const path = []
  const infer = relationReader('', false, (steps) => {
    path.push(steps.length)
    return pathClass(steps)
  })
  assert.match(infer(q), /^Yes/)
  assert(path.includes(2))
  assert.match(relationReader('', false, () => 0)(q), /can’t tell/)
})

test('only connected, consistent evidence supports a conclusion', () => {
  const ask = relationReader()
  for (const [message, expected] of [
    [
      'If Nia is taller than Rui and Rui is taller than Han, who is the shortest?',
      /^Han is the shortest/,
    ],
    ['Jo is faster than Kit. Sol is faster than Kit. Who is fastest?', /can’t tell/],
    ['Jo is older than Kit. Kit is heavier than Sol. Is Jo older than Sol?', /can’t tell/],
    [
      'Jo is older than Kit. Kit is older than Sol. Sol is older than Kit. Is Jo older than Sol?',
      /conflict/,
    ],
    ['The case contains a vial. The case is in the van. Where is the vial?', /inside the van/],
    ['Mali is a kestrel. All kestrels are birds. Every bird is an animal. Is Mali an animal?', /^Yes/],
    ['Ari is a robot. No robots can dance. Can Ari dance?', /^No/],
    ['Ari is a robot. No robots can dance. Ari can dance. Can Ari dance?', /conflict/],
    ['Ari is a robot. All robots have sensors. Does Ari have sensors?', /^Yes/],
    ['Ari is a robot. All robots have a power cell. Does Ari have a power cell?', /^Yes/],
    ['All finches are birds. All birds can forage. Can a finch forage?', /^Yes/],
    ['All mice are mammals. All mammals can breathe. Can all mice breathe?', /^Yes/],
    ['If all cats are mammals and all mammals are animals, are cats animals?', /^Yes/],
    ['All cats are mammals. All mammals are animals. Are all animals cats?', /can’t tell/],
    ['All birds need food. All finches are birds. Do finches need food?', /^Yes/],
    ['Rafi is a mammal. All mammals are animals. All animals need food. Does Rafi need food?', /^Yes/],
    ['The vial is in a case. The van contains the case. Does the van contain the vial?', /^Yes/],
    ['Dot is a bird. Dot can sing. Rio is a bird. Can Rio sing?', /can’t tell/],
    ['Mila is a finch. All finches are birds. Is Mila a fish?', /can’t tell/],
    ['Pia is a finch. All finches are birds. Pia is not a bird. Is Pia a bird?', /conflict/],
    [
      'A is older than B. B is older than C. C is older than D. D is older than E. E is older than F. F is older than G. G is older than H. Is A older than H?',
      /can’t tell/,
    ],
    ['Pine is not taller than Ash. Ash is taller than Oak. Is Pine taller than Oak?', /can’t tell/],
  ])
    assert.match(ask(message), expected, message)
  assert.equal(isFact('Do you believe in God'), false)
  assert.equal(isFact('Explain programming in JavaScript'), false)
  const flood = relationReader(
    Array.from({ length: 65 }, (_, i) => 'Box' + i + ' is in Box' + (i + 1)).join('. '),
  )
  assert.match(flood('Where is Box0?'), /too complex/)
})

test('Buddy app handles follow-ups, explicit facts, local files and reset without mixing sources', async () => {
  let message
  const app = conversation(appSource, chat, () => message)
  async function send(s) {
    message = s
    await app.dispatch('send')
    return app.state()
  }
  const first = await send('Arun is older than Fen. Bo is younger than Fen. Who is the oldest?')
  assert.match(first.inferred, /^Arun/)
  assert(!first.generated)
  assert.match((await send('Who is the youngest?')).inferred, /^Bo/)
  await app.dispatch('clear')
  assert.equal((await send('Who is the youngest?')).inferred, '')
  await send('Arun is older than Fen.')
  await send('Remember that Bo is younger than Fen.')
  assert.match((await send('Is Arun older than Bo?')).inferred, /^Yes/)
  app.setText('One line of unrelated text.\nBo is older than Aria.\nAria is older than Arun.')
  await app.dispatch('changeText')
  assert.match((await send('Is Arun older than Bo?')).inferred, /^No.*Line 3.*Line 2/s)
  app.setText('')
  await app.dispatch('changeText')
  await send('Forget my notes')
  assert.equal((await send('Is Arun older than Bo?')).inferred, '')
  assert.match(
    (await send('All squares are rectangles. All rectangles are shapes. Is a square a shape?')).inferred,
    /^Yes/,
  )
  assert.match((await send('Are squares shapes?')).inferred, /^Yes/)
  assert.match((await send('Are shapes squares?')).inferred, /can’t tell/)
})
