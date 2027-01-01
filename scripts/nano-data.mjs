// Assemble a small reproducible corpus from Buddy programs and original,
// synthetic conversations. No network, private chats, or teacher model.
import { readFileSync } from 'node:fs'
import { chatPlan } from '../src/chat/plan.js'
export function pairs(name) {
  const file = new URL('../examples/' + name + '.buddy', import.meta.url)
  let question, answer
  return chatPlan(readFileSync(file, 'utf8'))
    .nodes.slice(1)
    .map((n) => {
      if (n.kind === 'pair') {
        answer = n.reply
        question = n.label
      }
      return [n.label, answer, question]
    })
}
export function corpus() {
  const train = [],
    valid = [],
    seen = new Set()
  const add = (...turns) => {
    const key = JSON.stringify(turns.filter((_, i) => !(i % 2)).map((q) => q.toLowerCase()))
    if (!seen.has(key)) {
      train.push(turns)
      seen.add(key)
    }
  }
  const standard = new Map()
  const teach = (q, a) => {
    if (!standard.has(q)) {
      standard.set(q, a)
      add(q, a)
    }
  }
  for (const [q, a] of pairs('nano/conversations')) teach(q, a)
  const lessons = new Map(pairs('chat/lessons'))
  for (const [key, a] of lessons) if (/^(what |why |how |i )/.test(key)) teach(key, a)
  const explanations = [
    'what is ',
    'explain ',
    'tell me about ',
    'help me understand ',
    'can you explain ',
  ]
  const give = [
    'give me an example',
    'can you give me an example',
    'show me an example',
    'what is an example',
    'how would i use that',
  ]
  const more = ['tell me more', 'go on', 'can you go deeper', 'why is that', 'how does that work']
  for (const [label, definition] of lessons) {
    if (!label.startsWith('simplify ')) continue
    const name = label.slice(9),
      example = lessons.get('example ' + name),
      detail = lessons.get('deeper ' + name)
    const alt = lessons.get('alternate ' + name)
    for (const [i, prefix] of explanations.entries()) {
      const q = prefix + name
      teach(q, definition)
      if (i < 3 && example) add(q, definition, give[i], example)
      if (i >= 2 && detail) add(q, definition, more[i - 2], detail)
    }
    if (example) {
      teach('give me an example of ' + name, example)
      if (alt) add('show me an example of ' + name, example, 'another one', alt)
    }
    if (detail) teach('how does ' + name + ' work', detail)
    valid.push(['could you tell me a little about ' + name, definition])
  }
  for (const [q, a, base] of pairs('chat/knowledge')) {
    if (/^(more |can you browse|is this private)/.test(base)) continue
    teach(q, a)
    if (q !== base) continue
    const person = q.match(/^who is (.+)$/)?.[1]
    if (person) {
      teach('tell me about ' + person, a)
      const next = pairsMore(person)
      if (next) for (const follow of ['really', 'tell me more', 'are you sure']) add(q, a, follow, next)
    }
  }
  function pairsMore(person) {
    return pairs('chat/knowledge').find(([q]) => q === 'more ' + person)?.[1]
  }
  const perBase = new Map()
  for (const [q, a, base] of pairs('chat/model-a')) {
    if (
      /^(hi$|who are you|what can you do|how do you work|what are your limits|what is your name|how can i train|can you run offline|do you remember|is this private|can you browse|what's the weather|what shapes|how do i use voice|how do i talk|who is this|what are your abilities|i feel depressed|tell me a story|tell me a joke|what is gravity)/.test(
        base,
      )
    )
      continue
    if (
      /^(sphere|box|cylinder|tree) |#\w{6}|^\w+ at [-\d]/.test(a) ||
      /\b(?:web on|globe|attachment|wikipedia|temperature today)\b/i.test(a)
    )
      continue
    let n = perBase.get(base) ?? 0
    if (n >= 4) continue
    perBase.set(base, n + 1)
    teach(q, standard.get(base) ?? a)
  }
  for (const [q, a] of [...standard]) {
    const name = q.match(/^what is (.+)$/)?.[1]
    if (name && !name.includes('your') && !name.startsWith('the capital')) {
      teach('explain ' + name, a)
      teach('tell me about ' + name, a)
    }
  }
  const social = {
    chat: ['i had a rough day', 'That sounds hard. What happened?'],
    overwhelmed: ['work is the problem', lessons.get('work')],
    work: ['i just need to vent', lessons.get('listen')],
    jobwin: ['excited but nervous', lessons.get('mixed')],
    coding: ['yes please', lessons.get('startPlan')],
    good: ['i got the job', lessons.get('jobwin')],
  }
  const counts = new Map()
  for (const [q, id] of pairs('chat/dialogue')) {
    if (!/^(chat|lonely|overwhelmed|coding|good|jobwin|listen|change|thanks|decline|ack)$/.test(id))
      continue
    if (!lessons.has(id)) continue
    const n = counts.get(id) ?? 0
    if (n >= 12) continue
    counts.set(id, n + 1)
    teach(q, lessons.get(id))
    if (social[id] && n < 5) add(q, standard.get(q), ...social[id])
  }
  for (const q of ['hello', 'hi', 'hello there', 'hey nano', 'hey', 'hi buddy']) {
    for (const follow of [
      'how are you',
      'who are you',
      'can we talk',
      'what can you do',
      'tell me a joke',
      'i had a bad day',
      'i am stressed',
      'i got a new job',
    ]) {
      if (standard.get(follow)) add(q, standard.get(q), follow, standard.get(follow))
    }
  }
  for (const q of [
    'i had a rough day',
    'i had a bad day',
    'i feel lonely',
    'i am stressed',
    'can we talk',
    'i had a hard day at work',
  ]) {
    for (const [follow, a] of [
      ['work', lessons.get('work')],
      ['i just want to vent', lessons.get('listen')],
      ['work is the problem', lessons.get('work')],
      ['i need a plan', lessons.get('plan')],
      ['i feel alone', lessons.get('lonely')],
    ])
      add(q, standard.get(q), follow, a)
  }

  // Combine two independently varied details. Reserve whole combinations,
  // including every paraphrase of each held-out pair, for generation tests.
  const animals = 'rabbit fox turtle cat dog owl mouse bear lion tiger panda duck'.split(' ')
  const objects = 'kite bell flower coin map shell key book drum star ball crown'.split(' ')
  const colors = 'red blue green yellow pink purple orange black white silver gold brown'.split(' ')
  const places = [
    'garden',
    'kitchen',
    'park',
    'forest',
    'library',
    'castle',
    'village',
    'valley',
    'house',
    'museum',
    'cave',
    'station',
  ]
  const names = 'Maya Leo Ada Noah Zoe Sam Ben Nora Kai Mia Alex Ella'.split(' ')
  const intro = ['my name is ', 'call me ', "i'm "]
  const choose = ['my favorite color is ', 'i like ', 'i love ']
  const story = ['tell me a story about a ', 'write a short story about a ', 'make up a story about a ']
  for (let i = 0; i < 12; i++) {
    for (let j = 0; j < 12; j++) {
      if (j === (i * 5 + 2) % 12) continue
      const animal = animals[i],
        object = objects[j],
        place = places[j],
        name = names[i],
        color = colors[j]
      const greeting = 'Nice to meet you, ' + name + '!'
      const aside = "I'll remember that you like " + color + '.'
      const s1 =
        'A little ' +
        animal +
        ' found a ' +
        object +
        ' by the river. It took the ' +
        object +
        ' home to show its friends.'
      const s2 =
        'The ' + animal + ' carried a ' + color + ' bag through the woods. Inside was a tiny lantern.'
      const where = 'The ' + objects[i] + ' is in the ' + place + '.'
      for (let k = 0; k < 2; k++) {
        const row = (i + j + k) % 3
        const storyQ = story[row] + animal + ' and a ' + object
        if (k === 0) add(storyQ, s1)
        else
          add(storyQ, s1, 'what did the ' + animal + ' find', 'It found a ' + object + ' by the river.')
        add(
          ['write a sentence about a ', 'describe a ', 'make a sentence with a '][row] +
            color +
            ' ' +
            animal,
          'The ' + color + ' ' + animal + ' ran across the grass.',
        )
        add(
          intro[row] + name,
          greeting,
          choose[(i + 2 * j + k) % 3] + color,
          aside,
          ['what do you remember about me', 'what is my name and favorite color'][k],
          'Your name is ' + name + ' and you like ' + color + '.',
        )
        add(
          [where, 'remember that ' + where.toLowerCase()][k],
          'Got it. ' + where,
          ['where is the ' + objects[i], 'where did i put the ' + objects[i]][k],
          where,
        )
      }
      add(
        'tell me a story about a ' + animal + ' with a ' + color + ' bag',
        s2,
        'what was in the bag',
        'A tiny lantern.',
      )
      add(
        intro[j % 3] + name,
        greeting,
        ['what is my name', 'who am i', 'do you remember my name', 'what did i tell you my name was'][
          j % 4
        ],
        'Your name is ' + name + '.',
      )
      add(
        choose[i % 3] + color,
        aside,
        ['what color do i like', 'what is my favorite color', 'what did i say i liked'][i % 3],
        'You like ' + color + '.',
      )
    }
  }
  return { train, valid }
}
