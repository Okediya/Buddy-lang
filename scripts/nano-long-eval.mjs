import { readFileSync } from 'node:fs'
import { compileNano } from '../src/nano.js'

const suites = [
  {
    name: 'personal facts and corrections',
    turns: [
      ['Hello.', /hi|hello|hey/i],
      ['My name is Chiamaka.', /Chiamaka/i],
      ['My favorite color is teal.', /teal/i],
      ['I have a dog named Simba.', /Simba/i],
      ['What is my name?', /Chiamaka/i],
      ['What is my favorite color?', /teal/i],
      ['What is my dog called?', /Simba/i],
      ['Actually my name is Aderonke.', /Aderonke/i],
      ['What is my name now?', /Aderonke/i],
    ],
  },
  {
    name: 'follow-ups and topic switch',
    turns: [
      ['What is gravity?', /gravity.*(pull|mass|force)|pull.*mass/i],
      ['Can you explain it more simply?', /gravity|mass|pull|force|fall/i],
      ['Give a real-life example.', /fall|appl|ball|earth|ground/i],
      ['Why do apples fall?', /gravity|pull|earth/i],
      ['Now tell me what photosynthesis is.', /plant.*(food|sugar|sunlight)|sunlight.*(plant|sugar)/i],
      ['Can you give an example?', /plant|leaf|sunlight|sugar/i],
      ['What topic were we talking about before photosynthesis?', /gravity/i],
      ['How do gravity and photosynthesis differ?', /gravity.*photosynthesis|photosynthesis.*gravity/i],
    ],
  },
  {
    name: 'geography, creative request and first-turn recall',
    turns: [
      ['What is the capital of Nigeria?', /Abuja/i],
      ['What about France?', /Paris/i],
      [
        'Tell me a story about a cat.',
        /cat.*(?:found|went|walked|ran|followed|lived|sat|saw|played|jumped|slept)/i,
      ],
      ['What did the cat do?', /cat|\bit\b/i],
      ['Give the story a different ending.', /cat|story|found|home/i],
      ['Say just the word apple.', /^apple[.!]?$/i],
      ['What was my first question?', /capital.*Nigeria|Nigeria.*capital/i],
    ],
  },
]
const result = {}
for (const path of process.argv.slice(2)) {
  const model = JSON.parse(readFileSync(path))
  const run = compileNano(model)
  let hits = 0,
    total = 0
  const dialogues = []
  for (const suite of suites) {
    const history = [],
      rows = []
    for (const [prompt, rule] of suite.turns) {
      const start = performance.now()
      const reply = run(prompt, { history, maxTokens: 64 })
      const ok = reply.complete && rule.test(reply.text)
      history.push([prompt, reply.text])
      rows.push({ prompt, ...reply, ok, ms: Math.round(performance.now() - start) })
      hits += +ok
      total++
    }
    dialogues.push({ name: suite.name, rows })
  }
  result[path] = { hits, total, engine: run.engine, parameters: model.parameters, dialogues }
}
console.log(JSON.stringify(result, null, 2))
