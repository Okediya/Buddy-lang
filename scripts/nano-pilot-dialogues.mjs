import { writeFileSync, readFileSync } from 'node:fs'
import { everyday } from './nano-everyday.mjs'
import { repairData } from './nano-repair-data.mjs'
import { cleanTurn, networkDataset } from '../src/nano.js'
const knownNames = [
  'Ayo',
  'Dami',
  'Adaora',
  'Nnamdi',
  'Simi',
  'Zainab',
  'Kelechi',
  'Sade',
  'Imani',
  'Yusuf',
  'Ravi',
  'Mina',
  'Rosa',
  'Lena',
  'Kofi',
  'Aisha',
  'Noor',
  'Tosin',
  'Elena',
  'Theo',
  'Nia',
  'Maya',
  'Alex',
  'Remi',
  'Omar',
  'Luca',
  'Emeka',
  'Musa',
  'Nneka',
  'Ife',
  'Amina',
  'Bola',
  'Tunde',
  'Lola',
  'Aya',
  'Kenji',
  'Chidi',
  'Tara',
  'Sara',
  'Ola',
]
const colors = [
  'blue',
  'orange',
  'green',
  'red',
  'yellow',
  'navy',
  'silver',
  'gold',
  'pink',
  'purple',
  'white',
  'brown',
]
const pets = [
  'Pepper',
  'Biscuit',
  'Cloud',
  'Moon',
  'Poppy',
  'Rex',
  'Dash',
  'Snow',
  'Cocoa',
  'Scout',
  'Luna',
  'Bear',
]
const cities = [
  'Accra',
  'Nairobi',
  'Dakar',
  'Kano',
  'London',
  'Paris',
  'Lusaka',
  'Tokyo',
  'Lima',
  'Toronto',
  'Abuja',
  'Enugu',
]
const topics = [
  ['gravity', 'Gravity attracts masses toward each other. A falling object accelerates toward Earth.'],
  [
    'light',
    'Light carries energy and travels through a vacuum. We see objects when light reaches our eyes.',
  ],
  ['plants', 'Plants make sugars using light, water and carbon dioxide.'],
  ['ice', 'Ice floats because its structure is less dense than liquid water.'],
  ['rain', 'Water vapor condenses into droplets and falls when they grow heavy.'],
  ['loops', 'A loop repeats a block of instructions until its stopping condition is met.'],
  ['maps', 'A map represents places and can show distances, directions and landmarks.'],
  ['music', 'Music uses rhythm, pitch and sound to create patterns.'],
  ['books', 'Books can preserve information or tell stories that readers can explore.'],
  ['ocean', 'The ocean covers much of Earth and helps moderate its climate.'],
  ['recycling', 'Recycling converts used materials into new products, reducing some waste.'],
  ['breathing', 'Breathing moves air into and out of the lungs so the body can exchange gases.'],
]
const train = []
const valid = []
function conversation(name, c, p, city, topic, n, kind) {
  const [subject, explanation] = topic
  const rows = []
  const openings = [
    'Hi, I am ' + name + '.',
    'You can call me ' + name + '.',
    'My name is ' + name + '.',
  ]
  rows.push(openings[n % 3], 'Hello ' + name + '! Nice to meet you.')
  rows.push(
    [
      'My favorite color is ' + c + '.',
      'I really like the color ' + c + '.',
      'The color I prefer is ' + c + '.',
    ][n % 3],
    'Thanks, I will remember that you like ' + c + '.',
  )
  rows.push(
    [
      'My dog is called ' + p + '.',
      'I have a pet dog by the name ' + p + '.',
      'My dog goes by ' + p + '.',
    ][n % 3],
    'Got it. Your dog is called ' + p + '.',
  )
  rows.push('I live in ' + city + '.', 'You live in ' + city + '.')
  rows.push(
    [
      'Let us discuss ' + subject + '. What can you tell me?',
      'Changing topics, explain ' + subject + ' to me.',
      'Now tell me something about ' + subject + '.',
    ][n % 3],
    explanation,
  )
  rows.push(
    [
      'What was the color I mentioned earlier?',
      'Which color do I like?',
      'Can you remember my preferred color?',
    ][n % 3],
    'You said you like ' + c + '.',
  )
  rows.push('What name did I give my dog?', 'Your dog is named ' + p + '.')
  rows.push('Where did I say I live?', 'You said you live in ' + city + '.')
  const newColor = colors[(colors.indexOf(c) + 5) % colors.length] ?? 'orange'
  rows.push(
    'Actually I changed my mind. My favorite color is ' + newColor + '.',
    'Okay, your new favorite color is ' + newColor + '.',
  )
  rows.push(
    'Tell me my name, dog’s name and the color I prefer now.',
    'Your name is ' + name + ', your dog is named ' + p + ', and you now prefer ' + newColor + '.',
  )
  rows.push(
    'Which subject did we discuss apart from my personal details?',
    'We discussed ' + subject + '.',
  )
  if (kind === 1) {
    rows.splice(
      8,
      0,
      'I went for a walk after breakfast. It was windy, but the road was quiet. I brought an umbrella in case the weather changed.',
      'That sounds like a peaceful morning. The umbrella was a useful precaution.',
    )
    rows.splice(
      12,
      0,
      'I also read a short story about a person who lost a key and eventually found it inside a jacket pocket.',
      'The key was not lost after all; it was in the jacket pocket.',
    )
    rows.push('What did I bring on my walk?', 'You brought an umbrella.')
    rows.push(
      'Where was the key found in the story I mentioned?',
      'The key was found inside a jacket pocket.',
    )
  }
  return rows
}
for (let i = 0; i < 240; i++) {
  const n = knownNames[i % knownNames.length],
    c = colors[(i * 5 + Math.floor(i / 40)) % colors.length],
    p = pets[(i * 7 + Math.floor(i / 12)) % pets.length],
    city = cities[(i * 11 + Math.floor(i / 7)) % cities.length],
    topic = topics[(i * 5 + Math.floor(i / 17)) % topics.length]
  train.push(conversation(n, c, p, city, topic, i, i % 3 === 0 ? 1 : 0))
}
// Explicit unseen names, topics and reworded answers.
const validRows = [
  [
    'Please call me Elodie.',
    'Of course, Elodie.',
    'My favorite colour is emerald.',
    'I will keep emerald in mind.',
    'My dog is called Bramble.',
    'Bramble is your dog.',
    'Let us talk about rainfall.',
    'Cloud droplets can become heavy and fall as rain.',
    'What name should you use for me?',
    'You asked me to use Elodie.',
    'Which colour did I tell you?',
    'You mentioned emerald.',
    'What is my pet’s name?',
    'Your dog is Bramble.',
  ],
  [
    'I live in Ibadan.',
    'Thanks for telling me that.',
    'My name is Ikenna.',
    'It is good to meet you, Ikenna.',
    'Tell me something about trees.',
    'Trees absorb water through roots and use sunlight to grow.',
    'Now what town am I from?',
    'You said you live in Ibadan.',
    'Which name do you remember?',
    'You told me Ikenna.',
    'What were we just talking about?',
    'Trees and how they grow.',
  ],
  [
    'My name is Marta.',
    'Hello, Marta.',
    'I prefer coral.',
    'I noted coral as your preference.',
    'Actually call me Lior from now on.',
    'I will address you as Lior.',
    'What name did I originally mention?',
    'Originally you said Marta.',
    'What should you call me now?',
    'I should call you Lior.',
  ],
]
valid.push(...validRows)
const repair = repairData()
train.push(...repair.train)
valid.push(...repair.valid)
const seen = new Set(
  train.map((r) => JSON.stringify(r.filter((_, i) => !(i % 2)).map((s) => cleanTurn(s, true)))),
)
const base = everyday().train
// Preserve familiar model abilities with response-diverse replay.
const selected = new Set()
for (let i = 0; i < base.length; i++) {
  const row = base[(i * 173) % base.length]
  const response = cleanTurn(row[1], false).toLowerCase()
  const key = JSON.stringify(row.filter((_, j) => !(j % 2)).map((q) => cleanTurn(q, true)))
  if (selected.has(response) || seen.has(key)) continue
  selected.add(response)
  seen.add(key)
  train.push(row)
  if (selected.size === 600) break
}
const model = JSON.parse(readFileSync('nano-2048-init.json'))
const data = { train, valid, training: { batch: 1024, epochs: 1, rate: 0.00013, seed: 287, bits: 6 } }
const encoding = networkDataset(model.source, data, { fixedVocabulary: model.vocab })
console.log(
  'conversations',
  train.length,
  valid.length,
  'positions',
  encoding.train.reduce((n, r) => n + r.length - 1, 0),
  'longest',
  Math.max(...encoding.train.map((r) => r.length - 1)),
)
writeFileSync('pilot-instruct.json', JSON.stringify(data))
