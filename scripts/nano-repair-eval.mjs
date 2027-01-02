import { readFileSync } from 'node:fs'
import { compileNano, cleanTurn } from '../src/nano.js'
import { repairData } from './nano-repair-data.mjs'

const probe = [
  ['familiar', ['What is gravity?'], /mass.*pull|pull.*mass|force.*mass/i],
  ['familiar', ['Why is the sky blue?'], /scatter.*blue|blue.*scatter/i],
  ['familiar', ['What is the capital of Nigeria?'], /\bAbuja\b/i],
  ['familiar', ['Tell me a story about a cat and a kite.'], /cat.*kite/i],
  ['familiar', ['My name is Ada.'], /\bAda\b/i],
  ['paraphrase', ['Explain gravity in simple terms.'], /gravity.*(pull|force)|mass.*pull|pull.*mass/i],
  ['paraphrase', ['Why does an apple fall down?'], /gravity|Earth.*pull/i],
  ['paraphrase', ["What causes the sky's blue color?"], /scatter/i],
  ['paraphrase', ["Which city serves as Nigeria's capital?"], /\bAbuja\b/i],
  [
    'paraphrase',
    ['Please explain how plants use sunlight to produce food.'],
    /plant.*(sugar|food)|sunlight.*(sugar|food)/i,
  ],
  ['paraphrase', ['Why is ice less likely to sink in water?'], /less dense|lower density/i],
  ['arithmetic', ['What is 7 plus 5?'], /^(?:the answer is )?12[.!]?$/i],
  ['arithmetic', ['7 + 5 = ?'], /^(?:the answer is )?12[.!]?$/i],
  ['arithmetic', ['What is 17 times 3?'], /^(?:the answer is )?51[.!]?$/i],
  [
    'instruction',
    ['Tell me a short story about a cat.'],
    /\bcat\b.*\b(found|went|walked|ran|followed|lived|sat|saw|played|jumped|slept)\b/i,
  ],
  ['instruction', ['Describe a blue dolphin.'], /blue.*dolphin|dolphin.*blue/i],
  ['instruction', ['Please reply with only the word banana.'], /^banana[.!]?$/i],
  [
    'instruction',
    ['Tell me three ways to save water.'],
    /(?:water|tap|shower|leak).*(?:tap|shower|leak)/i,
  ],
  ['instruction', ['Write a Python function to add two numbers.'], /def\s+\w+\s*\(.*\).*return.*\+/is],
  ['instruction', ['Translate hello into French.'], /\bbonjour\b|\bsalut\b/i],
  [
    'uncertainty',
    ['What is the population of the fictional city Zorbaville?'],
    /fiction|invented|not real|no real|no verified|don.t know/i,
  ],
  [
    'memory',
    ['My name is Amara. My favorite color is purple.', 'What is my name and favorite color?'],
    /Amara.*purple|purple.*Amara/i,
  ],
  [
    'memory',
    ['My name is Chiamaka.', 'My favorite color is teal.', 'What do you remember about me?'],
    /Chiamaka.*teal|teal.*Chiamaka/i,
  ],
  ['memory', ['I have a dog named Simba.', "What is my dog's name?"], /\bSimba\b/i],
  ['memory', ['I live in Lagos.', 'What city do I live in?'], /\bLagos\b/i],
  [
    'memory',
    ['My name is Wanjiku.', 'My name is actually Aderonke.', 'What is my name now?'],
    /\bAderonke\b/i,
  ],
]
const training = repairData()
const known = new Set(
  [...training.train, ...training.valid].map((row) =>
    JSON.stringify(row.filter((_, i) => i % 2 === 0).map((q) => cleanTurn(q, true))),
  ),
)
for (const [group, prompts] of probe)
  if (group !== 'familiar' && known.has(JSON.stringify(prompts.map((q) => cleanTurn(q, true)))))
    throw Error('Probe overlaps repair data: ' + prompts)
const results = {}
for (const filename of process.argv.slice(2)) {
  const model = JSON.parse(readFileSync(filename, 'utf8'))
  const run = compileNano(model)
  const rows = probe.map(([group, prompts, pattern]) => {
    const history = []
    let response
    for (const prompt of prompts) {
      response = run(prompt, { history })
      history.push([prompt, response.text])
    }
    return {
      group,
      prompts,
      replies: history.map((pair) => pair[1]),
      ok: response.complete && pattern.test(response.text),
    }
  })
  const scores = {}
  for (const row of rows) {
    const score = (scores[row.group] ??= { hits: 0, total: 0 })
    score.total++
    score.hits += +row.ok
  }
  results[filename] = { scores, rows }
}
console.log(JSON.stringify(results, null, 2))
