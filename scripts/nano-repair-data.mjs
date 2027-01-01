import { everyday } from './nano-everyday.mjs'
import { cleanTurn } from '../src/dialogues.js'

const facts = [
  [
    [
      'Describe gravity in everyday words',
      'What makes objects drop toward Earth?',
      'How does gravity pull us down?',
      'Can you explain why objects fall?',
    ],
    'Gravity is an attractive force between masses. Near Earth, it pulls objects toward the ground.',
  ],
  [
    [
      'Why do we see blue in the sky?',
      'Explain the blue color of the daytime sky',
      'Why does the atmosphere appear blue?',
    ],
    'Air molecules scatter shorter blue wavelengths of sunlight more than most longer wavelengths.',
  ],
  [
    [
      'What do green plants do with sunlight?',
      'Describe how plants make their own food',
      'How does photosynthesis work?',
    ],
    'Plants use sunlight, water and carbon dioxide to make sugars, releasing oxygen.',
  ],
  [
    [
      'Explain why an ice cube stays on top of water',
      'Why does frozen water float?',
      'How can ice float?',
    ],
    'Ice is less dense than liquid water, so it floats.',
  ],
  [
    [
      'Which city is Nigeria governed from?',
      'Name the capital city of Nigeria',
      'Where is the national capital of Nigeria?',
    ],
    'Abuja.',
  ],
  [['Name the capital city in France', 'Where is the national capital of France?'], 'Paris.'],
  [
    ['Explain what a programming loop does', 'What does repeating an instruction in code mean?'],
    'A loop repeats a block of instructions until a condition is met or a fixed number of repetitions finishes.',
  ],
  [
    [
      'How do I make a Python function that returns a sum?',
      'Show a function in Python that adds two inputs',
    ],
    'def add(a, b):\n    return a + b',
  ],
  [
    [
      'Give me ideas to reduce my water usage',
      'How can I use less water at home?',
      'List simple ways to conserve water',
    ],
    'Fix leaking taps, take shorter showers, and turn off the tap while brushing your teeth.',
  ],
  [
    [
      'How do you say good morning in French?',
      'French for good morning',
      'How do people say hi in French?',
    ],
    'Bonjour.',
  ],
  [['How do I say thank you in French?', 'Translate thanks to French'], 'Merci.'],
  [
    ['What are your limits?', 'Can you answer every possible question?', 'Do you know everything?'],
    'No. I am a small experimental model and can misunderstand questions or get facts wrong.',
  ],
  [
    [
      'What is the exact price of a stock tomorrow?',
      'Can you tell me the current news offline?',
      'Who will win next year’s tournament?',
    ],
    'I cannot know that from my training alone. I would need reliable, current information.',
  ],
  [
    [
      'How many people live in the imaginary town of Veldoria?',
      'What is the population of the invented city Novaville?',
      'How old is the imaginary planet Xandor?',
    ],
    'That is a fictional place, so it has no verified real-world population or history.',
  ],
  [
    [
      'What is the best way to describe a word I invented?',
      'What does glimmerwump mean?',
      'Define the made-up word tafflestone',
    ],
    'I do not know that word. Can you tell me what you mean by it?',
  ],
  [
    [
      'Invent a little story with a kitten',
      'Make up a tale about a cat and its adventure',
      'Tell a story about a small cat',
    ],
    'A curious cat followed a butterfly into a garden and found its way home before sunset.',
  ],
  [
    ['Describe a colorful sea animal', 'Give me a sentence about a dolphin'],
    'A dolphin leapt through the cool waves as sunlight shone on its back.',
  ],
]
const firstKey = (row) => cleanTurn(row[0], true)
const key = (row) => JSON.stringify(row.filter((_, i) => !(i % 2)).map((q) => cleanTurn(q, true)))
const normalized = (s) => cleanTurn(s, false).toLowerCase()
const unique = (rows) => [...new Map(rows.map((row) => [key(row), row])).values()]
const stable = (s) => {
  let h = 2166136261
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return h >>> 0
}

