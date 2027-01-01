import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { chatPlan, compileChat } from 'buddy-lang/chat'
import { answerReader, fillAnswer } from '../model-a/answers.js'

const model = JSON.parse(readFileSync('model-a/answers.json', 'utf8'))
const training = readFileSync('examples/chat/answers.buddy', 'utf8')
const run = answerReader(model)

test('answer model includes reproducible source and decodes new question wordings', () => {
  const predict = compileChat(model)
  const plan = chatPlan(training)
  assert.equal(model.sourceHash, createHash('sha256').update(training).digest('hex'))
  assert.equal(plan.rows.length, model.examples)
  assert.equal(model.bits, 6)
  const seen = new Set(plan.nodes.slice(1).map((row) => row.label))
  for (const [prompt, expected] of [
    ['when exactly was she born facts intro birth death place', '@name was born @birth in @place.'],
    ['what year did she die facts intro birth death', '@name died @death.'],
    [
      'how old is subject now facts intro birth death lifespan',
      '@name was @lifespan old at death. Born @birth, @name died @death.',
    ],
    ['when was it established please facts intro founding base', '@name was founded @founding.'],
  ]) {
    assert(!seen.has(prompt))
    const output = predict(prompt)
    assert(output.complete)
    assert.equal(output.text, expected)
  }
})

test('unfamiliar facts, birthdays, dates of death and elapsed years', () => {
  const bio = 'Rina Okoro (born August 9, 1990) is a Nigerian architect.'
  const read = (q, day) => run(q, 'Rina Okoro', bio, new Date(2025, 7, day))
  assert.match(read('How old is Rina Okoro?', 8), /34 years old/)
  assert.match(read('How old is she?', 9), /35 years old/)
  assert.match(read('Who is Rina Okoro?', 10), /architect.*born on August 9, 1990/)
  assert.match(
    run(
      'Where is it based?',
      'Moon Bakery',
      'Moon Bakery is a food company based in New Delhi. It was founded in 1992.',
    ),
    /based in New Delhi/,
  )
  assert.match(
    run('When was it established?', 'Moon Bakery', 'Moon Bakery was established in 1992.'),
    /founded in 1992/,
  )
  assert.match(
    run('Talia was born on 19 May 1988 in Lagos. Where was she born?'),
    /born in Lagos on 19 May 1988/,
  )
  assert.match(run('How many years between 2024 and 2023?'), /1 year apart/)
  assert.match(run('How long from 1909 to 2019?'), /110 years apart/)
})

test('no invented dates, relationships, ages or unverified generated text', () => {
  const bio = 'Rina Okoro (born August 9, 1990) is a Nigerian architect.'
  for (const q of [
    'How old is her son?',
    'How old is Bram?',
    'When did she die?',
    'Where was she born?',
    'How old was she in 2012?',
    'When was her daughter born?',
  ])
    assert.equal(run(q, 'Rina Okoro', bio), '', q)
  assert.equal(run('How old is he?', 'Finn', 'Finn was born in 1972.'), '')
  assert.equal(run('How old is he?', 'Finn', 'Finn was born on February 30, 1972.'), '')
  assert.equal(run('How old is he?', 'Finn', 'Finn was born on June 15, 1892.'), '')
  assert.equal(run('How old is he?', 'Finn', 'Leo was born on April 4, 2000.'), '')
  assert.equal(run('How old is he?', 'Finn', 'Finn (19 April 1900 – 2 May 1890) was a baker.'), '')
  const facts = { name: 'Finn', birth: 'in 2001' }
  for (const pattern of [
    '@name died @birth.',
    '@name was born @birth in @place.',
    '@name was born @birth. Extra claim.',
    '@name was born @birth. @name was born @birth.',
    '@name was born @birth. @name died @death.',
  ])
    assert.equal(fillAnswer(pattern, facts, 'birth'), '')
})
