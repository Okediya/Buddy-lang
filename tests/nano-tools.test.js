import test from 'node:test'
import assert from 'node:assert/strict'
import { nanoLocalReply } from '../src/nano-tools.js'

test('calculator is exact, local and only used for arithmetic', () => {
  for (const [q, a] of [
    ['What is 7 plus 5?', '12'],
    ['7 + 5 = ?', '12'],
    ['What is 17 times 3?', '51'],
    ['8 / 0', 'Division by zero is undefined.'],
  ]) {
    const r = nanoLocalReply(q)
    assert.equal(r.text, a)
    assert.equal(r.source, 'Local calculator')
  }
  assert.equal(nanoLocalReply('What is gravity?'), null)
  assert.equal(nanoLocalReply('1 + process.exit()'), null)
})

test('chat memory copies user facts and ignores hallucinated assistant replies', () => {
  const history = [
    ['My name is Chiamaka.', 'Your name is Kai.'],
    ['My favorite color is teal.', 'You like blue.'],
    ['I have a dog named Simba.', 'Your dog is named Star.'],
    ['I live in Lagos.', 'You live in Paris.'],
  ]
  assert.match(
    nanoLocalReply('What do you remember about me?', { history }).text,
    /Chiamaka.*teal.*Simba.*Lagos/,
  )
  assert.equal(nanoLocalReply("What is my dog's name?", { history }).text, 'Your dog is named Simba.')
  assert.equal(nanoLocalReply('What city do I live in?', { history }).text, 'You live in Lagos.')
  assert.equal(
    nanoLocalReply('What is my name now?', {
      history: [...history, ['My name is actually Wanjiku.', 'Okay']],
    }).text,
    'Your name is Wanjiku.',
  )
  assert.match(nanoLocalReply('What is my name?', { history: [] }).text, /do not know/)
  assert.match(
    nanoLocalReply('My name is Amara and my favorite color is purple.').text,
    /meet you, Amara!.*purple/,
  )
  assert.equal(nanoLocalReply('My dog is sick.'), null)
  assert.equal(nanoLocalReply('Explain a program that asks what is my name'), null)
})