export function repairData() {
  const train = [],
    valid = []
  for (const [questions, answer] of facts) for (const q of questions) train.push([q, answer])
  const names = [
    'Ifeoma',
    'Kelechi',
    'Aisha',
    'Zainab',
    'Tolani',
    'Olamide',
    'Yusuf',
    'Nneka',
    'Sade',
    'Uche',
    'Priya',
    'Meera',
    'Lucia',
    'Hugo',
    'Sofia',
    'Malik',
    'Jamal',
    'Nadia',
    'Jiro',
    'Ravi',
    'Zola',
    'Thabo',
    'Kofi',
    'Kwame',
    'Minh',
    'Leila',
    'Fatima',
    'Hana',
    'Diego',
    'Hassan',
    'Bola',
    'Tari',
    'Femi',
    'Amina',
    'Tunde',
    'Ibrahim',
  ]
  const colors = [
    'teal',
    'navy',
    'orange',
    'pink',
    'violet',
    'red',
    'gold',
    'white',
    'green',
    'yellow',
    'blue',
    'brown',
  ]
  for (const [i, name] of names.entries()) {
    const color = colors[i % colors.length]
    train.push(['Hi, my name is ' + name + '.', 'Nice to meet you, ' + name + '!'])
    train.push([
      'Please call me ' + name + '.',
      'Okay, I will call you ' + name + '.',
      'What is my name?',
      'Your name is ' + name + '.',
    ])
    train.push([
      'My name is ' + name + ' and I like ' + color + '.',
      'Hello ' + name + '! I will remember that you like ' + color + '.',
      'What do you remember about me?',
      'Your name is ' + name + ' and you like ' + color + '.',
    ])
    train.push([
      'I have a dog named ' + name + '.',
      'Your dog is named ' + name + '.',
      'What did I name my dog?',
      'Your dog is named ' + name + '.',
    ])
  }
  for (const [i, name] of names.slice(0, 18).entries()) {
    const other = names[i + 18]
    train.push([
      'My cat is called ' + name + '.',
      'Got it. Your cat is called ' + name + '.',
      'Actually her name is ' + other + '.',
      'Thanks for correcting me. Your cat is called ' + other + '.',
      'What is her name now?',
      'Her name is ' + other + '.',
    ])
  }
  for (let i = 2; i < 13; i++) {
    const j = i + 3
    train.push(['Calculate ' + i + ' plus ' + j + '.', String(i + j)])
    train.push(['How much is ' + i + ' times ' + j + '?', String(i * j)])
    train.push(['Subtract ' + i + ' from ' + (j + 8) + '.', String(j + 8 - i)])
  }
  for (const word of [
    'apple',
    'moon',
    'river',
    'cloud',
    'orange',
    'pencil',
    'flower',
    'green',
    'train',
    'sun',
    'kiwi',
    'snow',
  ]) {
    train.push(['Please answer using only the word ' + word + '.', word])
    train.push(['Repeat exactly: ' + word, word])
  }
  // A new validation target, not another wording of an identical training answer.
  valid.push(
    [
      'Why do things weigh less on the Moon?',
      'The Moon has weaker surface gravity than Earth, so it exerts less force on the same mass.',
    ],
    [
      'How does rain form?',
      'Water vapor cools, condenses into droplets and eventually falls when the droplets become heavy enough.',
    ],
    [
      'How can I avoid wasting tap water?',
      'Turn off running taps when not needed and repair leaks promptly.',
    ],
    [
      'Please call me Musa.',
      'Of course, Musa.',
      'Which name did I ask you to use?',
      'You asked me to call you Musa.',
    ],
    [
      'My bird is called Lilo.',
      'I will remember your bird is named Lilo.',
      'What is the bird called?',
      'Lilo is your bird’s name.',
    ],
    [
      'When will it rain in my city tomorrow?',
      'I cannot forecast tomorrow’s weather without recent local weather data.',
    ],
    [
      'What is the population of the invented kingdom of Viorna?',
      'An invented kingdom has no actual population unless its creator specifies one.',
    ],
    [
      'What does the word plinkadoodle mean?',
      'I am not familiar with that term. Please explain what you mean.',
    ],
    ['Say just peach', 'peach'],
    ['What is 3 multiplied by 9?', '27.'],
    [
      'Describe an elephant in a short sentence.',
      'An elephant uses its trunk to drink and pick up food.',
    ],
    [
      'Explain in plain language what a computer program is.',
      'A computer program is a sequence of instructions that tells a computer how to perform a task.',
    ],
  )
  // Replay diverse existing responses, rather than thousands of near-identical variants.
  const original = everyday().train
  const blocked = new Set([...train, ...valid].map(firstKey))
  const candidates = original.filter((row) => !blocked.has(firstKey(row)))
  candidates.sort((a, b) => stable(key(a)) - stable(key(b)))
  const replies = new Set()
  const replay = []
  for (const row of candidates) {
    const a = normalized(row[1])
    if (replies.has(a)) continue
    replies.add(a)
    replay.push(row)
    if (replay.length === 240) break
  }
  const merged = unique([...train, ...replay])
  const trainedAnswers = new Set(merged.flatMap((row) => row.filter((_, i) => i % 2).map(normalized)))
  if (valid.some((row) => row.some((answer, i) => i % 2 && trainedAnswers.has(normalized(answer)))))
    throw Error('Validation answers overlap training')
  return { train: merged, valid, training: { batch: 384, epochs: 3, rate: 0.00012, seed: 251, bits: 6 } }
}
