import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { chatPlan, compileChat } from 'buddy-lang/chat'
import { atlasReader } from '../model-a/atlas.js'
const model = JSON.parse(readFileSync('model-a/atlas.json', 'utf8'))
const training = readFileSync('examples/chat/atlas.buddy', 'utf8')
const file = readFileSync('model-a/atlas-v1.bin')
const data = JSON.parse(gunzipSync(file))
const ask = atlasReader(data, model, training)
const answer = (q) => ask(q)?.answer || ''

test('the reference and trained Buddy source agree with the release', () => {
  assert.equal(createHash('sha256').update(training).digest('hex'), model.sourceHash)
  assert.equal(model.bits, 6)
  assert.equal(model.examples, 252)
  assert.equal(model.parameters, 83462)
  assert(file.length < 3100000)
  const predict = compileChat(model)
  let target
  for (const row of chatPlan(training).nodes.slice(1)) {
    target = row.reply ?? target
    assert.equal(predict(row.label).text, target, row.label)
  }
  assert.equal(data.people.length, 122949)
  assert.equal(data.cities.length, 34306)
  assert.equal(Object.keys(data.countries).length, 250)
  assert.equal(data.elements.length, 118)
  assert(data.cities.every((row) => Object.hasOwn(data.countries, row[1])))
  assert(data.people.every((row) => row[0] && row[1] && row[2]))
  assert.throws(() => atlasReader({ ...data, format: 'unknown' }, model, training))
})

test('every element can be identified in both directions and capitals match the source', () => {
  for (const [name, symbol, number] of data.elements) {
    assert.equal(
      answer('What is the chemical symbol for ' + name + '?'),
      'The chemical symbol for ' + name + ' is ' + symbol + '.',
    )
    assert(
      answer('Which element has atomic number ' + number + '?').startsWith(name + ' (' + symbol + ')'),
    )
    assert(answer('Which element has the symbol ' + symbol + '?').startsWith(name + ' (' + symbol + ')'))
  }
  for (const [name, capital] of Object.values(data.countries)) {
    if (capital) assert(answer('What is the capital of ' + name + '?').includes(capital), name)
  }
  assert.match(answer('What is the capital of South Africa?'), /Pretoria.*Cape Town.*Bloemfontein/)
  assert.match(answer('What is the capital of Kazakhstan?'), /Astana/)
  assert.match(answer('Which country is Prague the capital of?'), /Czechia/)
})

test('natural variations and names outside the training vocabulary', () => {
  const probes = [
    ['Please tell me where Usain Bolt was born', /Sherwood Content/],
    ['What country is Usain Bolt from?', /Jamaica/],
    ['Who exactly was Grace Hopper?', /computer scientist/],
    ['Where was Beyonce born?', /Houston/],
    ['When did Albert Einstein die?', /April 18, 1955/],
    ['What was the atomic number of gold?', /79/],
    ['How many electrons does oxygen have?', /8 electrons/],
    ['What is the boiling point of oxygen?', /90.2 K/],
    ['What is the chemical symbol for aluminium?', /Al/],
    ['Who was Confucius?', /philosopher.*BCE/],
    ['Which countries border Ghana?', /Ivory Coast.*Togo.*Burkina Faso/],
    ['Where is Dakar?', /Senegal/],
    ['What languages do they speak in Nigeria?', /English.*Yoruba/],
    ['Could you tell me the capital of Peru please?', /Lima/],
  ]
  for (const [q, expected] of probes) assert.match(answer(q), expected, q)
})
test('follow-ups keep the right row and missing or ambiguous facts do not become claims', () => {
  const person = ask('Who is Usain Bolt?')
  assert.match(ask('Where was he born?', person.topic).answer, /Jamaica/)
  assert.match(ask('How old is he?', person.topic, new Date(2026, 7, 20)).answer, /39 years old/)
  assert.match(ask('How old is he?', person.topic, new Date(2026, 7, 21)).answer, /40 years old/)
  assert.match(answer('How old was Grace Hopper when she died?'), /85 years old/)
  const city = ask('Where is Lagos?')
  assert.match(city.answer, /Which one.*Nigeria.*Portugal/s)
  assert.match(ask('2', city.topic).answer, /Faro, Portugal/)
  const name = ask('Who is Robert Taylor?')
  assert.match(name.answer, /Which one.*actor.*computer scientist/s)
  assert.match(ask('4', name.topic).answer, /computer scientist/)
  assert.equal(ask('4'), undefined)
  for (const q of [
    'When did Billie Eilish die?',
    'How old was Billie Eilish when she died?',
    'Who is the father of Taylor Swift?',
    'How old is her daughter?',
    'What is the population of France in 1900?',
    'What is the price of gold?',
    'Who is Random Grace Hopper?',
    'What is the capital of Madeupnowhere?',
    'What is my phone number?',
    'Which element has atomic number 119?',
    'What is the boiling point of Oganesson?',
    'Who was born first Taylor Swift or Taylor Swift?',
  ])
    assert.equal(ask(q), undefined, q)
})

test('two-record questions use the requested property in either order', () => {
  assert.match(
    answer('Who was born first, Albert Einstein or Isaac Newton?'),
    /^Isaac Newton.*1879.*1643/,
  )
  assert.match(answer('Who is older, Billie Eilish or Taylor Swift?'), /^Taylor Swift/)
  assert.match(answer('Which country is larger Chad or Nigeria?'), /^Chad.*km²/)
  assert.match(answer('Which country has a larger population Chad or Nigeria?'), /^Nigeria.*population/)
  assert.match(answer('Which country has a larger population Nigeria or Chad?'), /^Nigeria.*population/)
  assert.match(answer('Which element has more protons iron or gold?'), /^Gold.*26.*79/)
})
