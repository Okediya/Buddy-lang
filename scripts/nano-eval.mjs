// Frozen probes excluded from checkpoint selection. These assess narrow
// skills. A substring match alone cannot establish factual correctness.
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { compileNano, cleanTurn } from '../src/nano.js'
import { corpus } from './nano-data.mjs'
import { everyday } from './nano-everyday.mjs'
import { knownPrompts, promptKey, evaluateExtra } from './nano-probes.mjs'
import { trainingInput } from '../bin/train-network.js'

const questions = [
  ['Could you explain gravity to me?', /pull|mass|gravity/i],
  ['What exactly is photosynthesis?', /plants?.*(food|sugar|sunlight|light)/i],
  ['Please tell me what a loop is.', /repeat|over and over|multiple times/i],
  ['Can you describe a database?', /data|records|information/i],
  ['Help me understand a neural network.', /layer|connection|weights|pattern/i],
  ['How would you explain the moon?', /earth|sunlight|orbit/i],
  ['Please introduce yourself to me.', /nano|language model/i],
  ['What can a computer do?', /instructions|information|process/i],
  ['Could you explain a token?', /piece|word|text|unit/i],
  ['Which city is the capital of Japan?', /tokyo/i],
  ['What do you know about Elon Musk?', /tesla|spacex/i],
  ['What do you mean by machine learning?', /data|examples|patterns/i],
  ['I had a difficult day today.', /hard|happened|day|weighing/i],
  ['I want to get started with coding.', /counter|button|project|program/i],
  ['I just landed my first job!', /congrat|exciting|starting|feel about/i],
  ['Any chance you can tell me a joke?', /pencil|nap|attention|why did/i],
]
const cases = questions.map(([prompt, expected]) => ({
  group: 'wording',
  prompts: [prompt],
  expected: [expected],
}))
const animals = 'rabbit fox turtle cat dog owl mouse bear lion tiger panda duck'.split(' ')
const objects = 'kite bell flower coin map shell key book drum star ball crown'.split(' ')
const colors = 'red blue green yellow pink purple orange black white silver gold brown'.split(' ')
const names = 'Maya Leo Ada Noah Zoe Sam Ben Nora Kai Mia Alex Ella'.split(' ')
const match = (word) => new RegExp('\\b' + word + '\\b', 'i')
for (let i = 0; i < 12; i++) {
  const j = (i * 5 + 2) % 12
  const animal = animals[i],
    object = objects[j],
    color = colors[j],
    name = names[i]
  const article = animal === 'owl' ? 'an ' : 'a '
  cases.push({
    group: 'story',
    prompts: ['Tell me a story about ' + article + animal + ' and a ' + object + '.'],
    expected: [match(animal), match(object)],
  })
  cases.push({
    group: 'three turns',
    prompts: [
      'My name is ' + name + '.',
      'My favorite color is ' + color + '.',
      'What do you remember about me?',
    ],
    expected: [match(name), match(color)],
  })
}
const model = JSON.parse(readFileSync(process.argv[2], 'utf8'))
// Verify the packed data, including its tokenizer, before scoring novelty.
const data = process.argv.includes('--everyday') ? everyday() : corpus()
const { batch, epochs, rate, seed, bits } = model
const { meta } = trainingInput(model.source, { ...data, training: { batch, epochs, rate, seed, bits } })
if (meta.hash !== model.hash || JSON.stringify(meta.vocab) !== JSON.stringify(model.vocab))
  throw Error('Checkpoint does not match this corpus. Use --everyday for the second recipe.')
const { train } = data
const known = knownPrompts(data)
const replies = new Set(
  train.flatMap((r) => r.filter((_, i) => i % 2).map((s) => cleanTurn(s, false).toLowerCase())),
)
const run = compileNano(model)
const results = [],
  scores = {}
for (const { group, prompts, expected } of cases) {
  if (known.has(promptKey(prompts))) throw Error('Overlapping probe ' + prompts)
  const history = []
  let response
  for (const question of prompts) {
    response = run(question, { history })
    history.push([question, response.text])
    if (!response.text) break
  }
  const ok =
    history.length === prompts.length &&
    response.complete &&
    expected.every((r) => r.test(response.text))
  const novel = !!response.text && !replies.has(cleanTurn(response.text, false).toLowerCase())
  const counts = (scores[group] ??= { hits: 0, total: 0, newHits: 0 })
  counts.hits += +ok
  counts.total++
  counts.newHits += +(ok && novel)
  results.push({ group, history, ok, novel, complete: response.complete })
}
// Exploratory checks added after evaluation. Keep them visible and unscored.
const exploratory = [
  ['My name is Zuri.', 'My favorite color is teal.', 'What do you remember about me?'],
  ['Can we talk?', 'I had a bad day.', 'My boss cancelled my project.'],
  ['I have a dog called Rocket.', 'What is my dog called?'],
  ['Explain why leaves change color in autumn.'],
  ['Who is Elon Musk?', 'Really?'],
].map((prompts) => {
  const history = []
  for (const q of prompts) {
    const response = run(q, { history })
    history.push([q, response.text])
    if (!response.text) break
  }
  return history
})
const extra = process.argv.includes('--extended') ? evaluateExtra(run, known) : undefined
const digest = createHash('sha256').update(model.weights).digest('hex')
console.log(
  JSON.stringify(
    { digest, epoch: model.epoch, bits: model.bits, scores, results, exploratory, extra },
    null,
    2,
  ),
)
