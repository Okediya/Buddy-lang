// The second training recipe keeps the original benchmark combinations out.
import { corpus, pairs } from './nano-data.mjs'
import { readFileSync } from 'node:fs'
import { cleanTurn, dialoguePlan } from '../src/dialogues.js'

export function everyday() {
  const { train, valid } = corpus()
  const single = new Map()
  const key = (row) => JSON.stringify(row.filter((_, i) => !(i % 2)).map((s) => cleanTurn(s, true)))
  const used = new Set([...train, ...valid].map(key))
  for (const [q, a] of train) single.set(cleanTurn(q, true), a)
  const ask = (q) => [q, single.get(cleanTurn(q, true))]
  function add(...row) {
    const k = key(row)
    if (used.has(k)) return
    used.add(k)
    if (!single.has(cleanTurn(row[0], true))) single.set(cleanTurn(row[0], true), row[1])
    train.push(row)
  }

  const source = readFileSync(new URL('../examples/nano/everyday.buddy', import.meta.url), 'utf8')
  const plan = dialoguePlan(source)
  // The full model sees a much larger corpus than the practice network.
  const training = { ...plan.training, epochs: 8, rate: 0.00065 }
  valid.push(...plan.valid)
  const groups = plan.blocks.filter((block) => block.split === 'train')
  for (const [i, { turns }] of groups.entries()) {
    const [{ questions, reply }, follow] = turns
    if (turns.length !== 2 || questions.length !== 3 || follow.questions.length !== 2)
      throw Error('The everyday recipe needs three openings and two follow-ups per topic')
    for (const [j, q] of questions.entries()) {
      add(q, reply)
      for (const f of follow.questions) add(q, reply, f, follow.reply)
      const intro =
        i < 8 ? ['i had a bad day', 'can we talk', 'i had a rough day'] : ['hey', 'hello', 'hi']
      add(...ask(intro[j]), q, reply)
      add(...ask(intro[j]), q, reply, follow.questions[j % 2], follow.reply)
      add(q, reply, ...ask(['thanks', 'thank you', 'okay'][j]))
    }
    if (i < 8) {
      for (const intro of ['can we chat', 'do you have a minute', 'can we talk'])
        for (const q of questions) add(...ask(intro), ...ask('i had a rough day'), q, reply)
    }
  }

  const lessons = new Map(pairs('chat/lessons'))
  const requests = Map.groupBy(pairs('chat/dialogue'), ([, id]) => id)
  let n = 0
  for (const [label, a] of lessons) {
    if (!label.startsWith('simplify ')) continue
    const topic = label.slice(9)
    for (const q of [
      'what exactly is ' + topic + ' about',
      'please describe ' + topic,
      'what does ' + topic + ' mean',
      'can you teach me about ' + topic,
    ])
      add(q, a)
    for (const [id, answer] of [
      ['example', lessons.get('example ' + topic)],
      ['deeper', lessons.get('deeper ' + topic)],
      ['recap', 'We were talking about ' + topic + '.'],
    ]) {
      if (!answer) continue
      const options = requests.get(id)
      for (let k = 0; k < 4; k++) {
        const q = ['explain ', 'tell me about ', 'help me understand ', 'can you explain '][k] + topic
        add(...ask(q), options[(n + k) % options.length][0], answer)
      }
    }
    for (const q of ['thanks', 'i had a bad day', 'tell me a joke'])
      add(...ask('explain ' + topic), ...ask(q))
    n++
  }
  for (const [country, city] of pairs('nano/capitals')) {
    const article = country.startsWith('United ') ? 'the ' : ''
    const name = article + country
    const a = city + ' is the capital of ' + name + '.'
    for (const prompt of [
      'name the capital of ',
      'what is the capital of ',
      'capital of ',
      "what's the capital of ",
    ])
      add(prompt + name, a)
    for (const prompt of ['where is ', 'which country has the capital ', 'what country is home to '])
      add(prompt + city, a)
    add('what is the capital of ' + name, a, 'and where is that', 'It is in ' + name + '.')
    valid.push(['can you name the capital city of ' + name, a])
  }

  // Teach different details separately. Withhold whole combinations, across
  // every paraphrase. Never supply a name or a color to the decoder at runtime.
  const names =
    'Zuri Luca Amara Jade Yara Omar Tobi Lisa Luis Lina Max Mei Nina Amir Ali Eva Nia Ayo'.split(' ')
  const colors =
    'teal lilac coral violet navy turquoise red blue green yellow pink purple orange black white silver gold brown'.split(
      ' ',
    )
  for (const [i, name] of names.entries()) {
    for (const [j, color] of colors.entries()) {
      if (i === j) continue
      const greet = 'Nice to meet you, ' + name + '!'
      const aside = "I'll remember that you like " + color + '.'
      for (const k of [0, 1]) {
        const q = ['my name is ', 'call me ', "i'm "][(i + j + k) % 3] + name
        const f = ['my favorite color is ', 'i like ', 'i love '][(i + j + 2 * k) % 3] + color
        add(
          q,
          greet,
          f,
          aside,
          ['what do you remember about me', 'what is my name and favorite color'][k],
          'Your name is ' + name + ' and you like ' + color + '.',
        )
        add(
          q,
          greet,
          ['what is my name', 'who am i', 'do you remember my name'][j % 3],
          'Your name is ' + name + '.',
        )
        add(
          f,
          aside,
          ['what color do i like', 'what is my favorite color', 'what did i say i liked'][i % 3],
          'You like ' + color + '.',
        )
      }
    }
  }
  const pets = 'dog cat bird rabbit turtle hamster horse fish puppy kitten'.split(' ')
  const nicknames =
    'Rocket Pepper Sunny Peanut Pip Milo Olive Bean Luna Lucky Scout Honey Sky Star Cookie Coco Ash Ruby Dot Otis'.split(
      ' ',
    )
  for (const [i, pet] of pets.entries()) {
    for (const [j, name] of nicknames.entries()) {
      if (i === j % pets.length) continue
      const reply = 'Your ' + pet + ' is called ' + name + '.'
      const prompts = [
        'i have a ' + pet + ' called ',
        'my ' + pet + ' is named ',
        'my ' + pet + "'s name is ",
      ]
      const recall = [
        'what is my ' + pet + ' called',
        'what did i name my ' + pet,
        "what's my " + pet + "'s name",
      ]
      for (const [k, prompt] of prompts.entries())
        add(prompt + name, 'Got it. ' + reply, recall[(i + j + k) % recall.length], reply)
    }
  }
  return { train, valid, training }
}
